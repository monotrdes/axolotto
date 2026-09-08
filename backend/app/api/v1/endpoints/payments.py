"""
payments.py — Receptor de webhooks de la pasarela fiat + simulador dev.

Montado en /api/v1/payments. El webhook es el ÚNICO disparador de la
liberación de NFTs en escrow (algoritmo de conciliación E3 del plan).

En la fase actual la pasarela es simulada: POST /mock/{ref}/pay construye
y firma el mismo webhook que enviaría Mercado Pago / Stripe.
"""
import json
import logging
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlmodel import Session, select

from app.core.auth import get_verified_user_id
from app.core.config import settings
from app.core.limiter import limiter
from app.core.product_policy import require_feature
from app.database import get_session
from app.models.market_escrow import FiatPaymentIntent
from app.services.mercadopago_service import MercadoPagoService
from app.services.payment_gateway.mercadopago_gateway import mp_packs_info
from app.services.payment_gateway.mock_gateway import MockPaymentGateway
from app.services.reconciliation_service import ReconciliationService

logger = logging.getLogger("payments")

router = APIRouter()

MOCK_PAY_OUTCOMES = {"success", "failed", "wrong_amount", "wrong_listing"}


class MercadoPagoCheckoutRequest(BaseModel):
    pack_axf: int


@router.post("/webhook")
async def payment_webhook(
    request: Request,
    x_webhook_signature: str = Header(default=""),
    session: Session = Depends(get_session),
):
    """Webhook `payment.completed` / `payment.failed` de la pasarela fiat.

    La firma HMAC-SHA256 viaja en X-Webhook-Signature sobre el body crudo.
    """
    require_feature(settings.ENABLE_FIAT_PAYMENTS, "fiat_payments")
    raw_body = await request.body()
    return ReconciliationService.reconcile(session, raw_body, x_webhook_signature)


@router.post("/mock/{gateway_ref}/pay")
def mock_pay(
    gateway_ref: str,
    outcome: str = "success",
    session: Session = Depends(get_session),
):
    """[DEV] Simula que el comprador pagó en la pasarela.

    Construye el webhook firmado y lo concilia — mismo código que la
    pasarela real ejercitaría. outcome: success|failed|wrong_amount|wrong_listing.
    """
    if not (
        settings.PRODUCT_MODE == "legacy_simulation"
        and settings.BLOCKCHAIN_MODE == "local"
        and settings.ALLOW_DEV_PAYMENTS
    ):
        raise HTTPException(status_code=403, detail="Solo disponible en modo local/dev.")
    if outcome not in MOCK_PAY_OUTCOMES:
        raise HTTPException(status_code=400, detail=f"outcome inválido: {outcome}")

    intent = session.exec(
        select(FiatPaymentIntent).where(FiatPaymentIntent.gateway_ref == gateway_ref)
    ).first()
    if not intent:
        raise HTTPException(status_code=404, detail="Intent de pago no encontrado.")

    raw_body, signature = MockPaymentGateway.build_webhook(intent, outcome)
    return ReconciliationService.reconcile(session, raw_body, signature)


# ── Mercado Pago Checkout Pro (rail de dinero-in MX) ──────────────────────────
# El webhook del mock (arriba) está acoplado al escrow P2P; MP usa endpoint
# propio porque su esquema de firma (manifest ts+id en headers) es distinto.


@router.get("/mercadopago/packs")
def mercadopago_packs() -> Any:
    """Catálogo de packs AXF comprables con pesos (precio lineal $2.00 MXN/AXF)."""
    return {"packs": mp_packs_info(), "currency": "MXN"}


@router.post("/checkout/mercadopago")
@limiter.limit("10/minute")
def mercadopago_checkout(
    request: Request,
    req: MercadoPagoCheckoutRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
) -> Any:
    """Crea la preference de Checkout Pro y devuelve la URL de redirección."""
    return MercadoPagoService.create_order(
        session=session,
        user_id=verified_user_id,
        pack_axf=req.pack_axf,
    )


@router.post("/webhook/mercadopago")
async def mercadopago_webhook(
    request: Request,
    session: Session = Depends(get_session),
    x_signature: str = Header(default=""),
    x_request_id: str = Header(default=""),
) -> Any:
    """Notificación IPN de Mercado Pago.

    MP manda el id del pago por query (`?type=payment&data.id=`) y/o body.
    Se valida la firma y se consulta el pago en la API antes de acreditar.
    Responde 200 en todos los casos con firma válida (idempotente).
    """
    raw_body = await request.body()
    payload: dict = {}
    if raw_body:
        try:
            payload = json.loads(raw_body)
        except json.JSONDecodeError:
            payload = {}

    params = request.query_params
    data_id = str(
        (payload.get("data") or {}).get("id")
        or params.get("data.id")
        or params.get("id")
        or ""
    )
    topic = str(payload.get("type") or params.get("type") or params.get("topic") or "payment")

    return MercadoPagoService.handle_webhook(
        session=session,
        data_id=data_id,
        request_id=x_request_id,
        x_signature=x_signature,
        topic=topic,
    )


@router.get("/order/{order_ref}/status")
def mercadopago_order_status(
    order_ref: str,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
) -> Any:
    """Estado de la orden MP: pending | approved | failed (poll post-redirect)."""
    return MercadoPagoService.get_order_status(session, order_ref, verified_user_id)

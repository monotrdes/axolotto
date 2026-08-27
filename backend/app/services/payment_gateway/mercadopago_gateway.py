"""
mercadopago_gateway.py — Pasarela fiat real: Mercado Pago Checkout Pro (México).

Riel de dinero-in para comprar AXF con tarjeta, SPEI y efectivo (OXXO).
Implementa la interfaz de base.py:

  create_checkout()  → crea una *preference* de Checkout Pro y devuelve el
                       init_point (URL a la que redirige el frontend).
  verify_webhook()   → valida la firma `x-signature` de MP (HMAC-SHA256).

Dos verificaciones independientes en el webhook (defensa en profundidad):
  1. Firma HMAC del header `x-signature` con MP_WEBHOOK_SECRET.
  2. Consulta del pago vía API (`get_payment`) — el body del webhook NUNCA
     es fuente de verdad del estado/monto; solo trae el id del pago.

El SDK se importa de forma diferida (dentro de los métodos) para que el
backend y la suite de tests funcionen sin el paquete `mercadopago` instalado.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
from datetime import datetime, timedelta

from fastapi import HTTPException

from app.core.config import settings
from app.services.payment_gateway.base import CheckoutIntent, PaymentGateway

logger = logging.getLogger("mercadopago")

# TTL de la orden. Generoso a propósito: un voucher de OXXO/SPEI puede
# pagarse horas o días después de generarse (a diferencia del checkout cripto).
MP_ORDER_TTL_HOURS = 72

# Packs de AXF vendidos por Mercado Pago.
# Precio ESTRICTAMENTE lineal: pack_axf * AXF_MXN_CENTS (1 AXF = $2.00 MXN).
# Sin bonus ni descuentos — evita arbitraje contra el riel cripto (§1 del plan).
MP_PACKS_AXF: tuple[int, ...] = (50, 150, 400, 1000)


def mp_pack_price_cents(pack_axf: int) -> int:
    """Precio del pack en centavos MXN (fuente única: AXF_MXN_CENTS)."""
    from app.core.config import AXF_MXN_CENTS
    return pack_axf * AXF_MXN_CENTS


def mp_packs_info() -> list[dict]:
    """Catálogo público de packs MP (para la tienda del frontend)."""
    return [
        {
            "pack_axf": axf,
            "mxn_cents": mp_pack_price_cents(axf),
            "mxn": mp_pack_price_cents(axf) / 100,
            "label": f"Pack de {axf} Axofichas",
        }
        for axf in MP_PACKS_AXF
    ]


class MercadoPagoGateway(PaymentGateway):
    name = "mercadopago"

    def __init__(self, access_token: str | None = None, webhook_secret: str | None = None):
        self.access_token = access_token if access_token is not None else settings.MP_ACCESS_TOKEN
        self.webhook_secret = (
            webhook_secret if webhook_secret is not None else settings.MP_WEBHOOK_SECRET
        )

    # ── Configuración (patrón fail-safe) ──────────────────────────────────

    @staticmethod
    def is_configured() -> bool:
        return bool(settings.MP_ACCESS_TOKEN)

    @staticmethod
    def require_configured() -> None:
        """503 si el rail MP no está configurado — nunca 500 silencioso."""
        if not MercadoPagoGateway.is_configured():
            raise HTTPException(
                status_code=503,
                detail="Mercado Pago no está configurado en este entorno.",
            )

    def _sdk(self):
        """Import diferido del SDK: la app corre sin el paquete instalado."""
        try:
            import mercadopago  # noqa: PLC0415
        except ImportError as exc:  # pragma: no cover - depende del entorno
            raise HTTPException(
                status_code=503,
                detail="SDK de Mercado Pago no instalado (pip install mercadopago).",
            ) from exc
        return mercadopago.SDK(self.access_token)

    # ── Checkout Pro ──────────────────────────────────────────────────────

    def create_checkout(
        self,
        amount_mxn_cents: int,
        split_fee_cents: int,
        split_seller_cents: int,
        metadata: dict,
    ) -> CheckoutIntent:
        """Crea una preference de Checkout Pro.

        metadata: {"order_ref": str, "user_id": str, "pack_axf": int}
        El split no aplica en el rail de dinero-in (venta de la casa): los
        parámetros se aceptan por contrato de la interfaz y viajan a 0.
        """
        self.require_configured()
        order_ref = str(metadata.get("order_ref") or "")
        if not order_ref:
            raise HTTPException(status_code=500, detail="metadata.order_ref es obligatorio.")

        pack_axf = metadata.get("pack_axf")
        title = metadata.get("title") or f"Pack de {pack_axf} Axofichas"
        base = (settings.MP_BACK_URL_BASE or "").rstrip("/")

        body: dict = {
            "items": [
                {
                    "id": f"axf_{pack_axf}",
                    "title": title,
                    "description": "Axofichas (AXF) para Axolotto",
                    "quantity": 1,
                    "currency_id": "MXN",
                    "unit_price": round(amount_mxn_cents / 100, 2),
                }
            ],
            # Clave de conciliación: la orden interna. MP la devuelve en el pago.
            "external_reference": order_ref,
            "metadata": {
                "order_ref": order_ref,
                "user_id": metadata.get("user_id"),
                "pack_axf": pack_axf,
            },
            "statement_descriptor": "AXOLOTTO",
            "binary_mode": False,
        }
        if settings.MP_NOTIFICATION_URL:
            body["notification_url"] = settings.MP_NOTIFICATION_URL
        if base:
            body["back_urls"] = {
                "success": f"{base}?mp_status=success&order_ref={order_ref}",
                "pending": f"{base}?mp_status=pending&order_ref={order_ref}",
                "failure": f"{base}?mp_status=failure&order_ref={order_ref}",
            }
            # auto_return exige back_urls.success; sin base no se puede enviar.
            body["auto_return"] = "approved"

        try:
            result = self._sdk().preference().create(body)
        except HTTPException:
            raise
        except Exception as exc:
            logger.exception("MP: fallo creando preference order_ref=%s", order_ref)
            raise HTTPException(
                status_code=502, detail="Mercado Pago no está disponible, intenta de nuevo."
            ) from exc

        response = (result or {}).get("response") or {}
        status = (result or {}).get("status", 0)
        init_point = response.get("init_point") or response.get("sandbox_init_point")
        if status not in (200, 201) or not init_point:
            logger.error("MP: preference inválida status=%s resp=%s", status, response)
            raise HTTPException(
                status_code=502, detail="Mercado Pago rechazó la creación del checkout."
            )

        return CheckoutIntent(
            gateway_ref=str(response.get("id") or ""),
            checkout_url=init_point,
            amount_mxn_cents=amount_mxn_cents,
            split_fee_cents=split_fee_cents,
            split_seller_cents=split_seller_cents,
            expires_at=datetime.utcnow() + timedelta(hours=MP_ORDER_TTL_HOURS),
        )

    # ── Firma del webhook ─────────────────────────────────────────────────

    @staticmethod
    def _parse_x_signature(x_signature: str) -> tuple[str, str]:
        """`ts=1704908010,v1=<hex>` → (ts, v1). ("","") si el formato es inválido."""
        ts = v1 = ""
        for part in (x_signature or "").split(","):
            if "=" not in part:
                continue
            key, _, value = part.partition("=")
            key = key.strip()
            if key == "ts":
                ts = value.strip()
            elif key == "v1":
                v1 = value.strip()
        return ts, v1

    @staticmethod
    def build_manifest(data_id: str, request_id: str, ts: str) -> str:
        """Manifest documentado por MP: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`

        Los elementos ausentes se omiten (incluido su separador).
        """
        manifest = ""
        if data_id:
            manifest += f"id:{str(data_id).lower()};"
        if request_id:
            manifest += f"request-id:{request_id};"
        if ts:
            manifest += f"ts:{ts};"
        return manifest

    def sign_manifest(self, manifest: str) -> str:
        return hmac.new(
            self.webhook_secret.encode(), manifest.encode(), hashlib.sha256
        ).hexdigest()

    def verify_signature(self, data_id: str, request_id: str, x_signature: str) -> bool:
        """Valida `x-signature` en tiempo constante. Sin secreto → False."""
        if not self.webhook_secret:
            logger.error("MP: MP_WEBHOOK_SECRET vacío — webhook rechazado")
            return False
        ts, v1 = self._parse_x_signature(x_signature)
        if not ts or not v1:
            return False
        expected = self.sign_manifest(self.build_manifest(data_id, request_id, ts))
        return hmac.compare_digest(expected, v1)

    def verify_webhook(self, raw_body: bytes, signature: str, request_id: str = "") -> bool:
        """Interfaz de base.py. MP no firma el body: firma el manifest con
        el id del pago, que se extrae del body (o de los query params, ver
        el endpoint). request_id viene del header `x-request-id`.
        """
        data_id = ""
        try:
            payload = json.loads(raw_body or b"{}")
            data_id = str((payload.get("data") or {}).get("id") or payload.get("id") or "")
        except (json.JSONDecodeError, AttributeError):
            return False
        return self.verify_signature(data_id, request_id, signature)

    # ── Consulta del pago (fuente de verdad) ──────────────────────────────

    def get_payment(self, payment_id: str) -> dict:
        """Consulta el pago en la API de MP. El webhook solo trae el id."""
        self.require_configured()
        try:
            result = self._sdk().payment().get(str(payment_id))
        except HTTPException:
            raise
        except Exception as exc:
            logger.exception("MP: fallo consultando payment_id=%s", payment_id)
            raise HTTPException(
                status_code=502, detail="Mercado Pago no está disponible, intenta de nuevo."
            ) from exc

        response = (result or {}).get("response") or {}
        if (result or {}).get("status") != 200 or not response:
            logger.error("MP: payment %s no consultable (%s)", payment_id, result)
            raise HTTPException(status_code=502, detail="No se pudo consultar el pago en Mercado Pago.")
        return response


def get_mercadopago_gateway() -> MercadoPagoGateway:
    """Factory del gateway MP (503 si el entorno no está configurado)."""
    MercadoPagoGateway.require_configured()
    return MercadoPagoGateway()

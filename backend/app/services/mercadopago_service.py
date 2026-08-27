"""
mercadopago_service.py — Rail de dinero-in con Mercado Pago Checkout Pro.

Flujo (docs/000_PLAN_GLOBAL_PENDIENTES.md §2):
  1. create_order()   → orden interna + preference MP → init_point (redirect)
  2. [usuario paga con tarjeta / SPEI / OXXO en MP]
  3. handle_webhook() → firma x-signature → consulta el pago en la API de MP
                        → ProcessedTransaction (anti-replay) → SELECT FOR UPDATE
                        del wallet → acredita AXF → ledger + AxfPurchaseRecord
  4. get_order_status() → poll del frontend al volver del redirect

Reuso de modelos (sin migraciones nuevas):
  · CryptoPurchaseOrder = máquina de estados de la orden. Para órdenes MP:
      - payment_token    = "MXN_MP"  (discriminador del rail)
      - pack_id          = "mp_<axf>"
      - usd_amount       = monto en MXN (no USD) — el rail MX cobra en pesos
      - usdc_amount      = precio en CENTAVOS MXN (entero, sin float)
      - axg_amount       = AXF en unidad mínima (10**6)
      - treasury_address = preference_id de MP (no hay dirección on-chain)
      - tx_hash_payment  = "mp:<payment_id>"  (UNIQUE → anti doble acreditación)
  · AxfPurchaseRecord = recibo MXN al completar (alimenta el panel de tesorería,
    que agrega sobre AxfPurchaseRecord.mxn_amount).
  · ProcessedTransaction = idempotencia (regla crítica #4), clave "mp:<payment_id>".
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.core.config import axf_to_internal
from app.models.economy import (
    AxfPurchaseRecord,
    ChainOutbox,
    CryptoPurchaseOrder,
    CurrencyType,
    OrderStatus,
    ProcessedTransaction,
    TransactionLedger,
    TransactionType,
)
from app.models.user import User
from app.services.bank_service import BankService
from app.services.payment_gateway.mercadopago_gateway import (
    MP_ORDER_TTL_HOURS,
    MP_PACKS_AXF,
    MercadoPagoGateway,
    get_mercadopago_gateway,
    mp_pack_price_cents,
)

logger = logging.getLogger("mercadopago")

MP_PAYMENT_TOKEN = "MXN_MP"        # discriminador del rail en CryptoPurchaseOrder
MP_MAX_ACTIVE_ORDERS = 5           # órdenes MP abiertas simultáneas por usuario

# OrderStatus interno → estado público que consume el frontend
_PUBLIC_STATUS = {
    OrderStatus.AWAITING_PAYMENT: "pending",
    OrderStatus.CONFIRMING:       "pending",
    OrderStatus.COMPLETED:        "approved",
    OrderStatus.FAILED:           "failed",
    OrderStatus.EXPIRED:          "failed",
}


class MercadoPagoService:

    # ── 1. Crear orden + preference ───────────────────────────────────────

    @staticmethod
    def create_order(session: Session, user_id: str, pack_axf: int) -> dict:
        """Crea la orden interna y la preference de Checkout Pro.

        Devuelve {"checkout_url", "order_ref", "pack_axf", "mxn", "axf_amount"}.
        """
        gateway = get_mercadopago_gateway()   # 503 si MP no está configurado

        if pack_axf not in MP_PACKS_AXF:
            raise HTTPException(
                status_code=400,
                detail=f"Pack inválido. Disponibles: {list(MP_PACKS_AXF)} AXF.",
            )

        user = session.exec(select(User).where(User.privy_did == user_id)).first()
        if not user:
            raise HTTPException(status_code=404, detail="Usuario no encontrado.")

        active = session.exec(
            select(CryptoPurchaseOrder).where(
                CryptoPurchaseOrder.user_id == user_id,
                CryptoPurchaseOrder.payment_token == MP_PAYMENT_TOKEN,
                CryptoPurchaseOrder.status == OrderStatus.AWAITING_PAYMENT,
                CryptoPurchaseOrder.expires_at > datetime.utcnow(),
            )
        ).all()
        if len(active) >= MP_MAX_ACTIVE_ORDERS:
            raise HTTPException(
                status_code=429,
                detail=f"Tienes {len(active)} órdenes de pago abiertas. Complétalas o espera a que expiren.",
            )

        price_cents = mp_pack_price_cents(pack_axf)
        order = CryptoPurchaseOrder(
            user_id=user_id,
            pack_id=f"mp_{pack_axf}",
            usd_amount=price_cents / 100,      # MXN (ver docstring del módulo)
            usdc_amount=price_cents,           # centavos MXN
            axf_amount=axf_to_internal(pack_axf),
            payment_token=MP_PAYMENT_TOKEN,
            treasury_address="",               # se rellena con el preference_id
            expires_at=datetime.utcnow() + timedelta(hours=MP_ORDER_TTL_HOURS),
        )
        session.add(order)
        session.flush()                        # necesitamos order.id como external_reference

        try:
            intent = gateway.create_checkout(
                amount_mxn_cents=price_cents,
                split_fee_cents=0,             # rail de dinero-in: sin split
                split_seller_cents=0,
                metadata={
                    "order_ref": order.id,
                    "user_id": user_id,
                    "pack_axf": pack_axf,
                    "title": f"Pack de {pack_axf} Axofichas",
                },
            )
        except Exception:
            session.rollback()                 # no dejar órdenes huérfanas sin checkout
            raise

        order.treasury_address = intent.gateway_ref     # preference_id
        order.expires_at = intent.expires_at
        session.add(order)
        session.commit()
        session.refresh(order)

        logger.info("MP: orden creada ref=%s user=%s pack=%s AXF", order.id, user_id, pack_axf)
        return {
            "checkout_url": intent.checkout_url,
            "order_ref": order.id,
            "preference_id": intent.gateway_ref,
            "pack_axf": pack_axf,
            "mxn": price_cents / 100,
            "axf_amount": order.axf_amount,
            "expires_at": order.expires_at.isoformat(),
        }

    # ── 3. Webhook: conciliar y acreditar ─────────────────────────────────

    @staticmethod
    def handle_webhook(
        session: Session,
        data_id: str,
        request_id: str,
        x_signature: str,
        topic: str = "payment",
    ) -> dict:
        """Concilia una notificación de MP. Idempotente por payment_id.

        Solo la firma inválida devuelve error (401). El resto de resultados
        responden 200 con un `status` descriptivo: MP reintenta ante cualquier
        no-2xx y un reintento infinito no arregla una orden desconocida.
        """
        gateway = get_mercadopago_gateway()    # 503 si MP no está configurado

        if not gateway.verify_signature(data_id, request_id, x_signature):
            logger.warning("MP: firma de webhook inválida data_id=%s", data_id)
            raise HTTPException(status_code=401, detail="Unauthorized")

        if topic and topic not in ("payment", "payments"):
            return {"status": "ignored", "reason": f"topic:{topic}"}
        if not data_id:
            return {"status": "ignored", "reason": "sin data.id"}

        tx_key = f"mp:{data_id}"

        # Capa 1: replay evidente (evita la consulta a la API de MP).
        if session.exec(
            select(ProcessedTransaction).where(ProcessedTransaction.tx_hash == tx_key)
        ).first():
            logger.info("MP: replay benigno payment_id=%s", data_id)
            return {"status": "already_processed", "payment_id": str(data_id)}

        # Fuente de verdad: la API de MP, nunca el body del webhook.
        payment = gateway.get_payment(data_id)
        mp_status = str(payment.get("status") or "")
        order_ref = str(payment.get("external_reference") or "")

        order = session.exec(
            select(CryptoPurchaseOrder)
            .where(CryptoPurchaseOrder.id == order_ref)
            .with_for_update()
        ).first() if order_ref else None

        if not order or order.payment_token != MP_PAYMENT_TOKEN:
            logger.error("MP: pago %s sin orden MP conciliable (ref=%s)", data_id, order_ref)
            return {"status": "unknown_order", "payment_id": str(data_id), "order_ref": order_ref}

        if mp_status != "approved":
            # rejected/cancelled cierran la orden; pending/in_process la dejan viva.
            if mp_status in ("rejected", "cancelled", "refunded", "charged_back"):
                order.status = OrderStatus.FAILED
                session.add(order)
                session.commit()
            logger.info("MP: pago %s en estado '%s' (orden %s)", data_id, mp_status, order.id)
            return {"status": "not_approved", "mp_status": mp_status, "order_ref": order.id}

        if order.status == OrderStatus.COMPLETED:
            logger.info("MP: orden %s ya completada (replay)", order.id)
            return {"status": "already_processed", "order_ref": order.id}

        # El monto cobrado debe cubrir el precio del pack (anti-tampering).
        paid_cents = int(round(float(payment.get("transaction_amount") or 0) * 100))
        if paid_cents < order.usdc_amount:
            order.status = OrderStatus.FAILED
            session.add(order)
            session.commit()
            logger.error(
                "MP: monto insuficiente orden=%s esperado=%s pagado=%s",
                order.id, order.usdc_amount, paid_cents,
            )
            return {"status": "rejected", "reason": "amount_mismatch", "order_ref": order.id}

        # ── Idempotencia ANTES de acreditar (regla crítica #4) ────────────
        session.add(ProcessedTransaction(
            tx_hash=tx_key,
            user_id=order.user_id,
            purpose="mercadopago_checkout",
        ))
        try:
            session.flush()
        except IntegrityError:
            session.rollback()
            logger.info("MP: replay concurrente payment_id=%s", data_id)
            return {"status": "already_processed", "payment_id": str(data_id)}

        # ── Acreditación bajo lock pesimista (regla crítica #3) ───────────
        wallet = BankService.get_or_create_wallet(session, order.user_id, for_update=True)
        wallet.axofichas += order.axf_amount
        wallet.last_updated = datetime.utcnow()
        session.add(wallet)

        session.add(TransactionLedger(
            user_id=order.user_id,
            amount=order.axf_amount,
            currency=CurrencyType.AXOFICHA,
            tx_type=TransactionType.DEPOSIT,
            description=(
                f"Compra {order.pack_id} vía Mercado Pago "
                f"(${paid_cents / 100:.2f} MXN | payment {data_id})"
            ),
        ))

        session.add(AxfPurchaseRecord(
            user_id=order.user_id,
            axf_amount=order.axf_amount,
            mxn_amount=paid_cents / 100,
            pack_name=order.pack_id,
        ))

        order.status = OrderStatus.COMPLETED
        order.tx_hash_payment = tx_key
        order.completed_at = datetime.utcnow()
        session.add(order)

        # Mint on-chain diferido: la intención se persiste en la MISMA
        # transacción; el worker de ChainOutbox la despacha si está habilitado.
        user = session.exec(select(User).where(User.privy_did == order.user_id)).first()
        if user and user.wallet_address:
            session.add(ChainOutbox(
                user_id=order.user_id,
                operation="mint_axf",
                payload_json=json.dumps({
                    "to_address": user.wallet_address,
                    "amount": order.axf_amount,
                    "source": "mercadopago",
                    "payment_id": str(data_id),
                    "order_ref": order.id,
                }),
                status="pending",
            ))

        session.commit()
        logger.info(
            "MP: acreditados %s AXF (unidad mínima) a %s por orden %s",
            order.axf_amount, order.user_id, order.id,
        )
        return {
            "status": "ok",
            "order_ref": order.id,
            "axf_credited": order.axf_amount,
            "payment_id": str(data_id),
        }

    # ── 4. Poll del frontend ──────────────────────────────────────────────

    @staticmethod
    def get_order_status(session: Session, order_ref: str, user_id: str) -> dict:
        order = session.exec(
            select(CryptoPurchaseOrder).where(CryptoPurchaseOrder.id == order_ref)
        ).first()
        if not order or order.payment_token != MP_PAYMENT_TOKEN:
            raise HTTPException(status_code=404, detail="Orden no encontrada.")
        if order.user_id != user_id:
            raise HTTPException(status_code=403, detail="Esta orden no es tuya.")

        # Expiración on-the-fly (mismo patrón que CheckoutService.get_order).
        if order.status == OrderStatus.AWAITING_PAYMENT and order.expires_at < datetime.utcnow():
            order.status = OrderStatus.EXPIRED
            session.add(order)
            session.commit()

        return {
            "order_ref": order.id,
            "status": _PUBLIC_STATUS.get(order.status, "pending"),
            "internal_status": order.status,
            "pack_id": order.pack_id,
            "axf_amount": order.axf_amount,
            "mxn": order.usdc_amount / 100,
            "payment_id": order.tx_hash_payment,
            "expires_at": order.expires_at.isoformat(),
            "completed_at": order.completed_at.isoformat() if order.completed_at else None,
        }


__all__ = ["MercadoPagoService", "MP_PAYMENT_TOKEN", "MercadoPagoGateway"]

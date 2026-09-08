"""
test_mercadopago.py — Rail de dinero-in con Mercado Pago Checkout Pro.

Cubre: creación de preference (SDK mockeado), validación de packs, fail-safe
sin credenciales, firma del webhook, acreditación exacta en unidad mínima,
idempotencia ante el reintento de MP y el poll de estado de la orden.

El SDK `mercadopago` NO se instala para correr estos tests: el import es
diferido y aquí se parchea `MercadoPagoGateway._sdk`.
"""
from __future__ import annotations

import hashlib
import hmac

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.core.auth import get_verified_user_id
from app.core.config import settings
from app.database import get_session
from app.main import app
from app.models.economy import (
    AxfPurchaseRecord, CryptoPurchaseOrder, OrderStatus,
    ProcessedTransaction, TransactionLedger, Wallet,
)
from app.services.mercadopago_service import MP_PAYMENT_TOKEN, MercadoPagoService
from app.services.payment_gateway.mercadopago_gateway import MercadoPagoGateway
from tests.conftest import make_user, make_wallet

USER_ID = "did:privy:mp_buyer"
SECRET = "mp_webhook_secret_test"
AXF_UNIT = 10 ** 6
INIT_POINT = "https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=pref_123"


# ── Doble del SDK de Mercado Pago ────────────────────────────────────────────

class _FakePreference:
    def __init__(self, store: dict):
        self.store = store

    def create(self, body):
        self.store["preference_body"] = body
        return {"status": 201, "response": {"id": "pref_123", "init_point": INIT_POINT}}


class _FakePayment:
    def __init__(self, store: dict):
        self.store = store

    def get(self, payment_id):
        return {"status": 200, "response": self.store["payments"].get(str(payment_id), {})}


class _FakeSDK:
    def __init__(self, store: dict):
        self.store = store

    def preference(self):
        return _FakePreference(self.store)

    def payment(self):
        return _FakePayment(self.store)


@pytest.fixture
def mp(monkeypatch):
    """MP configurado + SDK mockeado. Devuelve el store del doble."""
    monkeypatch.setattr(settings, "MP_ACCESS_TOKEN", "TEST-access-token")
    monkeypatch.setattr(settings, "MP_WEBHOOK_SECRET", SECRET)
    monkeypatch.setattr(settings, "MP_BACK_URL_BASE", "https://axolot.to/play")
    monkeypatch.setattr(
        settings, "MP_NOTIFICATION_URL",
        "https://api.axolot.to/api/v1/payments/webhook/mercadopago",
    )
    store: dict = {"payments": {}}
    monkeypatch.setattr(MercadoPagoGateway, "_sdk", lambda self: _FakeSDK(store))
    return store


@pytest.fixture
def client(session: Session):
    app.dependency_overrides[get_verified_user_id] = lambda: USER_ID
    app.dependency_overrides[get_session] = lambda: session
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def _sign(data_id: str, request_id: str = "req-1", ts: str = "1700000000") -> str:
    manifest = f"id:{data_id};request-id:{request_id};ts:{ts};"
    v1 = hmac.new(SECRET.encode(), manifest.encode(), hashlib.sha256).hexdigest()
    return f"ts={ts},v1={v1}"


def _approved_payment(store: dict, order_ref: str, payment_id: str = "111", mxn: float = 100.0):
    store["payments"][payment_id] = {
        "id": int(payment_id),
        "status": "approved",
        "status_detail": "accredited",
        "external_reference": order_ref,
        "transaction_amount": mxn,
        "currency_id": "MXN",
    }


def _new_order(session: Session, pack_axf: int = 50) -> dict:
    make_user(session, privy_did=USER_ID)
    make_wallet(session, user_id=USER_ID)
    return MercadoPagoService.create_order(session, USER_ID, pack_axf)


# ── 1. Checkout ──────────────────────────────────────────────────────────────

def test_checkout_crea_orden_y_devuelve_url(session: Session, mp, client):
    make_user(session, privy_did=USER_ID)
    make_wallet(session, user_id=USER_ID)

    res = client.post("/api/v1/payments/checkout/mercadopago", json={"pack_axf": 50})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["checkout_url"] == INIT_POINT
    assert body["order_ref"]

    order = session.exec(
        select(CryptoPurchaseOrder).where(CryptoPurchaseOrder.id == body["order_ref"])
    ).one()
    assert order.payment_token == MP_PAYMENT_TOKEN
    assert order.status == OrderStatus.AWAITING_PAYMENT
    assert order.usdc_amount == 50 * 200          # centavos MXN ($2.00/AXF)
    assert order.axf_amount == 50 * AXF_UNIT      # unidad mínima 10**6
    assert order.treasury_address == "pref_123"   # preference_id

    # La preference lleva la clave de conciliación y el precio correcto.
    pref = mp["preference_body"]
    assert pref["external_reference"] == order.id
    assert pref["items"][0]["title"] == "Pack de 50 Axofichas"
    assert pref["items"][0]["quantity"] == 1
    assert pref["items"][0]["unit_price"] == 100.0
    assert pref["items"][0]["currency_id"] == "MXN"
    assert pref["auto_return"] == "approved"
    assert pref["notification_url"].endswith("/payments/webhook/mercadopago")


def test_pack_invalido_devuelve_400(session: Session, mp, client):
    make_user(session, privy_did=USER_ID)
    res = client.post("/api/v1/payments/checkout/mercadopago", json={"pack_axf": 77})
    assert res.status_code == 400
    assert session.exec(select(CryptoPurchaseOrder)).first() is None


def test_sin_access_token_responde_503(session: Session, mp, client, monkeypatch):
    monkeypatch.setattr(settings, "MP_ACCESS_TOKEN", "")
    make_user(session, privy_did=USER_ID)
    res = client.post("/api/v1/payments/checkout/mercadopago", json={"pack_axf": 50})
    assert res.status_code == 503
    assert "configurado" in res.json()["detail"]


# ── 2. Webhook ───────────────────────────────────────────────────────────────

def test_webhook_firma_invalida_401_sin_acreditar(session: Session, mp, client):
    order = _new_order(session)
    _approved_payment(mp, order["order_ref"])

    res = client.post(
        "/api/v1/payments/webhook/mercadopago?type=payment&data.id=111",
        json={"type": "payment", "data": {"id": "111"}},
        headers={"x-signature": "ts=1700000000,v1=deadbeef", "x-request-id": "req-1"},
    )
    assert res.status_code == 401

    wallet = session.exec(select(Wallet).where(Wallet.user_id == USER_ID)).one()
    session.refresh(wallet)
    assert wallet.axofichas == 0
    assert session.exec(select(ProcessedTransaction)).first() is None


def test_webhook_approved_acredita_monto_exacto_y_escribe_ledger(session: Session, mp, client):
    order = _new_order(session, pack_axf=150)
    _approved_payment(mp, order["order_ref"], payment_id="222", mxn=300.0)

    res = client.post(
        "/api/v1/payments/webhook/mercadopago?type=payment&data.id=222",
        json={"type": "payment", "data": {"id": "222"}},
        headers={"x-signature": _sign("222"), "x-request-id": "req-1"},
    )
    assert res.status_code == 200, res.text
    assert res.json()["status"] == "ok"

    wallet = session.exec(select(Wallet).where(Wallet.user_id == USER_ID)).one()
    session.refresh(wallet)
    assert wallet.axofichas == 150 * AXF_UNIT

    ledger = session.exec(select(TransactionLedger)).all()
    assert len(ledger) == 1
    assert ledger[0].amount == 150 * AXF_UNIT
    assert ledger[0].currency.value in ("axoficha", "axogema")

    record = session.exec(select(AxfPurchaseRecord)).one()
    assert record.axf_amount == 150 * AXF_UNIT
    assert record.mxn_amount == 300.0

    db_order = session.exec(select(CryptoPurchaseOrder)).one()
    session.refresh(db_order)
    assert db_order.status == OrderStatus.COMPLETED
    assert db_order.tx_hash_payment == "mp:222"

    processed = session.exec(select(ProcessedTransaction)).one()
    assert processed.tx_hash == "mp:222"


def test_webhook_duplicado_no_duplica_acreditacion(session: Session, mp, client):
    order = _new_order(session)
    _approved_payment(mp, order["order_ref"], payment_id="333")
    headers = {"x-signature": _sign("333"), "x-request-id": "req-1"}
    url = "/api/v1/payments/webhook/mercadopago?type=payment&data.id=333"

    first = client.post(url, json={"type": "payment", "data": {"id": "333"}}, headers=headers)
    assert first.json()["status"] == "ok"

    # MP reintenta la misma notificación: debe ser idempotente.
    second = client.post(url, json={"type": "payment", "data": {"id": "333"}}, headers=headers)
    assert second.status_code == 200
    assert second.json()["status"] == "already_processed"

    wallet = session.exec(select(Wallet).where(Wallet.user_id == USER_ID)).one()
    session.refresh(wallet)
    assert wallet.axofichas == 50 * AXF_UNIT
    assert len(session.exec(select(TransactionLedger)).all()) == 1
    assert len(session.exec(select(AxfPurchaseRecord)).all()) == 1


def test_webhook_monto_insuficiente_no_acredita(session: Session, mp, client):
    order = _new_order(session)
    # Pagó $10 MXN por un pack de $100 MXN.
    _approved_payment(mp, order["order_ref"], payment_id="444", mxn=10.0)

    res = client.post(
        "/api/v1/payments/webhook/mercadopago?type=payment&data.id=444",
        json={"type": "payment", "data": {"id": "444"}},
        headers={"x-signature": _sign("444"), "x-request-id": "req-1"},
    )
    assert res.status_code == 200
    assert res.json()["reason"] == "amount_mismatch"

    wallet = session.exec(select(Wallet).where(Wallet.user_id == USER_ID)).one()
    session.refresh(wallet)
    assert wallet.axofichas == 0
    assert session.exec(select(TransactionLedger)).first() is None


# ── 3. Poll de estado ────────────────────────────────────────────────────────

def test_status_refleja_pending_luego_approved(session: Session, mp, client):
    order = _new_order(session)
    ref = order["order_ref"]

    res = client.get(f"/api/v1/payments/order/{ref}/status")
    assert res.status_code == 200
    assert res.json()["status"] == "pending"

    _approved_payment(mp, ref, payment_id="555")
    client.post(
        "/api/v1/payments/webhook/mercadopago?type=payment&data.id=555",
        json={"type": "payment", "data": {"id": "555"}},
        headers={"x-signature": _sign("555"), "x-request-id": "req-1"},
    )

    res2 = client.get(f"/api/v1/payments/order/{ref}/status")
    assert res2.status_code == 200
    body = res2.json()
    assert body["status"] == "approved"
    assert body["axf_amount"] == 50 * AXF_UNIT
    assert body["payment_id"] == "mp:555"

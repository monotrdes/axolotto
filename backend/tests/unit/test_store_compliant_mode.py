"""PRODUCT_MODE=store_compliant: comercio digital cerrado, sin cash-out."""

from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.api.v1.endpoints.shop import get_store_items
from app.core.account_policy import account_capabilities
from app.core.config import Settings, settings
from app.core.product_policy import commerce_routers_enabled, require_feature
from app.models.items import ItemType

from tests.conftest import make_item


BASE_ENV = {
    "DATABASE_URL": "sqlite://",
    "TREASURY_PRIVATE_KEY": "0x" + "11" * 32,
}

# conftest exporta los ENABLE_* del sandbox legacy a os.environ, así que hay
# que fijar explícitamente también los apagados.
STORE_POLICY = {
    "PRODUCT_MODE": "store_compliant",
    "ALLOW_DEV_PAYMENTS": False,
    "ENABLE_TOKEN_CASHOUT": False,
    "ENABLE_CREATOR_PAYOUTS": False,
    "ENABLE_PLAYER_TOKEN_TRANSFERS": False,
    "FRJ_PURCHASE_ENABLED": False,
    "ENABLE_CRYPTO_CHECKOUT": False,
    "PAYMENT_GATEWAY_PROVIDER": "mercadopago",
    "ENABLE_FIXED_ITEM_SHOP": True,
    "ENABLE_FIXED_GAMEPLAY_SPENDING": True,
    "ENABLE_PURCHASED_RANDOM_REWARDS": True,
    "ENABLE_VIP_SALES": True,
    "ENABLE_FIAT_PAYMENTS": True,
    "ENABLE_PLAYER_MARKETPLACE": True,
    "ENABLE_PAID_GAMEPLAY": True,
    "ENABLE_GAMEPLAY_TOKEN_REWARDS": True,
    "ENABLE_JACKPOT": True,
    "ENABLE_RECICLON": True,
    "ENABLE_HATCHING": True,
    "ENABLE_CARD_CRAFTING": True,
    "ENABLE_BOARD_ASSET_MUTATIONS": True,
    "ENABLE_PROMOTIONAL_TOKEN_REWARDS": True,
}


def build_settings(**overrides) -> Settings:
    return Settings(_env_file=None, **{**BASE_ENV, **STORE_POLICY, **overrides})


# ── (a) el modo carga con toda la lista ON ────────────────────────────────

def test_store_compliant_allows_closed_loop_commerce():
    cfg = build_settings()

    assert cfg.PRODUCT_MODE == "store_compliant"
    assert cfg.ENABLE_FIXED_ITEM_SHOP is True
    assert cfg.ENABLE_FIAT_PAYMENTS is True
    assert cfg.ENABLE_PLAYER_MARKETPLACE is True
    assert cfg.ENABLE_VIP_SALES is True
    assert cfg.ENABLE_PURCHASED_RANDOM_REWARDS is True
    assert cfg.ENABLE_PAID_GAMEPLAY is True
    # Sin exigir TERMS_VERSION/LEGAL_ENTITY_NAME todavía.
    assert cfg.TERMS_VERSION == ""


def test_store_compliant_valid_outside_local_chain():
    cfg = build_settings(
        BLOCKCHAIN_MODE="polygon_amoy",
        PRIVY_APP_ID="privy-app",
        IS_MOCK_WEB3=False,
        PAYMENT_WEBHOOK_SECRET="secreto_propio",
    )
    assert cfg.PRODUCT_MODE == "store_compliant"


# ── (b)(c) lo prohibido sigue prohibido ───────────────────────────────────

@pytest.mark.parametrize(
    "flag",
    [
        "ENABLE_TOKEN_CASHOUT",
        "FRJ_PURCHASE_ENABLED",
        "ENABLE_PLAYER_TOKEN_TRANSFERS",
        "ENABLE_CREATOR_PAYOUTS",
    ],
)
def test_store_compliant_rejects_value_exit(flag):
    with pytest.raises(ValidationError, match=flag):
        build_settings(**{flag: True})


# ── (d) precios del catálogo en unidades humanas ──────────────────────────

def test_shop_items_expose_human_prices(session):
    make_item(session, "Sobre Puro", ItemType.BOOSTER, price_axg=400.0, price_gal=800.0)

    items = get_store_items(user_id=None, session=session)
    item = next(i for i in items if i["name"] == "Sobre Puro")

    assert item["price_axg"] == 400.0
    assert item["price_gal"] == 800.0


# ── (e) el gate de compra deja pasar a un jugador normal ──────────────────

@pytest.fixture
def store_mode(monkeypatch):
    monkeypatch.setattr(settings, "PRODUCT_MODE", "store_compliant")
    monkeypatch.setattr(settings, "TERMS_VERSION", "")
    monkeypatch.setattr(settings, "PRIVACY_NOTICE_VERSION", "")
    monkeypatch.setattr(settings, "ENABLE_FIXED_ITEM_SHOP", True)
    monkeypatch.setattr(settings, "ENABLE_FIAT_PAYMENTS", True)
    monkeypatch.setattr(settings, "ENABLE_PLAYER_MARKETPLACE", True)


def _user(**overrides):
    values = {
        "age_band": "unknown",
        "age_assured_at": None,
        "guardian_consent_at": None,
        "terms_accepted_version": None,
        "privacy_accepted_version": None,
        "commerce_status": "disabled",
        "creator_status": "ineligible",
        "kyc_status": "not_started",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def test_plain_account_can_purchase_in_store_mode(store_mode):
    require_feature(settings.ENABLE_FIXED_ITEM_SHOP, "fixed_item_shop")

    capabilities = account_capabilities(_user())

    assert capabilities["can_purchase"] is True
    assert capabilities["can_use_marketplace"] is True


def test_suspended_account_cannot_purchase_in_store_mode(store_mode):
    capabilities = account_capabilities(_user(commerce_status="suspended"))

    assert capabilities["can_purchase"] is False
    assert capabilities["can_use_marketplace"] is False


def test_published_terms_restore_consent_requirement(store_mode, monkeypatch):
    monkeypatch.setattr(settings, "TERMS_VERSION", "2026-09")
    monkeypatch.setattr(settings, "PRIVACY_NOTICE_VERSION", "2026-09")

    assert account_capabilities(_user())["can_purchase"] is False


def test_commerce_routers_mount_in_store_mode(store_mode):
    assert commerce_routers_enabled() is True

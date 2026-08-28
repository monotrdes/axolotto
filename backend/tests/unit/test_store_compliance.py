"""
test_store_compliance.py — Compliance Play Store / ley MX de juegos.

1. FRJ no comprable: con FRJ_PURCHASE_ENABLED=False (default) los
   CURRENCY_PACK AXF→FRJ no se listan en /shop/items y comprarlos da 403.
2. Compatibilidad: con el flag encendido (monkeypatch) vuelven a listarse
   y venderse.
3. Transparencia de odds: los boosters exponen drop_odds (suma ~100%,
   5 rarezas), pity_floor y guarantee_es.
"""
import pytest
from unittest.mock import MagicMock

from fastapi import HTTPException

from app.api.v1.endpoints.shop import get_store_items
from app.core.config import settings
from app.models.economy import CurrencyType, Wallet
from app.models.items import ItemType, Rarity
from app.services.shop_service import (
    BOOSTER_GUARANTEE_ES,
    ShopService,
    booster_drop_odds,
)
from sqlmodel import select

from tests.conftest import make_item, make_user, make_wallet


@pytest.fixture(autouse=True)
def mock_web3(monkeypatch):
    for method in ("burn_axofichas", "burn_frj", "mint_frj"):
        monkeypatch.setattr(
            f"app.services.shop_service.Web3Service.{method}",
            MagicMock(return_value=None),
        )


def _make_pack(session, is_active=True):
    return make_item(
        session, "Pack FRJ 1000", ItemType.CURRENCY_PACK,
        price_axg=100.0, is_active=is_active,
        item_metadata={"gal_amount": 1000},
    )


def _make_rarity_pool(session):
    """54 cartas: 20 common, 15 rare, 10 epic, 5 legendary, 4 mythic."""
    counts = [
        (Rarity.COMMON, 20), (Rarity.RARE, 15), (Rarity.EPIC, 10),
        (Rarity.LEGENDARY, 5), (Rarity.MYTHIC, 4),
    ]
    cards = []
    for rarity, n in counts:
        for i in range(n):
            cards.append(make_item(
                session, f"Carta {rarity.value} {i}", ItemType.CARD, rarity=rarity,
            ))
    return cards, counts


# ===========================================================================
# 1. Flag off (default): FRJ no comprable
# ===========================================================================

class TestFrjPurchaseDisabled:

    def test_currency_packs_hidden_from_store(self, session):
        _make_pack(session, is_active=True)
        items = get_store_items(user_id=None, session=session)
        assert all(i["item_type"] != ItemType.CURRENCY_PACK for i in items)

    def test_buy_currency_pack_returns_403(self, session):
        user = make_user(session)
        make_wallet(session, user.privy_did, axogemas=500.0)
        pack = _make_pack(session)

        with pytest.raises(HTTPException) as exc:
            ShopService.buy_item(session, user.privy_did, pack.id, CurrencyType.AXOFICHA)

        assert exc.value.status_code == 403
        assert "solo se ganan jugando" in exc.value.detail


# ===========================================================================
# 2. Flag on (monkeypatch): compatibilidad
# ===========================================================================

class TestFrjPurchaseEnabled:

    def test_currency_packs_listed(self, session, monkeypatch):
        monkeypatch.setattr(settings, "FRJ_PURCHASE_ENABLED", True)
        pack = _make_pack(session)
        items = get_store_items(user_id=None, session=session)
        assert any(i["id"] == pack.id for i in items)

    def test_buy_currency_pack_succeeds(self, session, monkeypatch):
        monkeypatch.setattr(settings, "FRJ_PURCHASE_ENABLED", True)
        user = make_user(session)
        make_wallet(session, user.privy_did, axogemas=500.0)
        pack = _make_pack(session)

        result = ShopService.buy_item(session, user.privy_did, pack.id, CurrencyType.AXOFICHA)

        assert result["tipo"] == "currency_exchange"
        wallet = session.exec(select(Wallet).where(Wallet.user_id == user.privy_did)).first()
        assert wallet.frijolitos > 0


# ===========================================================================
# 3. Transparencia de odds de sobres
# ===========================================================================

class TestBoosterDropOdds:

    def test_odds_sum_100_and_cover_all_rarities(self, session):
        from app.core.config import RARITY_DROP_WEIGHTS

        cards, counts = _make_rarity_pool(session)
        odds = booster_drop_odds(cards)

        assert {o["rarity"] for o in odds} == {r.value for r, _ in counts}
        assert sum(o["percent"] for o in odds) == pytest.approx(100.0, abs=0.05)

        # Honestidad matemática: P(rareza) = peso * n_cartas / total ponderado
        total = sum(RARITY_DROP_WEIGHTS[r.value] * n for r, n in counts)
        for rarity, n in counts:
            expected = 100 * RARITY_DROP_WEIGHTS[rarity.value] * n / total
            got = next(o["percent"] for o in odds if o["rarity"] == rarity.value)
            assert got == pytest.approx(expected, abs=0.01)

    def test_odds_have_spanish_labels(self, session):
        cards, _ = _make_rarity_pool(session)
        odds = booster_drop_odds(cards)
        labels = {o["rarity"]: o["label_es"] for o in odds}
        assert labels["common"] == "Común"
        assert labels["mythic"] == "Mítica"

    def test_store_items_expose_odds_on_boosters(self, session):
        _make_rarity_pool(session)
        booster = make_item(
            session, "Sobrecito Test", ItemType.BOOSTER,
            price_axg=60.0, item_metadata={"pack_theme": "pure", "fase": 1},
        )

        items = get_store_items(user_id=None, session=session)
        booster_dict = next(i for i in items if i["id"] == booster.id)

        assert booster_dict["pity_floor"] is True
        assert booster_dict["guarantee_es"] == BOOSTER_GUARANTEE_ES
        assert sum(o["percent"] for o in booster_dict["drop_odds"]) == pytest.approx(100.0, abs=0.05)

        # Los ítems que no son sobres no llevan odds
        non_boosters = [i for i in items if i["item_type"] != ItemType.BOOSTER]
        assert all("drop_odds" not in i for i in non_boosters)

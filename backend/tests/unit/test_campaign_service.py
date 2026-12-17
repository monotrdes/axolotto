"""Regression tests for the isolated, non-economic campaign engine."""
from __future__ import annotations

import random

import pytest
from fastapi import HTTPException
from sqlmodel import select

from app.models.axolotito import Axolotito
from app.models.board import PlayerBoard
from app.models.campaign import CampaignAttempt, CampaignProgress
from app.models.economy import TransactionLedger, Wallet
from app.services import campaign_service
from app.services.campaign_service import LEVELS, attempt_level, get_campaign
from tests.conftest import make_card_pool, make_user


def _campaign_fixture(session, *, tutorial_completed=True):
    user = make_user(session, tutorial_completed=tutorial_completed)
    cards = make_card_pool(session, count=20)
    for number, card in enumerate(cards, start=1):
        card.item_metadata = {"numero_loteria": number}
    session.add_all(cards)
    session.commit()
    board = PlayerBoard(
        user_id=user.privy_did,
        name="Tabla de prueba",
        card_ids=[int(card.id) for card in cards[:16]],
    )
    axo = Axolotito(user_id=user.privy_did, name="Axolotito de prueba")
    session.add_all([board, axo])
    session.commit()
    session.refresh(board)
    session.refresh(axo)
    return user, axo, board, cards


def _enable_free_campaign(monkeypatch):
    monkeypatch.setattr(campaign_service.settings, "PRODUCT_MODE", "non_gambling")
    monkeypatch.setattr(campaign_service.settings, "ENABLE_FREE_GAMEPLAY", True)
    monkeypatch.setattr(campaign_service.settings, "ENABLE_PAID_GAMEPLAY", False)


def test_campaign_levels_ramp_enemy_tables_and_unlock_player_slots(session, monkeypatch):
    _enable_free_campaign(monkeypatch)
    user, _, _, _ = _campaign_fixture(session)

    campaign = get_campaign(session, user.privy_did)

    assert [level["enemy_tables"] for level in campaign["levels"] if level["id"] <= 12] == [
        1, 1, 2, 2, 3, 5, 5, 6, 8, 8, 10, 12
    ]
    assert [level["number"] for level in campaign["levels"]] == list(range(1, 31))
    assert [level["number"] for level in campaign["levels"] if level["boss"]] == [3, 12, 21, 30]
    assert campaign["current_level"] == 1
    assert campaign["player_board_slots"] == 1
    assert campaign["levels"][1]["locked"] is True


def test_simulation_uses_same_uniform_draw_sequence_independent_of_salinity(session):
    from app.models.axolotito import Axolotito

    cards = {index: str(index) for index in range(1, 41)}
    board = [{"id": 1, "name": "Tabla", "card_ids": list(range(1, 17))}]
    level = dict(LEVELS[0])
    axo_calm = Axolotito(user_id="a", stat_focus=100, stat_salinity=0)
    axo_salty = Axolotito(user_id="a", stat_focus=100, stat_salinity=100)

    calm = campaign_service.simulate_for_test(
        level=level, board_specs=board, card_map=cards, axo=axo_calm,
        auto_mark=False, failed_attempts=0, rng=random.Random(8472),
    )
    salty = campaign_service.simulate_for_test(
        level=level, board_specs=board, card_map=cards, axo=axo_salty,
        auto_mark=False, failed_attempts=0, rng=random.Random(8472),
    )

    assert calm["drawn_card_ids"] == salty["drawn_card_ids"]
    assert calm["enemy_boards"] == salty["enemy_boards"]


def test_precomputed_attempt_is_retired_without_mutation(session, monkeypatch):
    _enable_free_campaign(monkeypatch)
    user, axo, board, _ = _campaign_fixture(session)
    with pytest.raises(HTTPException) as error:
        attempt_level(session, user.privy_did, request_id="retired", level_id=1,
                      axolotito_id=axo.id, board_ids=[board.id], powerups=[])
    assert error.value.status_code == 410
    assert session.exec(select(CampaignAttempt)).all() == []
    assert session.exec(select(TransactionLedger)).all() == []


def test_campaign_is_fail_closed_outside_free_non_gambling_mode(session, monkeypatch):
    user, _, _, _ = _campaign_fixture(session)
    monkeypatch.setattr(campaign_service.settings, "PRODUCT_MODE", "legacy_simulation")
    monkeypatch.setattr(campaign_service.settings, "ENABLE_FREE_GAMEPLAY", True)
    monkeypatch.setattr(campaign_service.settings, "ENABLE_PAID_GAMEPLAY", False)

    with pytest.raises(HTTPException):
        get_campaign(session, user.privy_did)

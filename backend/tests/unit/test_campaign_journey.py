"""Free onboarding/collection/retention invariants, without external auth or chain."""
import json
from datetime import date, timedelta

import pytest
from fastapi import HTTPException
from sqlmodel import select

from app.core.config import settings
from app.models.axolotito import Axolotito
from app.models.board import PlayerBoard
from app.models.campaign import CampaignProgress
from app.models.campaign_journey import CampaignActivity, CampaignJourney, CampaignReferral
from app.models.campaign_collection import CampaignBoardAsset, CampaignCardCopy, CampaignPackGrant, CampaignCoinAccount
from app.models.economy import TransactionLedger, Wallet
from app.models.items import ItemCatalog, ItemType, PlayerInventory
from app.services import campaign_journey_service as journey
from app.services.campaign_catalog import seed_campaign_catalog
from tests.conftest import make_user, make_wallet


@pytest.fixture(autouse=True)
def campaign_policy(monkeypatch):
    monkeypatch.setattr(settings, "PRODUCT_MODE", "non_gambling")
    monkeypatch.setattr(settings, "ENABLE_FREE_GAMEPLAY", True)
    monkeypatch.setattr(settings, "ENABLE_PAID_GAMEPLAY", False)


@pytest.fixture
def cards(session):
    rows = [ItemCatalog(name=f"Carta {number}", item_type=ItemType.CARD, item_metadata={"numero_loteria": number}) for number in range(1, 55)]
    session.add_all(rows); session.commit()
    return rows


def _progress(session, user, highest):
    row = session.get(CampaignProgress, user.privy_did) or CampaignProgress(user_id=user.privy_did)
    row.highest_completed_level = highest
    row.current_level = min(12, highest + 1)
    session.add(row); session.commit()


def _finish(session, user, level=3, result="victory", key="attempt-one"):
    rewards = journey.record_completion(session, user.privy_did, level, result, 2 if result == "victory" else 0, key, 12, 0)
    session.commit()
    return rewards


def test_starter_grant_is_reentrant_and_persists_appearance(session, cards):
    user = make_user(session, tutorial_completed=False)
    first = journey.collection(session, user.privy_did)
    second = journey.collection(session, user.privy_did)
    assert first["starter"] == second["starter"]
    assert len(session.exec(select(Axolotito)).all()) == 1
    assert len(session.exec(select(PlayerBoard)).all()) == 1
    assert len(first["boards"][0]["card_ids"]) == 16
    assert first["profile"]["onboarding_step"] == "egg"
    assert not user.tutorial_completed


def test_bootstrap_reports_the_same_unlocked_aids_on_each_level(session, cards):
    user = make_user(session)
    first = journey.bootstrap(session, user.privy_did)["campaign"]
    assert first["unlocked_powerups"] == ["flash", "luck"]
    assert first["levels"][0]["available_powerups"] == first["unlocked_powerups"]
    _progress(session, user, 3)
    after = journey.bootstrap(session, user.privy_did)["campaign"]
    assert after["unlocked_powerups"] == ["flash", "luck", "radar", "breath"]
    assert all(level["available_powerups"] == after["unlocked_powerups"] for level in after["levels"])
    assert "radar" not in first["levels"][0]["available_powerups"]


def test_only_completed_defeat_receives_attempt_coins_once(session, cards):
    user = make_user(session)
    assert journey.bootstrap(session, user.privy_did)["campaign_coins"] == 0
    assert _finish(session, user, result="abandoned", key="exit") == []
    assert session.get(CampaignCoinAccount, user.privy_did).balance == 0
    rewards = _finish(session, user, result="defeat", key="finished")
    assert rewards[0]["balance"] == 10
    assert _finish(session, user, result="defeat", key="finished") == []
    assert session.get(CampaignCoinAccount, user.privy_did).balance == 10
    assert len(session.exec(select(CampaignActivity)).all()) == 2


def test_campaign_profile_rejects_under_thirteen(session, cards):
    user = make_user(session, tutorial_completed=False)
    journey.collection(session, user.privy_did)
    with pytest.raises(HTTPException) as error:
        journey.profile(session, user.privy_did, {
            "nickname": "Axi", "age_band": "under_13",
            "terms_accepted": True, "privacy_accepted": True,
        })
    assert error.value.status_code == 403


def test_onboarding_complete_requires_age_and_current_consents(session, cards):
    user = make_user(session, tutorial_completed=False)
    journey.collection(session, user.privy_did)
    with pytest.raises(HTTPException) as error:
        journey.onboarding(session, user.privy_did, "complete", "Axi")
    assert error.value.status_code == 409
    journey.profile(session, user.privy_did, {
        "nickname": "Axi", "age_band": "teen_13_17",
        "terms_accepted": True, "privacy_accepted": True,
    })
    assert journey.onboarding(session, user.privy_did, "complete", "Axi")["ok"]


@pytest.mark.parametrize("existing", ["axo", "board", "neither"])
def test_completed_legacy_tutorial_repairs_only_missing_starter(session, cards, existing):
    user = make_user(session, tutorial_completed=True)
    old = None
    if existing == "axo":
        old = Axolotito(user_id=user.privy_did, is_tutorial=True, skin_color="gold")
    elif existing == "board":
        old = PlayerBoard(user_id=user.privy_did, is_tutorial=True, card_ids=[c.id for c in cards[:16]])
    if old:
        session.add(old); session.commit()
    result = journey.collection(session, user.privy_did)
    assert result["profile"]["onboarding_step"] == "egg"
    if existing == "axo":
        assert result["starter"]["axo_id"] == old.id
    elif existing == "board":
        assert result["starter"]["board_id"] == old.id
    assert len(session.exec(select(Axolotito)).all()) == len(session.exec(select(PlayerBoard)).all()) == 1


def test_milestone_replay_does_not_duplicate_boards_companion_or_xp(session, cards):
    user = make_user(session)
    initial = journey.collection(session, user.privy_did)
    _progress(session, user, 6)
    rewards = _finish(session, user, level=6)
    assert {reward["type"] for reward in rewards} == {"cosmetic", "board_slot", "axo_growth", "companion", "coins"}
    packs_before_replay = len(session.exec(select(CampaignPackGrant)).all())
    first = journey.collection(session, user.privy_did)
    axo = session.get(Axolotito, initial["starter"]["axo_id"])
    xp = axo.experience
    replay_rewards = _finish(session, user, level=6, key="attempt-replay")
    assert [reward["type"] for reward in replay_rewards] == ["coins"]
    assert _finish(session, user, level=6, key="attempt-replay") == []
    second = journey.collection(session, user.privy_did)
    session.refresh(axo)
    assert len(first["boards"]) == len(second["boards"]) == 1
    assert len(first["axolotitos"]) == len(second["axolotitos"]) == 2
    assert axo.experience == xp == 100
    assert len(session.exec(select(CampaignActivity)).all()) == 2
    assert len(session.exec(select(CampaignPackGrant)).all()) == packs_before_replay


def test_free_coins_buy_pack_once_and_cannot_go_negative(session, cards):
    from app.services import campaign_collection_service as collection
    user = make_user(session)
    journey.collection(session, user.privy_did)
    first_inventory = collection.inventory(session, user.privy_did)
    assert first_inventory["coins"]["balance"] == 0
    with pytest.raises(HTTPException):
        collection.buy_base_pack(session, user.privy_did, "too-early")
    collection.award_coins(session, user.privy_did, "earned", 200, "test")
    bought = collection.buy_base_pack(session, user.privy_did, "buy-one")
    replay = collection.buy_base_pack(session, user.privy_did, "buy-one")
    assert bought["pack"]["id"] == replay["pack"]["id"]
    assert bought["coins"] == replay["coins"] == 100
    collection.buy_base_pack(session, user.privy_did, "buy-two")
    with pytest.raises(HTTPException):
        collection.buy_base_pack(session, user.privy_did, "buy-three")
    assert session.get(CampaignCoinAccount, user.privy_did).balance == 0


def test_dev_reset_returns_only_campaign_progress_to_zero(session, cards, monkeypatch):
    user = make_user(session, tutorial_completed=True)
    journey.collection(session, user.privy_did)
    _progress(session, user, 6)
    _finish(session, user, level=6)
    monkeypatch.setattr(settings, "BLOCKCHAIN_MODE", "local")
    assert journey.reset_campaign_for_development(session, user.privy_did)["ok"]
    assert session.get(CampaignProgress, user.privy_did) is None
    assert session.get(CampaignCoinAccount, user.privy_did) is None
    assert session.exec(select(CampaignBoardAsset).where(CampaignBoardAsset.user_id == user.privy_did)).all() == []
    restarted = journey.bootstrap(session, user.privy_did)
    assert restarted["campaign"]["highest_completed_level"] == 0
    assert restarted["profile"]["onboarding_step"] == "egg"
    assert restarted["campaign_coins"] == 0


def test_collection_copies_stay_locked_through_archive_and_restore(session, cards):
    from app.services import campaign_collection_service as collection
    user = make_user(session)
    journey.collection(session, user.privy_did)
    starter_asset = session.exec(select(CampaignBoardAsset).where(
        CampaignBoardAsset.user_id == user.privy_did)).one()
    assert len(session.exec(select(CampaignCardCopy).where(
        CampaignCardCopy.locked_board_id == starter_asset.id)).all()) == 16

    chosen = [collection._mint_base_copy(session, user.privy_did, number, "test_standard")
              for number in range(1, 17)]
    session.commit()
    board = collection.create_board(session, user.privy_did, "make-one", "Segunda", [copy.id for copy in chosen])
    assert len(session.exec(select(CampaignCardCopy).where(
        CampaignCardCopy.locked_board_id == board["id"])).all()) == 16
    archived = collection.store_board(session, user.privy_did, board["id"], stored=True)
    assert archived["status"] == "stored"
    assert len(session.exec(select(CampaignCardCopy).where(
        CampaignCardCopy.locked_board_id == board["id"])).all()) == 16
    assert session.get(PlayerBoard, board["player_board_id"]).is_dead
    assert collection.store_board(session, user.privy_did, board["id"], stored=False)["status"] == "active"
    assert not session.get(PlayerBoard, board["player_board_id"]).is_dead


def test_fusion_consumes_only_free_standard_copies_and_is_idempotent(session, cards):
    from app.services import campaign_collection_service as collection
    user = make_user(session)
    journey.collection(session, user.privy_did)
    for _ in range(5):
        collection._mint_base_copy(session, user.privy_did, 1, "test_standard")
        session.flush()
    preexisting = collection._mint_base_copy(session, user.privy_did, 1, "free_construction_foil")
    session.commit()
    result = collection.fuse_card(session, user.privy_did, 1, "fuse-000001")
    assert result == collection.fuse_card(session, user.privy_did, 1, "fuse-000001")
    assert result["finish"] == "holographic"
    assert collection.fusion_power(session.get(CampaignCardCopy, result["id"])) == "figure"
    assert session.get(CampaignCardCopy, preexisting.id).status == "available"
    assert len(session.exec(select(CampaignCardCopy).where(
        CampaignCardCopy.owner_id == user.privy_did, CampaignCardCopy.status == "fused")).all()) == 5


def test_workshop_reuses_designs_and_rejects_foreign_or_paid_boards(session, cards):
    user = make_user(session)
    other = make_user(session, privy_did="did:privy:other")
    _progress(session, user, 6)
    data = journey.collection(session, user.privy_did)
    ids = data["unlocked_card_ids"][:16]
    before = list(data["unlocked_card_ids"])
    created = journey.save_board(session, user.privy_did, "Diseño", ids, None)
    revised = journey.save_board(session, user.privy_did, "Otra disposición", list(reversed(ids)), created["id"])
    assert revised["id"] == created["id"]
    assert journey.collection(session, user.privy_did)["unlocked_card_ids"] == before
    assert session.exec(select(PlayerInventory)).all() == []
    for owner, chain in [(other.privy_did, None), (user.privy_did, 999)]:
        board = PlayerBoard(user_id=owner, is_tutorial=True, blockchain_token_id=chain, card_ids=ids)
        session.add(board); session.commit()
        with pytest.raises(HTTPException) as error:
            journey.save_board(session, user.privy_did, "Ajena", ids, board.id)
        assert error.value.status_code == 403


def test_workshop_rejects_locked_and_duplicate_cards(session, cards):
    user = make_user(session)
    data = journey.collection(session, user.privy_did)
    ids = data["boards"][0]["card_ids"]
    with pytest.raises(HTTPException) as error:
        journey.save_board(session, user.privy_did, "Antes de tiempo", ids, None)
    assert error.value.status_code == 403
    _progress(session, user, 6)
    with pytest.raises(HTTPException) as error:
        journey.save_board(session, user.privy_did, "Duplicadas", [ids[0]] * 16, None)
    assert error.value.status_code == 422


def test_referrals_reject_self_and_circular_chains(session, cards):
    a = make_user(session, privy_did="did:privy:a")
    b = make_user(session, privy_did="did:privy:b")
    journey.collection(session, a.privy_did); journey.collection(session, b.privy_did)
    a_code = session.get(CampaignJourney, a.privy_did).referral_code
    b_code = session.get(CampaignJourney, b.privy_did).referral_code
    with pytest.raises(HTTPException) as error:
        journey.apply_referral(session, a.privy_did, a_code)
    assert error.value.status_code == 422
    assert journey.apply_referral(session, a.privy_did, b_code)["ok"]
    assert journey.apply_referral(session, a.privy_did, b_code)["ok"]
    with pytest.raises(HTTPException) as error:
        journey.apply_referral(session, b.privy_did, a_code)
    assert error.value.status_code == 422
    assert len(session.exec(select(CampaignReferral)).all()) == 1


def test_referral_needs_server_progress_then_grants_closed_cosmetic(session, cards):
    a = make_user(session, privy_did="did:privy:inviter")
    b = make_user(session, privy_did="did:privy:invitee")
    journey.collection(session, a.privy_did); journey.collection(session, b.privy_did)
    journey.apply_referral(session, b.privy_did, session.get(CampaignJourney, a.privy_did).referral_code)
    _finish(session, b, level=1)
    assert not session.get(CampaignReferral, b.privy_did).completed
    _progress(session, b, 3)
    _finish(session, b, level=3, key="level-three")
    referral = session.get(CampaignReferral, b.privy_did)
    assert referral.milestone_completed and not referral.completed
    assert referral.eligibility_status == "pending_review"
    assert "amigo_del_cenote" not in journey.today(session, a.privy_did)["cosmetics"]
    journey.decide_referral_eligibility(session, b.privy_did, approved=True, reviewer="antifraud:test-case")
    assert "amigo_del_cenote" in journey.today(session, a.privy_did)["cosmetics"]
    assert "amigo_del_cenote" in journey.today(session, b.privy_did)["cosmetics"]
    assert session.exec(select(Wallet)).all() == []
    assert session.exec(select(TransactionLedger)).all() == []


def test_streak_recovery_requires_two_wins_and_cannot_repeat(session, cards, monkeypatch):
    user = make_user(session)
    journey.collection(session, user.privy_did)
    day = date(2026, 9, 23)
    monkeypatch.setattr(journey, "today_date", lambda: day)
    session.add(CampaignActivity(user_id=user.privy_did, session_id="older", day=(day - timedelta(days=2)).isoformat(), level_id=1, result="victory")); session.commit()
    _finish(session, user, level=1, key="today-one")
    assert not journey.today(session, user.privy_did)["can_recover"]
    with pytest.raises(HTTPException):
        journey.recover_streak(session, user.privy_did)
    _finish(session, user, level=1, key="today-two")
    assert journey.today(session, user.privy_did)["can_recover"]
    assert journey.recover_streak(session, user.privy_did)["ok"]
    assert journey.today(session, user.privy_did)["streak"] == 3
    with pytest.raises(HTTPException):
        journey.recover_streak(session, user.privy_did)


def test_journey_victory_defeat_and_replay_never_mutate_wallets(session, cards):
    user = make_user(session)
    wallet = make_wallet(session, user.privy_did, axogemas=15, gemas_alga=23)
    balance = (wallet.axofichas, wallet.frijolitos)
    journey.collection(session, user.privy_did)
    journey.profile(session, user.privy_did, {
        "nickname": "Axo", "age_band": "adult_18_plus",
        "terms_accepted": True, "privacy_accepted": True,
    })
    journey.onboarding(session, user.privy_did, "complete", "Axo")
    _finish(session, user, result="defeat")
    _finish(session, user, level=1, key="win")
    journey.today(session, user.privy_did)
    session.refresh(wallet)
    assert (wallet.axofichas, wallet.frijolitos) == balance
    assert session.exec(select(TransactionLedger)).all() == []


def test_canonical_catalog_excludes_trophy_and_rejects_missing_number(session, cards):
    trophy = ItemCatalog(name="Trofeo", item_type=ItemType.CARD, item_metadata={"numero_loteria": 55})
    session.add(trophy); session.commit()
    assert len(journey.canonical_cards(session)) == 54
    cards[0].is_active = False; session.add(cards[0]); session.commit()
    with pytest.raises(HTTPException) as error:
        journey.canonical_cards(session)
    assert error.value.status_code == 503
    seed_campaign_catalog(session)
    assert cards[0].is_active
    assert len(journey.canonical_cards(session)) == 54


def test_story_scene_seen_is_idempotent_validated_and_non_economic(session, cards):
    user = make_user(session, tutorial_completed=True)
    user.age_band = "adult_18_plus"
    user.terms_accepted_version = journey.DOCUMENT_VERSION
    user.privacy_accepted_version = journey.DOCUMENT_VERSION
    session.add(user); session.commit()
    journey.collection(session, user.privy_did)
    first = journey.mark_story_scene_seen(session, user.privy_did, "chapter1-level1-intro")
    second = journey.mark_story_scene_seen(session, user.privy_did, "chapter1-level1-intro")
    assert first == second == {"ok": True, "scene_id": "chapter1-level1-intro", "seen": True}
    state = json.loads(session.get(CampaignJourney, user.privy_did).state_json)
    assert state["seen_story_scenes"] == ["chapter1-level1-intro"]
    assert journey.collection(session, user.privy_did)["seen_story_scenes"] == ["chapter1-level1-intro"]
    with pytest.raises(HTTPException) as exc:
        journey.mark_story_scene_seen(session, user.privy_did, "../../inventada")
    assert exc.value.status_code == 404
    assert session.exec(select(Wallet)).all() == []
    assert session.exec(select(TransactionLedger)).all() == []

@pytest.mark.parametrize("level, cosmetic", [
    (6, "panuelo_canales"),
    (9, "broche_jardin"),
    (30, "collar_jade"),
])
def test_regional_cosmetic_is_fixed_and_granted_once(session, cards, level, cosmetic):
    user = make_user(session)
    loss = _finish(session, user, level, result="defeat", key="lost")
    win = _finish(session, user, level, key="won")
    replay = _finish(session, user, level, key="won-again")
    assert all(reward.get("id") != cosmetic for reward in loss + replay)
    assert sum(reward.get("id") == cosmetic for reward in win) == 1

def test_leaderboard_counts_only_best_victory_per_level_and_opt_in(session, cards, monkeypatch):
    from app.models.campaign import CampaignAttempt
    from app.services import campaign_leaderboard as ranking

    a = make_user(session)
    b = make_user(session, privy_did="did:privy:leaderboard-second")
    for user, alias in [(a, "Nube"), (b, "Chispa")]:
        user.nickname = alias
        user.age_band = "adult_18_plus"
        user.terms_accepted_version = journey.DOCUMENT_VERSION
        user.privacy_accepted_version = journey.DOCUMENT_VERSION
        session.add(user)
    session.commit()

    monkeypatch.setattr(settings, "ENABLE_CAMPAIGN_LEADERBOARD", False)
    with pytest.raises(HTTPException) as blocked:
        ranking.get_leaderboard(session, a.privy_did)
    assert blocked.value.status_code == 404

    monkeypatch.setattr(settings, "ENABLE_CAMPAIGN_LEADERBOARD", True)
    for i, (player, level, result, stars) in enumerate([
        (a, 1, "victory", 2), (a, 1, "victory", 3), (a, 0, "victory", 3),
        (a, 2, "defeat", 0), (b, 1, "victory", 3),
    ]):
        session.add(CampaignAttempt(user_id=player.privy_did, request_id=str(i),
                                    level_id=level, result=result, stars=stars, axolotito_id=0))
    session.commit()
    ranking.set_visibility(session, a.privy_did, True)
    result = ranking.get_leaderboard(session, a.privy_did)
    assert result["entries"] == [{"rank": 1, "alias": "Nube", "levels": 1, "stars": 3, "you": True}]
    ranking.set_visibility(session, b.privy_did, True)
    assert {entry["rank"] for entry in ranking.get_leaderboard(session, a.privy_did)["entries"]} == {1}
    ranking.set_visibility(session, a.privy_did, False)
    assert ranking.get_leaderboard(session, a.privy_did)["your_place"] is None

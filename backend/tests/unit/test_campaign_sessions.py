"""Live campaign invariants; all rewards and clock transitions stay server-owned."""
import json
from datetime import date

import pytest
from fastapi import HTTPException
from sqlmodel import select

from app.models.axolotito import Axolotito
from app.models.board import PlayerBoard
from app.models.campaign import CampaignAttempt, CampaignDailyChallenge, CampaignSession, CampaignProgress
from app.models.campaign_collection import CampaignBoardAsset, CampaignBoardResult
from app.models.user import User
from app.services import campaign_service as campaign
from app.services import campaign_collection_service as collection
from app.services import campaign_session_service as live
from app.services import campaign_journey_service  # Register journey tables before engine fixture.
from tests.conftest import make_card_pool, make_user


@pytest.fixture
def game(session, monkeypatch):
    monkeypatch.setattr(campaign.settings, "PRODUCT_MODE", "non_gambling")
    monkeypatch.setattr(campaign.settings, "ENABLE_FREE_GAMEPLAY", True)
    monkeypatch.setattr(campaign.settings, "ENABLE_PAID_GAMEPLAY", False)
    clock = [1000.0]
    monkeypatch.setattr(live, "_now", lambda: clock[0])
    user = make_user(session, tutorial_completed=True)
    user.age_band = "adult_18_plus"
    user.terms_accepted_version = campaign_journey_service.DOCUMENT_VERSION
    user.privacy_accepted_version = campaign_journey_service.DOCUMENT_VERSION
    session.add(user)
    session.commit()
    cards = make_card_pool(session, count=54)
    for n, card in enumerate(cards, 1):
        card.item_metadata = {"numero_loteria": n}
        session.add(card)
    board = PlayerBoard(user_id=user.privy_did, name="Gratis", card_ids=[c.id for c in cards[:16]])
    axo = Axolotito(user_id=user.privy_did)
    session.add_all([board, axo])
    session.commit()
    params = dict(request_id="start", controller_id="device-a", level_id=1,
                  axolotito_id=axo.id, board_ids=[board.id], powerups=["flash", "luck"])
    return user.privy_did, board, params, clock


def test_request_accepts_entire_map_and_starts_la_trajinera(session, game):
    from app.api.v1.endpoints.campaign import SessionRequest, create_session
    from pydantic import ValidationError

    user_id, _, params, _ = game
    for level in campaign.ROUTE_LEVELS:
        SessionRequest(**{**params, "level_id": level["id"]})
    for invalid in (0, len(campaign.LEVELS) + 1):
        with pytest.raises(ValidationError):
            SessionRequest(**{**params, "level_id": invalid})
    request = SessionRequest(**{**params, "level_id": campaign.ROUTE_LEVELS[5]["id"]})
    with pytest.raises(HTTPException) as locked:
        create_session(request, session, user_id)
    assert locked.value.status_code == 409
    progress = live._progress(session, user_id)
    progress.legacy_completed_level = 5
    session.add(progress)
    session.commit()
    result = create_session(request, session, user_id)
    assert result["level"]["id"] == 13


def start(db, game):
    user_id, _, params, _ = game
    return live.start_session(db, user_id, **params)


def act(db, game, run, action, request_id="action", **kw):
    return live.session_action(db, game[0], run["id"], request_id=request_id,
        controller_id=kw.pop("controller_id", "device-a"), action=action, **kw)


def private(db, run):
    row = db.get(CampaignSession, run["id"])
    return row, json.loads(row.state_json)


def store(db, row, state):
    row.state_json = json.dumps(state)
    db.add(row)
    db.commit()


def test_start_idempotent_private_deck_and_controller_hidden(session, game):
    run = start(session, game)
    again = start(session, game)
    assert run["id"] == again["id"]
    assert run["drawn_card_ids"] == []
    assert run["current_card_id"] is None
    assert run["opening_until"] == pytest.approx(game[3][0] + live.OPENING_CHANT_SECONDS)
    assert not {"deck", "enemy_rolls", "controller_id", "request_payload"} & run.keys()
    assert run["result"] is None
    assert len(session.exec(select(CampaignSession)).all()) == 1
    changed = dict(game[2], level_id=2)
    with pytest.raises(HTTPException) as exc:
        live.start_session(session, game[0], **changed)
    assert exc.value.status_code == 409


def test_level_color_family_bonus_is_visible_and_does_not_change_deck(session, game):
    collection.ensure_catalog(session, campaign_journey_service.canonical_cards(session))
    progress = CampaignProgress(user_id=game[0], current_level=4, highest_completed_level=3, legacy_completed_level=3)
    session.add(progress)
    session.commit()
    params = dict(game[2], request_id="color-rule", level_id=4)
    run = live.start_session(session, game[0], **params)
    assert run["level"]["color_rule"]["family"] == "red"
    assert run["color_rule_activated"] is True
    assert "radar" in run["available_powerups"]
    assert run["charges"]["radar"] >= 1
    row, state = private(session, run)
    assert len(state["deck"]) == 54
    assert set(state["deck"]) == set(live.canonical_cards(session))


def test_one_active_session_and_takeover(session, game):
    run = start(session, game)
    other = live.start_session(session, game[0], **dict(game[2], request_id="other", controller_id="device-b"))
    assert run["id"] == other["id"] and not other["can_control"]
    with pytest.raises(HTTPException):
        act(session, game, run, "pause", controller_id="device-b")
    taken = act(session, game, run, "takeover", controller_id="device-b")
    assert taken["status"] == "paused" and taken["can_control"]
    with pytest.raises(HTTPException):
        act(session, game, run, "resume", request_id="resume-old")


def test_correct_marks_deterministic_wrong_mark_no_asset_loss(session, game):
    run = start(session, game)
    row, state = private(session, run)
    cards = state["player_boards"][0]["card_ids"]
    state["drawn_card_ids"] = [cards[0]]
    store(session, row, state)
    good = act(session, game, run, "mark", board_id=game[1].id, cell=0)
    assert good["player_boards"][0]["marked_indices"] == [0]
    wrong = act(session, game, run, "mark", request_id="wrong", board_id=game[1].id, cell=1)
    assert wrong["errors"] == 1
    assert session.get(PlayerBoard, game[1].id).card_ids == cards
    again = act(session, game, run, "mark", request_id="wrong", board_id=game[1].id, cell=1)
    assert again["errors"] == 1


def test_pause_freezes_clock_and_blocks_marks(session, game):
    run = start(session, game)
    paused = act(session, game, run, "pause")
    game[3][0] += 500
    same = live.get_session(session, game[0], run["id"], "device-a")
    assert same["drawn_card_ids"] == paused["drawn_card_ids"] and same["status"] == "paused"
    with pytest.raises(HTTPException):
        act(session, game, run, "mark", request_id="mark", board_id=game[1].id, cell=0)
    resumed = act(session, game, run, "resume", request_id="resume")
    assert resumed["deadline"] > game[3][0]


def test_clock_cannot_advance_by_polling_and_disconnect_pauses(session, game):
    run = start(session, game)
    for _ in range(10):
        assert live.get_session(session, game[0], run["id"], "device-a")["turns"] == 0
    game[3][0] += 8
    assert live.get_session(session, game[0], run["id"], "device-a")["turns"] == 2
    game[3][0] += 600
    recovered = live.get_session(session, game[0], run["id"], "device-a")
    assert recovered["status"] == "paused" and recovered["turns"] < 6


def test_opening_chant_delays_first_card_and_enemy(session, game):
    run = start(session, game)
    before = private(session, run)[1]
    assert before["drawn_card_ids"] == []
    assert all(board["marked_indices"] == [] for board in before["enemy_boards"])
    game[3][0] += live.OPENING_CHANT_SECONDS - 0.01
    waiting = live.get_session(session, game[0], run["id"], "device-a")
    assert waiting["current_card_id"] is None and waiting["turns"] == 0
    game[3][0] += 0.01
    called = live.get_session(session, game[0], run["id"], "device-a")
    assert called["turns"] == 1 and called["current_card_id"] is not None
    assert all(board["marked_indices"] == [] for board in private(session, run)[1]["enemy_boards"])


def test_aid_unlock_charges_and_idempotency(session, game):
    with pytest.raises(HTTPException):
        live.start_session(session, game[0], **dict(game[2], powerups=["auto_mark"]))
    run = start(session, game)
    used = act(session, game, run, "powerup", powerup="flash")
    replay = act(session, game, run, "powerup", powerup="flash")
    assert used["charges"] == replay["charges"]
    act(session, game, run, "powerup", request_id="second", powerup="flash")
    with pytest.raises(HTTPException):
        act(session, game, run, "powerup", request_id="third", powerup="flash")


def test_win_best_stars_replay_and_completion_once(session, game, monkeypatch):
    from app.services import campaign_journey_service
    calls = []
    monkeypatch.setattr(campaign_journey_service, "record_completion", lambda *args: calls.append(args))
    run = start(session, game)
    row, state = private(session, run)
    state["drawn_card_ids"] = state["player_boards"][0]["card_ids"][:4]
    state["player_boards"][0]["marked_indices"] = [0, 1, 2]
    store(session, row, state)
    ready = act(session, game, run, "mark", board_id=game[1].id, cell=3)
    assert ready["claim_ready"] and ready["result"] is None
    won = act(session, game, run, "claim", request_id="claim")
    assert won["result"] == "victory" and won["stars"] == 3
    act(session, game, run, "mark", board_id=game[1].id, cell=3)
    assert len(calls) == 1
    progress = session.get(CampaignProgress, game[0])
    assert progress.total_stars == 3 and progress.current_level == 2
    replay = live.start_session(session, game[0], **dict(game[2], request_id="replay"))
    row, state = private(session, replay)
    state["drawn_card_ids"] = state["player_boards"][0]["card_ids"][:4]
    state["player_boards"][0]["marked_indices"] = [0, 1, 2]
    state["errors"] = 1
    store(session, row, state)
    act(session, game, replay, "mark", board_id=game[1].id, cell=3)
    act(session, game, replay, "claim", request_id="replay-claim")
    assert session.get(CampaignProgress, game[0]).total_stars == 3
    assert len(session.exec(select(CampaignAttempt)).all()) == 2


def test_only_board_completing_the_figure_gets_victory(session, game):
    user_id, board, _, _ = game
    run = start(session, game)
    row, state = private(session, run)
    second = PlayerBoard(user_id=user_id, name="Segunda", card_ids=board.card_ids)
    session.add(second)
    session.flush()
    for name, player_board in (("first", board), ("second", second)):
        session.add(CampaignBoardAsset(
            id=name, user_id=user_id, player_board_id=player_board.id, name=player_board.name,
            copy_ids_json="[]", identity_numbers_json="[]",
        ))
    state["player_boards"].append({
        **state["player_boards"][0], "id": second.id, "marked_indices": [0, 1, 2],
    })
    state["drawn_card_ids"] = list(second.card_ids[:4])
    store(session, row, state)
    act(session, game, run, "mark", board_id=second.id, cell=3)
    act(session, game, run, "claim", request_id="claim")
    act(session, game, run, "claim", request_id="claim")
    results = {entry.board_id: entry for entry in session.exec(select(CampaignBoardResult)).all()}
    assert {key: entry.outcome for key, entry in results.items()} == {
        "first": "participation", "second": "victory",
    }
    assert json.loads(results["second"].winning_card_ids_json) == list(second.card_ids[:4])


def test_crafted_foil_power_requires_called_card_and_only_hints_once(session, game):
    user_id, board, _, _ = game
    collection.ensure_catalog(session, campaign_journey_service.canonical_cards(session))
    asset = CampaignBoardAsset(
        id="crafted-board", user_id=user_id, player_board_id=board.id, name=board.name,
        copy_ids_json="[]", identity_numbers_json=json.dumps(list(range(1, 17))),
    )
    session.add(asset)
    collection._mint_base_copy(session, user_id, 1, "free_fusion_foil", locked_board_id=asset.id)
    collection._mint_base_copy(session, user_id, 2, "free_fusion_foil", locked_board_id=asset.id)
    collection._mint_base_copy(session, user_id, 3, "free_construction_foil", locked_board_id=asset.id)
    session.commit()
    run = start(session, game)
    first, second = board.card_ids[:2]
    assert run["board_powers"] == [
        {"board_id": board.id, "card_id": first, "kind": "figure", "ready": False},
        {"board_id": board.id, "card_id": second, "kind": "called", "ready": False},
    ]
    with pytest.raises(HTTPException) as early:
        act(session, game, run, "board_power", request_id="early", board_id=board.id, powerup=str(first))
    assert early.value.status_code == 409
    row, state = private(session, run)
    state["drawn_card_ids"] = [first, second]
    store(session, row, state)
    with pytest.raises(HTTPException) as wrong:
        act(session, game, run, "board_power", request_id="wrong-board", board_id=board.id + 1, powerup=str(first))
    assert wrong.value.status_code == 409
    used = act(session, game, run, "board_power", request_id="hint", board_id=board.id, powerup=str(second))
    assert used["board_power_hint"]["cells"] == [0]
    assert used["board_power_hint"]["board_id"] == board.id
    assert all(not power["ready"] for power in used["board_powers"])
    _, after = private(session, run)
    assert after["player_boards"] == state["player_boards"] and after["deck"] == state["deck"]
    repeated = act(session, game, run, "board_power", request_id="hint", board_id=board.id, powerup=str(second))
    assert repeated["board_power_hint"] == used["board_power_hint"]
    with pytest.raises(HTTPException) as spent:
        act(session, game, run, "board_power", request_id="spent", board_id=board.id, powerup=str(first))
    assert spent.value.status_code == 409


def test_first_victory_returns_server_verified_reward_receipt(session, game):
    run = start(session, game)
    row, state = private(session, run)
    board = state["player_boards"][0]
    state["drawn_card_ids"] = board["card_ids"][:4]
    board["marked_indices"] = [0, 1, 2]
    store(session, row, state)
    ready = act(session, game, run, "mark", board_id=game[1].id, cell=3)
    assert ready["claim_ready"]
    won = act(session, game, run, "claim", request_id="claim")
    assert won["result"] == "victory"
    axo = session.get(Axolotito, game[2]["axolotito_id"])
    assert won["rewards"][0]["type"] == "coins"
    assert won["rewards"][0]["balance"] == 40
    assert won["rewards"][1]["type"] == "pack"
    assert won["rewards"][2:] == [{
        "type": "axo_growth", "id": game[2]["axolotito_id"],
        "title": f"{axo.name} creció",
        "description": "+100 experiencia · +2 Enfoque · +2 Agilidad", "icon": "✿",
        "discovery_key": "axo_growth",
    }]


def test_daily_preset_is_shared_and_not_campaign_progress(session, game, monkeypatch):
    from app.services import campaign_journey_service
    monkeypatch.setattr(campaign_journey_service, "record_completion", lambda *args: None)
    daily = live.start_session(session, game[0], request_id="daily", controller_id="device-a", mode="daily")
    second_user = make_user(session, privy_did="did:privy:second", tutorial_completed=True)
    second_user.age_band = "adult_18_plus"
    second_user.terms_accepted_version = campaign_journey_service.DOCUMENT_VERSION
    second_user.privacy_accepted_version = campaign_journey_service.DOCUMENT_VERSION
    session.add(second_user); session.commit()
    other = live.start_session(session, second_user.privy_did, request_id="daily", controller_id="b", mode="daily")
    assert daily["player_boards"] == other["player_boards"]
    assert private(session, daily)[1]["deck"] == private(session, other)[1]["deck"]
    assert private(session, daily)[1]["enemy_rolls"] == private(session, other)[1]["enemy_rolls"]
    act(session, game, daily, "abandon")
    assert session.get(CampaignProgress, game[0]).current_level == 1


def test_daily_rejects_ties_and_last_call_but_accepts_one_call_margin():
    deck = list(range(1, 55))
    player = deck[:16]
    rival = [1, 2, 3, 5, 4, *deck[5:16]]
    assert live._daily_has_margin(deck, player, rival, [0] * 54, "line")
    assert not live._daily_has_margin(deck, rival, player, [0] * 54, "line")
    assert not live._daily_has_margin(deck, player, player, [0] * 54, "line")
    assert live._daily_has_margin(deck, player, player, [45] * 54, "line")
    last_corner = [*deck[:15], 54]
    assert not live._daily_has_margin(deck, last_corner, rival, [99] * 54, "esquinas")


def test_daily_resamples_only_loaned_boards_and_reuses_the_valid_day(session, monkeypatch):
    monkeypatch.setattr(campaign_journey_service, "today_date", lambda: date(2026, 12, 15))
    cards = list(range(1, 55))
    early, late = cards[:16], cards[-16:]
    boards = iter([late, early, early, late])
    monkeypatch.setattr(live.RNG, "shuffle", lambda deck: None)
    monkeypatch.setattr(live.RNG, "random", lambda: 0.0)
    monkeypatch.setattr(live.RNG, "sample", lambda deck, size: next(boards))
    preset = live._daily(session, cards)
    session.commit()
    assert preset["player"] == early and preset["enemy"] == late
    assert preset["deck"] == cards and preset["enemy_rolls"] == [[0.0] * 54]
    assert live._daily(session, cards) == preset


@pytest.mark.parametrize("day", [15, 16, 17])
def test_perfect_daily_play_can_wait_one_more_call_then_claim(session, game, monkeypatch, day):
    # Three consecutive dates exercise every pattern in the daily rotation.
    monkeypatch.setattr(campaign_journey_service, "today_date", lambda: date(2026, 12, day))
    user_id, _, _, clock = game
    run = live.start_session(session, user_id, request_id="daily", controller_id="device-a", mode="daily")
    assert run["available_powerups"] == []
    board = run["player_boards"][0]
    for turn in range(1, 54):
        clock[0] = run["deadline"]
        run = live.get_session(session, user_id, run["id"], "device-a")
        assert run["status"] == "active"
        card = run["current_card_id"]
        if card in board["card_ids"]:
            run = act(session, game, run, "mark", request_id=f"mark-{turn}",
                      board_id=board["id"], cell=board["card_ids"].index(card))
        if run["claim_ready"]:
            break
    assert run["claim_ready"]
    clock[0] = run["deadline"]
    next_call = live.get_session(session, user_id, run["id"], "device-a")
    assert next_call["turns"] == turn + 1 and next_call["status"] == "active"
    assert act(session, game, next_call, "claim")["result"] == "victory"


def test_daily_never_saves_an_unwinnable_preset(session, monkeypatch):
    monkeypatch.setattr(live.RNG, "sample", lambda cards, size: cards[:size])
    monkeypatch.setattr(live.RNG, "random", lambda: 0.0)
    with pytest.raises(HTTPException) as exc:
        live._daily(session, list(range(1, 55)))
    assert exc.value.status_code == 503
    assert session.exec(select(CampaignDailyChallenge)).all() == []


def test_catalog_requires_all_54_and_rejects_foreign_board(session, game):
    other = make_user(session, privy_did="did:privy:other", tutorial_completed=True)
    with pytest.raises(HTTPException):
        live.start_session(session, other.privy_did, **game[2])
    from app.models.items import ItemCatalog
    card = session.get(ItemCatalog, game[1].card_ids[0])
    card.item_metadata = {"numero_loteria": 55}
    session.add(card)
    session.commit()
    with pytest.raises(HTTPException) as exc:
        start(session, game)
    assert exc.value.status_code == 503


def test_session_rejects_tutorial_flag_without_age_and_consents(session, game):
    user = make_user(session, privy_did="did:privy:age-bypass", tutorial_completed=True)
    with pytest.raises(HTTPException) as exc:
        live.start_session(session, user.privy_did, **dict(game[2], request_id="age-bypass"))
    assert exc.value.status_code == 409


def test_existing_session_stops_if_campaign_access_is_revoked(session, game):
    run = start(session, game)
    user = session.exec(select(User).where(User.privy_did == game[0])).one()
    user.privacy_accepted_version = None
    session.add(user); session.commit()
    with pytest.raises(HTTPException) as exc:
        live.get_session(session, game[0], run["id"], "device-a")
    assert exc.value.status_code == 409


def test_phase_pause_and_manual_tie_precedence(session, game, monkeypatch):
    monkeypatch.setattr(campaign_journey_service, "record_completion", lambda *args: None)
    run = start(session, game)
    row, state = private(session, run)
    board = state["player_boards"][0]
    state["level"]["phases"] = ["line", "esquinas"]
    state["drawn_card_ids"] = board["card_ids"][:4]
    board["marked_indices"] = [0, 1, 2]
    store(session, row, state)
    phase = act(session, game, run, "mark", board_id=game[1].id, cell=3)
    assert phase["status"] == "phase" and phase["phase"] == 1
    game[3][0] += 100
    continued = act(session, game, run, "continue", request_id="phase2")
    assert continued["status"] == "active"
    row, state = private(session, run)
    state["drawn_card_ids"] = list(state["player_boards"][0]["card_ids"])
    state["player_boards"][0]["marked_indices"] = [0, 3, 12]
    state["enemy_boards"][0]["marked_indices"] = list(range(16))
    state["deadline"] = game[3][0] + 1
    store(session, row, state)
    ready = act(session, game, run, "mark", request_id="tie-mark", board_id=game[1].id, cell=15)
    assert ready["claim_ready"]
    won = act(session, game, run, "claim", request_id="tie-claim")
    assert won["result"] == "victory"


def test_auto_mark_is_finite_and_caps_stars(session, game, monkeypatch):
    monkeypatch.setattr(campaign_journey_service, "record_completion", lambda *args: None)
    session.add(CampaignProgress(user_id=game[0], highest_completed_level=9, current_level=10))
    session.commit()
    run = live.start_session(session, game[0], **dict(game[2], powerups=["auto_mark_short"]))
    row, state = private(session, run)
    state["drawn_card_ids"] = state["player_boards"][0]["card_ids"][:4]
    store(session, row, state)
    ready = act(session, game, run, "powerup", powerup="auto_mark_short")
    assert ready["claim_ready"]
    won = act(session, game, run, "claim", request_id="auto-claim")
    assert won["result"] == "victory" and won["stars"] == 2
    assert won["charges"]["auto_mark_short"] == 0
    assert private(session, run)[1]["auto_mark_until"] == 6


def test_enemy_buenas_holds_decisive_card_before_defeat(session, game, monkeypatch):
    monkeypatch.setattr(campaign_journey_service, "record_completion", lambda *args: None)
    run = start(session, game)
    row, state = private(session, run)
    enemy = state["enemy_boards"][0]
    state["drawn_card_ids"] = [enemy["card_ids"][3]]
    enemy["marked_indices"] = [0, 1, 2]
    state["enemy_rolls"][0][0] = 0
    state["deadline"] = game[3][0]
    store(session, row, state)

    announced = live.get_session(session, game[0], run["id"], "device-a")
    assert announced["status"] == "enemy_buenas"
    assert announced["result"] is None
    assert announced["current_card_id"] == enemy["card_ids"][3]
    assert announced["resolution_until"] == pytest.approx(game[3][0] + 3)

    game[3][0] += 2.9
    assert live.get_session(session, game[0], run["id"], "device-a")["result"] is None
    game[3][0] += 0.2
    defeated = live.get_session(session, game[0], run["id"], "device-a")
    assert defeated["status"] == "finished" and defeated["result"] == "defeat"


def test_player_can_claim_during_enemy_buenas_tie_window(session, game, monkeypatch):
    monkeypatch.setattr(campaign_journey_service, "record_completion", lambda *args: [])
    run = start(session, game)
    row, state = private(session, run)
    board = state["player_boards"][0]
    board["marked_indices"] = [0, 1, 2, 3]
    state["drawn_card_ids"] = board["card_ids"][:4]
    state["claim_ready"] = True
    state["resolution_until"] = game[3][0] + 3
    row.status = "enemy_buenas"
    store(session, row, state)
    won = act(session, game, run, "claim", request_id="claim-during-enemy")
    assert won["status"] == "finished"
    assert won["result"] == "victory"


def test_session_ownership_and_action_id_payload_conflict(session, game):
    run = start(session, game)
    other = make_user(session, privy_did="did:privy:intruder", tutorial_completed=True)
    with pytest.raises(HTTPException) as exc:
        live.get_session(session, other.privy_did, run["id"], "device-a")
    assert exc.value.status_code == 404
    act(session, game, run, "pause")
    with pytest.raises(HTTPException) as exc:
        act(session, game, run, "resume")
    assert exc.value.status_code == 409


def test_cannot_request_revanche_before_two_losses(session, game):
    with pytest.raises(HTTPException) as exc:
        live.start_session(session, game[0], **dict(game[2], assist=True))
    assert exc.value.status_code == 409


def test_abandoning_twice_does_not_unlock_assistance(session, game):
    for key in ("first", "second"):
        run = live.start_session(session, game[0], **dict(game[2], request_id=key))
        abandoned = act(session, game, run, "abandon")
        assert abandoned["result"] == "abandoned" and abandoned["rewards"] == []
        assert act(session, game, run, "abandon")["rewards"] == []
    assert campaign.get_campaign(session, game[0])["levels"][0]["adaptive_assistance"] == 0
    with pytest.raises(HTTPException) as exc:
        live.start_session(session, game[0], **dict(game[2], assist=True))
    assert exc.value.status_code == 409


def test_enemy_outcomes_frozen_across_retry_rollbacks(session, game):
    run = start(session, game)
    before = private(session, run)[1]["enemy_rolls"]
    game[3][0] += 8
    with pytest.raises(HTTPException):
        act(session, game, run, "mark", board_id=999999, cell=0)
    session.rollback()
    after = private(session, run)[1]["enemy_rolls"]
    assert before == after
    first = live.get_session(session, game[0], run["id"], "device-a")
    second = live.get_session(session, game[0], run["id"], "device-a")
    assert first["enemy_boards"] == second["enemy_boards"]


def test_pace_curve_agility_cap_and_comfort_mode(session, game):
    intervals = [level["base_call_interval_seconds"] for level in campaign.ROUTE_LEVELS]
    assert intervals == sorted(intervals, reverse=True)
    assert (intervals[0], intervals[-1]) == (4.5, 2.25)
    assert campaign.ROUTE_LEVELS[0]["opponent_id"] == "nube"
    assert campaign.ROUTE_LEVELS[-1]["opponent_id"] == "copal"
    assert campaign.ROUTE_LEVELS[-1]["episode_id"] == "chapter1-level12"
    axo = session.get(Axolotito, game[2]["axolotito_id"])
    axo.stat_agility = 25
    session.add(axo); session.commit()
    normal = live.start_session(session, game[0], **dict(game[2], pace_mode="normal"))
    assert normal["campaign_version"] == campaign.CAMPAIGN_VERSION
    assert normal["opponent"]["name"] == "Nube"
    assert normal["pace"] == {
        "mode": "normal", "base_seconds": 4.5, "agility_bonus_seconds": 0.19,
        "comfort_bonus_seconds": 0.0, "effective_seconds": 4.69,
    }
    act(session, game, normal, "abandon")
    comfortable = live.start_session(
        session, game[0], **dict(game[2], request_id="comfortable", pace_mode="comfortable")
    )
    assert comfortable["pace"]["effective_seconds"] == 5.94
    axo.stat_agility = 999
    assert live.stat_effects(axo)["agility_bonus_seconds"] == 0.75


def test_daily_pace_is_fixed_and_breath_adds_exactly_two_seconds(session, game):
    daily = live.start_session(
        session, game[0], request_id="daily-pace", controller_id="device-a",
        mode="daily", pace_mode="comfortable",
    )
    assert daily["pace"]["base_seconds"] == 3.5
    assert daily["pace"]["agility_bonus_seconds"] == 0
    assert daily["pace"]["effective_seconds"] == 4.75
    act(session, game, daily, "abandon")

    progress = session.get(CampaignProgress, game[0])
    progress.highest_completed_level = 3
    progress.current_level = 4
    session.add(progress); session.commit()
    run = live.start_session(
        session, game[0], **dict(game[2], request_id="breath", powerups=["breath"])
    )
    before = run["deadline"]
    used = act(session, game, run, "powerup", request_id="breathe", powerup="breath")
    assert used["deadline"] == before + 2.0


def test_duel_uses_only_revealed_state_and_discards_enemy_missed_routes(session, game):
    run = start(session, game)
    _, state = private(session, run)
    board = state["enemy_boards"][0]
    state["drawn_card_ids"] = [board["card_ids"][0]]
    board["marked_indices"] = []
    first = live._duel(state)
    state["deck"] = list(reversed(state["deck"]))
    state["enemy_rolls"] = [[100 - value for value in rolls] for rolls in state["enemy_rolls"]]
    second = live._duel(state)
    assert first == second
    assert first["enemy"]["target_cells"] != [0, 1, 2, 3]
    assert 0 not in first["enemy"]["target_cells"]


def test_public_poll_is_compact_and_owner_can_read_rival_detail(session, game):
    progress = CampaignProgress(user_id=game[0], highest_completed_level=3, current_level=4, legacy_completed_level=3)
    session.add(progress); session.commit()
    run = live.start_session(session, game[0], **dict(game[2], level_id=4))
    assert len(run["enemy_boards"]) == 1
    assert len(run["enemy_board_summaries"]) == 2
    assert len(run["duel"]["enemy"]["target_cells"]) >= 4
    detail = live.get_rival_detail(session, game[0], run["id"])
    assert len(detail["boards"]) == 2
    assert all("card_ids" in board and "threat" in board for board in detail["boards"])
    assert "deck" not in detail and "enemy_rolls" not in detail
    other = make_user(session, privy_did="did:privy:rival-snoop", tutorial_completed=True)
    other.age_band = "adult_18_plus"
    other.terms_accepted_version = campaign_journey_service.DOCUMENT_VERSION
    other.privacy_accepted_version = campaign_journey_service.DOCUMENT_VERSION
    session.add(other); session.commit()
    with pytest.raises(HTTPException) as exc:
        live.get_rival_detail(session, other.privy_did, run["id"])
    assert exc.value.status_code == 404


def test_v2_session_keeps_legacy_interval(session, game):
    run = start(session, game)
    row, state = private(session, run)
    state["version"] = 2
    state["drawn_card_ids"] = [state["deck"][0]]
    state.pop("pace")
    state["request_payload"].pop("pace_mode")
    state["stat_effects"]["interval_seconds"] = 8.0
    state["deadline"] = game[3][0] + 8.0
    store(session, row, state)
    assert start(session, game)["id"] == run["id"]
    game[3][0] += 8.0
    advanced = live.get_session(session, game[0], run["id"], "device-a")
    assert advanced["campaign_version"] == 2
    assert advanced["pace"]["mode"] == "legacy"
    assert advanced["deadline"] == game[3][0] + 8.0


def test_canonical_routes_drive_every_campaign_pattern():
    for pattern, routes in campaign.PATTERN_ROUTES.items():
        assert routes
        for route in routes:
            assert campaign._pattern_complete(set(route), pattern)
            if route:
                assert not campaign._pattern_complete(set(route) - {next(iter(route))}, pattern) or len(routes) > 1


def test_claim_speed_uses_the_dealt_cards_not_a_fixed_turn_limit():
    state = {
        "level": {"phases": ["esquinas"]},
        "phase": 0,
        "player_boards": [{"card_ids": list(range(1, 17))}],
        "drawn_card_ids": list(range(17, 42)) + [1, 4, 13, 16],
    }
    assert live._prompt_claim(state)
    state["drawn_card_ids"].append(42)
    assert live._prompt_claim(state)
    state["drawn_card_ids"].append(43)
    assert not live._prompt_claim(state)


def test_dynamic_pace_keeps_time_for_matching_cards():
    state = {
        "version": 4, "mode": "campaign",
        "pace": {"mode": "dynamic", "effective_seconds": 4.5},
        "claim_ready": False, "drawn_card_ids": [1, 17, 18, 19],
        "player_boards": [{"card_ids": list(range(1, 17)), "marked_indices": [0]}],
    }
    assert live._call_interval(state) == 2.1
    state["player_boards"][0]["marked_indices"] = []
    assert live._call_interval(state) == 4.5
    state["drawn_card_ids"].append(2)
    assert live._call_interval(state) == 4.5
    state["mode"] = "daily"
    assert live._call_interval(state) == 4.5


def test_packs_are_distributed_across_region_without_duplicates(session, game):
    from app.services.campaign_journey_service import record_completion
    counts = []
    for level in (1, 2, 3, 3):
        rewards = record_completion(session, game[0], level, "victory", 2,
                                    f"fixture-{level}-{len(counts)}", 27, 0)
        session.commit()
        counts.append(sum(item["type"] == "pack" for item in rewards))
    assert counts == [1, 2, 1, 0]

def test_rival_focus_scales_by_map_position_and_prioritizes_closing():
    route = campaign.ROUTE_LEVELS
    assert [level["enemy_focus"] for level in route[:3]] == [45, 48, 50]
    assert all(a["enemy_focus"] < b["enemy_focus"] for a, b in zip(route, route[1:]))
    board = {"marked_indices": [0, 1, 2], "phase": 0}
    late = {**route[-1], "phases": ["line"]}
    assert live._rival_marks_call(late, board, 3, 95)
    assert not live._rival_marks_call(late, board, 4, 95)
    assert not live._rival_marks_call(route[0], board, 3, 60)
    assert not live._rival_marks_call({**late, "enemy_focus": 69}, board, 3, 95)

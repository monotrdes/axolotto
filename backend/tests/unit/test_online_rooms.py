"""Exercise the free online routes without a live server or external identity provider."""
import json
from itertools import count

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.api.v1.endpoints import online
from app.core.config import settings
from app.database import get_session
from app.models.board import PlayerBoard
from app.models.campaign_collection import CampaignBoardAsset, CampaignCoinAccount, CampaignCoinEvent
from app.models.online import OnlineBoardResult
from app.services import online_service as game
from tests.conftest import make_user


@pytest.fixture
def online_api(session, engine, monkeypatch):
    monkeypatch.setattr(settings, "PRODUCT_MODE", "non_gambling")
    monkeypatch.setattr(settings, "ENABLE_FREE_GAMEPLAY", True)
    monkeypatch.setattr(settings, "ENABLE_FREE_ONLINE", True)
    application = FastAPI()
    application.include_router(online.router, prefix="/api/v1/online")

    def database():
        with Session(engine) as db:
            yield db

    def identity(request: Request):
        return request.headers.get("X-Test-User"), request.headers.get("X-Online-Guest")

    application.dependency_overrides[online.identity] = identity
    application.dependency_overrides[get_session] = database
    return TestClient(application, base_url="http://testserver/api/v1/online/")


def payload(response):
    assert response.is_success, response.text
    return response.json()


def guest_headers(state):
    return {"X-Online-Guest": state["guest_token"]}


def test_online_disabled_by_default(online_api, monkeypatch):
    online_api.app.dependency_overrides.pop(online.identity)
    monkeypatch.setattr(settings, "ENABLE_FREE_ONLINE", False)
    response = online_api.post("rooms", json={"name": "Anfitrión", "pocito": 0})
    assert response.status_code in (403, 404, 503)


def test_guests_have_separate_identities_and_reconnect(online_api):
    host = payload(online_api.post("rooms", json={"name": "Mamá", "pocito": 5}))
    room = f"rooms/{host['code']}"
    guest = payload(online_api.post(f"{room}/join", json={"name": "Invitado"}))
    assert host["me"] != guest["me"]
    assert host["guest_token"] != guest["guest_token"]
    assert online_api.get(room, headers={"X-Online-Guest": "incorrecto"}).status_code in (401, 403, 404)
    online_api.cookies.clear()
    restored = payload(online_api.get(room, headers=guest_headers(guest)))
    assert restored["me"] == guest["me"]
    assert {player["id"] for player in restored["players"]} == {host["me"], guest["me"]}


def test_guests_cannot_select_someone_elses_table(online_api, session):
    owner = make_user(session)
    cards = list(range(16, 0, -1))
    original = PlayerBoard(user_id=owner.privy_did, name="La consentida", card_ids=cards)
    session.add(original)
    session.flush()
    asset = CampaignBoardAsset(
        id="original", user_id=owner.privy_did, player_board_id=original.id,
        name=original.name, copy_ids_json="[]", identity_numbers_json=json.dumps(cards),
    )
    session.add(asset)
    session.commit()

    host = payload(online_api.post("rooms", json={"name": "Anfitrión"}))
    response = online_api.post(
        f"rooms/{host['code']}/actions",
        headers=guest_headers(host),
        json={"action": "ready", "request_id": "reject-foreign-board",
              "round": host["round"], "board_ids": [asset.id]},
    )
    assert response.status_code in (400, 403, 404, 409, 422)
    assert session.exec(select(OnlineBoardResult)).all() == []


def test_shared_called_cards_manual_marks_tie_and_durable_results(online_api, session, monkeypatch):
    now = [1_000_000]
    monkeypatch.setattr(game, "now_ms", lambda: now[0])
    monkeypatch.setattr(game, "canonical_cards", lambda _db: list(range(1, 55)))
    monkeypatch.setattr(game.RNG, "sample", lambda numbers, size: list(numbers)[:size])
    owner = make_user(session)
    original = PlayerBoard(user_id=owner.privy_did, name="La consentida", card_ids=list(range(1, 17)))
    session.add(original)
    session.flush()
    session.add(CampaignBoardAsset(
        id="personal", user_id=owner.privy_did, player_board_id=original.id, name=original.name,
        copy_ids_json="[]", identity_numbers_json=json.dumps(original.card_ids),
    ))
    session.commit()
    host_headers = {"X-Test-User": owner.privy_did}
    host = payload(online_api.post("rooms", headers=host_headers, json={"name": "Mamá", "pocito": 5}))
    room = f"rooms/{host['code']}"
    guest = payload(online_api.post(f"{room}/join", json={"name": "Invitado"}))
    guest_auth = guest_headers(guest)
    requests = count()

    def action(name, headers, round_number=1, **fields):
        return online_api.post(f"{room}/actions", headers=headers, json={
            "action": name, "round": round_number, "request_id": f"test-{next(requests)}", **fields,
        })

    for round_number in range(1, 6):
        host_state = payload(action("ready", host_headers, round_number, board_ids=[str(original.id)]))
        guest_state = payload(action("ready", guest_auth, round_number, guest_table_count=2))
        expected_pattern = "full_board" if round_number == 5 else "line"
        assert host_state["pattern"] == guest_state["pattern"] == expected_pattern
        host_board = host_state["boards"][0]
        guest_board, other_board = guest_state["boards"]
        assert host_board["name"] == original.name
        assert host_board["cards"] == original.card_ids
        started = payload(action("start", host_headers, round_number))
        assert started["called"] == []
        assert not action("mark", host_headers, round_number, board_id=host_board["id"], cell=0).is_success

        required_cells = 16 if round_number == 5 else 4
        now[0] += 3000 + game.INTERVAL * (required_cells - 1)
        active = payload(online_api.get(room, headers=host_headers))
        guest_active = payload(online_api.get(room, headers=guest_auth))
        assert active["called"] == guest_active["called"] == list(range(1, required_cells + 1))
        for cell in range(required_cells):
            payload(action("mark", host_headers, round_number, cell=cell, board_id=host_board["id"]))
            guest_active = payload(action("mark", guest_auth, round_number, cell=cell, board_id=guest_board["id"]))
        assert next(b for b in guest_active["boards"] if b["id"] == other_board["id"])["marks"] == []

        claimed = payload(action("claim", host_headers, round_number, board_id=host_board["id"]))
        assert claimed["status"] == "claiming"
        now[0] += 1999
        payload(action("claim", guest_auth, round_number, board_id=guest_board["id"]))
        now[0] += 1
        finished = payload(online_api.get(room, headers=host_headers))
        assert finished["status"] == "finished"
        assert set(finished["winners"]) == {host["me"], guest["me"]}
        assert len(finished["winning_boards"]) == 2
        assert all(p["wins"] == round_number for p in finished["players"])
        payload(online_api.get(room, headers=guest_auth))
        results = session.exec(select(OnlineBoardResult)).all()
        assert len(results) == round_number
        assert all(r.board_id == "personal" and r.outcome == "victory" for r in results)
        if round_number < 5:
            payload(action("rematch", host_headers, round_number))
    assert sum(result.is_grand for result in results) == 1
    assert session.exec(select(CampaignCoinAccount)).all() == []
    assert session.exec(select(CampaignCoinEvent)).all() == []


def test_public_queue_prioritizes_people_and_labels_bots(online_api, session, monkeypatch):
    now = [1_000_000]
    monkeypatch.setattr(game, "now_ms", lambda: now[0])
    monkeypatch.setattr(game, "canonical_cards", lambda _db: list(range(1, 55)))
    queue = {"name": "Público", "pattern": "line"}

    def enqueue(index):
        player = make_user(session, privy_did=f"did:test:queue-{index}")
        table = PlayerBoard(user_id=player.privy_did, name="Favorita", card_ids=list(range(1, 17)))
        session.add(table)
        session.flush()
        session.add(CampaignBoardAsset(
            id=f"queue-table-{index}", user_id=player.privy_did, player_board_id=table.id,
            name=table.name, copy_ids_json="[]", identity_numbers_json=json.dumps(table.card_ids),
        ))
        session.commit()
        headers = {"X-Test-User": player.privy_did}
        return headers, payload(online_api.post("queue", headers=headers, json={
            **queue, "board_ids": [str(table.id)],
        }))

    assert online_api.post("queue", json={**queue, "board_ids": ["1"]}).status_code in (401, 403)
    first_auth, first = enqueue(1)
    room = f"rooms/{first['code']}"
    assert first["status"] == "waiting"
    assert not online_api.post(f"{room}/join", json={"name": "Invitado"}).is_success

    now[0] += 7_999
    _, second = enqueue(2)
    assert second["code"] == first["code"]
    assert second["status"] == "waiting"
    assert len(second["players"]) == 2
    assert not any(player["bot"] for player in second["players"])

    now[0] += 1
    started = payload(online_api.get(room, headers=first_auth))
    assert started["status"] == "playing"
    assert len(started["players"]) == 4
    assert sum(player["bot"] for player in started["players"]) == 2
    assert started["public"] is True

    now[0] += 240_000
    finished = payload(online_api.get(room, headers=first_auth))
    assert finished["status"] == "finished"
    replay = payload(online_api.post(f"{room}/actions", headers=first_auth, json={
        "action": "rematch", "round": finished["round"], "request_id": "public-rematch",
    }))
    assert replay["round"] == 2
    assert replay["pattern"] == "cuadrito"
    assert replay["waiting_ms"] == 8_000

    now[0] += 7_999
    waiting = payload(online_api.get(room, headers=first_auth))
    assert waiting["status"] == "waiting"
    assert waiting["waiting_ms"] == 1

    now[0] += 1
    replay_started = payload(online_api.get(room, headers=first_auth))
    assert replay_started["status"] == "playing"
    assert replay_started["waiting_ms"] == 0

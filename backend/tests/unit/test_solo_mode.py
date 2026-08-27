"""
test_solo_mode.py — Modo LOTERÍA SOLO interactiva (1 humano + 2-3 bots).

Cubre:
  - POST /multiplayer/solo: cobra la cuota y devuelve room_id
  - Las salas solo son privadas: no aparecen en el lobby
  - ws_manager.add_bot_players: bots en memoria con tablas válidas de 16
  - ws_manager._bot_turn: marcado probabilístico + detección de victoria de bot
  - resolve_solo_match: premio al humano / consolación si gana un bot
  - El scheduler nunca toca salas solo
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
from datetime import datetime, timedelta

import pytest
from sqlmodel import Session, select

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from conftest import make_user, make_wallet, make_card_pool  # noqa: E402

from app.api.v1.endpoints.multiplayer import (  # noqa: E402
    SoloRoomRequest,
    create_solo_room,
    get_lobby_status,
)
from app.core.config import frj_to_internal  # noqa: E402
from app.core.prices import MULTIPLAYER_ROOMS  # noqa: E402
from app.models.axolotito import Axolotito  # noqa: E402
from app.models.board import PlayerBoard  # noqa: E402
from app.models.economy import Wallet  # noqa: E402
from app.models.lobby_models import GameRoom, RoomRegistration  # noqa: E402
from app.services import ws_manager as wsm  # noqa: E402
from app.services.multiplayer_service import MultiplayerService  # noqa: E402
from app.services.ws_manager import (  # noqa: E402
    BOT_USER_PREFIX,
    GameSession,
    PlayerState,
    ws_manager,
)


# ───────────────────────────── helpers ─────────────────────────────────────

class _FakeRng:
    """RNG determinista para tests (mismo API que random.SystemRandom)."""

    def __init__(self, random_value: float = 0.0, uniform_value: float = 0.0):
        self._random_value = random_value
        self._uniform_value = uniform_value

    def random(self):
        return self._random_value

    def uniform(self, a, b):
        return self._uniform_value

    def sample(self, population, k):
        return list(population)[:k]

    def choice(self, seq):
        return list(seq)[0]

    def shuffle(self, seq):
        return None


async def _noop_sleep(_delay, *args, **kwargs):
    return None


@pytest.fixture
def clean_ws_sessions():
    """Deja el singleton ws_manager limpio antes y después del test."""
    ws_manager.sessions.clear()
    yield
    ws_manager.sessions.clear()


def _setup_player(session: Session, did: str = "did:privy:solo_player", frj: float = 1000.0):
    user = make_user(session, privy_did=did)
    make_wallet(session, user_id=did, gemas_alga=frj)
    cards = make_card_pool(session, count=20)
    card_ids = [c.id for c in cards]

    axo = Axolotito(
        name="Solito", user_id=did, status="idle",
        energy_current=100, stat_focus=50, stat_luck=10,
    )
    session.add(axo)
    board = PlayerBoard(user_id=did, name="Tabla Solo", card_ids=card_ids[:16])
    session.add(board)
    session.commit()
    session.refresh(axo)
    session.refresh(board)
    return user, axo, board, card_ids


def _make_solo_room(session: Session, axo: Axolotito, board: PlayerBoard,
                    room_key: str = "rookie_pool", play_mode: str = "manual") -> GameRoom:
    room = GameRoom(
        name="Solitario — Charco de Novatos",
        room_type="solo",
        entry_fee_gal=MULTIPLAYER_ROOMS[room_key]["fee"],
        status="waiting",
        host_id=axo.user_id,
        visibility="private",
        room_config=json.dumps({"solo": True, "room_key": room_key, "bot_count": 2}),
        created_at=datetime.utcnow() - timedelta(seconds=300),
    )
    session.add(room)
    session.commit()
    session.refresh(room)

    session.add(RoomRegistration(
        room_id=room.id,
        axolotito_id=axo.id,
        boards_json=json.dumps([board.id]),
        play_mode=play_mode,
    ))
    axo.status = "playing_manual"
    axo.escrow_balance_gal = frj_to_internal(MULTIPLAYER_ROOMS[room_key]["fee"])
    axo.bot_budget_axg = axo.escrow_balance_gal
    session.add(axo)
    session.commit()
    return room


# ───────────────────── (a) creación de sala solo ───────────────────────────

def test_create_solo_room_charges_fee_and_returns_room_id(session: Session):
    user, axo, board, _ = _setup_player(session)
    fee_int = frj_to_internal(MULTIPLAYER_ROOMS["rookie_pool"]["fee"])
    balance_before = session.exec(
        select(Wallet).where(Wallet.user_id == user.privy_did)
    ).first().frijolitos

    result = create_solo_room(
        SoloRoomRequest(axolotito_id=axo.id, board_id=board.id, room_key="rookie"),
        session=session,
        verified_user_id=user.privy_did,
    )

    assert "room_id" in result and isinstance(result["room_id"], int)
    room = session.get(GameRoom, result["room_id"])
    assert room.room_type == "solo"
    assert room.status == "waiting"
    assert room.visibility == "private"
    assert json.loads(room.room_config)["room_key"] == "rookie_pool"

    wallet = session.exec(select(Wallet).where(Wallet.user_id == user.privy_did)).first()
    assert wallet.frijolitos == balance_before - fee_int

    reg = session.exec(
        select(RoomRegistration).where(RoomRegistration.room_id == room.id)
    ).first()
    assert reg is not None
    assert reg.play_mode == "manual"
    assert json.loads(reg.boards_json) == [board.id]

    session.refresh(axo)
    assert axo.escrow_balance_gal == fee_int
    assert axo.status == "playing_manual"


# ───────────────────── (b) invisible en el lobby ───────────────────────────

def test_solo_room_not_listed_in_lobby(session: Session):
    user, axo, board, _ = _setup_player(session, did="did:privy:solo_lobby")
    create_solo_room(
        SoloRoomRequest(axolotito_id=axo.id, board_id=board.id),
        session=session,
        verified_user_id=user.privy_did,
    )

    # Sala pública de control: el lobby debe seguir listándola
    public_room = GameRoom(
        name="Charco de Novatos", room_type="rookie_pool",
        entry_fee_gal=10, status="waiting",
    )
    session.add(public_room)
    session.commit()

    lobby = get_lobby_status(session=session)
    listed_types = {r["room_type"] for r in lobby["salas_espera"]}
    assert "solo" not in listed_types
    assert "rookie_pool" in listed_types


# ───────────────────── (c) siembra de bots ─────────────────────────────────

def test_add_bot_players_creates_bots_with_valid_boards(session: Session, clean_ws_sessions):
    cards = make_card_pool(session, count=20)
    all_ids = {c.id for c in cards}

    bots = asyncio.run(ws_manager.add_bot_players(4242, n=3, session=session))

    assert len(bots) == 3
    game_session = ws_manager.get_session(4242)
    assert game_session.is_solo is True
    for bot in bots:
        assert bot.user_id.startswith(BOT_USER_PREFIX)
        assert bot.ws is None
        assert bot.connected is False
        assert bot.play_mode == "auto"
        board_id = bot.board_ids[0]
        board_cards = bot.board_card_ids[board_id]
        assert len(board_cards) == 16
        assert len(set(board_cards)) == 16
        assert set(board_cards).issubset(all_ids)

    # Los bots NO cuentan como jugadores conectados (no inflan el gate normal)
    assert ws_manager.get_player_count(4242) == 0

    # Idempotente: no duplica bots
    assert asyncio.run(ws_manager.add_bot_players(4242, n=3, session=session)) == []
    assert len(game_session.players) == 3


# ───────────────────── (d) turno de los bots ───────────────────────────────

def _solo_session_with_bot(marked: set[int] | None = None) -> tuple[GameSession, PlayerState]:
    game_session = GameSession(room_id=777, room_name="solo test", phase="playing", is_solo=True)
    bot = PlayerState(
        user_id=f"{BOT_USER_PREFIX}1",
        axolotito_id=-1,
        axo_name="Botito",
        board_ids=[-1],
        board_card_ids={-1: list(range(1, 17))},
        play_mode="auto",
        ws=None,
        connected=False,
    )
    if marked:
        bot.marked_indices[-1] = set(marked)
    game_session.players[bot.user_id] = bot
    return game_session, bot


def test_bot_turn_marks_when_rng_below_probability(monkeypatch):
    monkeypatch.setattr(wsm, "_rng", _FakeRng(random_value=0.0))
    game_session, bot = _solo_session_with_bot()
    game_session.cards_called = {1}

    asyncio.run(ws_manager._bot_turn(game_session, 1))

    assert bot.marked_indices[-1] == {0}
    assert game_session.phase == "playing"


def test_bot_turn_skips_when_rng_above_probability(monkeypatch):
    monkeypatch.setattr(wsm, "_rng", _FakeRng(random_value=0.99))
    game_session, bot = _solo_session_with_bot()
    game_session.cards_called = {1}

    asyncio.run(ws_manager._bot_turn(game_session, 1))

    assert bot.marked_indices.get(-1, set()) == set()


def test_bot_turn_declares_bot_victory(monkeypatch):
    monkeypatch.setattr(wsm, "_rng", _FakeRng(random_value=0.0, uniform_value=0.0))
    monkeypatch.setattr(asyncio, "sleep", _noop_sleep)

    ended: dict = {}

    async def _fake_end_game(room_id, winner_axo_id=None):
        ended["room_id"] = room_id
        ended["winner_axo_id"] = winner_axo_id

    monkeypatch.setattr(ws_manager, "_end_game", _fake_end_game)

    # Fila superior: falta solo el índice 3 (carta 4)
    game_session, bot = _solo_session_with_bot(marked={0, 1, 2})
    game_session.cards_called = {1, 2, 3, 4}

    asyncio.run(ws_manager._bot_turn(game_session, 4))

    assert bot.marked_indices[-1] == {0, 1, 2, 3}
    assert game_session.phase == "finished"
    assert game_session.winner_axo_id == -1
    assert game_session.win_type == "line"
    assert ended == {"room_id": 777, "winner_axo_id": -1}


def test_bot_victory_yields_to_human_shout_during_window(monkeypatch):
    """Si el humano gana durante la ventana de gracia, el bot no declara nada."""
    monkeypatch.setattr(wsm, "_rng", _FakeRng(random_value=0.0, uniform_value=0.0))

    game_session, bot = _solo_session_with_bot(marked={0, 1, 2})
    game_session.cards_called = {1, 2, 3, 4}

    async def _human_wins_during_window(_delay, *args, **kwargs):
        # Simula el grito válido del humano mientras el bot espera
        game_session.phase = "finished"
        game_session.winner_axo_id = 99

    monkeypatch.setattr(asyncio, "sleep", _human_wins_during_window)

    called: dict = {}

    async def _fake_declare(*args, **kwargs):
        called["declared"] = True

    monkeypatch.setattr(ws_manager, "_declare_winner", _fake_declare)

    asyncio.run(ws_manager._bot_turn(game_session, 4))

    assert "declared" not in called
    assert game_session.winner_axo_id == 99


# ───────────────────── (e)/(f) settlement ──────────────────────────────────

def test_human_victory_pays_room_prize(session: Session):
    user, axo, board, card_ids = _setup_player(session, did="did:privy:solo_win")
    room = _make_solo_room(session, axo, board)
    fee_int = frj_to_internal(MULTIPLAYER_ROOMS["rookie_pool"]["fee"])
    prize_int = frj_to_internal(MULTIPLAYER_ROOMS["rookie_pool"]["prize"])

    MultiplayerService.resolve_solo_match(
        room.id, axo.id, 12, {axo.id: [0, 1, 2, 3]}, card_ids[:12]
    )

    session.expire_all()
    refreshed_axo = session.get(Axolotito, axo.id)
    # escrow inicial = fee; el settle cobra la entrada y abona el premio
    assert refreshed_axo.escrow_balance_gal == fee_int - fee_int + prize_int
    assert refreshed_axo.status == "waiting_settlement"
    assert session.get(GameRoom, room.id).status == "finished"
    assert session.exec(
        select(RoomRegistration).where(RoomRegistration.room_id == room.id)
    ).first() is None


def test_bot_victory_pays_consolation_to_human(session: Session):
    user, axo, board, card_ids = _setup_player(session, did="did:privy:solo_loss")
    room = _make_solo_room(session, axo, board)
    fee_int = frj_to_internal(MULTIPLAYER_ROOMS["rookie_pool"]["fee"])
    consolation_int = frj_to_internal(MULTIPLAYER_ROOMS["rookie_pool"]["consolation"])

    # winner_axo_id negativo = bot (solo existe en memoria, sin Wallet)
    MultiplayerService.resolve_solo_match(
        room.id, -1, 12, {axo.id: [0, 1]}, card_ids[:12]
    )

    session.expire_all()
    refreshed_axo = session.get(Axolotito, axo.id)
    assert refreshed_axo.escrow_balance_gal == fee_int - fee_int + consolation_int
    assert refreshed_axo.status == "waiting_settlement"

    # El bot no tiene Wallet ni registro: nada se creó para él
    assert session.exec(select(Wallet).where(Wallet.user_id.like("bot_solo_%"))).first() is None
    assert session.get(GameRoom, room.id).status == "finished"


# ───────────────────── (g) scheduler ───────────────────────────────────────

def test_scheduler_skips_solo_rooms(session: Session, clean_ws_sessions):
    user, axo, board, _ = _setup_player(session, did="did:privy:solo_sched")
    # play_mode "auto" a propósito: sin la guarda explícita de sala solo,
    # el scheduler auto-simularía esta sala.
    room = _make_solo_room(session, axo, board, play_mode="auto")

    asyncio.run(MultiplayerService.process_waiting_rooms())

    session.expire_all()
    assert session.get(GameRoom, room.id).status == "waiting"
    assert session.exec(
        select(RoomRegistration).where(RoomRegistration.room_id == room.id)
    ).first() is not None

"""
test_multiplayer_manual_race.py — El scheduler no debe auto-simular salas
que están en modo manual (tiempo real) o que ya tienen una sesión WebSocket viva.

Bug: `process_waiting_rooms` arrancaba `simulate_multiplayer_match` mirando solo
tiempo/capacidad, ignorando `RoomRegistration.play_mode`. Resultado: carrera
entre la simulación AFK y la partida WebSocket sobre la misma sala.
"""
import asyncio
import json
import os
import sys
from datetime import datetime, timedelta

from sqlmodel import Session

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from conftest import make_user  # noqa: E402

from app.models.axolotito import Axolotito  # noqa: E402
from app.models.lobby_models import GameRoom, RoomRegistration  # noqa: E402
from app.services.multiplayer_service import (  # noqa: E402
    MultiplayerService,
    should_start_room,
)
from app.services.ws_manager import ws_manager  # noqa: E402


def _room_with_registration(session: Session, did: str, play_mode: str) -> GameRoom:
    user = make_user(session, privy_did=did)
    room = GameRoom(
        name="Charco de Novatos",
        room_type="rookie_pool",
        entry_fee_gal=10,
        status="waiting",
        # Suficientemente vieja como para disparar el arranque por timeout
        created_at=datetime.utcnow() - timedelta(seconds=300),
    )
    session.add(room)
    session.commit()
    session.refresh(room)

    axo = Axolotito(user_id=user.privy_did, name="Manualito", status="idle")
    session.add(axo)
    session.commit()
    session.refresh(axo)

    session.add(RoomRegistration(
        room_id=room.id,
        axolotito_id=axo.id,
        boards_json=json.dumps([1]),
        play_mode=play_mode,
    ))
    session.commit()
    return room


def test_room_would_start_by_timeout(session: Session):
    """Control: con 1 tabla y 300 s transcurridos, la sala SÍ cumple el timeout."""
    assert should_start_room(1, 300.0) is True


def test_manual_registration_blocks_auto_start(session: Session):
    room = _room_with_registration(session, "did:privy:mp_manual", "manual")

    asyncio.run(MultiplayerService.process_waiting_rooms())

    session.expire_all()
    refreshed = session.get(GameRoom, room.id)
    assert refreshed.status == "waiting", (
        "El scheduler auto-simuló una sala en modo manual (race con el WebSocket)."
    )


def test_live_ws_session_blocks_auto_start(session: Session):
    room = _room_with_registration(session, "did:privy:mp_ws", "auto")

    # Sesión WS viva para esa sala (el objeto exacto es irrelevante para la guarda)
    ws_manager.sessions[room.id] = object()
    try:
        asyncio.run(MultiplayerService.process_waiting_rooms())
    finally:
        ws_manager.sessions.pop(room.id, None)

    session.expire_all()
    refreshed = session.get(GameRoom, room.id)
    assert refreshed.status == "waiting", (
        "El scheduler auto-simuló una sala con sesión WebSocket activa."
    )

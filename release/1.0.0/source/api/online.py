"""Private, free tables. Room codes allow joining, never impersonation."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, Security
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, ConfigDict, Field
from sqlmodel import Session, select

from app.core.auth import get_verified_user_id, security
from app.core.config import settings
from app.core.limiter import limiter
from app.core.product_policy import require_feature
from app.database import get_session
from app.models.items import ItemCatalog
from app.models.user import User
from app.services import online_service as live
from app.services.campaign_journey_service import require_campaign_access

from app.services.name_policy import validate_name

router = APIRouter()


class Join(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(default="", max_length=32)


class Create(Join):
    pattern: Literal["line", "cuadrito", "esquinas", "pocito", "full_board"] = "line"
    pocito: Literal[0, 5, 10] = 0
    bot_count: int = Field(default=0, ge=0, le=3)


class Action(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["ready", "start", "leave", "mark", "claim", "rematch", "set_bots", "review", "emote", "repeat"]
    request_id: str = Field(min_length=1, max_length=64)
    round: int = Field(ge=1)
    board_id: str | None = None
    cell: int | None = Field(default=None, ge=0, le=15)
    board_ids: list[str] = Field(default_factory=list)
    axolotito_id: int | None = Field(default=None, gt=0, le=2147483647)
    guest_table_count: int = Field(default=1, ge=1, le=4)
    bot_count: int | None = Field(default=None, ge=0, le=3)
    emote: Literal["hello", "cheer", "nice", "wow"] | None = None


def enabled():
    return settings.PRODUCT_MODE == "non_gambling" and settings.ENABLE_FREE_GAMEPLAY and settings.ENABLE_FREE_ONLINE


def identity(request: Request, credentials: HTTPAuthorizationCredentials | None = Security(security),
             db: Session = Depends(get_session)):
    require_feature(enabled(), "free_online")
    token = request.headers.get("X-Online-Guest")
    if "authorization" in request.headers or "x-dev-user" in request.headers:
        if token or ("authorization" in request.headers and not credentials):
            raise HTTPException(401, "Credenciales incompatibles.")
        uid = get_verified_user_id(request, credentials)
        user = db.exec(select(User).where(User.privy_did == uid)).first()
        if not user:
            raise HTTPException(403, "Completa tu cuenta.")
        require_campaign_access(user)
        return uid, None
    return None, token


@router.get("/capability")
def capability(db: Session = Depends(get_session)):
    if not enabled():
        return {"enabled": False}
    ids = live.canonical_cards(db)
    items = db.exec(select(ItemCatalog).where(ItemCatalog.id.in_(ids))).all()
    names = {item.id: item.name for item in items}
    return {"enabled": True, "catalog": [dict(id=i, number=n, name=names[i]) for n, i in enumerate(ids, 1)]}


@router.get("/lobby")
@limiter.limit("60/minute")
def lobby(request: Request, response: Response, auth=Depends(identity), db: Session = Depends(get_session)):
    if not auth[0]:
        raise HTTPException(401, "Inicia sesión para consultar tus partidas.")
    response.headers["Cache-Control"] = "private, no-store"
    return live.lobby(db, auth[0])


@router.post("/rooms")
@limiter.limit("12/minute")
def create(request: Request, body: Create, auth=Depends(identity), db: Session = Depends(get_session)):
    room, p, token = live.new_room(db, auth[0], validate_name(body.name) if body.name.strip() else "", body.pattern, body.pocito, bot_count=body.bot_count)
    response = live.snapshot(room, p, live.now_ms(), token)
    db.add(room)
    db.commit()
    return response


@router.post("/rooms/{code}/join")
@limiter.limit("40/minute")
def join(request: Request, code: str, body: Join, auth=Depends(identity), db: Session = Depends(get_session)):
    room = live.get_room(db, code)
    if room.state.get("public"):
        raise HTTPException(403, "Entra por la fila pública.")
    if auth[1]:
        p, token = live.identify(room, *auth), None
    else:
        p, token = live.join_room(db, room, auth[0], validate_name(body.name) if body.name.strip() else "")
    now = live.now_ms()
    heartbeat = live.presence(room, p, now)
    changed = live.advance(db, room, now) or heartbeat
    response = live.snapshot(room, p, now, token)
    if changed or not auth[1]:
        live.save(db, room)
    return response


@router.get("/rooms/{code}")
def read(code: str, auth=Depends(identity), db: Session = Depends(get_session)):
    room = live.get_room(db, code)
    p = live.identify(room, *auth)
    now = live.now_ms()
    heartbeat = live.presence(room, p, now)
    changed = live.advance(db, room, now) or heartbeat
    if p not in room.state["players"]:
        live.save(db, room)
        raise HTTPException(403, "Tablas no disponibles. Vuelve a elegirlas.")
    response = live.snapshot(room, p, now)
    if changed:
        live.save(db, room)
    return response


@router.post("/rooms/{code}/actions")
@limiter.limit("1200/minute")
def actions(request: Request, code: str, body: Action, auth=Depends(identity), db: Session = Depends(get_session)):
    room = live.get_room(db, code)
    p = live.identify(room, *auth)
    now = live.now_ms()
    live.presence(room, p, now)
    changed = live.advance(db, room, now)
    if p not in room.state["players"]:
        live.save(db, room)
        raise HTTPException(403, "Tablas no disponibles. Vuelve a elegirlas.")
    if changed and room.state["status"] == "finished" and body.action not in ("rematch", "leave", "ready", "set_bots", "emote"):
        live.save(db, room)
        raise HTTPException(409, "La ronda terminó.")
    live.act(db, room, p, body, now)
    response = live.snapshot(room, p, now)
    live.save(db, room)
    return response


class Queue(Join):
    pattern: Literal["line"] = "line"
    board_ids: list[str] = Field(default_factory=list)
    spectate: bool = False
    waiting_only: bool = False


@router.post("/queue")
@limiter.limit("30/minute")
def queue(request: Request, body: Queue, auth=Depends(identity), db: Session = Depends(get_session)):
    return live.enqueue(db, auth[0], validate_name(body.name) if body.name.strip() else "", body.board_ids, spectate=body.spectate,
                        waiting_only=body.waiting_only)

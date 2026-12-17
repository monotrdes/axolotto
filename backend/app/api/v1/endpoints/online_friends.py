"""Account-only friends and private-table invitations."""
from datetime import datetime, timedelta
import json
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from app.api.v1.endpoints.online import identity
from app.core.limiter import limiter
from app.database import get_session
from app.models.online import OnlineRoom
from app.models.social import FriendRelation, FriendStatus, SocialActionLog, SocialActionType
from app.models.user import User
from app.services import online_service as live
from app.services.social_service import SocialService

router = APIRouter()


class FriendCode(BaseModel):
    code: UUID


class Invite(BaseModel):
    friend_id: int = Field(gt=0)


def account(auth=Depends(identity)):
    if not auth[0]:
        raise HTTPException(401, "Inicia sesión para usar tus amistades.")
    return auth[0]


def user_by_uid(db, uid):
    return db.exec(select(User).where(User.privy_did == uid)).one()


@router.get("/friends")
def list_friends(uid=Depends(account), db: Session = Depends(get_session)):
    user = user_by_uid(db, uid)
    relations = db.exec(select(FriendRelation).where(
        (FriendRelation.user_a == uid) | (FriendRelation.user_b == uid)
    )).all()
    friends, pending, invites = [], [], []
    active = {}
    for relation in relations:
        peer_uid = relation.user_b if relation.user_a == uid else relation.user_a
        if relation.status == FriendStatus.ACTIVE:
            peer = user_by_uid(db, peer_uid)
            active[peer_uid] = peer.nickname or "Explorador"
            friends.append({"id": relation.id, "name": active[peer_uid]})
        elif relation.status == FriendStatus.PENDING and relation.user_b == uid:
            pending.append({"id": relation.id, "name": user_by_uid(db, peer_uid).nickname or "Explorador"})
    if active:
        seen = set()
        logs = db.exec(select(SocialActionLog).where(
            SocialActionLog.target_id == uid,
            SocialActionLog.actor_id.in_(list(active)),
            SocialActionLog.action_type == SocialActionType.GAME_INVITE_SENT,
            SocialActionLog.created_at >= datetime.utcnow() - timedelta(minutes=5),
        ).order_by(SocialActionLog.created_at.desc()).limit(30)).all()
        for log in logs:
            code = json.loads(log.metadata_json).get("online_room")
            if not isinstance(code, str) or code in seen:
                continue
            seen.add(code)
            room = db.get(OnlineRoom, code)
            if room and room.expires_ms > live.now_ms() and room.state["status"] == "waiting":
                invites.append({"code": code, "name": active[log.actor_id]})
    return {"code": str(user.id), "friends": friends, "pending": pending, "invites": invites}


@router.post("/friends/request")
@limiter.limit("12/minute")
def request_friend(request: Request, body: FriendCode, uid=Depends(account), db: Session = Depends(get_session)):
    target = db.get(User, body.code)
    if not target:
        raise HTTPException(404, "Código de amistad desconocido.")
    SocialService.send_friend_request(db, uid, target.privy_did)
    return {"ok": True}


@router.post("/friends/{relation_id}/accept")
def accept_friend(relation_id: int, uid=Depends(account), db: Session = Depends(get_session)):
    SocialService.accept_friend_request(db, uid, relation_id)
    return {"ok": True}


@router.post("/rooms/{code}/invite")
@limiter.limit("20/minute")
def invite_friend(request: Request, code: str, body: Invite, uid=Depends(account), db: Session = Depends(get_session)):
    room = live.get_room(db, code)
    player = live.identify(room, uid, None)
    if room.state["status"] != "waiting" or room.state["host"] != player["id"] or room.state.get("public"):
        raise HTTPException(409, "Solo el anfitrión puede invitar a una mesa privada que esté esperando.")
    relation = db.get(FriendRelation, body.friend_id)
    if not relation or relation.status != FriendStatus.ACTIVE or uid not in (relation.user_a, relation.user_b):
        raise HTTPException(404, "Amistad desconocida.")
    peer = relation.user_b if relation.user_a == uid else relation.user_a
    db.add(SocialActionLog(actor_id=uid, target_id=peer, action_type=SocialActionType.GAME_INVITE_SENT,
                          metadata_json=json.dumps({"online_room": room.code})))
    db.commit()
    return {"ok": True}

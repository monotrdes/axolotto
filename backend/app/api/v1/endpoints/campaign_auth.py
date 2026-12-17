"""Dual-proof legacy linking. Deliberately independent of gameplay bootstrap."""
from __future__ import annotations

from typing import Optional
from hashlib import sha256
import json
import re
from datetime import datetime, timezone
from secrets import compare_digest, token_urlsafe
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Security
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from fastapi.security import HTTPAuthorizationCredentials
from sqlmodel import Session, select
from sqlalchemy import func, text
from sqlalchemy.exc import IntegrityError
from app.core.config import settings
from app.core.auth import get_verified_user_id, security, verify_supabase_token, verify_privy_token
from app.database import engine
from app.models.auth_identity import AuthIdentity
from app.models.campaign_journey import CampaignJourney
from app.models.user import User

router = APIRouter()


@router.get("/owner-dashboard")
def owner_dashboard(user_id: str = Depends(get_verified_user_id)):
    if not settings.CAMPAIGN_OWNER_ID or user_id != f"account:{settings.CAMPAIGN_OWNER_ID}":
        raise HTTPException(403, "Este panel está reservado al propietario de Axolotto.")
    from app.services.campaign_owner_dashboard import dashboard

    with Session(engine) as session:
        return JSONResponse(content=dashboard(session), headers={"Cache-Control": "private, no-store"})


class BetaProtectionProof(BaseModel):
    supabase_token: str = Field(min_length=20, max_length=16384)


@router.post("/protect-beta")
def protect_beta(body: BetaProtectionProof,
                 credentials: Optional[HTTPAuthorizationCredentials] = Security(security)):
    from app.services.campaign_service import _require_campaign_enabled

    _require_campaign_enabled()
    token = credentials.credentials if credentials else ""
    if not token.startswith("axo_beta_") or len(token) != 52:
        raise HTTPException(401, "Abre la partida original en este navegador para protegerla.")
    claims = verify_supabase_token(body.supabase_token)
    email = claims.get("email")
    if not isinstance(email, str) or not any(
        isinstance(method, dict) and method.get("method") == "otp"
        for method in claims.get("amr", [])
    ):
        raise HTTPException(403, "Abre el enlace de verificación que recibiste por correo.")
    with Session(engine) as session:
        guest = session.exec(select(AuthIdentity).where(
            AuthIdentity.provider == "campaign-beta",
            AuthIdentity.subject == sha256(token.encode()).hexdigest(),
        )).first()
        if not guest:
            raise HTTPException(401, "Tu acceso original no está disponible.")
        user = session.exec(select(User).where(User.id == guest.user_id).with_for_update()).one()
        journey = session.get(CampaignJourney, user.privy_did)
        state = json.loads(journey.state_json) if journey else {}
        contact = state.get("beta_contact") or {}
        if contact.get("email", "").casefold() != email.casefold():
            raise HTTPException(409, "Confirma el mismo correo que guardaste en tu perfil de beta.")
        identity = session.exec(select(AuthIdentity).where(
            AuthIdentity.provider == "supabase", AuthIdentity.subject == claims["sub"],
        )).first()
        previous = session.exec(select(AuthIdentity.id).where(
            AuthIdentity.provider == "supabase", AuthIdentity.user_id == user.id,
            AuthIdentity.subject != claims["sub"],
        )).first()
        if previous or (identity and identity.user_id != user.id):
            raise HTTPException(409, "Ese acceso ya está vinculado a una cuenta. No se fusionaron partidas.")
        if not identity:
            session.add(AuthIdentity(provider="supabase", subject=claims["sub"], user_id=user.id))
        state["beta_contact"] = {**contact, "verified": True}
        journey.state_json = json.dumps(state)
        session.add(journey)
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            raise HTTPException(409, "No se completó el vínculo. Vuelve a intentarlo.")
        return {"linked": True}


@router.get("/protected-beta")
def protected_beta(credentials: Optional[HTTPAuthorizationCredentials] = Security(security)):
    if not credentials:
        raise HTTPException(401, "Inicia sesión para continuar.")
    claims = verify_supabase_token(credentials.credentials)
    with Session(engine) as session:
        identity = session.exec(select(AuthIdentity).where(
            AuthIdentity.provider == "supabase", AuthIdentity.subject == claims["sub"],
        )).first()
        if not identity or not session.exec(select(AuthIdentity.id).where(
            AuthIdentity.provider == "campaign-beta", AuthIdentity.user_id == identity.user_id,
        )).first():
            raise HTTPException(403, "Esta cuenta no tiene una invitación vinculada.")
    return {"allowed": True}


class BetaContact(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    news_opt_in: bool = False

    def record(self) -> dict:
        email = self.email.strip()
        if not re.fullmatch(r"[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+", email):
            raise HTTPException(422, "Escribe un correo válido.")
        return {
            "email": email, "verified": False,
            "news_opt_in": self.news_opt_in,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }


class BetaInvite(BetaContact):
    code: str = Field(min_length=16, max_length=128)


@router.post("/beta-join")
def beta_join(body: BetaInvite):
    from app.services.campaign_service import _require_campaign_enabled

    _require_campaign_enabled()
    expected = settings.CAMPAIGN_BETA_INVITE
    if not expected or not compare_digest(body.code.encode(), expected.encode()):
        raise HTTPException(403, "La invitación de beta no está disponible.")
    contact = body.record()
    with Session(engine) as session:
        if session.get_bind().dialect.name == "postgresql":
            session.execute(text("SELECT pg_advisory_xact_lock(854221019)"))
        total = session.exec(select(func.count()).select_from(AuthIdentity).where(
            AuthIdentity.provider == "campaign-beta"
        )).one()
        if total >= 80:
            raise HTTPException(409, "La ronda de beta ya se llenó.")
        account = uuid4()
        token = "axo_beta_" + token_urlsafe(32)
        session.add(User(id=account, privy_did=f"account:{account}"))
        session.flush()
        session.add(AuthIdentity(provider="campaign-beta", user_id=account,
                                 subject=sha256(token.encode()).hexdigest()))
        session.add(CampaignJourney(user_id=f"account:{account}", referral_code=account.hex[:16],
                                    state_json=json.dumps({"beta_contact": contact})))
        session.commit()
    return {"access_token": token, "account_id": str(account)}


class LegacyProof(BaseModel):
    privy_token: str = Field(min_length=20, max_length=16384)


@router.post("/link-legacy")
def link_legacy(body: LegacyProof, credentials: Optional[HTTPAuthorizationCredentials] = Security(security)):
    if not credentials:
        raise HTTPException(401, "Inicia sesión con tu nueva cuenta primero.")
    subject = verify_supabase_token(credentials.credentials)["sub"]
    legacy_key = verify_privy_token(body.privy_token)["sub"]
    with Session(engine) as session:
        user = session.exec(select(User).where(User.privy_did == legacy_key).with_for_update()).first()
        if not user:
            raise HTTPException(404, "No encontramos una cuenta anterior con ese acceso.")
        identity = session.exec(select(AuthIdentity).where(AuthIdentity.provider == "supabase", AuthIdentity.subject == subject)).first()
        if identity and identity.user_id != user.id:
            raise HTTPException(409, "Este acceso ya tiene otra cuenta. No se fusionan colecciones automáticamente; contacta soporte.")
        if not identity:
            session.add(AuthIdentity(provider="supabase", subject=subject, user_id=user.id))
            try:
                session.commit()
            except IntegrityError:
                session.rollback()
                raise HTTPException(409, "El acceso ya fue vinculado. Vuelve a iniciar sesión.")
        return {"linked": True, "user_id": str(user.id)}

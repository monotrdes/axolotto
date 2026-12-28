"""One-time, free launch gift. A reservation never establishes or merges accounts."""
import json
from hashlib import sha256
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import text
from sqlmodel import Session, select

from app.core.auth import verify_supabase_token
from app.models.auth_identity import AuthIdentity
from app.models.campaign_collection import CampaignPackGrant, CampaignCardIdentity
from app.services import campaign_journey_service as journey
from app.services.campaign_collection_service import BASE_SEASON_ID, RNG


def _badge(db: Session, user, granted_now=False):
    # A player's own reset destroys the pack, but never the one-time receipt.
    receipt = db.execute(text("""
        SELECT g.id, g.status FROM public.campaign_og_claim_2026 c
        LEFT JOIN public.campaign_pack_grant g
          ON g.id=c.grant_id AND g.user_id=:uid AND g.grant_key='launch-og-v1'
        WHERE c.account_id=:account
    """), {"account": user.id, "uid": user.privy_did}).first()
    if receipt is None:
        return None
    return {"badge": "OG", "granted_now": granted_now, "pack_id": receipt.id,
            "sealed": receipt.status == "sealed", "card_count": 5}


def _add_pack(db, uid, pack_id, key, title, identities):
    db.add(CampaignPackGrant(
        id=pack_id, user_id=uid, grant_key=key, title=title,
        season_id=BASE_SEASON_ID, card_count=5,
        result_json=json.dumps({"identities": RNG.sample(identities, 5), "copies": []})))


def _claim(db: Session, uid, authorization):
    from app.api.v1.endpoints.campaign_auth import _confirmed_user, _verified_google_identity
    token = (authorization or "").partition(" ")[2]
    if not token or token.startswith("axo_beta_"):
        return None
    # The normal endpoint dependency has already authenticated this request.
    try:
        claims = verify_supabase_token(token)
    except HTTPException:
        return None
    sub = claims["sub"]
    email = claims.get("email")
    methods = {m.get("method") for m in (claims.get("amr") or [])
               if isinstance(m, dict) and isinstance(m.get("method"), str)}
    if not isinstance(email, str) or not email or not methods.intersection({"otp", "oauth", "password"}):
        return None
    email_key = sha256(email.strip().lower().encode()).digest()
    user = journey._user(db, uid)
    if not db.exec(select(AuthIdentity.id).where(
            AuthIdentity.provider == "supabase", AuthIdentity.subject == sub,
            AuthIdentity.user_id == user.id)).first():
        return None
    candidate = db.execute(text("""
        SELECT ticket FROM public.campaign_og_eligible_2026
        WHERE account_id=:id OR email_key=:key
        ORDER BY account_id IS NULL LIMIT 1
    """), {"id": user.id, "key": email_key}).scalar_one_or_none()
    if not candidate:
        return None
    # Do not hold player locks while talking to the auth provider.
    db.rollback()
    try:
        confirmed = _confirmed_user(token, claims)
    except HTTPException:
        # Provider unavailability must not interrupt play. Retry next bootstrap.
        return None
    if not (methods.intersection({"otp", "password"}) or
            ("oauth" in methods and _verified_google_identity(confirmed))):
        return None
    user = journey._user(db, uid)
    prior = _badge(db, user)
    if prior:
        return prior
    if not db.exec(select(AuthIdentity.id).where(
            AuthIdentity.provider == "supabase", AuthIdentity.subject == sub,
            AuthIdentity.user_id == user.id)).first():
        return None
    ids = db.exec(select(CampaignCardIdentity.number)).all()
    if sorted(ids) != list(range(1, 55)):
        return None
    pack_id = str(uuid4())
    # Immutable reservations. Unique ticket AND recipient protect concurrent tabs,
    # even if two independent validated identities match the same legacy address.
    row = db.execute(text("""
        INSERT INTO public.campaign_og_claim_2026 (ticket, account_id, grant_id)
        SELECT ticket, :id, :grant FROM public.campaign_og_eligible_2026
        WHERE ticket=:ticket AND (account_id=:id OR email_key=:key)
        ON CONFLICT DO NOTHING RETURNING grant_id
    """), {"id": user.id, "key": email_key, "grant": pack_id, "ticket": candidate}).first()
    if not row:
        return _badge(db, user)
    base = db.exec(select(CampaignPackGrant.id).where(
        CampaignPackGrant.grant_key == "welcome-v1", CampaignPackGrant.user_id == uid)).first()
    if not base:
        base = str(uuid4())
        _add_pack(db, uid, base, "welcome-v1", "Sobrecito de bienvenida", list(ids))
        record, state = journey._journey(db, user)
        state["welcome_claimed"] = True
        state["grants"]["welcome_pack"] = base
        journey._save(db, record, state)
    _add_pack(db, uid, pack_id, "launch-og-v1", "Sobre OG", list(ids))
    db.flush()
    badge = _badge(db, user, granted_now=True)
    db.commit()
    return badge


def decorate(db: Session, uid: str, data: dict, authorization=None):
    user = journey._user(db, uid)
    badge = _badge(db, user)
    if not badge and authorization:
        badge = _claim(db, uid, authorization)
    data["og"] = data["profile"]["og"] = badge
    if badge and badge["granted_now"]:
        data["starter"]["welcome_pack"] = True
    return data

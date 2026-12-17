import jwt
import logging
from typing import Optional
from fastapi import Depends, HTTPException, Security, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jwt import PyJWKClient
from app.core.config import settings

logger = logging.getLogger("auth")

security = HTTPBearer(auto_error=False)

# Cache for the JWK client to avoid recreating it on every request
_jwks_client: Optional[PyJWKClient] = None
_supabase_jwks: dict[str, PyJWKClient] = {}


def verify_supabase_token(token: str) -> dict:
    """Only trust the configured issuer and its asymmetric signing keys."""
    issuer = settings.SUPABASE_URL.rstrip("/") + "/auth/v1"
    if not settings.SUPABASE_URL:
        raise HTTPException(503, "El acceso de campaña todavía no está configurado.")
    try:
        client = _supabase_jwks.setdefault(issuer, PyJWKClient(issuer + "/.well-known/jwks.json"))
        key = client.get_signing_key_from_jwt(token)
        payload = jwt.decode(token, key.key, algorithms=["ES256", "RS256"],
                             audience=settings.SUPABASE_JWT_AUDIENCE, issuer=issuer,
                             options={"require": ["sub", "exp", "iat", "iss", "aud"]})
        if not isinstance(payload.get("sub"), str) or not payload["sub"] or payload.get("role") != "authenticated" or payload.get("is_anonymous"):
            raise jwt.InvalidTokenError("Account required")
        return payload
    except Exception:
        raise HTTPException(401, "La sesión no es válida o ha caducado. Vuelve a entrar.")


def verify_privy_token(token: str) -> dict:
    try:
        client = get_jwks_client()
        if not client:
            raise jwt.InvalidTokenError("Legacy access not configured")
        key = client.get_signing_key_from_jwt(token)
        return jwt.decode(token, key.key, algorithms=["ES256"], audience=settings.PRIVY_APP_ID,
                          issuer="privy.io", options={"require": ["sub", "exp", "iss", "aud"]})
    except Exception:
        raise HTTPException(401, "No fue posible verificar tu acceso anterior.")


def resolve_supabase_account(payload: dict, session) -> str:
    import uuid
    from datetime import datetime, timezone
    from sqlalchemy.exc import IntegrityError
    from sqlmodel import select
    from app.models.auth_identity import AuthIdentity
    from app.models.user import User
    query = select(AuthIdentity).where(AuthIdentity.provider == "supabase", AuthIdentity.subject == payload["sub"])
    identity = session.exec(query).first()
    if identity:
        user = session.get(User, identity.user_id)
        if not user:
            raise HTTPException(401, "Cuenta no disponible.")
        return user.privy_did
    account_id = uuid.uuid4()
    user = User(id=account_id, privy_did=f"account:{account_id}", email=payload.get("email"), created_at=datetime.now(timezone.utc))
    session.add(user)
    session.flush()
    session.add(AuthIdentity(provider="supabase", subject=payload["sub"], user_id=account_id))
    try:
        session.commit()
        return user.privy_did
    except IntegrityError:
        # Concurrent first requests race on the identity's unique constraint.
        session.rollback()
        identity = session.exec(query).first()
        if not identity:
            raise
        return session.get(User, identity.user_id).privy_did

def get_jwks_client() -> Optional[PyJWKClient]:
    global _jwks_client
    if _jwks_client is not None:
        return _jwks_client
    
    if settings.PRIVY_APP_ID:
        url = f"https://auth.privy.io/api/v1/apps/{settings.PRIVY_APP_ID}/jwks.json"
        _jwks_client = PyJWKClient(url)
        return _jwks_client
    return None

def get_verified_user_id(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Security(security)
) -> str:
    """
    Verify the configured provider and resolve the stable application account key.
    Legacy Privy subjects stay unchanged; Supabase subjects never become foreign keys.
    """
    user_id = None
    if not credentials:
        if settings.ALLOW_DEV_AUTH and settings.BLOCKCHAIN_MODE == "local":
            user_id = request.headers.get("X-Dev-User")
            if not user_id:
                raise HTTPException(status_code=401, detail="Token de autorización ausente.")
            if user_id != "local:campaign-player":
                raise HTTPException(status_code=401, detail="Cuenta local no reconocida.")
            from sqlmodel import Session, select
            from app.database import engine
            from app.models.user import User
            with Session(engine) as session:
                if not session.exec(select(User).where(User.privy_did == user_id)).first():
                    session.add(User(privy_did=user_id, email=None))
                    try:
                        session.commit()
                    except Exception:
                        session.rollback()
                        if not session.exec(select(User).where(User.privy_did == user_id)).first():
                            raise
        else:
            raise HTTPException(status_code=401, detail="Token de autorización ausente.")
    else:
        token = credentials.credentials
        # The unverified issuer is used ONLY to select a verifier, never as proof.
        # Unknown issuers fail closed; no token can fall back to local dev auth.
        try:
            issuer = ("campaign-beta" if token.startswith("axo_beta_")
                      else jwt.decode(token, options={"verify_signature": False}).get("iss"))
        except jwt.InvalidTokenError:
            raise HTTPException(status_code=401, detail="Token inválido.")
        if issuer == "campaign-beta":
            user_id = verify_campaign_guest(token, request)
        elif settings.SUPABASE_URL and issuer == settings.SUPABASE_URL.rstrip("/") + "/auth/v1":
            from sqlmodel import Session
            from app.database import engine
            with Session(engine) as session:
                user_id = resolve_supabase_account(verify_supabase_token(token), session)
        elif issuer == "privy.io":
            user_id = verify_privy_token(token)["sub"]
        else:
            raise HTTPException(status_code=401, detail="Proveedor de acceso no reconocido.")

    if user_id:
        import os
        import json
        banned_path = os.path.join(os.path.dirname(__file__), "..", "services", "banned_dids.json")
        if os.path.exists(banned_path):
            try:
                with open(banned_path, "r") as f:
                    banned_list = json.load(f)
                    if user_id in banned_list:
                        raise HTTPException(status_code=403, detail="Tu cuenta está suspendida por el administrador.")
            except HTTPException:
                raise
            except Exception:
                pass
        return user_id

    raise HTTPException(status_code=401, detail="Token de autorización inválido.")


def verify_campaign_guest(token: str, request: Request) -> str:
    from hashlib import sha256
    from sqlmodel import Session, select
    from app.database import engine
    from app.models.auth_identity import AuthIdentity
    from app.models.user import User

    path = request.url.path
    if not path.startswith(("/api/v1/campaign/", "/api/v1/campaign-journey/", "/api/v1/online/")):
        raise HTTPException(403, "Este acceso solo sirve para la campaña.")
    if len(token) != 52:
        raise HTTPException(401, "Tu acceso de beta no es válido.")
    digest = sha256(token.encode()).hexdigest()
    with Session(engine) as session:
        identity = session.exec(select(AuthIdentity).where(
            AuthIdentity.provider == "campaign-beta", AuthIdentity.subject == digest,
        )).first()
        user = session.get(User, identity.user_id) if identity else None
        if not user:
            raise HTTPException(401, "Tu acceso de beta no es válido.")
        return user.privy_did


def require_admin(user_id: str = Depends(get_verified_user_id)) -> str:
    admin_dids = settings.admin_dids
    if not admin_dids:
        raise HTTPException(status_code=503, detail="Admin no configurado en este servidor.")
    if user_id not in admin_dids:
        raise HTTPException(status_code=403, detail="Acceso de administrador requerido.")
    return user_id


def verify_no_active_game(
    user_id: str = Depends(get_verified_user_id)
) -> str:
    """
    Verifica que el usuario no tenga una partida multijugador activa en curso.
    Si está en partida, lanza HTTP 409 Conflict.
    """
    from sqlmodel import Session, select
    from app.database import engine
    from app.models.lobby_models import RoomRegistration, GameRoom
    from app.models.axolotito import Axolotito

    with Session(engine) as session:
        active_game = session.exec(
            select(RoomRegistration)
            .join(GameRoom, RoomRegistration.room_id == GameRoom.id)
            .join(Axolotito, RoomRegistration.axolotito_id == Axolotito.id)
            .where(Axolotito.user_id == user_id)
            .where(GameRoom.status == "playing")
        ).first()

        if active_game:
            raise HTTPException(
                status_code=409,
                detail="IN_GAME_LOCK: Tienes una partida activa en curso. Completa el juego actual para interactuar con el resto del sistema."
            )
    return user_id


def require_tutorial(user) -> None:
    """
    Verifica que el usuario haya completado el tutorial.
    Bloquea CUALQUIER acción del juego hasta que el tutorial esté terminado.
    Excepciones: perfil, auth, dev, admin, y el propio tutorial.
    """
    if not getattr(user, "tutorial_completed", False):
        raise HTTPException(
            status_code=403,
            detail="TUTORIAL_REQUIRED: Debes completar el tutorial antes de explorar el mundo de Axolotto.",
        )


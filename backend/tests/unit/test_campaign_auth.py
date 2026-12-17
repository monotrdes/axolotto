import jwt
from datetime import datetime, timezone
import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from starlette.requests import Request
from sqlmodel import Session, select
from app.core import auth
from app.models.auth_identity import AuthIdentity
from app.models.user import User


def test_identity_is_stable_not_provider_subject(session):
    payload = {"sub": "provider-subject", "email": "same@example.com"}
    first = auth.resolve_supabase_account(payload, session)
    assert first.startswith("account:")
    assert auth.resolve_supabase_account(payload, session) == first
    assert len(session.exec(select(AuthIdentity)).all()) == 1


def test_matching_email_never_merges_accounts(session):
    old = User(privy_did="did:privy:old", email="same@example.com", created_at=datetime.now(timezone.utc))
    session.add(old); session.commit()
    key = auth.resolve_supabase_account({"sub": "new", "email": old.email}, session)
    assert key != old.privy_did


def test_unknown_issuer_cannot_use_development_jwt_fallback(monkeypatch):
    monkeypatch.setattr(auth.settings, "ALLOW_DEV_AUTH", True)
    monkeypatch.setattr(auth.settings, "BLOCKCHAIN_MODE", "local")
    token = jwt.encode({"sub": "admin", "iss": "attacker"}, "secret", algorithm="HS256")
    with pytest.raises(HTTPException) as error:
        auth.get_verified_user_id(Request({"type": "http", "headers": []}), HTTPAuthorizationCredentials(scheme="Bearer", credentials=token))
    assert error.value.status_code == 401


def test_explicit_local_account_is_created_only_in_local_dev(engine, monkeypatch):
    monkeypatch.setattr(auth.settings, "ALLOW_DEV_AUTH", True)
    monkeypatch.setattr(auth.settings, "BLOCKCHAIN_MODE", "local")
    scope = {"type": "http", "headers": [(b"x-dev-user", b"local:campaign-player")]}
    assert auth.get_verified_user_id(Request(scope), None) == "local:campaign-player"
    with Session(engine) as session:
        assert session.exec(select(User).where(User.privy_did == "local:campaign-player")).one()
    bad = {"type": "http", "headers": [(b"x-dev-user", b"local:another-user")]}
    with pytest.raises(HTTPException) as error:
        auth.get_verified_user_id(Request(bad), None)
    assert error.value.status_code == 401


def test_supabase_requires_signature_and_claims(monkeypatch):
    monkeypatch.setattr(auth.settings, "SUPABASE_URL", "https://project.supabase.co")
    class FakeClient:
        def get_signing_key_from_jwt(self, token):
            raise jwt.InvalidTokenError("invalid signature")
    monkeypatch.setitem(auth._supabase_jwks, "https://project.supabase.co/auth/v1", FakeClient())
    with pytest.raises(HTTPException) as error:
        auth.verify_supabase_token("forged")
    assert error.value.status_code == 401


@pytest.mark.parametrize("overrides", [{"aud": "wrong"}, {"iss": "https://attacker/auth/v1"}, {"exp": 1}, {"is_anonymous": True}, {"role": "service_role"}])
def test_supabase_rejects_invalid_claims(monkeypatch, overrides):
    import time
    from types import SimpleNamespace
    from cryptography.hazmat.primitives.asymmetric import ec
    private = ec.generate_private_key(ec.SECP256R1())
    issuer = "https://project.supabase.co/auth/v1"
    monkeypatch.setattr(auth.settings, "SUPABASE_URL", "https://project.supabase.co")
    class Client:
        def get_signing_key_from_jwt(self, token):
            return SimpleNamespace(key=private.public_key())
    monkeypatch.setitem(auth._supabase_jwks, issuer, Client())
    claims = {"sub": "verified", "aud": "authenticated", "iss": issuer, "iat": int(time.time()), "exp": int(time.time()) + 300, "role": "authenticated"}
    valid = jwt.encode(claims, private, algorithm="ES256")
    assert auth.verify_supabase_token(valid)["sub"] == "verified"
    claims.update(overrides)
    with pytest.raises(HTTPException) as error:
        auth.verify_supabase_token(jwt.encode(claims, private, algorithm="ES256"))
    assert error.value.status_code == 401


def test_legacy_link_preserves_account_and_is_idempotent(session, monkeypatch):
    from app.api.v1.endpoints import campaign_auth
    old = User(privy_did="did:privy:recover", created_at=datetime.now(timezone.utc))
    session.add(old); session.commit()
    monkeypatch.setattr(campaign_auth, "engine", session.get_bind())
    monkeypatch.setattr(campaign_auth, "verify_supabase_token", lambda token: {"sub": "new-login"})
    monkeypatch.setattr(campaign_auth, "verify_privy_token", lambda token: {"sub": old.privy_did})
    body = campaign_auth.LegacyProof(privy_token="legacy-proof-token-verified")
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="new-proof")
    assert campaign_auth.link_legacy(body, credentials)["linked"]
    assert campaign_auth.link_legacy(body, credentials)["user_id"] == str(old.id)
    assert auth.resolve_supabase_account({"sub": "new-login"}, session) == old.privy_did


def test_legacy_link_rejects_existing_other_account(session, monkeypatch):
    from app.api.v1.endpoints import campaign_auth
    old = User(privy_did="did:privy:recover-conflict", created_at=datetime.now(timezone.utc))
    session.add(old); session.commit()
    original = auth.resolve_supabase_account({"sub": "already-created"}, session)
    monkeypatch.setattr(campaign_auth, "engine", session.get_bind())
    monkeypatch.setattr(campaign_auth, "verify_supabase_token", lambda token: {"sub": "already-created"})
    monkeypatch.setattr(campaign_auth, "verify_privy_token", lambda token: {"sub": old.privy_did})
    with pytest.raises(HTTPException) as error:
        campaign_auth.link_legacy(campaign_auth.LegacyProof(privy_token="legacy-proof-token-verified"), HTTPAuthorizationCredentials(scheme="Bearer", credentials="new-proof"))
    assert error.value.status_code == 409
    assert auth.resolve_supabase_account({"sub": "already-created"}, session) == original

"""
test_f2p_hatch.py — POST /api/v1/f2p/hatch

El huevo durmiente F2P se despierta consumiendo Fragmentos Astrales
(F2PService.FRAGMENTS_TO_HATCH) y crea la incubación del Webito de iniciación.
"""
import os
import sys

import pytest
from fastapi import HTTPException
from sqlmodel import Session, select

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from conftest import make_user, make_item  # noqa: E402

from app.api.v1.endpoints.f2p import hatch_egg  # noqa: E402
from app.models.items import ItemType, WebitoIncubation  # noqa: E402
from app.models.economy import TransactionLedger, TransactionType  # noqa: E402
from app.services.f2p_service import F2PService  # noqa: E402


def _user_with_fragments(session: Session, did: str, fragments: int):
    user = make_user(session, privy_did=did)
    user.f2p_astral_fragments = fragments
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def test_hatch_happy_path(session: Session):
    egg = make_item(session, "Huevo Común", ItemType.EGG)
    user = _user_with_fragments(
        session, "did:privy:hatch_ok", F2PService.FRAGMENTS_TO_HATCH + 5
    )

    result = hatch_egg(session=session, verified_user_id=user.privy_did)

    assert result["hatched"] is True
    assert result["fragments_spent"] == F2PService.FRAGMENTS_TO_HATCH
    assert result["fragments_remaining"] == 5
    assert result["item_id"] == egg.id

    # Fragmentos consumidos en el usuario
    session.refresh(user)
    assert user.f2p_astral_fragments == 5

    # Incubación creada
    incubations = session.exec(
        select(WebitoIncubation).where(WebitoIncubation.user_id == user.privy_did)
    ).all()
    assert len(incubations) == 1
    assert incubations[0].id == result["incubation_id"]
    assert incubations[0].item_id == egg.id

    # Ledger de auditoría
    ledger = session.exec(
        select(TransactionLedger).where(TransactionLedger.user_id == user.privy_did)
    ).all()
    assert len(ledger) == 1
    assert ledger[0].tx_type == TransactionType.WEBITO_UNLOCK
    assert ledger[0].amount == 0


def test_hatch_insufficient_fragments(session: Session):
    make_item(session, "Huevo Común", ItemType.EGG)
    user = _user_with_fragments(
        session, "did:privy:hatch_poor", F2PService.FRAGMENTS_TO_HATCH - 1
    )

    with pytest.raises(HTTPException) as exc:
        hatch_egg(session=session, verified_user_id=user.privy_did)

    assert exc.value.status_code == 400
    assert "insuficientes" in exc.value.detail.lower()

    # Nada se consumió ni se creó
    session.refresh(user)
    assert user.f2p_astral_fragments == F2PService.FRAGMENTS_TO_HATCH - 1
    assert session.exec(
        select(WebitoIncubation).where(WebitoIncubation.user_id == user.privy_did)
    ).all() == []

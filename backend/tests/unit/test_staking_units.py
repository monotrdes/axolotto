"""
test_staking_units.py — Regresión de UNIDADES en staking (bug 10,000×).

Tras VULN-06 el wallet guarda enteros en unidad mínima (1 FRJ = 10^4).
Las tasas de staking (`hourly_rate`, `accrued_unclaimed`) son FRJ *humanos*.
Estos tests fijan la frontera: el wallet y el ledger reciben
`frj_to_internal(valor_humano)`, y las respuestas/mensajes muestran humano.

También cubre:
  - claim_all_staking solo toca Axolotitos realmente stakeados.
  - claim_staking_reward rechaza Axolotitos que no están en staking.
  - Doble claim no duplica saldo.
"""
import os
import re
import sys
from datetime import datetime, timedelta

import pytest
from fastapi import HTTPException
from sqlmodel import Session, select

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from conftest import make_user, make_wallet, make_card_pool  # noqa: E402

from app.core.config import frj_to_display, frj_to_internal  # noqa: E402
from app.models.axolotito import Axolotito  # noqa: E402
from app.models.board import PlayerBoard  # noqa: E402
from app.models.economy import CurrencyType, TransactionLedger, Wallet  # noqa: E402
from app.services.staking_service import StakingService  # noqa: E402
from app.services.board.staking_service import claim_staking_operation  # noqa: E402


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

# Axolotito por defecto (pink, level 1, partes comunes) → 0.115 FRJ/h
DEFAULT_RATE = 0.115


def _staked_axo(
    session: Session,
    user_id: str,
    name: str = "Staker",
    hours_ago: float = 6.0,
    status: str = "studying",
) -> Axolotito:
    axo = Axolotito(
        user_id=user_id,
        name=name,
        status=status,
        last_staking_claim=datetime.utcnow() - timedelta(hours=hours_ago),
        accrued_unclaimed=0.0,
    )
    session.add(axo)
    session.commit()
    session.refresh(axo)
    return axo


def _active_user(session: Session, did: str):
    user = make_user(session, privy_did=did)
    user.last_play_date = datetime.utcnow()
    user.cave_level = 3
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def _wallet_frj(session: Session, user_id: str) -> int:
    wallet = session.exec(select(Wallet).where(Wallet.user_id == user_id)).first()
    session.refresh(wallet)
    return wallet.frijolitos


# ---------------------------------------------------------------------------
# 1–5: claim de un Axolotito
# ---------------------------------------------------------------------------

def test_claim_credits_internal_units_not_human(session: Session):
    """6 h × 0.115 FRJ/h = 0.69 FRJ → 6900 unidades mínimas (no 0.69, no 6.9e7)."""
    user = _active_user(session, "did:privy:units_a")
    make_wallet(session, user.privy_did, gemas_alga=0.0)
    axo = _staked_axo(session, user.privy_did, hours_ago=6.0)

    StakingService.claim_staking_reward(session, axo.id, user)

    expected = frj_to_internal(DEFAULT_RATE * 6.0)  # 6900
    assert abs(_wallet_frj(session, user.privy_did) - expected) <= 1


def test_claim_wallet_delta_matches_returned_human_value(session: Session):
    """Invariante exacta: wallet_delta == frj_to_internal(claimed_frj)."""
    user = _active_user(session, "did:privy:units_b")
    make_wallet(session, user.privy_did, gemas_alga=0.0)
    axo = _staked_axo(session, user.privy_did, hours_ago=4.0)

    result = StakingService.claim_staking_reward(session, axo.id, user)

    assert _wallet_frj(session, user.privy_did) == frj_to_internal(result["claimed_frj"])


def test_claim_is_not_inflated_by_10000x(session: Session):
    """Regresión directa del bug: acreditar humano sobre unidad mínima."""
    user = _active_user(session, "did:privy:units_c")
    make_wallet(session, user.privy_did, gemas_alga=0.0)
    axo = _staked_axo(session, user.privy_did, hours_ago=12.0)

    StakingService.claim_staking_reward(session, axo.id, user)

    credited = _wallet_frj(session, user.privy_did)
    # Cap = 12 h × 0.115 = 1.38 FRJ → 13800 unidades. El bug daba 1.38 (o 1e4×).
    assert credited <= frj_to_internal(DEFAULT_RATE * 12.0) + 1
    assert credited >= frj_to_internal(DEFAULT_RATE * 12.0) - 1


def test_claim_ledger_amount_in_internal_units(session: Session):
    """El ledger guarda unidad mínima entera, igual que el wallet."""
    user = _active_user(session, "did:privy:units_d")
    make_wallet(session, user.privy_did, gemas_alga=0.0)
    axo = _staked_axo(session, user.privy_did, hours_ago=6.0)

    StakingService.claim_staking_reward(session, axo.id, user)

    ledger = session.exec(
        select(TransactionLedger).where(TransactionLedger.user_id == user.privy_did)
    ).all()
    assert len(ledger) == 1
    assert ledger[0].currency == CurrencyType.FRIJOLITO
    assert ledger[0].amount == _wallet_frj(session, user.privy_did)
    assert isinstance(ledger[0].amount, int)


def test_claim_message_shows_human_value(session: Session):
    """El mensaje al jugador muestra FRJ humano (0.69), nunca 6900."""
    user = _active_user(session, "did:privy:units_e")
    make_wallet(session, user.privy_did, gemas_alga=0.0)
    axo = _staked_axo(session, user.privy_did, hours_ago=6.0)

    result = StakingService.claim_staking_reward(session, axo.id, user)

    credited = _wallet_frj(session, user.privy_did)
    human = frj_to_display(credited)
    assert 0.0 < human < 2.0

    # La cifra que aparece en el mensaje es la humana, no la unidad mínima.
    shown = re.search(r"([\d.]+)\s*FRJ", result["message"])
    assert shown is not None, result["message"]
    assert float(shown.group(1)) == pytest.approx(human, abs=1e-4)
    assert float(shown.group(1)) != credited


# ---------------------------------------------------------------------------
# 6–8: semántica de claim (status, doble claim, claim_all)
# ---------------------------------------------------------------------------

def test_claim_rejects_axolotito_not_staked(session: Session):
    user = _active_user(session, "did:privy:units_f")
    make_wallet(session, user.privy_did, gemas_alga=0.0)
    axo = _staked_axo(session, user.privy_did, hours_ago=6.0, status="idle")

    with pytest.raises(HTTPException) as exc:
        StakingService.claim_staking_reward(session, axo.id, user)

    assert exc.value.status_code == 400
    assert _wallet_frj(session, user.privy_did) == 0


def test_double_claim_does_not_duplicate(session: Session):
    user = _active_user(session, "did:privy:units_g")
    make_wallet(session, user.privy_did, gemas_alga=0.0)
    axo = _staked_axo(session, user.privy_did, hours_ago=6.0)

    StakingService.claim_staking_reward(session, axo.id, user)
    after_first = _wallet_frj(session, user.privy_did)

    StakingService.claim_staking_reward(session, axo.id, user)
    after_second = _wallet_frj(session, user.privy_did)

    # El segundo claim acumula, como mucho, un puñado de milisegundos de renta.
    assert after_second - after_first <= 1
    assert after_second < after_first * 2


def test_claim_all_only_touches_staked_axolotitos(session: Session):
    """Los Axolotitos 'idle' no se reclaman aunque tengan id más bajo."""
    user = _active_user(session, "did:privy:units_h")
    make_wallet(session, user.privy_did, gemas_alga=0.0)

    idle_1 = _staked_axo(session, user.privy_did, "Idle1", status="idle")
    idle_2 = _staked_axo(session, user.privy_did, "Idle2", status="idle")
    staked = _staked_axo(session, user.privy_did, "Studying", status="studying")

    result = StakingService.claim_all_staking(session, user)

    claimed_ids = [a["axolotito_id"] for a in result["axolotitos"]]
    assert claimed_ids == [staked.id]

    session.refresh(idle_1)
    session.refresh(idle_2)
    # Los idle conservan su timestamp original (no fueron tocados)
    assert idle_1.accrued_unclaimed == 0.0
    assert idle_2.accrued_unclaimed == 0.0

    # Total acreditado = 1 axolotito, en unidad mínima
    expected = frj_to_internal(DEFAULT_RATE * 6.0)
    assert abs(_wallet_frj(session, user.privy_did) - expected) <= 1


def test_claim_all_total_is_human_and_matches_wallet(session: Session):
    user = _active_user(session, "did:privy:units_i")
    make_wallet(session, user.privy_did, gemas_alga=0.0)
    _staked_axo(session, user.privy_did, "A", status="studying")
    _staked_axo(session, user.privy_did, "B", status="studying")

    result = StakingService.claim_all_staking(session, user)

    assert len(result["axolotitos"]) == 2
    credited = _wallet_frj(session, user.privy_did)
    assert abs(frj_to_internal(result["total_claimed_frj"]) - credited) <= 2
    # Valor humano razonable, no inflado
    assert 0.0 < result["total_claimed_frj"] < 5.0


# ---------------------------------------------------------------------------
# 10: staking de tablas (board/staking_service)
# ---------------------------------------------------------------------------

def test_board_claim_credits_internal_units(session: Session):
    """4 cartas comunes (0.05 c/u) × nivel 1 (×1.1) = 0.22 FRJ/h."""
    user = _active_user(session, "did:privy:units_j")
    make_wallet(session, user.privy_did, gemas_alga=0.0)
    cards = make_card_pool(session, 4)

    board = PlayerBoard(
        user_id=user.privy_did,
        name="Tabla Staking",
        level=1,
        card_ids=[c.id for c in cards],
        last_staking_claim=datetime.utcnow() - timedelta(hours=5),
    )
    session.add(board)
    session.commit()
    session.refresh(board)

    result = claim_staking_operation(board.id, user.privy_did, session)

    expected = frj_to_internal(0.05 * 4 * 1.1 * 5.0)  # 1.1 FRJ → 11000
    credited = _wallet_frj(session, user.privy_did)
    assert abs(credited - expected) <= 2
    assert credited == frj_to_internal(result["claimed_amount"])
    assert f"{frj_to_display(credited):.2f}" in result["mensaje"]

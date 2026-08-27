"""Fase 2 — la rareza importa: drops de sobrecito ponderados por rareza impresa.

Se prueba `pick_weighted_cards` directamente (no el endpoint) para poder correr
miles de aperturas simuladas sin tocar la BD.
"""
import os
import sys
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../.."))

from app.core.config import RARITY_DROP_WEIGHTS
from app.core.rarity_map import RARITY_ES, rarity_from_es, rarity_label_es
from app.models.items import Rarity
from app.services.shop_service import FIESTA_CARDS, NIDO_CARDS, pick_weighted_cards


class FakeCard:
    """Stand-in ligero de ItemCatalog (solo lo que mira el sampler)."""

    def __init__(self, card_id: int, name: str, rarity: Rarity):
        self.id = card_id
        self.name = name
        self.rarity = rarity


# Pool de prueba con las 5 rarezas — proporciones tipo mazo real.
POOL_COMPOSITION = [
    (Rarity.COMMON, 20),
    (Rarity.RARE, 20),
    (Rarity.EPIC, 10),
    (Rarity.LEGENDARY, 5),
    (Rarity.MYTHIC, 3),
]


def _build_pool():
    pool, next_id = [], 1
    for rarity, count in POOL_COMPOSITION:
        for _ in range(count):
            pool.append(FakeCard(next_id, f"{rarity.value}-{next_id}", rarity))
            next_id += 1
    return pool


# ── (a) Estadístico ────────────────────────────────────────────────────────

def test_weighted_distribution_respects_rarity_order():
    """Con el RNG real, commons > rares > epics > legendaries > mythics."""
    pool = _build_pool()
    counts = Counter()
    for _ in range(2000):
        for card in pick_weighted_cards(pool, 7):
            counts[card.rarity] += 1

    assert (
        counts[Rarity.COMMON]
        > counts[Rarity.RARE]
        > counts[Rarity.EPIC]
        > counts[Rarity.LEGENDARY]
        > counts[Rarity.MYTHIC]
    ), f"Orden de rarezas roto: {counts}"

    total_picks = sum(counts.values())
    assert total_picks == 2000 * 7

    # Proporción teórica de un pick (peso common / peso total del pool).
    total_weight = sum(RARITY_DROP_WEIGHTS[r.value] * n for r, n in POOL_COMPOSITION)
    expected_common = (RARITY_DROP_WEIGHTS["common"] * 20) / total_weight
    observed_common = counts[Rarity.COMMON] / total_picks
    assert abs(observed_common - expected_common) <= 0.10 * expected_common, (
        f"Proporción de commons {observed_common:.3f} fuera de ±10% de {expected_common:.3f}"
    )


# ── (b) Pity floor ─────────────────────────────────────────────────────────

class _AlwaysCommonRng:
    """RNG mockeado: siempre elige el primer common disponible del population."""

    def choices(self, population, weights=None, k=1):
        commons = [c for c in population if c.rarity == Rarity.COMMON]
        return [commons[0] if commons else population[0]]


def test_pity_floor_upgrades_last_pick_when_all_common():
    pool = _build_pool()
    picked = pick_weighted_cards(pool, 7, rng=_AlwaysCommonRng())

    assert len(picked) == 7
    assert all(c.rarity == Rarity.COMMON for c in picked[:6])
    assert picked[-1].rarity != Rarity.COMMON, "El pity floor no subió el último pick a rare+"
    assert len({c.id for c in picked}) == 7


def test_pity_floor_noop_when_pool_has_no_rare_plus():
    """Si el pool filtrado es 100% common, el sobre se queda en commons."""
    pool = [FakeCard(i, f"common-{i}", Rarity.COMMON) for i in range(1, 21)]
    picked = pick_weighted_cards(pool, 7, rng=_AlwaysCommonRng())

    assert len(picked) == 7
    assert all(c.rarity == Rarity.COMMON for c in picked)


# ── (c) Sin reemplazo ──────────────────────────────────────────────────────

def test_no_duplicate_cards_in_a_pack():
    pool = _build_pool()
    for _ in range(300):
        picked = pick_weighted_cards(pool, 7)
        assert len(picked) == 7
        assert len({c.id for c in picked}) == 7, "Se repitió un catalog_id dentro del sobre"


# ── (d) Pool temático ──────────────────────────────────────────────────────

def test_thematic_pool_is_respected():
    """El sampler nunca saca cartas fuera del pool temático que recibe."""
    rarities = [Rarity.COMMON, Rarity.RARE, Rarity.EPIC, Rarity.LEGENDARY, Rarity.MYTHIC]
    todas = [
        FakeCard(i, name, rarities[i % len(rarities)])
        for i, name in enumerate(sorted(FIESTA_CARDS | NIDO_CARDS), start=1)
    ]
    fiesta_pool = [c for c in todas if c.name in FIESTA_CARDS]
    assert len(fiesta_pool) >= 7

    for _ in range(100):
        for card in pick_weighted_cards(fiesta_pool, 7):
            assert card.name in FIESTA_CARDS
            assert card.name not in NIDO_CARDS


# ── (e) Tier Mítica + mapping ES ───────────────────────────────────────────

def test_mythic_tier_and_spanish_mapping():
    assert Rarity.MYTHIC.value == "mythic"
    assert RARITY_DROP_WEIGHTS["mythic"] == 1
    assert RARITY_DROP_WEIGHTS["mythic"] < RARITY_DROP_WEIGHTS["legendary"]

    assert rarity_label_es(Rarity.MYTHIC) == "Mítica"
    assert rarity_label_es("mythic") == "Mítica"
    assert rarity_from_es("Mítica") == Rarity.MYTHIC

    # Todos los tiers del enum tienen etiqueta ES y peso de drop.
    for rarity in Rarity:
        assert rarity.value in RARITY_ES
        assert rarity.value in RARITY_DROP_WEIGHTS
        assert rarity_from_es(rarity_label_es(rarity)) == rarity

    # Rareza desconocida → fallback a Común (nunca revienta).
    assert rarity_label_es(None) == "Común"
    assert rarity_from_es("Escarlata Cuántica") == Rarity.COMMON

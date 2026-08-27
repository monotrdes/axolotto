"""Mapping canónico EN↔ES de la RAREZA IMPRESA de una carta.

Doctrina: el enum estático `Rarity` (app/models/items.py) es la "rareza impresa"
— fija por carta, y es la que manda en drops de sobres, staking de tablas y El
Reciclón. El sistema dinámico de `app/services/rarity_service.py` (labels ES con
5 tiers propios) mide "escasez de mercado" y es SOLO para display. No se fusionan.
"""
from typing import Union

from app.models.items import Rarity

RARITY_ES: dict[str, str] = {
    Rarity.COMMON.value: "Común",
    Rarity.RARE.value: "Rara",
    Rarity.EPIC.value: "Épica",
    Rarity.LEGENDARY.value: "Legendaria",
    Rarity.MYTHIC.value: "Mítica",
}

RARITY_EN: dict[str, str] = {es: en for en, es in RARITY_ES.items()}


def rarity_label_es(rarity: Union[Rarity, str, None]) -> str:
    """Devuelve la etiqueta ES de una rareza impresa. Fallback: 'Común'."""
    key = str(getattr(rarity, "value", rarity) or "").lower()
    return RARITY_ES.get(key, RARITY_ES[Rarity.COMMON.value])


def rarity_from_es(label: Union[str, None]) -> Rarity:
    """Inverso de `rarity_label_es`. Fallback: Rarity.COMMON."""
    return Rarity(RARITY_EN.get((label or "").strip(), Rarity.COMMON.value))

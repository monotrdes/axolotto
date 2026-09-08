"""Modelos de la Fase 3 del MVP — "Quemar la colección completa".

El jugador que posee las 54 cartas distintas puede quemarlas para reclamar un
premio físico impreso en 3D (fulfillment manual por Tridyland). A cambio recibe
la carta trofeo #55 "El Coleccionista", no vendible.

- `PhysicalEdition` — una edición limitada del premio físico (cap + contador).
- `CollectionClaim` — el reclamo de un jugador sobre una edición. El UNIQUE
  (user_id, edition_id) es la protección anti-replay: un jugador solo puede
  reclamar una vez por edición.
"""
from datetime import datetime
from typing import Dict, Optional

from sqlalchemy import UniqueConstraint
from sqlmodel import JSON, Field, SQLModel


class PhysicalEdition(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True)
    description: Optional[str] = None

    edition_cap: int = Field(default=100)      # cuántas piezas existen de esta edición
    claimed_count: int = Field(default=0)      # cuántas se han reclamado ya

    # kit_config: reglas del kit de quema. Claves esperadas:
    #   requires_distinct_cards (int) · consume_per_card (int)
    #   prefer_non_shiny (bool)       · trophy_item_id (int | None)
    kit_config: Optional[Dict] = Field(default={}, sa_type=JSON)

    tridyland_sku: str                          # SKU en la tienda del dueño (Tridyland)
    is_active: bool = Field(default=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class CollectionClaim(SQLModel, table=True):
    __table_args__ = (
        UniqueConstraint("user_id", "edition_id", name="uq_collectionclaim_user_edition"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: str = Field(foreign_key="user.privy_did", index=True)
    edition_id: int = Field(foreign_key="physicaledition.id", index=True)
    edition_number: int                         # 1..edition_cap, asignado al reclamar

    # pending_address → confirmed → printing → shipped → delivered
    status: str = Field(default="pending_address", index=True)

    # PII: nunca se escribe a logs. Ver collection_service._sanitize_shipping.
    shipping_info: Optional[Dict] = Field(default=None, sa_type=JSON)

    # Auditoría de la quema: qué filas de inventario y con qué flags se consumieron,
    # más el trophy_item_id y el edition_number (PlayerInventory no tiene metadata).
    burn_snapshot: Optional[Dict] = Field(default=None, sa_type=JSON)

    created_at: datetime = Field(default_factory=datetime.utcnow)
    shipped_at: Optional[datetime] = Field(default=None)

"""rarity: añadir tier MYTHIC y marcar las 3 cartas míticas del catálogo

Revision ID: e8a2c5d9f1b7
Revises: d7c9a1f4b3e2
Create Date: 2026-08-26

Fase 2 del MVP — "que la rareza importe".

`itemcatalog.rarity` es un ENUM nativo de Postgres (`rarity`, creado en
7fd8d97ca83c con los NOMBRES del enum Python: COMMON/RARE/EPIC/LEGENDARY),
así que añadir `Rarity.MYTHIC` requiere `ALTER TYPE ... ADD VALUE`. Va en un
autocommit_block porque el nuevo label no puede usarse en la misma transacción
que lo crea.

Seed idempotente: las cartas #1, #6 y #21 (por `item_metadata.numero_loteria`,
estable frente a renombres del mazo) pasan a MYTHIC.
"""
from typing import Sequence, Union

from alembic import op

revision: str = 'e8a2c5d9f1b7'
down_revision: Union[str, Sequence[str], None] = 'd7c9a1f4b3e2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

MYTHIC_NUMEROS = ('1', '6', '21')  # El Axolotl / La Tlanchana (La sirena) / El Chacmool (La mano)


def upgrade() -> None:
    if op.get_bind().dialect.name != 'postgresql':
        return

    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE rarity ADD VALUE IF NOT EXISTS 'MYTHIC'")

    op.execute(
        "UPDATE itemcatalog SET rarity = 'MYTHIC' "
        "WHERE item_type = 'CARD' "
        "AND item_metadata->>'numero_loteria' IN {} "
        "AND rarity <> 'MYTHIC'".format(MYTHIC_NUMEROS)
    )


def downgrade() -> None:
    # Postgres no soporta DROP VALUE en un enum; solo revertimos los datos.
    if op.get_bind().dialect.name != 'postgresql':
        return
    op.execute(
        "UPDATE itemcatalog SET rarity = 'LEGENDARY' "
        "WHERE item_type = 'CARD' AND rarity = 'MYTHIC'"
    )

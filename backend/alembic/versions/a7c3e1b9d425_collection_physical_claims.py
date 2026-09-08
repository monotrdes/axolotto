"""Fase 3 MVP: quema de colección → premio físico (Tridyland)

Revision ID: a7c3e1b9d425
Revises: e8a2c5d9f1b7
Create Date: 2026-08-26

Crea:
  - `physicaledition`  — edición limitada del premio impreso en 3D (cap + contador).
  - `collectionclaim`  — reclamo del jugador. UNIQUE (user_id, edition_id) = anti-replay.
  - valor `COLLECTION_BURN` en el enum nativo `transactiontype`.

Seed idempotente:
  - Carta trofeo #55 "El Coleccionista" (CARD / MYTHIC / is_sellable=False).
  - Edición #1 "Axolotl Dorado — Primera Edición" (cap 100, SKU AXO-GOLD-ED1).

Nota sobre el enum: `transactiontype` guarda los NOMBRES del enum de Python
(BURN, VIP_GAL_EXPIRED…), por eso se añade 'COLLECTION_BURN' en mayúsculas.
El `ADD VALUE` va en autocommit_block porque Postgres no permite usar un label
nuevo en la misma transacción que lo crea.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7c3e1b9d425'
down_revision: Union[str, Sequence[str], None] = 'e8a2c5d9f1b7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


TROPHY_NAME = 'El Coleccionista'
TROPHY_DESCRIPTION = (
    'Trofeo de la Fase 3: prueba de haber quemado las 54 cartas de la Lotería '
    'Axolotto para reclamar un premio físico. No se puede vender ni intercambiar.'
)
EDITION_NAME = 'Axolotl Dorado — Primera Edición'
EDITION_DESCRIPTION = (
    'Figura del Axolotl Dorado impresa en 3D por Tridyland. '
    'Se obtiene quemando las 54 cartas de la Lotería Axolotto.'
)
EDITION_SKU = 'AXO-GOLD-ED1'
EDITION_CAP = 100
KIT_CONFIG_JSON = (
    '{"requires_distinct_cards": 54, "consume_per_card": 1, '
    '"prefer_non_shiny": true, "trophy_item_id": null}'
)


def upgrade() -> None:
    is_postgres = op.get_bind().dialect.name == 'postgresql'

    if is_postgres:
        with op.get_context().autocommit_block():
            op.execute("ALTER TYPE transactiontype ADD VALUE IF NOT EXISTS 'COLLECTION_BURN'")

    op.create_table(
        'physicaledition',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('description', sa.String(), nullable=True),
        sa.Column('edition_cap', sa.Integer(), nullable=False, server_default='100'),
        sa.Column('claimed_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('kit_config', sa.JSON(), nullable=True),
        sa.Column('tridyland_sku', sa.String(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_physicaledition_name'), 'physicaledition', ['name'], unique=False)

    op.create_table(
        'collectionclaim',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=False),
        sa.Column('edition_id', sa.Integer(), nullable=False),
        sa.Column('edition_number', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(), nullable=False, server_default='pending_address'),
        sa.Column('shipping_info', sa.JSON(), nullable=True),
        sa.Column('burn_snapshot', sa.JSON(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('shipped_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['edition_id'], ['physicaledition.id'], ),
        sa.ForeignKeyConstraint(['user_id'], ['user.privy_did'], ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'edition_id', name='uq_collectionclaim_user_edition'),
    )
    op.create_index(op.f('ix_collectionclaim_user_id'), 'collectionclaim', ['user_id'], unique=False)
    op.create_index(op.f('ix_collectionclaim_edition_id'), 'collectionclaim', ['edition_id'], unique=False)
    op.create_index(op.f('ix_collectionclaim_status'), 'collectionclaim', ['status'], unique=False)

    if not is_postgres:
        # Los seeds usan sintaxis/enums de Postgres; en SQLite (tests) las tablas
        # se crean con SQLModel.metadata y los datos los siembra el fixture.
        return

    # --- Seed idempotente: carta trofeo #55 ---
    op.execute(
        sa.text(
            "INSERT INTO itemcatalog "
            "(name, description, item_type, rarity, price_axg, price_gal, "
            " is_active, is_sellable, item_metadata, times_called) "
            "SELECT :name, :descr, 'CARD', 'MYTHIC', NULL, NULL, true, false, "
            "       CAST(:meta AS json), 0 "
            "WHERE NOT EXISTS ("
            "  SELECT 1 FROM itemcatalog "
            "  WHERE item_type = 'CARD' "
            "    AND (name = :name OR item_metadata->>'numero_loteria' = '55')"
            ")"
        ).bindparams(
            name=TROPHY_NAME,
            descr=TROPHY_DESCRIPTION,
            meta='{"numero_loteria": 55, "trophy": true}',
        )
    )
    # Si ya existía (seed previo), garantizar que no sea vendible.
    op.execute(
        "UPDATE itemcatalog SET is_sellable = false "
        "WHERE item_type = 'CARD' AND item_metadata->>'trophy' = 'true'"
    )

    # --- Seed idempotente: edición física #1 ---
    op.execute(
        sa.text(
            "INSERT INTO physicaledition "
            "(name, description, edition_cap, claimed_count, kit_config, "
            " tridyland_sku, is_active, created_at) "
            "SELECT :name, :descr, :cap, 0, CAST(:kit AS json), :sku, true, NOW() "
            "WHERE NOT EXISTS (SELECT 1 FROM physicaledition WHERE name = :name)"
        ).bindparams(
            name=EDITION_NAME,
            descr=EDITION_DESCRIPTION,
            cap=EDITION_CAP,
            kit=KIT_CONFIG_JSON,
            sku=EDITION_SKU,
        )
    )


def downgrade() -> None:
    op.drop_index(op.f('ix_collectionclaim_status'), table_name='collectionclaim')
    op.drop_index(op.f('ix_collectionclaim_edition_id'), table_name='collectionclaim')
    op.drop_index(op.f('ix_collectionclaim_user_id'), table_name='collectionclaim')
    op.drop_table('collectionclaim')
    op.drop_index(op.f('ix_physicaledition_name'), table_name='physicaledition')
    op.drop_table('physicaledition')
    # Postgres no soporta DROP VALUE en un enum: 'COLLECTION_BURN' se queda.

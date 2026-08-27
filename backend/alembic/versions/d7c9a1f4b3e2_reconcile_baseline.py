"""reconcile baseline — replica el DDL imperativo que corría en main.py al arranque

Revision ID: d7c9a1f4b3e2
Revises: c72e0f3576ed
Create Date: 2026-08-26 00:00:00.000000

Contexto
--------
Hasta ahora `backend/app/main.py` ejecutaba ~430 líneas de DDL imperativo en
cada arranque (`SQLModel.metadata.create_all`, `ALTER TYPE ... ADD VALUE`,
`ALTER TABLE ... ADD COLUMN` guardados con `information_schema`, constraints).
Ese bloque quedó detrás del flag `settings.RUN_LEGACY_STARTUP_DDL` (default
False): la fuente de verdad del esquema pasa a ser Alembic.

Esta migración copia LITERALMENTE esos statements, manteniendo sus guardas de
idempotencia (IF NOT EXISTS / information_schema / pg_constraint), para que un
deploy limpio con solo `alembic upgrade head` quede equivalente al que producía
el arranque legacy.

NO incluye (manual data backfill, ya aplicado en prod)
-----------------------------------------------------
Los siguientes `UPDATE` de datos del bloque legacy quedan FUERA a propósito:

  1. transactionledger.item_id ← inferido por nombre de ítem:
       UPDATE transactionledger SET item_id = :item_id
       WHERE item_id IS NULL AND description LIKE '%<nombre del ítem>%';
  2. "user".cave_level ← webito_slots_unlocked:
       UPDATE "user" SET cave_level = webito_slots_unlocked
       WHERE cave_level = 1 AND webito_slots_unlocked > 1;
  3. itemcatalog.item_metadata ← 'numero_loteria' / 'first_edition' para las 54
     cartas de lotería (reparación de metadata de cartas viejas).

También queda fuera la creación de tablas nuevas (`SQLModel.metadata.create_all`):
las tablas las crean las migraciones específicas de cada modelo.

La limpieza `UPDATE axolotito SET assigned_board_id = NULL WHERE ... NOT IN
(SELECT id FROM playerboard)` SÍ se conserva porque es prerrequisito del FK que
se crea a continuación (sin ella el ADD CONSTRAINT falla).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd7c9a1f4b3e2'
down_revision: Union[str, Sequence[str], None] = 'c72e0f3576ed'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ---------------------------------------------------------------------------
# Helpers — mismas guardas de idempotencia que usaba main.py
# ---------------------------------------------------------------------------

def _existing_columns(conn, table: str) -> set:
    rows = conn.execute(
        sa.text(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name = :t;"
        ),
        {"t": table},
    ).fetchall()
    return {row[0] for row in rows}


def _quoted(table: str) -> str:
    return '"user"' if table == "user" else table


def _add_columns_if_missing(conn, table: str, cols: Sequence) -> None:
    existing = _existing_columns(conn, table)
    for col_name, col_type in cols:
        if col_name not in existing:
            conn.execute(
                sa.text(f'ALTER TABLE {_quoted(table)} ADD COLUMN {col_name} {col_type};')
            )


def _add_enum_values(values: Sequence, enum_name: str) -> None:
    """ALTER TYPE ... ADD VALUE requiere autocommit (no puede ir en una tx)."""
    with op.get_context().autocommit_block():
        conn = op.get_bind()
        for val in values:
            conn.execute(
                sa.text(f"ALTER TYPE {enum_name} ADD VALUE IF NOT EXISTS '{val}'")
            )


def upgrade() -> None:
    conn = op.get_bind()
    if conn.dialect.name != "postgresql":
        # El DDL legacy es específico de PostgreSQL (ALTER TYPE, pg_constraint,
        # information_schema). En SQLite el esquema lo crea SQLModel/create_all.
        return

    # ── Enum itemtype: valores nuevos ────────────────────────────────────────
    _add_enum_values(["CURRENCY_PACK", "cave_item"], "itemtype")

    # ── webitoincubation: Hatchery 2.0 ───────────────────────────────────────
    _add_columns_if_missing(conn, "webitoincubation", [
        ("last_petting", "TIMESTAMP"),
        ("last_singing", "TIMESTAMP"),
        ("last_feeding", "TIMESTAMP"),
        ("bonus_strength", "DOUBLE PRECISION DEFAULT 0.0"),
        ("bonus_agility", "DOUBLE PRECISION DEFAULT 0.0"),
        ("bonus_wisdom", "DOUBLE PRECISION DEFAULT 0.0"),
        ("bonus_focus", "DOUBLE PRECISION DEFAULT 0.0"),
        ("bonus_stamina", "DOUBLE PRECISION DEFAULT 0.0"),
        ("bonus_luck", "DOUBLE PRECISION DEFAULT 0.0"),
        ("genetic_purity", "DOUBLE PRECISION DEFAULT 100.0"),
    ])

    # ── webitoincubation: Imprinting 1.0 ─────────────────────────────────────
    _add_columns_if_missing(conn, "webitoincubation", [
        ("imprinting_games_played", "INTEGER DEFAULT 0"),
        ("imprinting_padrino_id",   "INTEGER"),
        ("base_stat_luck",          "DOUBLE PRECISION DEFAULT 0.0"),
        ("base_stat_focus",         "DOUBLE PRECISION DEFAULT 0.0"),
        ("base_stat_stamina",       "DOUBLE PRECISION DEFAULT 0.0"),
        ("base_stat_salinity",      "DOUBLE PRECISION DEFAULT 0.0"),
        ("bonus_salinity_adj",      "DOUBLE PRECISION DEFAULT 0.0"),
        ("imprinting_complete",     "BOOLEAN DEFAULT FALSE"),
    ])

    # FK de imprinting_padrino_id → axolotito(id)
    fk_check = conn.execute(sa.text("""
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'webitoincubation'::regclass
          AND conname = 'webitoincubation_imprinting_padrino_id_fkey'
    """)).first()
    if not fk_check:
        conn.execute(sa.text("""
            ALTER TABLE webitoincubation
            ADD CONSTRAINT webitoincubation_imprinting_padrino_id_fkey
            FOREIGN KEY (imprinting_padrino_id)
            REFERENCES axolotito(id)
            ON DELETE SET NULL
        """))

    # ── itemcatalog: times_called ────────────────────────────────────────────
    _add_columns_if_missing(conn, "itemcatalog", [
        ("times_called", "INTEGER DEFAULT 0"),
    ])

    # ── Constraints Hatchery 3.0: axolotito.assigned_board_id ────────────────
    # 1. Dropear el foreign key viejo que apunta a itemcatalog si existe
    result_fk = conn.execute(sa.text("""
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'axolotito'::regclass
          AND confrelid = 'itemcatalog'::regclass;
    """))
    for row in result_fk.fetchall():
        conn.execute(sa.text(f"ALTER TABLE axolotito DROP CONSTRAINT {row[0]};"))

    # 2. Limpiar assigned_board_id que no existan en playerboard
    #    (prerrequisito del FK nuevo — sin esto el ADD CONSTRAINT falla)
    conn.execute(sa.text("""
        UPDATE axolotito
        SET assigned_board_id = NULL
        WHERE assigned_board_id IS NOT NULL
          AND assigned_board_id NOT IN (SELECT id FROM playerboard);
    """))

    # 3. Agregar el nuevo foreign key apuntando a playerboard (si no existe ya)
    result_fk_new = conn.execute(sa.text("""
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'axolotito'::regclass
          AND confrelid = 'playerboard'::regclass;
    """))
    if not result_fk_new.fetchall():
        conn.execute(sa.text("""
            ALTER TABLE axolotito
            ADD CONSTRAINT axolotito_assigned_board_id_playerboard_fkey
            FOREIGN KEY (assigned_board_id)
            REFERENCES playerboard(id)
            ON DELETE SET NULL;
        """))

    # ── user: slots de tablas ────────────────────────────────────────────────
    _add_columns_if_missing(conn, "user", [
        ("unlocked_board_slots", "INTEGER DEFAULT 3"),
    ])

    # ── playerboard: is_dead / token / sale ──────────────────────────────────
    _add_columns_if_missing(conn, "playerboard", [
        ("is_dead", "BOOLEAN DEFAULT FALSE"),
        ("blockchain_token_id", "INTEGER NULL UNIQUE"),
        ("card_first_editions", "JSON DEFAULT '[]'"),
        ("is_listed_for_sale", "BOOLEAN DEFAULT FALSE"),
        ("sale_price_gal", "DOUBLE PRECISION DEFAULT 0.0"),
    ])

    # ── playerinventory: first edition / shiny ───────────────────────────────
    _add_columns_if_missing(conn, "playerinventory", [
        ("is_first_edition", "BOOLEAN DEFAULT FALSE"),
        ("is_shiny", "BOOLEAN DEFAULT FALSE"),
    ])

    # ── itemcatalog: max_per_user (anti-ballena) ─────────────────────────────
    _add_columns_if_missing(conn, "itemcatalog", [
        ("max_per_user", "INTEGER NULL"),
    ])

    # ── transactionledger: item_id ───────────────────────────────────────────
    # (el backfill por description LIKE queda fuera — ver docstring)
    _add_columns_if_missing(conn, "transactionledger", [
        ("item_id", "INTEGER NULL"),
    ])

    # ── axolotito: staking / escrow / loyalty / market / accesorios ──────────
    _add_columns_if_missing(conn, "axolotito", [
        ("sleep_expires_at", "TIMESTAMP NULL"),
        ("last_staking_claim", "TIMESTAMP NULL"),
        ("accrued_unclaimed", "DOUBLE PRECISION DEFAULT 0.0"),
        ("escrow_balance_gal", "DOUBLE PRECISION DEFAULT 0.0"),
        ("loyalty_points", "INTEGER DEFAULT 0"),
        ("wants_to_stop", "BOOLEAN DEFAULT FALSE"),
        # Market fields
        ("is_listed_for_sale", "BOOLEAN DEFAULT FALSE"),
        ("sale_price_gal", "DOUBLE PRECISION DEFAULT 0.0"),
        ("is_listed_for_rent", "BOOLEAN DEFAULT FALSE"),
        ("rent_fee_gal", "DOUBLE PRECISION DEFAULT 0.0"),
        ("rent_share_owner_pct", "INTEGER DEFAULT 0"),
        ("is_rented", "BOOLEAN DEFAULT FALSE"),
        ("renter_id", "VARCHAR(255) NULL"),
        ("rent_expires_at", "TIMESTAMP NULL"),
        # Accessories fields
        ("equipped_head_item_id", "INTEGER NULL"),
        ("equipped_eyes_item_id", "INTEGER NULL"),
        ("equipped_body_item_id", "INTEGER NULL"),
        ("is_main", "BOOLEAN DEFAULT FALSE"),
        # Cave equipment system
        ("cave_items", "JSON DEFAULT '[]'"),
        ("nature", "VARCHAR(255) NULL"),
        ("mentorship_count", "INTEGER DEFAULT 0"),
        ("tutored_by_id", "INTEGER NULL"),
    ])

    # ── user: tutorial / F2P / webito slots ──────────────────────────────────
    _add_columns_if_missing(conn, "user", [
        ("tutorial_completed",     "BOOLEAN NOT NULL DEFAULT FALSE"),
        ("webito_slots_unlocked",  "INTEGER NOT NULL DEFAULT 1"),
        ("last_play_date",         "TIMESTAMP NULL"),
        ("daily_play_streak",      "INTEGER NOT NULL DEFAULT 0"),
        ("f2p_astral_fragments",   "INTEGER NOT NULL DEFAULT 0"),
        ("f2p_daily_gal_earned",   "DOUBLE PRECISION NOT NULL DEFAULT 0.0"),
        ("f2p_daily_gal_reset_at", "TIMESTAMP NULL"),
    ])

    # ── user: expansión del Cenote ───────────────────────────────────────────
    # (el backfill cave_level ← webito_slots_unlocked queda fuera — ver docstring)
    _add_columns_if_missing(conn, "user", [
        ("cave_level",                  "INTEGER NOT NULL DEFAULT 1"),
        ("cave_name",                   "VARCHAR(255) NULL"),
        ("cave_decorations",            "JSON DEFAULT '{}'"),
        ("cave_expansion_started_at",   "TIMESTAMP NULL"),
        ("cave_expansion_target_level", "INTEGER NULL"),
    ])

    # ── gameroom: hosting ────────────────────────────────────────────────────
    _add_columns_if_missing(conn, "gameroom", [
        ("host_id",                 "VARCHAR(255) NULL"),
        ("room_config",             "JSON NULL"),
        ("visibility",              "VARCHAR(20) DEFAULT 'public'"),
        ("password_hash",           "VARCHAR(255) NULL"),
        ("host_reputation_earned",  "INTEGER DEFAULT 0"),
        ("countdown_started_at",    "TIMESTAMP NULL"),
        ("last_host_activity_at",   "TIMESTAMP NULL"),
    ])

    # ── webitoincubation: tutorial ───────────────────────────────────────────
    _add_columns_if_missing(conn, "webitoincubation", [
        ("tutorial_phase",     "INTEGER NOT NULL DEFAULT 0"),
        ("tutorial_act_index", "INTEGER NOT NULL DEFAULT 0"),
        ("tutorial_karma",     "VARCHAR(20) NULL"),
    ])

    # ── user: checkout ───────────────────────────────────────────────────────
    _add_columns_if_missing(conn, "user", [
        ("first_crypto_purchase_at", "TIMESTAMP NULL"),
    ])

    # ── roomregistration: play_mode / ready ──────────────────────────────────
    _add_columns_if_missing(conn, "roomregistration", [
        ("play_mode", "VARCHAR NOT NULL DEFAULT 'auto'"),
        ("ready",     "BOOLEAN NOT NULL DEFAULT FALSE"),
        ("ready_at",  "TIMESTAMP NULL"),
    ])

    # ── user: VIP ────────────────────────────────────────────────────────────
    _add_columns_if_missing(conn, "user", [
        ("vip_tier", "VARCHAR(20) NULL"),
        ("vip_expires_at", "TIMESTAMP NULL"),
        ("vip_streak_months", "INTEGER DEFAULT 0"),
        ("vip_streak_last_renewed", "TIMESTAMP NULL"),
        ("vip_pending_gal", "DOUBLE PRECISION DEFAULT 0.0"),
        ("vip_pending_gal_expires_at", "TIMESTAMP NULL"),
        ("vip_last_daily_gal_at", "TIMESTAMP NULL"),
        ("vip_tiers_activated", "TEXT DEFAULT '[]'"),
        ("vip_auto_renew", "BOOLEAN DEFAULT FALSE"),
    ])

    # ── playerboard: VIP freeze + NPC bot pool ───────────────────────────────
    _add_columns_if_missing(conn, "playerboard", [
        ("is_frozen_by_vip", "BOOLEAN DEFAULT FALSE"),
        ("is_npc_pool", "BOOLEAN NOT NULL DEFAULT FALSE"),
        ("npc_room", "VARCHAR(50) NULL"),
        ("npc_retired", "BOOLEAN NOT NULL DEFAULT FALSE"),
        ("origin_story", "TEXT NULL"),
    ])

    # ── axolotito: VIP freeze + win streak ───────────────────────────────────
    _add_columns_if_missing(conn, "axolotito", [
        ("is_frozen_by_vip", "BOOLEAN DEFAULT FALSE"),
        ("cpu_win_streak", "INTEGER NOT NULL DEFAULT 0"),
    ])

    # ── user: F2P (fragmentos astrales + tope diario) ────────────────────────
    _add_columns_if_missing(conn, "user", [
        ("f2p_astral_fragments", "INTEGER NOT NULL DEFAULT 0"),
        ("f2p_daily_gal_earned", "DOUBLE PRECISION NOT NULL DEFAULT 0.0"),
        ("f2p_daily_gal_reset_at", "TIMESTAMP NULL"),
        ("last_f2p_daily_claim_at", "TIMESTAMP NULL"),
        ("f2p_daily_claim_streak", "INTEGER DEFAULT 0"),
    ])

    # ── wallet: check constraints de no-negatividad ──────────────────────────
    result_chk = conn.execute(sa.text("""
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'wallet'::regclass AND conname = 'axofichas_non_negative';
    """))
    if not result_chk.fetchall():
        conn.execute(sa.text(
            "ALTER TABLE wallet ADD CONSTRAINT axofichas_non_negative CHECK (axofichas >= 0);"
        ))

    result_chk2 = conn.execute(sa.text("""
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'wallet'::regclass AND conname = 'frijolitos_non_negative';
    """))
    if not result_chk2.fetchall():
        conn.execute(sa.text(
            "ALTER TABLE wallet ADD CONSTRAINT frijolitos_non_negative CHECK (frijolitos >= 0);"
        ))

    # ── Enum transactiontype: valores nuevos ─────────────────────────────────
    # (al final: ADD VALUE en autocommit, no puede compartir tx con los usos)
    _add_enum_values(
        ["tutorial_bonus", "webito_unlock", "burn", "vip_gal_expired",
         "f2p_reward", "staking_reward"],
        "transactiontype",
    )


def downgrade() -> None:
    """No-op: migración de reconciliación (todo su DDL es aditivo e idempotente).

    Revertirla borraría columnas que otras migraciones y el código en producción
    dan por existentes.
    """
    pass

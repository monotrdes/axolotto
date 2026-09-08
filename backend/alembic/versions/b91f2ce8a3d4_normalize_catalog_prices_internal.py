"""Normaliza precios del catálogo a unidades internas (VULN-06).

Las DBs seedeadas antes de VULN-06 guardan price_axg/price_gal en unidades
humanas (AXF/FRJ); la convención vigente es unidades mínimas (AXF×10^6,
FRJ×10^4). Umbral seguro: cualquier precio humano legítimo es < 100000
(máx: gashapon triple 22500 FRJ) y cualquier precio interno legítimo es
>= 100000 (mín: 30 FRJ = 300000; 1 AXF = 10^6). Semi-idempotente: tras
convertir, los valores superan el umbral y el UPDATE no los vuelve a tocar.

Revision ID: b91f2ce8a3d4
Revises: a73a6fcb7b48
"""
from alembic import op

revision = "b91f2ce8a3d4"
down_revision = "a73a6fcb7b48"
branch_labels = None
depends_on = None

_THRESHOLD = 100000


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    op.execute(
        f"UPDATE itemcatalog SET price_axg = price_axg * 1000000 "
        f"WHERE price_axg IS NOT NULL AND price_axg > 0 AND price_axg < {_THRESHOLD}"
    )
    op.execute(
        f"UPDATE itemcatalog SET price_gal = price_gal * 10000 "
        f"WHERE price_gal IS NOT NULL AND price_gal > 0 AND price_gal < {_THRESHOLD}"
    )


def downgrade() -> None:
    # No reversible con seguridad (el umbral no distingue tras convertir).
    pass

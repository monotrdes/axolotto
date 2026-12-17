"""Preserve card numbers while renaming La Monarca and La Vaquita Marina."""
from alembic import op
import sqlalchemy as sa

revision = "f6217afe5b33"
down_revision = "e3f21cd660c9"
branch_labels = None
depends_on = None

NAMES = {
    22: ("La Mariposa Monarca", "La Monarca"),
    50: ("El Pejelagarto", "La Vaquita Marina"),
}


def _rename(index):
    connection = op.get_bind()
    for number, names in NAMES.items():
        params = {"number": number, "name": names[index], "old": names[1 - index]}
        connection.execute(sa.text("""
            UPDATE itemcatalog SET name = :name
            WHERE CAST(item_metadata ->> 'numero_loteria' AS TEXT) = CAST(:number AS TEXT)
        """), params)
        connection.execute(sa.text("""
            UPDATE campaign_card_identity SET name = :name WHERE number = :number
        """), params)
        connection.execute(sa.text("""
            UPDATE campaign_card_edition SET name = :name || substring(name FROM char_length(:old) + 1)
            WHERE identity_number = :number AND left(name, char_length(:old)) = :old
        """), params)


def upgrade():
    _rename(1)


def downgrade():
    _rename(0)

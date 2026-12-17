"""Rename five cards in place for the revised lotería deck."""
from alembic import op
import sqlalchemy as sa

revision = "cb7018a966ab"
down_revision = "b67e74d1c901"
branch_labels = None
depends_on = None

NAMES = {
    4: ("El Godin", "El Godín"),
    15: ("El Maíz", "La Milpa"),
    32: ("El Músico", "El Mariachi"),
    36: ("El Pan", "La Concha"),
    52: ("La maceta", "La Maceta"),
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

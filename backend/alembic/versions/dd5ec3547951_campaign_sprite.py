"""Persist cosmetic sprite variants independently of Axolotito stats."""
from alembic import op
import sqlalchemy as sa

revision = "dd5ec3547951"
down_revision = "c83b457f74ae"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("axolotito", sa.Column("campaign_sprite", sa.JSON(), nullable=True))


def downgrade():
    op.drop_column("axolotito", "campaign_sprite")

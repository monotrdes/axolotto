"""Preserve the route frontier when inserting new campaign levels."""
from alembic import op
import sqlalchemy as sa

revision = "b67e74d1c901"
down_revision = "dd5ec3547951"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("campaign_progress", sa.Column("legacy_completed_level", sa.Integer(), nullable=False, server_default="0"))
    op.execute("UPDATE campaign_progress SET legacy_completed_level = highest_completed_level")


def downgrade():
    op.drop_column("campaign_progress", "legacy_completed_level")

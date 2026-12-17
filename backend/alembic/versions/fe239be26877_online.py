"""Non-economic online rooms and independent board results."""
import sqlalchemy as sa
from alembic import op

revision = "fe239be26877"
down_revision = "137bba24ef58"
branch_labels = None
depends_on = None


def upgrade():
    schema = sa.inspect(op.get_bind())
    if not schema.has_table("online_room"):
        op.create_table("online_room",
            sa.Column("code", sa.String(10), primary_key=True),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("expires_ms", sa.BigInteger(), nullable=False, index=True),
            sa.Column("state", sa.JSON(), nullable=False))
    if not schema.has_table("online_board_result"):
        op.create_table("online_board_result",
            sa.Column("match_id", sa.String(40), primary_key=True),
            sa.Column("board_id", sa.String(36), sa.ForeignKey("campaign_board_asset.id"), primary_key=True, index=True),
            sa.Column("outcome", sa.String(16), nullable=False),
            sa.Column("pattern", sa.String(24), nullable=False),
            sa.Column("is_grand", sa.Boolean(), nullable=False),
            sa.Column("finished_ms", sa.BigInteger(), nullable=False))


def downgrade():
    op.drop_table("online_board_result")
    op.drop_table("online_room")

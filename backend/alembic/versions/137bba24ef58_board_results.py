"""Record attributable campaign board results."""

import sqlalchemy as sa
from alembic import op

revision = "137bba24ef58"
down_revision = "a870e4fe52cc"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "campaign_board_result",
        sa.Column("session_id", sa.String(36), sa.ForeignKey("campaign_sessions.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("board_id", sa.String(36), sa.ForeignKey("campaign_board_asset.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("level_id", sa.Integer(), nullable=False),
        sa.Column("outcome", sa.String(16), nullable=False),
        sa.Column("marked_card_ids_json", sa.Text(), nullable=False),
        sa.Column("winning_card_ids_json", sa.Text(), nullable=False),
        sa.Column("finished_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_campaign_board_result_board_id", "campaign_board_result", ["board_id"])


def downgrade():
    op.drop_index("ix_campaign_board_result_board_id", table_name="campaign_board_result")
    op.drop_table("campaign_board_result")

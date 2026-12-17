"""Add free campaign coins.

Revision ID: a59e63c7d004
Revises: f48d2b05c003
"""
from alembic import op
import sqlalchemy as sa

revision = "a59e63c7d004"
down_revision = "f48d2b05c003"
branch_labels = depends_on = None


def upgrade():
    op.create_table("campaign_coin_account",
        sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), primary_key=True),
        sa.Column("balance", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("lifetime_earned", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("lifetime_spent", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(), nullable=False))
    op.create_table("campaign_coin_event",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), nullable=False),
        sa.Column("event_key", sa.String(96), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(40), nullable=False),
        sa.Column("balance_after", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("user_id", "event_key", name="uq_campaign_coin_user_event"))
    op.create_index("ix_campaign_coin_event_user_id", "campaign_coin_event", ["user_id"])


def downgrade():
    op.drop_table("campaign_coin_event")
    op.drop_table("campaign_coin_account")

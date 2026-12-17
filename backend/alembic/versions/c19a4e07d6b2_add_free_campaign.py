"""add free non-economic campaign progress and attempts

Revision ID: c19a4e07d6b2
Revises: b91f2ce8a3d4
Create Date: 2026-09-23

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c19a4e07d6b2"
down_revision: Union[str, Sequence[str], None] = "b91f2ce8a3d4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "campaign_progress",
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("current_level", sa.Integer(), nullable=False),
        sa.Column("highest_completed_level", sa.Integer(), nullable=False),
        sa.Column("total_stars", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["user.privy_did"]),
        sa.PrimaryKeyConstraint("user_id"),
    )
    op.create_table(
        "campaign_attempts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.Column("level_id", sa.Integer(), nullable=False),
        sa.Column("axolotito_id", sa.Integer(), nullable=False),
        sa.Column("board_ids_json", sa.String(), nullable=False),
        sa.Column("result", sa.String(), nullable=False),
        sa.Column("stars", sa.Integer(), nullable=False),
        sa.Column("turns", sa.Integer(), nullable=False),
        sa.Column("auto_mark_used", sa.Boolean(), nullable=False),
        sa.Column("response_json", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["user.privy_did"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "request_id", name="uq_campaign_attempt_request"),
    )
    op.create_index("ix_campaign_attempts_user_id", "campaign_attempts", ["user_id"])
    op.create_index("ix_campaign_attempts_level_id", "campaign_attempts", ["level_id"])
    op.create_index("ix_campaign_attempts_created_at", "campaign_attempts", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_campaign_attempts_created_at", table_name="campaign_attempts")
    op.drop_index("ix_campaign_attempts_level_id", table_name="campaign_attempts")
    op.drop_index("ix_campaign_attempts_user_id", table_name="campaign_attempts")
    op.drop_table("campaign_attempts")
    op.drop_table("campaign_progress")

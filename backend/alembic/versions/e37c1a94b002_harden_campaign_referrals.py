"""Harden referral eligibility before granting a closed cosmetic.

Revision ID: e37c1a94b002
Revises: d26c0924a001
"""
from alembic import op
import sqlalchemy as sa

revision = "e37c1a94b002"
down_revision = "d26c0924a001"
branch_labels = depends_on = None


def upgrade():
    op.add_column("campaign_referrals", sa.Column("milestone_completed", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("campaign_referrals", sa.Column("eligibility_status", sa.String(24), nullable=False, server_default="pending_milestone"))
    op.add_column("campaign_referrals", sa.Column("reviewed_at", sa.DateTime(), nullable=True))
    op.add_column("campaign_referrals", sa.Column("review_reference", sa.String(128), nullable=True))
    # Older completed rows were already granted and remain approved.
    op.execute("UPDATE campaign_referrals SET milestone_completed = completed")
    op.execute("UPDATE campaign_referrals SET eligibility_status = 'approved' WHERE completed = true")


def downgrade():
    op.drop_column("campaign_referrals", "review_reference")
    op.drop_column("campaign_referrals", "reviewed_at")
    op.drop_column("campaign_referrals", "eligibility_status")
    op.drop_column("campaign_referrals", "milestone_completed")

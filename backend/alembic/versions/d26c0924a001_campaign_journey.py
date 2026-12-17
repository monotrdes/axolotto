"""Campaign identities, live sessions and closed progression.

Revision ID: d26c0924a001
Revises: c19a4e07d6b2
"""
from alembic import op
import sqlalchemy as sa

revision = "d26c0924a001"
down_revision = "c19a4e07d6b2"
branch_labels = depends_on = None


def upgrade():
    op.create_table("auth_identity", sa.Column("id", sa.Uuid(), primary_key=True), sa.Column("provider", sa.String(32), nullable=False), sa.Column("subject", sa.String(255), nullable=False), sa.Column("user_id", sa.Uuid(), sa.ForeignKey("user.id"), nullable=False), sa.Column("created_at", sa.DateTime(), nullable=False), sa.UniqueConstraint("provider", "subject", name="uq_auth_identity_provider_subject"))
    op.create_index("ix_auth_identity_user_id", "auth_identity", ["user_id"])
    op.create_table("campaign_sessions", sa.Column("id", sa.String(36), primary_key=True), sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), nullable=False), sa.Column("request_id", sa.String(64), nullable=False), sa.Column("controller_id", sa.String(64), nullable=False), sa.Column("status", sa.String(), nullable=False), sa.Column("state_json", sa.String(), nullable=False), sa.Column("created_at", sa.DateTime(), nullable=False), sa.Column("updated_at", sa.DateTime(), nullable=False), sa.UniqueConstraint("user_id", "request_id", name="uq_campaign_session_request"))
    op.create_index("ix_campaign_sessions_user_id", "campaign_sessions", ["user_id"])
    op.create_index("ix_campaign_sessions_status", "campaign_sessions", ["status"])
    op.create_table("campaign_session_events", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("session_id", sa.String(36), sa.ForeignKey("campaign_sessions.id"), nullable=False), sa.Column("request_id", sa.String(64), nullable=False), sa.Column("action_json", sa.String(), nullable=False), sa.UniqueConstraint("session_id", "request_id", name="uq_campaign_session_event"))
    op.create_index("ix_campaign_session_events_session_id", "campaign_session_events", ["session_id"])
    op.create_table("campaign_daily_challenges", sa.Column("day", sa.String(10), primary_key=True), sa.Column("state_json", sa.String(), nullable=False))
    op.create_table("campaign_journey", sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), primary_key=True), sa.Column("referral_code", sa.String(16), nullable=False), sa.Column("state_json", sa.Text(), nullable=False), sa.Column("updated_at", sa.DateTime(), nullable=False))
    op.create_index("ix_campaign_journey_referral_code", "campaign_journey", ["referral_code"], unique=True)
    op.create_table("campaign_activity", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), nullable=False), sa.Column("session_id", sa.String(64), nullable=False, unique=True), sa.Column("day", sa.String(10), nullable=False), sa.Column("level_id", sa.Integer(), nullable=False), sa.Column("result", sa.String(), nullable=False), sa.Column("stars", sa.Integer(), nullable=False), sa.Column("turns", sa.Integer(), nullable=False), sa.Column("errors", sa.Integer(), nullable=False))
    op.create_index("ix_campaign_activity_user_id", "campaign_activity", ["user_id"])
    op.create_index("ix_campaign_activity_day", "campaign_activity", ["day"])
    op.create_table("campaign_referrals", sa.Column("invitee_id", sa.String(), sa.ForeignKey("user.privy_did"), primary_key=True), sa.Column("inviter_id", sa.String(), sa.ForeignKey("user.privy_did"), nullable=False), sa.Column("completed", sa.Boolean(), nullable=False), sa.Column("created_at", sa.DateTime(), nullable=False))
    op.create_index("ix_campaign_referrals_inviter_id", "campaign_referrals", ["inviter_id"])
    op.create_table("campaign_support", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), nullable=False), sa.Column("category", sa.String(40), nullable=False), sa.Column("message", sa.String(2000), nullable=False), sa.Column("session_id", sa.String(64)), sa.Column("created_at", sa.DateTime(), nullable=False))
    op.create_index("ix_campaign_support_user_id", "campaign_support", ["user_id"])


def downgrade():
    for table in ("campaign_support", "campaign_referrals", "campaign_activity", "campaign_journey", "campaign_daily_challenges", "campaign_session_events", "campaign_sessions", "auth_identity"):
        op.drop_table(table)

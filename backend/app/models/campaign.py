"""Non-economic campaign progress and immutable game-attempt records."""

from datetime import datetime
from typing import Optional

from sqlalchemy import UniqueConstraint
from sqlmodel import Field, SQLModel


class CampaignProgress(SQLModel, table=True):
    __tablename__ = "campaign_progress"

    user_id: str = Field(foreign_key="user.privy_did", primary_key=True)
    current_level: int = Field(default=1)
    highest_completed_level: int = Field(default=0)
    legacy_completed_level: int = Field(default=0)
    total_stars: int = Field(default=0)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignAttempt(SQLModel, table=True):
    __tablename__ = "campaign_attempts"
    __table_args__ = (
        UniqueConstraint("user_id", "request_id", name="uq_campaign_attempt_request"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: str = Field(foreign_key="user.privy_did", index=True)
    request_id: str = Field(max_length=64)
    level_id: int = Field(index=True)
    axolotito_id: int
    board_ids_json: str = Field(default="[]")
    result: str = Field(default="loss")
    stars: int = Field(default=0)
    turns: int = Field(default=0)
    auto_mark_used: bool = Field(default=False)
    response_json: str = Field(default="{}")
    created_at: datetime = Field(default_factory=datetime.utcnow, index=True)


class CampaignSession(SQLModel, table=True):
    __tablename__ = "campaign_sessions"
    __table_args__ = (UniqueConstraint("user_id", "request_id", name="uq_campaign_session_request"),)
    id: str = Field(primary_key=True, max_length=36)
    user_id: str = Field(foreign_key="user.privy_did", index=True)
    request_id: str = Field(max_length=64)
    controller_id: str = Field(max_length=64)
    status: str = Field(default="active", index=True)
    state_json: str = Field(default="{}")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignSessionEvent(SQLModel, table=True):
    __tablename__ = "campaign_session_events"
    __table_args__ = (UniqueConstraint("session_id", "request_id", name="uq_campaign_session_event"),)
    id: Optional[int] = Field(default=None, primary_key=True)
    session_id: str = Field(foreign_key="campaign_sessions.id", index=True)
    request_id: str = Field(max_length=64)
    action_json: str = Field(default="{}")


class CampaignDailyChallenge(SQLModel, table=True):
    __tablename__ = "campaign_daily_challenges"
    day: str = Field(primary_key=True, max_length=10)
    state_json: str = Field(default="{}")

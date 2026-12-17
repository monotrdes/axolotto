"""Closed, non-economic campaign onboarding, entitlements and activity."""
from datetime import datetime
from typing import Optional

from sqlalchemy import Column, Text, UniqueConstraint
from sqlmodel import Field, SQLModel


class CampaignJourney(SQLModel, table=True):
    __tablename__ = "campaign_journey"
    user_id: str = Field(foreign_key="user.privy_did", primary_key=True)
    referral_code: str = Field(unique=True, index=True, max_length=16)
    state_json: str = Field(default="{}", sa_column=Column(Text, nullable=False))
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignActivity(SQLModel, table=True):
    __tablename__ = "campaign_activity"
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: str = Field(foreign_key="user.privy_did", index=True)
    session_id: str = Field(unique=True, max_length=64)
    day: str = Field(index=True, max_length=10)
    level_id: int
    result: str
    stars: int = 0
    turns: int = 0
    errors: int = 0


class CampaignReferral(SQLModel, table=True):
    __tablename__ = "campaign_referrals"
    invitee_id: str = Field(foreign_key="user.privy_did", primary_key=True)
    inviter_id: str = Field(foreign_key="user.privy_did", index=True)
    completed: bool = False
    milestone_completed: bool = False
    eligibility_status: str = Field(default="pending_milestone", max_length=24)
    reviewed_at: Optional[datetime] = None
    review_reference: Optional[str] = Field(default=None, max_length=128)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignSupport(SQLModel, table=True):
    __tablename__ = "campaign_support"
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: str = Field(foreign_key="user.privy_did", index=True)
    category: str = Field(max_length=40)
    message: str = Field(max_length=2000)
    session_id: Optional[str] = Field(default=None, max_length=64)
    created_at: datetime = Field(default_factory=datetime.utcnow)

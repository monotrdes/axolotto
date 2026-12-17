"""Closed campaign collection. No wallet, chain, checkout or legacy market coupling."""
from datetime import datetime
from typing import Optional

from sqlalchemy import Column, Text, UniqueConstraint
from sqlmodel import Field, SQLModel


class CampaignCardIdentity(SQLModel, table=True):
    __tablename__ = "campaign_card_identity"
    number: int = Field(primary_key=True)
    catalog_item_id: int = Field(foreign_key="itemcatalog.id", unique=True)
    name: str = Field(max_length=80)
    color_family: str = Field(max_length=12, index=True)
    color_hex: str = Field(max_length=7)
    color_icon: str = Field(max_length=16)
    manifest_version: int = 1


class CampaignSeason(SQLModel, table=True):
    __tablename__ = "campaign_season"
    id: str = Field(primary_key=True, max_length=36)
    name: str = Field(max_length=100)
    status: str = Field(default="sandbox", max_length=16, index=True)
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    projected_active_players: int = 0
    total_supply: int = 0
    gameplay_supply: int = 0
    catalog_supply: int = 0
    support_supply: int = 0
    physical_supply: int = 0
    promotion_supply: int = 0
    issued_supply: int = 0
    manifest_json: str = Field(default="{}", sa_column=Column(Text, nullable=False))
    frozen_at: Optional[datetime] = None


class CampaignCardEdition(SQLModel, table=True):
    __tablename__ = "campaign_card_edition"
    __table_args__ = (UniqueConstraint("identity_number", "season_id", name="uq_campaign_edition_identity_season"),)
    id: str = Field(primary_key=True, max_length=36)
    identity_number: int = Field(foreign_key="campaign_card_identity.number", index=True)
    season_id: str = Field(foreign_key="campaign_season.id", index=True)
    name: str = Field(max_length=100)
    art_key: str = Field(max_length=255)
    printed_rarity: str = Field(default="common", max_length=16)
    max_supply: int = 0
    issued_supply: int = 0
    next_serial: int = 1


class CampaignBoardAsset(SQLModel, table=True):
    __tablename__ = "campaign_board_asset"
    id: str = Field(primary_key=True, max_length=36)
    user_id: str = Field(foreign_key="user.privy_did", index=True)
    player_board_id: int = Field(foreign_key="playerboard.id", unique=True)
    name: str = Field(max_length=50)
    status: str = Field(default="active", max_length=16, index=True)
    origin: str = Field(default="campaign_crafted", max_length=72)
    composition_version: int = 1
    copy_ids_json: str = Field(sa_column=Column(Text, nullable=False))
    identity_numbers_json: str = Field(sa_column=Column(Text, nullable=False))
    games_played: int = 0
    games_won: int = 0
    recent_results_json: str = Field(default="[]", sa_column=Column(Text, nullable=False))
    created_at: datetime = Field(default_factory=datetime.utcnow)
    archived_at: Optional[datetime] = None


class CampaignBoardResult(SQLModel, table=True):
    __tablename__ = "campaign_board_result"
    session_id: str = Field(foreign_key="campaign_sessions.id", ondelete="CASCADE", primary_key=True, max_length=36)
    board_id: str = Field(foreign_key="campaign_board_asset.id", ondelete="CASCADE", primary_key=True, max_length=36, index=True)
    level_id: int
    outcome: str = Field(max_length=16)
    marked_card_ids_json: str = Field(sa_column=Column(Text, nullable=False))
    winning_card_ids_json: str = Field(sa_column=Column(Text, nullable=False))
    finished_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignCardCopy(SQLModel, table=True):
    __tablename__ = "campaign_card_copy"
    __table_args__ = (UniqueConstraint("edition_id", "serial_number", name="uq_campaign_copy_edition_serial"),)
    id: str = Field(primary_key=True, max_length=36)
    owner_id: str = Field(foreign_key="user.privy_did", index=True)
    identity_number: int = Field(foreign_key="campaign_card_identity.number", index=True)
    edition_id: str = Field(foreign_key="campaign_card_edition.id", index=True)
    serial_number: int
    source: str = Field(max_length=32)
    status: str = Field(default="available", max_length=16, index=True)
    transfer_class: str = Field(default="playbound", max_length=24)
    locked_board_id: Optional[str] = Field(default=None, index=True, max_length=36)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignCardDiscovery(SQLModel, table=True):
    __tablename__ = "campaign_card_discovery"
    __table_args__ = (UniqueConstraint("user_id", "identity_number", name="uq_campaign_discovery_user_identity"),)
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: str = Field(foreign_key="user.privy_did", index=True)
    identity_number: int = Field(foreign_key="campaign_card_identity.number")
    discovered_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignPackGrant(SQLModel, table=True):
    __tablename__ = "campaign_pack_grant"
    __table_args__ = (UniqueConstraint("user_id", "grant_key", name="uq_campaign_pack_user_key"),)
    id: str = Field(primary_key=True, max_length=36)
    user_id: str = Field(foreign_key="user.privy_did", index=True)
    grant_key: str = Field(max_length=80)
    title: str = Field(max_length=100)
    season_id: str = Field(foreign_key="campaign_season.id")
    status: str = Field(default="sealed", max_length=16, index=True)
    card_count: int = 5
    result_json: str = Field(default="[]", sa_column=Column(Text, nullable=False))
    opened_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignLoadout(SQLModel, table=True):
    __tablename__ = "campaign_loadout"
    user_id: str = Field(foreign_key="user.privy_did", primary_key=True)
    board_ids_json: str = Field(default="[]", sa_column=Column(Text, nullable=False))
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignCoinAccount(SQLModel, table=True):
    """Free progression currency. It has no purchase, transfer or cash-out route."""
    __tablename__ = "campaign_coin_account"
    user_id: str = Field(foreign_key="user.privy_did", primary_key=True)
    balance: int = Field(default=0, ge=0)
    lifetime_earned: int = Field(default=0, ge=0)
    lifetime_spent: int = Field(default=0, ge=0)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CampaignCoinEvent(SQLModel, table=True):
    __tablename__ = "campaign_coin_event"
    __table_args__ = (UniqueConstraint("user_id", "event_key", name="uq_campaign_coin_user_event"),)
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: str = Field(foreign_key="user.privy_did", index=True)
    event_key: str = Field(max_length=96)
    amount: int
    reason: str = Field(max_length=40)
    balance_after: int = Field(ge=0)
    created_at: datetime = Field(default_factory=datetime.utcnow)

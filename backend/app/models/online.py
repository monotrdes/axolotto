"""Durable free online sessions, independent of the legacy economy."""
from sqlmodel import SQLModel, Field, JSON
from sqlalchemy import BigInteger


class OnlineRoom(SQLModel, table=True):
    __tablename__ = "online_room"
    code: str = Field(primary_key=True, max_length=10)
    version: int = 0
    expires_ms: int = Field(sa_type=BigInteger, index=True)
    state: dict = Field(sa_type=JSON)


class OnlineBoardResult(SQLModel, table=True):
    __tablename__ = "online_board_result"
    match_id: str = Field(primary_key=True, max_length=40)
    board_id: str = Field(primary_key=True, foreign_key="campaign_board_asset.id", index=True, max_length=36)
    outcome: str = Field(max_length=16)
    pattern: str = Field(max_length=24)
    is_grand: bool
    finished_ms: int = Field(sa_type=BigInteger)

"""Free, non-transferable Lotería campaign endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query
from typing import Literal
from pydantic import BaseModel, Field
from sqlmodel import Session

from app.core.auth import get_verified_user_id, verify_no_active_game
from app.database import get_session
from app.services.campaign_service import LEVELS, get_campaign
from app.services import campaign_session_service as live

router = APIRouter()


class CampaignAttemptRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=64)
    level_id: int = Field(ge=1)
    axolotito_id: int = Field(gt=0)
    board_ids: list[int] = Field(min_length=1, max_length=4)
    powerups: list[str] = Field(default_factory=list, max_length=1)


@router.get("")
def campaign_status(
    session: Session = Depends(get_session),
    user_id: str = Depends(get_verified_user_id),
) -> dict:
    return get_campaign(session, user_id)


@router.post("/attempts")
def campaign_attempt(
    request: CampaignAttemptRequest,
    session: Session = Depends(get_session),
    user_id: str = Depends(verify_no_active_game),
) -> dict:
    raise HTTPException(410, "Los intentos anticipados fueron retirados. Usa /campaign/sessions.")


class SessionRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=64)
    controller_id: str = Field(min_length=1, max_length=64)
    # Map positions differ from persistent IDs after the original five stops.
    level_id: int = Field(default=1, ge=1, le=len(LEVELS))
    axolotito_id: int | None = Field(default=None, gt=0)
    board_ids: list[int] = Field(default_factory=list, max_length=4)
    powerups: list[str] = Field(default_factory=list, max_length=7)
    assist: bool = False
    mode: Literal["campaign", "daily"] = "campaign"
    pace_mode: Literal["normal", "comfortable", "dynamic"] = "normal"


class ActionRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=64)
    controller_id: str = Field(min_length=1, max_length=64)
    action: Literal["mark", "claim", "pause", "resume", "abandon", "powerup", "board_power", "takeover", "continue"]
    board_id: int | None = None
    cell: int | None = Field(default=None, ge=0, le=15)
    powerup: str | None = Field(default=None, max_length=32)


@router.post("/sessions")
def create_session(request: SessionRequest, session: Session = Depends(get_session),
                   user_id: str = Depends(verify_no_active_game)) -> dict:
    return live.start_session(session, user_id, **request.model_dump())


@router.get("/sessions/{session_id}")
def read_session(session_id: str, controller_id: str = Query(min_length=1, max_length=64),
                 session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)) -> dict:
    return live.get_session(session, user_id, session_id, controller_id)


@router.get("/sessions/{session_id}/rival")
def read_rival(session_id: str, session: Session = Depends(get_session),
               user_id: str = Depends(get_verified_user_id)) -> dict:
    return live.get_rival_detail(session, user_id, session_id)


@router.post("/sessions/{session_id}/actions")
def act(request: ActionRequest, session_id: str, session: Session = Depends(get_session),
        user_id: str = Depends(get_verified_user_id)) -> dict:
    return live.session_action(session, user_id, session_id, **request.model_dump())


@router.post("/sessions/{session_id}/discard")
def discard_stuck_session(session_id: str, session: Session = Depends(get_session),
                          user_id: str = Depends(get_verified_user_id)) -> dict:
    return live.discard_stuck_session(session, user_id, session_id)

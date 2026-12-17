"""Authenticated, non-economic campaign journey routes."""
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, Field
from sqlmodel import Session, select
from app.core.auth import get_verified_user_id
from app.database import get_session
from app.services import campaign_journey_service as service
from app.api.v1.endpoints.campaign_auth import BetaContact
from app.models.auth_identity import AuthIdentity
from app.services import campaign_leaderboard as ranking

router = APIRouter()


class LeaderboardPreference(BaseModel):
    visible: bool


@router.get("/leaderboard")
def get_leaderboard(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return ranking.get_leaderboard(session, user_id)


@router.put("/leaderboard")
def set_leaderboard_preference(body: LeaderboardPreference, session: Session = Depends(get_session),
                               user_id: str = Depends(get_verified_user_id)):
    return ranking.set_visibility(session, user_id, body.visible)


def _beta_contact_state(session: Session, user_id: str):
    user = service._user(session, user_id)
    identity = session.exec(select(AuthIdentity.id).where(
        AuthIdentity.user_id == user.id, AuthIdentity.provider == "campaign-beta",
    )).first()
    if not identity:
        raise HTTPException(404, "Esta cuenta no usa el enlace de beta.")
    return service._journey(session, user)


@router.get("/beta-contact")
def get_beta_contact(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    _, state = _beta_contact_state(session, user_id)
    return state.get("beta_contact", {})


@router.put("/beta-contact")
def set_beta_contact(body: BetaContact, session: Session = Depends(get_session),
                     user_id: str = Depends(get_verified_user_id)):
    contact = body.record()
    row, state = _beta_contact_state(session, user_id)
    previous = state.get("beta_contact") or {}
    if previous.get("verified"):
        if previous["email"].casefold() != contact["email"].casefold():
            raise HTTPException(409, "Tu correo está vinculado a la recuperación de esta cuenta.")
        contact["verified"] = True
    state["beta_contact"] = contact
    service._save(session, row, state)
    session.commit()
    return contact

class ProfileRequest(BaseModel):
    nickname: str = Field(min_length=1, max_length=30)
    age_band: Literal["unknown", "under_13", "teen_13_17", "adult_18_plus"]
    terms_accepted: bool
    privacy_accepted: bool

class OnboardingRequest(BaseModel):
    step: Literal["egg", "axo", "board", "practice", "complete"]
    axo_name: str | None = Field(default=None, max_length=30)

class BoardRequest(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    card_ids: list[int] = Field(min_length=16, max_length=16)
    board_id: int | None = None

class SealedBoardRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=50)
    copy_ids: list[str] = Field(min_length=16, max_length=16)

class LoadoutRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=64)
    board_ids: list[str] = Field(min_length=1, max_length=4)

class CoinPackRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=64)

class CardFusionRequest(BaseModel):
    request_id: str = Field(min_length=8, max_length=100)
    identity_number: int = Field(ge=1, le=54)


class ReferralRequest(BaseModel):
    code: str = Field(min_length=1, max_length=16)

class SpriteRequest(BaseModel):
    palette: int = Field(strict=True, ge=0, lt=8)
    gills: int = Field(strict=True, ge=0, lt=6)
    eyes: int = Field(strict=True, ge=0, lt=6)
    tail: int = Field(strict=True, ge=0, lt=5)
    markings: int = Field(strict=True, ge=0, lt=6)
    accessory: int = Field(strict=True, ge=0, lt=6)


@router.put("/axolotitos/{axolotito_id}/sprite")
def sprite(axolotito_id: int, data: SpriteRequest, session: Session = Depends(get_session),
           user_id: str = Depends(get_verified_user_id)):
    return service.save_sprite(session, user_id, axolotito_id, data.model_dump())


class CosmeticRequest(BaseModel):
    cosmetic: str | None = Field(default=None, max_length=64)

class SupportRequest(BaseModel):
    category: Literal["partida", "cuenta", "accesibilidad", "otro"]
    message: str = Field(min_length=5, max_length=2000)
    session_id: str | None = Field(default=None, max_length=64)

@router.post("/bootstrap")
def bootstrap(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.bootstrap(session, user_id)

@router.patch("/profile")
def profile(data: ProfileRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.profile(session, user_id, data.model_dump())

@router.post("/onboarding")
def onboarding(data: OnboardingRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.onboarding(session, user_id, data.step, data.axo_name)

@router.get("/collection")
def collection(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.collection(session, user_id)

@router.post("/boards")
def boards(data: BoardRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.save_board(session, user_id, data.name, data.card_ids, data.board_id)

@router.get("/collection-v2")
def collection_v2(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    service.collection(session, user_id)  # repairs starter and performs the idempotent backfill
    from app.services import campaign_collection_service as cards
    return cards.inventory(session, user_id)

@router.post("/packs/{grant_id}/open")
def open_pack(grant_id: str = Path(min_length=1, max_length=36), session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    from app.services import campaign_collection_service as cards
    return cards.open_pack(session, user_id, grant_id)

@router.post("/packs/buy/base")
def buy_base_pack(data: CoinPackRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    service.collection(session, user_id)
    from app.services import campaign_collection_service as cards
    return cards.buy_base_pack(session, user_id, data.request_id)

@router.post("/sealed-boards")
def sealed_boards(data: SealedBoardRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    from app.services import campaign_collection_service as cards
    return cards.create_board(session, user_id, data.request_id, data.name, data.copy_ids)

@router.post("/sealed-boards/{board_id}/dismantle")
def dismantle_board(board_id: str = Path(min_length=1, max_length=36), session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    from app.services import campaign_collection_service as cards
    return cards.dismantle_board(session, user_id, board_id)

@router.post("/sealed-boards/{board_id}/archive")
def archive_board(board_id: str = Path(min_length=1, max_length=36), session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    from app.services import campaign_collection_service as cards
    return cards.store_board(session, user_id, board_id, stored=True)


@router.post("/sealed-boards/{board_id}/restore")
def restore_board(board_id: str = Path(min_length=1, max_length=36), session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    from app.services import campaign_collection_service as cards
    return cards.store_board(session, user_id, board_id, stored=False)


@router.post("/cards/fuse")
def fuse_card(data: CardFusionRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    from app.services import campaign_collection_service as cards
    return cards.fuse_card(session, user_id, data.identity_number, data.request_id)


@router.get("/sealed-boards/{board_id}/stats")
def sealed_board_stats(board_id: str = Path(min_length=1, max_length=36), session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    from app.services import campaign_collection_service as cards
    return cards.board_stats(session, user_id, board_id)

@router.put("/loadout")
def loadout(data: LoadoutRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    from app.services import campaign_collection_service as cards
    return cards.set_loadout(session, user_id, data.board_ids)

@router.get("/seasons")
def seasons(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    service.collection(session, user_id)
    from app.services import campaign_collection_service as cards
    return cards.seasons(session)

@router.get("/physical/eligibility")
def physical_eligibility(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    from app.services import campaign_collection_service as cards
    return cards.physical_eligibility(session, user_id)

@router.get("/today")
def today(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.today(session, user_id)

@router.post("/referrals")
def referrals(data: ReferralRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.apply_referral(session, user_id, data.code)

@router.post("/recover-streak")
def recover_streak(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.recover_streak(session, user_id)

@router.post("/cosmetic")
def cosmetic(data: CosmeticRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.equip_cosmetic(session, user_id, data.cosmetic)

@router.post("/story-scenes/{scene_id}/seen")
def story_scene_seen(scene_id: str = Path(min_length=1, max_length=64),
                     session: Session = Depends(get_session),
                     user_id: str = Depends(get_verified_user_id)):
    return service.mark_story_scene_seen(session, user_id, scene_id)

@router.post("/discoveries/{key}/seen")
def discover_reward(key: str = Path(min_length=1, max_length=64),
                    session: Session = Depends(get_session),
                    user_id: str = Depends(get_verified_user_id)):
    return service.discover_reward(session, user_id, key)

@router.post("/support")
def support(data: SupportRequest, session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.support(session, user_id, data.category, data.message, data.session_id)


@router.post("/dev/reset")
def reset_campaign(session: Session = Depends(get_session), user_id: str = Depends(get_verified_user_id)):
    return service.reset_campaign_for_development(session, user_id)


class CampaignResetRequest(BaseModel):
    confirmation: Literal["REINICIAR"]


@router.post("/reset-progress")
def reset_own_progress(data: CampaignResetRequest, session: Session = Depends(get_session),
                       user_id: str = Depends(get_verified_user_id)):
    return service.reset_campaign_progress(session, user_id)

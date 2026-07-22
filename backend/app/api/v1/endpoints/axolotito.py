from fastapi import APIRouter, Depends
from sqlmodel import Session
from pydantic import BaseModel

from app.database import get_session
from app.core.auth import get_verified_user_id
from app.services.user_service import (
    equip_accessory as _equip_accessory,
    unequip_accessory as _unequip_accessory,
)

router = APIRouter()


class EquipRequest(BaseModel):
    item_id: int
    slot: str  # "head", "eyes", "body"


class UnequipRequest(BaseModel):
    slot: str  # "head", "eyes", "body"


@router.post("/{axolotito_id}/equip")
@router.post("/axolotitos/{axolotito_id}/equip")
def equip_accessory(
    axolotito_id: int,
    req: EquipRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    return _equip_accessory(
        session,
        axolotito_id=axolotito_id,
        item_id=req.item_id,
        slot=req.slot,
        verified_user_id=verified_user_id,
    )


@router.post("/{axolotito_id}/unequip")
@router.post("/axolotitos/{axolotito_id}/unequip")
def unequip_accessory(
    axolotito_id: int,
    req: UnequipRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    return _unequip_accessory(
        session,
        axolotito_id=axolotito_id,
        slot=req.slot,
        verified_user_id=verified_user_id,
    )

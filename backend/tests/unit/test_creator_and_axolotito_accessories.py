import pytest
from datetime import datetime, timedelta
from sqlmodel import Session
from app.models.economy import CreatorEarningsLedger, PayoutStatus
from app.models.user import User
from app.models.axolotito import Axolotito
from app.models.items import ItemCatalog, PlayerInventory, ItemType, Rarity
from app.services.user_service import equip_accessory, unequip_accessory


def test_creator_earnings_ledger_fields():
    """Verifica la creación y campos del modelo CreatorEarningsLedger."""
    now = datetime.utcnow()
    ends = now + timedelta(days=30)

    ledger = CreatorEarningsLedger(
        creator_id="did:privy:creator123",
        item_id=5,
        gross_amount=10000,
        platform_fee=1500,
        net_creator_amount=7500,
        withholding_tax=1000,
        payout_status=PayoutStatus.PENDING,
        chargeback_window_ends_at=ends,
    )

    assert ledger.creator_id == "did:privy:creator123"
    assert ledger.user_id == "did:privy:creator123"
    assert ledger.item_id == 5
    assert ledger.gross_amount == 10000
    assert ledger.platform_fee == 1500
    assert ledger.net_creator_amount == 7500
    assert ledger.withholding_tax == 1000
    assert ledger.payout_status == PayoutStatus.PENDING
    assert ledger.payout_status == "pending"
    assert ledger.chargeback_window_ends_at == ends


def test_creator_earnings_ledger_user_id_alias():
    """Verifica compatibilidad con alias user_id al instanciar."""
    ledger = CreatorEarningsLedger(
        user_id="did:privy:creator_alias",
        gross_amount=5000,
    )
    assert ledger.creator_id == "did:privy:creator_alias"
    assert ledger.user_id == "did:privy:creator_alias"


def test_equip_and_unequip_accessory_returns_visual_attributes(session: Session):
    """Verifica equipar y desequipar accesorios y el retorno de atributos visuales."""
    user_id = "did:privy:user_axo_acc"
    user = User(privy_did=user_id, email="axo_acc@test.com")
    session.add(user)
    session.commit()

    axo = Axolotito(
        id=9991,
        user_id=user_id,
        name="Axo Visual",
        skin_color="gold",
        gill_type="crown",
        eye_type="cool",
        mouth_type="smile",
        tail_type="betta",
        forehead_type="halo",
        limb_type="coral",
    )
    session.add(axo)

    accessory_head = ItemCatalog(
        id=701,
        name="Sombrero de Charro",
        item_type=ItemType.ACCESSORY,
        rarity=Rarity.RARE,
    )
    session.add(accessory_head)

    inv = PlayerInventory(user_id=user_id, item_id=701, quantity=1)
    session.add(inv)
    session.commit()

    # Test Equip
    equip_res = equip_accessory(
        session=session,
        axolotito_id=axo.id,
        item_id=701,
        slot="head",
        verified_user_id=user_id,
    )

    assert equip_res["equipped_id"] == 701
    assert equip_res["slot"] == "head"
    assert equip_res["skin_color"] == "gold"
    assert equip_res["gill_type"] == "crown"
    assert equip_res["eye_type"] == "cool"
    assert equip_res["mouth_type"] == "smile"
    assert equip_res["tail_type"] == "betta"
    assert equip_res["forehead_type"] == "halo"
    assert equip_res["limb_type"] == "coral"
    assert equip_res["equipped_head_item_id"] == 701

    assert "visual_attributes" in equip_res
    v_attrs = equip_res["visual_attributes"]
    assert v_attrs["skin_color"] == "gold"
    assert v_attrs["gill_type"] == "crown"
    assert v_attrs["equipped_head_item_id"] == 701

    # Check database state
    session.refresh(axo)
    assert axo.equipped_head_item_id == 701

    # Test Unequip
    unequip_res = unequip_accessory(
        session=session,
        axolotito_id=axo.id,
        slot="head",
        verified_user_id=user_id,
    )

    assert unequip_res["slot"] == "head"
    assert unequip_res["skin_color"] == "gold"
    assert unequip_res["gill_type"] == "crown"
    assert unequip_res["equipped_head_item_id"] is None
    assert unequip_res["visual_attributes"]["equipped_head_item_id"] is None

    session.refresh(axo)
    assert axo.equipped_head_item_id is None

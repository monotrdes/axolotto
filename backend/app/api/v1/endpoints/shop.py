import random
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select, func
from pydantic import BaseModel
from typing import List, Optional
from app.database import get_session
from app.core.config import settings, FRJ_DECIMALS_BACKEND, frj_to_internal, frj_to_display, axf_to_internal, axf_to_display
from app.core.product_policy import require_feature
from app.models.economy import CurrencyType, TransactionType
from app.services.shop_service import ShopService, booster_drop_odds, BOOSTER_GUARANTEE_ES
from app.services.bank_service import BankService
from app.services.drop_service import (
    _try_legendary_drop,
    _add_to_inventory,
    PROB_BOOSTER_FOIL_GASHAPON,
)
from app.services.capsule_service import (
    _roll_capsule,
    TIER_COSTS,
    TRIPLE_COST,
)
from app.services.forge_service import melt_card, forge_card
from app.services.vip_service import (
    get_vip_tiers as _get_vip_tiers,
    get_vip_stats as _get_vip_stats,
    get_vip_upgrade_preview as _get_vip_upgrade_preview,
)
from app.models.items import ItemCatalog, PlayerInventory, ItemType, Rarity, CapsulaPity
from app.models.economy import TransactionLedger, Wallet
from app.models.user import User
from app.models.axolotito import Axolotito
from app.core.auth import get_verified_user_id, verify_no_active_game

router = APIRouter()
_rng = random.SystemRandom()

# ── Pool del Gashapón (umbrales acumulados por rareza de accesorio) ────────────
GASHAPON_COMMON_THRESHOLDS = [
    (0.70, Rarity.COMMON),
    (0.95, Rarity.RARE),
    (1.00, Rarity.EPIC),
]
GASHAPON_PREMIUM_THRESHOLDS = [
    (0.45, Rarity.RARE),
    (0.90, Rarity.EPIC),
    (1.00, Rarity.LEGENDARY),
]


class BuyRequest(BaseModel):
    item_id: int
    payment_currency: CurrencyType


@router.get("/items")
def get_store_items(user_id: Optional[str] = None, session: Session = Depends(get_session)):
    """Muestra los ítems activos y calcula su stock vendido en tiempo real."""
    items = session.exec(select(ItemCatalog).where(ItemCatalog.is_active == True)).all()

    # Compliance: sin compra de FRJ — los currency packs AXF→FRJ no se listan.
    if not settings.FRJ_PURCHASE_ENABLED:
        items = [i for i in items if i.item_type != ItemType.CURRENCY_PACK]

    # Pre-compute nido status once for all egg items (avoids repeated queries)
    nido_status: dict | None = None
    if user_id:
        egg_inv_count = session.exec(
            select(func.sum(PlayerInventory.quantity))
            .join(ItemCatalog, PlayerInventory.item_id == ItemCatalog.id)
            .where(PlayerInventory.user_id == user_id)
            .where(ItemCatalog.item_type == ItemType.EGG)
        ).one_or_none() or 0

        user_data = session.exec(select(User).where(User.privy_did == user_id)).first()
        if user_data:
            from app.api.v1.endpoints.cave_expansion import CAVE_PASSIVE_BONUSES, _get_next_level_info
            bonus_slots = sum(
                CAVE_PASSIVE_BONUSES.get(lvl, {}).get("global_incubation_slot", 0)
                for lvl in range(1, user_data.cave_level + 1)
            )
            max_slots = user_data.cave_level + bonus_slots
            egg_inv_count = int(egg_inv_count)
            sin_nidos = egg_inv_count >= max_slots
            nido_status = {
                "sin_nidos": sin_nidos,
                "total_huevos": egg_inv_count,
                "max_nidos": max_slots,
                "nidos_libres": max(0, max_slots - egg_inv_count),
            }
            if sin_nidos:
                nido_status["next_level"] = _get_next_level_info(user_data.cave_level)

    # Precargar total_sold y user_owned en batch para evitar N+1 (VULN-12)
    _booster_egg_ids = [item.id for item in items if item.item_type in (ItemType.BOOSTER, ItemType.EGG)]
    _other_ids = [item.id for item in items if item.item_type not in (ItemType.BOOSTER, ItemType.EGG)]

    # total_sold para BOOSTER/EGG (TransactionLedger)
    _total_sold_tx: dict[int, int] = {}
    if _booster_egg_ids:
        _rows = session.exec(
            select(TransactionLedger.item_id, func.count(TransactionLedger.id))
            .where(TransactionLedger.item_id.in_(_booster_egg_ids))
            .group_by(TransactionLedger.item_id)
        ).all()
        _total_sold_tx = {row[0]: row[1] for row in _rows}

    # total_sold para otros ítems (PlayerInventory)
    _total_sold_inv: dict[int, int] = {}
    if _other_ids:
        _rows = session.exec(
            select(PlayerInventory.item_id, func.sum(PlayerInventory.quantity))
            .where(PlayerInventory.item_id.in_(_other_ids))
            .group_by(PlayerInventory.item_id)
        ).all()
        _total_sold_inv = {row[0]: (row[1] or 0) for row in _rows}

    # user_owned precomputado
    _user_boosters: dict[int, int] = {}
    _user_inv: dict[int, int] = {}
    _total_eggs_user = 0
    _total_axos_user = 0
    if user_id:
        _booster_ids = [item.id for item in items if item.item_type == ItemType.BOOSTER]
        if _booster_ids:
            _rows = session.exec(
                select(TransactionLedger.item_id, func.count(TransactionLedger.id))
                .where(TransactionLedger.user_id == user_id)
                .where(TransactionLedger.tx_type == TransactionType.BOOSTER_PURCHASE)
                .where(TransactionLedger.item_id.in_(_booster_ids))
                .group_by(TransactionLedger.item_id)
            ).all()
            _user_boosters = {row[0]: row[1] for row in _rows}

        # EGG totals (reutilizar egg_inv_count ya calculado arriba)
        _total_eggs_user = int(egg_inv_count or 0)
        _total_axos_user = session.exec(
            select(func.count(Axolotito.id)).where(Axolotito.user_id == user_id)
        ).one_or_none() or 0

        _user_other_ids = [item.id for item in items if item.item_type not in (ItemType.BOOSTER, ItemType.EGG)]
        if _user_other_ids:
            _rows = session.exec(
                select(PlayerInventory.item_id, func.sum(PlayerInventory.quantity))
                .where(PlayerInventory.user_id == user_id)
                .where(PlayerInventory.item_id.in_(_user_other_ids))
                .group_by(PlayerInventory.item_id)
            ).all()
            _user_inv = {row[0]: (row[1] or 0) for row in _rows}

    resultado = []
    _all_cards: list[ItemCatalog] | None = None
    for item in items:
        # total_sold desde batch
        if item.item_type in (ItemType.BOOSTER, ItemType.EGG):
            total_sold = _total_sold_tx.get(item.id, 0)
        else:
            total_sold = _total_sold_inv.get(item.id, 0)

        # user_owned desde batch
        user_owned = 0
        if user_id:
            if item.item_type == ItemType.BOOSTER:
                user_owned = _user_boosters.get(item.id, 0)
            elif item.item_type == ItemType.EGG:
                user_owned = _total_eggs_user + _total_axos_user
            else:
                user_owned = _user_inv.get(item.id, 0)

        item_dict = item.model_dump()
        # Los precios se guardan en unidad mínima entera (VULN-06); el cliente
        # los consume en unidades humanas. La compra viaja por item_id, no por
        # precio, así que convertir aquí no afecta ninguna validación.
        if item_dict.get("price_axg") is not None:
            item_dict["price_axg"] = axf_to_display(item_dict["price_axg"])
        if item_dict.get("price_gal") is not None:
            item_dict["price_gal"] = frj_to_display(item_dict["price_gal"])
        if item.name == "Booster Brillante (Foil)":
            now = datetime.utcnow()
            start_of_month = datetime(now.year, now.month, 1)
            monthly_sold = session.exec(
                select(func.count(TransactionLedger.id))
                .where(TransactionLedger.item_id == item.id)
                .where(TransactionLedger.created_at >= start_of_month)
            ).one_or_none() or 0
            total_sold = monthly_sold
            item_dict["max_supply"] = 100

        item_dict["total_sold"] = total_sold
        item_dict["user_owned"] = user_owned

        # Compliance: odds de drop visibles antes de comprar un sobre
        if item.item_type == ItemType.BOOSTER:
            if _all_cards is None:
                _all_cards = session.exec(
                    select(ItemCatalog).where(ItemCatalog.item_type == ItemType.CARD)
                ).all()
            item_dict["drop_odds"] = booster_drop_odds(
                _all_cards, (item.item_metadata or {}).get("pack_theme", "pure")
            )
            item_dict["pity_floor"] = True
            item_dict["guarantee_es"] = BOOSTER_GUARANTEE_ES

        # Attach nido availability for egg items so the frontend can block purchase upfront
        if item.item_type == ItemType.EGG and nido_status is not None:
            item_dict["sin_nidos"] = nido_status["sin_nidos"]
            item_dict["max_nidos"] = nido_status["max_nidos"]
            item_dict["nidos_libres"] = nido_status["nidos_libres"]
            item_dict["total_huevos"] = nido_status["total_huevos"]
            if nido_status.get("next_level") is not None:
                item_dict["cave_next_level"] = nido_status["next_level"]

        resultado.append(item_dict)

    return resultado


@router.post("/buy")
def buy_item(
    request: BuyRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(verify_no_active_game)
):
    """Compra un ítem usando Gemas de Alga o Axogemas."""
    require_feature(settings.ENABLE_FIXED_ITEM_SHOP, "fixed_item_shop")
    return ShopService.buy_item(
        session=session,
        user_id=verified_user_id,
        item_id=request.item_id,
        payment_currency=request.payment_currency
    )


@router.get("/activity")
def get_recent_shop_activity(session: Session = Depends(get_session)):
    """Retorna las últimas 15 compras globales en la tienda hechas por cualquier usuario."""
    ledgers = session.exec(
        select(TransactionLedger)
        .where(
            (TransactionLedger.tx_type == TransactionType.BOOSTER_PURCHASE) |
            (
                (TransactionLedger.tx_type == TransactionType.MARKET_BUY) &
                (
                    TransactionLedger.description.contains("Huevo") |
                    TransactionLedger.description.contains("Webito") |
                    TransactionLedger.description.contains("Fase")
                )
            )
        )
        .order_by(TransactionLedger.created_at.desc())
        .limit(15)
    ).all()

    activity = []
    for ledger in ledgers:
        user = session.exec(select(User).where(User.privy_did == ledger.user_id)).first()
        activity.append({
            "id": ledger.id,
            "nickname": user.nickname if user and user.nickname else "Jugador Axolotto",
            "description": ledger.description or "Compra en Tienda",
            "amount": ledger.amount,
            "currency": ledger.currency,
            "created_at": ledger.created_at
        })
    return activity


@router.get("/cards")
def get_all_cards(session: Session = Depends(get_session)):
    """Devuelve el catálogo maestro de las 54 cartas de la Lotería para dibujar el álbum."""
    cards = session.exec(
        select(ItemCatalog)
        .where(ItemCatalog.item_type == ItemType.CARD)
        .order_by(ItemCatalog.id)
    ).all()

    from app.services.rarity_service import get_card_dynamic_rarities
    dynamic_rarities = get_card_dynamic_rarities(session)

    response_cards = []
    for card in cards:
        card_data = card.model_dump()
        rarity_info = dynamic_rarities.get(card.id, {"dynamic_rarity": "Común", "circulation": 0})
        card_data["dynamic_rarity"] = rarity_info["dynamic_rarity"]
        card_data["circulation"] = rarity_info["circulation"]
        response_cards.append(card_data)

    return response_cards


class GashaponRollRequest(BaseModel):
    roll_type: str = "common"


@router.post("/gashapon/roll")
def roll_gashapon(
    request: GashaponRollRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(verify_no_active_game)
):
    """Lanza el Gashapón de Axolotto consumiendo FRJ para obtener un accesorio o comida premium."""
    require_feature(
        settings.ENABLE_PURCHASED_RANDOM_REWARDS,
        "purchased_random_rewards",
    )
    wallet = BankService.get_or_create_wallet(session, verified_user_id, for_update=True)

    cost = 1000 * (10 ** FRJ_DECIMALS_BACKEND) if request.roll_type == "common" else 2500 * (10 ** FRJ_DECIMALS_BACKEND)
    if wallet.frijolitos < cost:
        raise HTTPException(
            status_code=400,
            detail=f"Saldo de FRJ insuficiente para lanzar el Gashapón (cuesta {frj_to_display(cost)} FRJ, tienes {frj_to_display(wallet.frijolitos):.1f} FRJ)."
        )

    # ── 1. Pre-check drop legendario (Booster Foil) ────────────────────────────
    legendary = _try_legendary_drop(
        session, verified_user_id,
        p_foil=PROB_BOOSTER_FOIL_GASHAPON,
    )
    if legendary:
        wallet.frijolitos -= cost
        session.add(wallet)
        session.add(TransactionLedger(
            user_id=verified_user_id,
            amount=cost,
            currency=CurrencyType.FRIJOLITO,
            tx_type=TransactionType.MARKET_BUY,
            description=(
                f"Gashapón ({request.roll_type.upper()}) "
                f"★LEGENDARIO★: {legendary['item']['name']}"
            ),
        ))
        session.commit()
        return {
            **legendary,
            "roll_type": request.roll_type,
            "cost_frj": frj_to_display(cost),
        }

    # ── 2. Roll normal: accesorio por rareza ──────────────────────────────────
    rand = _rng.random()
    thresholds = (
        GASHAPON_COMMON_THRESHOLDS
        if request.roll_type == "common"
        else GASHAPON_PREMIUM_THRESHOLDS
    )
    chosen_rarity = thresholds[-1][1]
    for threshold, rarity in thresholds:
        if rand < threshold:
            chosen_rarity = rarity
            break

    accessories = session.exec(
        select(ItemCatalog)
        .where(ItemCatalog.item_type == ItemType.ACCESSORY)
        .where(ItemCatalog.rarity == chosen_rarity)
    ).all()
    if not accessories:
        accessories = session.exec(
            select(ItemCatalog).where(ItemCatalog.item_type == ItemType.ACCESSORY)
        ).all()
    if not accessories:
        raise HTTPException(
            status_code=404,
            detail="No hay accesorios sembrados en el catálogo de la tienda."
        )

    drop_item = _rng.choice(accessories)

    # ── 3. Cobrar FRJ y añadir al inventario ──────────────────────────────────
    wallet.frijolitos -= cost
    _add_to_inventory(session, verified_user_id, drop_item.id)

    session.add(wallet)
    session.add(TransactionLedger(
        user_id=verified_user_id,
        amount=cost,
        currency=CurrencyType.FRIJOLITO,
        tx_type=TransactionType.MARKET_BUY,
        description=(
            f"Gashapón ({request.roll_type.upper()}) "
            f"usando FRJ: "
            f"{drop_item.name} [{chosen_rarity.value}]"
        ),
    ))
    session.commit()

    return {
        "is_legendary": False,
        "legendary_type": None,
        "mensaje": f"¡Lanzaste el Gashapón y obtuviste '{drop_item.name}'!",
        "item": drop_item,
        "rarity": chosen_rarity.value,
        "roll_type": request.roll_type,
        "cost_frj": frj_to_display(cost),
    }


# ───────────────────────────────────────────────────────────────────────────────
#  SISTEMA DE CÁPSULAS SORPRESA (3 Tiers + Diaria + Triple)
# ───────────────────────────────────────────────────────────────────────────────

class CapsuleRollRequest(BaseModel):
    tier: str
    use_capsule: bool = False


class TripleSuerteRequest(BaseModel):
    pass


@router.get("/capsule/pity")
def get_capsule_pity(
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    """Retorna los contadores de karma/pity por tier del Gashapón."""
    pity = session.exec(select(CapsulaPity).where(CapsulaPity.user_id == verified_user_id)).first()
    return {
        "pity": {
            "bronce": pity.pity_cobre if pity else 0,
            "plata": pity.pity_plata if pity else 0,
            "oro": pity.pity_oro if pity else 0,
        },
    }


@router.get("/capsule/daily-status")
def get_daily_status(
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    raise HTTPException(status_code=410, detail="Usa GET /api/v1/rewards/lunar/status")


@router.post("/capsule/daily-claim")
def claim_daily_capsule(
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id),
):
    raise HTTPException(status_code=410, detail="Usa POST /api/v1/rewards/lunar/claim")


@router.post("/capsule/roll")
def roll_capsule(
    request: CapsuleRollRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(verify_no_active_game),
):
    require_feature(
        settings.ENABLE_PURCHASED_RANDOM_REWARDS,
        "purchased_random_rewards",
    )
    tier = request.tier.lower()
    if tier not in TIER_COSTS:
        raise HTTPException(status_code=400, detail=f"Tier inválido. Usa: {list(TIER_COSTS.keys())}")

    cost = TIER_COSTS[tier]
    wallet = BankService.get_or_create_wallet(session, verified_user_id, for_update=True)

    if request.use_capsule:
        all_consumables = session.exec(
            select(ItemCatalog).where(ItemCatalog.item_type == ItemType.CONSUMABLE)
        ).all()
        capsule_item = next(
            (c for c in all_consumables if (c.item_metadata or {}).get("capsule_tier") == tier),
            None
        )
        if not capsule_item:
            raise HTTPException(
                status_code=400,
                detail=f"No se encontró el ítem Cápsula {tier.capitalize()} en el catálogo."
            )
        inv_item = session.exec(
            select(PlayerInventory)
            .where(PlayerInventory.user_id == verified_user_id)
            .where(PlayerInventory.item_id == capsule_item.id)
            .with_for_update()
        ).first()
        if not inv_item or inv_item.quantity < 1:
            raise HTTPException(
                status_code=400,
                detail=f"No tienes Cápsula {tier.capitalize()} en tu inventario."
            )
        inv_item.quantity -= 1
        if inv_item.quantity <= 0:
            session.delete(inv_item)
        else:
            session.add(inv_item)
    else:
        cost_internal = frj_to_internal(cost)
        if wallet.frijolitos < cost_internal:
            raise HTTPException(
                status_code=400,
                detail=f"FRJ insuficientes. Necesitas {cost} FRJ, tienes {frj_to_display(wallet.frijolitos):.1f} FRJ.",
            )
        wallet.frijolitos -= cost_internal
        session.add(wallet)

    result = _roll_capsule(tier, verified_user_id, session)
    session.commit()
    result["balance_after"] = frj_to_display(wallet.frijolitos)
    return result


@router.post("/capsule/triple-suerte")
def roll_triple_suerte(
    request: TripleSuerteRequest = TripleSuerteRequest(),
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(verify_no_active_game),
):
    require_feature(
        settings.ENABLE_PURCHASED_RANDOM_REWARDS,
        "purchased_random_rewards",
    )
    wallet = BankService.get_or_create_wallet(session, verified_user_id, for_update=True)

    triple_cost_internal = frj_to_internal(TRIPLE_COST)
    if wallet.frijolitos < triple_cost_internal:
        raise HTTPException(
            status_code=400,
            detail=f"FRJ insuficientes para Triple Suerte. Necesitas {TRIPLE_COST} FRJ, tienes {frj_to_display(wallet.frijolitos):.1f} FRJ.",
        )
    wallet.frijolitos -= triple_cost_internal
    session.add(wallet)

    results = [_roll_capsule(t, verified_user_id, session) for t in ("bronce", "plata", "oro")]
    session.commit()

    return {
        "results": results,
        "total_cost": TRIPLE_COST,
        "saved": 400,
        "balance_after": frj_to_display(wallet.frijolitos),
    }


@router.get("/capsule/feed")
def get_capsule_feed(session: Session = Depends(get_session)):
    """Últimos 15 rolls globales de cápsulas — La Suertuda."""
    ledgers = session.exec(
        select(TransactionLedger)
        .where(TransactionLedger.description.startswith("Cápsula "))
        .order_by(TransactionLedger.created_at.desc())
        .limit(15)
    ).all()

    feed = []
    for ledger in ledgers:
        user = session.exec(select(User).where(User.privy_did == ledger.user_id)).first()
        nickname = (user.nickname if user and user.nickname else None) or (
            ledger.user_id[:8] + "..." if ledger.user_id else "Jugador"
        )
        desc = ledger.description or ""
        parts = desc.split(": ", 1)
        tier_label = parts[0].replace("Cápsula ", "").lower() if parts else "?"
        outcome_text = parts[1] if len(parts) > 1 else desc
        feed.append({
            "nickname": nickname,
            "outcome_text": outcome_text,
            "tier": tier_label,
            "created_at": ledger.created_at,
        })
    return feed


# ─── VIP TIERS (público, sin auth) ───────────────────────────────────────────

@router.get("/vip/tiers")
def get_vip_tiers():
    """
    Devuelve la lista de tiers VIP con los valores económicos canónicos.
    Público — no requiere autenticación. Fuente única: VIP_CONFIG en config.py.
    """
    return _get_vip_tiers()


# ─── VIP STATS (público, sin auth) ───────────────────────────────────────────

@router.get("/vip/stats")
def get_vip_stats(session: Session = Depends(get_session)):
    """
    Devuelve el número de usuarios con membresía VIP activa (vip_expires_at > now()).
    Público — no requiere autenticación.
    """
    return _get_vip_stats(session)


# ─── VIP UPGRADE PREVIEW ──────────────────────────────────────────────────────

@router.get("/vip/upgrade-preview")
def vip_upgrade_preview(
    target_tier: str,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(get_verified_user_id)
):
    """Calcula el precio de upgrade VIP con crédito proporcional, sin cobrar nada."""
    user = session.exec(select(User).where(User.privy_did == verified_user_id)).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")
    return _get_vip_upgrade_preview(session, user, target_tier)


class OpenBoosterRequest(BaseModel):
    item_id: int


@router.post("/booster/open")
def open_booster(
    request: OpenBoosterRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(verify_no_active_game),
):
    """Abre un sobre sellado de manera diferida en la mochila del usuario."""
    require_feature(
        settings.ENABLE_PURCHASED_RANDOM_REWARDS,
        "purchased_random_rewards",
    )
    return ShopService.open_booster(session, verified_user_id, request.item_id)


class MeltCardRequest(BaseModel):
    card_id: int
    is_first_edition: bool = False


class ForgeCardRequest(BaseModel):
    target_card_id: int


@router.post("/melter/melt")
def melt_card_endpoint(
    request: MeltCardRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(verify_no_active_game),
):
    """Fundir 5 copias de una carta de rareza común, rara o épica para obtener fragmentos y una carta aleatoria superior."""
    require_feature(settings.ENABLE_CARD_CRAFTING, "card_crafting")
    require_feature(
        settings.ENABLE_PURCHASED_RANDOM_REWARDS,
        "purchased_random_rewards",
    )
    return melt_card(session, verified_user_id, request.card_id, request.is_first_edition)


@router.post("/melter/forge")
def forge_card_endpoint(
    request: ForgeCardRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(verify_no_active_game),
):
    """Forjar una carta específica consumiendo fragmentos de su rareza y FRJ."""
    require_feature(settings.ENABLE_CARD_CRAFTING, "card_crafting")
    return forge_card(session, verified_user_id, request.target_card_id)


# ── El Reciclon ─────────────────────────────────────────────────────────


class RecycleItem(BaseModel):
    card_id: int
    quantity: int = 1
    is_first_edition: bool = False


class RecycleCardsRequest(BaseModel):
    items: list[RecycleItem]


class RedeemTicketsRequest(BaseModel):
    target_card_id: int


@router.post("/reciclon/recycle")
def recycle_cards_endpoint(
    request: RecycleCardsRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(verify_no_active_game),
):
    """Recicla cartas duplicadas para obtener Tickets de Reciclon. Sin costo de FRJ."""
    require_feature(settings.ENABLE_RECICLON, "reciclon")
    from app.services.reciclon_service import recycle_cards
    items = [item.model_dump() for item in request.items]
    return recycle_cards(session, verified_user_id, items)


@router.post("/reciclon/redeem")
def redeem_tickets_endpoint(
    request: RedeemTicketsRequest,
    session: Session = Depends(get_session),
    verified_user_id: str = Depends(verify_no_active_game),
):
    """Canjea Tickets de Reciclon por una carta especifica del catalogo."""
    require_feature(settings.ENABLE_RECICLON, "reciclon")
    from app.services.reciclon_service import redeem_ticket
    return redeem_ticket(session, verified_user_id, request.target_card_id)

"""Transactional, non-economic collection for the free campaign."""
from __future__ import annotations

import json
import random
import uuid
from collections import Counter
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import func
from sqlmodel import Session, select

from app.models.board import PlayerBoard
from app.models.campaign_collection import (
    CampaignBoardAsset, CampaignBoardResult, CampaignCardCopy, CampaignCardDiscovery,
    CampaignCardEdition, CampaignCardIdentity, CampaignLoadout,
    CampaignPackGrant, CampaignSeason, CampaignCoinAccount, CampaignCoinEvent,
)
from app.models.user import User
from app.services.campaign_service import get_campaign

RNG = random.SystemRandom()
BASE_SEASON_ID = "base-evergreen"
COLORS = {
    "red": ("Rojo", "#B84A3A", "☀"),
    "yellow": ("Amarillo", "#D8A52F", "★"),
    "green": ("Verde", "#3F7F55", "❧"),
    "blue": ("Azul", "#3F7194", "●"),
    "purple": ("Morado", "#76528B", "☾"),
}
COLOR_NUMBERS = {
    "red": {1, 2, 3, 4, 5, 8, 9, 12, 14, 27, 29},
    "yellow": {7, 13, 15, 17, 18, 19, 20, 22, 36, 38, 53},
    "green": {6, 10, 11, 21, 30, 39, 47, 49, 50, 52},
    "blue": {16, 24, 25, 26, 31, 33, 37, 43, 44, 48, 54},
    "purple": {23, 28, 32, 34, 35, 40, 41, 42, 45, 46, 51},
}
COIN_PACK_COST = 100
COIN_PACK_SIZE = 5
FUSION_COST = 5
FOIL_SOURCES = ("free_construction_foil", "free_fusion_foil")


def coin_account(db: Session, user_id: str) -> CampaignCoinAccount:
    account = db.exec(select(CampaignCoinAccount).where(
        CampaignCoinAccount.user_id == user_id).with_for_update()).first()
    if not account:
        account = CampaignCoinAccount(user_id=user_id, balance=0,
            lifetime_earned=0, lifetime_spent=0)
        db.add(account)
        db.flush()
    return account


def award_coins(db: Session, user_id: str, event_key: str, amount: int, reason: str) -> dict:
    existing = db.exec(select(CampaignCoinEvent).where(
        CampaignCoinEvent.user_id == user_id,
        CampaignCoinEvent.event_key == event_key)).first()
    account = coin_account(db, user_id)
    if existing:
        return {"balance": account.balance, "awarded": 0}
    account.balance += amount
    account.lifetime_earned += max(0, amount)
    account.updated_at = datetime.utcnow()
    db.add(account)
    db.add(CampaignCoinEvent(user_id=user_id, event_key=event_key, amount=amount,
        reason=reason, balance_after=account.balance))
    return {"balance": account.balance, "awarded": amount}


def buy_base_pack(db: Session, user_id: str, request_id: str) -> dict:
    """Spend only free campaign coins; there is deliberately no route to buy them."""
    grant_key = f"coin-pack:{request_id}"
    existing = db.exec(select(CampaignPackGrant).where(
        CampaignPackGrant.user_id == user_id,
        CampaignPackGrant.grant_key == grant_key)).first()
    account = coin_account(db, user_id)
    if existing:
        return {"pack": {"id": existing.id, "title": existing.title,
            "status": existing.status, "card_count": existing.card_count},
            "coins": account.balance, "charged": 0}
    if account.balance < COIN_PACK_COST:
        raise HTTPException(409, f"Necesitas {COIN_PACK_COST} monedas para este sobrecito.")
    identities = [row.number for row in db.exec(select(CampaignCardIdentity).order_by(CampaignCardIdentity.number)).all()]
    if len(identities) != 54:
        raise HTTPException(409, "El catálogo de campaña todavía no está listo.")
    result = RNG.sample(identities, COIN_PACK_SIZE)
    grant = CampaignPackGrant(id=str(uuid.uuid4()), user_id=user_id,
        grant_key=grant_key, title="Sobrecito base", season_id=BASE_SEASON_ID,
        card_count=COIN_PACK_SIZE, result_json=json.dumps({"identities": result}))
    account.balance -= COIN_PACK_COST
    account.lifetime_spent += COIN_PACK_COST
    account.updated_at = datetime.utcnow()
    db.add(account); db.add(grant)
    db.add(CampaignCoinEvent(user_id=user_id, event_key=grant_key,
        amount=-COIN_PACK_COST, reason="base_pack", balance_after=account.balance))
    db.commit()
    return {"pack": {"id": grant.id, "title": grant.title,
        "status": grant.status, "card_count": grant.card_count},
        "coins": account.balance, "charged": COIN_PACK_COST}


def _color(number: int) -> tuple[str, str, str, str]:
    key = next(key for key, numbers in COLOR_NUMBERS.items() if number in numbers)
    label, color_hex, icon = COLORS[key]
    return key, label, color_hex, icon


def ensure_catalog(db: Session, canonical_cards: list) -> None:
    """Idempotent seed. The checked-in manifest is the permanent source of truth."""
    season = db.get(CampaignSeason, BASE_SEASON_ID)
    if not season:
        season = CampaignSeason(id=BASE_SEASON_ID, name="Edición base", status="evergreen")
        db.add(season)
    for card in canonical_cards:
        number = int(card.item_metadata["numero_loteria"])
        family, _, color_hex, icon = _color(number)
        identity = db.get(CampaignCardIdentity, number)
        if not identity:
            identity = CampaignCardIdentity(number=number, catalog_item_id=card.id, name=card.name,
                color_family=family, color_hex=color_hex, color_icon=icon)
            db.add(identity)
        edition_id = f"base-{number:02d}"
        if not db.get(CampaignCardEdition, edition_id):
            db.add(CampaignCardEdition(id=edition_id, identity_number=number,
                season_id=BASE_SEASON_ID, name=f"{card.name} · Base",
                art_key=(card.item_metadata or {}).get("image_url") or f"card-{number:02d}",
                printed_rarity="common", max_supply=0))
    sandbox = db.get(CampaignSeason, "season-0-sandbox")
    if not sandbox:
        total = 5400
        sandbox = CampaignSeason(id="season-0-sandbox", name="Temporada 0 · Taller",
            status="sandbox", projected_active_players=270, total_supply=total,
            gameplay_supply=2700, catalog_supply=1890, support_supply=270,
            physical_supply=270, promotion_supply=270,
            manifest_json=json.dumps({"version": 1, "allocation": {"gameplay": 0.50,
                "catalog": 0.35, "support": 0.05, "physical": 0.05, "promotion": 0.05},
                "commerce_enabled": False}))
        db.add(sandbox)
    rarity_by_number = {number: ("common" if number <= 24 else "rare" if number <= 40 else "epic" if number <= 50 else "legendary") for number in range(1, 55)}
    rarity_supply = {"common": 124, "rare": 91, "epic": 70, "legendary": 67}
    for card in canonical_cards:
        number = int(card.item_metadata["numero_loteria"])
        edition_id = f"s0-{number:02d}"
        if not db.get(CampaignCardEdition, edition_id):
            rarity = rarity_by_number[number]
            db.add(CampaignCardEdition(id=edition_id, identity_number=number,
                season_id="season-0-sandbox", name=f"{card.name} · Taller S0",
                art_key=(card.item_metadata or {}).get("image_url") or f"card-{number:02d}",
                printed_rarity=rarity, max_supply=rarity_supply[rarity]))
    db.flush()


def _discover(db: Session, user_id: str, number: int) -> None:
    found = db.exec(select(CampaignCardDiscovery).where(
        CampaignCardDiscovery.user_id == user_id,
        CampaignCardDiscovery.identity_number == number,
    )).first()
    if not found:
        db.add(CampaignCardDiscovery(user_id=user_id, identity_number=number))


def _mint_base_copy(db: Session, user_id: str, number: int, source: str, *, locked_board_id: str | None = None, copy_id: str | None = None) -> CampaignCardCopy:
    edition = db.exec(select(CampaignCardEdition).where(
        CampaignCardEdition.id == f"base-{number:02d}").with_for_update()).one()
    serial = edition.next_serial
    edition.next_serial += 1
    edition.issued_supply += 1
    copy = CampaignCardCopy(id=copy_id or str(uuid.uuid4()), owner_id=user_id, identity_number=number,
        edition_id=edition.id, serial_number=serial, source=source,
        status="locked" if locked_board_id else "available", locked_board_id=locked_board_id)
    db.add(edition); db.add(copy); _discover(db, user_id, number)
    return copy


def backfill_boards(db: Session, user_id: str, canonical_cards: list) -> None:
    ensure_catalog(db, canonical_cards)
    number_by_catalog = {card.id: int(card.item_metadata["numero_loteria"]) for card in canonical_cards}
    boards = db.exec(select(PlayerBoard).where(PlayerBoard.user_id == user_id,
        PlayerBoard.is_dead == False, PlayerBoard.is_npc_pool == False)).all()
    for board in boards:
        existing = db.exec(select(CampaignBoardAsset).where(
            CampaignBoardAsset.player_board_id == board.id)).first()
        numbers = [number_by_catalog.get(card_id) for card_id in board.card_ids]
        if existing or len(numbers) != 16 or None in numbers or len(set(numbers)) != 16:
            continue
        asset_id = str(uuid.uuid4())
        copies = [_mint_base_copy(db, user_id, number, "legacy_campaign_grant", locked_board_id=asset_id) for number in numbers]
        db.add(CampaignBoardAsset(id=asset_id, user_id=user_id, player_board_id=board.id,
            name=board.name, origin="legacy_campaign_grant", copy_ids_json=json.dumps([c.id for c in copies]),
            identity_numbers_json=json.dumps(numbers), games_played=board.games_played,
            games_won=board.games_won, recent_results_json=json.dumps(board.recent_games_results)))
    db.flush()


def grant_construction_kit(db: Session, user_id: str, level_id: int, positions=range(4)) -> list[dict]:
    numbers = random.Random(f"campaign-kit-v1:{user_id}:{level_id}").sample(list(range(1, 55)), 20)
    grants = []
    for index in positions:
        key = f"construction-{level_id}-{index + 1}"
        grant = db.exec(select(CampaignPackGrant).where(
            CampaignPackGrant.user_id == user_id, CampaignPackGrant.grant_key == key)).first()
        if not grant:
            grant = CampaignPackGrant(id=str(uuid.uuid4()), user_id=user_id, grant_key=key,
                title=f"Sobrecito de construcción {index + 1}/4", season_id=BASE_SEASON_ID,
                card_count=5, result_json=json.dumps({"identities": numbers[index * 5:(index + 1) * 5], "copies": []}))
            db.add(grant)
        else:
            continue
        grants.append({"type": "pack", "id": grant.id, "title": grant.title,
            "description": "Cinco copias base para construir tu siguiente tabla.", "icon": "▧"})
    return grants


def open_pack(db: Session, user_id: str, grant_id: str) -> dict:
    grant = db.exec(select(CampaignPackGrant).where(CampaignPackGrant.id == grant_id,
        CampaignPackGrant.user_id == user_id).with_for_update()).first()
    if not grant:
        raise HTTPException(404, "Sobrecito no encontrado.")
    payload = json.loads(grant.result_json)
    if grant.status == "opened":
        return {"id": grant.id, "status": grant.status, "copies": payload["copies"]}
    copies = []
    for position, number in enumerate(payload["identities"]):
        # The first earned pack of each construction kit includes a cosmetic foil.
        holographic = grant.grant_key.startswith("construction-") and grant.grant_key.endswith("-1") and position == 0
        source = "free_construction_foil" if holographic else "free_construction_pack"
        copy = _mint_base_copy(db, user_id, number, source)
        db.flush()
        identity = db.get(CampaignCardIdentity, number)
        copies.append({"id": copy.id, "identity_number": number, "name": identity.name,
            "edition_id": copy.edition_id, "serial_number": copy.serial_number,
            "color_family": identity.color_family, "color_hex": identity.color_hex,
            "color_icon": identity.color_icon, "transfer_class": copy.transfer_class,
            "finish": "holographic" if holographic else "standard"})
    grant.status = "opened"; grant.opened_at = datetime.utcnow()
    grant.result_json = json.dumps({"identities": payload["identities"], "copies": copies})
    db.add(grant); db.commit()
    return {"id": grant.id, "status": grant.status, "copies": copies}


def fuse_card(db: Session, user_id: str, identity_number: int, request_id: str) -> dict:
    # The edition lock serializes all fusions and mints of this identity.
    edition = db.exec(select(CampaignCardEdition).where(
        CampaignCardEdition.id == f"base-{identity_number:02d}").with_for_update()).first()
    if not edition:
        raise HTTPException(404, "Carta no encontrada.")
    copy_id = str(uuid.uuid5(uuid.NAMESPACE_URL, json.dumps(["axolotto-card-fusion", user_id, identity_number, request_id])))
    existing = db.get(CampaignCardCopy, copy_id)
    if existing:
        return {"id": existing.id, "identity_number": identity_number, "finish": "holographic"}
    copies = db.exec(select(CampaignCardCopy).where(
        CampaignCardCopy.owner_id == user_id,
        CampaignCardCopy.identity_number == identity_number,
        CampaignCardCopy.status == "available",
        CampaignCardCopy.transfer_class == "playbound",
        CampaignCardCopy.source.not_in(FOIL_SOURCES),
    ).order_by(CampaignCardCopy.serial_number, CampaignCardCopy.id).limit(FUSION_COST).with_for_update()).all()
    if len(copies) < FUSION_COST:
        raise HTTPException(409, "Necesitas cinco copias normales libres de esta carta.")
    for copy in copies:
        copy.status = "fused"
        db.add(copy)
    foil = _mint_base_copy(db, user_id, identity_number, "free_fusion_foil", copy_id=copy_id)
    db.commit()
    return {"id": foil.id, "identity_number": identity_number, "finish": "holographic"}


def fusion_power(copy: CampaignCardCopy) -> str | None:
    if copy.source == "free_fusion_foil":
        return "figure" if copy.identity_number == 1 else "called"
    return None


def inventory(db: Session, user_id: str) -> dict:
    identities = db.exec(select(CampaignCardIdentity).order_by(CampaignCardIdentity.number)).all()
    copies = db.exec(select(CampaignCardCopy).where(CampaignCardCopy.owner_id == user_id, CampaignCardCopy.status != "fused")).all()
    discoveries = db.exec(select(CampaignCardDiscovery).where(CampaignCardDiscovery.user_id == user_id)).all()
    editions = {row.id: row for row in db.exec(select(CampaignCardEdition)).all()}
    counts = Counter((copy.identity_number, copy.status) for copy in copies)
    cards = []
    for identity in identities:
        related = [copy for copy in copies if copy.identity_number == identity.number]
        cards.append({"number": identity.number, "catalog_item_id": identity.catalog_item_id,
            "name": identity.name, "color_family": identity.color_family,
            "color_hex": identity.color_hex, "color_icon": identity.color_icon,
            "total": len(related), "available": counts[(identity.number, "available")],
            "locked": counts[(identity.number, "locked")], "discovered": any(d.identity_number == identity.number for d in discoveries),
            "copies": [{"id": copy.id, "edition_id": copy.edition_id,
                "edition_name": editions[copy.edition_id].name, "serial_number": copy.serial_number,
                "status": copy.status, "transfer_class": copy.transfer_class,
                "finish": "holographic" if copy.source in FOIL_SOURCES else "standard",
                "fusion_power": fusion_power(copy)} for copy in related]})
    packs = db.exec(select(CampaignPackGrant).where(CampaignPackGrant.user_id == user_id).order_by(CampaignPackGrant.created_at)).all()
    boards = db.exec(select(CampaignBoardAsset).where(CampaignBoardAsset.user_id == user_id).order_by(CampaignBoardAsset.created_at)).all()
    board_results = _board_result_counts(db, [board.id for board in boards])
    loadout = db.get(CampaignLoadout, user_id)
    account = coin_account(db, user_id)
    db.commit()
    return {"cards": cards, "discovered": len(discoveries),
        "coins": {"balance": account.balance, "pack_cost": COIN_PACK_COST,
            "purchasable": account.balance >= COIN_PACK_COST,
            "notice": "Las monedas se ganan jugando; no se compran ni se transfieren."},
        "packs": [{"id": p.id, "title": p.title, "status": p.status, "card_count": p.card_count} for p in packs],
        "boards": [_board_payload(board, board_results.get(board.id)) for board in boards],
        "loadout": json.loads(loadout.board_ids_json) if loadout else [],
        "seasons": seasons(db),
        "physical": physical_eligibility(db, user_id)}


def _board_result_counts(db: Session, board_ids: list[str]) -> dict[str, Counter]:
    if not board_ids:
        return {}
    aggregates = db.exec(select(
        CampaignBoardResult.board_id, CampaignBoardResult.outcome, func.count(),
    ).where(CampaignBoardResult.board_id.in_(board_ids))
        .group_by(CampaignBoardResult.board_id, CampaignBoardResult.outcome)).all()
    counts: dict[str, Counter] = {}
    for board_id, outcome, count in aggregates:
        counts.setdefault(board_id, Counter())[outcome] = count
    return counts


def _board_payload(board: CampaignBoardAsset, results: Counter | None = None) -> dict:
    results = results or Counter()
    return {"id": board.id, "player_board_id": board.player_board_id, "name": board.name,
        "status": board.status, "origin": board.origin,
        "copy_ids": json.loads(board.copy_ids_json), "identity_numbers": json.loads(board.identity_numbers_json),
        "games_played": results["victory"] + results["defeat"] + results["participation"],
        "games_won": results["victory"], "games_lost": results["defeat"],
        "games_participated": results["participation"], "games_abandoned": results["abandoned"],
        "historical_games": board.games_played,
        "transfer_eligible": False, "created_at": board.created_at.isoformat()}


def _lock_board_owner(db: Session, user_id: str) -> None:
    owner = db.exec(select(User.id).where(User.privy_did == user_id).with_for_update()).first()
    if owner is None:
        raise HTTPException(404, "Cuenta no encontrada.")


def create_board(db: Session, user_id: str, request_id: str, name: str, copy_ids: list[str]) -> dict:
    if len(copy_ids) != 16 or len(set(copy_ids)) != 16:
        raise HTTPException(422, "Selecciona 16 copias distintas.")
    _lock_board_owner(db, user_id)
    normalized_name = name.strip() or "Mi tabla"
    existing = db.exec(select(CampaignBoardAsset).where(CampaignBoardAsset.user_id == user_id,
        CampaignBoardAsset.origin == f"request:{request_id}")).first()
    if existing:
        if existing.name != normalized_name or json.loads(existing.copy_ids_json) != copy_ids:
            raise HTTPException(409, "La solicitud ya se utilizó con otra composición.")
        return _board_payload(existing)
    copies = db.exec(select(CampaignCardCopy).where(CampaignCardCopy.id.in_(copy_ids)).with_for_update()).all()
    if len(copies) != 16 or any(c.owner_id != user_id or c.status != "available" for c in copies):
        raise HTTPException(409, "Una o más copias ya no están disponibles.")
    if len({c.identity_number for c in copies}) != 16:
        raise HTTPException(422, "Una tabla necesita 16 identidades diferentes.")
    copies_by_id = {copy.id: copy for copy in copies}
    copies = [copies_by_id[copy_id] for copy_id in copy_ids]
    identities = {row.number: row for row in db.exec(select(CampaignCardIdentity)).all()}
    player = PlayerBoard(user_id=user_id, name=normalized_name, is_tutorial=True,
        card_ids=[identities[c.identity_number].catalog_item_id for c in copies])
    db.add(player); db.flush()
    asset = CampaignBoardAsset(id=str(uuid.uuid4()), user_id=user_id, player_board_id=player.id,
        name=player.name, origin=f"request:{request_id}", copy_ids_json=json.dumps(copy_ids),
        identity_numbers_json=json.dumps([c.identity_number for c in copies]))
    db.add(asset)
    for copy in copies:
        copy.status = "locked"; copy.locked_board_id = asset.id; db.add(copy)
    db.commit(); return _board_payload(asset)


def dismantle_board(db: Session, user_id: str, board_id: str) -> dict:
    raise HTTPException(410, "Las tablas selladas se pueden archivar conservando sus cartas.")


def store_board(db: Session, user_id: str, board_id: str, *, stored: bool) -> dict:
    _lock_board_owner(db, user_id)
    boards = db.exec(select(CampaignBoardAsset).where(
        CampaignBoardAsset.user_id == user_id,
    ).order_by(CampaignBoardAsset.id).with_for_update()).all()
    board = next((item for item in boards if item.id == board_id), None)
    if not board:
        raise HTTPException(404, "Tabla no encontrada.")
    if board.status == "archived":
        raise HTTPException(409, "Esta tabla se desmontó anteriormente y sus cartas se devolvieron.")
    destination = "stored" if stored else "active"
    if board.status == destination:
        return _board_payload(board, _board_result_counts(db, [board.id]).get(board.id))
    if stored and not any(item.id != board_id and item.status == "active" for item in boards):
        raise HTTPException(409, "Conserva al menos una tabla disponible para jugar.")
    player = db.get(PlayerBoard, board.player_board_id)
    if not player or player.user_id != user_id:
        raise HTTPException(409, "No se encontró la tabla de juego asociada.")
    board.status = destination
    board.archived_at = datetime.utcnow() if stored else None
    player.is_dead = stored
    db.add(board)
    db.add(player)
    if stored:
        loadout = db.get(CampaignLoadout, user_id)
        if loadout:
            loadout.board_ids_json = json.dumps([value for value in json.loads(loadout.board_ids_json) if value != board.id])
            db.add(loadout)
    db.commit()
    return _board_payload(board, _board_result_counts(db, [board.id]).get(board.id))


def set_loadout(db: Session, user_id: str, board_ids: list[str]) -> dict:
    slots = get_campaign(db, user_id)["player_board_slots"]
    if not 1 <= len(board_ids) <= slots or len(set(board_ids)) != len(board_ids):
        raise HTTPException(422, f"Equipa entre 1 y {slots} tablas distintas.")
    boards = db.exec(select(CampaignBoardAsset).where(CampaignBoardAsset.id.in_(board_ids)).order_by(CampaignBoardAsset.id).with_for_update()).all()
    if len(boards) != len(board_ids) or any(b.user_id != user_id or b.status != "active" for b in boards):
        raise HTTPException(409, "Una tabla ya no está disponible.")
    row = db.get(CampaignLoadout, user_id) or CampaignLoadout(user_id=user_id)
    row.board_ids_json = json.dumps(board_ids); row.updated_at = datetime.utcnow(); db.add(row); db.commit()
    return {"board_ids": board_ids, "player_board_ids": [next(b.player_board_id for b in boards if b.id == value) for value in board_ids]}


def board_stats(db: Session, user_id: str, board_id: str) -> dict:
    board = db.exec(select(CampaignBoardAsset).where(CampaignBoardAsset.id == board_id,
        CampaignBoardAsset.user_id == user_id)).first()
    if not board: raise HTTPException(404, "Tabla no encontrada.")
    from app.models.online import OnlineBoardResult
    from app.core.config import settings

    online = {}
    if settings.ENABLE_FREE_ONLINE and settings.ENABLE_FREE_GAMEPLAY and settings.PRODUCT_MODE == "non_gambling":
        counts_by_result = dict(db.exec(select(OnlineBoardResult.outcome, func.count())
            .where(OnlineBoardResult.board_id == board.id).group_by(OnlineBoardResult.outcome)).all())
        online["online"] = {"games_played": sum(counts_by_result.values()) - counts_by_result.get("abandoned", 0),
                            "games_abandoned": counts_by_result.get("abandoned", 0),
                            "games_won": counts_by_result.get("victory", 0),
                            "games_lost": counts_by_result.get("defeat", 0),
                            "games_participated": counts_by_result.get("participation", 0)}
    numbers = json.loads(board.identity_numbers_json)
    identities = {row.number: row for row in db.exec(select(CampaignCardIdentity)).all()}
    colors = Counter(identities[number].color_family for number in numbers)
    counts = _board_result_counts(db, [board.id]).get(board.id, Counter())
    recent = db.exec(select(CampaignBoardResult).where(
        CampaignBoardResult.board_id == board.id,
    ).order_by(CampaignBoardResult.finished_at.desc(), CampaignBoardResult.session_id.desc()).limit(20)).all()
    marked = Counter(card for result in recent for card in json.loads(result.marked_card_ids_json))
    winning = Counter(card for result in recent for card in json.loads(result.winning_card_ids_json))
    games = counts["victory"] + counts["defeat"] + counts["participation"]
    win_rate = round(counts["victory"] / games * 100, 1) if games else None
    confidence = "alta" if games >= 100 else "media" if games >= 30 else "baja"
    decided = [result.outcome for result in recent if result.outcome in ("victory", "defeat")][:5]
    salinity = ("Aún sin historial" if len(decided) < 3
                else "Anda salada" if decided[:3] == ["defeat"] * 3
                else "En buena racha" if decided[:3] == ["victory"] * 3 else "Racha variada")
    return {**_board_payload(board, counts), **online, "win_rate": win_rate, "adjusted_performance": win_rate,
        "confidence": confidence, "color_distribution": dict(colors), "specialty": max(colors, key=colors.get),
        "recent_results": [{"outcome": row.outcome, "level_id": row.level_id,
                            "finished_at": row.finished_at.isoformat()} for row in recent[:5]],
        "salinity": salinity, "recent_sample_size": len(recent),
        "card_stats": [{"card_id": card_id, "marked": marked[card_id], "in_winning_pattern": winning[card_id]}
                       for card_id in sorted(marked.keys() | winning.keys())],
        "disclaimer": "La racha describe tus resultados recientes."}


def seasons(db: Session) -> list[dict]:
    return [{"id": s.id, "name": s.name, "status": s.status, "total_supply": s.total_supply,
        "issued_supply": s.issued_supply, "remaining_supply": max(0, s.total_supply - s.issued_supply),
        "starts_at": s.starts_at, "ends_at": s.ends_at} for s in db.exec(select(CampaignSeason)).all()]


def physical_eligibility(db: Session, user_id: str) -> dict:
    discovered = len(db.exec(select(CampaignCardDiscovery).where(CampaignCardDiscovery.user_id == user_id)).all())
    return {"eligible": discovered == 54, "discovered": discovered, "required": 54,
        "commerce_enabled": False, "message": "Completa las 54 identidades para desbloquear el configurador. Las compras siguen desactivadas."}

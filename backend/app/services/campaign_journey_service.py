"""Free account journey. Never calls economic, wallet, staking or chain services."""
from __future__ import annotations

from hashlib import sha256
import json
import random
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlmodel import Session, select
from sqlalchemy import delete, or_

from app.models.axolotito import Axolotito
from app.models.board import PlayerBoard
from app.models.campaign import CampaignProgress
from app.models.campaign_journey import CampaignActivity, CampaignJourney, CampaignReferral, CampaignSupport
from app.models.items import ItemCatalog, ItemType
from app.models.user import User
from app.services.campaign_service import STORY_SCENE_IDS, _require_campaign_enabled, get_campaign
from app.core.config import settings

RNG = random.SystemRandom()
STEPS = ("egg", "axo", "board", "practice", "complete")
DOCUMENT_VERSION = "campaign-2026-09"


def today_date():
    return datetime.now(timezone.utc).astimezone(ZoneInfo("America/Mexico_City")).date()


def campaign_access_ready(user: User) -> bool:
    """The campaign age/consent gate is authoritative on the server."""
    return (
        user.age_band in {"teen_13_17", "adult_18_plus"}
        and user.terms_accepted_version == DOCUMENT_VERSION
        and user.privacy_accepted_version == DOCUMENT_VERSION
    )


def require_campaign_access(user: User) -> None:
    if user.age_band == "under_13":
        raise HTTPException(403, "Esta prueba de campaña está disponible para personas de 13 años o más.")
    if not campaign_access_ready(user):
        raise HTTPException(409, "Completa tu perfil y acepta los documentos vigentes antes de jugar.")


def _user(session: Session, user_id: str) -> User:
    _require_campaign_enabled()
    user = session.exec(select(User).where(User.privy_did == user_id).with_for_update()).first()
    if not user:
        raise HTTPException(404, "No encontramos tu cuenta. Vuelve a iniciar sesión.")
    return user


def _journey(session: Session, user: User) -> tuple[CampaignJourney, dict]:
    row = session.get(CampaignJourney, user.privy_did)
    if row is None:
        row = CampaignJourney(user_id=user.privy_did, referral_code=user.id.hex[:16])
        session.add(row)
        session.flush()
    state = json.loads(row.state_json)
    state.setdefault("onboarding_step", "complete" if user.tutorial_completed and campaign_access_ready(user) else "egg")
    state.setdefault("unlocked_card_ids", [])
    state.setdefault("cosmetics", [])
    state.setdefault("grants", {})
    state.setdefault("seen_story_scenes", [])
    return row, state


def _save(session: Session, row: CampaignJourney, state: dict):
    row.state_json = json.dumps(state)
    row.updated_at = datetime.utcnow()
    session.add(row)


def canonical_cards(session: Session) -> list[ItemCatalog]:
    rows = session.exec(select(ItemCatalog).where(ItemCatalog.item_type == ItemType.CARD, ItemCatalog.is_active == True)).all()
    by_number = {}
    for card in sorted(rows, key=lambda c: c.id):
        try:
            number = int((card.item_metadata or {}).get("numero_loteria", 0))
        except (TypeError, ValueError):
            continue
        if 1 <= number <= 54:
            if number in by_number:
                raise HTTPException(503, "El catálogo tiene números duplicados; requiere revisión.")
            by_number[number] = card
    if set(by_number) != set(range(1, 55)):
        raise HTTPException(503, "El catálogo necesita sus 54 cartas. Ejecuta el bootstrap local de campaña.")
    return [by_number[n] for n in range(1, 55)]


def _grant_board(session: Session, user_id: str, state: dict, cards: list[ItemCatalog], key: str, offset: int) -> PlayerBoard:
    grant = state["grants"].get(key)
    board = session.get(PlayerBoard, grant) if grant else None
    if not board or board.user_id != user_id or board.is_dead:
        ids = [cards[(offset + i * 5) % 54].id for i in range(16)]
        board = PlayerBoard(user_id=user_id, name={"starter": "Mi primera tabla", "board_3": "Tabla de los Canales", "board_6": "Tabla Nocturna", "board_9": "Tabla Lunar"}.get(key, "Tabla de campaña"), card_ids=ids, is_tutorial=True)
        session.add(board)
        session.flush()
        state["grants"][key] = board.id
    state["unlocked_card_ids"] = sorted(set(state["unlocked_card_ids"]) | set(board.card_ids))
    return board


SPRITE_PARTS = {"palette": 8, "gills": 6, "eyes": 6, "tail": 5, "markings": 6, "accessory": 6}


def _birth_sprite(account_id: str) -> dict:
    digest = sha256(f"axolotto-birth-v1:{account_id}".encode()).digest()
    recipe = {part: digest[index] % count for index, (part, count) in enumerate(SPRITE_PARTS.items())}
    recipe["accessory"] = 0
    return recipe


def _legacy_sprite(axolotito: Axolotito) -> dict:
    # Same seed and arithmetic as the original browser renderer.
    recipe = {}
    for part, count in SPRITE_PARTS.items():
        value = 2166136261
        for character in f"{part}:axolotto-v1:{axolotito.id}":
            value = ((value ^ ord(character)) * 16777619) & 0xffffffff
        value = ((value ^ (value >> 16)) * 0x45d9f3b) & 0xffffffff
        recipe[part] = (value ^ (value >> 16)) % count
    recipe["palette"] = {"pink": 0, "gold": 1, "gray_light": 2}.get(
        axolotito.skin_color, recipe["palette"])
    return recipe


REGIONAL_ACCESSORIES = {
    6: ("panuelo_canales", 2, "Pañuelo de Los Canales"),
    9: ("broche_jardin", 5, "Broche del Jardín Nocturno"),
    30: ("collar_jade", 4, "Collar de jade"),
}


def _sprite_wardrobe(axolotito: Axolotito, highest: int, cosmetics: list[str]) -> tuple[dict, list[int]]:
    sprite = dict(axolotito.campaign_sprite or _legacy_sprite(axolotito))
    original = sprite.pop("original_accessory", sprite["accessory"])
    available = {0, original, sprite["accessory"]}
    if highest >= 3:
        available.add(1)
    if highest >= 12:
        available.add(3)
    available.update(variant for key, variant, _ in REGIONAL_ACCESSORIES.values() if key in cosmetics)
    return sprite, sorted(available)


def _sprite_payload(axolotito: Axolotito, highest: int, cosmetics: list[str]) -> dict:
    sprite, accessories = _sprite_wardrobe(axolotito, highest, cosmetics)
    return {"sprite": sprite, "accessories": accessories}

def _ensure_starter(session: Session, user: User, state: dict, cards: list[ItemCatalog]):
    valid_ids = {c.id for c in cards}
    boards = session.exec(select(PlayerBoard).where(PlayerBoard.user_id == user.privy_did, PlayerBoard.is_tutorial == True, PlayerBoard.blockchain_token_id == None, PlayerBoard.is_dead == False)).all()
    valid = [b for b in boards if len(b.card_ids) == 16 and len(set(b.card_ids)) == 16 and set(b.card_ids) <= valid_ids]
    board = next((b for b in valid if b.id == state["grants"].get("starter")), None)
    if board is None and valid:
        board = valid[0]
        state["grants"]["starter"] = board.id
    if board is None:
        # Preserve incomplete legacy assets; create only the missing usable component.
        state["grants"].pop("starter", None)
        board = _grant_board(session, user.privy_did, state, cards, "starter", 0)
    axo = session.get(Axolotito, state.get("starter_axo_id")) if state.get("starter_axo_id") else None
    if not axo or axo.user_id != user.privy_did:
        axo = session.exec(select(Axolotito).where(Axolotito.user_id == user.privy_did, Axolotito.is_tutorial == True, Axolotito.blockchain_token_id == None)).first()
    if axo is None:
        appearance = RNG.choice(["pink", "gold", "gray_light"])
        axo = Axolotito(user_id=user.privy_did, name="Mi Axolotito", skin_color=appearance, campaign_sprite=_birth_sprite(str(user.id)), is_tutorial=True, is_main=True, stat_focus=50, stat_agility=25, stat_stamina=100, stat_luck=25, stat_salinity=0, assigned_board_id=board.id)
        session.add(axo)
        session.flush()
    if not axo.assigned_board_id:
        axo.assigned_board_id = board.id
        session.add(axo)
    state["starter_axo_id"] = axo.id
    state["appearance"] = axo.skin_color
    state["unlocked_card_ids"] = sorted(set(state["unlocked_card_ids"]) | set(board.card_ids))
    progress = session.get(CampaignProgress, user.privy_did)
    highest = progress.highest_completed_level if progress else 0
    return axo, board


def collection(session: Session, user_id: str) -> dict:
    from app.services.campaign_session_service import stat_effects
    user = _user(session, user_id)
    row, state = _journey(session, user)
    cards = canonical_cards(session)
    axo, board = _ensure_starter(session, user, state, cards)
    from app.services import campaign_collection_service as card_collection
    card_collection.backfill_boards(session, user_id, cards)
    _save(session, row, state)
    boards = session.exec(select(PlayerBoard).where(PlayerBoard.user_id == user_id, PlayerBoard.is_dead == False, PlayerBoard.is_npc_pool == False)).all()
    axos = session.exec(select(Axolotito).where(Axolotito.user_id == user_id)).all()
    progress = session.get(CampaignProgress, user_id)
    highest = progress.highest_completed_level if progress else 0
    valid = {c.id for c in cards}
    result = {
        "starter": {"axo_id": axo.id, "board_id": board.id, "appearance": state["appearance"]},
        "axolotitos": [{"id": a.id, "name": a.name, "appearance": a.skin_color, **_sprite_payload(a, highest, state["cosmetics"]), "level": a.level, "experience": a.experience, "stat_effects": stat_effects(a)} for a in axos],
        "boards": [{"id": b.id, "name": b.name, "card_ids": b.card_ids, "editable": b.is_tutorial and b.blockchain_token_id is None} for b in boards if len(b.card_ids) == len(set(b.card_ids)) == 16 and set(b.card_ids) <= valid],
        "catalog": [{"id": c.id, "name": c.name, "number": int(c.item_metadata["numero_loteria"]), "image_url": (c.item_metadata or {}).get("image_url"),
            "color_family": card_collection._color(int(c.item_metadata["numero_loteria"]))[0],
            "color_label": card_collection._color(int(c.item_metadata["numero_loteria"]))[1],
            "color_hex": card_collection._color(int(c.item_metadata["numero_loteria"]))[2],
            "color_icon": card_collection._color(int(c.item_metadata["numero_loteria"]))[3]} for c in cards],
        "unlocked_card_ids": state["unlocked_card_ids"], "cosmetics": state["cosmetics"], "equipped_cosmetic": state.get("equipped_cosmetic"),
        "seen_story_scenes": state["seen_story_scenes"],
        "profile": {"nickname": user.nickname or "Explorador", "age_band": user.age_band, "profile_complete": bool(state.get("profile_complete")), "onboarding_step": state["onboarding_step"]},
    }
    session.commit()
    return result


def bootstrap(session: Session, user_id: str) -> dict:
    result = collection(session, user_id)
    result["campaign"] = get_campaign(session, user_id)
    _, state = _journey(session, _user(session, user_id))
    result["discoveries"] = list(state.get("discoveries", {}).values())
    from app.services.campaign_collection_service import coin_account
    coins = coin_account(session, user_id)
    result["campaign_coins"] = coins.balance
    result["leaderboard_enabled"] = settings.ENABLE_CAMPAIGN_LEADERBOARD
    from app.models.campaign import CampaignSession
    active = session.exec(select(CampaignSession).where(CampaignSession.user_id == user_id, CampaignSession.status != "finished")).first()
    result["active_session_id"] = active.id if active else None
    session.commit()
    return result


def reset_campaign_for_development(session: Session, user_id: str) -> dict:
    """Delete only this user's campaign state. Never available outside local mode."""
    from app.core.config import settings
    if settings.BLOCKCHAIN_MODE != "local":
        raise HTTPException(404, "Ruta no disponible.")
    return reset_campaign_progress(session, user_id, development=True)


def reset_campaign_progress(session: Session, user_id: str, *, development: bool = False) -> dict:
    """Clear the authenticated player's free campaign in one transaction."""
    user = _user(session, user_id)
    from app.models.campaign import CampaignAttempt, CampaignSession, CampaignSessionEvent
    from app.models.campaign_collection import (
        CampaignBoardAsset, CampaignCardCopy, CampaignCardDiscovery,
        CampaignPackGrant, CampaignLoadout, CampaignCoinAccount, CampaignCoinEvent,
    )
    session_ids = [row.id for row in session.exec(select(CampaignSession).where(
        CampaignSession.user_id == user_id)).all()]
    if session_ids:
        session.exec(delete(CampaignSessionEvent).where(CampaignSessionEvent.session_id.in_(session_ids)))
    session.exec(delete(CampaignSession).where(CampaignSession.user_id == user_id))
    session.exec(delete(CampaignAttempt).where(CampaignAttempt.user_id == user_id))
    session.exec(delete(CampaignActivity).where(CampaignActivity.user_id == user_id))
    if development:
        session.exec(delete(CampaignSupport).where(CampaignSupport.user_id == user_id))
        session.exec(delete(CampaignReferral).where(or_(
            CampaignReferral.invitee_id == user_id,
            CampaignReferral.inviter_id == user_id)))
    session.exec(delete(CampaignCoinEvent).where(CampaignCoinEvent.user_id == user_id))
    session.exec(delete(CampaignCoinAccount).where(CampaignCoinAccount.user_id == user_id))
    session.exec(delete(CampaignLoadout).where(CampaignLoadout.user_id == user_id))
    session.exec(delete(CampaignPackGrant).where(CampaignPackGrant.user_id == user_id))
    session.exec(delete(CampaignCardCopy).where(CampaignCardCopy.owner_id == user_id))
    session.exec(delete(CampaignCardDiscovery).where(CampaignCardDiscovery.user_id == user_id))
    session.exec(delete(CampaignBoardAsset).where(CampaignBoardAsset.user_id == user_id))
    session.exec(delete(Axolotito).where(
        Axolotito.user_id == user_id, Axolotito.is_tutorial == True))
    session.exec(delete(PlayerBoard).where(
        PlayerBoard.user_id == user_id, PlayerBoard.is_tutorial == True))
    session.exec(delete(CampaignProgress).where(CampaignProgress.user_id == user_id))
    journey = session.get(CampaignJourney, user_id)
    if journey:
        contact = json.loads(journey.state_json).get("beta_contact")
        if contact:
            _save(session, journey, {"beta_contact": contact})
        else:
            session.delete(journey)
    user.tutorial_completed = False
    session.add(user)
    session.commit()
    return {"ok": True, "message": "El progreso de campaña volvió a cero."}


def profile(session: Session, user_id: str, data: dict):
    user = _user(session, user_id)
    row, state = _journey(session, user)
    if not data["terms_accepted"] or not data["privacy_accepted"]:
        raise HTTPException(422, "Revisa y acepta los documentos antes de continuar.")
    if data["age_band"] == "under_13":
        raise HTTPException(403, "Esta prueba de campaña está disponible para personas de 13 años o más.")
    user.nickname = data["nickname"].strip()
    if not user.nickname:
        raise HTTPException(422, "Escribe un alias.")
    user.age_band = data["age_band"]
    # Self-declaration never grants age assurance or commercial capabilities.
    user.terms_accepted_version = DOCUMENT_VERSION
    user.privacy_accepted_version = DOCUMENT_VERSION
    state["profile_complete"] = True
    state.setdefault("onboarding_times", {}).setdefault("profile", datetime.now(timezone.utc).isoformat())
    session.add(user)
    _save(session, row, state)
    session.commit()
    return {"ok": True}


def onboarding(session: Session, user_id: str, step: str, axo_name: str | None):
    user = _user(session, user_id)
    row, state = _journey(session, user)
    axo, _ = _ensure_starter(session, user, state, canonical_cards(session))
    if axo_name is not None and axo_name.strip():
        axo.name = axo_name.strip()
        session.add(axo)
    if STEPS.index(step) >= STEPS.index(state["onboarding_step"]):
        state["onboarding_step"] = step
        state.setdefault("onboarding_times", {}).setdefault(step, datetime.now(timezone.utc).isoformat())
    if step == "complete":
        require_campaign_access(user)
        user.tutorial_completed = True
        session.add(user)
    _save(session, row, state)
    session.commit()
    return {"ok": True, "onboarding_step": state["onboarding_step"]}


def save_board(session: Session, user_id: str, name: str, card_ids: list[int], board_id: int | None):
    user = _user(session, user_id)
    row, state = _journey(session, user)
    progress = session.get(CampaignProgress, user_id)
    if not progress or progress.highest_completed_level < 6:
        raise HTTPException(403, "El taller se desbloquea al completar el nivel 6.")
    if len(card_ids) != 16 or len(set(card_ids)) != 16 or not set(card_ids) <= set(state["unlocked_card_ids"]):
        raise HTTPException(422, "Selecciona 16 diseños diferentes que hayas desbloqueado.")
    if not set(card_ids) <= {c.id for c in canonical_cards(session)}:
        raise HTTPException(422, "Hay cartas fuera del mazo de campaña.")
    board = session.get(PlayerBoard, board_id) if board_id else None
    if board_id and (not board or board.user_id != user_id or not board.is_tutorial or board.blockchain_token_id is not None):
        raise HTTPException(403, "Solo puedes editar tus diseños gratuitos de campaña.")
    if board:
        from app.models.campaign_collection import CampaignBoardAsset
        sealed = session.exec(select(CampaignBoardAsset).where(CampaignBoardAsset.player_board_id == board.id)).first()
        if sealed:
            raise HTTPException(409, "La composición de una tabla sellada es permanente.")
    if not board:
        existing = session.exec(select(PlayerBoard).where(PlayerBoard.user_id == user_id, PlayerBoard.is_tutorial == True)).all()
        if len(existing) >= 24:
            raise HTTPException(409, "Tienes 24 diseños. Edita uno existente.")
        board = PlayerBoard(user_id=user_id, is_tutorial=True)
    board.name = name.strip() or "Mi diseño"
    board.card_ids = card_ids
    session.add(board)
    session.commit()
    return {"id": board.id, "name": board.name, "card_ids": board.card_ids}


def record_completion(session: Session, user_id: str, level_id: int, result: str, stars: int, session_id: str, turns: int, errors: int):
    """Called inside the session result transaction; no commits here."""
    if session.exec(select(CampaignActivity).where(CampaignActivity.session_id == session_id)).first():
        return []
    user = _user(session, user_id)
    row, state = _journey(session, user)
    session.add(CampaignActivity(user_id=user_id, session_id=session_id, day=today_date().isoformat(), level_id=level_id, result=result, stars=stars, turns=turns, errors=errors))
    rewards = []
    if result == "victory":
        from app.services.campaign_collection_service import award_coins
        coin_result = award_coins(session, user_id, f"match:{session_id}", 40, "level_victory")
        rewards.append({"type": "coins", "title": "+40 monedas", "description": "Úsalas para obtener sobrecitos base.", "icon": "●", "balance": coin_result["balance"]})
        if level_id in (3, 6, 9):
            slot_key = f"slot_{level_id}"
            if slot_key not in state["grants"]:
                state["grants"][slot_key] = True
                rewards.append({"type": "board_slot", "title": f"Espacio de tabla {1 + level_id // 3}", "description": "Puedes llevar una tabla adicional a cada partida.", "icon": "+"})

        key = f"level_{level_id}"
        if level_id > 0 and key not in state["grants"]:
            from app.services.campaign_collection_service import grant_construction_kit
            from app.services.campaign_service import _level
            level = _level(level_id)
            rewards.extend(grant_construction_kit(session, user_id, level["kit"], level["pack_positions"]))
            state["grants"][key] = True
            axo = session.get(Axolotito, state.get("starter_axo_id")) if state.get("starter_axo_id") else None
            if not axo or axo.user_id != user_id:
                axo = session.exec(select(Axolotito).where(Axolotito.user_id == user_id).order_by(Axolotito.is_main.desc(), Axolotito.id)).first()
            if axo:
                axo.experience += 100
                axo.level = 1 + axo.experience // 300
                # Free deterministic growth, never touches legacy energy or wallets.
                axo.stat_focus = min(100, axo.stat_focus + 2)
                axo.stat_agility = min(100, axo.stat_agility + 2)
                session.add(axo)
                rewards.append({"type": "axo_growth", "id": axo.id, "title": f"{axo.name} creció", "description": "+100 experiencia · +2 Enfoque · +2 Agilidad", "icon": "✿"})
        if level_id in REGIONAL_ACCESSORIES:
            key, _, title = REGIONAL_ACCESSORIES[level_id]
            if key not in state["cosmetics"]:
                state["cosmetics"].append(key)
                rewards.append({"type": "cosmetic", "id": key, "title": title,
                                "description": "Pruébatelo en el guardarropa de tu Axolotito.", "icon": "✦"})
        if level_id == 3 and "flor_manantial" not in state["cosmetics"]:
            state["cosmetics"].append("flor_manantial")
            rewards.append({"type": "cosmetic", "id": "flor_manantial", "title": "Flor del Manantial",
                            "description": "Equípala en el guardarropa de tu Axolotito.", "icon": "✿"})
        if level_id == 12 and "corona_lunar" not in state["cosmetics"]:
            state["cosmetics"].append("corona_lunar")
            rewards.append({"type": "cosmetic", "id": "corona_lunar", "title": "Corona lunar", "description": "Apariencia de final de capítulo.", "icon": "♛"})
        if level_id == 6 and "companion_6" not in state["grants"]:
            companion = Axolotito(user_id=user_id, name="Luna", skin_color="gray_light", is_tutorial=True, stat_focus=65, stat_agility=15, stat_stamina=150, stat_luck=25, stat_salinity=0)
            session.add(companion)
            session.flush()
            state["grants"]["companion_6"] = companion.id
            rewards.append({"type": "companion", "id": companion.id, "title": "Luna se une a tu equipo", "description": "Un nuevo Axolotito te espera en Equipo.", "icon": "✦"})
        if level_id == 0 and "explorador_diario" not in state["cosmetics"]:
            state["cosmetics"].append("explorador_diario")
            rewards.append({"type": "cosmetic", "id": "explorador_diario", "title": "Explorador diario", "description": "Nueva apariencia obtenida en el reto diario.", "icon": "☀"})
        referral = session.get(CampaignReferral, user_id)
        progress = session.get(CampaignProgress, user_id)
        if referral and not referral.milestone_completed and user.tutorial_completed and progress and progress.highest_completed_level >= 3:
            referral.milestone_completed = True
            referral.eligibility_status = "pending_review"
            session.add(referral)
    elif result == "defeat":
        from app.services.campaign_collection_service import award_coins
        coin_result = award_coins(session, user_id, f"match:{session_id}", 10, "level_attempt")
        rewards.append({"type": "coins", "title": "+10 monedas", "description": "Tu intento también cuenta.", "icon": "●", "balance": coin_result["balance"]})
    if result == "victory":
        pending = state.setdefault("discoveries", {})
        for index, reward in enumerate(rewards):
            # Group recurring rewards while retaining each individual item.
            key = reward["type"] if reward["type"] in ("coins", "axo_growth") else f"{session_id}-{index}"
            reward["discovery_key"] = key
            pending[key] = reward
    _save(session, row, state)
    return rewards


def discover_reward(session: Session, user_id: str, key: str):
    from app.services.campaign_session_service import _user_lock
    user = _user_lock(session, user_id)
    require_campaign_access(user)
    row, state = _journey(session, user)
    state.get("discoveries", {}).pop(key, None)
    _save(session, row, state)
    session.commit()
    return {"ok": True}


def today(session: Session, user_id: str):
    user = _user(session, user_id)
    row, state = _journey(session, user)
    day = today_date()
    week_start = day - timedelta(days=day.weekday())
    activities = session.exec(select(CampaignActivity).where(CampaignActivity.user_id == user_id)).all()
    victories = [a for a in activities if a.result == "victory"]
    current = [a for a in victories if a.day == day.isoformat()]
    weekly = [a for a in victories if a.day >= week_start.isoformat()]
    dates = {a.day for a in victories} | set(state.get("recovered_days", []))
    cursor = day if day.isoformat() in dates else day - timedelta(days=1)
    streak = 0
    while cursor.isoformat() in dates:
        streak += 1
        cursor -= timedelta(days=1)
    refs = session.exec(select(CampaignReferral).where(CampaignReferral.inviter_id == user_id)).all()
    verified = sum(r.completed for r in refs)
    own_referral = session.get(CampaignReferral, user_id)
    if verified and "amigo_del_cenote" not in state["cosmetics"]:
        state["cosmetics"].append("amigo_del_cenote")
    if own_referral and own_referral.completed and "amigo_del_cenote" not in state["cosmetics"]:
        state["cosmetics"].append("amigo_del_cenote")
    if len(weekly) >= 5 and "marco_semanal" not in state["cosmetics"]:
        state["cosmetics"].append("marco_semanal")
    _save(session, row, state)
    session.commit()
    echo_rows = session.exec(select(CampaignActivity).where(CampaignActivity.day == day.isoformat(), CampaignActivity.turns >= 4, CampaignActivity.result.in_(["victory", "defeat"]))).all()
    echoes = len({a.user_id for a in echo_rows})
    return {"date": day.isoformat(), "missions": [
        {"id": "play", "title": "Completa un nivel", "progress": min(1, len(current)), "target": 1, "reward": "Un día de racha"},
        {"id": "precision", "title": "Gana sin errores de marcado", "progress": int(any(a.errors == 0 for a in current)), "target": 1, "reward": "Progreso semanal"},
        {"id": "daily", "title": "Completa el reto diario", "progress": int(any(a.level_id == 0 for a in current)), "target": 1, "reward": "Apariencia Explorador diario (una vez)"}],
        "streak": streak, "can_recover": (day - timedelta(days=1)).isoformat() not in dates and (day - timedelta(days=2)).isoformat() in dates and len(current) >= 2 and state.get("recovery_week") != week_start.isoformat(),
        "weekly": {"progress": min(5, len(weekly)), "target": 5, "reward": "Marco semanal", "claimed": "marco_semanal" in state["cosmetics"]},
        "lunar": {"theme": ["Luna del Manantial", "Luna de los Canales", "Luna Nocturna", "Luna del Templo"][((day.toordinal() // 7) % 4)], "days": [{"date": (week_start + timedelta(days=i)).isoformat(), "completed": (week_start + timedelta(days=i)).isoformat() in dates} for i in range(7)]},
        "echoes": {"progress": echoes, "target": 100, "phase": 1 + echoes // 100, "description": "Ecos narrativos; sin pozo ni bienes transferibles"},
        "referrals": {"code": row.referral_code, "pending": len(refs) - verified, "completed": verified, "reward": "Apariencia Amigo del cenote", "applied": own_referral is not None, "eligibility": own_referral.eligibility_status if own_referral else None}, "cosmetics": state["cosmetics"]}


def apply_referral(session: Session, user_id: str, code: str):
    user = _user(session, user_id)
    progress = session.get(CampaignProgress, user_id)
    if progress and progress.highest_completed_level >= 3:
        raise HTTPException(409, "La invitación se aplica antes de completar el nivel 3.")
    inviter = session.exec(select(CampaignJourney).where(CampaignJourney.referral_code == code.strip().lower())).first()
    if not inviter or inviter.user_id == user_id:
        raise HTTPException(422, "Código de invitación inválido.")
    existing = session.get(CampaignReferral, user_id)
    if existing:
        if existing.inviter_id == inviter.user_id:
            return {"ok": True}
        raise HTTPException(409, "Ya aplicaste una invitación.")
    recent_cutoff = datetime.utcnow() - timedelta(hours=24)
    recent = session.exec(select(CampaignReferral).where(CampaignReferral.inviter_id == inviter.user_id)).all()
    if sum(ref.created_at >= recent_cutoff for ref in recent) >= 10:
        raise HTTPException(429, "Este código alcanzó el límite diario de verificaciones. Intenta mañana.")
    # Reject cycles without trusting any client-reported milestone.
    cursor, visited = inviter.user_id, {user_id}
    while cursor:
        if cursor in visited:
            raise HTTPException(422, "No se permiten cadenas circulares de invitaciones.")
        visited.add(cursor)
        parent = session.get(CampaignReferral, cursor)
        cursor = parent.inviter_id if parent else None
    session.add(CampaignReferral(invitee_id=user.privy_did, inviter_id=inviter.user_id))
    session.commit()
    return {"ok": True}


def decide_referral_eligibility(session: Session, invitee_id: str, *, approved: bool, reviewer: str):
    """Trusted-worker hook. It is intentionally not exposed as a player API."""
    if not reviewer.strip():
        raise ValueError("A reviewer/evidence reference is required")
    referral = session.exec(select(CampaignReferral).where(
        CampaignReferral.invitee_id == invitee_id
    ).with_for_update()).first()
    if not referral or not referral.milestone_completed:
        raise HTTPException(409, "El referido todavía no completa los hitos verificados por servidor.")
    if referral.eligibility_status in {"approved", "rejected"}:
        if referral.completed != approved:
            raise HTTPException(409, "La elegibilidad ya tiene una decisión final.")
        return {"ok": True, "status": referral.eligibility_status}
    referral.eligibility_status = "approved" if approved else "rejected"
    referral.completed = approved
    referral.reviewed_at = datetime.utcnow()
    referral.review_reference = reviewer.strip()[:128]
    session.add(referral)
    session.commit()
    return {"ok": True, "status": referral.eligibility_status}


def recover_streak(session: Session, user_id: str):
    # today() commits; reacquire the lock and revalidate inside this transaction.
    _user(session, user_id)
    row, state = _journey(session, session.exec(select(User).where(User.privy_did == user_id)).one())
    day = today_date()
    yesterday, previous = (day - timedelta(days=1)).isoformat(), (day - timedelta(days=2)).isoformat()
    week = (day - timedelta(days=day.weekday())).isoformat()
    wins = session.exec(select(CampaignActivity).where(CampaignActivity.user_id == user_id, CampaignActivity.result == "victory")).all()
    dates = {a.day for a in wins} | set(state.get("recovered_days", []))
    if yesterday in dates or previous not in dates or sum(a.day == day.isoformat() for a in wins) < 2 or state.get("recovery_week") == week:
        raise HTTPException(409, "Recupera una ausencia tras completar dos niveles hoy, una vez por semana.")
    state.setdefault("recovered_days", []).append(yesterday)
    state["recovery_week"] = week
    _save(session, row, state)
    session.commit()
    return {"ok": True}


def equip_cosmetic(session: Session, user_id: str, cosmetic: str | None):
    user = _user(session, user_id)
    row, state = _journey(session, user)
    if cosmetic is not None and cosmetic not in state["cosmetics"]:
        raise HTTPException(403, "Apariencia no desbloqueada.")
    state["equipped_cosmetic"] = cosmetic
    _save(session, row, state)
    session.commit()
    return {"ok": True}


def mark_story_scene_seen(session: Session, user_id: str, scene_id: str):
    user = _user(session, user_id)
    require_campaign_access(user)
    if scene_id not in STORY_SCENE_IDS:
        raise HTTPException(404, "Escena de historia inexistente.")
    row, state = _journey(session, user)
    seen = set(state["seen_story_scenes"])
    seen.add(scene_id)
    state["seen_story_scenes"] = sorted(seen)
    _save(session, row, state)
    session.commit()
    return {"ok": True, "scene_id": scene_id, "seen": True}


def support(session: Session, user_id: str, category: str, message: str, session_id: str | None):
    _user(session, user_id)
    recent = session.exec(select(CampaignSupport).where(CampaignSupport.user_id == user_id, CampaignSupport.created_at >= datetime.utcnow() - timedelta(hours=1))).all()
    if len(recent) >= 5:
        raise HTTPException(429, "Ya recibimos tus reportes. Intenta más tarde.")
    if session_id:
        from app.models.campaign import CampaignSession
        match = session.get(CampaignSession, session_id)
        if not match or match.user_id != user_id:
            raise HTTPException(404, "Intento no encontrado.")
    report = CampaignSupport(user_id=user_id, category=category, message=message, session_id=session_id)
    session.add(report)
    session.commit()
    return {"id": report.id, "message": "Reporte registrado. Conserva este folio para soporte."}


def save_sprite(session: Session, user_id: str, axolotito_id: int, recipe: dict) -> dict:
    axolotito = session.get(Axolotito, axolotito_id)
    if axolotito is None or axolotito.user_id != user_id:
        raise HTTPException(404, "Axolotito no disponible.")
    progress = session.get(CampaignProgress, user_id)
    _, state = _journey(session, _user(session, user_id))
    current, available = _sprite_wardrobe(axolotito, progress.highest_completed_level if progress else 0, state["cosmetics"])
    if any(recipe[part] != current[part] for part in SPRITE_PARTS if part != "accessory"):
        raise HTTPException(422, "Los rasgos de tu Axolotito son permanentes.")
    if recipe["accessory"] not in available:
        raise HTTPException(403, "Todavía no has desbloqueado ese accesorio.")
    original = (axolotito.campaign_sprite or {}).get("original_accessory", current["accessory"])
    axolotito.campaign_sprite = {**recipe, "original_accessory": original}
    session.add(axolotito)
    session.commit()
    return {"sprite": recipe}

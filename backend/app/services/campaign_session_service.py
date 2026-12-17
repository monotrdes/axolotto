"""Clock-driven, non-economic campaign sessions. Private state never leaves DB."""
from __future__ import annotations

import json
import random
import time
import uuid
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.models.axolotito import Axolotito
from app.models.board import PlayerBoard
from app.models.campaign import (CampaignAttempt, CampaignProgress, CampaignSession,
                                 CampaignSessionEvent, CampaignDailyChallenge)
from app.models.items import ItemCatalog, ItemType
from app.models.user import User
from app.services.campaign_board_power import activate_board_power, equipped_board_powers, public_board_powers
from app.services.campaign_service import (
    CAMPAIGN_VERSION,
    OPPONENTS,
    PATTERN_ROUTES,
    _failed_attempts,
    _level,
    _pattern_complete,
    _require_campaign_enabled,
    unlocked_powerups,
    LEVELS,
    LEGACY_LEVEL_COUNT,
    route_progress,
    next_route_level,
)

RNG = random.SystemRandom()
OPENING_CHANT_SECONDS = 3.0


def _now() -> float:
    return time.time()


def stat_effects(
    axo: Axolotito,
    *,
    base_interval_seconds: float = 4.5,
    pace_mode: str = "normal",
    apply_agility: bool = True,
) -> dict:
    agility = min(100, max(0, float(axo.stat_agility or 0)))
    agility_bonus = round(agility * 0.0075, 2) if apply_agility else 0.0
    comfort_bonus = 1.25 if pace_mode == "comfortable" else 0.0
    interval = round(base_interval_seconds + agility_bonus + comfort_bonus, 2)
    return {
        "interval_seconds": interval,
        "agility_bonus_seconds": agility_bonus,
        "comfort_bonus_seconds": comfort_bonus,
        "highlight_seconds": round(2 + min(100, max(0, axo.stat_focus)) / 25, 2),
        "aid_charges": 1 + min(2, max(0, int(axo.stat_stamina) // 100)),
        "luck_saves": 1 if axo.stat_luck > 0 else 0,
    }


def _pace(level: dict, axo: Axolotito, mode: str, pace_mode: str) -> dict:
    base = 3.5 if mode == "daily" else float(level["base_call_interval_seconds"])
    effects = stat_effects(
        axo,
        base_interval_seconds=base,
        pace_mode=pace_mode,
        apply_agility=mode != "daily",
    )
    return {
        "mode": pace_mode,
        "base_seconds": base,
        "agility_bonus_seconds": effects["agility_bonus_seconds"],
        "comfort_bonus_seconds": effects["comfort_bonus_seconds"],
        "effective_seconds": effects["interval_seconds"],
    }


def _interval_seconds(state: dict) -> float:
    """Keep unfinished v2 sessions on their original frozen cadence."""
    if state.get("version", 2) >= 3:
        return float(state["pace"]["effective_seconds"])
    return float(state["stat_effects"]["interval_seconds"])


def _call_interval(state: dict) -> float:
    interval = _interval_seconds(state)
    if state.get("mode") == "daily" or (state.get("pace") or {}).get("mode") != "dynamic" or state.get("claim_ready"):
        return interval
    drawn = state["drawn_card_ids"]
    if len(drawn) < 3:
        return interval
    boards = state["player_boards"]
    all_cards = {card for board in boards for card in board["card_ids"]}
    if all_cards.intersection(drawn[-3:]):
        return interval
    if any(card in drawn and cell not in board["marked_indices"]
           for board in boards for cell, card in enumerate(board["card_ids"])):
        return interval
    return min(interval, 2.1)


def _prompt_claim(state: dict) -> bool:
    drawn = {card: turn for turn, card in enumerate(state["drawn_card_ids"], 1)}
    routes = PATTERN_ROUTES[state["level"]["phases"][state["phase"]]]
    candidates = (
        max(drawn[board["card_ids"][cell]] for cell in route)
        for board in state["player_boards"] for route in routes
        if all(board["card_ids"][cell] in drawn for cell in route)
    )
    first = min(candidates, default=None)
    if first is None:
        return False
    return len(drawn) <= max(first, state.get("phase_started_turn", 0)) + 1


def _opponent(level: dict, mode: str) -> dict:
    if mode == "daily":
        return {
            "id": "daily-guardian",
            "name": "Guardián del día",
            "species": "Maestro invitado",
            "portrait_key": "daily-guardian-focused",
            "total_boards": 1,
        }
    opponent_id = level["opponent_id"]
    definition = OPPONENTS[opponent_id]
    return {
        "id": opponent_id,
        **definition,
        "portrait_key": f"{opponent_id}-focused",
        "total_boards": level["enemy_tables"],
    }


def _user_lock(db: Session, user_id: str) -> User:
    _require_campaign_enabled()
    user = db.exec(select(User).where(User.privy_did == user_id).with_for_update()).first()
    if not user:
        raise HTTPException(404, "Cuenta no encontrada.")
    return user


def _progress(db: Session, user_id: str) -> CampaignProgress:
    progress = db.get(CampaignProgress, user_id)
    if not progress:
        progress = CampaignProgress(user_id=user_id)
        db.add(progress)
        db.flush()
    return progress


def canonical_cards(db: Session) -> list[int]:
    rows = db.exec(select(ItemCatalog).where(ItemCatalog.item_type == ItemType.CARD,
                                            ItemCatalog.is_active == True)).all()  # noqa: E712
    by_number: dict[int, int] = {}
    for card in rows:
        try:
            number = int((card.item_metadata or {}).get("numero_loteria", 0))
        except (TypeError, ValueError):
            continue
        if 1 <= number <= 54:
            if number in by_number:
                raise HTTPException(503, "El catálogo contiene números de Lotería duplicados.")
            by_number[number] = int(card.id)
    if set(by_number) != set(range(1, 55)):
        raise HTTPException(503, "El catálogo debe contener las 54 cartas de Lotería.")
    return [by_number[n] for n in range(1, 55)]


def _board(board_id: int, name: str, cards: list[int]) -> dict:
    return {"id": board_id, "name": name, "card_ids": list(cards), "marked_indices": [], "phase": 0}


def _board_threat(state: dict, board: dict, *, enemy: bool) -> dict:
    phases = state["level"]["phases"]
    completed = min(int(board.get("phase", 0)), len(phases))
    if completed >= len(phases):
        return {
            "board_id": board["id"], "phase": completed, "marks_needed": 0,
            "future_calls_needed": 0, "ready_to_mark": 0, "target_cells": [],
            "equally_close_routes": 1,
        }
    marks = set(board.get("marked_indices", []))
    called = set(state["drawn_card_ids"])
    candidates = []
    for route in PATTERN_ROUTES.get(phases[completed], ()):
        pending = set(route) - marks
        ready = {cell for cell in pending if board["card_ids"][cell] in called}
        # An NPC cannot recover a call it already missed. Such a route is no
        # longer a truthful path to victory and must not inflate its threat.
        if enemy and ready:
            continue
        future = pending - ready
        candidates.append((len(future), len(pending), tuple(sorted(route)), len(ready)))
    if not candidates:
        return {
            "board_id": board["id"], "phase": completed, "marks_needed": 17,
            "future_calls_needed": 17, "ready_to_mark": 0, "target_cells": [],
            "equally_close_routes": 0,
        }
    candidates.sort(key=lambda item: (item[0], item[1], item[2]))
    best = candidates[0]
    tied = sum(item[:2] == best[:2] for item in candidates)
    return {
        "board_id": board["id"], "phase": completed, "marks_needed": best[1],
        "future_calls_needed": best[0], "ready_to_mark": best[3],
        "target_cells": list(best[2]), "equally_close_routes": tied,
    }


def _metric_key(metric: dict, *, include_id: bool = True) -> tuple:
    key = (
        -metric["phase"],
        metric["future_calls_needed"],
        metric["marks_needed"],
        -metric["equally_close_routes"],
    )
    return key + ((metric["board_id"],) if include_id else ())


def _best_threat(state: dict, boards: list[dict], *, enemy: bool, sticky_key: str) -> dict:
    metrics = [_board_threat(state, board, enemy=enemy) for board in boards]
    def proximity(metric):
        # A missed, unrecoverable call can invalidate a board even in the final phase.
        return (metric["equally_close_routes"] == 0, -metric["phase"],
                metric["future_calls_needed"], metric["marks_needed"])

    best_key = min(map(proximity, metrics))
    tied = [metric for metric in metrics if proximity(metric) == best_key]
    previous = state.setdefault("duel_highlights", {}).get(sticky_key)
    selected = next((metric for metric in tied if metric["board_id"] == previous), None)
    if selected is None:
        selected = min(tied, key=lambda metric: metric["board_id"])
    state["duel_highlights"][sticky_key] = selected["board_id"]
    return selected


def _duel(state: dict) -> dict:
    player = _best_threat(state, state["player_boards"], enemy=False, sticky_key="player")
    enemy = _best_threat(state, state["enemy_boards"], enemy=True, sticky_key="enemy")
    player_key = _metric_key(player, include_id=False)
    enemy_key = _metric_key(enemy, include_id=False)
    leader = ("player" if not enemy["equally_close_routes"] or player_key < enemy_key
              else "enemy" if enemy_key < player_key else "tie")
    return {"leader": leader, "player": player, "enemy": enemy}


def _enemy_summary(board: dict) -> dict:
    return {
        "id": board["id"],
        "name": board["name"],
        "phase": board.get("phase", 0),
        "marked_count": len(board.get("marked_indices", [])),
    }


def _daily_has_margin(deck: list[int], player: list[int], enemy: list[int],
                      rolls: list[float], pattern: str) -> bool:
    """Perfect marks must finish at least one call before the rival or deck end."""
    player_marks: set[int] = set()
    enemy_marks: set[int] = set()
    for turn, card in enumerate(deck[:-1]):
        # Use the same accuracy rule as _advance. Checking the rival first
        # excludes same-call finishes even though live ties can favor the player.
        if card in enemy and rolls[turn] < LEVELS[0]["enemy_focus"]:
            enemy_marks.add(enemy.index(card))
            if _pattern_complete(enemy_marks, pattern):
                return False
        if card in player:
            player_marks.add(player.index(card))
            if _pattern_complete(player_marks, pattern):
                return True
    return False


def _daily(db: Session, cards: list[int]) -> dict:
    from app.services.campaign_journey_service import today_date
    challenge_day = today_date()
    day = challenge_day.isoformat()
    challenge = db.get(CampaignDailyChallenge, day)
    if challenge:
        return json.loads(challenge.state_json)
    deck = list(cards)
    RNG.shuffle(deck)
    pattern = ("line", "cuadrito", "esquinas")[challenge_day.toordinal() % 3]
    rolls = [RNG.random() * 100 for _ in deck]
    # Only resample loaned boards, never the deck, rival rolls or a saved day.
    for _ in range(32):
        player, enemy = RNG.sample(cards, 16), RNG.sample(cards, 16)
        if _daily_has_margin(deck, player, enemy, rolls, pattern):
            break
    else:
        raise HTTPException(503, "No pudimos preparar el reto diario. Inténtalo más tarde.")
    definition = {"deck": deck, "player": player, "enemy": enemy,
                  "enemy_rolls": [rolls], "pattern": pattern}
    # Savepoint permits concurrent first visitors without rolling back their user lock.
    try:
        with db.begin_nested():
            db.add(CampaignDailyChallenge(day=day, state_json=json.dumps(definition)))
            db.flush()
    except IntegrityError:
        return json.loads(db.get(CampaignDailyChallenge, day).state_json)
    return definition


def start_session(db: Session, user_id: str, *, request_id: str, controller_id: str,
                  level_id: int = 1, axolotito_id: int | None = None,
                  board_ids: list[int] | None = None, powerups: list[str] | None = None,
                  assist: bool = False, mode: str = "campaign",
                  pace_mode: str = "normal") -> dict:
    user = _user_lock(db, user_id)
    from app.services.campaign_journey_service import require_campaign_access
    require_campaign_access(user)
    request_payload = {"level_id": level_id, "axolotito_id": axolotito_id, "board_ids": board_ids or [],
                       "powerups": powerups or [], "assist": assist, "mode": mode,
                       "pace_mode": pace_mode}
    if not request_id or not controller_id or len(request_id) > 64 or len(controller_id) > 64:
        raise HTTPException(422, "Identificador de solicitud o dispositivo inválido.")
    if mode not in ("campaign", "daily"):
        raise HTTPException(422, "Modo desconocido.")
    if pace_mode not in ("normal", "comfortable", "dynamic"):
        raise HTTPException(422, "Ritmo desconocido.")
    existing = db.exec(select(CampaignSession).where(CampaignSession.user_id == user_id,
                          CampaignSession.request_id == request_id)).first()
    if existing:
        old_state = json.loads(existing.state_json)
        old_payload = dict(old_state.get("request_payload") or {})
        if old_state.get("version", 2) < 3:
            old_payload.setdefault("pace_mode", "normal")
        if old_payload != request_payload:
            raise HTTPException(409, "Esta solicitud ya se usó con otro equipo o nivel.")
        return _public(existing, old_state, controller_id)
    if db.exec(select(CampaignAttempt).where(CampaignAttempt.user_id == user_id,
                                            CampaignAttempt.request_id == request_id)).first():
        raise HTTPException(409, "El identificador pertenece a un intento anterior.")
    active = db.exec(select(CampaignSession).where(CampaignSession.user_id == user_id,
                         CampaignSession.status != "finished")).first()
    if active:
        return _public(active, json.loads(active.state_json), controller_id)
    if not user.tutorial_completed:
        raise HTTPException(409, "Termina u omite la práctica antes de jugar.")
    progress = _progress(db, user_id)
    cards = canonical_cards(db)
    selected = list(powerups or [])
    available = unlocked_powerups(progress.highest_completed_level)
    if len(set(selected)) != len(selected) or not set(selected).issubset(available):
        raise HTTPException(422, "Ayuda no desbloqueada o repetida.")
    if mode == "daily":
        preset = _daily(db, cards)
        level = {**LEVELS[0], "id": 0, "title": "Reto diario", "phases": [preset["pattern"]],
                 "base_call_interval_seconds": 3.5, "opponent_id": "daily-guardian",
                 "episode_id": "daily-challenge"}
        deck = preset["deck"]
        boards = [_board(-1, "Tabla del día", preset["player"])]
        enemies = [_board(-1, "Rival del día", preset["enemy"])]
        axo = Axolotito(user_id=user_id)
        selected = []
        assist = False
    else:
        level = dict(_level(level_id))
        attempts = db.exec(select(CampaignAttempt).where(CampaignAttempt.user_id == user_id)).all()
        if level_id not in route_progress(progress, attempts)[1]:
            raise HTTPException(409, "Completa primero el nivel anterior.")
        board_ids = list(board_ids or [])
        if not board_ids or len(set(board_ids)) != len(board_ids) or len(board_ids) > min(4, 1 + progress.highest_completed_level // 3):
            raise HTTPException(422, "Selecciona tablas distintas dentro de tus espacios disponibles.")
        axo = db.exec(select(Axolotito).where(Axolotito.id == axolotito_id,
                                            Axolotito.user_id == user_id)).first()
        if not axo or axo.status in ("playing", "waiting_settlement"):
            raise HTTPException(403, "Axolotito no disponible.")
        boards = []
        for board_id in board_ids:
            row = db.get(PlayerBoard, board_id)
            if not row or row.user_id != user_id or row.is_dead or row.is_npc_pool:
                raise HTTPException(403, "Tabla no disponible o ajena.")
            ids = list(row.card_ids or [])
            if len(ids) != 16 or len(set(ids)) != 16 or not set(ids).issubset(cards):
                raise HTTPException(409, "Cada tabla debe tener 16 cartas distintas del mazo canónico.")
            boards.append(_board(board_id, row.name, ids))
        deck = list(cards)
        RNG.shuffle(deck)
        enemies = [_board(-i - 1, f"Rival {i + 1}", RNG.sample(cards, 16)) for i in range(level["enemy_tables"])]
        failures = _failed_attempts(db, user_id, level_id)
        if assist and failures < 2:
            raise HTTPException(409, "La ayuda de revancha requiere dos derrotas consecutivas.")
        if assist:
            level["enemy_focus"] = max(25, level["enemy_focus"] - min(24, (failures - 1) * 8))
    # Stats change assistance, never draw order or acceptance of correct input.
    pace = _pace(level, axo, mode, pace_mode)
    effects = stat_effects(
        axo,
        base_interval_seconds=pace["base_seconds"],
        pace_mode=pace_mode,
        apply_agility=mode != "daily",
    )
    charges = {name: (effects["luck_saves"] if name == "luck" else 1 if name.startswith("auto_mark") else effects["aid_charges"]) for name in selected}
    color_rule_activated = False
    color_rule = level.get("color_rule")
    if color_rule:
        from app.models.campaign_collection import CampaignCardIdentity
        catalog_ids = {card_id for board in boards for card_id in board["card_ids"]}
        matching_ids = {row.catalog_item_id for row in db.exec(select(CampaignCardIdentity).where(
            CampaignCardIdentity.color_family == color_rule["family"])).all()}
        color_rule_activated = len(catalog_ids & matching_ids) >= color_rule["threshold"]
        if color_rule_activated:
            if "radar" not in selected: selected.append("radar")
            charges["radar"] = charges.get("radar", 0) + 1
    opening_until = _now() + OPENING_CHANT_SECONDS
    state = {"version": CAMPAIGN_VERSION, "mode": mode, "level": level, "deck": deck, "drawn_card_ids": [],
             "player_boards": boards, "enemy_boards": enemies, "phase": 0,
             "deadline": opening_until, "remaining": OPENING_CHANT_SECONDS,
             "opening_until": opening_until,
             "errors": 0, "result": None, "stars": 0, "charges": charges, "stat_effects": effects,
             "pace": pace, "opponent": _opponent(level, mode),
             "color_rule_activated": color_rule_activated,
             "available_powerups": selected, "auto_mark_until": 0, "auto_mark_used": False,
             "protection": 0, "notice": None, "highlight_until": 0, "radar_until": 0,
             "claim_ready": False, "resolution_until": None,
             "axolotito_id": axolotito_id or 0, "assist": assist, "last_seen": _now(),
             "request_payload": request_payload,
             "board_powers": equipped_board_powers(db, user_id, boards) if mode == "campaign" else [],
             "enemy_rolls": preset["enemy_rolls"] if mode == "daily" else
                 [[RNG.random() * 100 for _ in range(54)] for _ in enemies]}
    _duel(state)
    row = CampaignSession(id=str(uuid.uuid4()), user_id=user_id, request_id=request_id,
                          controller_id=controller_id, state_json=json.dumps(state))
    db.add(row)
    db.commit()
    return _public(row, state, controller_id)


def _get(db: Session, user_id: str, session_id: str) -> tuple[CampaignSession, dict]:
    user = _user_lock(db, user_id)
    row = db.exec(select(CampaignSession).where(CampaignSession.id == session_id,
                     CampaignSession.user_id == user_id).with_for_update()).first()
    if not row:
        raise HTTPException(404, "Partida no encontrada.")
    from app.services.campaign_journey_service import require_campaign_access
    require_campaign_access(user)
    return row, json.loads(row.state_json)


def _public(row: CampaignSession, state: dict, controller_id: str) -> dict:
    # Explicit allowlist: never serialize private deck or future randomness.
    duel = _duel(state)
    best_enemy = next(board for board in state["enemy_boards"]
                      if board["id"] == duel["enemy"]["board_id"])
    pace = state.get("pace") or {
        "mode": "legacy",
        "base_seconds": state["stat_effects"]["interval_seconds"],
        "agility_bonus_seconds": 0,
        "comfort_bonus_seconds": 0,
        "effective_seconds": state["stat_effects"]["interval_seconds"],
    }
    opponent = state.get("opponent") or {
        "id": "legacy-rival", "name": "Rival", "species": "Guardián de campaña",
        "portrait_key": "legacy-rival-focused", "total_boards": len(state["enemy_boards"]),
    }
    return {"id": row.id, "status": row.status,
            "campaign_version": state.get("version", 2),
            "can_control": row.controller_id == controller_id, "server_time": _now(),
            "current_card_id": state["drawn_card_ids"][-1] if state["drawn_card_ids"] else None,
            "turns": len(state["drawn_card_ids"]),
            "next_level": next_route_level(state["level"]["id"]) if state["result"] == "victory" else state["level"]["id"],
            "pace": pace, "opponent": opponent, "duel": duel,
            "board_powers": public_board_powers(state), "board_power_hint": state.get("board_power_hint"),
            "rematch_setup": {key: value for key, value in state.get("request_payload", {}).items() if key in ("axolotito_id", "board_ids", "powerups", "pace_mode", "assist")},
            "enemy_boards": [best_enemy],
            "enemy_board_summaries": [_enemy_summary(board) for board in state["enemy_boards"]],
            **{key: state.get(key) for key in ("mode", "level", "drawn_card_ids", "player_boards",
              "phase", "deadline", "errors", "result", "stars", "available_powerups",
              "charges", "stat_effects", "notice", "auto_mark_used", "highlight_until", "radar_until", "assist",
              "axolotito_id", "opening_until", "rewards", "claim_ready", "resolution_until", "color_rule_activated")}}


def get_rival_detail(db: Session, user_id: str, session_id: str) -> dict:
    """Owner-only detail. It reveals rival boards, never deck order or rolls."""
    row, state = _get(db, user_id, session_id)
    duel = _duel(state)
    return {
        "session_id": row.id,
        "opponent": state.get("opponent") or {
            "id": "legacy-rival", "name": "Rival", "species": "Guardián de campaña",
            "portrait_key": "legacy-rival-focused", "total_boards": len(state["enemy_boards"]),
        },
        "best_board_id": duel["enemy"]["board_id"],
        "boards": [
            {**board, "threat": _board_threat(state, board, enemy=True)}
            for board in state["enemy_boards"]
        ],
    }


def _save(db: Session, row: CampaignSession, state: dict) -> None:
    _duel(state)
    row.state_json = json.dumps(state)
    row.updated_at = datetime.utcnow()
    db.add(row)


def _record_board_results(db: Session, row: CampaignSession, state: dict, result: str) -> None:
    from app.models.campaign_collection import CampaignBoardAsset, CampaignBoardResult

    boards = state.get("player_boards") or []
    assets = db.exec(select(CampaignBoardAsset).where(
        CampaignBoardAsset.user_id == row.user_id,
        CampaignBoardAsset.player_board_id.in_([board["id"] for board in boards]),
    )).all()
    by_player_id = {asset.player_board_id: asset.id for asset in assets}
    winner = state.get("winning_board_id") if result == "victory" else None
    for board in boards:
        asset_id = by_player_id.get(board["id"])
        if asset_id is None:
            continue
        marks = set(board.get("marked_indices", []))
        cards = board.get("card_ids", [])
        outcome = result
        winning_route = ()
        if result == "victory":
            if board["id"] == winner:
                pattern = state["level"]["phases"][state["phase"]]
                winning_route = next(route for route in PATTERN_ROUTES[pattern] if set(route) <= marks)
            else:
                outcome = "participation"
        db.add(CampaignBoardResult(
            session_id=row.id,
            board_id=asset_id,
            level_id=state["level"]["id"],
            outcome=outcome,
            marked_card_ids_json=json.dumps([card for index, card in enumerate(cards) if index in marks]),
            winning_card_ids_json=json.dumps([cards[index] for index in sorted(winning_route)]),
        ))


def _finish(db: Session, row: CampaignSession, state: dict, result: str) -> None:
    if row.status == "finished":
        return
    row.status = "finished"
    state["result"] = result
    state["deadline"] = None
    stars = 0
    if result == "victory":
        quick = (_prompt_claim(state) if state.get("version", 2) >= 4 and state.get("mode") != "daily"
                 else len(state["drawn_card_ids"]) <= state["level"]["quick_turns"])
        stars = 1 + int(quick) + int(state["errors"] == 0 and not state["auto_mark_used"])
        if state["auto_mark_used"]:
            stars = min(2, stars)
    state["stars"] = stars
    level_id = state["level"]["id"]
    db.add(CampaignAttempt(user_id=row.user_id, request_id=row.request_id, level_id=level_id,
        axolotito_id=state["axolotito_id"], board_ids_json=json.dumps([b["id"] for b in state["player_boards"]]),
        result=result, stars=stars, turns=len(state["drawn_card_ids"]), auto_mark_used=state["auto_mark_used"],
        response_json=json.dumps({"session_id": row.id, "result": result, "stars": stars})))
    _record_board_results(db, row, state, result)
    progress = _progress(db, row.user_id)
    if result == "victory" and 0 < level_id <= LEGACY_LEVEL_COUNT:
        # Preserve the established unlocks keyed to the original milestone IDs.
        progress.highest_completed_level = max(progress.highest_completed_level, level_id)
    db.flush()
    attempts = db.exec(select(CampaignAttempt).where(CampaignAttempt.user_id == row.user_id)).all()
    progress.current_level = route_progress(progress, attempts)[2]
    best = {}
    for attempt in attempts:
        if attempt.level_id > 0:
            best[attempt.level_id] = max(best.get(attempt.level_id, 0), attempt.stars)
    progress.total_stars = sum(best.values())
    progress.updated_at = datetime.utcnow()
    db.add(progress)
    from app.services.campaign_journey_service import record_completion
    state["rewards"] = record_completion(
        db, row.user_id, level_id, result, stars, row.id,
        len(state["drawn_card_ids"]), state["errors"],
    )


def _complete_player(db: Session, row: CampaignSession, state: dict) -> bool:
    if state.get("claim_ready"):
        return False
    phase = state["phase"]
    completed_board = next((board for board in state["player_boards"] if
        _pattern_complete(set(board["marked_indices"]), state["level"]["phases"][phase])), None)
    if completed_board is None:
        return False
    if state["phase"] == len(state["level"]["phases"]) - 1:
        state["winning_board_id"] = completed_board["id"]
        state["claim_ready"] = True
        state["notice"] = "¡Figura completa! Canta BUENAS antes de que cierre el rival."
        return False
    state["phase"] += 1
    state["phase_started_turn"] = len(state["drawn_card_ids"])
    for board in state["player_boards"]:
        board["phase"] = state["phase"]
    row.status = "phase"
    state["remaining"] = max(0.1, state["deadline"] - _now())
    state["deadline"] = None
    state["notice"] = "¡Figura completa! Continúa con el siguiente patrón."
    return True


def _auto_marks(state: dict) -> None:
    if state["auto_mark_until"] >= len(state["drawn_card_ids"]):
        for board in state["player_boards"]:
            board["marked_indices"] = sorted(set(board["marked_indices"]) | {
                i for i, card in enumerate(board["card_ids"]) if card in state["drawn_card_ids"]})


def _rival_marks_call(level: dict, board: dict, cell: int, roll: float) -> bool:
    focus = level["enemy_focus"]
    bonus = level.get("enemy_closing_bonus", 0)
    if bonus and _pattern_complete(
        set(board["marked_indices"]) | {cell},
        level["phases"][board["phase"]],
    ):
        focus += bonus
    return roll < focus


def _advance(db: Session, row: CampaignSession, state: dict) -> None:
    # Losing connectivity stops the world after a bounded heartbeat grace.
    # Poll frequency cannot accelerate calls; reconnect cannot consume a whole deck.
    wall_time = _now()
    if row.status == "enemy_buenas":
        if wall_time >= state.get("resolution_until", wall_time):
            _finish(db, row, state, "defeat")
        state["last_seen"] = wall_time
        return
    now = min(wall_time, state.get("last_seen", wall_time) + 12)
    # Catch up by server clock, never by number of client polls.
    while row.status == "active" and now >= state["deadline"]:
        if not state["drawn_card_ids"]:
            state["drawn_card_ids"].append(state["deck"][0])
            state["deadline"] += _call_interval(state)
            _auto_marks(state)
            continue
        if _complete_player(db, row, state):
            break
        called = state["drawn_card_ids"][-1]
        for enemy_index, board in enumerate(state["enemy_boards"]):
            if called in board["card_ids"]:
                cell = board["card_ids"].index(called)
                roll = state["enemy_rolls"][enemy_index][len(state["drawn_card_ids"]) - 1]
                if _rival_marks_call(state["level"], board, cell, roll):
                    board["marked_indices"] = sorted(set(board["marked_indices"]) | {cell})
            while board["phase"] < len(state["level"]["phases"]) and _pattern_complete(set(board["marked_indices"]), state["level"]["phases"][board["phase"]]):
                board["phase"] += 1
            if board["phase"] == len(state["level"]["phases"]):
                row.status = "enemy_buenas"
                state["deadline"] = None
                state["resolution_until"] = wall_time + 3.0
                state["notice"] = f"¡{state.get('opponent', {}).get('name', 'El rival')} cantó BUENAS!"
                break
        if row.status != "active":
            break
        if len(state["drawn_card_ids"]) >= len(state["deck"]):
            _finish(db, row, state, "defeat")
            break
        state["drawn_card_ids"].append(state["deck"][len(state["drawn_card_ids"])])
        state["deadline"] += _call_interval(state)
        _auto_marks(state)
        if _complete_player(db, row, state):
            break
    if wall_time > now and row.status == "active":
        state["remaining"] = max(0.1, state["deadline"] - now)
        state["deadline"] = None
        state["notice"] = "Pausamos la partida al perder la conexión. Puedes reanudarla."
        row.status = "paused"
    state["last_seen"] = wall_time


def get_session(db: Session, user_id: str, session_id: str, controller_id: str) -> dict:
    row, state = _get(db, user_id, session_id)
    if row.controller_id == controller_id:
        _advance(db, row, state)
        _save(db, row, state)
        db.commit()
    return _public(row, state, controller_id)


def discard_stuck_session(db: Session, user_id: str, session_id: str) -> dict:
    """Owner-only escape hatch for an obsolete or corrupted unfinished session."""
    row = db.exec(select(CampaignSession).where(
        CampaignSession.id == session_id,
        CampaignSession.user_id == user_id).with_for_update()).first()
    if not row:
        raise HTTPException(404, "Partida no encontrada.")
    if row.status == "finished":
        return {"ok": True, "session_id": row.id, "status": "finished"}
    try:
        state = json.loads(row.state_json)
    except (TypeError, ValueError):
        state = {}
    state["result"] = "abandoned"
    state["claim_ready"] = False
    state["resolution_until"] = None
    state["deadline"] = None
    state["notice"] = "La partida se cerró para que puedas volver a jugar."
    row.status = "finished"
    row.state_json = json.dumps(state)
    row.updated_at = datetime.utcnow()
    db.add(row); db.commit()
    return {"ok": True, "session_id": row.id, "status": "finished"}


def session_action(db: Session, user_id: str, session_id: str, *, request_id: str,
                   controller_id: str, action: str, board_id: int | None = None,
                   cell: int | None = None, powerup: str | None = None) -> dict:
    row, state = _get(db, user_id, session_id)
    payload = {"controller_id": controller_id, "action": action, "board_id": board_id, "cell": cell, "powerup": powerup}
    event = db.exec(select(CampaignSessionEvent).where(CampaignSessionEvent.session_id == row.id,
                                                      CampaignSessionEvent.request_id == request_id)).first()
    if event:
        recorded = json.loads(event.action_json)
        if recorded.get("payload", recorded) != payload:
            raise HTTPException(409, "Esta solicitud ya se usó para otra acción.")
        return _public(row, state, controller_id)
    if row.controller_id != controller_id and action != "takeover":
        raise HTTPException(409, "La partida está abierta en otro dispositivo. Elige continuar aquí.")
    _advance(db, row, state)
    if row.status == "finished":
        _save(db, row, state)
        db.commit()
        return _public(row, state, controller_id)
    state["notice"] = None
    if action == "takeover":
        row.controller_id = controller_id
        if row.status == "active":
            state["remaining"] = max(0.1, state["deadline"] - _now())
            state["deadline"] = None
            row.status = "paused"
    elif action == "pause" and row.status == "active":
        state["remaining"] = max(0.1, state["deadline"] - _now())
        state["deadline"] = None
        row.status = "paused"
    elif action in ("resume", "continue") and row.status in ("paused", "phase"):
        continuing_phase = row.status == "phase"
        row.status = "active"
        state["deadline"] = _now() + state["remaining"]
        if not state["drawn_card_ids"]:
            state["opening_until"] = state["deadline"]
        if continuing_phase:
            _complete_player(db, row, state)
    elif action == "abandon":
        _finish(db, row, state, "abandoned")
    elif action == "claim" and row.status in ("active", "enemy_buenas"):
        phase = state["phase"]
        completed_boards = [board["id"] for board in state["player_boards"]
            if _pattern_complete(set(board["marked_indices"]), state["level"]["phases"][phase])]
        if not state.get("claim_ready") or not completed_boards:
            raise HTTPException(409, "Todavía no completas la figura para cantar Buenas.")
        if state.get("winning_board_id") not in completed_boards:
            state["winning_board_id"] = completed_boards[0]
        state["claim_ready"] = False
        state["resolution_until"] = None
        _finish(db, row, state, "victory")
    elif action == "mark" and row.status == "active":
        board = next((b for b in state["player_boards"] if b["id"] == board_id), None)
        if not board or cell is None or not 0 <= cell < 16:
            raise HTTPException(422, "Casilla o tabla inválida.")
        if board["card_ids"][cell] not in state["drawn_card_ids"]:
            if state["protection"]:
                state["protection"] -= 1
            else:
                state["errors"] += 1
            state["notice"] = "Esa carta todavía no se ha cantado."
        else:
            board["marked_indices"] = sorted(set(board["marked_indices"]) | {cell})
            _complete_player(db, row, state)
    elif action == "board_power" and row.status == "active":
        activate_board_power(state, board_id, powerup, _now())
    elif action == "powerup" and row.status == "active":
        if not powerup or state["charges"].get(powerup, 0) <= 0:
            raise HTTPException(409, "No quedan cargas de esta ayuda.")
        if powerup == "flash":
            state["highlight_until"] = _now() + state["stat_effects"]["highlight_seconds"]
        elif powerup == "radar":
            state["radar_until"] = _now() + state["stat_effects"]["highlight_seconds"]
        elif powerup == "breath":
            state["deadline"] += 2.0 if state.get("version", 2) >= 3 else _interval_seconds(state)
        elif powerup == "protection":
            state["protection"] += 1
        elif powerup in ("auto_mark", "auto_mark_short"):
            state["auto_mark_used"] = True
            state["auto_mark_until"] = 54 if powerup == "auto_mark" else len(state["drawn_card_ids"]) + 2
            _auto_marks(state)
        elif powerup == "luck":
            target = next(((b, i) for b in state["player_boards"] for i, card in enumerate(b["card_ids"])
                           if card in state["drawn_card_ids"] and i not in b["marked_indices"]), None)
            if not target:
                raise HTTPException(409, "No hay una carta cantada pendiente de marcar.")
            target[0]["marked_indices"].append(target[1])
        else:
            raise HTTPException(422, "Ayuda desconocida.")
        state["charges"][powerup] -= 1
        _complete_player(db, row, state)
    else:
        raise HTTPException(409, "Esta acción no está disponible en el estado actual.")
    db.add(CampaignSessionEvent(session_id=row.id, request_id=request_id, action_json=json.dumps({
        "payload": payload, "at": _now(), "turn": len(state["drawn_card_ids"]), "phase": state["phase"],
    })))
    _save(db, row, state)
    db.commit()
    return _public(row, state, controller_id)

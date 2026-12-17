"""Free, server-authoritative Lotería campaign.

Campaign matches are intentionally isolated from wallets, energy, token rewards,
asset XP and the legacy CPU room simulator.
"""

from __future__ import annotations

import random
from datetime import datetime
from typing import Any

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.core.config import settings
from app.core.product_policy import require_feature
from app.models.axolotito import Axolotito
from app.models.campaign import CampaignAttempt, CampaignProgress
from app.models.user import User
from app.services.game_logic import (
    WINNING_CUADRITOS,
    WINNING_CRUZ_DIAGONAL,
    WINNING_ESQUINAS,
    WINNING_LINES,
    WINNING_L_SHAPES,
    WINNING_POCITO,
    WINNING_Z_SHAPES,
    get_winning_line,
)


# Versioned manual campaign; player slots are earned, never bought.
LEVELS: tuple[dict[str, Any], ...] = (
    {"id":1,"region":"El Manantial","title":"La primera llamada","phases":["line"],"enemy_tables":1,"enemy_focus":45,"quick_turns":24,"boss":False},
    {"id":2,"region":"El Manantial","title":"El cuadrito","phases":["cuadrito"],"enemy_tables":1,"enemy_focus":48,"quick_turns":22,"boss":False},
    {"id":3,"region":"El Manantial","title":"Las cuatro esquinas","phases":["esquinas"],"enemy_tables":2,"enemy_focus":50,"quick_turns":24,"boss":True},
    {"id":4,"region":"Los Canales","title":"Dos tablas, una línea","phases":["line"],"enemy_tables":2,"enemy_focus":53,"quick_turns":26,"boss":False},
    {"id":5,"region":"Los Canales","title":"El pocito","phases":["pocito"],"enemy_tables":3,"enemy_focus":56,"quick_turns":28,"boss":False},
    {"id":6,"region":"Los Canales","title":"La cruz del canal","phases":["cruz"],"enemy_tables":5,"enemy_focus":58,"quick_turns":30,"boss":True},
    {"id":7,"region":"Jardín Nocturno","title":"La L del jardín","phases":["l_shape"],"enemy_tables":5,"enemy_focus":62,"quick_turns":32,"boss":False},
    {"id":8,"region":"Jardín Nocturno","title":"La X nocturna","phases":["cruz_diagonal"],"enemy_tables":6,"enemy_focus":65,"quick_turns":34,"boss":False},
    {"id":9,"region":"Jardín Nocturno","title":"Dos figuras","phases":["cuadrito","esquinas"],"enemy_tables":8,"enemy_focus":68,"quick_turns":38,"boss":True},
    {"id":10,"region":"Templo Lunar","title":"La Z lunar","phases":["z_shape"],"enemy_tables":8,"enemy_focus":70,"quick_turns":40,"boss":False},
    {"id":11,"region":"Templo Lunar","title":"Lotería completa","phases":["full_board"],"enemy_tables":10,"enemy_focus":73,"quick_turns":46,"boss":False},
    {"id":12,"region":"Templo Lunar","title":"El gran Gritón","phases":["pocito","cruz_diagonal","full_board"],"enemy_tables":12,"enemy_focus":76,"quick_turns":52,"boss":True},
)

CAMPAIGN_VERSION = 5
CALL_INTERVALS = (4.5, 4.3, 4.1, 3.9, 3.7, 3.5, 3.3, 3.1, 2.9, 2.65, 2.45, 2.25)
OPPONENTS: dict[str, dict[str, str]] = {
    "nube": {"name": "Nube", "species": "Coneja zacatuche"},
    "tacho": {"name": "Tacho", "species": "Tlacuache cartonero"},
    "candelaria": {"name": "Candelaria", "species": "Garza guardiana"},
    "chispa": {"name": "Chispa", "species": "Xolo remero"},
    "lola": {"name": "Lola", "species": "Rana cantora"},
    "copal": {"name": "Maestro Copal", "species": "Tecolote enmascarado"},
}
_OPPONENT_ORDER = ("nube", "tacho", "candelaria", "chispa", "lola", "copal",
                   "nube", "tacho", "candelaria", "chispa", "lola", "copal")

# One source of truth for validation, Radar and the public duel indicator.
PATTERN_ROUTES: dict[str, tuple[frozenset[int], ...]] = {
    "line": tuple(frozenset(route) for route in WINNING_LINES),
    "cuadrito": tuple(frozenset(route) for route in WINNING_CUADRITOS),
    "pocito": (frozenset(WINNING_POCITO),),
    "esquinas": (frozenset(WINNING_ESQUINAS),),
    "cruz": tuple(
        frozenset(row | column)
        for row in WINNING_LINES[:4]
        for column in WINNING_LINES[4:8]
    ),
    "cruz_diagonal": (frozenset(WINNING_CRUZ_DIAGONAL),),
    "l_shape": tuple(frozenset(route) for route in WINNING_L_SHAPES),
    "z_shape": tuple(frozenset(route) for route in WINNING_Z_SHAPES),
    "full_board": (frozenset(range(16)),),
}

LEVELS = tuple({
    **level,
    "base_call_interval_seconds": CALL_INTERVALS[index],
    "opponent_id": _OPPONENT_ORDER[index],
    "episode_id": f"chapter1-level{index + 1}",
} for index, level in enumerate(LEVELS))

_COLOR_RULES = {
    4: ("red", "Las cartas rojas conceden una carga de Radar al reunir cuatro."),
    5: ("blue", "Las cartas azules conceden una carga de Radar al reunir cuatro."),
    6: ("green", "Las cartas verdes conceden una carga de Radar al reunir cuatro."),
    7: ("purple", "Las cartas moradas conceden una carga de Radar al reunir cuatro."),
    8: ("yellow", "Las cartas amarillas conceden una carga de Radar al reunir cuatro."),
    9: ("red", "Las cartas rojas conceden una carga de Radar al reunir cuatro."),
    10: ("blue", "Las cartas azules conceden una carga de Radar al reunir cuatro."),
    11: ("purple", "Las cartas moradas conceden una carga de Radar al reunir cuatro."),
    12: ("yellow", "Las cartas amarillas conceden una carga de Radar al reunir cuatro."),
}
LEVELS = tuple({**level, **({"color_rule": {"family": _COLOR_RULES[level["id"]][0],
    "threshold": 4, "bonus": "radar", "description": _COLOR_RULES[level["id"]][1]}}
    if level["id"] in _COLOR_RULES else {})} for level in LEVELS)

STORY_SCENE_IDS = frozenset(
    f"chapter1-level{level_id}-{kind}"
    for level_id in range(1, 13)
    for kind in ("intro", "victory")
)

MAX_PLAYER_BOARDS = 4
AUTO_MARK_POWERUP = "auto_mark"
_SYSTEM_RNG = random.SystemRandom()

POWERUP_UNLOCKS = {"flash": 0, "luck": 0, "radar": 3, "breath": 3,
                   "protection": 6, "auto_mark_short": 9, "auto_mark": 12}


def unlocked_powerups(highest: int) -> list[str]:
    return [name for name, required in POWERUP_UNLOCKS.items() if highest >= required]


def _level(level_id: int) -> dict[str, Any]:
    level = _LEVEL_BY_ID.get(level_id)
    if level is None:
        raise HTTPException(status_code=404, detail="Nivel de campaña inexistente.")
    return level


def _ensure_progress(session: Session, user_id: str) -> CampaignProgress:
    progress = session.get(CampaignProgress, user_id)
    if progress:
        return progress
    progress = CampaignProgress(user_id=user_id)
    session.add(progress)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        progress = session.get(CampaignProgress, user_id)
        if not progress:
            raise
    return progress


def _failed_attempts(session: Session, user_id: str, level_id: int) -> int:
    rows = session.exec(
        select(CampaignAttempt)
        .where(CampaignAttempt.user_id == user_id)
        .where(CampaignAttempt.level_id == level_id)
        .where(CampaignAttempt.result != "abandoned")
        .order_by(CampaignAttempt.created_at.desc(), CampaignAttempt.id.desc())
        .limit(3)
    ).all()
    failed = 0
    for row in rows:
        if row.result == "victory":
            break
        failed += 1
    return failed


def _present_level(session: Session, user_id: str, level: dict[str, Any]) -> dict[str, Any]:
    failures = _failed_attempts(session, user_id, level["id"])
    adjustment = min(24, max(0, failures - 1) * 8)
    return {
        **level,
        "phases": list(level["phases"]),
        "enemy_focus": level["enemy_focus"],
        "adaptive_assistance": adjustment,
        "adaptive_message": (
            f"Puedes reducir la precisión rival {adjustment} puntos en la revancha."
            if adjustment
            else None
        ),
        "star_objectives": ["Completa el patrón", f"Gana en {level['quick_turns']} cantos o menos", "Gana sin errores ni automarcado"],
    }


# Stable IDs are used in saves, story keys and reward receipts.
_ROUTE = (
    1, 2, 3,
    4, 5, 13, 14, 15, 16, 17, 18, 6,
    7, 19, 8, 20, 21, 22, 23, 24, 9,
    10, 25, 26, 11, 27, 28, 29, 30, 12,
)
_NEW_LEVELS = (
    ("La trajinera", "cuadrito"), ("Entre flores", "esquinas"),
    ("El mercado flotante", "line full_board"), ("El puente de colores", "cruz"),
    ("Marea creciente", "pocito line"), ("La última trajinera", "esquinas cuadrito"),
    ("Flores dormidas", "cuadrito line"), ("Las luciérnagas", "esquinas pocito"),
    ("El sendero perdido", "l_shape line"), ("El estanque mágico", "cruz cuadrito"),
    ("Mariposas de cristal", "cruz_diagonal line"), ("La flor de medianoche", "l_shape cruz_diagonal"),
    ("El espejo de jade", "cruz_diagonal pocito"), ("Las puertas antiguas", "l_shape z_shape"),
    ("El guardián de piedra", "cruz esquinas"), ("Las escaleras infinitas", "line cuadrito l_shape"),
    ("El reflejo de la luna", "z_shape cruz_diagonal"), ("La noche eterna", "pocito full_board"),
)
_PACK_POSITIONS = {1: {1: (0,), 2: (1, 2), 3: (3,)},
                   2: {1: (0,), 3: (1,), 5: (2,), 7: (3,)}}
_legacy_levels = LEVELS
LEGACY_LEVEL_COUNT = len(_legacy_levels)
_route_levels = []
for number, level_id in enumerate(_ROUTE, 1):
    region_index = 0 if number <= 3 else 1 + (number - 4) // 9
    position = number if not region_index else 1 + (number - 4) % 9
    if level_id <= LEGACY_LEVEL_COUNT:
        level = _legacy_levels[level_id - 1]
    else:
        title, phases = _NEW_LEVELS[level_id - 13]
        template = _legacy_levels[region_index * 3]
        level = {**template, "id": level_id, "title": title, "phases": phases.split(),
                 "boss": False, "episode_id": f"chapter1-level{level_id}"}
    if level_id == 6:
        level = {**level, "phases": ["pocito", "cruz"]}
    if len(level["phases"]) == 2:
        level = {**level, "phases": [level["phases"][0], "full_board"]}
    kit = (region_index + 1) * 3
    positions = _PACK_POSITIONS[1 if region_index == 0 else 2].get(position, ())
    _route_levels.append({
        **level, "number": number, "kit": kit, "pack_positions": positions,
        **({
            "enemy_focus": round(53 + 32 * (number - 4) / 26),
            "enemy_closing_bonus": round(6 + 8 * (number - 4) / 26),
        } if number >= 4 else {}),
        "base_call_interval_seconds": round(4.5 - (number - 1) * 2.25 / 29, 2),
    })
LEVELS = tuple(sorted(_route_levels, key=lambda level: level["id"]))
_LEVEL_BY_ID = {level["id"]: level for level in LEVELS}
ROUTE_LEVELS = tuple(_route_levels)
STORY_SCENE_IDS = STORY_SCENE_IDS | {
    f"{level['episode_id']}-{scene}" for level in ROUTE_LEVELS for scene in ("intro", "victory")
}


def next_route_level(level_id: int) -> int:
    if level_id not in _ROUTE:
        return level_id
    return _ROUTE[min(len(_ROUTE) - 1, _ROUTE.index(level_id) + 1)]


def route_progress(progress, attempts):
    completed = {a.level_id for a in attempts if a.result == "victory" and a.level_id in _ROUTE}
    completed.update(range(1, progress.legacy_completed_level + 1))
    frontier = _ROUTE.index(min(progress.legacy_completed_level + 1, LEGACY_LEVEL_COUNT))
    unlocked = {level_id for index, level_id in enumerate(_ROUTE)
                if index <= frontier or level_id in completed or _ROUTE[index - 1] in completed}
    current = next((level_id for level_id in _ROUTE
                    if level_id in unlocked and level_id not in completed), _ROUTE[-1])
    return completed, unlocked, current


def get_campaign(session: Session, user_id: str) -> dict[str, Any]:
    _require_campaign_enabled()
    user = session.exec(select(User).where(User.privy_did == user_id)).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")
    progress = _ensure_progress(session, user_id)
    attempts = session.exec(select(CampaignAttempt).where(
        CampaignAttempt.user_id == user_id).order_by(
        CampaignAttempt.created_at.desc(), CampaignAttempt.id.desc())).all()
    best = {}
    for attempt in attempts:
        best[attempt.level_id] = max(best.get(attempt.level_id, 0), attempt.stars)
    last_won_level = next((attempt.level_id for attempt in attempts
        if attempt.result == "victory" and attempt.level_id > 0), None)
    available = unlocked_powerups(progress.highest_completed_level)
    levels = []
    completed, unlocked, current = route_progress(progress, attempts)
    for definition in ROUTE_LEVELS:
        levels.append({
            **_present_level(session, user_id, definition),
            "available_powerups": available.copy(),
            "locked": definition["id"] not in unlocked,
            "completed": definition["id"] in completed,
            "best_stars": best.get(definition["id"], 0),
        })
    player_slots = min(MAX_PLAYER_BOARDS, 1 + progress.highest_completed_level // 3)
    return {
        "campaign_version": CAMPAIGN_VERSION,
        "current_level": current,
        "highest_completed_level": len(completed),
        "last_won_level": last_won_level,
        "total_stars": sum(v for k, v in best.items() if k > 0),
        "unlocked_powerups": available,
        "player_board_slots": player_slots,
        "levels": levels,
    }


def _require_campaign_enabled() -> None:
    require_feature(
        settings.PRODUCT_MODE == "non_gambling"
        and settings.ENABLE_FREE_GAMEPLAY
        and not settings.ENABLE_PAID_GAMEPLAY,
        "free_campaign",
    )


def _pattern_complete(marks: set[int], pattern: str) -> bool:
    return any(route.issubset(marks) for route in PATTERN_ROUTES.get(pattern, ()))


def _simulate(
    *,
    level: dict[str, Any],
    board_specs: list[dict[str, Any]],
    card_map: dict[int, str],
    axo: Axolotito,
    auto_mark: bool,
    failed_attempts: int,
    rng: Any = None,
) -> dict[str, Any]:
    """Simulate a fair shared draw sequence; RNG injection is for unit tests."""
    rng = rng or _SYSTEM_RNG
    deck = list(card_map)
    rng.shuffle(deck)
    enemy_boards = [rng.sample(deck, 16) for _ in range(level["enemy_tables"])]
    player_marks = [set() for _ in board_specs]
    enemy_marks = [set() for _ in enemy_boards]
    player_phase = [0 for _ in board_specs]
    enemy_phase = [0 for _ in enemy_boards]
    player_misses: list[dict[str, int]] = []
    focus = max(0.0, min(100.0, float(axo.stat_focus or 0)))
    stamina = max(50.0, min(200.0, float(axo.stat_stamina or 100)))
    stamina_relief = min(0.20, stamina / 1000.0)
    miss_chance = 0.0 if auto_mark else max(
        0.0, min(0.3, (100.0 - focus) * 0.003 * (1.0 - stamina_relief))
    )
    luck_save_chance = max(0.0, min(0.5, float(axo.stat_luck or 0) / 100.0))
    luck_save_used = False
    enemy_focus = max(25, level["enemy_focus"] - min(24, max(0, failed_attempts - 1) * 8))
    enemy_miss = max(0.0, min(0.3, (100.0 - enemy_focus) * 0.003))
    patterns = list(level["phases"])
    drawn: list[int] = []
    winner_side: str | None = None
    winner_board: int | None = None
    winning_cells: list[int] = []

    for turn, card_id in enumerate(deck, start=1):
        drawn.append(card_id)
        for board_idx, board in enumerate(board_specs):
            try:
                cell = board["card_ids"].index(card_id)
            except ValueError:
                continue
            if rng.random() >= miss_chance:
                player_marks[board_idx].add(cell)
            elif not luck_save_used and rng.random() < luck_save_chance:
                player_marks[board_idx].add(cell)
                luck_save_used = True
            elif cell not in player_marks[board_idx]:
                player_misses.append({"board": board_idx, "cell": cell})

        for board_idx, cards in enumerate(enemy_boards):
            try:
                cell = cards.index(card_id)
            except ValueError:
                continue
            if rng.random() >= enemy_miss:
                enemy_marks[board_idx].add(cell)

        for board_idx, marks in enumerate(player_marks):
            phase = player_phase[board_idx]
            while phase < len(patterns) and _pattern_complete(marks, patterns[phase]):
                phase += 1
            player_phase[board_idx] = phase
            if phase == len(patterns):
                winner_side = "player"
                winner_board = board_idx
                winning_cells = sorted(get_winning_line(marks) or marks)
                break

        # Player wins ties: resolve its completion before checking the rivals.
        if winner_side:
            break

        for board_idx, marks in enumerate(enemy_marks):
            phase = enemy_phase[board_idx]
            while phase < len(patterns) and _pattern_complete(marks, patterns[phase]):
                phase += 1
            enemy_phase[board_idx] = phase
            if phase == len(patterns):
                winner_side = "enemy"
                winner_board = board_idx
                winning_cells = sorted(get_winning_line(marks) or marks)
                break
        if winner_side:
            break

    won = winner_side == "player"
    stars = 0
    agility_bonus = round(max(0.0, min(100.0, float(axo.stat_agility or 0))) * 0.08)
    if won:
        stars = 1
        if turn <= level["quick_turns"] + agility_bonus:
            stars += 1
        if not auto_mark:
            stars += 1

    return {
        "result": "victory" if won else "defeat",
        "winner": "player" if won else "enemy",
        "turns": len(drawn),
        "stars": stars,
        "drawn_card_ids": drawn,
        "player_boards": [
            {
                "id": board["id"],
                "name": board["name"],
                "card_ids": board["card_ids"],
                "marked_indices": sorted(player_marks[i]),
                "phase": player_phase[i],
            }
            for i, board in enumerate(board_specs)
        ],
        "enemy_boards": [
            {
                "card_ids": cards,
                "marked_indices": sorted(enemy_marks[i]),
                "phase": enemy_phase[i],
            }
            for i, cards in enumerate(enemy_boards)
        ],
        "missed_cells": player_misses,
        "winning_board_index": winner_board,
        "winning_cells": winning_cells,
        "powerups_used": [AUTO_MARK_POWERUP] if auto_mark else [],
        "auto_mark_used": auto_mark,
        "enemy_focus": enemy_focus,
        "stat_effects": {
            "focus": round(focus),
            "stamina_miss_reduction_percent": round(stamina_relief * 100),
            "agility_quick_turn_bonus": agility_bonus,
            "luck_save_chance_percent": round(luck_save_chance * 100),
            "luck_save_used": luck_save_used,
        },
    }


def attempt_level(
    session: Session,
    user_id: str,
    *,
    request_id: str,
    level_id: int,
    axolotito_id: int,
    board_ids: list[int],
    powerups: list[str],
) -> dict[str, Any]:
    raise HTTPException(status_code=410, detail="Usa las sesiones de campaña con marcado manual.")

def simulate_for_test(**kwargs: Any) -> dict[str, Any]:
    """Publicly named deterministic seam for distribution and regression tests."""
    return _simulate(**kwargs)

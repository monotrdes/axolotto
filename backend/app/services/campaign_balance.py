"""Offline balance probes for fair decks and multi-board campaign loadouts."""
from __future__ import annotations

import random
from collections import defaultdict
from statistics import mean
from typing import Iterable

from app.services.campaign_service import _pattern_complete

RNG = random.SystemRandom()
CANONICAL_NUMBERS = tuple(range(1, 55))


def completion_turn(board: list[int], deck: list[int], patterns: Iterable[str]) -> int:
    """Return the first fair-deck turn where all phases are achievable."""
    positions = {card: index for index, card in enumerate(board)}
    marks: set[int] = set()
    phase_turns: list[int] = []
    remaining = list(patterns)
    for turn, card in enumerate(deck, 1):
        if card in positions:
            marks.add(positions[card])
        while remaining and _pattern_complete(marks, remaining[0]):
            phase_turns.append(turn)
            remaining.pop(0)
        if not remaining:
            return max(phase_turns)
    return len(deck) + 1


def analyze_layouts(layouts: list[list[int]], *, patterns: tuple[str, ...] = ("line",), trials: int = 1000) -> dict:
    """Compare fixed layouts without player, Axo or historical-match confounders."""
    if trials < 1 or not layouts:
        raise ValueError("layouts and trials are required")
    if any(len(board) != 16 or len(set(board)) != 16 or not set(board) <= set(CANONICAL_NUMBERS) for board in layouts):
        raise ValueError("each layout needs 16 unique canonical card numbers")
    turns = defaultdict(list)
    first_finishes = defaultdict(int)
    for _ in range(trials):
        deck = list(CANONICAL_NUMBERS)
        RNG.shuffle(deck)
        results = [completion_turn(board, deck, patterns) for board in layouts]
        best = min(results)
        winners = [index for index, value in enumerate(results) if value == best]
        for index, value in enumerate(results):
            turns[index].append(value)
        for index in winners:
            first_finishes[index] += 1 / len(winners)
    rows = [{
        "layout": index,
        "average_completion_turn": round(mean(turns[index]), 3),
        "first_finish_rate": round(first_finishes[index] / trials, 4),
    } for index in range(len(layouts))]
    rates = [row["first_finish_rate"] for row in rows]
    return {"trials": trials, "patterns": list(patterns), "layouts": rows,
            "first_finish_spread": round(max(rates) - min(rates), 4)}


def simulate_loadout_curve(*, trials: int = 1000,
                           player_counts: tuple[int, ...] = (1, 2, 3, 4),
                           enemy_counts: tuple[int, ...] = (1, 2, 3, 5, 8, 12, 15, 20),
                           patterns: tuple[str, ...] = ("line",)) -> list[dict]:
    """Perfect-marking baseline. Live accuracy and aids are tuned separately."""
    results = []
    for player_count in player_counts:
        for enemy_count in enemy_counts:
            wins = total_turns = 0
            for _ in range(trials):
                deck = list(CANONICAL_NUMBERS)
                RNG.shuffle(deck)
                player_turn = min(completion_turn(RNG.sample(CANONICAL_NUMBERS, 16), deck, patterns) for _ in range(player_count))
                enemy_turn = min(completion_turn(RNG.sample(CANONICAL_NUMBERS, 16), deck, patterns) for _ in range(enemy_count))
                # Campaign resolves simultaneous completion in the player's favor.
                wins += player_turn <= enemy_turn
                total_turns += min(player_turn, enemy_turn)
            results.append({"player_boards": player_count, "enemy_boards": enemy_count,
                            "win_rate": round(wins / trials, 4),
                            "average_resolution_turn": round(total_turns / trials, 2)})
    return results

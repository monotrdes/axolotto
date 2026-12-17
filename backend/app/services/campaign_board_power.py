"""One optional visual hint per campaign match, earned by crafting a foil."""
from fastapi import HTTPException
from sqlmodel import Session, select

from app.models.campaign_collection import CampaignBoardAsset, CampaignCardCopy, CampaignCardIdentity
from app.services.campaign_service import PATTERN_ROUTES


def equipped_board_powers(db: Session, user_id: str, boards: list[dict]) -> list[dict]:
    records = db.exec(
        select(CampaignBoardAsset.player_board_id, CampaignCardCopy.identity_number, CampaignCardIdentity.catalog_item_id)
        .select_from(CampaignBoardAsset)
        .join(CampaignCardCopy, CampaignCardCopy.locked_board_id == CampaignBoardAsset.id)
        .join(CampaignCardIdentity, CampaignCardIdentity.number == CampaignCardCopy.identity_number)
        .where(
            CampaignBoardAsset.user_id == user_id,
            CampaignBoardAsset.player_board_id.in_([board["id"] for board in boards]),
            CampaignBoardAsset.status == "active",
            CampaignCardCopy.owner_id == user_id,
            CampaignCardCopy.status == "locked",
            CampaignCardCopy.source == "free_fusion_foil",
        )
        .order_by(CampaignBoardAsset.player_board_id, CampaignCardCopy.identity_number)
    ).all()
    return [
        {"board_id": board_id, "card_id": card_id, "kind": "figure" if number == 1 else "called"}
        for board_id, number, card_id in records
    ]


def _hint_cells(state: dict, board: dict, kind: str) -> list[int]:
    marked = set(board["marked_indices"])
    if kind == "called":
        called = set(state["drawn_card_ids"])
        return [cell for cell, card in enumerate(board["card_ids"]) if card in called and cell not in marked][:1]
    pattern = state["level"]["phases"][state["phase"]]
    routes = PATTERN_ROUTES.get(pattern, ())
    closest = min((sorted(route - marked) for route in routes), key=lambda cells: (len(cells), cells), default=[])
    return closest


def public_board_powers(state: dict) -> list[dict]:
    called = set(state["drawn_card_ids"])
    boards = {board["id"]: board for board in state["player_boards"]}
    used = state.get("board_power_hint") is not None
    return [
        {**entry, "ready": not used and entry["card_id"] in called
         and bool(_hint_cells(state, boards[entry["board_id"]], entry["kind"]))}
        for entry in state.get("board_powers", [])
    ]


def activate_board_power(state: dict, board_id: int | None, card_id: str | None, now: float) -> None:
    power = next((entry for entry in public_board_powers(state) if entry["board_id"] == board_id
                  and str(entry["card_id"]) == card_id and entry["ready"]), None)
    if not power:
        raise HTTPException(409, "Esta ayuda de tabla aún no está disponible o ya usaste una.")
    board = next(board for board in state["player_boards"] if board["id"] == board_id)
    state["board_power_hint"] = {
        "board_id": board_id,
        "cells": _hint_cells(state, board, power["kind"]),
        "phase": state["phase"],
        "until": now + 8,
    }

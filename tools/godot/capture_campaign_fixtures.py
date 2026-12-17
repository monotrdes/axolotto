"""Capture real free-campaign service DTOs in isolated, ephemeral SQLite.

No HTTP/auth success is simulated. SQLite does not verify PostgreSQL locks.
Run with the backend dependencies installed; never connects to production.
"""
from __future__ import annotations

import importlib
import json
import os
from pathlib import Path
import sys
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
# Set before importing settings, avoiding developer .env credentials/engines.
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["PRODUCT_MODE"] = "non_gambling"
os.environ["ENABLE_FREE_GAMEPLAY"] = "true"
os.environ["ENABLE_PAID_GAMEPLAY"] = "false"

PRIVATE_KEYS = {"deck", "enemy_rolls", "controller_id", "request_payload", "state_json",
                "email", "phone", "wallet_address", "access_token", "refresh_token"}


def assert_public(value):
    if isinstance(value, dict):
        assert not PRIVATE_KEYS.intersection(value), "Private field in public snapshot"
        for child in value.values():
            assert_public(child)
    elif isinstance(value, list):
        for child in value:
            assert_public(child)


def capture():
    from sqlmodel import Session, SQLModel, create_engine
    from app.models.user import User
    # Register FK targets without importing test conftest's legacy opt-ins.
    for name in ("economy", "items", "axolotito", "board", "campaign",
                 "campaign_journey", "campaign_collection"):
        importlib.import_module(f"app.models.{name}")
    from app.services import campaign_journey_service as journey
    from app.services import campaign_session_service as live
    from app.services.campaign_catalog import seed_campaign_catalog
    from app.core.config import settings

    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    clock = [1000.0]
    try:
        with Session(engine) as db, patch.object(live, "_now", lambda: clock[0]), \
                patch.object(settings, "PRODUCT_MODE", "non_gambling"), \
                patch.object(settings, "ENABLE_FREE_GAMEPLAY", True), \
                patch.object(settings, "ENABLE_PAID_GAMEPLAY", False):
            user = User(privy_did="fixture:godot", nickname="Explorador",
                        tutorial_completed=True, age_band="adult_18_plus",
                        terms_accepted_version=journey.DOCUMENT_VERSION,
                        privacy_accepted_version=journey.DOCUMENT_VERSION)
            db.add(user)
            db.commit()
            seed_campaign_catalog(db)
            bootstrap = journey.bootstrap(db, user.privy_did)
            snapshots = {"bootstrap": bootstrap}
            run = live.start_session(db, user.privy_did, request_id="fixture-start",
                                     controller_id="fixture-controller", level_id=1,
                                     axolotito_id=bootstrap["starter"]["axo_id"],
                                     board_ids=[bootstrap["starter"]["board_id"]], powerups=[])
            snapshots["session_started"] = run
            # Advance only the server clock. Never edit private deck or game state.
            for _ in range(54):
                clock[0] = run["deadline"] + 0.01
                run = live.get_session(db, user.privy_did, run["id"], "fixture-controller")
                if any(card in run["drawn_card_ids"] for card in run["player_boards"][0]["card_ids"]):
                    break
            snapshots["session_drawn"] = run

            def action(name, **kwargs):
                return live.session_action(db, user.privy_did, run["id"],
                                           request_id=f"fixture-{name}",
                                           controller_id="fixture-controller", action=name, **kwargs)

            board = run["player_boards"][0]
            cell = next(i for i, card in enumerate(board["card_ids"]) if card in run["drawn_card_ids"])
            snapshots["session_marked"] = action("mark", board_id=board["id"], cell=cell)
            snapshots["session_paused"] = action("pause")
            snapshots["session_resumed"] = action("resume")
            snapshots["session_finished"] = action("abandon")
            for snapshot in snapshots.values():
                assert_public(snapshot)
            return snapshots
    finally:
        engine.dispose()


def capture_extended():
    """Play levels through public service commands; no private game-state edits."""
    from sqlmodel import Session, SQLModel, create_engine
    from app.models.user import User
    from app.services import campaign_journey_service as journey
    from app.services import campaign_session_service as live
    from app.services.campaign_catalog import seed_campaign_catalog
    # Register schema and run the baseline capture without retaining its DB.
    capture()
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    clock = [1000.0]
    snapshots = {}
    counter = [0]
    try:
        with Session(engine) as db, patch.object(live, "_now", lambda: clock[0]):
            user = User(privy_did="fixture:extended", nickname="Explorador",
                        tutorial_completed=True, age_band="adult_18_plus",
                        terms_accepted_version=journey.DOCUMENT_VERSION,
                        privacy_accepted_version=journey.DOCUMENT_VERSION)
            db.add(user)
            db.commit()
            seed_campaign_catalog(db)
            bootstrap = journey.bootstrap(db, user.privy_did)

            def command(run, action, **kwargs):
                counter[0] += 1
                return live.session_action(db, user.privy_did, run["id"],
                    request_id=f"extended-action-{counter[0]}",
                    controller_id="fixture-controller", action=action, **kwargs)

            def play(level, attempt, mark=True):
                run = live.start_session(db, user.privy_did,
                    request_id=f"extended-{level}-{attempt}-{mark}",
                    controller_id="fixture-controller", level_id=level,
                    axolotito_id=bootstrap["starter"]["axo_id"],
                    board_ids=[bootstrap["starter"]["board_id"]], powerups=[])
                for _ in range(200):
                    if run["status"] == "finished":
                        return run
                    if run["status"] == "phase":
                        snapshots.setdefault("session_phase", run)
                        run = command(run, "continue")
                    elif run["status"] == "enemy_buenas":
                        snapshots.setdefault("session_enemy_buenas", run)
                        clock[0] = run["resolution_until"] + 0.01
                        run = live.get_session(db, user.privy_did, run["id"], "fixture-controller")
                    elif run.get("claim_ready") and mark:
                        run = command(run, "claim")
                    else:
                        if mark:
                            board = run["player_boards"][0]
                            for cell, card in enumerate(board["card_ids"]):
                                if card in run["drawn_card_ids"] and cell not in board["marked_indices"]:
                                    run = command(run, "mark", board_id=board["id"], cell=cell)
                                    if run["status"] != "active" or run.get("claim_ready"):
                                        break
                            if run["status"] != "active" or run.get("claim_ready"):
                                continue
                        clock[0] = run["deadline"] + 0.01
                        run = live.get_session(db, user.privy_did, run["id"], "fixture-controller")
                raise AssertionError("Lifecycle did not terminate")

            # Unlock level 9 through real wins, rather than seeding progress.
            for level in range(1, 10):
                for attempt in range(100):
                    final = play(level, attempt)
                    if final["result"] == "victory":
                        snapshots.setdefault("session_victory", final)
                        break
                else:
                    raise AssertionError(f"No public victory reached for level {level}")
            # A passive player lets the actual server guardian complete a figure.
            for attempt in range(100):
                play(9, attempt, mark=False)
                if "session_enemy_buenas" in snapshots:
                    break
            assert set(snapshots) == {"session_phase", "session_enemy_buenas", "session_victory"}
            for snapshot in snapshots.values():
                assert_public(snapshot)
            return snapshots
    finally:
        engine.dispose()


def main():
    destination = ROOT / "godot-client/tests/fixtures"
    destination.mkdir(parents=True, exist_ok=True)
    snapshots = capture_extended() if "--extended-only" in sys.argv else capture()
    for name, snapshot in snapshots.items():
        (destination / f"{name}.json").write_text(
            json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Captured {len(snapshots)} real service snapshots (SQLite, no network/auth evidence).")


if __name__ == "__main__":
    main()

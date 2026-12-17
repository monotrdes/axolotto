"""Public free-collection DTOs from real services and ephemeral SQLite.

Construction rewards use the trusted grant helper, not fabricated HTTP/auth
responses. These fixtures cannot establish PostgreSQL concurrency or login.
"""
from __future__ import annotations

import importlib
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
# Set before settings imports; never connect to the developer/production DB.
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["PRODUCT_MODE"] = "non_gambling"
os.environ["ENABLE_FREE_GAMEPLAY"] = "true"
os.environ["ENABLE_PAID_GAMEPLAY"] = "false"


def assert_public(value):
    forbidden = {"email", "phone", "wallet_address", "access_token", "refresh_token",
                 "result_json", "state_json", "owner_id", "user_id", "deck"}
    if isinstance(value, dict):
        assert not forbidden.intersection(value), "Private field in fixture"
        for child in value.values():
            assert_public(child)
    elif isinstance(value, list):
        for child in value:
            assert_public(child)


def capture():
    from sqlmodel import Session, SQLModel, create_engine
    from app.models.user import User
    for name in ("economy", "items", "axolotito", "board", "campaign",
                 "campaign_journey", "campaign_collection"):
        importlib.import_module(f"app.models.{name}")
    from app.services import campaign_collection_service as collection
    from app.services import campaign_journey_service as journey
    from app.services.campaign_catalog import seed_campaign_catalog

    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    try:
        with Session(engine) as db:
            user = User(privy_did="fixture:collection", nickname="Explorador",
                        tutorial_completed=True, age_band="adult_18_plus",
                        terms_accepted_version=journey.DOCUMENT_VERSION,
                        privacy_accepted_version=journey.DOCUMENT_VERSION)
            db.add(user)
            db.commit()
            seed_campaign_catalog(db)
            journey.bootstrap(db, user.privy_did)
            snapshots = {"collection_initial": collection.inventory(db, user.privy_did),
                         "today_initial": journey.today(db, user.privy_did)}
            grants = collection.grant_construction_kit(db, user.privy_did, 3)
            db.commit()
            repeated = collection.grant_construction_kit(db, user.privy_did, 3)
            db.commit()
            assert [g["id"] for g in grants] == [g["id"] for g in repeated]
            snapshots["collection_sealed"] = collection.inventory(db, user.privy_did)
            snapshots["pack_opened"] = collection.open_pack(db, user.privy_did, grants[0]["id"])
            snapshots["pack_reopened"] = collection.open_pack(db, user.privy_did, grants[0]["id"])
            snapshots["collection_after_open"] = collection.inventory(db, user.privy_did)
            snapshots["pack_obtained"] = collection.buy_base_pack(db, user.privy_did, "fixture-coin-pack")
            snapshots["pack_reobtained"] = collection.buy_base_pack(db, user.privy_did, "fixture-coin-pack")
            snapshots["collection_after_coin"] = collection.inventory(db, user.privy_did)
            for snapshot in snapshots.values():
                assert_public(snapshot)
            return snapshots
    finally:
        engine.dispose()


if __name__ == "__main__":
    target = ROOT / "godot-client/tests/fixtures"
    target.mkdir(parents=True, exist_ok=True)
    snapshots = capture()
    for name, payload in snapshots.items():
        (target / f"{name}.json").write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Captured {len(snapshots)} real free-service DTOs to {target}")

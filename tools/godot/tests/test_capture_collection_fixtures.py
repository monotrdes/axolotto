"""Free collection contracts; SQLite does not verify production row locking."""
import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "capture_collection_fixtures.py"
spec = importlib.util.spec_from_file_location("capture_collection_fixtures", SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


@pytest.fixture(scope="module")
def snapshots():
    return module.capture()


def test_initial_catalog_and_non_economic_properties(snapshots):
    initial = snapshots["collection_initial"]
    assert len(initial["cards"]) == 54
    assert {card["number"] for card in initial["cards"]} == set(range(1, 55))
    assert sum(card["total"] for card in initial["cards"]) == 16
    assert initial["coins"]["balance"] == 200
    assert initial["physical"]["commerce_enabled"] is False
    assert all(board["transfer_eligible"] is False for board in initial["boards"])
    assert all(copy["transfer_class"] == "playbound" for card in initial["cards"] for copy in card["copies"])


def test_grant_opening_is_idempotent_and_links_inventory(snapshots):
    sealed = snapshots["collection_sealed"]
    opened = snapshots["pack_opened"]
    after = snapshots["collection_after_open"]
    assert len(sealed["packs"]) == 4
    assert all(pack["status"] == "sealed" for pack in sealed["packs"])
    assert snapshots["pack_reopened"] == opened
    assert opened["status"] == "opened" and len(opened["copies"]) == 5
    assert sum(card["total"] for card in after["cards"]) == 21
    inventory_ids = {copy["id"] for card in after["cards"] for copy in card["copies"]}
    assert {copy["id"] for copy in opened["copies"]} <= inventory_ids
    assert next(p for p in after["packs"] if p["id"] == opened["id"])["status"] == "opened"


def test_free_coin_obtain_replay_does_not_charge_twice(snapshots):
    obtained = snapshots["pack_obtained"]
    repeated = snapshots["pack_reobtained"]
    after = snapshots["collection_after_coin"]
    assert obtained["charged"] == 100 and obtained["coins"] == 100
    assert repeated["pack"] == obtained["pack"]
    assert repeated["charged"] == 0 and repeated["coins"] == 100
    assert after["coins"]["balance"] == 100
    assert len(after["packs"]) == 5
    assert sum(card["total"] for card in after["cards"]) == 21
    assert obtained["pack"] in after["packs"]


def test_today_and_public_dtos(snapshots):
    today = snapshots["today_initial"]
    assert len(today["missions"]) == 3 and len(today["lunar"]["days"]) == 7
    assert today["streak"] == 0 and today["can_recover"] is False
    assert all(mission["progress"] == 0 for mission in today["missions"])
    for snapshot in snapshots.values():
        module.assert_public(snapshot)
    with pytest.raises(AssertionError):
        module.assert_public({"nested": [{"access_token": "secret"}]})

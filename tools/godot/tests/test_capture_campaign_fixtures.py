"""Service DTO evidence; not a substitute for PostgreSQL concurrency or auth tests."""
import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "capture_campaign_fixtures.py"
spec = importlib.util.spec_from_file_location("capture_campaign_fixtures", SCRIPT)
capture_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(capture_module)


def test_actual_free_service_lifecycle():
    data = capture_module.capture()
    bootstrap = data["bootstrap"]
    assert len(bootstrap["catalog"]) == 54
    assert {card["number"] for card in bootstrap["catalog"]} == set(range(1, 55))
    assert len(set(bootstrap["boards"][0]["card_ids"])) == 16
    assert data["session_started"]["drawn_card_ids"] == []
    assert data["session_drawn"]["drawn_card_ids"]
    assert len(data["session_marked"]["player_boards"][0]["marked_indices"]) == 1
    assert data["session_paused"]["status"] == "paused"
    assert data["session_resumed"]["status"] == "active"
    assert data["session_finished"]["status"] == "finished"
    assert data["session_finished"]["result"] == "abandoned"
    assert len({s["id"] for name, s in data.items() if name != "bootstrap"}) == 1
    for snapshot in data.values():
        capture_module.assert_public(snapshot)


def test_private_fields_rejected_recursively():
    with pytest.raises(AssertionError):
        capture_module.assert_public({"boards": [{"deck": [1, 2]}]})


def test_public_play_unlocks_phase_and_server_victory():
    snapshots = capture_module.capture_extended()
    assert snapshots["session_victory"]["result"] == "victory"
    assert snapshots["session_victory"]["stars"] >= 1
    assert snapshots["session_phase"]["status"] == "phase"
    assert snapshots["session_phase"]["level"]["id"] == 9
    assert snapshots["session_phase"]["phase"] == 1
    assert snapshots["session_enemy_buenas"]["status"] == "enemy_buenas"
    assert snapshots["session_enemy_buenas"]["resolution_until"] > snapshots["session_enemy_buenas"]["server_time"]

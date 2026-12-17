import importlib.util
from pathlib import Path
import sqlite3
import pytest
from fastapi.testclient import TestClient

spec = importlib.util.spec_from_file_location("local_backend", Path(__file__).parents[1] / "local_campaign_backend.py")
harness = importlib.util.module_from_spec(spec)
spec.loader.exec_module(harness)
HEADERS = {"X-Dev-User": "local:campaign-player"}


@pytest.fixture
def database(tmp_path, monkeypatch):
    monkeypatch.setattr(harness, "WORKSPACE", tmp_path)
    # Import path is still the real backend; only storage containment is isolated.
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "backend"))
    return tmp_path / ".local" / "campaign.db"


def test_containment_and_ownership(database):
    with pytest.raises(ValueError):
        harness.validate_target(database, "0.0.0.0")
    with pytest.raises(ValueError):
        harness.validate_target(database.parent.parent / "outside.db")
    database.parent.mkdir()
    with sqlite3.connect(database) as conn:
        conn.execute("CREATE TABLE user (id INTEGER)")
    with pytest.raises(ValueError, match="ownership"):
        harness.create_app(database)


def test_real_api_persistence_auth_and_free_routes(database):
    app = harness.create_app(database)
    with TestClient(app) as client:
        marker = client.get("/api/v1/local/status").json()
        assert marker["local_development"] and marker["database"] == "sqlite"
        assert client.post("/api/v1/campaign-journey/bootstrap").status_code == 401
        assert client.post("/api/v1/campaign-journey/bootstrap", headers={"X-Dev-User": "other"}).status_code == 401
        first = client.post("/api/v1/campaign-journey/bootstrap", headers=HEADERS)
        assert first.status_code == 200, first.text
        profile = client.patch("/api/v1/campaign-journey/profile", headers=HEADERS, json={"nickname": "QA Local", "age_band": "adult_18_plus", "terms_accepted": True, "privacy_accepted": True})
        assert profile.status_code == 200, profile.text
        assert client.post("/api/v1/campaign-journey/onboarding", headers=HEADERS, json={"step": "complete", "axo_name": "QA"}).status_code == 200
        equipment = client.get("/api/v1/campaign-journey/collection", headers=HEADERS).json()
        # A free earned grant is created by the same reward service as campaign
        # completion; no money or paid random rewards are involved.
        from sqlmodel import Session
        from app.services.campaign_collection_service import grant_construction_kit
        with Session(app.state.local_engine) as db:
            grants = grant_construction_kit(db, HEADERS["X-Dev-User"], 3)
            db.commit()
        opened = client.post(f"/api/v1/campaign-journey/packs/{grants[0]['id']}/open", headers=HEADERS)
        assert opened.status_code == 200, opened.text
        repeated = client.post(f"/api/v1/campaign-journey/packs/{grants[0]['id']}/open", headers=HEADERS)
        assert repeated.json() == opened.json()
        started = client.post("/api/v1/campaign/sessions", headers=HEADERS, json={"request_id": "start", "controller_id": "qa", "level_id": 1, "board_ids": [equipment["boards"][0]["id"]], "axolotito_id": equipment["axolotitos"][0]["id"]})
        assert started.status_code == 200, started.text
        state = started.json()
        session_id = state.get("session_id", state.get("id"))
        action = client.post(f"/api/v1/campaign/sessions/{session_id}/actions", headers=HEADERS, json={"request_id": "pause", "controller_id": "qa", "action": "pause"})
        assert action.status_code == 200, action.text
        assert client.post("/api/v1/campaign-journey/dev/reset", headers=HEADERS).status_code == 404
        assert "/api/v1/campaign-journey/dev/reset" not in client.get("/openapi.json").json()["paths"]
        for path in ["/api/v1/checkout", "/api/v1/market", "/api/v1/bank"]:
            assert client.get(path, headers=HEADERS).status_code == 404
    app.state.local_engine.dispose()
    with TestClient(harness.create_app(database)) as restarted:
        collection = restarted.get("/api/v1/campaign-journey/collection", headers=HEADERS)
        assert collection.status_code == 200
        assert collection.json()["profile"]["nickname"] == "QA Local"
        copies = restarted.get("/api/v1/campaign-journey/collection-v2", headers=HEADERS).json()
        assert any(pack["id"] == grants[0]["id"] and pack["status"] == "opened" for pack in copies["packs"])

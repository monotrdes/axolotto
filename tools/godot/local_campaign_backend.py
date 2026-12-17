"""Loopback-only persistent development API. Never imports production startup.

Run tools/godot/run_local_backend.ps1, then select explicit local development
in Godot using http://127.0.0.1:8012/api/v1. The real authentication dependency
accepts only X-Dev-User: local:campaign-player. No Supabase credentials required.
SQLite validates functionality and persistence, not PostgreSQL row locks or
production concurrency. Android physical devices require a separate supported
connection path; this listener deliberately never binds a LAN interface.
"""
from pathlib import Path
import argparse
import os
import sqlite3
import sys
import re

WORKSPACE = Path(__file__).resolve().parents[2]
DEFAULT_DATABASE = WORKSPACE / ".local" / "godot-campaign.db"
OWNER = "axolotto-godot-local-v1"


def validate_target(database: Path, host: str = "127.0.0.1") -> Path:
    if host != "127.0.0.1":
        raise ValueError("The development API binds only to 127.0.0.1.")
    database = database.resolve()
    if not database.is_relative_to((WORKSPACE / ".local").resolve()):
        raise ValueError("Database must stay inside workspace/.local.")
    if database.suffix != ".db":
        raise ValueError("Expected a local .db file.")
    return database


def claim_database(database: Path) -> None:
    database.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(database) as conn:
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if tables:
            if "godot_local_owner" not in tables:
                raise ValueError("Refusing an existing database without harness ownership.")
            if conn.execute("SELECT owner FROM godot_local_owner").fetchall() != [(OWNER,)]:
                raise ValueError("Database ownership does not match this harness.")
        else:
            conn.execute("CREATE TABLE godot_local_owner (owner TEXT PRIMARY KEY)")
            conn.execute("INSERT INTO godot_local_owner VALUES (?)", (OWNER,))


def create_app(database: Path = DEFAULT_DATABASE, host: str = "127.0.0.1"):
    database = validate_target(database, host)
    claim_database(database)
    config_source = (Path(__file__).resolve().parents[2] / "backend/app/core/config.py").read_text(encoding="utf-8")
    safe_flags = {name: False for name in re.findall(r"^    ((?:ENABLE_|ALLOW_DEV_PAYMENTS|FRJ_PURCHASE_ENABLED|RECICLON_ONCHAIN_ENABLED|CHAIN_OUTBOX_ENABLED|RUN_LEGACY_STARTUP_DDL)\w*): bool", config_source, re.MULTILINE)}
    os.environ.update({name: "false" for name in safe_flags})
    os.environ.update(DATABASE_URL="sqlite:///" + database.as_posix(),
                      PRODUCT_MODE="non_gambling", BLOCKCHAIN_MODE="local",
                      ALLOW_DEV_AUTH="true", ENABLE_FREE_GAMEPLAY="true")
    sys.path.insert(0, str(WORKSPACE / "backend"))
    from fastapi import APIRouter, FastAPI, Request
    from fastapi.responses import JSONResponse
    from sqlmodel import SQLModel, Session, create_engine
    from sqlalchemy import event
    from app.core.config import settings
    from app import database as db
    settings.DATABASE_URL = os.environ["DATABASE_URL"]
    settings.PRODUCT_MODE = "non_gambling"
    settings.BLOCKCHAIN_MODE = "local"
    settings.ALLOW_DEV_AUTH = True
    settings.ENABLE_FREE_GAMEPLAY = True
    for name in safe_flags:
        if name != "ENABLE_FREE_GAMEPLAY":
            setattr(settings, name, False)
    from app.api.v1.endpoints import campaign, campaign_journey, product
    from app.models import user, board, axolotito, items, campaign as campaign_models
    from app.models import campaign_journey as journey_models, campaign_collection, lobby_models
    from app.services.campaign_catalog import seed_campaign_catalog
    engine = create_engine(settings.DATABASE_URL, connect_args={"check_same_thread": False, "timeout": 30})

    @event.listens_for(engine, "connect")
    def sqlite_configuration(connection, _record):
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA busy_timeout=30000")
        connection.execute("PRAGMA foreign_keys=ON")

    db.engine = engine  # Real auth and get_session resolve this module global.
    modules = {user.__name__, board.__name__, axolotito.__name__, items.__name__,
               campaign_models.__name__, journey_models.__name__, campaign_collection.__name__}
    tables = {model.local_table for model in SQLModel._sa_registry.mappers if model.class_.__module__ in modules}
    # The existing no-active-game auth gate reads these, without multiplayer routes/jobs.
    tables.update([lobby_models.GameRoom.__table__, lobby_models.RoomRegistration.__table__])
    SQLModel.metadata.create_all(engine, tables=list(tables))
    with Session(engine) as session:
        seed_campaign_catalog(session)
    app = FastAPI(title="Axolotto local Godot development API")
    app.state.local_engine = engine

    @app.middleware("http")
    async def local_guard(request: Request, call_next):
        if request.url.path == "/api/v1/campaign-journey/dev/reset":
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        if request.url.hostname not in {"127.0.0.1", "localhost", "testserver"}:
            return JSONResponse({"detail": "Local development only."}, status_code=403)
        if request.headers.get("authorization"):
            return JSONResponse({"detail": "Use the explicit local development account."}, status_code=401)
        return await call_next(request)

    def status():
        return {"ok": True, "local_development": True, "database": "sqlite",
                "product_mode": "non_gambling", "auth_mode": "local_development",
                "user_id": "local:campaign-player"}

    app.add_api_route("/health", status, methods=["GET"])
    app.add_api_route("/api/v1/local/status", status, methods=["GET"])

    @app.get("/")
    def root():
        return {**status(), "api_url": "http://127.0.0.1:8012/api/v1",
                "instructions": "Select local development in Godot. Progress persists in workspace/.local/godot-campaign.db."}

    app.include_router(product.router, prefix="/api/v1/product")
    app.include_router(campaign.router, prefix="/api/v1/campaign")
    journey_router = APIRouter()
    journey_router.routes = [route for route in campaign_journey.router.routes if getattr(route, "path", "") != "/dev/reset"]
    app.include_router(journey_router, prefix="/api/v1/campaign-journey")
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=DEFAULT_DATABASE)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, choices=[8012, 8013], default=8012)
    args = parser.parse_args()
    import uvicorn
    uvicorn.run(create_app(args.database, args.host), host="127.0.0.1", port=args.port)

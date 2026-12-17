"""Safe local baseline for empty databases; upgrades existing versioned databases.

Historical migrations do not reconstruct an empty schema. Only a truly empty
database can use metadata baseline+stamp. Never stamp over existing user data.
"""
from pathlib import Path
import importlib
import pkgutil

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect
from sqlmodel import SQLModel, Session


def load_models():
    import app.models
    for module in pkgutil.iter_modules(app.models.__path__):
        importlib.import_module(f"app.models.{module.name}")


def bootstrap_schema(engine):
    load_models()
    config = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).resolve().parents[2] / "alembic"))
    config.set_main_option("sqlalchemy.url", str(engine.url.render_as_string(hide_password=False)).replace("%", "%%"))
    tables = set(inspect(engine).get_table_names())
    if not tables:
        # This path is only for a new, empty local database. The legacy migration
        # chain remains authoritative for upgrades of populated installations.
        with engine.begin() as connection:
            SQLModel.metadata.create_all(connection)
            config.attributes["connection"] = connection
            command.stamp(config, "head")
        config.attributes.pop("connection", None)
    else:
        if "alembic_version" not in tables:
            raise RuntimeError("Existing unversioned database: back up and reconcile migrations manually. No automatic stamping performed.")
        with engine.begin() as connection:
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
        config.attributes.pop("connection", None)


def main():
    from app.database import engine
    from app.core.config import settings
    from app.services.campaign_catalog import seed_campaign_catalog
    bootstrap_schema(engine)
    if settings.PRODUCT_MODE == "non_gambling" and settings.ENABLE_FREE_GAMEPLAY:
        with Session(engine) as session:
            seed_campaign_catalog(session)
    print("Campaign schema and canonical deck ready.")


if __name__ == "__main__":
    main()

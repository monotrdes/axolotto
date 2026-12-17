import os
from logging.config import fileConfig

from dotenv import load_dotenv
load_dotenv()

from sqlalchemy import engine_from_config
from sqlalchemy import pool

from alembic import context

# Importar SQLModel y tu clase User
from sqlmodel import SQLModel
from app.models.user import User
from app.models.economy import Wallet, TransactionLedger, CryptoPurchaseOrder, ProcessedTransaction, AxfPurchaseRecord, CryptoPaymentAttempt, CreatorEarningsLedger
from app.models.items import ItemCatalog, PlayerInventory, WebitoIncubation, CapsulaDailyFree, CapsulaPity, LegacyBacker, WhitelistEntry
from app.models.axolotito import Axolotito
from app.models.board import PlayerBoard, PlayerBoardSlot
from app.models.lobby_models import MultiplayerGameLog, TreasuryVault, JackpotVault, JackpotWin, GameRoom, RoomRegistration
from app.models.promo import PromoCode
from app.models.campaign import CampaignProgress, CampaignAttempt, CampaignSession, CampaignSessionEvent, CampaignDailyChallenge
from app.models.campaign_journey import CampaignJourney, CampaignActivity, CampaignReferral, CampaignSupport
from app.models.auth_identity import AuthIdentity

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Forzar a Alembic a usar la DATABASE_URL de tu docker-compose
database_url = os.environ.get("DATABASE_URL")
if database_url:
    config.set_main_option("sqlalchemy.url", database_url)

# add your model's MetaData object here
# for 'autogenerate' support
# from myapp import mymodel
# target_metadata = mymodel.Base.metadata
target_metadata = SQLModel.metadata

# other values from the config, defined by the needs of env.py,
# can be acquired:
# my_important_option = config.get_main_option("my_important_option")
# ... etc.


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode.

    This configures the context with just a URL
    and not an Engine, though an Engine is acceptable
    here as well.  By skipping the Engine creation
    we don't even need a DBAPI to be available.

    Calls to context.execute() here emit the given string to the
    script output.

    """
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode.

    In this scenario we need to create an Engine
    and associate a connection with the context.

    """
    supplied_connection = config.attributes.get("connection")
    if supplied_connection is not None:
        context.configure(connection=supplied_connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
        return

    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection, target_metadata=target_metadata
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()

"""Add closed campaign collection, finite editions and sealed boards.

Revision ID: f48d2b05c003
Revises: e37c1a94b002
"""
from alembic import op
import sqlalchemy as sa

revision = "f48d2b05c003"
down_revision = "e37c1a94b002"
branch_labels = depends_on = None


def upgrade():
    op.create_table("campaign_card_identity", sa.Column("number", sa.Integer(), primary_key=True), sa.Column("catalog_item_id", sa.Integer(), sa.ForeignKey("itemcatalog.id"), nullable=False, unique=True), sa.Column("name", sa.String(80), nullable=False), sa.Column("color_family", sa.String(12), nullable=False), sa.Column("color_hex", sa.String(7), nullable=False), sa.Column("color_icon", sa.String(16), nullable=False), sa.Column("manifest_version", sa.Integer(), nullable=False))
    op.create_index("ix_campaign_card_identity_color_family", "campaign_card_identity", ["color_family"])
    op.create_table("campaign_season", sa.Column("id", sa.String(36), primary_key=True), sa.Column("name", sa.String(100), nullable=False), sa.Column("status", sa.String(16), nullable=False), sa.Column("starts_at", sa.DateTime()), sa.Column("ends_at", sa.DateTime()), sa.Column("projected_active_players", sa.Integer(), nullable=False), sa.Column("total_supply", sa.Integer(), nullable=False), sa.Column("gameplay_supply", sa.Integer(), nullable=False), sa.Column("catalog_supply", sa.Integer(), nullable=False), sa.Column("support_supply", sa.Integer(), nullable=False), sa.Column("physical_supply", sa.Integer(), nullable=False), sa.Column("promotion_supply", sa.Integer(), nullable=False), sa.Column("issued_supply", sa.Integer(), nullable=False), sa.Column("manifest_json", sa.Text(), nullable=False), sa.Column("frozen_at", sa.DateTime()))
    op.create_index("ix_campaign_season_status", "campaign_season", ["status"])
    op.create_table("campaign_card_edition", sa.Column("id", sa.String(36), primary_key=True), sa.Column("identity_number", sa.Integer(), sa.ForeignKey("campaign_card_identity.number"), nullable=False), sa.Column("season_id", sa.String(36), sa.ForeignKey("campaign_season.id"), nullable=False), sa.Column("name", sa.String(100), nullable=False), sa.Column("art_key", sa.String(255), nullable=False), sa.Column("printed_rarity", sa.String(16), nullable=False), sa.Column("max_supply", sa.Integer(), nullable=False), sa.Column("issued_supply", sa.Integer(), nullable=False), sa.Column("next_serial", sa.Integer(), nullable=False), sa.UniqueConstraint("identity_number", "season_id", name="uq_campaign_edition_identity_season"))
    op.create_index("ix_campaign_card_edition_identity_number", "campaign_card_edition", ["identity_number"])
    op.create_index("ix_campaign_card_edition_season_id", "campaign_card_edition", ["season_id"])
    op.create_table("campaign_board_asset", sa.Column("id", sa.String(36), primary_key=True), sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), nullable=False), sa.Column("player_board_id", sa.Integer(), sa.ForeignKey("playerboard.id"), nullable=False, unique=True), sa.Column("name", sa.String(50), nullable=False), sa.Column("status", sa.String(16), nullable=False), sa.Column("origin", sa.String(32), nullable=False), sa.Column("composition_version", sa.Integer(), nullable=False), sa.Column("copy_ids_json", sa.Text(), nullable=False), sa.Column("identity_numbers_json", sa.Text(), nullable=False), sa.Column("games_played", sa.Integer(), nullable=False), sa.Column("games_won", sa.Integer(), nullable=False), sa.Column("recent_results_json", sa.Text(), nullable=False), sa.Column("created_at", sa.DateTime(), nullable=False), sa.Column("archived_at", sa.DateTime()))
    op.create_index("ix_campaign_board_asset_user_id", "campaign_board_asset", ["user_id"])
    op.create_index("ix_campaign_board_asset_status", "campaign_board_asset", ["status"])
    op.create_table("campaign_card_copy", sa.Column("id", sa.String(36), primary_key=True), sa.Column("owner_id", sa.String(), sa.ForeignKey("user.privy_did"), nullable=False), sa.Column("identity_number", sa.Integer(), sa.ForeignKey("campaign_card_identity.number"), nullable=False), sa.Column("edition_id", sa.String(36), sa.ForeignKey("campaign_card_edition.id"), nullable=False), sa.Column("serial_number", sa.Integer(), nullable=False), sa.Column("source", sa.String(32), nullable=False), sa.Column("status", sa.String(16), nullable=False), sa.Column("transfer_class", sa.String(24), nullable=False), sa.Column("locked_board_id", sa.String(36)), sa.Column("created_at", sa.DateTime(), nullable=False), sa.UniqueConstraint("edition_id", "serial_number", name="uq_campaign_copy_edition_serial"))
    for name, columns in (("ix_campaign_card_copy_owner_id", ["owner_id"]), ("ix_campaign_card_copy_identity_number", ["identity_number"]), ("ix_campaign_card_copy_edition_id", ["edition_id"]), ("ix_campaign_card_copy_status", ["status"]), ("ix_campaign_card_copy_locked_board_id", ["locked_board_id"])): op.create_index(name, "campaign_card_copy", columns)
    op.create_table("campaign_card_discovery", sa.Column("id", sa.Integer(), primary_key=True), sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), nullable=False), sa.Column("identity_number", sa.Integer(), sa.ForeignKey("campaign_card_identity.number"), nullable=False), sa.Column("discovered_at", sa.DateTime(), nullable=False), sa.UniqueConstraint("user_id", "identity_number", name="uq_campaign_discovery_user_identity"))
    op.create_index("ix_campaign_card_discovery_user_id", "campaign_card_discovery", ["user_id"])
    op.create_table("campaign_pack_grant", sa.Column("id", sa.String(36), primary_key=True), sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), nullable=False), sa.Column("grant_key", sa.String(80), nullable=False), sa.Column("title", sa.String(100), nullable=False), sa.Column("season_id", sa.String(36), sa.ForeignKey("campaign_season.id"), nullable=False), sa.Column("status", sa.String(16), nullable=False), sa.Column("card_count", sa.Integer(), nullable=False), sa.Column("result_json", sa.Text(), nullable=False), sa.Column("opened_at", sa.DateTime()), sa.Column("created_at", sa.DateTime(), nullable=False), sa.UniqueConstraint("user_id", "grant_key", name="uq_campaign_pack_user_key"))
    op.create_index("ix_campaign_pack_grant_user_id", "campaign_pack_grant", ["user_id"])
    op.create_index("ix_campaign_pack_grant_status", "campaign_pack_grant", ["status"])
    op.create_table("campaign_loadout", sa.Column("user_id", sa.String(), sa.ForeignKey("user.privy_did"), primary_key=True), sa.Column("board_ids_json", sa.Text(), nullable=False), sa.Column("updated_at", sa.DateTime(), nullable=False))


def downgrade():
    for table in ("campaign_loadout", "campaign_pack_grant", "campaign_card_discovery", "campaign_card_copy", "campaign_board_asset", "campaign_card_edition", "campaign_season", "campaign_card_identity"):
        op.drop_table(table)

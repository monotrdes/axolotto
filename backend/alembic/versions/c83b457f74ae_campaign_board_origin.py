"""Allow the complete idempotency key on crafted campaign boards."""
from alembic import op
import sqlalchemy as sa

revision = "c83b457f74ae"
down_revision = "a59e63c7d004"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("campaign_board_asset") as table:
        table.alter_column("origin", existing_type=sa.String(32), type_=sa.String(72))


def downgrade():
    with op.batch_alter_table("campaign_board_asset") as table:
        table.alter_column("origin", existing_type=sa.String(72), type_=sa.String(32))

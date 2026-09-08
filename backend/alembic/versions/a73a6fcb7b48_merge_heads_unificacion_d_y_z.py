"""merge heads unificacion D y Z

Revision ID: a73a6fcb7b48
Revises: a7c3e1b9d425, d5e6f7a8b9c0
Create Date: 2026-09-08 05:45:47.230521

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a73a6fcb7b48'
down_revision: Union[str, Sequence[str], None] = ('a7c3e1b9d425', 'd5e6f7a8b9c0')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass

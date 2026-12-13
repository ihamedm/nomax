"""explorer card size per post

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-13
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0013"
down_revision: Union[str, Sequence[str], None] = "0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "posts",
        sa.Column(
            "card_size",
            sa.String(length=4),
            nullable=False,
            server_default="1x1",
        ),
    )


def downgrade() -> None:
    op.drop_column("posts", "card_size")

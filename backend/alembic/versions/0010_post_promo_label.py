"""custom promo label on explorer posts

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-12
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0010"
down_revision: Union[str, Sequence[str], None] = "0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "posts", sa.Column("promo_label", sa.String(length=60), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("posts", "promo_label")

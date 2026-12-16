"""svg icons for categories and custom icon library

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-16
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0016"
down_revision: Union[str, Sequence[str], None] = "0015"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Icons are now self-contained SVG markup instead of a 2-byte emoji.
    op.alter_column("categories", "icon", type_=sa.Text(), existing_nullable=False)
    op.alter_column("subcategories", "icon", type_=sa.Text(), existing_nullable=False)
    op.create_table(
        "custom_icons",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("svg", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )


def downgrade() -> None:
    op.drop_table("custom_icons")
    op.alter_column("subcategories", "icon", type_=sa.String(length=16), existing_nullable=False)
    op.alter_column("categories", "icon", type_=sa.String(length=16), existing_nullable=False)

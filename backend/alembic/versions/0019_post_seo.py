"""post seo fields

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-19
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0019"
down_revision: Union[str, Sequence[str], None] = "0018"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("posts", sa.Column("seo_title", sa.String(length=200), nullable=True))
    op.add_column(
        "posts", sa.Column("seo_description", sa.String(length=500), nullable=True)
    )
    op.add_column(
        "posts",
        sa.Column(
            "focus_keywords",
            sa.JSON(),
            nullable=False,
            server_default=sa.text("'[]'"),
        ),
    )
    op.add_column("posts", sa.Column("canonical_url", sa.String(length=500), nullable=True))
    op.add_column(
        "posts",
        sa.Column(
            "robots_index", sa.Boolean(), nullable=False, server_default=sa.true()
        ),
    )
    op.add_column(
        "posts",
        sa.Column(
            "robots_follow", sa.Boolean(), nullable=False, server_default=sa.true()
        ),
    )
    op.add_column("posts", sa.Column("og_title", sa.String(length=200), nullable=True))
    op.add_column(
        "posts", sa.Column("og_description", sa.String(length=500), nullable=True)
    )
    op.add_column("posts", sa.Column("og_image_url", sa.String(length=500), nullable=True))
    op.add_column(
        "posts",
        sa.Column(
            "schema_type", sa.String(length=20), nullable=False, server_default="auto"
        ),
    )


def downgrade() -> None:
    for column in (
        "schema_type",
        "og_image_url",
        "og_description",
        "og_title",
        "robots_follow",
        "robots_index",
        "canonical_url",
        "focus_keywords",
        "seo_description",
        "seo_title",
    ):
        op.drop_column("posts", column)

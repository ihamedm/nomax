"""post categories

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-17
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0018"
down_revision: Union[str, Sequence[str], None] = "0017"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "post_categories",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("image_url", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_post_categories_slug", "post_categories", ["slug"], unique=True)
    op.add_column("posts", sa.Column("category_id", sa.Integer(), nullable=True))
    op.create_index("ix_posts_category_id", "posts", ["category_id"])
    op.create_foreign_key(
        "fk_posts_category_id_post_categories",
        "posts",
        "post_categories",
        ["category_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_posts_category_id_post_categories", "posts", type_="foreignkey"
    )
    op.drop_index("ix_posts_category_id", table_name="posts")
    op.drop_column("posts", "category_id")
    op.drop_index("ix_post_categories_slug", table_name="post_categories")
    op.drop_table("post_categories")

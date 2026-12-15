"""post short share id

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-15
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0015"
down_revision: Union[str, Sequence[str], None] = "0014"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE SEQUENCE posts_short_id_seq START 1")
    op.add_column("posts", sa.Column("short_id", sa.Integer(), nullable=True))
    # Backfill in publication order so the oldest post is `/?p=1`.
    op.execute(
        "UPDATE posts p SET short_id = numbered.n FROM ("
        "  SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM posts"
        ") numbered WHERE p.id = numbered.id"
    )
    op.execute(
        "SELECT setval('posts_short_id_seq', (SELECT max(short_id) FROM posts))"
        " WHERE EXISTS (SELECT 1 FROM posts)"
    )
    op.execute("ALTER TABLE posts ALTER COLUMN short_id SET NOT NULL")
    op.execute("ALTER SEQUENCE posts_short_id_seq OWNED BY posts.short_id")
    op.create_index("ix_posts_short_id", "posts", ["short_id"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_posts_short_id", table_name="posts")
    # Dropping the column also drops the owned sequence.
    op.drop_column("posts", "short_id")
    op.execute("DROP SEQUENCE IF EXISTS posts_short_id_seq")

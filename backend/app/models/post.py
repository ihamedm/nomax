import uuid
from datetime import datetime
from enum import Enum

import sqlalchemy as sa
from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.business import Business
from app.models.post_category import PostCategory


class PostType(str, Enum):
    NEWS = "news"
    IMAGE = "image"
    VIDEO = "video"
    PROMO = "promo"


class PostSchemaType(str, Enum):
    AUTO = "auto"
    ARTICLE = "article"
    NEWS_ARTICLE = "news_article"
    VIDEO_OBJECT = "video_object"
    NONE = "none"


class Post(Base):
    """An explorer item: city news, a photo/video, or a business promotion.

    Promo posts link to a business, but their own title and media win when set;
    the business fields are only a fallback for clients.
    """

    __tablename__ = "posts"
    __table_args__ = (
        CheckConstraint("view_count >= 0", name="ck_posts_view_count"),
        CheckConstraint("like_count >= 0", name="ck_posts_like_count"),
        sa.Index("idx_posts_published", "is_published", "published_at"),
        sa.Index("idx_posts_type", "type"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4, nullable=False)
    # Sequential share number (`/?p=110`), assigned by
    # `next_post_short_id` on create.
    short_id: Mapped[int] = mapped_column(Integer, nullable=False, unique=True, index=True)
    type: Mapped[PostType] = mapped_column(
        sa.Enum(
            PostType,
            native_enum=False,
            length=20,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[str] = mapped_column(String(220), nullable=False, unique=True, index=True)
    # Short lead shown under the title on the post page.
    summary: Mapped[str | None] = mapped_column(String(500), nullable=True)
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Lowercase hashtags without the leading `#`; used for "similar posts".
    tags: Mapped[list] = mapped_column(
        JSON, nullable=False, default=list, server_default=sa.text("'[]'")
    )
    media_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Optional video poster; clients fall back to a branded tile.
    cover_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Short offer text on promo tiles ("۳۰ درصد تخفیف"); empty → generic "تبلیغ".
    promo_label: Mapped[str | None] = mapped_column(String(60), nullable=True)
    business_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("businesses.id", ondelete="SET NULL"), nullable=True, index=True
    )
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("post_categories.id", ondelete="SET NULL"), nullable=True, index=True
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=sa.false()
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Set while the post is pinned to the top of the explorer feed; null = normal order.
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Feed tile footprint: rows x columns, e.g. "2x1" = two rows tall, one column wide.
    card_size: Mapped[str] = mapped_column(
        String(4), nullable=False, default="1x1", server_default="1x1"
    )
    # Per-post SEO overrides; empty fields fall back to the post's own title,
    # summary/body and cover image.
    seo_title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    seo_description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Primary focus keyword first; used for the content analysis checklist.
    focus_keywords: Mapped[list] = mapped_column(
        JSON, nullable=False, default=list, server_default=sa.text("'[]'")
    )
    canonical_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    robots_index: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=sa.true()
    )
    robots_follow: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=sa.true()
    )
    og_title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    og_description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    og_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    schema_type: Mapped[str] = mapped_column(
        String(20), nullable=False, default=PostSchemaType.AUTO.value, server_default="auto"
    )
    view_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=sa.text("0")
    )
    like_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=sa.text("0")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    business: Mapped[Business | None] = relationship(lazy="joined")
    category: Mapped[PostCategory | None] = relationship(lazy="joined")

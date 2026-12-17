import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy import DateTime, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class NewsCrawlerRun(Base):
    """One execution of the external news crawler (scheduled or manual).

    The dashboard reads these rows to report the crawler status, so a failed
    feed or detail fetch must always leave a row behind instead of vanishing
    into the worker log.
    """

    __tablename__ = "news_crawler_runs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    # "cron" for the periodic job, "manual" for the dashboard button.
    trigger: Mapped[str] = mapped_column(
        String(20), nullable=False, default="cron", server_default="cron"
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="running", server_default="running"
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=sa.func.now(), nullable=False, index=True
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Feed items seen, titles matching the keyword, drafts created, matches
    # skipped as already drafted, and detail fetches that failed.
    fetched: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    matched: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    skipped: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    failed: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

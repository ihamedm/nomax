from datetime import datetime
from enum import Enum

import sqlalchemy as sa
from sqlalchemy import BigInteger, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class GoldItem(str, Enum):
    """The everyday gold indexes Iranians follow on price boards."""

    GOLD_18 = "gold18"
    MITHQAL = "mithqal"
    COIN_FULL = "coin_full"
    COIN_HALF = "coin_half"
    COIN_QUARTER = "coin_quarter"
    COIN_GRAM = "coin_gram"


GOLD_ITEM_LABELS: dict[GoldItem, str] = {
    GoldItem.GOLD_18: "طلای ۱۸ عیار (گرم)",
    GoldItem.MITHQAL: "مثقال طلا",
    GoldItem.COIN_FULL: "سکه تمام بهار آزادی",
    GoldItem.COIN_HALF: "نیم سکه",
    GoldItem.COIN_QUARTER: "ربع سکه",
    GoldItem.COIN_GRAM: "سکه گرمی",
}


class GoldPrice(Base):
    """A manually recorded Toman price for one gold index (dashboard entry)."""

    __tablename__ = "gold_prices"
    __table_args__ = (sa.Index("idx_gold_prices_item_time", "item", "recorded_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    item: Mapped[GoldItem] = mapped_column(
        sa.Enum(
            GoldItem,
            native_enum=False,
            length=30,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
    )
    price: Mapped[int] = mapped_column(BigInteger, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=sa.func.now()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=sa.func.now()
    )

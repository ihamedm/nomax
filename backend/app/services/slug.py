"""Public URL slugs.

Business names are transliterated to ASCII (`کافه ستاره` → `kafe-stare`).
Post titles keep their Persian text, normalized for use in a URL
(`آغاز عملیات عمرانی` → `آغاز-عملیات-عمرانی`).
"""
from __future__ import annotations

import re

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.business import Business
from app.models.post import Post

_LETTERS = str.maketrans(
    {
        "آ": "a", "ا": "a", "أ": "a", "إ": "e", "ٱ": "a",
        "ب": "b", "پ": "p", "ت": "t", "ث": "s", "ج": "j", "چ": "ch",
        "ح": "h", "خ": "kh", "د": "d", "ذ": "z", "ر": "r", "ز": "z",
        "ژ": "zh", "س": "s", "ش": "sh", "ص": "s", "ض": "z", "ط": "t",
        "ظ": "z", "ع": "a", "غ": "gh", "ف": "f", "ق": "gh", "ک": "k",
        "ك": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n", "و": "u",
        "ؤ": "o", "ه": "h", "ة": "h", "ی": "i", "ي": "i", "ئ": "y",
        "ء": "",
        "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
        "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
        "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
        "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
    }
)
_NON_SLUG = re.compile(r"[^a-z0-9]+")
# Persian short vowels are unwritten, so some letters double as vowels:
# final ه (کافه → kafe), ی/و at word end or before a consonant (امید → amid).
# Before another vowel they stay consonants (دنیا → dnya).
_FINAL_H = re.compile(r"(?<![اآ])ه(?=$|[^آ-ی])")
_Y_VOWEL_WORD = re.compile(r"ی(?=[آاویه])")
_W_VOWEL_WORD = re.compile(r"و(?=[آاویه])")


def slugify(value: str) -> str:
    text = _FINAL_H.sub("e", value)
    text = _Y_VOWEL_WORD.sub("y", text)
    text = _W_VOWEL_WORD.sub("v", text)
    return _NON_SLUG.sub("-", text.translate(_LETTERS).lower()).strip("-")


_ARABIC_DIACRITICS = re.compile(r"[\u0640\u064B-\u065F\u0670]")
_PERSIAN_LETTERS = str.maketrans(
    {
        "ي": "ی", "ى": "ی", "ك": "ک", "ة": "ه",
        "أ": "ا", "إ": "ا", "ٱ": "ا", "ؤ": "و",
    }
)
# Keep Persian/Arabic letters, Latin letters and digits; everything else
# (spaces, ZWNJ, punctuation, emoji) becomes a single hyphen.
_NON_POST_SLUG = re.compile(r"[^0-9a-z\u0621-\u06d3\u06f0-\u06f9]+")


def normalize_post_slug(title: str) -> str:
    text = _ARABIC_DIACRITICS.sub("", title).translate(_PERSIAN_LETTERS).lower()
    return _NON_POST_SLUG.sub("-", text).strip("-")[:80].strip("-")


async def unique_business_slug(session: AsyncSession, name: str) -> str:
    """Slug from the business name; `-2`, `-3`… when the base is taken."""
    # shortcut: check-then-insert means two concurrent creates of the same name
    # can still collide on the unique index; add an IntegrityError retry if that
    # ever shows up in practice.
    base = slugify(name)[:80].strip("-") or "business"
    slug, suffix = base, 2
    while (
        await session.execute(sa.select(Business.id).where(Business.slug == slug))
    ).first() is not None:
        slug = f"{base}-{suffix}"
        suffix += 1
    return slug


async def unique_post_slug(session: AsyncSession, title: str) -> str:
    """Normalized Persian slug from the post title; `-2`, `-3`… on collisions."""
    base = normalize_post_slug(title) or "post"
    slug, suffix = base, 2
    while (
        await session.execute(sa.select(Post.id).where(Post.slug == slug))
    ).first() is not None:
        slug = f"{base}-{suffix}"
        suffix += 1
    return slug


async def next_post_short_id(session: AsyncSession) -> int:
    """Sequential number for `/?p=<n>` share links.

    Postgres uses a sequence so concurrent editors cannot collide; tests run on
    SQLite, which has a single writer and no sequences.
    """
    if session.get_bind().dialect.name == "postgresql":
        result = await session.execute(sa.text("SELECT nextval('posts_short_id_seq')"))
        return int(result.scalar_one())
    result = await session.execute(
        sa.select(sa.func.coalesce(sa.func.max(Post.short_id), 0) + 1)
    )
    return int(result.scalar_one())

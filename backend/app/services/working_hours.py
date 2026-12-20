"""Business working hours: normalized shape, summary and open-now status.

Ported from the behyaab project. Supports a weekly schedule or the same hours
every day, each day either continuous (one range) or split (morning/afternoon).
The stored JSON keeps behyaab's camelCase keys so the payload can be shared.
"""

import re
from datetime import datetime
from zoneinfo import ZoneInfo

TEHRAN_TZ = ZoneInfo("Asia/Tehran")

DAY_ORDER = [
    ("saturday", "شنبه"),
    ("sunday", "یکشنبه"),
    ("monday", "دوشنبه"),
    ("tuesday", "سه‌شنبه"),
    ("wednesday", "چهارشنبه"),
    ("thursday", "پنج‌شنبه"),
    ("friday", "جمعه"),
]

DAY_KEYS = [day_key for day_key, _ in DAY_ORDER]
DAY_LABELS = dict(DAY_ORDER)

SCHEDULE_CONTINUOUS = "continuous"
SCHEDULE_SPLIT = "split"

_TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

_WEEKDAY_TO_DAY = {
    5: "saturday",
    6: "sunday",
    0: "monday",
    1: "tuesday",
    2: "wednesday",
    3: "thursday",
    4: "friday",
}


def _schedule_type(data):
    value = (data or {}).get("scheduleType", SCHEDULE_CONTINUOUS)
    return value if value in (SCHEDULE_CONTINUOUS, SCHEDULE_SPLIT) else SCHEDULE_CONTINUOUS


def _clean_time(value):
    if value is None or value == "":
        return None
    if not isinstance(value, str) or not _TIME_RE.match(value):
        raise ValueError("invalid_time")
    return value


def _periods_for_entry(entry):
    if not entry or entry.get("isClosed"):
        return []
    if _schedule_type(entry) == SCHEDULE_SPLIT:
        periods = []
        if entry.get("morningOpen") and entry.get("morningClose"):
            periods.append((entry["morningOpen"], entry["morningClose"]))
        if entry.get("afternoonOpen") and entry.get("afternoonClose"):
            periods.append((entry["afternoonOpen"], entry["afternoonClose"]))
        return periods
    if entry.get("openTime") and entry.get("closeTime"):
        return [(entry["openTime"], entry["closeTime"])]
    return []


def _normalize_day_entry(day_key, day_label, entry, default_schedule_type):
    entry = entry or {}
    is_closed = bool(entry.get("isClosed"))
    schedule_type = (
        _schedule_type(entry) if entry.get("scheduleType") else default_schedule_type
    )
    normalized = {
        "day": day_key,
        "dayLabel": day_label,
        "isClosed": is_closed,
        "scheduleType": schedule_type,
        "openTime": None,
        "closeTime": None,
        "morningOpen": None,
        "morningClose": None,
        "afternoonOpen": None,
        "afternoonClose": None,
    }
    if is_closed:
        return normalized

    if schedule_type == SCHEDULE_SPLIT:
        normalized.update(
            {
                "morningOpen": _clean_time(entry.get("morningOpen")),
                "morningClose": _clean_time(entry.get("morningClose")),
                "afternoonOpen": _clean_time(entry.get("afternoonOpen")),
                "afternoonClose": _clean_time(entry.get("afternoonClose")),
            }
        )
    else:
        normalized.update(
            {
                "openTime": _clean_time(entry.get("openTime")),
                "closeTime": _clean_time(entry.get("closeTime")),
            }
        )
    return normalized


def has_working_hours(working_hours):
    if not working_hours or not isinstance(working_hours, dict):
        return False
    if working_hours.get("mode") == "same_every_day":
        entry = {
            "isClosed": False,
            "scheduleType": _schedule_type(working_hours),
            "openTime": working_hours.get("openTime"),
            "closeTime": working_hours.get("closeTime"),
            "morningOpen": working_hours.get("morningOpen"),
            "morningClose": working_hours.get("morningClose"),
            "afternoonOpen": working_hours.get("afternoonOpen"),
            "afternoonClose": working_hours.get("afternoonClose"),
        }
        return bool(_periods_for_entry(entry))

    days = working_hours.get("days")
    if not days:
        return False
    return any(_periods_for_entry(day) for day in days if isinstance(day, dict))


def normalize_working_hours(data):
    if not isinstance(data, dict):
        raise ValueError("invalid_working_hours")
    mode = data.get("mode", "weekly")
    if mode not in ("weekly", "same_every_day"):
        raise ValueError("invalid_mode")
    schedule_type = _schedule_type(data)

    if mode == "same_every_day":
        template = {
            "isClosed": False,
            "scheduleType": schedule_type,
            "openTime": data.get("openTime"),
            "closeTime": data.get("closeTime"),
            "morningOpen": data.get("morningOpen"),
            "morningClose": data.get("morningClose"),
            "afternoonOpen": data.get("afternoonOpen"),
            "afternoonClose": data.get("afternoonClose"),
        }
        days = [
            _normalize_day_entry(day_key, day_label, template, schedule_type)
            for day_key, day_label in DAY_ORDER
        ]
        payload = {
            "mode": "same_every_day",
            "scheduleType": schedule_type,
            "timezone": "Asia/Tehran",
            "days": days,
        }
        if schedule_type == SCHEDULE_SPLIT:
            payload.update(
                {
                    "morningOpen": days[0]["morningOpen"],
                    "morningClose": days[0]["morningClose"],
                    "afternoonOpen": days[0]["afternoonOpen"],
                    "afternoonClose": days[0]["afternoonClose"],
                }
            )
        else:
            payload.update(
                {
                    "openTime": days[0]["openTime"],
                    "closeTime": days[0]["closeTime"],
                }
            )
        return payload

    days_input = data.get("days", [])
    if not isinstance(days_input, list):
        raise ValueError("invalid_days")
    days = []
    for day_key, day_label in DAY_ORDER:
        entry = next(
            (
                item
                for item in days_input
                if isinstance(item, dict) and item.get("day") == day_key
            ),
            None,
        )
        if entry is not None:
            days.append(_normalize_day_entry(day_key, day_label, entry, schedule_type))
        else:
            days.append(
                _normalize_day_entry(
                    day_key, day_label, {"isClosed": True}, schedule_type
                )
            )
    return {
        "mode": "weekly",
        "scheduleType": schedule_type,
        "timezone": "Asia/Tehran",
        "days": days,
    }


def _parse_time(value):
    if not value:
        return None
    parts = str(value).split(":")
    if len(parts) != 2:
        return None
    try:
        return int(parts[0]), int(parts[1])
    except ValueError:
        return None


def _is_open_in_period(now_minutes, open_time, close_time):
    open_parts = _parse_time(open_time)
    close_parts = _parse_time(close_time)
    if not open_parts or not close_parts:
        return False
    open_minutes = open_parts[0] * 60 + open_parts[1]
    close_minutes = close_parts[0] * 60 + close_parts[1]
    if close_minutes <= open_minutes:
        return now_minutes >= open_minutes or now_minutes < close_minutes
    return open_minutes <= now_minutes < close_minutes


def is_open_now(working_hours, now=None):
    if not has_working_hours(working_hours):
        return False
    normalized = normalize_working_hours(working_hours)
    if now is None:
        now = datetime.now(TEHRAN_TZ)
    elif now.tzinfo is None:
        now = now.replace(tzinfo=TEHRAN_TZ)
    else:
        now = now.astimezone(TEHRAN_TZ)
    today = _WEEKDAY_TO_DAY.get(now.weekday())
    day_entry = next((d for d in normalized["days"] if d["day"] == today), None)
    if not day_entry:
        return False
    now_minutes = now.hour * 60 + now.minute
    return any(
        _is_open_in_period(now_minutes, open_time, close_time)
        for open_time, close_time in _periods_for_entry(day_entry)
    )


def _format_periods(entry):
    periods = _periods_for_entry(entry)
    if not periods:
        return ""
    return " و ".join(f"{open_time} تا {close_time}" for open_time, close_time in periods)


def hours_summary(working_hours):
    if not has_working_hours(working_hours):
        return ""
    normalized = normalize_working_hours(working_hours)
    if normalized.get("mode") == "same_every_day":
        periods = _format_periods(normalized["days"][0])
        return f"هر روز {periods}" if periods else ""

    open_days = [d for d in normalized["days"] if _periods_for_entry(d)]
    if not open_days:
        return ""
    first_periods = _format_periods(open_days[0])
    if len(open_days) == 7 and len({_format_periods(d) for d in open_days}) == 1:
        return f"هر روز {first_periods}"
    first = open_days[0]
    last = open_days[-1]
    return f'{first["dayLabel"]} تا {last["dayLabel"]} {first_periods}'

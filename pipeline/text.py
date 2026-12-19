"""Pure text and date helpers shared by every stage."""
from __future__ import annotations

import re
import unicodedata
from datetime import date, datetime

_NON_ALNUM = re.compile(r"[^A-Z0-9]+")
_DATETIME_FORMATS = ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d")


def strip_accents(value: str) -> str:
    """Remove diacritics (Á→A, Ñ→N, Ü→U) keeping the base characters."""
    decomposed = unicodedata.normalize("NFKD", value)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def normalize_key(value: str) -> str:
    """Comparison key: no accents, uppercase, punctuation collapsed to single spaces."""
    return _NON_ALNUM.sub(" ", strip_accents(value).upper()).strip()


def compact_key(value: str) -> str:
    """Like `normalize_key` but with no separators at all ("C.A.B.A." → "CABA")."""
    return normalize_key(value).replace(" ", "")


def slugify(value: str) -> str:
    """Lowercase hyphenated identifier derived from `normalize_key`."""
    return normalize_key(value).lower().replace(" ", "-")


def parse_datetime(value: str) -> datetime | None:
    """Parse any timestamp layout seen in the CKAN files; empty string → None."""
    if not value:
        return None
    for fmt in _DATETIME_FORMATS:
        try:
            return datetime.strptime(value, fmt)
        except ValueError:
            continue
    raise ValueError(f"unrecognized date/time value: {value!r}")


def iso_date(value: str) -> str:
    """Return the ISO date (YYYY-MM-DD) of a raw timestamp, or "" when empty."""
    parsed = parse_datetime(value)
    return parsed.date().isoformat() if parsed else ""


def iso_datetime(value: str) -> str:
    """Return the ISO timestamp (YYYY-MM-DDTHH:MM:SS) of a raw value, or ""."""
    parsed = parse_datetime(value)
    return parsed.isoformat(timespec="seconds") if parsed else ""


def has_time_component(value: str) -> bool:
    """True when a raw timestamp carries a non-midnight time of day."""
    parsed = parse_datetime(value)
    return bool(parsed) and parsed.time() != datetime.min.time()


def to_date(value: str) -> date:
    """Parse an ISO date string produced by this pipeline."""
    return date.fromisoformat(value)

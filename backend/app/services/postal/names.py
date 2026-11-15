"""Matching keys for office and locality names (English, Sinhala, Tamil).

``name_key`` is deliberately conservative (the importer uses the same rule): case, spaces, punctuation and
doubled letters are ignored, nothing else. Looser comparisons (``similarity``) only ever produce candidates.
"""
from __future__ import annotations

import re
import unicodedata
from difflib import SequenceMatcher

# Words that describe a place rather than name it. Used for the "core" comparison, which only yields
# candidates - "Vidyala Junction" must never become "Vidyala" post office automatically.
GENERIC = {"junction", "jn", "jct", "handiya", "town", "post", "office", "po", "spo", "sub", "road", "rd",
           "mawatha", "bazaar", "bazzar", "city", "north", "south", "east", "west", "new", "old", "upper", "lower"}


def _fold(text: str) -> str:
    text = unicodedata.normalize("NFC", text or "").replace("‍", "").replace("‌", "")
    return text.lower()


def name_key(text: str) -> str:
    """'MULLERIYAWA NEW TOWN' == 'Mulleriyawa New-Town' == 'mulleriyawanewtown'. Sinhala/Tamil kept as letters."""
    folded = _fold(text)
    kept = "".join(ch for ch in folded if ch.isalnum() or unicodedata.category(ch) in ("Mn", "Mc"))
    return re.sub(r"([a-z])\1+", r"\1", kept)


def core_key(text: str) -> str:
    words = [w for w in re.split(r"[\s,./()-]+", _fold(text)) if w and w not in GENERIC]
    return name_key(" ".join(words))


def similarity(a: str, b: str) -> float:
    ka, kb = name_key(a), name_key(b)
    if not ka or not kb:
        return 0.0
    return SequenceMatcher(None, ka, kb).ratio()


def normalize_postcode(value: str) -> tuple[str, str | None]:
    """('10640', None) or ('', problem). Postcodes are strings: '00100' keeps its zeros."""
    raw = (value or "").strip()
    if not raw:
        return "", None
    digits = re.sub(r"\s", "", raw)
    if re.fullmatch(r"\d{5}", digits):
        return digits, None
    if re.fullmatch(r"\d{3,4}", digits):
        return "", f"postcode '{raw}' has {len(digits)} digits; Sri Lankan postcodes have 5 (leading zeros count)"
    return "", f"postcode '{raw}' is not a 5-digit postcode"

"""Normalize free-text 311 addresses to the key shape used by the MAI."""
import re
from typing import NamedTuple


class AddressKey(NamedTuple):
    house: int
    dir: str  # "" when the street has no direction
    street: str
    sttype: str | None


# Spelling -> MAI STTYPE code. MAI distinct codes: ST AV PL DR RD BL CT PK LA CR WA TR (+ none).
STREET_TYPES = {
    "ST": "ST", "STREET": "ST", "AV": "AV", "AVE": "AV", "AVENUE": "AV",
    "PL": "PL", "PLACE": "PL", "DR": "DR", "DRIVE": "DR", "RD": "RD", "ROAD": "RD",
    "BL": "BL", "BLVD": "BL", "BOULEVARD": "BL", "CT": "CT", "COURT": "CT",
    "PK": "PK", "PKWY": "PK", "PARKWAY": "PK", "LA": "LA", "LN": "LA", "LANE": "LA",
    "CR": "CR", "CIR": "CR", "CIRCLE": "CR", "WA": "WA", "WAY": "WA",
    "TR": "TR", "TER": "TR", "TERR": "TR", "TERRACE": "TR",
}
ORDINALS = {
    "FIRST": "1ST", "SECOND": "2ND", "THIRD": "3RD", "FOURTH": "4TH", "FIFTH": "5TH",
    "SIXTH": "6TH", "SEVENTH": "7TH", "EIGHTH": "8TH", "NINTH": "9TH", "TENTH": "10TH",
}
DIRS = {"N", "S", "E", "W"}

_HOUSE = re.compile(r"^(\d+)(?:-\d+|-?[A-Z])?$")  # 2400-2410, 4702A, 2005-A
_UNIT = re.compile(r"\s(?:#\S+|(?:APT|UNIT)\s+\S+)", re.IGNORECASE)
_INTERSECTION = re.compile(r"&|\sAND\s")


def normalize_address(raw: str | None) -> AddressKey | None:
    if not raw:
        return None
    s = " " + raw.upper().split(",")[0].strip() + " "
    if _INTERSECTION.search(s):
        return None
    s = _UNIT.sub("", s).replace(".", "")
    tokens = s.split()
    if len(tokens) < 2:
        return None
    m = _HOUSE.match(tokens[0])
    if not m:
        return None
    rest = tokens[1:]
    # house-number suffix ("1146 A W ATKINSON", "717 ADJ W HOLT"): letter or ADJ before a direction
    if len(rest) >= 3 and rest[1] in DIRS and (rest[0] == "ADJ" or (len(rest[0]) == 1 and rest[0] not in DIRS)):
        rest = rest[1:]
    direction = ""
    if rest[0] in DIRS and len(rest) >= 2:
        direction, rest = rest[0], rest[1:]
    sttype = None
    if len(rest) >= 2 and rest[-1] in STREET_TYPES:
        sttype, rest = STREET_TYPES[rest[-1]], rest[:-1]
    if not rest:
        return None
    rest = [ORDINALS.get(t, t) for t in rest]
    return AddressKey(int(m.group(1)), direction, " ".join(rest), sttype)


def block_label(key: AddressKey) -> str:
    parts = [str(key.house // 100 * 100), key.dir, key.street, key.sttype or ""]
    return " ".join(p for p in parts if p)

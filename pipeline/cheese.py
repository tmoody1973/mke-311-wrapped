"""Assign each neighborhood a cheese from what it over-reports relative to the city mix.

Rules, in priority order: construction requests over-reported (>= CURDS_MIN_REQUESTS and
>= CURDS_MIN_OVERINDEX x the city share) -> fresh_curds; top per-1k volume -> sharp_cheddar;
highest category over-index (count >= CATEGORY_FLOOR) -> that category's cheese; else largest category;
zero requests -> colby. Deterministic: ties break on count, then name.
"""
import math
from bisect import bisect_left
from collections import Counter

CATEGORY_FLOOR = 25
CHEDDAR_TOP_FRACTION = 0.10
CURDS_MIN_REQUESTS = 10
CURDS_MIN_OVERINDEX = 1.5  # decision 019: 311 construction requests, not permits
MAX_CHEESE_SHARE = 0.30
NOTE_FLOOR = 10
NOTE_COUNT = 3
CHEESE_BY_CATEGORY = {"pothole": "swiss", "sanitation": "limburger", "lighting": "smoked_gouda",
                      "yard": "colby", "property": "brick"}


def _percentiles(values: list[float]) -> list[float]:
    """Fraction of values strictly lower, over (n - 1); ties share a rank; always in [0, 1]."""
    s = sorted(values)
    n = len(s)
    return [bisect_left(s, v) / (n - 1) if n > 1 else 0.0 for v in values]


def _cheddar_slugs(hoods: list[dict]) -> set[str]:
    resid = sorted((h for h in hoods if not h["nonResidential"]), key=lambda h: (-h["per1k"], h["slug"]))
    return {h["slug"] for h in resid[:math.ceil(CHEDDAR_TOP_FRACTION * len(resid))]}


def _curds_slugs(hoods: list[dict]) -> set[str]:
    total = sum(h["requests"] for h in hoods)
    cons = sum(h["constructionRequests"] for h in hoods)
    if not cons:
        return set()
    floor = CURDS_MIN_OVERINDEX * cons / total
    return {h["slug"] for h in hoods
            if h["constructionRequests"] >= CURDS_MIN_REQUESTS and h["constructionRequests"] / h["requests"] >= floor}


def _by_category(h: dict, city_cats: dict, city_total: int) -> tuple[str, str]:
    """(category, reason) for rules 3-5; category may be 'colby' directly for quiet."""
    total = h["requests"]
    if total == 0:
        return "yard", "quiet"
    cc = h["categoryCounts"]
    eligible = [c for c in CHEESE_BY_CATEGORY if cc[c] >= CATEGORY_FLOOR and city_cats.get(c, 0) > 0]
    if eligible:
        oi = lambda c: (cc[c] / total) / (city_cats[c] / city_total)
        return max(eligible, key=lambda c: (oi(c), cc[c], -list(CHEESE_BY_CATEGORY).index(c))), "overindex"
    return max(CHEESE_BY_CATEGORY, key=lambda c: (cc[c], -list(CHEESE_BY_CATEGORY).index(c))), "largest"


def _tasting_notes(titles: dict[str, int], total: int, city_titles: Counter, city_total: int, categories) -> list[dict]:
    scored = []
    for title, n in titles.items():
        cat = categories.get(title)
        if n < NOTE_FLOOR or not cat or not cat.note_en:
            continue
        scored.append((-(n / total) / (city_titles[title] / city_total), -n, title, cat))
    return [{"en": c.note_en, "es": c.note_es or c.note_en} for *_, c in sorted(scored, key=lambda t: t[:3])[:NOTE_COUNT]]


def assign_cheeses(hoods: list[dict], city_category_counts: dict, title_counts: dict[str, dict[str, int]],
                   categories) -> dict[str, dict]:
    """slug -> cheese object (type, reason, tastingNotes, rarity, shape)."""
    city_total = sum(city_category_counts.values())
    city_titles = Counter()
    for t in title_counts.values():
        city_titles.update(t)
    cheddar = _cheddar_slugs(hoods)
    curds = _curds_slugs(hoods)

    picks = {}
    for h in hoods:
        if h["slug"] in curds:
            picks[h["slug"]] = ("fresh_curds", "construction")
        elif h["slug"] in cheddar:
            picks[h["slug"]] = ("sharp_cheddar", "volume")
        else:
            cat, reason = _by_category(h, city_category_counts, city_total)
            picks[h["slug"]] = ("colby" if reason == "quiet" else CHEESE_BY_CATEGORY[cat], reason)
    rarity = Counter(t for t, _ in picks.values())

    p_pothole = _percentiles([h["categoryCounts"]["pothole"] for h in hoods])
    p_light = _percentiles([h["categoryCounts"]["lighting"] / h["requests"] if h["requests"] else 0.0 for h in hoods])
    p_volume = _percentiles([h["requests"] if h["per1k"] is None else h["per1k"] for h in hoods])
    out = {}
    for h, pp, pl, pv in zip(hoods, p_pothole, p_light, p_volume):
        kind, reason = picks[h["slug"]]
        notes = _tasting_notes(title_counts.get(h["slug"], {}), h["requests"], city_titles, city_total, categories) if h["requests"] else []
        out[h["slug"]] = {"type": kind, "reason": reason, "tastingNotes": notes, "rarity": rarity[kind],
                          "shape": {"holes": round(3 + 57 * pp), "rindDarkness": pl, "age": pv}}
    return out

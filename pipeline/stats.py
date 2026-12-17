"""City and neighborhood stats from the enriched `requests` table.

Only real requests (excluded_reason IS NULL) are counted, except `excluded` and `infoOnlyTop`.
Never reads taxkey or owner fields.
"""
import statistics
from datetime import date, timedelta
from pathlib import Path

import duckdb
import pandas as pd

from pipeline.categories import CATEGORIES, load_categories
from pipeline.enrich import PERIOD_START, EnrichReport

# The 311 request types about building work: Fresh Curds' signal (decision 019).
CONSTRUCTION_TITLES = ("Construction Concerns", "Work Being Done Without Permit, Private Property",
                       "Special Pickup: Construction Material, Less Than 2 Cubic Yards")
POP_FLOOR = 500  # below this a neighborhood is nonResidential (no per-1k rate)
TOP_N = 5
# The city's published request volume steps up ~20x from this date (a data-publishing change, not
# a real surge), so busiest/quietest day are only meaningful from here on. `daily` stays full.
TIMELINE_START = "2026-09-21"  # not Aug 24: that was a one-day spike (fixed 2026-12-16)
# Brewers' 2026 World Series home/away dates and the parade (ESPN, MLB.com, The Guardian). Shown as a
# coincidence with request volume, never as a cause.
WORLD_SERIES_GAMES = ("2026-10-23", "2026-10-24", "2026-10-26", "2026-10-27", "2026-10-28")
PARADE_DATE = "2026-10-30"
# Award id, request titles counted (exact match). Winners are residential neighborhoods only.
AWARDS = (("most-artistic", ("Graffiti",)),
          ("park-anywhere", ("Parking on Unapproved Surface, Private Property",)),
          ("rat-pack", ("Rats or Rat Harborage",)))
AWARD_MIN = 5  # a winner with fewer requests than this is dropped
_REAL = "excluded_reason is null"
_DEFAULT_CATS = Path(__file__).parents[1] / "data" / "request_categories.csv"


def _top(con, where: str, col: str, n: int = TOP_N) -> list[tuple]:
    return con.execute(
        f"select {col}, count(*) c from requests where {where} group by 1 order by c desc, 1 limit {n}"
    ).fetchall()


def _world_series(by_day: dict[date, int], first: date, end: date, games: tuple, parade: str) -> dict:
    """Game-day volume vs. the median for the same weekdays, over [first, end] without game/parade days."""
    skip = {date.fromisoformat(g) for g in (*games, parade)}
    span = [first + timedelta(i) for i in range((end - first).days + 1)]
    by_wd: dict[int, list[int]] = {}
    for d in span:
        if d not in skip:
            by_wd.setdefault(d.weekday(), []).append(by_day.get(d, 0))
    typical = lambda d: statistics.median(by_wd[d.weekday()]) if by_wd.get(d.weekday()) else 0
    played = [date.fromisoformat(g) for g in games if first <= date.fromisoformat(g) <= end]
    p = date.fromisoformat(parade)
    got = sum(by_day.get(d, 0) for d in played)
    exp = sum(typical(d) for d in played)
    return {"games": [d.isoformat() for d in played], "gameDays": got, "expected": round(exp),
            "change": (got - exp) / exp if exp else 0.0,
            "parade": {"date": parade, "count": by_day.get(p, 0), "expected": round(typical(p))}}


def award_winners(con: duckdb.DuckDBPyConnection, populations: pd.DataFrame, hoods) -> list[dict]:
    """One winner per award: most requests among residential neighborhoods, ties to fewer residents."""
    pop = dict(zip(populations["slug"], populations["population"]))
    names = dict(zip(hoods["slug"], hoods["name"]))
    out = []
    for aid, titles in AWARDS:
        rows = con.execute(f"select slug, count(*) from requests where {_REAL} and slug is not null "
                           f"and title in ({','.join('?' * len(titles))}) group by 1", list(titles)).fetchall()
        cand = [(-n, int(pop.get(s, 0)), s) for s, n in rows if s in names and pop.get(s, 0) >= POP_FLOOR]
        best = min(cand, default=None)
        if best and -best[0] >= AWARD_MIN:
            n, _, s = best
            out.append({"id": aid, "slug": s, "name": names[s], "count": -n})
    return out

def city_stats(con: duckdb.DuckDBPyConnection, report: EnrichReport, timeline_start: str = TIMELINE_START,
               games: tuple = WORLD_SERIES_GAMES, parade: str = PARADE_DATE) -> dict:
    """`report` splits unplaced rows into nullAddress/unlocated (the table can't) and supplies matchRate."""
    end = con.execute("select max(date) from requests").fetchone()[0]
    start = date.fromisoformat(PERIOD_START)
    counts = dict(con.execute(f"select date, count(*) from requests where {_REAL} group by 1").fetchall())
    days = [start + timedelta(d) for d in range((end - start).days + 1)]
    daily = [counts.get(d, 0) for d in days]
    first = max(0, (date.fromisoformat(timeline_start) - start).days)
    first = first if first < len(daily) else 0  # period ends before the timeline starts: use it all
    tail = daily[first:]
    hi = first + tail.index(max(tail))  # index() = earliest on ties
    lo = first + tail.index(min(tail))
    by_day = dict(zip(days, daily))
    since = days[first]  # pace and "typical" days only count the stable stretch
    wk = [n for d, n in zip(days[first:], tail) if d.weekday() < 5]
    we = [n for d, n in zip(days[first:], tail) if d.weekday() >= 5]
    n_reason = dict(con.execute(
        "select excluded_reason, count(*) from requests where excluded_reason is not null group by 1").fetchall())
    n_unplaced = con.execute(f"select count(*) from requests where {_REAL} and slug is null").fetchone()[0]
    n_unloc = report.unlocated
    n_null = n_unplaced - n_unloc
    return {
        "period": {"start": start.isoformat(), "end": end.isoformat()},
        "total": sum(daily),
        "avgPerDay": sum(daily) / len(daily),
        "busiestDay": {"date": days[hi].isoformat(), "count": daily[hi]},
        "quietestDay": {"date": days[lo].isoformat(), "count": daily[lo]},
        "daily": daily,
        "topRequests": [{"title": t, "count": c} for t, c in _top(con, _REAL, "title")],
        "pace": {"perDay": sum(tail) / len(tail), "weekdayPerDay": sum(wk) / len(wk) if wk else 0.0,
                 "weekendPerDay": sum(we) / len(we) if we else 0.0},
        "worldSeries": _world_series(by_day, since, days[-1], games, parade),
        "timeline": {"start": timeline_start, "reason": "publishing_change"},
        "excluded": {"infoOnly": n_reason.get("info_only", 0),
                     "internalTransfer": n_reason.get("internal_transfer", 0),
                     "nullAddress": n_null, "unlocated": n_unloc},
        "matchRate": report.match_rate,
        "infoOnlyTop": [{"title": t, "count": c} for t, c in _top(con, "excluded_reason = 'info_only'", "title")],
    }


def neighborhood_stats(con: duckdb.DuckDBPyConnection, populations: pd.DataFrame, hoods,
                       categories_path: Path = _DEFAULT_CATS) -> list[dict]:
    """One dict per neighborhood in `hoods` (needs slug, name). Slugs missing from `populations` have population 0."""
    pop = dict(zip(populations["slug"], populations["population"]))
    dept_es = {c.department: c.department_es for c in load_categories(categories_path).values()}
    total = con.execute(f"select count(*) from requests where {_REAL}").fetchone()[0]
    located = f"{_REAL} and slug is not null"

    def by_slug(sql: str, params: list | None = None) -> dict[str, list[tuple]]:
        out: dict[str, list[tuple]] = {}
        for slug, *rest in con.execute(sql, params).fetchall():
            out.setdefault(slug, []).append(tuple(rest))
        return out

    reqs = {s: c[0][0] for s, c in by_slug(f"select slug, count(*) from requests where {located} group by 1").items()}
    types = by_slug(f"select slug, title, count(*) c from requests where {located} group by 1,2 order by c desc, 2")
    depts = by_slug(f"select slug, department, count(*) c from requests where {located} group by 1,2 order by c desc, 2")
    cats = by_slug(f"select slug, category, count(*) from requests where {located} group by 1,2")
    months = by_slug(f"select slug, strftime(date, '%Y-%m') m, count(*) c from requests where {located} group by 1,2 order by c desc, 2")
    cons = {s: c[0][0] for s, c in by_slug(f"select slug, count(*) from requests where {located} and title in ? group by 1",
                                            [list(CONSTRUCTION_TITLES)]).items()}

    rows = [{"slug": s, "name": n, "population": int(pop.get(s, 0)), "requests": reqs.get(s, 0)}
            for s, n in zip(hoods["slug"], hoods["name"])]
    for r in rows:
        r["nonResidential"] = r["population"] < POP_FLOOR
        r["per1k"] = None if r["nonResidential"] else r["requests"] / r["population"] * 1000
    rank_total = {r["slug"]: i for i, r in enumerate(sorted(rows, key=lambda r: (-r["requests"], r["slug"])), 1)}
    resid = sorted((r for r in rows if not r["nonResidential"]), key=lambda r: (-r["per1k"], r["slug"]))
    rank_per1k = {r["slug"]: i for i, r in enumerate(resid, 1)}

    for r in rows:
        s = r["slug"]
        cc = dict(cats.get(s, []))
        r.update({
            "rankPer1k": rank_per1k.get(s),
            "rankTotal": rank_total[s],
            "rankOf": len(rows),
            "shareOfCity": r["requests"] / total if total else 0.0,
            "busiestMonth": months[s][0][0] if s in months else None,
            "topRequests": [{"title": t, "count": c} for t, c in types.get(s, [])[:TOP_N]],
            "topDepartments": [{"name": d, "nameEs": dept_es.get(d, d), "count": c} for d, c in depts.get(s, [])[:TOP_N]],
            "categoryCounts": {k: cc.get(k, 0) for k in CATEGORIES},
            "constructionRequests": cons.get(s, 0),
        })
    return rows

"""City and neighborhood stats from the enriched `requests` / `permits_new` tables.

Only real requests (excluded_reason IS NULL) are counted, except `excluded` and `infoOnlyTop`.
Never reads taxkey or owner fields.
"""
from datetime import date, timedelta
from pathlib import Path

import duckdb
import pandas as pd

from pipeline.categories import CATEGORIES, load_categories
from pipeline.enrich import PERIOD_START, EnrichReport

POP_FLOOR = 500  # below this a neighborhood is nonResidential (no per-1k rate)
TOP_N = 5
# The city's published request volume steps up ~20x from this date (a data-publishing change, not
# a real surge), so busiest/quietest day are only meaningful from here on. `daily` stays full.
TIMELINE_START = "2026-09-21"  # not Aug 24: that was a one-day spike (fixed 2026-12-16)
_REAL = "excluded_reason is null"
_DEFAULT_CATS = Path(__file__).parents[1] / "data" / "request_categories.csv"


def _top(con, where: str, col: str, n: int = TOP_N) -> list[tuple]:
    return con.execute(
        f"select {col}, count(*) c from requests where {where} group by 1 order by c desc, 1 limit {n}"
    ).fetchall()


def city_stats(con: duckdb.DuckDBPyConnection, report: EnrichReport, timeline_start: str = TIMELINE_START) -> dict:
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

    def by_slug(sql: str) -> dict[str, list[tuple]]:
        out: dict[str, list[tuple]] = {}
        for slug, *rest in con.execute(sql).fetchall():
            out.setdefault(slug, []).append(tuple(rest))
        return out

    reqs = {s: c[0][0] for s, c in by_slug(f"select slug, count(*) from requests where {located} group by 1").items()}
    types = by_slug(f"select slug, title, count(*) c from requests where {located} group by 1,2 order by c desc, 2")
    depts = by_slug(f"select slug, department, count(*) c from requests where {located} group by 1,2 order by c desc, 2")
    cats = by_slug(f"select slug, category, count(*) from requests where {located} group by 1,2")
    months = by_slug(f"select slug, strftime(date, '%Y-%m') m, count(*) c from requests where {located} group by 1,2 order by c desc, 2")
    permits = {s: c[0][0] for s, c in by_slug("select slug, count(*) from permits_new group by 1").items()}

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
            "newConstructionPermits": permits.get(s, 0),
        })
    return rows

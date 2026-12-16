from datetime import date

import duckdb
import pandas as pd

from pipeline.enrich import EnrichReport
from pipeline.stats import POP_FLOOR, city_stats, neighborhood_stats

HOODS = pd.DataFrame({"slug": ["a", "b", "park"], "name": ["A", "B", "Park"]})
REP = EnrichReport(9, 2, 1, 1, 1, 4, 0.8)
POPS = pd.DataFrame({"slug": ["a", "b"], "population": [1000, 100]})  # park omitted (zero pop)


def _con():
    con = duckdb.connect()
    # id, date, title, category, department, reason, slug, block
    rows = [
        (1, date(2026, 1, 1), "Pothole", "pothole", "DPW", None, "a", "1 N A ST"),
        (2, date(2026, 1, 3), "Pothole", "pothole", "DPW", None, "a", "1 N A ST"),
        (3, date(2026, 1, 3), "Garbage", "sanitation", "Sanitation", None, "a", "2 N A ST"),
        (4, date(2026, 1, 3), "Pothole", "pothole", "DPW", None, "b", "3 N B ST"),
        (5, date(2026, 1, 4), "INFO ONLY Q", "other", "Other", "info_only", None, None),
        (6, date(2026, 1, 4), "INFO ONLY Q", "other", "Other", "info_only", None, None),
        (7, date(2026, 1, 4), "X Internal Transfer", "other", "Other", "internal_transfer", None, None),
        (8, date(2026, 1, 4), "Pothole", "pothole", "DPW", None, None, None),  # null address
        (9, date(2026, 1, 4), "Pothole", "pothole", "DPW", None, None, "9 N Z ST"),  # unlocated
    ]
    df = pd.DataFrame(rows, columns=["id", "date", "title", "category", "department", "excluded_reason", "slug", "block"])
    con.execute("create table requests as select * from df")
    pdf = pd.DataFrame({"slug": ["a"], "date": [date(2026, 2, 1)]})
    con.execute("create table permits_new as select * from pdf")
    return con


def _by_slug():
    return {r["slug"]: r for r in neighborhood_stats(_con(), POPS, HOODS)}


def test_zero_population_per1k_none():
    p = _by_slug()["park"]
    assert (p["population"], p["nonResidential"], p["per1k"], p["rankPer1k"]) == (0, True, None, None)


def test_nonresidential_excluded_from_per1k_rank():
    s = _by_slug()
    assert POP_FLOOR > 100 and s["b"]["nonResidential"] and s["b"]["per1k"] is None
    assert s["a"]["rankPer1k"] == 1 and s["a"]["per1k"] == 3.0 * 1  # 3 requests / 1000 * 1000
    assert s["b"]["rankTotal"] == 2 and s["park"]["rankTotal"] == 3 and s["a"]["rankOf"] == 3


def test_busiest_and_quietest_day():
    c = city_stats(_con(), REP, timeline_start="2026-01-01")
    assert c["busiestDay"] == {"date": "2026-01-03", "count": 3}
    assert c["quietestDay"] == {"date": "2026-01-02", "count": 0}  # first zero day wins the tie


def test_busiest_quietest_only_from_timeline_start():
    c = city_stats(_con(), REP, timeline_start="2026-01-04")  # skips the 3-request day
    assert c["busiestDay"] == {"date": "2026-01-04", "count": 2} and c["quietestDay"] == c["busiestDay"]
    assert c["daily"] == [1, 0, 3, 2] and c["timeline"] == {"start": "2026-01-04", "reason": "publishing_change"}


def test_daily_length_matches_period():
    c = city_stats(_con(), REP)
    assert c["period"] == {"start": "2026-01-01", "end": "2026-01-04"}
    assert c["daily"] == [1, 0, 3, 2] and c["total"] == 6 and c["avgPerDay"] == 1.5


def test_top_requests_exclude_info_only():
    con = _con()
    a = neighborhood_stats(con, POPS, HOODS)[0]
    assert a["topRequests"] == [{"title": "Pothole", "count": 2}, {"title": "Garbage", "count": 1}]
    c = city_stats(con, REP)
    assert c["infoOnlyTop"] == [{"title": "INFO ONLY Q", "count": 2}]
    assert c["matchRate"] == 0.8
    assert c["excluded"] == {"infoOnly": 2, "internalTransfer": 1, "nullAddress": 1, "unlocated": 1}


def test_neighborhood_detail_fields():
    a = _by_slug()["a"]
    assert a["shareOfCity"] == 0.5 and a["busiestMonth"] == "2026-01" and a["newConstructionPermits"] == 1
    assert a["categoryCounts"] == {"pothole": 2, "sanitation": 1, "lighting": 0, "yard": 0, "property": 0, "other": 0}
    assert a["topDepartments"][0] == {"name": "DPW", "nameEs": "DPW", "count": 2}
    assert _by_slug()["park"]["busiestMonth"] is None

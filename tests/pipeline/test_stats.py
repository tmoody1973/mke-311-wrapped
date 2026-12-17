from datetime import date, timedelta

import duckdb
import pandas as pd
import pytest

from pipeline.enrich import EnrichReport
from pipeline.stats import POP_FLOOR, award_winners, city_stats, neighborhood_stats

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
    assert a["shareOfCity"] == 0.5 and a["busiestMonth"] == "2026-01" and a["constructionRequests"] == 0
    assert a["categoryCounts"] == {"pothole": 2, "sanitation": 1, "lighting": 0, "yard": 0, "property": 0, "other": 0}
    assert a["topDepartments"][0] == {"name": "DPW", "nameEs": "DPW", "count": 2}
    assert _by_slug()["park"]["busiestMonth"] is None


def test_construction_requests_count_only_construction_titles():
    con = _con()
    con.execute("insert into requests values (10, '2026-01-04', 'Construction Concerns', 'property', 'DNS', null, 'b', '3 N B ST')")
    s = {r["slug"]: r for r in neighborhood_stats(con, POPS, HOODS)}
    assert (s["a"]["constructionRequests"], s["b"]["constructionRequests"]) == (0, 1)


def _table(rows):
    """rows: (date, title, slug, reason) -> a `requests` table."""
    con = duckdb.connect()
    df = pd.DataFrame([(i, d, t, "other", "Other", r, sl, None) for i, (d, t, sl, r) in enumerate(rows)],
                      columns=["id", "date", "title", "category", "department", "excluded_reason", "slug", "block"])
    con.execute("create table requests as select * from df")
    return con


def test_city_top_requests_counts_real_only():
    rows = [(date(2026, 1, 1), "B", "a", None)] * 2 + [(date(2026, 1, 1), "A", "a", None)] * 2 \
        + [(date(2026, 1, 1), "C", "a", None)] + [(date(2026, 1, 1), "Info", "a", "info_only")] * 9 \
        + [(date(2026, 1, 1), "Xfer", "a", "internal_transfer")] * 9
    c = city_stats(_table(rows), REP)
    assert c["topRequests"] == [{"title": "A", "count": 2}, {"title": "B", "count": 2}, {"title": "C", "count": 1}]


def test_pace_splits_weekdays():
    rows = []
    for d in range(14):  # Mon 2026-09-21 .. Sun 2026-10-04
        day = date(2026, 9, 21) + timedelta(d)
        rows += [(day, "X", "a", None)] * (10 if day.weekday() < 5 else 2)
    pace = city_stats(_table(rows), REP)["pace"]
    assert pace["perDay"] == pytest.approx((10 * 10 + 4 * 2) / 14)
    assert (pace["weekdayPerDay"], pace["weekendPerDay"]) == (10, 2)


def test_world_series_expected_uses_same_weekday_median_excluding_games():
    counts = {date(2026, 10, 2): 10, date(2026, 10, 9): 10, date(2026, 10, 16): 12,
              date(2026, 10, 23): 8,  # game day
              date(2026, 10, 30): 5}  # parade day, also excluded from the median
    rows = [(d, "X", "a", None) for d, n in counts.items() for _ in range(n)]
    ws = city_stats(_table(rows), REP, games=("2026-10-23",), parade="2026-10-30")["worldSeries"]
    assert ws["games"] == ["2026-10-23"] and ws["gameDays"] == 8 and ws["expected"] == 10
    assert ws["change"] == pytest.approx(-0.2)
    assert ws["parade"] == {"date": "2026-10-30", "count": 5, "expected": 10}


def test_awards_drop_winner_under_5_and_break_ties_by_fewer_residents():
    hoods = pd.DataFrame({"slug": ["big", "small", "ind", "rats"], "name": ["Big", "Small", "Industrial", "Rats"]})
    pops = pd.DataFrame({"slug": ["big", "small", "ind", "rats"], "population": [5000, 800, 100, 900]})
    d = date(2026, 1, 1)
    rows = [(d, "Graffiti", "big", None)] * 6 + [(d, "Graffiti", "small", None)] * 6 \
        + [(d, "Graffiti", "ind", None)] * 50 + [(d, "Rats or Rat Harborage", "rats", None)] * 4
    awards = award_winners(_table(rows), pops, hoods)
    assert awards == [{"id": "most-artistic", "slug": "small", "name": "Small", "count": 6}]

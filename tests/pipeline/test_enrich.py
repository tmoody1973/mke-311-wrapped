from pathlib import Path

import duckdb
import geopandas as gpd
import pandas as pd

from pipeline.categories import load_categories
from pipeline.enrich import build_enriched
from pipeline.geo import CRS, load_neighborhoods

FIX = Path(__file__).parent / "fixtures"
CATS = Path(__file__).parents[2] / "data" / "request_categories.csv"


def _centroids():
    g = gpd.GeoSeries(gpd.points_from_xy([-87.945, -87.925, -87.943], [43.005, 43.005, 43.007]), crs="EPSG:4326").to_crs(CRS)
    return pd.DataFrame({"taxkey": ["0010000000", "0020000000", "0030000000"], "x": g.x, "y": g.y})


def _run():
    con = duckdb.connect()
    rep = build_enriched(con, FIX, load_neighborhoods(FIX / "two_hoods.geojson"), _centroids(), load_categories(CATS))
    return con, rep


def test_report_counts():
    _, rep = _run()
    assert (rep.total, rep.info_only, rep.internal_transfer, rep.null_address) == (8, 1, 2, 2)
    assert (rep.matched, rep.unlocated, rep.match_rate) == (3, 0, 1.0)


def test_type_fallback_match():
    con, _ = _run()
    # MAI row lacks STTYPE and its taxkey is unpadded ("20000000"): still matched, padded
    assert con.execute("select taxkey, slug from requests where id = 2").fetchone() == ("0020000000", "mckinley-park")


def test_point_is_jittered_not_centroid():
    con, _ = _run()
    x, y = con.execute("select x, y from requests where id = 1").fetchone()
    c = _centroids().iloc[0]
    d = ((x - c.x) ** 2 + (y - c.y) ** 2) ** 0.5
    assert 24.9 < d < 60.1


def test_no_owner_columns():
    con, _ = _run()
    cols = [r[0] for r in con.execute("describe requests").fetchall()]
    assert not any("OWNER" in c.upper() for c in cols)


def test_permits_new_construction_only():
    con, _ = _run()
    # R1 only: R2 is alteration, R3 before 2026, R4 after max 311 date (2026-03-07)
    assert con.execute("select slug, date from permits_new").fetchall() == [("a", pd.Timestamp("2026-02-01").date())]


def test_external_transfer_excluded():
    con, _ = _run()
    assert con.execute("select excluded_reason, taxkey from requests where id = 8").fetchone() == ("internal_transfer", None)

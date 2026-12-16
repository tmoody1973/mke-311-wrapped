import signal

import geopandas as gpd
import numpy as np
import pandas as pd
import pytest
from shapely.geometry import Polygon, box

from pipeline.buildings import (
    LEVEL_M, building_height, decode_buildings, emit_buildings, encode_buildings, join_parcel_stories,
    parse_other_tags, skyline, with_heights,
)
from pipeline.geo import CRS

MAP = {"origin": [400000, 4760000], "bounds": [0, 0, 4000, 3000]}
OX, OY = MAP["origin"]


def _sq(x, y, w, h=None):
    return box(OX + x, OY + y, OX + x + w, OY + y + (h or w))


HOODS = gpd.GeoDataFrame({"slug": ["a", "b"]}, geometry=[_sq(0, 0, 2000, 3000), _sq(2000, 0, 2000, 3000)], crs=CRS)


def test_height_priority_one_case_per_rule():
    assert building_height("yes", "45 ft", "9", 500, 4) == (pytest.approx(45 * 0.3048), "height")
    assert building_height("yes", None, "9", 500, 4) == (pytest.approx(9 * LEVEL_M), "levels")
    assert building_height("house", None, None, 120, 2) == (pytest.approx(2 * LEVEL_M + 1), "mprop")
    assert building_height("house", None, None, 120, None) == (6.0, "type")
    assert building_height("yes", None, None, 2000, None) == (10.0, "area")


def test_mprop_skipped_for_small_and_outbuildings():
    assert building_height("yes", None, None, 40, 3) == (3.0, "area")  # under 60 m2
    assert building_height("garage", None, None, 80, 3) == (3.0, "type")
    assert building_height("yes", "garbage", "x", 300, None) == (8.0, "area")  # bad tags fall through


def test_parse_other_tags():
    t = parse_other_tags('"height"=>"52","building:levels"=>"14","name"=>"A \\"B\\""')
    assert t["height"] == "52" and t["building:levels"] == "14"
    assert parse_other_tags(None) == {}


def _parcels():
    parcels = gpd.GeoDataFrame({"Taxkey": ["0010000000", "20000000", "0030000000"]},
                               geometry=[_sq(0, 0, 100), _sq(100, 0, 100), _sq(2100, 0, 100)], crs=CRS)
    stories = pd.DataFrame({"TAXKEY": ["0010000000", "0020000000"], "s": [3.0, 12.0]})
    return join_parcel_stories(parcels, stories)


def test_parcel_join_has_no_taxkey_column():
    p = _parcels()
    assert list(p.columns) == ["stories", "geometry"] and sorted(p["stories"]) == [3.0, 12.0]


def _bldgs():
    return gpd.GeoDataFrame({
        "building": ["house", "yes", "house", "yes", "yes"],
        "height": [None, None, None, "80", None],
        "levels": [None, None, None, None, None],
    }, geometry=[_sq(10, 10, 20), _sq(110, 10, 30), _sq(2150, 10, 15), _sq(2500, 500, 20), _sq(9000, 0, 20)], crs=CRS)


def test_centroid_in_parcel_stories_join_and_clip():
    b = with_heights(_bldgs(), _parcels(), HOODS)
    assert len(b) == 4  # the one outside both neighborhoods is clipped
    assert list(b["hood"]) == [0, 0, 1, 1]  # sorted by neighborhood
    assert list(b["rule"]) == ["mprop", "mprop", "type", "height"]
    assert b["h"].iloc[0] == pytest.approx(3 * LEVEL_M + 1) and b["h"].iloc[1] == pytest.approx(12 * LEVEL_M + 1)


def test_lod_filter():
    b = gpd.GeoDataFrame({"h": [6.0, 12.0, 8.0], "hood": [0, 0, 0]},
                         geometry=[_sq(0, 0, 10), _sq(20, 0, 10), _sq(40, 0, 25)], crs=CRS)  # 100, 100, 625 m2
    assert list(skyline(b)["h"]) == [12.0, 8.0]


def test_simplification_keeps_closed_rings_and_round_trips():
    # a square with many collinear points on each side and a near-duplicate vertex
    xs = np.linspace(0, 30, 31)
    ring = [(OX + 100 + x, OY + 100) for x in xs] + [(OX + 130, OY + 100 + x) for x in xs[1:]]
    ring += [(OX + 130 - x, OY + 130) for x in xs[1:]] + [(OX + 100, OY + 130 - x) for x in xs[1:-1]]
    b = gpd.GeoDataFrame({"h": [7.25], "hood": [1]}, geometry=[Polygon(ring)], crs=CRS)
    raw = encode_buildings(b, MAP, 0.75)
    [(h, hood, pts)] = decode_buildings(raw, MAP)
    assert (h, hood) == (pytest.approx(7.2, abs=0.05), 1)
    assert 3 <= len(pts) <= 5 and not np.allclose(pts[0], pts[-1])  # closing point implied, not stored
    assert Polygon(pts).is_valid and Polygon(pts).area == pytest.approx(900, rel=0.02)


def test_quantization_round_trip_within_half_meter():
    rng = np.random.default_rng(1)
    polys = [_sq(x, y, 15, 12) for x, y in rng.uniform(0, 2900, (50, 2))]
    b = gpd.GeoDataFrame({"h": [9.0] * 50, "hood": [0] * 50}, geometry=polys, crs=CRS)
    for (_, _, pts), poly in zip(decode_buildings(encode_buildings(b, MAP, 0.0), MAP), polys):
        want = np.asarray(poly.exterior.coords)[:-1] - [OX, OY]
        assert np.abs(pts - want).max() <= 0.5



def test_decode_past_64_kb():
    """numpy uint16 header math once wrapped the read offset at 65,536 bytes and looped forever."""
    signal.alarm(20)  # a regression hangs; this turns it into a failure (Unix only, as CI is)
    rng = np.random.default_rng(2)
    polys = [_sq(x, y, 15, 12) for x, y in rng.uniform(0, 2900, (5000, 2))]
    b = gpd.GeoDataFrame({"h": [9.0] * 5000, "hood": [0] * 5000}, geometry=polys, crs=CRS)
    raw = encode_buildings(b, MAP, 0.0)
    assert len(raw) > 65536
    try:
        assert len(decode_buildings(raw, MAP)) == 5000
    finally:
        signal.alarm(0)

def test_emit_files_hold_geometry_only(tmp_path):
    b = with_heights(_bldgs(), _parcels(), HOODS)
    counts = emit_buildings(tmp_path, b, MAP, ["a", "b"])
    assert counts["buildings"] == 4 and counts["skyline"] == 2 and counts["rules"]["mprop"] == 2
    files = sorted((tmp_path / "buildings").glob("*.bin"))
    assert [f.name for f in files] == ["a.bin", "b.bin", "city.bin"]
    for f in files:
        raw = f.read_bytes()
        assert not any(t in raw for t in (b"0010000000", b"20000000", b"0030000000", b"Taxkey", b"OWNER"))
        # exactly the documented layout: 10-byte head + 4 bytes per further vertex, nothing else
        size = sum(10 + 4 * (len(p) - 1) for _, _, p in decode_buildings(raw, MAP))
        assert size == len(raw)
    assert [hood for _, hood, _ in decode_buildings((tmp_path / "buildings/b.bin").read_bytes(), MAP)] == [1, 1]

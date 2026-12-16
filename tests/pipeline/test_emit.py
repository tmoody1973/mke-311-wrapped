import csv
import gzip
import json
import zipfile
from pathlib import Path

import duckdb
import geopandas as gpd
import jsonschema
import numpy as np
import pandas as pd
import pytest
from shapely.geometry import LineString, box

from pipeline.categories import load_categories
from pipeline.emit import DOT_DTYPE, build_map, build_outputs, emit
from pipeline.enrich import build_enriched
from pipeline.geo import CRS, load_neighborhoods

FIX = Path(__file__).parent / "fixtures"
ROOT = Path(__file__).parents[2]
CATS = ROOT / "data" / "request_categories.csv"
POPS = pd.DataFrame({"slug": ["a", "mckinley-park"], "population": [1000, 2000]})


def _zip_shp(tmp: Path, name: str, gdf: gpd.GeoDataFrame) -> Path:
    d = tmp / name
    d.mkdir()
    gdf.to_file(d / f"{name}.shp")
    z = tmp / f"{name}.zip"
    with zipfile.ZipFile(z, "w") as zf:
        for f in d.iterdir():
            zf.write(f, f.name)
    return z


@pytest.fixture(scope="module")
def emitted(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("emit")
    hoods = load_neighborhoods(FIX / "two_hoods.geojson")
    g = gpd.GeoSeries(gpd.points_from_xy([-87.945, -87.925, -87.943], [43.005, 43.005, 43.007]), crs="EPSG:4326").to_crs(CRS)
    cents = pd.DataFrame({"taxkey": ["0010000000", "0020000000", "0030000000"], "x": g.x, "y": g.y})
    con = duckdb.connect()
    cats = load_categories(CATS)
    rep = build_enriched(con, FIX, hoods, cents, cats)
    water = gpd.GeoDataFrame({"geometry": [box(-87.96, 43.0, -87.9, 43.02)]}, crs="EPSG:4269")
    roads = gpd.GeoDataFrame({"MTFCC": ["S1100", "S1400", "S1710"],
                              "geometry": [LineString([(-87.95, 43.0), (-87.92, 43.01)])] * 3}, crs="EPSG:4269")
    map_geo = build_map(hoods, _zip_shp(tmp, "water", water), _zip_shp(tmp, "roads", roads))
    city, hs, dots = build_outputs(con, hoods, POPS, cats, rep, map_geo["origin"])
    out = tmp / "data"
    emit(out, city, hs, map_geo, dots)
    return out, city, hs, map_geo, dots


def test_outputs_validate_schema(emitted):
    out = emitted[0]
    cs = json.loads((ROOT / "schema/city.schema.json").read_text())
    ns = json.loads((ROOT / "schema/neighborhood.schema.json").read_text())
    jsonschema.validate(json.loads((out / "city.json").read_text()), cs)
    files = sorted((out / "neighborhoods").glob("*.json"))
    assert len(files) == 2
    for f in files:
        jsonschema.validate(json.loads(f.read_text()), ns)
    city = json.loads((out / "city.json").read_text())
    assert city["timeline"]["reason"] == "publishing_change" and sum(city["cheeseCounts"].values()) == 2


def test_dots_use_request_type_index_and_block(emitted):
    _, city, hs, _, _ = emitted
    a = next(h for h in hs if h["slug"] == "a")
    d = a["dots"][0]
    assert city["requestTypes"][d["t"]]["title"] == "Pothole"
    assert d["b"] == "100 N MAIN ST"
    assert all(set(x) == {"x", "y", "t", "m", "b"} for h in hs for x in h["dots"])
    assert all(r["t"] < len(city["requestTypes"]) for h in hs for r in h["topRequests"])


def _forbidden():
    tax = {r["TAXKEY"] for r in csv.DictReader(open(FIX / "mai.csv"))}
    tax |= {t.lstrip("0") for t in tax} | {t.zfill(10) for t in tax}
    owners = {v for r in csv.DictReader(open(FIX / "mprop.csv")) for k, v in r.items() if k.startswith("OWNER") and v}
    return tax, owners


def test_no_owner_strings(emitted):
    _, owners = _forbidden()
    assert owners
    for f in emitted[0].rglob("*"):
        if f.is_file():
            blob = f.read_bytes()
            assert not any(o.encode() in blob for o in owners), f


def test_no_taxkeys(emitted):
    tax, _ = _forbidden()
    assert tax
    for f in emitted[0].rglob("*"):
        if f.is_file() and f.suffix == ".json":
            text = f.read_text()
            assert not any(t in text for t in tax), f
            assert "taxkey" not in text.lower() and "owner" not in text.lower()


def test_dots_bin_layout(emitted):
    out, _, _, map_geo, dots = emitted
    raw = (out / "dots.bin").read_bytes()
    assert len(raw) % 6 == 0 and len(raw) == 6 * len(dots) == 18
    rec = np.frombuffer(raw, dtype=DOT_DTYPE)[0]
    minx, miny, maxx, maxy = map_geo["bounds"]
    x = rec["x"] / 65535 * (maxx - minx) + minx + map_geo["origin"][0]
    y = rec["y"] / 65535 * (maxy - miny) + miny + map_geo["origin"][1]
    assert abs(x - dots[0, 0]) < 1 and abs(y - dots[0, 1]) < 1
    assert (rec["c"], rec["m"]) == (dots[0, 2], dots[0, 3])


def test_neighborhood_json_size(emitted):
    for f in (emitted[0] / "neighborhoods").glob("*.json"):
        assert len(gzip.compress(f.read_bytes())) <= 50_000


def test_map_layers_and_budget(emitted):
    m = emitted[3]
    assert len(m["neighborhoods"]) == 2 and m["water"] and len(m["streets"]) >= 1
    assert len(m["streets"]) == 2  # S1100 + S1400 kept, S1710 (not a street class we draw) dropped
    assert len(gzip.compress(json.dumps(m).encode())) <= 400_000
    with pytest.raises(ValueError):
        build_map(load_neighborhoods(FIX / "two_hoods.geojson"), budget_gz=10)

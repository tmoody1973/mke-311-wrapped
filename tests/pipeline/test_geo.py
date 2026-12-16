import math
import zipfile
from pathlib import Path

import geopandas as gpd
import pandas as pd

from pipeline.geo import (CRS, assign_neighborhood, block_populations, load_neighborhoods,
                          privacy_point, title_name)

FIXTURE = Path(__file__).parent / "fixtures" / "two_hoods.geojson"


def test_slugs_unique_and_names_titlecased():
    h = load_neighborhoods(FIXTURE)
    assert h.crs == CRS
    assert set(h["name"]) == {"A", "McKinley Park"}
    assert set(h["slug"]) == {"a", "mckinley-park"}


def test_title_name_edge_cases():
    assert title_name("TOWN OF LAKE") == "Town of Lake"
    assert title_name("ST. AMELIAN'S") == "St. Amelian's"
    assert title_name("BREWER'S HILL") == "Brewer's Hill"
    assert title_name("THE VALLEY/PIGSVILLE") == "The Valley/Pigsville"
    assert title_name("TOWN & COUNTRY MANOR") == "Town & Country Manor"


def _pts(coords):
    g = gpd.GeoSeries(gpd.points_from_xy(*zip(*coords)), crs="EPSG:4326").to_crs(CRS)
    return pd.DataFrame({"x": g.x.to_numpy(), "y": g.y.to_numpy()})


def test_assign_neighborhood():
    h = load_neighborhoods(FIXTURE)
    out = assign_neighborhood(_pts([(-87.945, 43.005), (-87.5, 43.5)]), h)
    assert out.iloc[0] == "a"
    assert out.iloc[1] is None


def test_privacy_point_distance():
    for i in range(100):
        x, y = privacy_point(1000.0, 2000.0, f"key-{i}")
        assert 25 <= math.hypot(x - 1000.0, y - 2000.0) <= 60 + 1e-9


def test_privacy_point_deterministic():
    assert privacy_point(1.0, 2.0, "k") == privacy_point(1.0, 2.0, "k")
    assert privacy_point(1.0, 2.0, "k") != privacy_point(1.0, 2.0, "j")


def test_block_populations_sums(tmp_path):
    rows = [  # (pop, lat, lon, county)
        (10, "+43.0050", "-087.9450", "079"),  # in A
        (5, "+43.0060", "-087.9440", "079"),   # in A
        (7, "+43.0050", "-087.9250", "079"),   # in McKinley Park
        (99, "+43.0050", "-087.9450", "133"),  # wrong county: ignored
        (50, "+43.5000", "-087.5000", "079"),  # outside every hood: ignored
    ]
    gdf = gpd.GeoDataFrame(
        {"POP20": [r[0] for r in rows], "INTPTLAT20": [r[1] for r in rows],
         "INTPTLON20": [r[2] for r in rows], "COUNTYFP20": [r[3] for r in rows]},
        geometry=gpd.points_from_xy([float(r[2]) for r in rows], [float(r[1]) for r in rows]),
        crs="EPSG:4269",
    )
    shp_dir = tmp_path / "shp"
    shp_dir.mkdir()
    gdf.to_file(shp_dir / "blocks.shp")
    zp = tmp_path / "blocks.zip"
    with zipfile.ZipFile(zp, "w") as z:
        for f in shp_dir.iterdir():
            z.write(f, f.name)
    out = block_populations(zp, load_neighborhoods(FIXTURE)).set_index("slug")["population"]
    assert out.to_dict() == {"a": 15, "mckinley-park": 7}

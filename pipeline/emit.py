"""Build and write the static files the site loads: city.json, neighborhoods/<slug>.json, map.json, dots.bin.

Privacy: only jittered points and block labels are emitted. The `requests` table also holds the true
parcel taxkey; nothing here selects it, and the schemas forbid unknown fields.
"""
import gzip
import json
import math
import shutil
import zipfile
from collections import Counter
from pathlib import Path

import duckdb
import geopandas as gpd
import numpy as np
import pandas as pd
import pyogrio
from shapely.geometry import LineString, MultiLineString, MultiPolygon, Polygon, box

from pipeline.categories import CATEGORIES, categorize
from pipeline.cheese import assign_cheeses
from pipeline.enrich import EnrichReport
from pipeline.geo import CRS
from pipeline.stats import award_winners, city_stats, neighborhood_stats

MAP_BUDGET_GZ = 400_000
PAD = 100  # meters around the neighborhoods: jittered dots can land up to 60 m outside their hood
LAKE_MARGIN = 5000  # meters of lake kept east of the city
MIN_WATER_AREA = 20_000  # m2; drops ponds
CHEESES = ("swiss", "limburger", "smoked_gouda", "colby", "brick", "sharp_cheddar", "fresh_curds")
DOT_DTYPE = np.dtype([("x", "<u2"), ("y", "<u2"), ("c", "u1"), ("m", "u1")])  # 6 bytes, packed
# (include local streets S1400, simplify tolerance m), best first; first that fits the gz budget wins
MAP_ATTEMPTS = [(True, 5), (True, 10), (False, 5), (False, 10), (False, 20), (False, 40), (False, 80)]


def _dump(obj) -> bytes:
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode()


def _ring(coords, origin) -> list[list[int]]:
    out: list[list[int]] = []
    for x, y in coords:
        p = [round(x - origin[0]), round(y - origin[1])]
        if not out or out[-1] != p:
            out.append(p)
    return out


def _polys(geom):
    if isinstance(geom, Polygon):
        return [geom]
    if isinstance(geom, MultiPolygon):
        return list(geom.geoms)
    return [p for g in getattr(geom, "geoms", []) for p in _polys(g)]  # GeometryCollection


def _lines(geom):
    if isinstance(geom, LineString):
        return [geom]
    if isinstance(geom, MultiLineString):
        return list(geom.geoms)
    return [l for g in getattr(geom, "geoms", []) for l in _lines(g)]


def _read(zip_path, mtfcc: tuple[str, ...] | None = None) -> gpd.GeoDataFrame:
    with zipfile.ZipFile(zip_path) as z:
        shp = next(n for n in z.namelist() if n.endswith(".shp"))
    gdf = pyogrio.read_dataframe(f"/vsizip/{zip_path}/{shp}")
    if mtfcc:
        gdf = gdf[gdf["MTFCC"].isin(mtfcc)]
    return gdf.to_crs(CRS)


def build_map(hoods_gdf: gpd.GeoDataFrame, water_zip=None, roads_zip=None,
              budget_gz: int = MAP_BUDGET_GZ) -> dict:
    """Neighborhood rings, water and streets in meters relative to `origin`, simplified until the gz size fits."""
    minx, miny, maxx, maxy = hoods_gdf.total_bounds
    origin = [math.floor(minx) - PAD, math.floor(miny) - PAD]
    bounds = [0, 0, math.ceil(maxx) + PAD - origin[0], math.ceil(maxy) + PAD - origin[1]]
    clip = box(minx - PAD, miny - PAD, maxx + LAKE_MARGIN, maxy + PAD)
    water = _read(water_zip) if water_zip else None
    roads_all = _read(roads_zip, ("S1100", "S1200", "S1400")) if roads_zip else None
    result = {}
    for local, tol in MAP_ATTEMPTS:
        hood_rings = [{"slug": s, "rings": [_ring(p.exterior.coords, origin) for p in _polys(g.simplify(tol))]}
                      for s, g in zip(hoods_gdf["slug"], hoods_gdf.geometry)]
        water_rings, streets = [], []
        if water is not None:
            for g in water.geometry:
                g = g.intersection(clip)
                water_rings += [_ring(p.simplify(tol).exterior.coords, origin) for p in _polys(g)
                                if p.area >= MIN_WATER_AREA]
        if roads_all is not None:
            roads = roads_all if local else roads_all[roads_all["MTFCC"] != "S1400"]
            for g in roads.geometry:
                streets += [r for l in _lines(g.intersection(clip)) if len(r := _ring(l.simplify(tol).coords, origin)) > 1]
        result = {"origin": origin, "bounds": bounds, "neighborhoods": hood_rings,
                  "water": [r for r in water_rings if len(r) > 3], "streets": streets}
        if len(gzip.compress(_dump(result))) <= budget_gz:
            return result
    raise ValueError(f"map.json cannot fit {budget_gz} bytes gzipped")


def build_outputs(con: duckdb.DuckDBPyConnection, hoods_gdf: gpd.GeoDataFrame, populations: pd.DataFrame,
                  categories: dict, report: EnrichReport, origin) -> tuple[dict, list[dict], np.ndarray]:
    """(city dict, per-neighborhood dicts with dots, dots array [x, y, category index, month] in UTM meters)."""
    city = city_stats(con, report)
    hoods = neighborhood_stats(con, populations, hoods_gdf)
    real = "excluded_reason is null"
    type_rows = con.execute(f"select title, count(*) c from requests where {real} group by 1 order by c desc, 1").fetchall()
    t_index = {t: i for i, (t, _) in enumerate(type_rows)}
    city["requestTypes"] = []
    for t, _ in type_rows:
        c = categorize(t, categories)
        city["requestTypes"].append({"title": t, "label": c.label_en or t, "labelEs": c.label_es, "category": c.category,
                                     "department": c.department, "departmentEs": c.department_es})

    city_cats = Counter()
    for h in hoods:
        city_cats.update(h["categoryCounts"])
    title_counts: dict[str, dict[str, int]] = {}
    for slug, title, n in con.execute(
            f"select slug, title, count(*) from requests where {real} and slug is not null group by 1,2").fetchall():
        title_counts.setdefault(slug, {})[title] = n
    city["topRequests"] = [{"t": t_index[r["title"]], "count": r["count"]} for r in city["topRequests"]]
    city["awards"] = award_winners(con, populations, hoods_gdf)
    cheeses = assign_cheeses(hoods, dict(city_cats), title_counts, categories)

    dots = con.execute(
        f"select slug, x, y, title, month, block, category from requests "
        f"where {real} and slug is not null and x is not null order by id").fetchall()
    by_slug: dict[str, list[dict]] = {}
    arr = np.empty((len(dots), 4))
    for i, (slug, x, y, title, m, block, cat) in enumerate(dots):
        by_slug.setdefault(slug, []).append({"x": round(x - origin[0]), "y": round(y - origin[1]),
                                             "t": t_index[title], "m": m, "b": block})
        arr[i] = (x, y, CATEGORIES.index(cat), m)

    for h in hoods:
        h["topRequests"] = [{"t": t_index[r["title"]], "count": r["count"]} for r in h["topRequests"]]
        h["cheese"] = cheeses[h["slug"]]
        h["dots"] = by_slug.get(h["slug"], [])
    counts = Counter(h["cheese"]["type"] for h in hoods)
    city["cheeseCounts"] = {k: counts.get(k, 0) for k in CHEESES}
    city["neighborhoods"] = [{"slug": h["slug"], "name": h["name"], "cheese": h["cheese"]["type"],
                              "requests": h["requests"], "per1k": h["per1k"],
                              "nonResidential": h["nonResidential"]} for h in hoods]
    return city, hoods, arr


def encode_dots(dots: np.ndarray, map_geo: dict) -> bytes:
    """6 bytes per request: uint16 x, uint16 y quantized to map bounds, uint8 category index, uint8 month."""
    minx, miny, maxx, maxy = map_geo["bounds"]
    ox, oy = map_geo["origin"]
    out = np.empty(len(dots), dtype=DOT_DTYPE)
    out["x"] = np.clip(np.round((dots[:, 0] - ox - minx) / (maxx - minx) * 65535), 0, 65535)
    out["y"] = np.clip(np.round((dots[:, 1] - oy - miny) / (maxy - miny) * 65535), 0, 65535)
    out["c"], out["m"] = dots[:, 2], dots[:, 3]
    return out.tobytes()


def emit(out_dir: Path, city: dict, hoods: list[dict], map_geo: dict, dots: np.ndarray) -> None:
    out_dir = Path(out_dir)
    nb = out_dir / "neighborhoods"
    shutil.rmtree(nb, ignore_errors=True)  # no stale neighborhood files
    nb.mkdir(parents=True)
    (out_dir / "city.json").write_bytes(_dump(city))
    (out_dir / "map.json").write_bytes(_dump(map_geo))
    (out_dir / "dots.bin").write_bytes(encode_dots(dots, map_geo))
    for h in hoods:
        (nb / f"{h['slug']}.json").write_bytes(_dump(h))

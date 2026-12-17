"""Building masses for the map: OSM footprints, a height for each, and the compact .bin files the site draws.

Rules are reused from the owner's "Milwaukee in Miniature" project (README "Buildings"): height priority
OSM `height` -> `building:levels` x 3.3 m -> the parcel's recorded stories (MPROP NR_STORIES) x 3.3 m + 1 m
-> an estimate by building type -> an estimate by footprint area. Skyline LOD: >= 12 m tall or >= 600 m2.

Privacy: the parcel join only borrows a story count; emitted files hold geometry, height and a neighborhood
index, nothing else (no taxkey, owner or address). OSM-derived output is ODbL 1.0.
"""
import re
import zipfile
from pathlib import Path

import duckdb
import geopandas as gpd
import numpy as np
import pandas as pd
import pyogrio
from shapely.geometry import MultiPolygon, Polygon

from pipeline.geo import CRS, assign_neighborhood

LEVEL_M = 3.3
MPROP_ROOF_M = 1.0
MIN_MPROP_AREA = 60  # m2: smaller footprints are outbuildings, which must not inherit the house's stories
MIN_AREA = 4  # m2: slivers
SKYLINE_MIN_H = 12.0
SKYLINE_MIN_AREA = 600.0
CITY_TOLERANCE = 1.5  # m, footprint simplification for the skyline
HOOD_TOLERANCE = 0.75
RULES = ("height", "levels", "mprop", "type", "area")
# Documented estimates by building=* value (meters), the rule set of the owner's "Milwaukee in Miniature" project
TYPE_HEIGHTS = {
    "house": 6.0, "detached": 6.0, "semidetached_house": 6.0, "residential": 7.5,
    "terrace": 7.0, "bungalow": 4.5, "garage": 3.0, "garages": 3.0, "shed": 2.8,
    "roof": 3.5, "carport": 3.0, "hut": 3.0, "apartments": 12.0, "dormitory": 12.0,
    "hotel": 20.0, "office": 16.0, "commercial": 8.0, "retail": 6.0, "supermarket": 6.5,
    "industrial": 9.0, "warehouse": 9.0, "manufacture": 9.0, "church": 14.0,
    "cathedral": 22.0, "chapel": 8.0, "school": 8.0, "university": 12.0, "college": 12.0,
    "hospital": 16.0, "public": 10.0, "civic": 10.0, "government": 12.0, "parking": 9.0,
    "stadium": 25.0, "sports_hall": 12.0, "train_station": 10.0, "transportation": 8.0,
    "kindergarten": 5.0, "service": 4.0, "fire_station": 8.0, "greenhouse": 4.0,
    "grandstand": 10.0, "pavilion": 5.0, "bridge": 6.0, "construction": 8.0,
}
SMALL_TYPES = {"garage", "garages", "shed", "roof", "carport", "hut", "greenhouse", "service"}
_NUM = re.compile(r"^\s*([0-9]+(?:\.[0-9]+)?)\s*(m|ft|')?\s*$")
_HSTORE = re.compile(r'"((?:[^"\\]|\\.)*)"=>"((?:[^"\\]|\\.)*)"')
Q = 65535


def parse_height(v) -> float | None:
    m = _NUM.match(v) if isinstance(v, str) else None
    if not m:
        return None
    h = float(m.group(1))
    return h * 0.3048 if m.group(2) in ("ft", "'") else h


def parse_other_tags(s) -> dict:
    """GDAL's OSM `other_tags` hstore text: "k"=>"v","k2"=>"v2"."""
    return dict(_HSTORE.findall(s)) if isinstance(s, str) else {}


def building_height(btype: str, height, levels, area: float, stories) -> tuple[float, str]:
    """(meters, rule) by the priority order above. `stories` = the parcel's NR_STORIES or None."""
    h = parse_height(height)
    if h and 1.5 <= h <= 400:
        return h, "height"
    try:
        n = float(levels)
        if 0 < n <= 120:
            return max(n * LEVEL_M, 2.5), "levels"
    except (TypeError, ValueError):
        pass
    if stories and area >= MIN_MPROP_AREA and btype not in SMALL_TYPES:
        return stories * LEVEL_M + MPROP_ROOF_M, "mprop"
    if btype in TYPE_HEIGHTS:
        return TYPE_HEIGHTS[btype], "type"
    for limit, h in ((60, 3.0), (250, 6.0), (1200, 8.0), (5000, 10.0)):
        if area < limit:
            return h, "area"
    return 12.0, "area"


def read_osm_buildings(pbf: Path, hoods: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """Buildings (closed ways and multipolygon relations: GDAL's `multipolygons` layer) in the city's box,
    as [building, height, levels, geometry] in CRS."""
    bbox = tuple(hoods.to_crs("EPSG:4326").total_bounds)
    gdf = pyogrio.read_dataframe(pbf, layer="multipolygons", columns=["building", "other_tags"],
                                 where="building IS NOT NULL AND building <> 'no'", bbox=bbox)
    tags = gdf["other_tags"].map(parse_other_tags)
    return gpd.GeoDataFrame({"building": gdf["building"], "height": tags.map(lambda t: t.get("height")),
                             "levels": tags.map(lambda t: t.get("building:levels"))},
                            geometry=gdf.geometry, crs=gdf.crs).to_crs(CRS)


def read_parcel_stories(parcels_zip: Path, mprop_csv: Path) -> gpd.GeoDataFrame:
    """Parcel polygons with a recorded story count: [stories, geometry]. The taxkey is used for the join only."""
    with zipfile.ZipFile(parcels_zip) as z:
        shp = next(n for n in z.namelist() if n.endswith(".shp"))
    parcels = pyogrio.read_dataframe(f"/vsizip/{parcels_zip}/{shp}", columns=["Taxkey"]).to_crs(CRS)
    stories = duckdb.sql(
        f"select TAXKEY, try_cast(NR_STORIES as double) s from read_csv('{mprop_csv}', all_varchar=true) "
        "where try_cast(NR_STORIES as double) > 0 and try_cast(NR_STORIES as double) <= 60").df()
    return join_parcel_stories(parcels, stories)


def join_parcel_stories(parcels: gpd.GeoDataFrame, stories: pd.DataFrame) -> gpd.GeoDataFrame:
    lookup = dict(zip(stories["TAXKEY"].str.strip().str.zfill(10), stories["s"]))
    s = parcels["Taxkey"].fillna("").str.strip().str.zfill(10).map(lookup)
    keep = s.notna()
    return gpd.GeoDataFrame({"stories": s[keep].to_numpy()}, geometry=parcels.geometry[keep].to_numpy(), crs=parcels.crs)


def _parts(geom) -> list[Polygon]:
    """Outer rings only. ponytail: courtyards are filled in; at map scale they are a few pixels."""
    polys = [geom] if isinstance(geom, Polygon) else list(geom.geoms) if isinstance(geom, MultiPolygon) else []
    return [Polygon(p.exterior) for p in polys if not p.is_empty]


def with_heights(bldgs: gpd.GeoDataFrame, parcels: gpd.GeoDataFrame, hoods: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """One row per footprint polygon inside the city: [hood (index into hoods), h, rule, geometry]."""
    parts = bldgs.geometry.map(_parts)
    attrs = bldgs.drop(columns="geometry").iloc[np.repeat(np.arange(len(bldgs)), parts.map(len))]
    rows = gpd.GeoDataFrame(attrs.reset_index(drop=True), geometry=[p for ps in parts for p in ps], crs=bldgs.crs)
    rows = rows[rows.geometry.notna() & (rows.geometry.area >= MIN_AREA)].reset_index(drop=True)
    pts = rows.geometry.representative_point()
    xy = pd.DataFrame({"x": pts.x.to_numpy(), "y": pts.y.to_numpy()})
    slug = assign_neighborhood(xy, hoods)  # also the clip to city limits: outside -> None
    hood_i = slug.map({s: i for i, s in enumerate(hoods["slug"])})
    on = gpd.sjoin(gpd.GeoDataFrame(geometry=pts, crs=rows.crs), parcels, how="left", predicate="within")
    stories = on[~on.index.duplicated(keep="first")]["stories"].reindex(rows.index)
    area = rows.geometry.area
    hr = [building_height(b, h, lv, a, None if pd.isna(s) else s)
          for b, h, lv, a, s in zip(rows["building"], rows["height"], rows["levels"], area, stories)]
    out = gpd.GeoDataFrame({"hood": hood_i, "h": [h for h, _ in hr], "rule": [r for _, r in hr]},
                           geometry=rows.geometry, crs=rows.crs)
    return out[out["hood"].notna()].astype({"hood": int}).sort_values("hood", kind="stable").reset_index(drop=True)


def skyline(b: gpd.GeoDataFrame, min_h: float = SKYLINE_MIN_H, min_area: float = SKYLINE_MIN_AREA) -> gpd.GeoDataFrame:
    return b[(b["h"] >= min_h) | (b.geometry.area >= min_area)]


def _quantize(coords: np.ndarray, map_geo: dict) -> np.ndarray:
    minx, miny, maxx, maxy = map_geo["bounds"]
    ox, oy = map_geo["origin"]
    qx = np.clip(np.round((coords[:, 0] - ox - minx) / (maxx - minx) * Q), 0, Q)
    qy = np.clip(np.round((coords[:, 1] - oy - miny) / (maxy - miny) * Q), 0, Q)
    return np.stack([qx, qy], axis=1).astype(np.int32)


def _ring(poly: Polygon, tol: float, map_geo: dict) -> np.ndarray | None:
    """Simplified exterior as quantized vertices, without the repeated closing point; None if it degenerates."""
    p = poly.simplify(tol, preserve_topology=True)
    if p.is_empty or p.area <= 0:
        return None
    q = _quantize(np.asarray(p.exterior.coords)[:-1], map_geo)
    q = q[np.any(q != np.roll(q, 1, axis=0), axis=1)]  # quantization can merge neighbors (ring order: wraps)
    return q if len(q) >= 3 else None


def encode_buildings(b: gpd.GeoDataFrame, map_geo: dict, tol: float) -> bytes:
    """Per building, little-endian: uint16 height (dm), uint16 hood index (map.json order), uint16 vertex count n,
    uint16 x0, uint16 y0 (quantized like dots.bin), then n-1 x int16 (dx, dy) in quantized steps."""
    chunks = []
    for h, hood, poly in zip(b["h"], b["hood"], b.geometry):
        q = _ring(poly, tol, map_geo)
        if q is None:
            continue
        d = np.diff(q, axis=0)
        if np.abs(d).max(initial=0) > 32767:
            raise ValueError("building edge longer than an int16 step")
        head = np.array([min(round(h * 10), Q), hood, len(q), q[0, 0], q[0, 1]], dtype="<u2")
        chunks += [head.tobytes(), d.astype("<i2").tobytes()]
    return b"".join(chunks)


def decode_buildings(raw: bytes, map_geo: dict) -> list[tuple[float, int, np.ndarray]]:
    """(height m, hood index, local-meter ring [n, 2]) per building. The site's decoder is src/map/buildings.ts."""
    minx, miny, maxx, maxy = map_geo["bounds"]
    out, i = [], 0
    while i < len(raw):
        h, hood, n, x0, y0 = (int(v) for v in np.frombuffer(raw, "<u2", 5, i))  # ints: numpy u2 math wraps
        d = np.frombuffer(raw, "<i2", 2 * (n - 1), i + 10).reshape(-1, 2)
        q = np.vstack([[x0, y0], np.cumsum(d, axis=0) + [x0, y0]])
        out.append((h / 10, int(hood), np.stack([minx + q[:, 0] / Q * (maxx - minx),
                                                 miny + q[:, 1] / Q * (maxy - miny)], axis=1)))
        i += 10 + 4 * (n - 1)
    return out


def emit_buildings(out_dir: Path, b: gpd.GeoDataFrame, map_geo: dict, slugs: list[str]) -> dict:
    """Writes buildings/city.bin (skyline) and buildings/<slug>.bin (every building in it). Returns counts."""
    d = Path(out_dir) / "buildings"
    d.mkdir(parents=True, exist_ok=True)
    for old in d.glob("*.bin"):
        old.unlink()  # no stale neighborhood files
    sky = skyline(b)
    (d / "city.bin").write_bytes(encode_buildings(sky, map_geo, CITY_TOLERANCE))
    for i, slug in enumerate(slugs):
        (d / f"{slug}.bin").write_bytes(encode_buildings(b[b["hood"] == i], map_geo, HOOD_TOLERANCE))
    return {"buildings": len(b), "skyline": len(sky), "rules": {r: int((b["rule"] == r).sum()) for r in RULES}}

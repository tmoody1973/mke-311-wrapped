"""Geography helpers: neighborhoods, parcel centroids, block populations, privacy jitter."""
import hashlib
import math
import re
import zipfile

import geopandas as gpd
import pandas as pd
import pyogrio

CRS = "EPSG:32616"  # UTM 16N, meters
MILWAUKEE_COUNTY = "079"
LOWER_WORDS = {"of", "the", "and"}
NAME_OVERRIDES = {"ST.": "St.", "ZOO": "Zoo"}  # whole-word overrides


def _title_word(word: str) -> str:
    if word in NAME_OVERRIDES:
        return NAME_OVERRIDES[word]
    if word == "&":
        return word
    # capitalize at word start and after - or /, so "BREWER'S" -> "Brewer's", "GRA-RAM" -> "Gra-Ram"
    s = re.sub(r"(^|[-/])([a-z])", lambda m: m[1] + m[2].upper(), word.lower())
    if re.match(r"^Mc[a-z]", s):  # MCKINLEY -> McKinley
        s = "Mc" + s[2].upper() + s[3:]
    return s


def title_name(raw: str) -> str:
    words = raw.strip().upper().split()
    return " ".join(
        w.lower() if i > 0 and w.lower() in LOWER_WORDS else _title_word(w)
        for i, w in enumerate(words)
    )


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower().replace("'", "")).strip("-")


def load_neighborhoods(path) -> gpd.GeoDataFrame:
    gdf = gpd.read_file(path)
    # same-named features are one neighborhood: dissolve into a MultiPolygon
    gdf = gdf.dissolve(by="NEIGHBORHD", as_index=False)
    gdf["name"] = gdf["NEIGHBORHD"].map(title_name)
    gdf["slug"] = gdf["name"].map(slugify)
    dupes = gdf["slug"][gdf["slug"].duplicated()].tolist()
    if dupes:
        raise ValueError(f"slug collision: {dupes}")
    return gdf[["slug", "name", "geometry"]].to_crs(CRS).reset_index(drop=True)


def parcel_centroids(shp_path) -> pd.DataFrame:
    """One point per tax key. Multi-polygon tax keys use the representative point of
    the largest part (ponytail: cheaper than unioning 160k parcels; always inside a polygon)."""
    gdf = pyogrio.read_dataframe(shp_path, columns=["Taxkey"]).to_crs(CRS)
    gdf = gdf[gdf["Taxkey"].notna() & (gdf["Taxkey"].str.strip() != "")]
    gdf = gdf.assign(_area=gdf.geometry.area).sort_values("_area", ascending=False)
    gdf = gdf.drop_duplicates("Taxkey")
    pts = gdf.geometry.representative_point()
    return pd.DataFrame({
        "taxkey": gdf["Taxkey"].str.strip().str.zfill(10).to_numpy(),
        "x": pts.x.to_numpy(),
        "y": pts.y.to_numpy(),
    }).reset_index(drop=True)


def assign_neighborhood(points: pd.DataFrame, hoods: gpd.GeoDataFrame) -> pd.Series:
    pts = gpd.GeoDataFrame(
        geometry=gpd.points_from_xy(points["x"], points["y"]), index=points.index, crs=CRS
    )
    joined = gpd.sjoin(pts, hoods[["slug", "geometry"]], how="left", predicate="within")
    joined = joined[~joined.index.duplicated(keep="first")]
    return joined["slug"].astype(object).where(joined["slug"].notna(), None).reindex(points.index)


def block_populations(zip_path, hoods: gpd.GeoDataFrame) -> pd.DataFrame:
    with zipfile.ZipFile(zip_path) as z:
        shp = next(n for n in z.namelist() if n.endswith(".shp"))
    blocks = pyogrio.read_dataframe(
        f"/vsizip/{zip_path}/{shp}",
        columns=["POP20", "INTPTLAT20", "INTPTLON20", "COUNTYFP20"],
        read_geometry=False,
        where=f"COUNTYFP20 = '{MILWAUKEE_COUNTY}'",
    )
    pts = gpd.GeoSeries(
        gpd.points_from_xy(blocks["INTPTLON20"].astype(float), blocks["INTPTLAT20"].astype(float)),
        crs="EPSG:4269",
    ).to_crs(CRS)
    xy = pd.DataFrame({"x": pts.x.to_numpy(), "y": pts.y.to_numpy()})
    blocks = blocks.assign(slug=assign_neighborhood(xy, hoods).to_numpy())
    pop = blocks.dropna(subset=["slug"]).groupby("slug", as_index=False)["POP20"].sum()
    return pop.rename(columns={"POP20": "population"}).astype({"population": int})


def privacy_point(x: float, y: float, key: str) -> tuple[float, float]:
    """Deterministic jitter: sha256(key) -> angle, radius in [25, 60] m."""
    d = hashlib.sha256(key.encode()).digest()
    angle = int.from_bytes(d[:8], "big") / 2**64 * 2 * math.pi
    radius = 25 + int.from_bytes(d[8:16], "big") / 2**64 * 35
    return x + radius * math.cos(angle), y + radius * math.sin(angle)

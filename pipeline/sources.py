"""Source registry and cached fetch for raw input data."""
import os
from pathlib import Path
from typing import NamedTuple

import requests

CKAN = "https://data.milwaukee.gov/api/3/action/resource_show?id="
TIGER = "https://www2.census.gov/geo/tiger/TIGER2020"
TIMEOUT = 60


class Source(NamedTuple):
    url: str  # direct URL, or a CKAN resource_show URL resolved at fetch time
    filename: str


SOURCES: dict[str, Source] = {
    "requests_311": Source(CKAN + "bf2b508a-5bfa-49da-8846-d87ffeee020a", "requests_311.csv"),
    "mai": Source(CKAN + "9f905487-720e-4f30-ae70-b5ec8a2a65a1", "mai.csv"),
    "mprop": Source(CKAN + "0a2c7f31-cd15-4151-8222-09dd57d5f16d", "mprop.csv"),
    "parcels": Source(CKAN + "a8880aaa-19b6-4d7b-90ce-6282688e8e98", "parcels.zip"),
    "neighborhoods": Source(
        "https://milwaukeemaps.milwaukee.gov/arcgis/rest/services/planning/special_districts/MapServer/4/query"
        "?where=1%3D1&outFields=NEIGHBORHD&outSR=4326&f=geojson",
        "neighborhoods.geojson",
    ),
    "permits": Source(CKAN + "828e9630-d7cb-42e4-960e-964eae916397", "permits.csv"),  # CR line endings
    "blocks": Source(f"{TIGER}/TABBLOCK20/tl_2020_55_tabblock20.zip", "blocks.zip"),
    "water": Source(f"{TIGER}/AREAWATER/tl_2020_55079_areawater.zip", "water.zip"),
    "roads": Source(f"{TIGER}/ROADS/tl_2020_55079_roads.zip", "roads.zip"),
    # OpenStreetMap buildings (ODbL 1.0), ~290 MB; OSM_PBF may point at a local .osm.pbf instead
    "osm": Source("https://download.geofabrik.de/north-america/us/wisconsin-latest.osm.pbf", "wisconsin-latest.osm.pbf"),
}


def _resolve(url: str) -> str:
    if not url.startswith(CKAN):
        return url
    resp = requests.get(url, timeout=TIMEOUT)
    if resp.status_code != 200:
        raise RuntimeError(f"CKAN lookup failed ({resp.status_code}): {url}")
    body = resp.json()
    if not body.get("success"):
        raise RuntimeError(f"CKAN lookup unsuccessful: {url}")
    return body["result"]["url"]


def fetch(name: str, raw_dir: Path = Path("data/raw"), force: bool = False) -> Path:
    src = SOURCES[name]
    dest = Path(raw_dir) / src.filename
    if dest.exists() and not force:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = _resolve(src.url)
    tmp = dest.with_name(dest.name + ".part")
    try:
        with requests.get(url, stream=True, timeout=TIMEOUT, allow_redirects=True) as resp:
            if resp.status_code != 200:
                raise RuntimeError(f"download failed ({resp.status_code}): {url}")
            with open(tmp, "wb") as f:
                for chunk in resp.iter_content(1 << 20):
                    f.write(chunk)
        tmp.replace(dest)  # atomic: a partial download is never mistaken for a cache hit
    finally:
        tmp.unlink(missing_ok=True)
    return dest


def osm_pbf(raw_dir: Path = Path("data/raw")) -> Path:
    """The OSM extract: $OSM_PBF if set (an existing .osm.pbf covering Milwaukee), else the cached download."""
    local = os.environ.get("OSM_PBF")
    if local:
        if not Path(local).is_file():
            raise FileNotFoundError(f"OSM_PBF does not point at a file: {local}")
        return Path(local)
    return fetch("osm", raw_dir)

"""python -m pipeline.run: fetch sources, enrich, compute stats, emit site/public/data, write data/run-report.txt.

The report holds aggregate numbers and file sizes only (no addresses, taxkeys or names of people).
"""
import gzip
import json
import zipfile
from pathlib import Path

import duckdb

from pipeline.categories import load_categories
from pipeline.emit import build_map, build_outputs, emit
from pipeline.enrich import build_enriched
from pipeline.geo import block_populations, load_neighborhoods, parcel_centroids
from pipeline.sources import fetch

OUT = Path("site/public/data")
REPORT = Path("data/run-report.txt")


def _parcel_shp(zip_path: Path) -> str:
    with zipfile.ZipFile(zip_path) as z:
        shp = next(n for n in z.namelist() if n.endswith(".shp"))
    return f"/vsizip/{zip_path}/{shp}"


def _kb(n: int) -> str:
    return f"{n / 1024:.1f} KB"


def main() -> None:
    paths = {n: fetch(n) for n in ("requests_311", "mai", "parcels", "neighborhoods", "permits", "blocks", "water", "roads")}
    categories = load_categories()
    hoods_gdf = load_neighborhoods(paths["neighborhoods"])
    populations = block_populations(paths["blocks"], hoods_gdf)
    centroids = parcel_centroids(_parcel_shp(paths["parcels"]))
    con = duckdb.connect()
    report = build_enriched(con, Path("data/raw"), hoods_gdf, centroids, categories)
    map_geo = build_map(hoods_gdf, paths["water"], paths["roads"])
    city, hoods, dots = build_outputs(con, hoods_gdf, populations, categories, report, map_geo["origin"])
    emit(OUT, city, hoods, map_geo, dots)

    unknown = con.execute("select title, count(*) c from requests where excluded_reason is null group by 1 order by c desc, 1").fetchall()
    unknown = [(t, c) for t, c in unknown if t not in categories]
    gz = lambda p: len(gzip.compress(p.read_bytes()))
    nb_files = sorted((OUT / "neighborhoods").glob("*.json"))
    big = max(nb_files, key=gz)
    total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    lines = [
        f"EnrichReport: {report}",
        f"excluded: {json.dumps(city['excluded'])}",
        f"period: {city['period']}  total: {city['total']}  timeline: {city['timeline']}",
        f"busiest: {city['busiestDay']}  quietest: {city['quietestDay']}",
        f"unknown titles (not in category table): {len(unknown)} titles, {sum(c for _, c in unknown)} requests",
        *[f"  {c:6d}  {t}" for t, c in unknown[:20]],
        f"cheese: {', '.join(f'{k} {v}' for k, v in sorted(city['cheeseCounts'].items(), key=lambda kv: -kv[1]))}",
        f"neighborhood files: {len(nb_files)}",
        f"map.json: {_kb((OUT / 'map.json').stat().st_size)} raw, {_kb(gz(OUT / 'map.json'))} gz",
        f"city.json: {_kb((OUT / 'city.json').stat().st_size)} raw, {_kb(gz(OUT / 'city.json'))} gz",
        f"dots.bin: {_kb((OUT / 'dots.bin').stat().st_size)} ({len(dots)} dots)",
        f"largest neighborhood gz: {_kb(gz(big))} ({big.stem})",
        f"data dir total: {_kb(total)}",
    ]
    REPORT.write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()

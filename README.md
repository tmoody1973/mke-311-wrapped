# Milwaukee 311 Wrapped

A Python data pipeline (`pipeline/`) plus a Vite + three.js static site (`site/`).

## Commands

- Pipeline tests: `uv run pytest`
- Site (from `site/`): `npm test`, `npm run typecheck`, `npm run build`

CI (`.github/workflows/ci.yml`) runs all of the above on every PR and push to `main`.

## Data

`uv run python -m pipeline.run` downloads the sources into `data/raw/` (gitignored), then writes
`site/public/data/` and `data/run-report.txt`.

- **City of Milwaukee Open Data** (CC-BY): 311 requests, MAI addresses, MPROP, parcels, permits,
  neighborhood boundaries.
- **U.S. Census Bureau** TIGER/Line (public domain): blocks and populations, water, roads.
- **OpenStreetMap** building footprints, from the Geofabrik Wisconsin extract (~290 MB). Set `OSM_PBF`
  to an existing `.osm.pbf` that covers Milwaukee to skip the download.

The building files `site/public/data/buildings/*.bin` are derived from OpenStreetMap and are available
under the Open Database License 1.0, © OpenStreetMap contributors (see
`site/public/data/LICENSE-buildings.txt`). Heights come from OSM tags where mapped, otherwise from the
parcel's recorded story count in MPROP, otherwise an estimate (`pipeline/buildings.py`). The files hold
footprint geometry, a height and a neighborhood index, nothing else.

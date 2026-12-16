# Milwaukee 311 Wrapped 2026 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static, bilingual (EN/ES) Milwaukee 311 Wrapped site where every one of 190 neighborhoods gets an animated story, a stylized three.js map, a data-shaped 3D cheese, and pre-rendered share images.

**Architecture:** A Python + DuckDB pipeline runs once on a laptop, joins the city's 311 feed to address, property, parcel, neighborhood, permit and census data, and emits small JSON/binary files into `site/public/data/`. A Vite + TypeScript + three.js + GSAP front end reads those files. A Playwright script renders share images and per-neighborhood HTML (with link-preview tags) into `site/dist/`, which is deployed as static files to Vercel Pro.

**Tech Stack:** Python 3.12+, uv, DuckDB, geopandas/shapely/pyproj, pytest, jsonschema · Node 22+, Vite, TypeScript, three.js, GSAP, @vercel/analytics, Vitest, Playwright · Vercel CLI.

**Spec:** `docs/superpowers/specs/2026-12-16-milwaukee-311-wrapped-design.md` — read it before Task 1.

## Global Constraints

- Before using any library, framework, CLI or service API, look it up with Context7 (version pinned in `pyproject.toml` / `package.json`) and say which docs you checked. Applies to three.js, GSAP, Vite, Vitest, Playwright, geopandas, DuckDB, @vercel/analytics, Vercel CLI.
- **Never publish owner names** (`OWNER_NAME_*`, `OWNER_MAIL_ADDR`, etc. from MPROP). No emitted file may contain them; a test enforces this.
- Dots never sit on an exact parcel: deterministic jitter, 25–60 m from the parcel centroid. Dot popups show request type, month and street block ("2600 block of S Howell Ave"), never a full address.
- Exclude from neighborhood stories: titles starting `INFO ONLY:` (kept for the citywide "Burning Questions" chapter), `DNS X2268 Internal Transfer`, rows with `OBJECTDESC = 'null'`. Count every exclusion in the run report.
- Never use `CLOSEDDATETIME` for any speed/response claim.
- Data period: 2026-01-01 through the latest date in the final pull; the site shows the cutoff ("Jan 1 – Dec 15, 2026").
- Every visible string lives in `site/src/i18n/en.json` and `site/src/i18n/es.json`. Nothing hard-coded in components, 3D scenes or the share renderer.
- URLs: `/` and `/n/<slug>/` (English), `/es/` and `/es/n/<slug>/` (Spanish).
- Share sizes: link preview 1200×630, Stories 1080×1920, square 1080×1080; per neighborhood, per language (190 × 3 × 2 = 1,140).
- Budgets: first mobile load ≤ 1.5 MB total; each `neighborhoods/<slug>.json` ≤ 50 KB gzipped; ≥ 30 fps on a mid-range Android (use paprika `perf` with CPU throttle as the proxy), ≥ 60 fps desktop.
- `prefers-reduced-motion`: static cheese render, no camera flights, no kinetic type.
- Accessibility: every number on screen is real DOM text, WCAG AA contrast, keyboard navigable on desktop.
- Credit "City of Milwaukee Open Data" and "U.S. Census Bureau" on the site (CC-BY).
- Analytics: Vercel Web Analytics only (cookie-free). Custom event `share` with `{format, lang}`. Nothing stored per visitor.
- Conventional commits (`feat:`, `fix:`, `test:`, `chore:`, `ci:`, `docs:`).

## Review Focus

1. **New or renamed request types in the final data pull** → mapped to `other`, listed in the run report, never a crash. Test: Task 3 `test_unknown_title_maps_to_other`.
2. **Addresses that don't normalize** (intersections `N 27TH ST & W WELLS ST`, ranges `2400-2410 N ...`, units `#2`/`APT 3`, lowercase, trailing `, MILWAUKEE, WI, 53216-1528`) → ranges use the low number, units dropped, intersections counted as unlocated (citywide total yes, map/neighborhood no). Test: Task 2 parametrized cases.
3. **Neighborhoods with zero population or zero requests** → no divide-by-zero; `per1k` null; zero requests gets Colby with reason `quiet`. Test: Task 7 `test_zero_requests_is_quiet_colby`, Task 6 `test_zero_population_per1k_none`.
4. **"Use my location" denied, timed out, or outside Milwaukee** → friendly message in the current language, falls back to the neighborhood list. Test: Task 13 `locate.test.ts`.
5. **Devices without WebGL, or browsers whose Web Share can't send files** (desktop Firefox) → static chapter images, and Download + Copy link buttons. Tests: Task 14 `share.test.ts`, Task 15 `no-webgl.spec.ts`.

---

## File Structure

```
311-wrapped/
  pyproject.toml                    # uv project, package `pipeline`
  pipeline/
    sources.py      # SOURCES registry + fetch(name) -> Path (cached in data/raw/)
    address.py      # normalize_address, block_label
    categories.py   # load_categories, categorize
    geo.py          # projection, neighborhoods, parcel centroids, block pops, privacy_point
    enrich.py       # build_enriched(con) -> DuckDB table `requests`
    stats.py        # city_stats, neighborhood_stats
    cheese.py       # assign_cheeses
    emit.py         # write city.json, neighborhoods/*.json, map.json, dots.bin
    run.py          # orchestrator + run report
  data/
    raw/                            # downloads (gitignored)
    request_categories.csv          # hand-reviewed lookup
  schema/
    city.schema.json
    neighborhood.schema.json
  tests/pipeline/                   # pytest; fixtures in tests/pipeline/fixtures/
  site/
    package.json, vite.config.ts, tsconfig.json, index.html, render.html
    public/data/                    # pipeline output (committed)
    src/
      data/types.ts, data/load.ts
      i18n/en.json, i18n/es.json, i18n/i18n.ts
      router.ts
      design/tokens.css, design/base.css
      story/Story.ts, story/chapters/*.ts
      map/MapScene.ts, map/geometry.ts, map/dots.ts
      cheese/params.ts, cheese/CheeseModel.ts, cheese/reveal.ts
      locate/pip.ts, locate/locate.ts
      share/share.ts, share/analytics.ts
      fallback/capabilities.ts
      main.ts, render-main.ts
    scripts/build-pages.ts, scripts/render-share.ts, scripts/deploy.sh
    tests/unit/*.test.ts, tests/e2e/*.spec.ts
  .github/workflows/ci.yml
```

## Data contract (Tasks 8 and 9 both implement this; JSON Schemas in `schema/` are the source of truth)

`city.json`:
```json
{ "period": {"start": "2026-01-01", "end": "2026-12-15"},
  "total": 0, "avgPerDay": 0.0,
  "busiestDay": {"date": "2026-02-24", "count": 0}, "quietestDay": {"date": "...", "count": 0},
  "daily": [0],
  "excluded": {"infoOnly": 0, "internalTransfer": 0, "nullAddress": 0, "unlocated": 0},
  "infoOnlyTop": [{"title": "...", "count": 0}],
  "requestTypes": [{"title": "...", "labelEs": "...", "category": "pothole", "department": "...", "departmentEs": "..."}],
  "cheeseCounts": {"swiss": 0, "limburger": 0, "smoked_gouda": 0, "colby": 0, "brick": 0, "sharp_cheddar": 0, "fresh_curds": 0},
  "neighborhoods": [{"slug": "bay-view", "name": "Bay View", "cheese": "swiss", "requests": 0, "per1k": 0.0, "nonResidential": false}],
  "matchRate": 0.0 }
```
`neighborhoods/<slug>.json`:
```json
{ "slug": "bay-view", "name": "Bay View", "population": 0, "nonResidential": false,
  "requests": 0, "per1k": 0.0, "rankPer1k": 1, "rankTotal": 1, "rankOf": 190, "shareOfCity": 0.0,
  "busiestMonth": "2026-02",
  "topRequests": [{"t": 0, "count": 0}],
  "topDepartments": [{"name": "...", "nameEs": "...", "count": 0}],
  "categoryCounts": {"pothole": 0, "sanitation": 0, "lighting": 0, "yard": 0, "property": 0, "other": 0},
  "newConstructionPermits": 0,
  "cheese": {"type": "swiss", "reason": "overindex", "tastingNotes": [{"en": "pothole", "es": "bache"}],
             "rarity": 0, "shape": {"holes": 3, "rindDarkness": 0.0, "age": 0.0}},
  "dots": [{"x": 0, "y": 0, "t": 0, "m": 2, "b": "2600 S HOWELL AV"}] }
```
`t` = index into `city.requestTypes`. `x`,`y` = local projected meters (EPSG:32616 minus `map.json.origin`).

`map.json`: `{"origin": [x0, y0], "bounds": [minx, miny, maxx, maxy], "neighborhoods": [{"slug", "rings": [[[x, y]]]}], "water": [[[x, y]]], "streets": [[[x, y]]]}`.
`dots.bin`: all located requests citywide, 6 bytes each: `uint16 x, uint16 y` quantized to `bounds`, `uint8 category index` (order: pothole, sanitation, lighting, yard, property, other), `uint8 month` (1–12). Little-endian.

---

### Task 0: Repo skeleton and CI

**Files:**
- Create: `.gitignore`, `pyproject.toml`, `pipeline/__init__.py`, `tests/pipeline/test_smoke.py`, `site/` (Vite vanilla-ts), `site/tests/unit/smoke.test.ts`, `.github/workflows/ci.yml`, `README.md`

**Interfaces:**
- Produces: `uv run pytest`, `cd site && npm test` (Vitest), `npm run typecheck` (`tsc --noEmit`), `npm run build`.

- [ ] **Step 1:** `git init` at repo root; `.gitignore` covers `data/raw/`, `site/node_modules/`, `site/dist/`, `.vercel/`, `__pycache__/`, `.venv/`.
- [ ] **Step 2:** Create the uv project (`pyproject.toml`, deps: duckdb, geopandas, shapely, pyproj, requests, jsonschema; dev: pytest). Scaffold `site/` with Vite vanilla-ts; add three, gsap, @vercel/analytics; dev: vitest, @playwright/test, typescript.
- [ ] **Step 3:** Write smoke tests `test_smoke` (`assert True` importing `pipeline`) and `smoke.test.ts` (`expect(1).toBe(1)`). Run both: PASS.
- [ ] **Step 4:** `ci.yml`: on push to `main` and PRs; jobs: `uv run pytest -q`; `npm ci && npm run typecheck && npm test && npm run build` in `site/`.
- [ ] **Step 5:** Prove CI: push, break the smoke test, see red, revert, see green. Tell Tarik to enable branch protection on `main` requiring the CI check (manual GitHub setting).
- [ ] **Step 6:** Commit `chore: repo skeleton and CI`.

### Task 1: Source registry and cached fetch

**Files:** Create `pipeline/sources.py`, `tests/pipeline/test_sources.py`

**Interfaces:**
- Produces: `SOURCES: dict[str, Source]` where `Source = NamedTuple(url: str, filename: str)`; `fetch(name: str, raw_dir: Path = Path("data/raw"), force: bool = False) -> Path`.

Sources (exact keys): `requests_311` (CSV download of resource `bf2b508a-5bfa-49da-8846-d87ffeee020a`), `mai` (`9f905487-720e-4f30-ae70-b5ec8a2a65a1`), `mprop` (`0a2c7f31-cd15-4151-8222-09dd57d5f16d`), `parcels` (SHP resource "Parcel - Tax 2025" `a8880aaa-19b6-4d7b-90ce-6282688e8e98`), `neighborhoods` (`https://milwaukeemaps.milwaukee.gov/arcgis/rest/services/planning/special_districts/MapServer/4/query?where=1%3D1&outFields=NEIGHBORHD&outSR=4326&f=geojson`), `permits` (`828e9630-d7cb-42e4-960e-964eae916397` CSV; CR line endings), `blocks` (`https://www2.census.gov/geo/tiger/TIGER2020/TABBLOCK20/tl_2020_55_tabblock20.zip`, has `POP20`, `INTPTLAT20`, `INTPTLON20`, `COUNTYFP20`), `water` (`tl_2020_55079_areawater.zip`), `roads` (`tl_2020_55079_roads.zip`). Resolve CKAN download URLs via `package_show`; verify the TIGER field names when first downloaded.

- [ ] **Step 1:** Tests: `test_all_sources_registered` (the nine keys above exist); `test_fetch_skips_existing` (pre-create file in `tmp_path`, monkeypatch `requests.get` to raise, `fetch` returns the path without calling it); `test_fetch_force_redownloads`.
- [ ] **Step 2:** Run: FAIL (module missing). Implement. Run: PASS.
- [ ] **Step 3:** Run `uv run python -c "from pipeline.sources import fetch,SOURCES; [fetch(k) for k in SOURCES]"`; all nine files exist in `data/raw/`.
- [ ] **Step 4:** Commit `feat: source registry and cached fetch`.

### Task 2: Address normalization

**Files:** Create `pipeline/address.py`, `tests/pipeline/test_address.py`

**Interfaces:**
- Produces: `AddressKey = NamedTuple(house: int, dir: str, street: str, sttype: str | None)`; `normalize_address(raw: str | None) -> AddressKey | None`; `block_label(key: AddressKey) -> str` (house floored to 100, e.g. `"2600 S HOWELL AV"`).

Rules: uppercase; strip everything after the first comma; drop unit tokens (`#\S+`, `APT \S+`, `UNIT \S+`); ranges `2400-2410` use 2400; `&` or ` AND ` (intersection) → None; `null`/empty → None; street-type spellings normalized to MAI `STTYPE` codes (`AVE→AV`, `STREET→ST`, `BLVD→BL`, `PLACE→PL`, `COURT→CT`, `DRIVE→DR`, `ROAD→RD`, `TERRACE→TR`, `PARKWAY→PK`, `LANE→LA`, `CIRCLE→CR`; confirm each against distinct `STTYPE` values in MAI); ordinals `FIRST→1ST` … `TENTH→10TH`.

- [ ] **Step 1:** Parametrized test `test_normalize`:
  `"4141 N 47TH ST, MILWAUKEE, WI, 53216-1528"` → `(4141,"N","47TH","ST")`; `"3942 S 1ST PL"` → `(3942,"S","1ST","PL")`; `"2400-2410 N Teutonia Ave"` → `(2400,"N","TEUTONIA","AV")`; `"612 W ABBOTT AV #2"` → `(612,"W","ABBOTT","AV")`; `"N 27TH ST & W WELLS ST"` → None; `"null"` → None; `None` → None. `test_block_label`: `(2663,"S","HOWELL","AV")` → `"2600 S HOWELL AV"`.
- [ ] **Step 2:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 3:** Commit `feat: address normalization`.

### Task 3: Request categories lookup (needs Tarik's review)

**Files:** Create `data/request_categories.csv`, `pipeline/categories.py`, `tests/pipeline/test_categories.py`

**Interfaces:**
- Produces: `CATEGORIES = ("pothole","sanitation","lighting","yard","property","other")`; `Category = NamedTuple(title, category, department, department_es, label_es, note_en, note_es)`; `load_categories(path=Path("data/request_categories.csv")) -> dict[str, Category]`; `categorize(title: str, table) -> Category` (unknown → `other`, department `"Other"`, `label_es` = title, notes None).

CSV columns exactly: `title,category,department,department_es,label_es,note_en,note_es`. One row per distinct `TITLE` in the 311 data (309 as of 2026-12-16). `note_en`/`note_es` are short flavor words for tasting notes (e.g. Potholes → `pothole` / `bache`; Area Dark → `dark alley` / `callejón oscuro`); blank when a title shouldn't be a note (INFO ONLY, internal). Mapping per spec cheese table: potholes → pothole; litter/garbage/recycling/carts/missed collection → sanitation; street light out/area dark → lighting; brush/leaf pickup → yard; vacant/building/property/disrepair → property; everything else → other.

- [ ] **Step 1:** Tests: `test_unknown_title_maps_to_other`; `test_csv_categories_valid` (every row's category ∈ `CATEGORIES`); `test_csv_covers_all_titles` (loads distinct titles from `data/raw/` 311 CSV; skip if not fetched; asserts none missing).
- [ ] **Step 2:** Run: FAIL. Implement loader. Draft the CSV for all 309 titles (with Spanish columns).
- [ ] **Step 3:** Run: PASS.
- [ ] **Step 4:** **Checkpoint: Tarik reviews `data/request_categories.csv`** (categories and departments). Apply his edits.
- [ ] **Step 5:** Commit `feat: request category lookup`.

### Task 4: Geography

**Files:** Create `pipeline/geo.py`, `tests/pipeline/test_geo.py`, `tests/pipeline/fixtures/two_hoods.geojson`

**Interfaces:**
- Produces: `CRS = "EPSG:32616"`; `load_neighborhoods(path) -> GeoDataFrame[slug, name, geometry]` (projected; `name` title-cased with a small override dict for `Mc`/`St.`/acronyms; `slug` lowercase-hyphenated, unique); `parcel_centroids(shp_path) -> DataFrame[taxkey, x, y]`; `block_populations(zip_path, hoods) -> DataFrame[slug, population]` (Milwaukee County blocks, `COUNTYFP20 == "079"`, interior point → neighborhood, sum `POP20`); `assign_neighborhood(points: DataFrame[x, y], hoods) -> Series[slug | None]`; `privacy_point(x: float, y: float, key: str) -> tuple[float, float]` (sha256(key) → angle and radius in [25, 60] m).

- [ ] **Step 1:** Tests: `test_slugs_unique_and_names_titlecased` (fixture: `"MCKINLEY PARK"` → `"McKinley Park"`, `"mckinley-park"`); `test_assign_neighborhood` (point inside fixture hood A → `"a"`, outside both → None); `test_privacy_point_distance` (100 keys: distance ∈ [25, 60]); `test_privacy_point_deterministic`; `test_block_populations_sums` (fixture blocks).
- [ ] **Step 2:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 3:** Real-data check: `load_neighborhoods` on `data/raw` returns 190 rows with unique slugs.
- [ ] **Step 4:** Commit `feat: geography helpers`.

### Task 5: Enrich 311 requests

**Files:** Create `pipeline/enrich.py`, `tests/pipeline/test_enrich.py`, fixtures `tests/pipeline/fixtures/{requests.csv,mai.csv,mprop.csv,permits.csv}`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: `build_enriched(con: duckdb.DuckDBPyConnection, raw_dir: Path, hoods, centroids, categories) -> EnrichReport`, which creates DuckDB table `requests(id, date DATE, month INT, title, category, department, info_only BOOL, excluded_reason TEXT NULL, taxkey NULL, slug NULL, x NULL, y NULL, block TEXT NULL)` and table `permits_new(slug, date)` (Permit Type contains `New Construction`, Date Opened in period). `EnrichReport = NamedTuple(total, info_only, internal_transfer, null_address, unlocated, matched, match_rate)`. `x, y` are already privacy-jittered (key = row id). MPROP is used for joins only; **no owner columns are selected.**

Join: normalized key → MAI (`HSE_NBR`,`DIR`,`STREET`,`STTYPE`; if no hit with type, retry without `STTYPE`) → `TAXKEY` → parcel centroid → `assign_neighborhood`.

- [ ] **Step 1:** Tests on fixtures: `test_report_counts` (fixture has 1 INFO ONLY, 1 internal transfer, 1 null, 1 intersection, 3 matchable → matched 3); `test_no_owner_columns` (`requests` columns contain no `OWNER`); `test_type_fallback_match` (MAI row lacks `STTYPE` → still matched); `test_permits_new_construction_only`.
- [ ] **Step 2:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 3:** Real data: print `EnrichReport`. Target `match_rate ≥ 0.90` among non-excluded rows. If lower, add normalization rules in Task 2 (with tests) until it is, or report the ceiling to Tarik.
- [ ] **Step 4:** Commit `feat: enrich 311 requests`.

### Task 6: Stats

**Files:** Create `pipeline/stats.py`, `tests/pipeline/test_stats.py`

**Interfaces:**
- Produces: `city_stats(con) -> dict` (fields of `city.json` except `requestTypes`, `cheeseCounts`, `neighborhoods`); `neighborhood_stats(con, populations) -> list[dict]` (fields of `neighborhoods/<slug>.json` except `cheese` and `dots`). Constants: `POP_FLOOR = 500`. `nonResidential = population < POP_FLOOR`; `per1k = None` if `nonResidential`; `rankPer1k` among residential only (1 = highest); `rankTotal` among all; `rankOf = 190` (count of neighborhoods); `topRequests` top 5 by count excluding INFO ONLY; `topDepartments` top 5; `busiestMonth` `YYYY-MM`; `infoOnlyTop` top 5 INFO ONLY titles.

- [ ] **Step 1:** Tests on a small in-memory DuckDB table: `test_zero_population_per1k_none`; `test_nonresidential_excluded_from_per1k_rank`; `test_busiest_and_quietest_day`; `test_daily_length_matches_period`; `test_top_requests_exclude_info_only`.
- [ ] **Step 2:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 3:** Commit `feat: city and neighborhood stats`.

### Task 7: Cheese assignment

**Files:** Create `pipeline/cheese.py`, `tests/pipeline/test_cheese.py`

**Interfaces:**
- Consumes: Task 6 dicts (with `categoryCounts`, `per1k`, `nonResidential`, `newConstructionPermits`, `requests`) and per-title counts per neighborhood.
- Produces: `assign_cheeses(hoods: list[dict], city_category_counts: dict, title_counts: dict[str, dict[str,int]], categories) -> dict[str, dict]` (slug → `cheese` object per the data contract). Constants: `CATEGORY_FLOOR = 25`, `CHEDDAR_TOP_FRACTION = 0.10`, `CURDS_MIN_PERMITS = 3`, `MAX_CHEESE_SHARE = 0.30`, `NOTE_FLOOR = 10`, `CHEESE_BY_CATEGORY = {"pothole":"swiss","sanitation":"limburger","lighting":"smoked_gouda","yard":"colby","property":"brick"}`.

Rules in priority order: (1) `newConstructionPermits ≥ 3` → `fresh_curds`, reason `permits`; (2) residential and in top 10% by `per1k` → `sharp_cheddar`, reason `volume`; (3) highest over-index among the five non-`other` categories with count ≥ 25 → reason `overindex`; (4) else the largest non-`other` category → reason `largest`; (5) zero requests → `colby`, reason `quiet`. Over-index = (hood category count / hood total) ÷ (city category count / city total). `tastingNotes`: top 3 titles by title-level over-index with count ≥ 10 that have a note. `rarity` = number of neighborhoods with the same cheese. `shape`: `holes = round(3 + 57 * p_pothole)`, `rindDarkness = p_lighting`, `age = p_volume`, where `p_*` is the percentile rank (0–1) of pothole count, lighting share, and per1k (raw total for non-residential) across neighborhoods.

- [ ] **Step 1:** Tests: `test_curds_beats_cheddar`; `test_cheddar_requires_residential`; `test_overindex_not_raw_top` (hood whose top title is potholes but over-indexes on lighting → `smoked_gouda`); `test_category_floor` (over-index winner with 24 requests skipped); `test_zero_requests_is_quiet_colby`; `test_holes_range` (3 ≤ holes ≤ 60); `test_tasting_notes_max_three_with_notes`.
- [ ] **Step 2:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 3:** Real data: print the cheese distribution. If any cheese exceeds 30% of neighborhoods, tune `CATEGORY_FLOOR` / `CHEDDAR_TOP_FRACTION` (document the final values in the decision log `docs/decisions/003-cheese-by-over-index.md`). Report how many earned Curds (spec expects ~5–10).
- [ ] **Step 4:** Commit `feat: cheese assignment`.

### Task 8: Emit files and orchestrate

**Files:** Create `pipeline/emit.py`, `pipeline/run.py`, `schema/city.schema.json`, `schema/neighborhood.schema.json`, `tests/pipeline/test_emit.py`; output `site/public/data/`

**Interfaces:**
- Consumes: Tasks 4–7.
- Produces: `emit(out_dir: Path, city: dict, hoods: list[dict], map_geo: dict, dots: np.ndarray) -> None`; `build_map(hoods_gdf, water_zip, roads_zip) -> dict` (simplify tolerance chosen so `map.json` ≤ 400 KB gzipped; roads: MTFCC `S1100`, `S1200`, plus `S1400` only if the budget allows; water clipped to the city bounds plus a lakefront margin); `python -m pipeline.run` prints the `EnrichReport`, exclusion counts, unknown titles, cheese distribution, file sizes.

- [ ] **Step 1:** Tests: `test_outputs_validate_schema` (fixture run → every JSON validates against `schema/`); `test_no_owner_strings` (no emitted file contains any `OWNER_NAME_1` value from the fixture MPROP); `test_dots_bin_layout` (len divisible by 6; decoding the first record round-trips within 1 m); `test_neighborhood_json_size` (≤ 50 KB gzipped on fixtures).
- [ ] **Step 2:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 3:** `uv run python -m pipeline.run`: 190 neighborhood files, all budgets met, report saved to `data/run-report.txt` (committed).
- [ ] **Step 4:** Commit `feat: emit site data` (includes `site/public/data/`).

### Task 9: Site foundation (types, loading, routing, i18n)

**Files:** Create `site/src/data/types.ts`, `site/src/data/load.ts`, `site/src/router.ts`, `site/src/i18n/{en.json,es.json,i18n.ts}`, `site/tests/unit/{router,i18n,load}.test.ts`

**Interfaces:**
- Produces: TS types `City`, `Neighborhood`, `MapGeo`, `CheeseType` mirroring the data contract; `loadCity(): Promise<City>`, `loadNeighborhood(slug): Promise<Neighborhood>`, `loadMap(): Promise<MapGeo>`, `loadDots(): Promise<DataView>`; `parseRoute(pathname: string): {lang: "en"|"es", slug: string | null}`; `routeFor(lang, slug | null): string`; `detectLang(navigatorLanguages: readonly string[], pathname: string): "en"|"es"` (path wins; else `es*` → es); `t(key: string, vars?: Record<string, string|number>): string`; `setLang(lang)`; `formatNumber(n)` (locale-aware).

- [ ] **Step 1:** Tests: `parseRoute("/es/n/bay-view/")` → `{lang:"es",slug:"bay-view"}`; `parseRoute("/")` → `{lang:"en",slug:null}`; `detectLang(["es-MX"], "/")` → `"es"`; `detectLang(["es-MX"], "/n/x/")` → `"en"`; `t("hello", {name:"MKE"})` interpolates; `test_en_es_same_keys` (every key in `en.json` exists in `es.json` and vice versa); `load.test.ts` parses `site/public/data/neighborhoods/<first slug>.json` into the `Neighborhood` shape.
- [ ] **Step 2:** Run: FAIL. Implement. Run: PASS. `npm run typecheck` clean.
- [ ] **Step 3:** Commit `feat: site data, routing, i18n`.

### Task 10: Visual design system (use /impeccable)

**Files:** Create `site/src/design/tokens.css`, `site/src/design/base.css`, `site/src/story/Story.ts` (card shell), `docs/design/README.md` (the decisions)

**Interfaces:**
- Produces: CSS custom properties (colors, type scale, spacing, motion durations), `.card` full-screen portrait layout that widens on desktop (≥ 900 px: two-column, card text left, 3D right), `Story` class: `new Story(root: HTMLElement, chapters: Chapter[])` where `Chapter = {id: string, render(el: HTMLElement, ctx: StoryContext): void, enter?(): void, leave?(): void}`; `StoryContext = {city, hood?, lang, t}`. Chapter navigation: vertical scroll-snap (one card per viewport), with swipe on touch; `enter`/`leave` via IntersectionObserver.

- [ ] **Step 1:** Invoke `/impeccable` with the spec's intent and the cheese/Milwaukee/Lake Michigan brief; decide palette, display and text typefaces (with Spanish glyph support), motion rules. Record them in `docs/design/README.md`.
- [ ] **Step 2:** Playwright test `story-shell.spec.ts`: at 390×844 and 1440×900, three placeholder chapters each fill the viewport; ArrowDown moves to the next on desktop; no horizontal scroll.
- [ ] **Step 3:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 4:** Commit `feat: design system and story shell`.

### Task 11: Map scene (three.js)

**Files:** Create `site/src/map/geometry.ts`, `site/src/map/dots.ts`, `site/src/map/MapScene.ts`, `site/tests/unit/{geometry,dots}.test.ts`

**Interfaces:**
- Consumes: `MapGeo`, `loadDots`, `City.neighborhoods[].per1k`.
- Produces: `tileHeight(per1k: number | null, maxPer1k: number): number` (null → base height 0.2; else 0.2 + 2.8 × per1k/max, scene units); `decodeDots(view: DataView, bounds): Float32Array` (xy pairs) and `dotCategories(view): Uint8Array`; `class MapScene { constructor(canvas: HTMLCanvasElement, geo: MapGeo, city: City); flyTo(slug: string | null, opts?: {instant?: boolean}): Promise<void>; highlightCategory(cat: number | null): void; showNeighborhoodDots(hood: Neighborhood | null): void; onDotTap(cb: (dotIndex: number) => void): void; dispose(): void }`. Citywide view draws `dots.bin`; once a neighborhood is selected, `showNeighborhoodDots` draws `hood.dots` as a second `InstancedMesh`, and `onDotTap` reports an index into `hood.dots` (only those are tappable). Neighborhood tiles via `ExtrudeGeometry` with a waxy material; water plane glowing; streets as faint lines; dots as a single `InstancedMesh`. `flyTo` dims the other tiles; `instant` is used under reduced motion.

- [ ] **Step 1:** Before coding, invoke the paprika3d `threejs-game` skill (open/look/verify workflow); expose `window.__map` for inspection.
- [ ] **Step 2:** Unit tests: `tileHeight(null, 100)` = 0.2; `tileHeight(100, 100)` = 3.0; `decodeDots` round-trips a 2-record buffer within quantization error.
- [ ] **Step 3:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 4:** Verify with paprika `open` + `look` at 390×844 (phone) and 1440×900: whole city visible, lake on the east, tiles extruded; `flyTo("bay-view")` frames Bay View. `perf` with CPU throttle: ≥ 30 fps.
- [ ] **Step 5:** Commit `feat: stylized map scene`.

### Task 12: Cheese model and reveal

**Files:** Create `site/src/cheese/params.ts`, `site/src/cheese/CheeseModel.ts`, `site/src/cheese/reveal.ts`, `site/tests/unit/params.test.ts`

**Interfaces:**
- Consumes: `Neighborhood.cheese`.
- Produces: `cheeseLook(type: CheeseType): {paste: string, rind: string, gloss: number, texture: "smooth"|"crumbly"|"curd"|"eyes"}`; `buildCheese(c: Neighborhood["cheese"], seed: string): THREE.Group` (wedge, or a pile of curds for `fresh_curds`; hole count = `shape.holes` placed deterministically from `seed`; rind darkness lerps by `rindDarkness`; age adds surface crumble); `revealTimeline(group, opts: {reducedMotion: boolean, onCount: (n: number) => void}): gsap.core.Timeline` (wheel rolls in → wedge cut → holes punch in one at a time while `onCount` ticks to `shape.holes` → rind darkens). Under reduced motion, return a zero-duration timeline that sets the final state.

- [ ] **Step 1:** Tests: every `CheeseType` has a `cheeseLook`; `buildCheese` with `holes: 12` yields 12 hole meshes (or 12 subtracted cavities; pick one and test the count); same seed → identical hole positions; reduced-motion timeline duration is 0.
- [ ] **Step 2:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 3:** paprika `look`: all seven cheeses side by side are distinct at thumbnail size; two Swiss with different `shape` values look visibly different.
- [ ] **Step 4:** Commit `feat: procedural cheese and reveal`.

### Task 13: Story chapters, locate, and kinetic type

**Files:** Create `site/src/story/chapters/{title,citywide,questions,pick,yourHood,topRequests,cheese,summary}.ts`, `site/src/locate/{pip.ts,locate.ts}`, `site/src/main.ts`, `site/tests/unit/{pip,locate}.test.ts`, `site/tests/e2e/story.spec.ts`

**Interfaces:**
- Consumes: Tasks 9–12.
- Produces: `pointInPolygon([x, y], rings): boolean`; `findNeighborhood(lonLat: [number, number], geo: MapGeo): string | null` (projects lon/lat to the map's EPSG:32616 local frame; projection code via a small UTM function, no extra dependency); `locate(geo, getPosition = navigator.geolocation.getCurrentPosition): Promise<{slug} | {error: "denied"|"timeout"|"outside"}>` (timeout 10 s).

Chapter order (spec chapters 1, 2, 4, 6–10): title → citywide (total, average per day, busiest/quietest day, daily chart as SVG with real text) → Milwaukee's Burning Questions (`infoOnlyTop`) → pick your neighborhood (Use my location, tap map, searchable list) → your neighborhood (total, rank per 1,000 or "mostly non-residential", share of city) → top 5 requests and departments → your cheese (reveal, tasting notes, rarity line) → summary + share. The your-neighborhood chapter shows a dot popup on tap: request type (`requestTypes[t]` label in the current language), month, and `t("dot.block", {block: b})`. The summary chapter carries the credits line ("City of Milwaukee Open Data", "U.S. Census Bureau") and the data cutoff. Kinetic type with GSAP, disabled under reduced motion. Period cutoff text from `city.period.end`.

- [ ] **Step 1:** Unit tests: `pointInPolygon` inside/outside/hole cases; `locate` with a stub returning denied → `{error:"denied"}`, a point in Chicago → `{error:"outside"}`, a point in a fixture hood → its slug.
- [ ] **Step 2:** e2e `story.spec.ts` (390×844, EN and ES): `/n/<slug>/` shows the hood name, total requests from its JSON, cheese name, the credits line, and a Share button; tapping a dot (via `window.__map`) shows a popup with no house number other than the block; `/es/n/<slug>/` shows Spanish copy (compare against `es.json` values); denied geolocation shows the fallback list.
- [ ] **Step 3:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 4:** Draft all `en.json` / `es.json` copy (Spanish written for Milwaukee's south side, not literal). **Checkpoint: Tarik reviews English copy naming neighborhoods; native Spanish reviewer pass is a launch gate (Task 16).**
- [ ] **Step 5:** Commit `feat: story chapters and locate`.

### Task 14: Share images, per-neighborhood pages, share button, analytics

**Files:** Create `site/render.html`, `site/src/render-main.ts`, `site/scripts/build-pages.ts`, `site/scripts/render-share.ts`, `site/src/share/{share.ts,analytics.ts}`, `site/tests/unit/share.test.ts`, `site/tests/e2e/pages.spec.ts`

**Interfaces:**
- Produces: `render.html?slug=&lang=&format=og|story|square` draws the share layout (name, cheese hero, verdict "YOU'RE SWISS." / Spanish, one surprising number, rank, "What's your hood?", site URL) and sets `window.__renderReady = true`; `render-share.ts` (run against `vite preview`) writes `dist/share/<lang>/<slug>-<format>.png` at the exact sizes; `build-pages.ts` writes `dist/n/<slug>/index.html` and `dist/es/n/<slug>/index.html` from `dist/index.html` with `<title>`, `og:title`, `og:description`, `og:image` (absolute URL from env `SITE_URL`), `twitter:card=summary_large_image`, `<html lang>`; `shareNeighborhood(slug, lang, format, deps = {navigator, fetch}): Promise<"shared"|"downloaded"|"copied">` (uses `navigator.share({files})` only when `navigator.canShare({files})` is true, else download + copy link); `trackShare(format, lang)` → `track("share", {format, lang})`.

- [ ] **Step 1:** Unit tests (`share.test.ts`): `canShare` true → calls `share` with one PNG `File`; `canShare` missing → returns `"downloaded"` and triggers an anchor download; clipboard copy contains `/n/<slug>/` (or `/es/n/<slug>/`); `trackShare` called once per share.
- [ ] **Step 2:** e2e `pages.spec.ts`: after build + build-pages, `dist/n/<slug>/index.html` has `og:image` ending `/share/en/<slug>-og.png`; render script output for one slug has the three exact pixel sizes.
- [ ] **Step 3:** Run: FAIL. Implement. Run: PASS.
- [ ] **Step 4:** Look at three rendered images (EN Swiss, ES Curds, a non-residential hood) at 25% size: verdict and number still readable. Show them to Tarik.
- [ ] **Step 5:** Commit `feat: share images, pages, share button`.

### Task 15: Fallbacks, budgets, accessibility

**Files:** Create `site/src/fallback/capabilities.ts`, `site/tests/unit/capabilities.test.ts`, `site/tests/e2e/{no-webgl,reduced-motion,budget,a11y}.spec.ts`

**Interfaces:**
- Produces: `hasWebGL(): boolean`; `prefersReducedMotion(): boolean`. Without WebGL, map and cheese chapters show the pre-rendered `share/<lang>/<slug>-square.png` and a static city image (rendered by `render-share.ts` as `share/<lang>/city.png`) instead of canvases.

- [ ] **Step 1:** Tests: `no-webgl.spec.ts` (WebGL disabled via init script → story completes, images shown, no console errors); `reduced-motion.spec.ts` (`reducedMotion: "reduce"` → cheese final state visible immediately, no GSAP tweens running); `budget.spec.ts` (first load of `/n/<slug>/` transfers ≤ 1.5 MB, measured from Playwright network events); `a11y.spec.ts` (axe-core: no serious/critical violations on title, your-hood and cheese chapters; key numbers are DOM text).
- [ ] **Step 2:** Run: FAIL where expected. Implement. Run: PASS.
- [ ] **Step 3:** Commit `feat: fallbacks, budgets, a11y`.

### Task 16: Deploy

**Files:** Create `site/scripts/deploy.sh`, `docs/RUNBOOK.md`

**Interfaces:**
- Produces: `deploy.sh [--prod]`: `uv run python -m pipeline.run` (optional flag `--skip-data`) → `npm run build` → `build-pages` → `render-share` → `vercel deploy dist` (static output; check current Vercel CLI docs for deploying a prebuilt static folder) → prints the URL.

- [ ] **Step 1:** Ask Tarik for the `*.vercel.app` project name; set `SITE_URL`. Link the project with `vercel link` (Pro team).
- [ ] **Step 2:** Enable Vercel Web Analytics for the project.
- [ ] **Step 3:** Preview deploy (no `--prod`). Verify: `/`, `/n/<slug>/`, `/es/n/<slug>/` load; `curl` one page and confirm `og:image` URL returns 200 PNG; paste a link into a link-preview checker and see the cheese image.
- [ ] **Step 4:** Launch gates, all required: native Spanish review done; Tarik approved neighborhood copy; CI green; final data pull run with the cutoff date shown on site; `data/run-report.txt` shows match rate ≥ 90% and no cheese > 30%.
- [ ] **Step 5:** **Ask Tarik before the production deploy** (public, hard to un-share). Then `deploy.sh --prod`.
- [ ] **Step 6:** Write `docs/RUNBOOK.md` (how to refresh data and redeploy). Commit `chore: deploy script and runbook`.

### Task 17 (stretch, only after Task 16 is solid): Hook, awards, tap-a-hole, cheese board

Each is its own commit with its own test; skip any that the data doesn't support.
- **Milwaukee hook chapter:** test candidate hooks (first big snowfall, Bucks playoff nights, Summerfest week, leaf season peak) against `daily`; ship one only if the difference is ≥ 10% and holds up; e2e asserts the chapter's number matches `city.json`.
- **Neighborhood awards:** 3 joke awards computed in `stats.py` (test: winners are argmax of their metric among residential hoods); "just for fun" disclaimer string in both languages.
- **Tap a hole:** `CheeseModel` raycast → `MapScene.highlightCategory(0)`; unit test the hole-to-category mapping.
- **Cheese board:** `?vs=<slug>` shows both cheeses; e2e asserts both names render.

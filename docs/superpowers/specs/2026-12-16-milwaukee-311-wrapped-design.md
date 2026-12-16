# Milwaukee 311 Wrapped 2026 — Design

Status: draft for approval (builder check done) · 2026-12-16
Reference: NYC 311 Wrapped — https://wrapped.theopendatalab.org/11414.html

## Intent

A Milwaukee version of NYC 311 Wrapped, for every Milwaukeean. A resident picks their
neighborhood and gets a short, animated story of what their neighborhood reported to the
city in 2026, told through a stylized 3D map of Milwaukee and a signature artifact:
**their neighborhood's cheese**. It ends in a bold share image built to be posted and to
pull friends in ("What's your hood?").

Why it works: Wrapped-style year-end recaps are a proven share format; cheese is an
instantly Wisconsin, funny, visual hook that NYC's version (a sound/instrument) can't match.

## Goals

- Every Milwaukee neighborhood gets a story that feels specific to it, not a template with numbers swapped.
- Looks great on phones (portrait, primary) and desktop.
- Exciting UX: stylized three.js map, dynamic animated type, a 3D cheese the data visibly shapes.
- Share image that is bold, readable at thumbnail size, and drives clicks.
- Honest with the data: fun framing, but no claim the data can't support.

## Non-goals

- Per-person or per-household stories. The data has no people in it; "your story" = your neighborhood.
- Street-level zoom or a general-purpose map.
- Live/real-time data. This is a year-end snapshot.
- Accounts, logins, comments, or storing anything about visitors.

## Anti-goals (failure even if it technically works)

- Exposing individual households: a dot on a specific house labeled "rats" or "building in disrepair".
- Publishing property owner names (present in the source property file).
- Most neighborhoods getting the same cheese.
- A janky, hot, slow experience on a mid-range Android phone.
- A share image that is just a screenshot with small text.

## Constraints

- Data: City of Milwaukee open data only for v1 (plus US Census population). CC-BY license → credit "City of Milwaukee Open Data" on the site.
- Hosting: static files on Vercel. Tarik is on Vercel Pro.
- Timeline (Tarik): **launch as soon as it's done**, like NYC did; no waiting for year end. Data = 2026-01-01 through the day of the final data pull. The site states the cutoff plainly ("Jan 1 – Dec 15, 2026"). Before launch, re-run the pipeline once to pick up the latest data.

## Data: what exists (verified 2026-12-16)

Source portal: https://data.milwaukee.gov (CKAN; datastore SQL API at `/api/3/action/datastore_search_sql`).

| Dataset | Resource id | What it gives us |
|---|---|---|
| Call Center Data (Current) — the 311 feed (Unified Call Center) | `bf2b508a-5bfa-49da-8846-d87ffeee020a` | 68,261 rows, 2026-01-01 → 2026-12-15. Fields: `CREATIONDATE`, `OBJECTDESC` (address), `TITLE` (request type, 309 distinct), `CLOSEDDATETIME`, `CASECLOSUREREASONDESCRIPTION`. No coordinates, no department. |
| Master Address Index (MAI) | `9f905487-720e-4f30-ae70-b5ec8a2a65a1` | 334,618 addresses → `TAXKEY`, `ZIP_CODE`, `WARD`. Split fields `HSE_NBR`, `DIR`, `STREET`, `STTYPE`, `UNIT_NBR`. |
| Master Property File (MPROP) | `0a2c7f31-cd15-4151-8222-09dd57d5f16d` | 159,950 parcels by `TAXKEY` → `GEO_TRACT`, `GEO_BLOCK`, `GEO_ZIP_CODE`, `GEO_ALDER`, `GEO_POLICE`, `GEO_FIRE`, `DPW_SANITATION`, `YR_BUILT`, `BLDG_TYPE`, `OWN_OCPD`, `TAX_DELQ`, `BI_VIOL`, `RAZE_STATUS`. Also owner names — **never publish**. |
| Parcel outlines | dataset `parcel-outlines` (SHP "ParcelPolygonTax", Esri REST `property/parcels_mprop`) | Parcel polygons by tax key → centroid coordinates. |
| Neighborhoods | dataset `neighborhoods` (Esri REST `planning/special_districts/MapServer/4`) | **190** named neighborhoods (field `NEIGHBORHD`, uppercase, e.g. `NEW COELN`). Verified 2026-12-16. |
| Building permits | dataset `buildingpermits`, resource `828e9630-d7cb-42e4-960e-964eae916397` (CSV download; datastore SQL returns 0 rows; file uses CR line endings) | Fields: `Date Opened`, `Address`, `Record ID`, `Permit Type`, `Status`, `Date Issued`, `Construction Total Cost`, `Use of Building`, `Dwelling units impact`. Only 16,685 rows across all years and **56 "New Construction" permits opened in 2026** (checked 2026-12-16). The file looks partial, but that's an inference. |
| Others available for later chapters | `wibr` (crime), `traffic_crash`, `restaurant-and-food-service-inspections`, `bublr`, `property-sales-data`, `2024-city-of-milwaukee-high-injury-network` | Not inspected. Out of scope for v1 unless time allows. |

Measured facts that shape the design:

- **Address match:** random sample of 1,000 non-INFO-ONLY requests, naive exact match on house number + direction + street name against MAI → **835 matched (83.5%)**. Normalization (suffix spellings, units, `1ST`/`FIRST`) should raise it; untested.
- **Missing addresses:** 15,588 rows have `OBJECTDESC = 'null'`.
- **INFO ONLY:** 10,962 rows have titles starting `INFO ONLY:`; 8,688 of those have no address. Example: "Garbage Collection Day Information Request" = 1,079.
- **Closure data is not a speed signal.** Only 27,813 rows (41%) have a close date; potholes 2% closed; when closed, average gap is under 1 day even for cart replacements. Reads as call-center hand-off, not work done. **Do not use for any "how fast did the city respond" claim.**
- Top request types 2026: Potholes 4,288 · Brush Pickup 4,127 · Area Dark 3,855 · Street Light Out 2,979 · Leaf Pickup 2,804 · Scattered Litter (private property) 2,454.
- `DNS X2268 Internal Transfer` (1,143) is an internal routing artifact → exclude from stories.
- Historical archive (`abdfe983-…`) not reachable via datastore SQL (timed out / empty); CSV download exists. Year-over-year is out of scope for v1.

## Approaches considered

**Overall build**
1. **Fully static, all precomputed (chosen — Tarik).** One-time data pipeline → small per-neighborhood JSON + map geometry → static front end → pre-rendered share images per neighborhood → Vercel. Cost: data refresh = re-run pipeline + redeploy; fine for a snapshot.
2. Static front end + small server pulling live city data and rendering share images on demand. Always fresh, but the city API was slow/timed out during research and it adds launch-day failure points.
3. Full app framework (Next.js). Rejected: features not needed.

**Map**
- **A. three.js only, from city boundary files (chosen — Tarik).** Full stylistic control, no tile service or API keys, small download. No street-level zoom (which we avoid for privacy anyway).
- B. MapLibre + three.js layer: real zoomable streets; needs tile hosting, heavier, looks like a normal map.
- C. deck.gl: fast but generic dashboard look.

## Decided (by Tarik)

- Milwaukee version of NYC 311 Wrapped, for every Milwaukeean.
- Stylized three.js maps, dynamic animated type, mobile + desktop.
- Neighborhood → cheese system, cheese rendered in three.js (replaces NYC's sound).
- The cheese table below (approved).
- Bold, dynamic, engagement-driving share image.
- Approach 1 (static, precomputed) and Map A (three.js only).
- Deploy on Vercel (Pro).
- Launch when done, data through the latest pull (not year end).
- Tarik publishes it personally, on a `*.vercel.app` URL. Tarik reviews all copy that names neighborhoods.
- English and Spanish at launch.
- Fresh Curds = new-construction building permits (approved).

## The cheese system

Approved table (Fresh Curds rule changed after research — see note):

| Request pattern | Cheese | Why |
|---|---|---|
| Potholes | Swiss | holes = potholes |
| Litter, garbage, missed pickups, carts | Limburger | the stinky one |
| Street lights out, area dark | Smoked Gouda | dark rind |
| Brush and leaf pickup | Colby | mild, yard energy |
| Vacant buildings, property/building complaints | Brick | invented in Wisconsin |
| Very high requests per 1,000 residents | Sharp Cheddar | sharp-eyed neighborhood |
| Most new-construction building permits | Fresh Curds | freshest neighborhood |

Note: Fresh Curds was "city closes requests fast"; closure data can't support that (see above).
Tarik approved Curds = new-construction permits. With only 56 such permits citywide in 2026, Curds
is the **rare, "legendary" cheese** (Claude's call): it goes only to neighborhoods with at least 3
new-construction permits in 2026 (expect roughly 5–10), and it overrides the category cheese.

**Scoring (Claude's call, builder may tune):**
- Map each of the 309 request types to one category (pothole / sanitation / lighting / yard / property / other) in a hand-reviewed lookup table (`data/request_categories.csv`, columns: `title, category, department`). Claude drafts, Tarik reviews.
- For each neighborhood, compute each category's **over-index**: neighborhood share of that category ÷ citywide share. The cheese is the category with the highest over-index, with a minimum count floor (e.g. ≥ 25 requests in that category) so tiny numbers don't win.
- Sharp Cheddar: neighborhoods in the top ~10% by requests per 1,000 residents take Cheddar regardless of mix. Fresh Curds: see the rare-cheese rule above. Priority if several apply: Curds > Cheddar > category cheese.
- Target distribution: no cheese covers more than ~30% of neighborhoods. Tune thresholds against real data until true.

**What the data shapes on the 3D cheese:** hole count/size ← potholes; rind darkness ← lighting requests; age/texture/sharpness ← total volume; color/gloss per cheese type. Two neighborhoods with the same cheese must look visibly different.

**Around the cheese:**
- Reveal animation: wheel rolls in → wedge cut → holes punch in one at a time with a ticking counter; rind darkens. The animation explains the data.
- Tasting notes: cheese + top 3 over-indexed request types phrased as flavors ("Notes of pothole, dark alley, a hint of brush pile").
- Rarity line: "Only 4 neighborhoods are Brick."
- Tap a hole → highlights the matching request dots on the map.
- Stretch: cheese board — a friend's link shows their cheese beside yours.

## The story (chapter order — Claude's proposal, adapted from NYC)

1. Title: "Milwaukee 311 Wrapped 2026" in kinetic type.
2. Citywide: total requests; busiest and quietest day; daily chart (tap/hover).
3. One Milwaukee hook (NYC used Knicks games vs noise). Candidates: first big snowfall, Bucks playoff nights, Summerfest week, leaf season peak. Builder picks the one the data actually supports; drop if none does.
4. "Milwaukee's Burning Questions": top INFO ONLY questions, led by garbage day.
5. Neighborhood Awards: 3 joke citywide awards (e.g. Pothole Capital, Darkest Streets, Leaf Pile Champions) with a "just for fun" disclaimer.
6. Pick your neighborhood: map fly-in.
7. Your neighborhood: total, rank by requests per 1,000 residents, share of city.
8. Top 5 requests and top departments.
9. Your cheese: reveal, tasting notes, rarity.
10. Summary card + share.

## Map (Map A)

- Milwaukee as a stylized 3D model with a cheese-wax material feel: neighborhoods as extruded tiles (height = requests per 1,000 residents), Lake Michigan as a glowing plane on the east edge, Milwaukee/Menomonee/Kinnickinnic rivers, faint street grid, request dots drawn with instancing (one mesh, many copies) so tens of thousands stay smooth on phones.
- Choosing your neighborhood flies the camera in and dims the rest.
- Geometry simplified once in the pipeline and projected to local flat coordinates.

**Privacy rules for dots (Claude's call):** dots never sit on an exact parcel. Snap to census block centroid or jitter ~50 m. Tapping a dot shows request type, month, and street block ("2600 block of S Howell Ave"), never a full address.

## Finding your neighborhood (Claude's call)

- "Use my location": browser geolocation → point-in-polygon on the device; location never leaves the phone.
- Or tap the map, or search a neighborhood list.
- No typed-address lookup in v1 (would require shipping a large address index or a third-party geocoder).
- Each neighborhood has its own URL (e.g. `/n/bay-view`) so share links open straight to it.

## Share

- Pre-render, per neighborhood at build time: link-preview image (1200×630, for iMessage/X/Facebook unfurls), Stories image (1080×1920), square image (1080×1080).
- Image content: neighborhood name, the 3D cheese as hero, one bold verdict ("YOU'RE SWISS."), one surprising number, rank, challenge line ("What's your hood?"), URL.
- Mobile: Share button uses the native share sheet with the image file attached (Web Share API); fallback: download image + copy link.
- Must read at thumbnail size: few words, very large type, high contrast.

## Data pipeline (approach 1)

One script, run on a laptop, outputs static files the site loads. Claude's call on tools: Python + DuckDB.

1. Download 311 current CSV, MAI, MPROP, parcel outlines, neighborhoods, permits, census block populations.
2. Drop `INFO ONLY` (kept aside for chapter 4), `DNS X2268 Internal Transfer`, null addresses (count them).
3. Normalize addresses; join 311 → MAI → TAXKEY → MPROP + parcel centroid. Report match rate; target ≥ 90%.
4. Assign neighborhood by point-in-polygon.
5. Population per neighborhood from 2020 Census blocks (block → neighborhood).
6. Categorize via `request_categories.csv`; compute stats, cheese, tasting notes, rarity.
7. Emit: `city.json`, `neighborhoods/<slug>.json`, simplified map geometry, privacy-safe dot positions.
8. Render share images per neighborhood (headless browser screenshot of the cheese scene + type).

## Front end

Claude's call: Vite + three.js + GSAP (animated text), no UI framework unless needed. Builder decides
the exact scroll/swipe mechanic, but on phones each chapter is a full-screen portrait card.

Budgets (Claude's call):
- First load on mobile ≤ ~1.5 MB total; neighborhood data ≤ ~50 KB each.
- Smooth on a mid-range Android (≥ 30 fps) and iPhone 12-class (≥ 60 fps).
- `prefers-reduced-motion`: static cheese render and no camera flights.
- Fallback for no-WebGL devices: static images per chapter.
- Accessible: real text (not baked into canvas) for every number, contrast AA, keyboard navigable on desktop.

Design polish: use the `/impeccable` skill during visual design.

## Spanish (Tarik: yes)

- Every visible string lives in two files, `strings/en.json` and `strings/es.json`; nothing hard-coded in components, 3D scenes or the share-image renderer.
- Language picked from the phone's language setting, with a visible EN/ES toggle; URLs `/n/<slug>` and `/es/n/<slug>`.
- Share images rendered in both languages: 190 neighborhoods × 3 sizes × 2 = 1,140 images, all automated.
- Request types (309 titles) get a Spanish label column in `request_categories.csv`.
- Jokes don't translate word for word (holes/potholes, stinky Limburger, tasting notes). Claude drafts Spanish written for Milwaukee's south side, not literal translation. **A native Spanish speaker reviews the Spanish copy before launch** (Tarik arranges).
- Cheese names stay in their usual form where Spanish speakers use them (Suizo, Cheddar, Gouda ahumado); builder confirms with the reviewer.

## Hosting

Vercel Pro, static output. Keep assets small so a viral spike stays cheap.

## Scope for v1 (Claude's call, since launch = when done)

Core, must ship: data pipeline, 190-neighborhood map, chapters 1, 2, 4, 6–10, cheese system with
six cheeses (seven if Curds is approved and the permits data works), share images and native share.
Stretch, ships only if core is solid: chapter 3 hook, chapter 5 awards, tap-a-hole highlighting,
cheese board, no-WebGL static fallback (reduced-motion static render is core).

## Low-population neighborhoods (Claude's call)

Of the 190 neighborhoods, some are mostly industrial or commercial (e.g. Menomonee Valley, parts of
downtown), and per-1,000-resident numbers there are meaningless. Neighborhoods under a residential
population floor (start at 500; tune against the data) still get a page and a cheese by category
mix, but are labeled "mostly non-residential", ranked by raw count, excluded from per-1,000 ranking,
and can't earn Sharp Cheddar. The 25-request category floor stays; a neighborhood that clears no
category floor gets the cheese of its largest category.

## Measurement (Claude's call)

Vercel Web Analytics (cookie-free page counts) plus a custom event when someone taps Share and which
format. No personal data, no cookies, nothing stored per visitor. This is how we'll know whether the
share image works.

## Left to the builder

- Scroll vs swipe mechanics, transitions, exact type choices (within the design pass).
- Address normalization rules, as long as match rate is reported.
- Threshold tuning for cheeses within the distribution target.
- Which Milwaukee hook (chapter 3), if any, the data supports.
- Award names/picks for chapter 5.

## Open (needs Tarik)

- Native Spanish reviewer for the Spanish copy before launch.
- The exact `*.vercel.app` project name (sets the URL baked into share images).

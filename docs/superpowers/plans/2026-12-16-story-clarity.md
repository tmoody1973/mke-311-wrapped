# Story Clarity Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every story card read like NYC 311 Wrapped (plain headline, one labeled visual, one computed takeaway), add three citywide cards, and give the 3D map drag and zoom.

**Architecture:** The Python pipeline computes every new number into `city.json` (so takeaways update with the data). The site's chapters (`site/src/story/chapters/*.ts`) render them; one shared table component replaces the old `.ranked` bars. Map interaction lives in a new `site/src/map/controls.ts` that `MapScene` attaches.

**Tech Stack:** Python 3.13 + uv + DuckDB + pytest; Vite 8 + TypeScript + three 0.187 + Vitest + Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-16-story-clarity-design.md` (amends `docs/superpowers/specs/2026-12-16-milwaukee-311-wrapped-design.md`). Read both.

## Global Constraints

- Every card: a plain headline naming what is counted, one visual readable without hover, one takeaway sentence computed from data. No puns in headlines.
- Never use `CLOSEDDATETIME` for any speed/response claim. No response-time card.
- Never publish MPROP owner names; no emitted file may contain a taxkey. Popups show the street block only.
- Every new English string has a Spanish draft in `site/src/i18n/es.json` in the same commit (the i18n parity test requires it). Spanish stays flagged for the native reviewer (launch gate).
- Numbers in copy come from `city.json` / neighborhood JSON, never hard-coded in `.ts` or `.json` strings.
- Content column on wide screens: `max-inline-size: 64rem`. No card's `.card__copy` overflows its card at 390×844, 1004×700, 1280×640, 1440×900.
- Chart marks (dataviz rules): bars ≤ 24px thick, 4px rounded data-end, square at the baseline, 2px surface gap between adjacent bars; gridlines 1px solid, recessive; text in text inks, never the series color; one series → no legend.
- Map zoom stops at about 400 m of ground across the canvas width; pan clamped to the city bounds. Dots stay offset 25–60 m.
- The repo is public: no secrets, personal emails, or local paths in committed files.
- Commit messages: Conventional Commits, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A neighborhood with 0 requests (Brown Deer Park, Buchel Park) must render a sensible short story, not an empty table or `NaN%`. → Task 3 test.
2. World Series result positive (more requests on game days) must read "more", not "-3% fewer". → Task 4 test.
3. An award whose winner has fewer than 5 requests is dropped; if all three drop, the Awards card is omitted, not empty. → Task 1 and Task 4 tests.
4. A plain mouse wheel over the map must keep scrolling the story (no scroll trap); one-finger drag on a phone must scroll the story. → Task 5 test.
5. Resizing the window (rotate a phone, drag a desktop window) must redraw the daily chart at the new width, not stretch text. → Task 2 test.

---

### Task 1: Pipeline — new city numbers

**Files:**
- Modify: `pipeline/stats.py` (city_stats), `pipeline/emit.py` (index `topRequests` like hoods, line ~139), `schema/city.schema.json`, `site/src/data/types.ts` (`City`)
- Test: `tests/pipeline/test_stats.py`
- Regenerate: `site/public/data/city.json` (+ any files the run rewrites) and `data/run-report.txt`

**Interfaces — Produces (new `City` fields, exact names):**
```ts
topRequests: { t: number; count: number }[]          // city top 5 real requests; t indexes requestTypes
pace: { perDay: number; weekdayPerDay: number; weekendPerDay: number }  // over [timeline.start, period.end]
worldSeries: {
  games: string[]            // ISO dates
  gameDays: number           // requests summed over game dates
  expected: number           // sum over games of that weekday's median (see below), rounded to int
  change: number             // (gameDays - expected) / expected, e.g. -0.069
  parade: { date: string; count: number; expected: number }
}
awards: { id: 'most-artistic' | 'park-anywhere' | 'rat-pack'; slug: string; name: string; count: number }[]
```

- [ ] **Step 1: Write failing tests** in `tests/pipeline/test_stats.py`, building small `requests` tables like `_con()`:
  - `test_city_top_requests_counts_real_only`: top list excludes `info_only`/`internal_transfer` rows; ordered by count desc then title.
  - `test_pace_splits_weekdays`: with a 14-day fixture after `timeline_start` (weekdays 10 each, weekends 2 each) → `perDay == pytest.approx((10*10 + 4*2) / 14)`, `weekdayPerDay == 10`, `weekendPerDay == 2`.
  - `test_world_series_expected_uses_same_weekday_median_excluding_games`: game day count 8 on a Friday whose other Fridays are 10, 10, 12 → `expected == 10`, `change == pytest.approx(-0.2)`.
  - `test_awards_drop_winner_under_5_and_break_ties_by_fewer_residents`: two residential hoods tie at 6 graffiti → the one with fewer residents wins; rat count 4 → no `rat-pack` entry; non-residential hood with 50 graffiti never wins.
- [ ] **Step 2:** `uv run pytest tests/pipeline/test_stats.py -q` → the four new tests FAIL.
- [ ] **Step 3: Implement** in `pipeline/stats.py`, as constants plus `city_stats` fields:
  - `WORLD_SERIES_GAMES = ("2026-10-23", "2026-10-24", "2026-10-26", "2026-10-27", "2026-10-28")`, `PARADE_DATE = "2026-10-30"` with a comment citing ESPN / MLB.com / The Guardian.
  - Weekday median: median of daily real-request counts for that weekday over `[timeline_start, period end]`, excluding game dates and the parade date.
  - `AWARDS = (("most-artistic", ("Graffiti",)), ("park-anywhere", ("Parking on Unapproved Surface, Private Property",)), ("rat-pack", ("Rats or Rat Harborage",)))`, `AWARD_MIN = 5`. Residential = population ≥ `POP_FLOOR`. Awards need populations, so compute them where `neighborhood_stats` has them (a new `award_winners(con, populations, hoods)` called from `build_outputs`) and set `city["awards"]`.
  - `topRequests` titles converted to `t` indexes in `emit.py` exactly as neighborhoods' are.
  - Keep `avgPerDay` (share images and schema use it).
- [ ] **Step 4:** tests PASS; update `schema/city.schema.json` (required, `additionalProperties: false` kept) and `City` in `types.ts`; `uv run pytest -q` all green.
- [ ] **Step 5: Regenerate data:** `uv run python -m pipeline.run`. Add a `run-report.txt` line printing `pace`, `worldSeries`, `awards`. Expected (from 2026-12-16 data): pace ≈ 456/day, weekday ≈ 564, weekend ≈ 176; World Series change ≈ -7% (the exact figure moves slightly because game days are now excluded from the median); awards Bay View 44 / Harambee 13 / Lower East Side 11. Report the actual values.
- [ ] **Step 6:** `cd site && npm test` green (schema/type tests). Commit `feat: compute pace, World Series and awards in the pipeline`.

### Task 2: Layout fixes, daily chart, questions card

**Files:**
- Modify: `site/src/design/base.css` (card copy width, display height cap, `align-items: safe center`), `site/src/design/chapters.css`, `site/src/story/chapters/citywide.ts`, `site/src/story/chapters/questions.ts`, `site/src/i18n/en.json`, `site/src/i18n/es.json`
- Create: `site/tests/e2e/fit.spec.ts`
- Test: `site/tests/unit/` (new `dailyChart.test.ts`)

**Interfaces:**
- Consumes: `City.pace` (Task 1).
- Produces: `dailyChart(city, t, width: number): SVGSVGElement` (pure; width in CSS px) and a mount helper that redraws it on resize. `fit.spec.ts` that later tasks must keep green.

- [ ] **Step 1: Failing tests.**
  - `dailyChart.test.ts`: `dailyChart(city, t, 1000)` → `viewBox` width `1000`; every bar ≤ 24 wide; adjacent bars ≥ 2 apart; at `width 360` the same text nodes exist with the same font size attribute (text never scales); at least 2 gridline labels, all multiples of one round step.
  - `fit.spec.ts`: for each size [390×844, 1004×700, 1280×640, 1440×900] and pages `/n/bay-view/`, `/n/veterans-affairs/`, `/`: scroll each `.card` into view, assert `.card__copy` rect is inside the card rect (±1px).
- [ ] **Step 2:** run both → FAIL (current overflow: questions card 47–70px; chart has no gridlines).
- [ ] **Step 3: Implement.**
  - CSS: single-column cards (`.card:not(:has(.card__stage))`) cap `.card__copy` at `64rem`; add a height term to `.display` font-size so three lines fit: `min(<existing>, 11svh)` (tune until `fit.spec` passes, record the final value in a comment); grid `align-items: safe center`.
  - Daily chart: fixed height 180px (≥ 600px wide) / 140px (narrower); `viewBox` = measured width × height so 1 unit = 1 CSS px; gridlines at a round step giving 2–4 lines, labeled at the left; bars as paths with 4px rounded tops; label the peak value; keep the per-bar `<title>`; redraw from a `ResizeObserver` (one rAF per frame).
  - Questions card: on ≥ 900px wide, headline + lede in the left column, list in the right.
  - Copy (EN exact; ES drafted):

| key | English |
|---|---|
| `city.pace` (replaces `city.avg`) | `Since {date}, about {perDay} a day.` |
| `city.weekdays` | `Weekdays ran {ratio}× busier than weekends.` |
| `questions.heading` | `Not every call was a complaint` |
| `questions.lede` | `{count} calls just needed an answer.` |

  `{ratio}` = `weekdayPerDay / weekendPerDay` to one decimal. Facts list keeps busiest / quietest day.
- [ ] **Step 4:** unit + `fit.spec` PASS; update `story.spec.ts` assertions that read old keys. Full `npm test` and `npm run test:e2e` green.
- [ ] **Step 5:** screenshots `docs/design/clarity-citywide-{1440x900,390x844}.png`, `clarity-questions-1440x900.png`. Commit `fix: cards fit the screen; daily chart fills the column with a value scale`.

### Task 3: Ranked table, city top requests, neighborhood top requests, small and non-residential stories

**Files:**
- Create: `site/src/story/table.ts` (shared ranked table), `site/src/story/chapters/cityTop.ts`
- Modify: `site/src/story/chapters/topRequests.ts`, `site/src/story/chapters/yourHood.ts` (rank copy), `site/src/main.ts` (`chaptersFor`), CSS (replace `.ranked`), i18n
- Test: `site/tests/unit/table.test.ts`, `site/tests/unit/chapters.test.ts` (new)

**Interfaces:**
- Consumes: `City.topRequests` (Task 1).
- Produces: `rankedTable(rows: { label: string; count: number }[], opts: { caption: string }): HTMLTableElement` — a real `<table>` with columns rank · request · count, and a bar drawn inside the count cell whose length is `count / max`; `cityTopChapter(): Chapter` with id `city-top`.

- [ ] **Step 1: Failing tests.**
  - `table.test.ts`: 5 rows → `<table>` with `<caption>`, 5 `<tr>` in `<tbody>`, rank cells `1`–`5`; the count text sits in the same cell as its bar.
  - `chapters.test.ts`: (a) a hood with 6 requests (Veterans Affairs fixture) renders a sentence list, no `<table>`; (b) a hood with 0 requests renders `top.none`, no `NaN`/`%` text; (c) non-residential hood → `chaptersFor` omits `top-requests` and `cheese` and the your-hood card shows `hood.short`; (d) the departments heading is gone.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement.** Table max width `40rem`; small-n threshold `SMALL_N = 30` (constant in `topRequests.ts`); story order becomes `title, citywide, city-top, questions, [world-series, awards — Task 4], pick, your-hood, top-requests, cheese, summary`. Copy:

| key | English |
|---|---|
| `cityTop.heading` | `What Milwaukee asked for most` |
| `cityTop.takeaway` | `{type} led the city: {count} requests.` |
| `top.heading` | `What {name} asked for most` |
| `top.takeaway` | `{type} was No. 1 here: {share} of {name}'s requests.` |
| `top.small` | `{name} made {count} requests this year:` |
| `hood.rank` | `{per1k} requests per 1,000 residents. That's No. {rank} of {of} neighborhoods (No. 1 = most).` |
| `hood.short` | `Few people live here, so this is a short one.` |

  Delete `top.departments` (EN + ES). Keep `topDepartments` in the data.
- [ ] **Step 4:** unit, `fit.spec`, full e2e green. Screenshots `docs/design/clarity-top-{bay-view,veterans-affairs}-1440x900.png`, `clarity-city-top-390x844.png`. Commit `feat: one ranked table for city and neighborhood top requests`.

### Task 4: World Series and Neighborhood Awards cards

**Files:**
- Create: `site/src/story/chapters/worldSeries.ts`, `site/src/story/chapters/awards.ts`
- Modify: `site/src/main.ts`, CSS, i18n
- Test: `site/tests/unit/chapters.test.ts`

**Interfaces:**
- Consumes: `City.worldSeries`, `City.awards` (Task 1); story order from Task 3.
- Produces: `worldSeriesChapter(): Chapter` (id `world-series`), `awardsChapter(): Chapter` (id `awards`); `chaptersFor` omits `awards` when `city.awards` is empty.

- [ ] **Step 1: Failing tests:** `change -0.069` → takeaway contains `6.9%` and the "fewer" string; `change 0.031` → "more" string with `3.1%`; two bars with labels `ws.bar.games` / `ws.bar.typical` and their values printed beside the bars; awards with 2 entries → 2 tiles; empty awards → chapter omitted.
- [ ] **Step 2:** FAIL. **Step 3:** implement (horizontal bars, values printed at the bar ends, per-day values = `gameDays / games.length` and `expected / games.length`). Copy:

| key | English |
|---|---|
| `ws.heading` | `The Brewers won the World Series. Did Milwaukee stop calling?` |
| `ws.fewer` | `{pct} fewer requests on World Series game days.` |
| `ws.more` | `{pct} more requests on World Series game days.` |
| `ws.bar.games` | `Game days` |
| `ws.bar.typical` | `A typical day` |
| `ws.unit` | `requests a day` |
| `ws.parade` | `Parade day, {date}: {count} requests, against {expected} on a typical {weekday}.` |
| `ws.fine` | `Just for fun. Five games is a small sample.` |
| `awards.heading` | `The Neighborhood Awards` |
| `awards.fine` | `Just for fun. Counts of requests, residential neighborhoods only.` |
| `award.most-artistic` / `.line` | `Most Artistic` / `{count} graffiti reports` |
| `award.park-anywhere` / `.line` | `Park Anywhere` / `{count} reports of parking on an unapproved surface` |
| `award.rat-pack` / `.line` | `Rat Pack` / `{count} rat reports` |

- [ ] **Step 4:** unit, `fit.spec`, e2e green; axe (a11y.spec) green on both cards. Screenshots `docs/design/clarity-{world-series,awards}-{1440x900,390x844}.png`. Commit `feat: World Series and Neighborhood Awards cards`.

### Task 5: Map drag and zoom, cleaner look

**Files:**
- Create: `site/src/map/controls.ts`
- Modify: `site/src/map/MapScene.ts` (attach controls; expose `resetView()`), `site/src/story/mapStage.ts` (buttons), CSS, i18n
- Test: `site/tests/unit/controls.test.ts`, `site/tests/e2e/map-controls.spec.ts`

**Interfaces:**
- Produces: `attachControls(canvas: HTMLCanvasElement, view: MapView): () => void` where `MapView` = `{ pan(dxPx: number, dyPx: number): void; zoomBy(factor: number, atPx?: [number, number]): void; reset(): void }`; `clampView(target, distance, bounds, minWidthM = 400)` pure function.

- [ ] **Step 1: Failing tests.**
  - `controls.test.ts`: `clampView` never returns a view narrower than 400 m across, never a target outside `bounds`; a plain `wheel` event (no ctrlKey) is not `preventDefault`ed; `wheel` with `ctrlKey` zooms; one active touch pointer does nothing; two pointers pinching apart call `zoomBy(>1)`.
  - `map-controls.spec.ts` (desktop): dragging the canvas 200px moves the camera target; +/− buttons change the zoom; Reset returns to the chapter framing; mouse wheel over the map advances the story scroller. Tapping a dot still opens its popup (drag threshold 8px kept).
- [ ] **Step 2:** FAIL. **Step 3: Implement.** Desktop: drag pans; +/−/Reset buttons (`map.zoomIn`, `map.zoomOut`, `map.reset`); Ctrl+wheel zooms. Phone: canvas `touch-action: pan-y`; two pointers pan/pinch; a one-time hint `map.twoFinger`. Cleaner look: dots ≥ 8 CSS px on screen at the neighborhood framing; selected-neighborhood outline in full ink; buildings outside the selected neighborhood toned down — before/after screenshots decide. Copy: `map.zoomIn` `Zoom in` · `map.zoomOut` `Zoom out` · `map.reset` `Reset view` · `map.twoFinger` `Use two fingers to move the map.`
- [ ] **Step 4:** unit + e2e green (incl. budget.spec: no frame-time regression). Screenshots `docs/design/clarity-map-{before,after}-{1440x900,390x844}.png`. Commit `feat: drag and zoom the 3D map`.

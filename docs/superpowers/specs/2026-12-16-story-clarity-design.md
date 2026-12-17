# Story clarity pass — design

Status: draft for Tarik's approval · 2026-12-16 · amends `2026-12-16-milwaukee-311-wrapped-design.md`

## Why

Tarik compared the local build with NYC 311 Wrapped: "theirs is much easier to understand, ours seems
confusing." He is right, and the causes are specific:

1. Headlines are wordplay ("Burning Questions", "Who picked up"), so the reader has to guess what is counted.
2. No card says what to notice. Numbers appear without a takeaway sentence.
3. "About 143 a day" averages a thin feed (41/day before Sep 21) with the real one (456/day since),
   and sits right above a chart whose bars read 400–800.
4. Charts have no scale: the daily chart has no value axis; ranked bars put the label and its number
   ~1,300 px apart on desktop and draw bars for counts of 1.
5. "Who picked up" is not city data. The 311 feed has no department field; departments come from our
   own lookup table (`data/request_categories.csv`), so that list only restates the request types.
6. 32 non-residential places (the Zoo, Jones Island, the VA grounds, parks) each get a full story built
   from 0–7 requests.
7. Layout bugs: "Burning Questions" overflows the card 47–70 px at 1004×700 and 1440×900; the daily chart
   shrinks on wide screens because a 22vh height cap stops it before it fills the width.

## The formula (every card)

NYC's slides all do the same three things. Every card copies that:

1. **A plain headline that names what is counted** (a question or a statement, never a pun).
2. **One visual** with labels the reader can read without hovering: a table, a labeled bar list, or a
   chart with a value axis.
3. **One takeaway sentence** stating the answer, computed from the data, not written by hand.

Content column on wide screens is capped at `64rem` so labels and numbers stay near each other.
Display type is capped by height as well as width so no card overflows at 1280×640 or larger.

## Story order and copy (English; Spanish drafted, native review is still the launch gate)

| # | Card | Headline | Visual | Takeaway (computed) |
|---|---|---|---|---|
| 1 | Title | unchanged | unchanged | — |
| 2 | Citywide total | **50,067** requests to 311, Jan 1 – Dec 15 | Daily columns since Sep 21, full column width, value gridlines at round numbers, only the peak labeled on the chart (busiest and quietest days are in the facts list) | "Since Sep 21, about **456 a day**. Weekdays ran **3.2×** busier than weekends." Replaces "about 143 a day". |
| 3 | City top requests **(new)** | What Milwaukee asked for most | Top 5 request types, table rows: rank · type · count, short bar beside the count | "**Potholes** led the city: 4,215 requests." |
| 4 | Questions | Not every call was a complaint | Same 5 questions; desktop: headline left, list right | "**10,962** calls just needed an answer." |
| 5 | World Series **(new)** | The Brewers won the World Series. Did Milwaukee stop calling? | Two bars: requests per day on game days vs. a typical same weekday | "**7.6% fewer** requests on World Series game days." (computed; 6.9% was a pre-build estimate that counted game days in the baseline) + "Just for fun: {games} games is a small sample." (games from the data) |
| 6 | Neighborhood Awards **(new)** | The Neighborhood Awards | 3 award tiles: award name, winner, count | Each tile is its own sentence. "Just for fun" line. |
| 7 | Pick | unchanged | unchanged | — |
| 8 | Your neighborhood | {name}: {n} requests | 3D map with drag and zoom (below) | "Per resident, that's No. {rank} of {of} (No. 1 = most)." |
| 9 | Your top requests | What {name} asked for most | Same table form as card 3 | "**{top}** was No. 1 here: {share} of {name}'s requests." Small-n rule below. |
| 10 | Cheese | unchanged | unchanged | — |
| 11 | Summary | unchanged | unchanged | — |

Removed: the "Who picked up" department list (reason 5). Departments stay in the data for the popup.

### Small numbers

- **Under 30 requests:** card 9 shows "{name} made {count} requests this year. The most common:" then a
  list of "{label}: {count}" for the top 5 (labels as written, not lowercased; the list is not the
  full total), no bars.
- **Non-residential places (32):** stay on the map and in search. Their story skips cards 9 and 10 and
  says plainly what the place is: "Few people live here, so this is a short one." (Claude's call)

### World Series method

- Game dates: World Series Oct 23, 24 (home), 26, 27, 28 (away), from ESPN, MLB.com, The Guardian.
- "Typical" = median requests for that weekday, Sep 21 – Dec 15, excluding the game days.
- Pipeline figures (2026-12-16 data): game days 2,314 vs. expected 2,505 → 7.6% fewer. Parade day (Fri Oct 30): 363 vs. 456.
- If dates for all 13 postseason games are verified during the build, use all of them and recompute.
  Otherwise the World Series alone.
- Computed in the pipeline, so the number updates with the data. Never claimed as cause.

### Awards (counts, residential neighborhoods only, ties broken by fewer residents)

| Award | Request types | Winner today |
|---|---|---|
| Most Artistic | Graffiti | Bay View, 44 |
| Park Anywhere | Parking on Unapproved Surface | Harambee, 13 |
| Rat Pack | Rats or Rat Harborage | Lower East Side, 11 |

Names are Claude's draft; Tarik approves. Awards with a winner under 5 are dropped.

## Map: keep 3D, add drag and zoom

- **Desktop:** drag pans. Zoom with +/− buttons, or a trackpad pinch (Ctrl+wheel). A plain mouse wheel
  keeps scrolling the story.
- **Phone:** one finger scrolls the story. Two fingers pan and pinch-zoom. A hint appears once: "Use two
  fingers to move the map."
- **Limits:** zoom stops at about a 400 m wide view (privacy: dots are offset 25–60 m and never resolve
  to a house). Pan is clamped to the city.
- **Reset view** button returns to the chapter's framing.
- **Cleaner look:** calmer building tint, larger dots (8–14 px on screen; 5–14 px on map stages under 600 px wide), crisper neighborhood outline.

## Response times

Not shown. Rechecked on 2026-12-16 with data since Sep 21: 29% of requests have a close date, potholes
0%, and the median close is the same day it was filed. That is the call center handing off, not work
done. The original rule stands: no speed claims.

## Not in scope

Requests by aldermanic district (NYC's borough slide), year-over-year, a flat street-tile map.

## How we'll know it worked

- Every card passes the formula check: headline names the count, visual readable without hover, one
  computed takeaway.
- No card overflows at 390×844, 1004×700, 1280×640, 1440×900 (the overflow script).
- Tarik reads Bay View and Veterans Affairs end to end and says it reads as easily as NYC.

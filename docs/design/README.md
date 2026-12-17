# Milwaukee 311 Wrapped — design decisions

This page explains how the site looks and moves, and why, for someone who doesn't write code.
It is the design source of truth for later tasks (the share images included). The values themselves
live in `site/src/design/tokens.css` (colors, type, sizes, texture, timing), `site/src/design/base.css`
(the card layout and the five paper surfaces) and `site/src/design/chapters.css` (each chapter's
pieces). If this page and those files disagree, the files are what ships; fix this page.

**The look was chosen from mockups, and the mockups are the reference:** `docs/design/directions/`
holds the four directions Tarik compared (`overview-share-cards.png`), and the chosen one, B, as
HTML (`wax.html`) and pictures (`wax-open.png`, the opening card; `wax-share.png`, the share card;
`compare-wax.png`, both). `compare-wax-built.png` puts the built title and summary cards next to them.

Screenshots of the built story (real numbers, "reduce motion" on so every frame is final):

- Phone, 390 × 844: `story-390x844-title.png`, `-citywide`, `-questions`, `-pick`, `-your-hood`,
  `-your-hood-popup`, `-your-hood-nonresidential`, `-top-requests`, `-cheese`, `-cheese-swiss`,
  `-summary`, `-summary-swiss`.
- Desktop, 1440 × 900: `story-1440x900-your-hood.png`, `story-1440x900-cheese.png`.
- `shell-*.png` are from the first story shell, in the retired "Flag sunrise" look; kept for history.

## The identity in one sentence

**A risograph-printed sticker sheet: Milwaukee's 311 year in fat, misprinted type on sheets of
colored paper, with a cut-paper cheese sun sinking into the lake.**

Chosen by Tarik on 2026-12-16 (option B, "Cheese Wax Pop", on Claude's recommendation), replacing
the earlier "Flag sunrise" look. See `docs/decisions/010-cheese-wax-pop-identity.md`. The reason for
a loud look at all is unchanged (`007`): the site only works if people post it, and a card in an
Instagram story gets about half a second.

Where it comes from:

- **Cheese wax.** The red wax on a Gouda or a Babybel, the yellow of the cheese inside.
- **Risograph print.** The cheap, bright, slightly off-register printing of zines and gig posters:
  flat inks, visible grain, halftone dots, the second color landing a few pixels off.
- **Stickers and tape.** Labels slapped on at an angle, a round "What's your hood?" sticker. It reads
  as something made by hand in Milwaukee, not by a dashboard.
- **The cheese sun over the lake.** The People's Flag of Milwaukee shows a sun rising over the lake.
  Ours is a cut-paper Swiss wheel sinking into wavy strips of riso-blue paper (Tarik asked to keep this).

## Color

Five inks, exactly as in the mockup, and nothing in between. A card is one whole sheet of one of them.

| Name | Hex | Used for |
|---|---|---|
| Wax red | `#e23b2e` | The share card's sheet; the title's sun and red year; misprint shadows on paper |
| Cheese yellow | `#ffd23f` | A sheet; the cheese sun; big type on ink and blue; primary buttons; stat labels |
| Riso blue | `#0078bf` | The cheese card's sheet; the lake; big numbers on paper; chart and list bars |
| Ink | `#161412` | All body text on light sheets; a sheet; tape, stickers, offset shadows |
| Paper | `#f6eedd` | The default sheet; labels (chips) on red and blue; text on ink |

Three derived colors exist for a reason each:

- **Lifted yellow `#ffde5e`** is used only for big yellow type on the red sheet. The palette yellow
  on wax red measures 2.97 : 1, a hair under the 3 : 1 that large text needs; this lighter yellow
  measures 3.24, which leaves some margin, and still reads as the same cheese yellow.
- **Deep riso blue `#00629e`** (riso blue with a touch of ink) is used for numbers and bars on the
  yellow sheet. Plain riso blue on yellow measures 3.28 : 1 flat, but only 2.47 once the grain darkens
  the yellow around it, which fails; the deeper blue measures 3.38 as rendered.
- **Riso blue at 30% `#a9cbe3`** is the low end of the map's tile colors and the cheese's rim light.

The five surfaces (`data-surface` on each card):

| Surface | Sheet | Body text | Big type (offset shadow) | Big numbers | Used by |
|---|---|---|---|---|---|
| `paper` | Paper | Ink | Ink (red) | Riso blue (ink) | Title, Pick, Your hood |
| `yellow` | Cheese yellow | Ink | Ink (red) | Deep riso blue (ink) | Citywide, Top requests |
| `ink` | Ink | Paper | Paper (red) | Yellow (red) | Burning Questions |
| `blue` | Riso blue | *on a paper chip* | Yellow (ink) | Yellow (ink) | Cheese |
| `red` | Wax red | *on a paper chip* | Lifted yellow (ink) | Lifted yellow (ink) | Summary / share card |

**Red and blue sheets cannot hold small text.** Neither ink nor paper reaches 4.5 : 1 on them
(paper on red 3.71, ink on red 4.29, paper on blue 4.10, ink on blue 3.88). So, as in the mockup,
every sentence on those cards sits on a paper or yellow label ("chip") with an ink shadow. A test
(`site/tests/unit/contrast.test.ts`) fails if a token change breaks this.

Each cheese also has its own swatch, for the 3D cheese, the cheese chapter and share images:
Swiss `#f4dc7e`, Limburger `#d9c48a`, Smoked Gouda `#7a4a23`, Colby `#f2a541`, Brick `#e0b467`,
Sharp Cheddar `#f08a24`, Fresh Curds `#fbf3d5`. None was changed for the new look: the 3D cheese sits
on riso blue, where all seven read, pale curds and dark gouda included. The flat cheese wedge on the
share card mixes the swatch half-and-half with cheese yellow so pale cheeses still read as cheese on red.

### Contrast (WCAG AA)

WCAG AA (the accessibility standard the plan requires) asks for a contrast ratio of at least 4.5 : 1
for normal text and 3 : 1 for large text (24 px and up for a regular-weight face like Bagel Fat One)
and for bars and outlines.

**The grain changes the numbers, so they are measured as rendered.** The print grain covers each
sheet and its pictures but sits under the words, so it never darkens the type itself. It does darken
the sheet around the type, and how much that matters depends on the pair:

- **Dark type on a light sheet loses contrast.** The sheet gets darker and closer to the type. Riso
  blue on yellow fell from 3.28 flat to 2.47, which is why numbers and bars on yellow use deep blue.
- **Light type on a dark sheet gains contrast.** The sheet gets darker and further from the type.
- **Labels, chips, stickers and the URL bar** are their own solid paper, yellow or ink backing above
  the grain, so the flat ratio is what the reader sees.

"Flat" below is the WCAG 2.x formula on the token colors. "Rendered" is measured from a phone
screenshot at 2x (`site/tests/e2e/contrast-rendered.spec.ts`). The text is the middle glyph pixel. The
sheet is the worst 10% of the sheet pixels in a thin ring just outside the letters: the darkest 10%
under dark type, the lightest 10% under light type. The test fails if any rendered pair drops under
its threshold.

| Text | On | Flat | Rendered | Needs | Where |
|---|---|---|---|---|---|
| Ink | Paper | 15.92 | 11.97 | 4.5 | Paper sheet text and headlines |
| Ink | Paper chip | 15.92 | 15.92 | 4.5 | Every chip, label and name tape (above the grain) |
| Paper | Ink | 15.92 | 16.06 | 4.5 | Ink sheet text; the title's ink tape (14.11 as rendered, small mono type) |
| Ink | Cheese yellow | 12.72 | 9.59 | 4.5 | Yellow sheet text and headlines |
| Cheese yellow | Ink | 12.72 | 12.72 | 4.5 | Numbers on ink; the title sticker; the URL bar |
| Paper | Riso blue | 4.10 | 4.10 | 3 (large only) | "What's your hood?" sticker (its own blue disc) |
| Cheese yellow | Riso blue | 3.28 | 3.67 | 3 (large only) | Cheese name and hole count on blue |
| Lifted yellow | Wax red | 3.24 | 3.67 | 3 (large only) | The share card's verdict ("You're Swiss.") |
| Deep riso blue | Cheese yellow | 4.49 | 3.38 (bars 3.34) | 3 (large / bars) | Big number and bars on yellow |
| Wax red | Paper | 3.71 | 3.09 | 3 (large only) | The red "2026" |
| Riso blue | Paper | 4.10 | 3.08 | 3 (large only) | Big numbers on paper (the "311", your hood's count) |
| Paper | Wax red | 3.71 | not measured | 3 (non-text) | Progress bars on red |

**Worst rendered pair:** riso blue on paper, 3.08 : 1, and wax red on paper, 3.09. Both are large
type only, with a thick ink offset shadow behind them. They pass, with little room. Any more grain
on the paper sheet would push them under 3 : 1, and the rendered test would fail.

**Pairs not allowed:**
- Any small text straight on red or blue (see above).
- The palette yellow `#ffd23f` on red (2.97 flat).
- Plain riso blue for numbers or bars on yellow (2.47 rendered).

## Typefaces

All three are free under the SIL Open Font License (license files sit next to them in
`site/public/fonts/`), self-hosted (no font service is contacted when the page loads; a test checks
that no request leaves the site), and trimmed to the characters English and Spanish need: all of
á é í ó ú ñ ü and their capitals, ¿ ¡ º, curly quotes, dashes and the ellipsis.

| Role | Face | Why | File size |
|---|---|---|---|
| Names, verdicts, big numbers | **Bagel Fat One** | Round, very fat, a little goofy: a cheese-shop sign printed at a zine shop. One weight, no variable axes, so nothing animates its shape. | 21.8 KB |
| Labels, captions, stats, the URL, buttons, short headlines | **Space Mono Bold** | The typewriter voice of the mockup. Monospaced digits, so counts line up. | 13.4 KB |
| Everything longer than a line or two | **Atkinson Hyperlegible Next** | Kept from the first look. Designed by the Braille Institute so letters that are easy to confuse look different. | 29.8 KB |

**Why paragraphs stayed in Atkinson.** The brief allowed Space Mono for body text if it passed the
readability bar. Looking at it on the phone screenshots: at body size Space Mono Bold is fine for one
line ("requests to 311 from Bay View") and tiring for three sentences (the timeline note, the cheese's
reason line, the privacy note): every letter takes the same width, so words lose their shapes and a
long line becomes a grey bar. So short lines are mono, sentences are Atkinson.

**Fonts total: 65.0 KB** (was 77.3 KB with Anybody, which is removed). Whole first load for
`/n/bay-view/` on a phone, everything fetched in the first five seconds including the map: 707 KB
compressed, was 716 KB.

**How headlines fit.** Headlines are all caps. Bagel is wide (about 0.7 of its size per letter), so
each headline is sized so its longest word fits its column, then capped (`--chars` in the CSS, set
from the text). "MENOMONEE RIVER VALLEY" and "CUAJADA FRESCA" never break mid-word; a test checks
two long cases.

## Print texture

All CSS and inline SVG: no image files.

- **Grain:** a tile of SVG noise over every sheet and picture at 35% (from the mockup), kept under the words so it never darkens the type; it does darken the sheet, which the contrast table measures.
- **Halftone dots:** red and blue sheets carry a fine dot screen; the cheese sun, the lake and the share
  wedge carry dots on their shaded side.
- **Misprint:** big type has a second ink offset 4–5 px down and right (red under ink, ink under yellow).
- **Stickers, tape and chips:** tilted a degree or three, each with an ink offset shadow, as if stuck on.
- **Cut paper:** the cheese sun (title card, and under the map and cheese until they load) and the
  share card's wedge are flat shapes with an ink shadow showing through their punched holes.

## Layout

- **Phone (primary):** one chapter = one full screen, portrait. Words at the top, the picture (the
  3D map, the cheese, or the cut-paper sun) fills the rest and runs to the screen edges.
- **Desktop (900 px and wider):** the same card splits in two: words on the left, picture on the
  right. A card without a picture uses the whole width. The share card puts its stats under the
  verdict on the left and the wedge and sticker on the right, with the URL bar across the foot.
- Thin bars across the top show how far through the story you are, one bar per chapter.
- A round sticker with an arrow goes to the next chapter; it disappears on the last one.
- **The share card** (`summary`) is built to look like `wax-share.png`, because the share images
  (Task 14) are rendered from it: name on paper tape, the verdict "You're {cheese}." in yellow, the
  cut-paper wedge, two stats on labels (requests; rank per resident, when the neighborhood has
  residents to rank), the "What's your hood?" sticker (a link back to the picker), the Share button,
  and an ink URL bar with the data credits.
- **The cheese card** puts the hole count under the cheese and the words on one paper label, so the
  cheese sits right under the label. A cut cheese (Swiss, Gouda...) starts wide enough to show the
  whole wheel rolling in, then the camera pushes in on the wedge once it is cut free, so the finished
  wedge fills its space instead of floating small in an empty band.

## Getting around

- **Phone:** swipe up and down. The page snaps so exactly one chapter fills the screen. This is the
  browser's own snapping, not custom code, so it feels like every other scrolling page on the phone.
- **Desktop keyboard:** ↓ / Page Down / Space go to the next chapter, ↑ / Page Up / Shift+Space go
  back, Home and End jump to the first and last. The arrow button is reachable with Tab.
- When a chapter comes into view the site tells it so ("enter"), and when it leaves ("leave"). That
  is the hook chapters use to start and stop their animations, so nothing animates off screen.

## Motion

- **One authored moment per card:** when a card arrives, each word of its headline rises into place
  inside its own little window, one after another (0.8 seconds, slowing as it lands). It moves the
  words, never their shape: Bagel Fat One has no width or weight axis to animate.
- Timing: quick feedback 160 ms, card color changes 520 ms, headline 0.8–0.9 s. Movement eases out
  (fast start, gentle stop). Buttons press flat into their shadow on hover.
- **Reduced motion.** If a phone or computer is set to "reduce motion" (an accessibility setting),
  all of that is off: headlines simply appear, chapters jump instead of scrolling smoothly, the cheese
  appears finished with no reveal and no camera push, and the map camera cuts instead of flying. The
  words and numbers are exactly the same; only the movement goes.

## Accessibility basics

- Every number is real text on the page, not part of a picture, so screen readers read it and
  translation tools can see it. The stickers and labels are real text too.
- Every visible word comes from the English and Spanish string files (`site/src/i18n/`), the share
  card's URL included; nothing is typed into the layout code. The map popup's close button is an
  icon with a translated label. A test fails if the two files ever have different keys.
- Keyboard focus shows as a thick outline in each sheet's own focus ink (ink on paper and yellow,
  yellow on ink, red and blue), at least 3 : 1 against the sheet. Selected text highlights yellow.
- The cut-paper pictures are marked decorative, so screen readers skip them.

## Borrowed from "Milwaukee in Miniature" (map only)

The `DESIGN.md` of the owner's separate mke3d project ("Milwaukee in Miniature") was read as a reference for the 3D map only; its look
(dark rail, cream toolbar, amber, Barlow type) is not used here. Two rules carry over to the map
chapters: the 3D city is the main thing on screen and labels never cover it, and selection uses one
rare highlight color (here wax red) so "your neighborhood" is easy to find.

## The 3D map

Screenshots (phones at DPR 2): `map-390x844-city.png` (phones: downtown only, see decision 011; `-city-before.png` is the old whole-city framing) and `map-1440x900-city.png` (whole city),
`map-390x844-bay-view.png` and `map-1440x900-bay-view.png` (flown to Bay View with its own request dots).
Why buildings replaced the old extruded neighborhood tiles: `docs/decisions/011-building-masses-map.md`.

- **A paper model of the real city.** Milwaukee's buildings stand on a kraft-paper board, like a card
  architect's model. Citywide you see the skyline: every building at least 12 m tall or 600 m² in
  footprint (about 6,100), so downtown's towers rise by the lake and the industrial valley and
  apartment blocks show around it. Flying into a neighborhood adds every one of its buildings (Bay
  View: about 10,000 houses, garages and shops), so houses show as blocks along the streets.
- **Printed flat, not lit.** Each building face is one flat ink: paper roofs, and walls in three
  densities (`--map-wall-lit`, `--map-wall`, `--map-wall-shade`) by which way they face a low western
  sun. That reads like a riso print and costs the phone no lighting work.
- **Heights are stretched.** Real heights would be a few pixels across a whole city on a phone, so
  buildings are drawn 8 times taller citywide and 2.5 times taller in a neighborhood. The stretch
  eases between the two during the flight.
- **Ground tint = requests per 1,000 residents.** Each neighborhood's ground is one of five riso-blue
  steps (30% blue to full), by fifths of the city's neighborhoods. A neighborhood with nobody living in
  it to divide by (the port, industrial land, parks) is flat kraft, never a blue step, so it never
  looks ranked. Lake Michigan and the rivers are riso blue overprinted with ink (`#0b4a75`).
- **Dots are the cheese.** Every request is a dot in one of the cheese colors, by category (see
  `docs/decisions/008-map-blue-tiles-cheese-dots.md`): pothole Sharp Cheddar, sanitation Colby,
  lighting Swiss, yard Limburger, property Brick, other Fresh Curds. They lie on the ground between
  the buildings. Highlighting a category dims the rest.
- **Your neighborhood.** Flying in fades the other neighborhoods' ground and the rest of the skyline
  toward the paper, draws a thin wax-red outline, and shows the street grid. Its own dots are small
  enough to sit between houses, and a tap anywhere within 22 px of one counts.
- **Camera.** From the south, low enough that walls show: phones look down at 48° square-on so the
  tall city fills the screen; wide screens get a lower 32° three-quarter view from the southwest.
  Flights take 1.6 seconds and slow as they land. With "reduce motion" on, the camera cuts instead of
  flying.
- **Data.** Footprints are OpenStreetMap (ODbL, credited in the map's bottom corner and on the summary card); heights come from OSM
  tags, else the parcel's recorded stories, else an estimate (`pipeline/buildings.py`).

## The 3D cheese

Screenshots: `cheese-1440x900-all-seven.png` and `cheese-390x844-all-seven.png` (all seven at mid
values), `cheese-1440x900-two-swiss.png` (8 holes, young, pale rind beside 60 holes, aged, dark rind).

- **Told apart by shape first, then color.** A thumbnail is too small for tint alone, so each cheese
  has its own silhouette: Swiss is a tall wedge with big eyes, Limburger a small soft-cornered block
  with a pale washed-orange rind, Smoked Gouda a low wedge from a round wheel in a dark brown wax,
  Colby a log, Brick a long loaf with a reddish rind, Sharp Cheddar a crumbly hacked-off chunk with
  crumbs around it, and Fresh Curds a pile of lumps.
- **What the data changes.** Holes = the neighborhood's pothole share (3 to 60). Rind darkness =
  lighting requests. Age = request volume: an older cheese is a touch deeper in color, rougher on
  the cut face and drops more crumbs. Two neighborhoods with the same cheese never look the same.
- **Real food, not a model.** The cut faces have a fine grain and a soft sheen, glow slightly in
  their shadows the way wax and cheese do, and carry a thin band of rind at the edges. The holes are
  real openings with depth (`docs/decisions/009-cheese-holes-without-csg.md`). The light is warm
  from the upper left with a pale riso-blue rim from behind.
- **The reveal.** The whole wheel rolls in on its edge, tips over, the rest of the wheel slides away
  to leave the wedge, the holes punch in one at a time while the counter ticks up, then the rind
  darkens to this neighborhood's shade (about 5 seconds). Once the wedge is cut free the camera pushes
  in on it (1.1 seconds). With "reduce motion" on, the finished cheese appears at once, already framed tight. Before each hole punches, a faint disc shows where it will open.
- **Colors** come from the cheese swatches above; for Smoked Gouda the swatch is the rind.
- **Two looks, one cheese.** The soft, lit food look above is `style: 'soft'` in `buildCheese`, kept
  for the dev view. The story's cheese card and the share images use `style: 'print'`
  (`site/src/cheese/print.ts`): the same shape, holes, rind darkness and age, drawn the way the rest
  of the sheet is printed. Each surface gets three flat tones (lit, turned away, in shadow) instead of
  a smooth gradient, an ink line runs round each piece, the eyes go ink-dark, and the card cuts the
  whole cheese out like a sticker (a paper edge and a hard ink shadow, in CSS). The soft look's
  shading clashed with the flat type and chips around it. What the print look drops: the crumbs
  (outlined, on a flat sheet, they read as noise rather than cheese; age still deepens the paste)
  and the fine grain on the cut face. A darkened rind goes toward a warm wax brown rather than black,
  because darkened yellow printed flat turns olive. Optional halftone on the shaded side was skipped.

## Share images

The image people post is the growth engine, so it follows the mockup's share card
(`directions/wax-share.png`) at three sizes, per neighborhood and per language, plus one citywide card
((190 + 1) × 3 × 2 = 1,146): link preview 1200 × 630 (iMessage, X, Facebook unfurls), Stories
1080 × 1920, square 1080 × 1080.
Examples, committed: `share-en-swiss-story.png` / `-og` / `-square` (Layton Park),
`share-es-curds-*.png` (Morgandale, in Spanish), `share-nonresidential-*.png` (Menomonee River Valley),
`share-citywide-og.png` (the home page's preview: "MILWAUKEE, WRAPPED", the Swiss of the site's citywide
card, total requests, neighborhoods and cheeses).

- **What is on it.** The neighborhood's name on paper tape, the verdict ("YOU'RE SWISS." / "TE TOCÓ
  SUIZO."), this neighborhood's own 3D cheese in the print look, one surprising number, the rank,
  the "What's your hood?" sticker ("¿Y tu barrio?") and the site address on an ink bar. Red sheet and
  halftone as in the mockup, but no grain (below). The address is the host of `SITE_URL`, the same
  value the pages' og:image URLs come from, so an image never names a different site than its page.
- **The one surprising number** is chosen by a fixed rule (`site/src/share/stats.ts`): the count
  behind the cheese's reason. Swiss shows potholes reported, Limburger garbage and recycling calls,
  Smoked Gouda streetlight calls, Colby yard waste calls, Brick building and property calls, Fresh
  Curds 311 construction requests, Sharp Cheddar requests per 1,000 residents; a quiet year shows total
  requests. The rank chip under it says which way the ranking runs: "#18 of 158 for requests per
  resident (#1 = most)" ("n.º 18 de 158 en solicitudes por residente (n.º 1 = más)"); in the data, rank 1
  (Metcalfe Park) has the highest rate. A neighborhood with too
  few residents to rank (non-residential) never shows a "#": its second chip is total requests instead,
  or nothing if the first number already is.
- **Sizes.** Stories keeps the mockup's column and starts the name below the top 13% and the address
  high in a tall footer, where Instagram's own bars don't cover them. The square puts the verdict
  across the top and the numbers beside the cheese. The link preview sets words left and cheese right,
  with bigger type, because unfurls show it small. The verdict shrinks to fit (never breaking a word)
  until it leaves the cheese enough room and doesn't run into the numbers. Checked at 25% size: the
  verdict and the number still read.
- **How it is made.** `site/render.html` draws one image; `site/scripts/render-share.ts` opens it at
  each size in headless Chromium and saves a PNG to `dist/share/<lang>/<slug>-<format>.png`. Nothing
  moves and the cheese is seeded, so the same data always gives the same picture.
- **No grain on the share images.** Riso grain is noise, and noise doesn't compress: with it a Stories
  image was about 1.5 MB and the set 834 MB, three times its size without. The site keeps its grain.

## How this was designed, and what was skipped

The first look ("Flag sunrise") came from a written brief without the owner in the loop. For this
one Tarik compared four directions as finished share cards (`directions/overview-share-cards.png`)
and chose B. The build recreates `wax.html` rather than re-deriving a look from words: the palette,
the grain filter, the halftone, the misprint offsets, the sun, the lake waves and the wedge are its
values and shapes, copied. Where the mockup could not be followed exactly, the reason is above
(lifted yellow on red; small text on chips; paragraphs in Atkinson).

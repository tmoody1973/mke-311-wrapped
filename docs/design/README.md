# Milwaukee 311 Wrapped — design decisions

This page explains how the site looks and moves, and why, for someone who doesn't write code.
The values themselves live in `site/src/design/tokens.css` (colors, sizes, spacing, timing) and
`site/src/design/base.css` (how the cards are laid out). If this page and those files disagree,
the files are what ships; fix this page.

Screenshots of the story shell (three stand-in chapters, real numbers from the data):

- Phone, 390 × 844: `shell-390x844.png`, all cards: `shell-390x844-all-cards.png`
- Desktop, 1440 × 900: `shell-1440x900.png`, all cards: `shell-1440x900-all-cards.png`

## The identity in one sentence

**A cheese rising over Lake Michigan, told in huge squeezed type on full-color cards.**

This is a provisional ruling (see `docs/decisions/007-own-loud-identity.md`): 311 Wrapped gets its
own loud, share-first look rather than the restrained look of Tarik's civic tools. The reason is
that the site only works if people post it. A card in an Instagram story gets about half a second,
so the look has to read at thumbnail size and feel like Milwaukee at a glance.

Where it comes from, all Milwaukee:

- **Lake Michigan blue** — the city's whole east edge, and the deep blue of the People's Flag of Milwaukee.
- **Cheese yellow** — the hook of the whole project, and the flag's gold sun.
- **Cream City cream** — the pale yellow brick Milwaukee is nicknamed for.
- **The sunrise over the lake** — the People's Flag shows a sun rising over the lake. Ours is a
  Swiss wheel with holes in it. It appears on the cards now and is the stand-in for the 3D scene
  on devices that can't run it.

What it deliberately is not: Spotify's look copied (borrowed, and we'd lose the comparison), or a
government dashboard (correct, tidy and never shared).

## Color

Every card is painted edge to edge in one of three "surfaces". There are no colored accents
sprinkled on a white page: a whole card is the color. Spotify Wrapped works this way too, and it
is what makes a screenshot recognizable from across the room.

| Name | Hex | Used for |
|---|---|---|
| Lake deep | `#0b2d4f` | Lake surface background; text on cream and gold cards |
| Lake | `#1f5fa6` | The lake in the sunrise picture; small secondary text on cream |
| Lake light | `#8cc4ea` | Lake stripes; secondary text on lake cards |
| Cheese gold | `#ffc629` | Gold surface background; the sun; big numbers on lake cards |
| Cream City cream | `#f6eedb` | Cream surface background; main text on lake cards |
| Ink | `#0a1b2e` | Main text on gold cards |

The three surfaces:

| Surface | Background | Main text | Secondary text | Highlight |
|---|---|---|---|---|
| `lake` | Lake deep | Cream | Lake light | Cheese gold |
| `gold` | Cheese gold | Ink | Lake deep | Lake deep |
| `cream` | Cream | Lake deep | Lake | Lake deep |

Each cheese also has its own color, for the 3D cheese, the cheese chapter and share images later:
Swiss `#f4dc7e`, Limburger `#d9c48a`, Smoked Gouda `#7a4a23`, Colby `#f2a541`, Brick `#e0b467`,
Sharp Cheddar `#f08a24`, Fresh Curds `#fbf3d5`.

### Contrast (WCAG AA)

WCAG AA (the accessibility standard the plan requires) asks for a contrast ratio of at least 4.5 : 1
for normal text and 3 : 1 for large text and for the outlines of buttons. Every pair the site uses:

| Text | On | Ratio | Passes for |
|---|---|---|---|
| Cream | Lake deep | 12.09 | all text |
| Cheese gold | Lake deep | 8.89 | all text |
| Lake light | Lake deep | 7.45 | all text |
| Ink | Cheese gold | 11.05 | all text |
| Lake deep | Cheese gold | 8.89 | all text |
| Lake deep | Cream | 12.09 | all text |
| Lake | Cream | 5.60 | all text |
| Ink | Cream | 15.03 | all text |
| Ink | Lake light | 9.26 | all text |
| Cream | Lake | 5.60 | all text |
| Ink | each cheese color except Smoked Gouda | 6.92 (Cheddar) to 15.62 (Curds) | all text |
| Cream | Smoked Gouda | 6.42 | all text |

One pair is **not allowed**: cheese gold on the middle lake blue (4.12) is too weak for normal text,
so gold text never sits on the lake stripes. Ratios were computed with the WCAG 2.x formula.

## Typefaces

Both are free under the SIL Open Font License (license files sit next to them in
`site/public/fonts/`), self-hosted (no font service is contacted when the page loads), and trimmed
to the characters English and Spanish need: all of á é í ó ú ñ ü, the capitals, and ¿ ¡ are included.

| Role | Face | Why | File size |
|---|---|---|---|
| Headlines and big numbers | **Anybody** (weight 100–900, width 50–150%) | A "variable" font: one file that can be squeezed narrow or stretched wide smoothly. Squeezed, it fits "MILWAUKEE" huge on a phone; the stretch is what makes the type move (see Motion). Heavy and friendly, closer to a cheese-shop sign than a newspaper. | 48.6 KB |
| Everything you read | **Atkinson Hyperlegible Next** (weight 200–800) | Designed by the Braille Institute so letters that are easy to confuse (I, l, 1; 0, O) look different. Right for a civic dataset that has to be read by everyone, including on a cracked phone in the sun. | 30.5 KB |

**Fonts total: 79.1 KB**, about 5% of the 1.5 MB first-load budget on a phone. The whole shell today
(fonts, code, styles and the city data, compressed as sent) is about 100 KB.

Sizes grow with the screen. Headlines are all caps, very heavy, squeezed to 72% width, and sized to
their column (they never break mid-word). Big numbers use "tabular" digits (every digit the same
width) so a counting number doesn't wobble.

## Layout

- **Phone (primary):** one chapter = one full screen, portrait. Words at the top, the picture (later
  the 3D map or cheese) fills the rest and runs to the screen edges.
- **Desktop (900 px and wider):** the same card splits in two: words on the left, picture on the
  right, side by side. A card without a picture (like the big-number card) uses the whole width.
- Thin bars across the top show how far through the story you are, one bar per chapter.
- A round arrow button in the corner goes to the next chapter; it disappears on the last one.

## Getting around

- **Phone:** swipe up and down. The page snaps so exactly one chapter fills the screen. This is the
  browser's own snapping, not custom code, so it feels like every other scrolling page on the phone.
- **Desktop keyboard:** ↓ / Page Down / Space go to the next chapter, ↑ / Page Up / Shift+Space go
  back, Home and End jump to the first and last. The arrow button is reachable with Tab.
- When a chapter comes into view the site tells it so ("enter"), and when it leaves ("leave"). That
  is the hook later chapters use to start and stop their animations, so nothing animates off screen.

## Motion

- **One authored moment per card:** when a card arrives, its headline starts squeezed and stretches
  out to its normal width over 0.9 seconds, slowing as it lands. The text is readable from the first
  frame; it only changes shape.
- Timing: quick feedback 160 ms, card color changes 520 ms, the headline stretch 900 ms. Movement
  eases out (fast start, gentle stop).
- **Reduced motion.** If a phone or computer is set to "reduce motion" (an accessibility setting),
  all of the above is switched off: no stretching type, instant jumps between chapters instead of
  smooth scrolling, and (per the project rules) the cheese will be a still picture with no camera
  flights. The words and numbers are exactly the same; only the movement goes.

## Accessibility basics

- Every number is real text on the page, not part of a picture, so screen readers read it and
  translation tools can see it.
- Every visible word comes from the English and Spanish string files (`site/src/i18n/`); nothing is
  typed into the layout code. A test fails if the two files ever have different keys.
- Keyboard focus shows as a thick outline in the card's text color, so it is visible on all three
  surfaces. Text you select highlights in cheese gold.
- The sunrise picture is marked decorative, so screen readers skip it.

## Borrowed from "Milwaukee in Miniature" (map only)

`/Users/tarikmoody/Projects/mke3d/DESIGN.md` was read as a reference for the 3D map only; its look
(dark rail, cream toolbar, amber, Barlow type) is not used here. Two rules carry over to the map
chapters: the 3D city is the main thing on screen and labels never cover it, and selection uses one
rare highlight color (here cheese gold, as there it was amber) so "your neighborhood" is easy to find.

## The 3D map

Screenshots: `map-390x844-city.png` (phone, whole city), `map-1440x900-city.png` (desktop, whole city),
`map-390x844-bay-view.png` (phone, flown to Bay View with its own request dots).

- **A model on a board.** The city sits on a dark board like an architect's model. Lake Michigan glows
  down the east side; rivers glow the same blue. A faint street grid shows in the gaps.
- **Height = requests per 1,000 residents.** A neighborhood with no residents to divide by (the port,
  industrial land) stays at the lowest height. Taller tiles are also a lighter blue. One unit in the
  scene is one kilometer, and the tallest tile is 3 km tall, about a sixth of the city's width.
- **Wax.** Each tile has a rounded edge and a thin glossy coat, like the wax on a cheese, and a narrow
  groove separates neighbors.
- **Dots are the cheese.** Every request is a dot in one of the cheese colors, by category (see
  `docs/decisions/008-map-blue-tiles-cheese-dots.md`): pothole Sharp Cheddar, sanitation Colby,
  lighting Swiss, yard Limburger, property Brick, other Fresh Curds. Highlighting a category dims the rest.
- **Your neighborhood.** Flying to one neighborhood dims all the others and draws a thin gold outline
  around it. Its own dots are drawn larger, and a tap anywhere within 22 px of one counts.
- **Camera.** Phones look down from the south, square-on and steep, so the tall city fills the screen;
  wide screens get a lower three-quarter view from the southwest. Flights take 1.6 seconds and slow
  as they land. With "reduce motion" on, the camera cuts instead of flying.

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
  from the upper left with a cool lake-blue rim from behind.
- **The reveal.** The whole wheel rolls in on its edge, tips over, the rest of the wheel slides away
  to leave the wedge, the holes punch in one at a time while the counter ticks up, then the rind
  darkens to this neighborhood's shade (about 5 seconds). With "reduce motion" on, the finished
  cheese appears at once. Before each hole punches, a faint disc shows where it will open.
- **Colors** come from the cheese swatches above; for Smoked Gouda the swatch is the rind.

## How this was designed, and what was skipped

The plan asked for the `impeccable` design skill. Its full process interviews the owner, writes a
`PRODUCT.md`, rolls competing design directions on a decision page and sends the build to a separate
reviewer. This task ran as a sub-step with no way to ask Tarik questions and with instructions not
to start reviewers of its own, so that interactive part was skipped. The direction came from the
written brief and the controller's ruling instead, and the skill's quality checklist and its
automatic checker (no findings) were applied to the result. If Tarik wants to see alternative
directions, that round can still be run on its own.

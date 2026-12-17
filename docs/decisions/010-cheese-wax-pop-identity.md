# 010 — The look becomes "Cheese Wax Pop": a risograph sticker sheet

**Decision** — The site's look changes from "Flag sunrise" to "Cheese Wax Pop". Every card is a whole sheet of one of five printing inks (wax red, cheese yellow, riso blue, ink, paper). Headlines are set in a fat, round display face (Bagel Fat One) with a misprinted second ink. Labels are set in a typewriter face (Space Mono). The pictures are cut paper: a Swiss-cheese sun sinking into wavy blue lake strips, and a cheese wedge on the share card. This replaces the look in decision 007; the reason for a loud look at all, that people have to want to post it, still stands.

**Why this came up** — After the first look shipped, Tarik compared four directions as finished share cards (`docs/design/directions/overview-share-cards.png`). The share card is what spreads the site, so the right look matters more than the cost of a redo. The stakes of a wrong pick: a share image that looks like every other "year in review" and gets scrolled past.

**Options**
- **A. Keep "Flag sunrise"** (`current.html`: squeezed all-caps type, flat lake-blue, gold and cream cards). Cost: nothing to rebuild, but it is the plainest of the four as a share card.
- **B. "Cheese Wax Pop"** (chosen): a risograph print, meaning cheap bright zine printing with grain, halftone dots and colors landing slightly off. Cost: a full restyle of every card, two new fonts, and the red and blue sheets are too dark for small text, so text there has to sit on paper labels.
- **C. Night** (`night.html`: a cheese moon over black water with shoreline lights) and **D. Supper club** (`supper.html`: a marquee-bulb cheese sun over a gold-lined lake). Cost: both lean on glow and light effects on dark backgrounds, which are harder to keep readable and sharp in a small phone thumbnail. (Tarik's own reasons for passing on them were not recorded.)

**What we chose and why** — Tarik chose B on Claude's recommendation. It is the most posted-looking of the four, and it is local without a map. Cheese wax, the People's Flag sun over the lake, and the hand-printed feel of a Milwaukee gig poster all show up in it. The build copies the mockup (`docs/design/directions/wax.html`) instead of re-deriving it from a description.

**What we gave up**
- Some of the brief's exact choices, where they missed the accessibility bar:
  - The palette yellow on wax red measures 2.97 : 1, just under the 3 : 1 that big text needs. Big yellow type on red uses a lifted yellow (`#ffde5e`, 3.24 : 1) instead, and the print grain sits under the words rather than on top of them. The grain still darkens the sheet around dark type, so contrast is measured from rendered screenshots: plain riso blue on yellow fell to 2.47 there, so numbers and bars on yellow use a deeper blue (`#00629e`, 3.38 as rendered).
  - Paragraphs stay in Atkinson Hyperlegible rather than Space Mono. A typewriter face tires the eye after a line or two.
- Small type straight on red or blue. It always sits on a paper chip, which is busier than the mockup in a few places.
- The flat look of the old map. The map only got new colors here, and the building-mass rebuild comes next.
- About 9 KB less first load than before, so nothing was given up on weight. The new fonts cost less than Anybody did.

**How we'll know if this was right**
- Share events per visit in Vercel Analytics, compared with the first week of the old look.
- Whether Tarik's own posted card is readable as a phone-sized thumbnail.
- The contrast test (`site/tests/unit/contrast.test.ts`) stays green as colors change.

**What actually happened** —

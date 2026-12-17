# 011 — The map shows Milwaukee's real buildings instead of raised neighborhood slabs

**Decision** — The 3D map stops raising each neighborhood as a block whose height is its request rate. It now shows the city's actual buildings. Citywide you see the skyline (about 6,100 of the tallest or largest buildings). Flying into a neighborhood adds every building in it, about 10,000 in Bay View. The request rate moves to the ground: each neighborhood's ground is tinted in one of five blue steps.

**Why this came up** — Tarik looked at the screenshots of the first map and said he expected to see individual building masses, and that the slabs looked confusing. A slab's height is an abstract number, and a stranger cannot tell what it means. The map is where people find their own block, so a map they can't recognize fails at its main job. The stakes of a wrong pick: a share card nobody recognizes as Milwaukee, or a page too heavy to run on a phone.

**Options**
- **A. Skyline citywide, every building in your neighborhood** (chosen). Footprints come from OpenStreetMap (a free, volunteer-made map of the world). Cost: a 290 MB download in the data pipeline, about 7 MB of building files on the site (each visitor loads about 180 KB for the city and up to 120 KB for their neighborhood, compressed), a credit line, and a share-alike license on the building files (ODbL, explained below). Heights are partly estimated.
- **B. Every building in the city, all the time.** Cost: about 254,000 buildings. A phone would download several megabytes and draw millions of triangles (the flat pieces a 3D shape is made of). At city zoom most houses would be smaller than a pixel, so the extra cost would buy nothing you can see.
- **C. Keep the slabs, explain them better** (labels, a legend). Cost: almost nothing to build, but it doesn't answer the complaint. The picture still isn't a place anyone recognizes.

**What we chose and why** — Tarik chose A on Claude's recommendation. It shows downtown's towers by the lake from across the city and the houses on your own street up close, and it stays light enough for a phone. Measured on a phone-sized page with the processor slowed 4 and 6 times, a frame takes about 2 ms (the budget for smooth motion is 33 ms), with 6 to 9 draw calls (the separate batches the graphics chip is asked to draw).

**What we gave up**
- **Exact heights.** OpenStreetMap has a height for only about 5,500 Milwaukee buildings. For the rest, the height comes from the number of stories the city records for the parcel (the plot of land) the building stands on, about 148,000 buildings. The rest are estimated from the building's type or footprint size, about 100,000 buildings. A garage on a parcel with a three-story house gets an estimate, not the house's height.
- **Courtyards.** Holes in footprints are dropped, so a building with a courtyard draws as solid.
- **True scale.** Buildings are drawn 8 times taller citywide and 2.5 times taller in a neighborhood, or they would vanish on a phone.
- **A simpler license.** The building files are a derivative of OpenStreetMap, so they are shared under the Open Database License (ODbL: anyone may reuse them if they credit OpenStreetMap and share changes under the same terms). The site credits "© OpenStreetMap contributors" in a corner of every map view and on the summary card, in English and Spanish, and `site/public/data/LICENSE-buildings.txt` says so in full.
- **Height as the ranking.** The request rate is now only a ground tint in five steps. That is less dramatic than a tall slab, and close shades are harder to tell apart.

**How we'll know if this was right**
- Shown the new phone screenshots (`docs/design/map-390x844-*.png`), someone from Milwaukee can name the area before reading any label.
- Frame time stays under 33 ms on a mid-range phone in the field (Vercel Speed Insights, or a real-device check before launch).
- Fewer people leave on the map chapter than on the chapter before it, once analytics are in.

**Follow-up, 2026-12-16: the phone's citywide view starts closer.** Tarik looked at the phone screenshot and said the camera should be closer in: with the whole city in frame, downtown was a small cluster and the skyline barely read. On phones (a map narrower than 600 px) the citywide view now frames downtown only: the towers, the river's mouth, the harbor and the lakefront edge. The rest of the city runs off the screen edges. What we gave up: on a phone you can no longer see every neighborhood at once, so "tap your neighborhood on the map" only reaches the ones near downtown; the list and "use my location" still reach all 190. Desktop framing did not change. Before/after: `docs/design/map-390x844-city-before.png` and `map-390x844-city.png`. (The story's own map area on a phone is 390 x 332, wider than tall, so the rule is the screen's width, not portrait versus landscape.)

**What actually happened** —

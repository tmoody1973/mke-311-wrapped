# 009 — Cheese holes are real openings on flat cut faces, not CSG and not painted on

**Decision** — Each hole in a cheese is a round opening cut into one of its flat cut faces, with a small bowl (half a sphere, seen from inside) sitting behind it, so the hole's walls catch the light like a real Swiss eye. No CSG library (constructive solid geometry: software that subtracts one 3D shape from another) is added.

**Why this came up** — Holes carry the pothole data (3 to 60 per neighborhood), so they have to be countable and look like holes on a share card. Decision 006 left open how to make them: really cut them, or fake them in the surface. If they look painted on, the cheese reads as a toy; if the cutting is heavy, the reveal stutters on a phone.

**Options**
- **A. Openings on flat faces plus a bowl behind each** (chosen). Cost: holes can only land on flat faces, so every cheese body is built from flat-faced pieces (wedges, blocks, a log, extruded curds), and each body needs a rule for how deep a hole can go before it pokes out the other side.
- **B. True cutting with a CSG library** (three-bvh-csg with three-mesh-bvh, or the Manifold engine). Cost: roughly 40 to 60 KB gzipped for the first and a few hundred KB of WebAssembly for the second, against a 1.5 MB first-load budget, and cutting 60 holes takes noticeable time on a phone, every time a cheese is built.
- **C. Dark discs or a shader** (a small program that colors the surface) that draws holes onto a smooth face. Cost: no real depth, so the light inside never changes and the holes read as spots at share-card size.

**What we chose and why** — A, by Claude while building the cheese (Task 12). It gives real depth for no new dependency: the cheese code is 9.4 KB gzipped, and a 60-hole Swiss draws in 9 draw calls and about 22,000 triangles. It also handles the reveal neatly: a flat plug covers each opening and shrinks away as that hole "punches in".

**What we gave up** — Holes never break through a curved rind or an edge the way real eyes sometimes do, and a future base model from a library or Meshy (decision 006) has to hand over its cut faces as flat outlines for holes to land on.

**How we'll know if this was right** — At share-card size, people read the Swiss as Swiss, and two Swiss with different hole counts look different side by side (`docs/design/cheese-1440x900-two-swiss.png`). The reveal stays at 30 fps or better on a mid-range Android.

**What actually happened** —

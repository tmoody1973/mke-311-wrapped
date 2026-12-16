# 003 — Pick each neighborhood's cheese by what it reports unusually often

**Decision** — A neighborhood's cheese comes from the kind of request it makes far more than the city average, not from its single most common request.

**Why this came up** — Potholes are the top request across the whole city. If we went by each neighborhood's top request, nearly every neighborhood would come out Swiss, and the cheese would stop meaning anything.

**Options**
- *Top request:* simple to explain. Cost: almost everyone gets the same cheese.
- *Over-index (share of a request type in the neighborhood ÷ share citywide):* spreads the cheeses out and says something true about each place. Cost: harder to explain in one line.
- *Hand-picked cheeses:* Cost: it doesn't scale to 190 neighborhoods and isn't really data-driven.

**What we chose and why** — Over-index, with a minimum count so tiny numbers can't win (Claude's call, inside a cheese table Tarik approved). The goal is that no single cheese covers more than about 30% of neighborhoods.

**What we gave up** — A neighborhood with tons of potholes might still not be Swiss, if every other neighborhood also has tons of potholes.

**How we'll know if this was right** — On the real data, no cheese covers more than 30% of neighborhoods, and people who know a neighborhood agree its cheese "fits."

**What actually happened** —

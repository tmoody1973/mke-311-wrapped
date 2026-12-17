# 020 — No building-permits section at launch; the story stays 311 only

**Decision** — Milwaukee 311 Wrapped launches with 311 data only. There is no per-neighborhood
section on building permits.

**Why this came up** — After Fresh Curds moved to 311 (decision 019), Tarik asked whether a permits
section would still be useful to Milwaukeeans. "What's being built on my block" is a real interest,
so it was worth checking the data before saying no.

**Options**
- *A. Launch 311 only* (chosen). Cost: no permits story, even for neighborhoods with a lot of building.
- *B. One citywide "beyond 311" card.* Cost: a second data source in the story, and the same
  stale-data problem as C, just once.
- *C. A permits section in every neighborhood.* Cost: re-adding the permit download and matching, a
  new chapter in two languages, and the data problems below.

**What we chose and why** — A (Tarik), on Claude's count of the city's permit file:
- The 2026 data stops on June 12, so permit numbers would be half a year behind the 311 numbers next
  to them, and readers would not know.
- 434 permits in 2026, in four types (residential and commercial alterations and new construction).
  57 neighborhoods have 0, and 139 of 190 have 2 or fewer, so most sections would be empty.
- About 1,500–1,800 permits a year with no electrical, plumbing or demolition permits looks like a
  subset of what the city issues (Claude's inference, not confirmed with the city).

**What we gave up** — The neighborhoods that are building a lot (Bay View 43, Juneau Town 16,
Riverwest 15) don't get that told. Construction shows up only through 311 complaints and Fresh Curds.

**How we'll know if this was right** — Ask the city's open data team whether a complete, current
permit feed exists. If it does, permits are a candidate for a second version. If it doesn't, A was
the only honest choice.

**What actually happened** —

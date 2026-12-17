# 013 — The share image's "one surprising number" comes from a fixed rule, not from picking per neighborhood

**Decision** — Each share image shows one number chosen by a simple rule: the count behind why the neighborhood got its cheese (potholes for Swiss, new-construction permits for Fresh Curds, and so on), then its per-resident rank. Neighborhoods with too few residents to rank show total requests instead and never show a rank.

**Why this came up** — The spec asks for "one surprising number" on every image, for 190 neighborhoods in two languages. Nobody can hand-pick 190 numbers, and a number that doesn't connect to the cheese leaves the reader wondering why it's there. A rank for a park or an industrial area with a handful of residents would be misleading.

**Options**
- **A. The count behind the cheese's reason** (chosen). Cost: for some neighborhoods the number is small and not very surprising (Bay View: 7 new-construction permits).
- **B. Whichever of a neighborhood's numbers is furthest from the city average.** Cost: more code and a new rule to explain, and the number would often have nothing to do with the cheese.
- **C. Always total requests.** Cost: the same kind of number on every image; nothing for a friend to compare except size.

**What we chose and why** — The controller chose A (Claude built it). It ties the number to the verdict right above it ("YOU'RE SWISS." then "102 potholes reported"), it needs no new data, and it is easy to explain on the site. The rule is in `site/src/share/stats.ts` and in `docs/design/README.md`, "Share images".

**What we gave up** — The most striking number for each neighborhood. A Fresh Curds image shows a single-digit permit count where its request total might be more impressive.

**How we'll know if this was right**
- Tarik reads ten random images and finds each number makes sense next to its cheese.
- No non-residential neighborhood's image shows a "#" (a unit test checks Menomonee River Valley and a quiet park).

**What actually happened** —

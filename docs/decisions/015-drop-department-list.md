# 015 — Drop the "Who picked up" department list

**Decision** — The neighborhood card no longer lists which city departments handled its requests. It shows one ranked table of what people asked for, and one sentence naming the top request.

**Why this came up** — Comparing our story with NYC 311 Wrapped, Tarik asked of the "Who picked up" section: "what does this even mean???" Checking where the list came from showed the real problem. The city's 311 feed has no department field. We filled it from our own lookup table (`data/request_categories.csv`), which maps each request type to the department we believe handles it. So the list was our guess, presented as city data, and it repeated the request list above it in different words. If we kept it, residents would read an invented fact as a public record.

**Options**
- **A. Remove it.** Cost: one less "who handles this" fact on the card; a reader curious about the department has to look it up.
- **B. Keep it, labelled as our estimate.** Cost: a caveat on a card that is already dense, for a fact that is a mapping, not a measurement.
- **C. Show department next to each request row.** Cost: the same guess, just quieter; still not city data.

**What we chose and why** — A, proposed by Claude and approved by Tarik with the story clarity design. The card's job is "what did my neighborhood ask for." A guessed department doesn't answer that, and it made the card harder to read.

**What we gave up** — The department mapping still exists in the data and in the map popups' types, but readers no longer see who is responsible. If the city later publishes a real department field, this is worth revisiting.

**How we'll know if this was right** — Nobody asks where the departments went, and readers describe the neighborhood card correctly ("potholes were No. 1 here") when asked what it said.

**What actually happened** —

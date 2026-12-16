# 001 — Build it as a static, precomputed site

**Decision** — All the data crunching happens once on a laptop, and the website is just files: no server, no live data.

**Why this came up** — The site has to survive a sudden rush of visitors when people start sharing it. The city's data service was slow and timed out several times during research. If the site depended on it live, a viral moment could break it.

**Options**
- *Static and precomputed:* a script turns the city's data into small files, one per neighborhood, and the site just loads them. Cost: updating the data means re-running the script and redeploying.
- *Static site plus a small server:* the server pulls live city data and draws share images on request. Cost: more pieces that can fail on launch day, and it depends on the city's slow data service.
- *A full app framework (Next.js):* Cost: complexity for features the site doesn't need.

**What we chose and why** — Static and precomputed (Tarik). There are only 190 neighborhoods, so every page and every share image can be made in advance.

**What we gave up** — The data isn't live. Whatever was true on the day of the last data pull is what the site shows.

**How we'll know if this was right** — The site stays up and loads quickly on launch day with no server errors, and a data refresh takes under an hour.

**What actually happened** —

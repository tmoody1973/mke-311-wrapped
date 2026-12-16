# 002 — Draw the map ourselves in three.js instead of using a map service

**Decision** — The Milwaukee map is a stylized 3D model we build from the city's boundary files, not a zoomable street map.

**Why this came up** — The map is the visual centerpiece, and it has to look distinctive and run smoothly on phones. Map services look like Google Maps and add weight.

**Options**
- *three.js only:* total control over the look, small download, no API keys. Cost: no zooming in to street level.
- *MapLibre (an open-source web map) plus 3D on top:* real streets you can zoom into. Cost: map tiles have to be hosted, it's heavier on phones, and it looks like an ordinary map.
- *deck.gl (a data-visualization library):* fast to build. Cost: it looks like every other data dashboard.

**What we chose and why** — three.js only (Tarik, on Claude's recommendation). Street-level zoom was something we wanted to avoid anyway, because it could single out individual homes.

**What we gave up** — Nobody can zoom in to their own block.

**How we'll know if this was right** — The map holds at least 30 frames per second on a mid-range Android phone, and people mention the look when they share.

**What actually happened** —

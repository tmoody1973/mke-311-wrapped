# 018 — Drag and zoom the 3D map, with a 400 m limit and smaller dots on phones

**Decision** — The map pans by dragging, zooms with +/− buttons or a pinch, and has a Reset view button. It never zooms closer than a view about 400 m across, never pans off the built-up city, and keeps the reader's view when the screen resizes. Dots stay 8–14 px on screen (5–14 px on map stages narrower than 600 px).

**Why this came up** — Tarik clicked the map, it flew into a neighborhood, and he was stuck: "I click and it zoomed in but I can't zoom back out, pan, etc." He chose to keep the 3D map and add drag and zoom. Zooming creates two new risks. Close up, a dot could look like it marks one house, although every dot is already moved 25–60 m for privacy. And on a phone, 2,213 Bay View dots at the planned 8 px merged into one orange mass that hid the neighborhood's colour, which is the card's per-1,000-residents signal.

**Options**
- **A. Drag and zoom with limits; dots sized on screen; smaller on phones.** Cost: more interaction code on a page that also scrolls; phones get smaller dots than the design said.
- **B. Switch to a flat 2D map library.** Cost: drops the 3D buildings Tarik wanted.
- **C. No zoom, only a "back to city" button.** Cost: the map stays a picture; you can't look closer at your block.

**What we chose and why** — A. Tarik chose 3D with drag and zoom. Claude ruled on the details:
- A plain mouse wheel keeps scrolling the story, so the map can't trap the page.
- On a phone, one finger scrolls the story and two fingers move the map.
- The 400 m limit holds both ways, side to side and front to back, so a phone held sideways can't get closer.
- The phone dot minimum drops from 8 to 5 px. Taps use a fixed area around the finger, so the smaller dots are no harder to tap.

**What we gave up** — Simplicity. The gesture code had to handle details like a missed finger-lift or a drag that ends where it started. Both caused bugs the reviews caught. Two-finger gestures can't be tested in our automated browser, so they are unverified on real iPhones and Androids. The design's "at least 8 px" dot rule no longer holds on phones.

**How we'll know if this was right** — On a real iPhone and Android, two fingers move the map, one finger scrolls the story, and tapping a dot opens its popup. No reader reports being stuck on the map again.

**What actually happened** —

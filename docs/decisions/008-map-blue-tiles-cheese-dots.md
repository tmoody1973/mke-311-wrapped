# 008 — On the map, neighborhoods are lake blue and the cheese colors belong to the request dots

**Decision** — The 3D map paints every neighborhood tile in shades of Lake Michigan blue (taller and lighter = more 311 requests per 1,000 residents) and uses the seven cheese colors only for the ~50,000 request dots on top.

**Why this came up** — The map has two things that could carry color: the neighborhood tiles (each neighborhood already has its own cheese) and the request dots (each has a category: pothole, sanitation, lighting and so on). The plan says the dots are colored by category with the cheese colors. If the tiles were cheese-colored too, yellow dots would sit on yellow tiles and disappear. Getting it wrong means a map where you can see the city or the requests, but not both.

**Options**
- **A. Blue tiles, cheese-colored dots** (chosen). Cost: the map is mostly blue, and a neighborhood's own cheese doesn't show on the map; it shows on its card instead.
- **B. Each tile in its neighborhood's cheese color, dots in one plain color.** Cost: breaks the plan's rule that dots are colored by category, and seven yellows and oranges side by side read as one blob from a phone's distance.
- **C. Cream City cream tiles, cheese-colored dots.** Cost: Swiss and Fresh Curds dots are nearly the same color as cream and vanish.

**What we chose and why** — A, by Claude while building the map (Task 11). Warm dots on cool tiles is the strongest contrast the palette allows, and it keeps cheese gold free as the one highlight color for "your neighborhood" (a gold outline), as the design rules ask.

**What we gave up** — The six category colors are all yellows and oranges, so telling categories apart by eye is hard. The map leans on `highlightCategory`, which dims every other category, rather than on the colors alone. Smoked Gouda's dark brown is left out because it disappears on blue.

**How we'll know if this was right** — At phone size, can someone point to their neighborhood and say whether it's tall or short in under a few seconds? With one category highlighted, can they see where it clusters?

**What actually happened** —

# 012 — The cheese is drawn in a flat "print" look on the share image and the cheese card

**Decision** — The share images and the story's cheese card show each neighborhood's real 3D cheese (its own shape, holes and rind), but drawn like the rest of the printed sheet: three flat tones per surface, an ink outline, ink-dark holes, and a paper edge with a hard ink shadow round the whole cheese, like a sticker.

**Why this came up** — The share image is the part of the project most people will see, and it has to stop a scroll in about half a second. The mockup Tarik chose (`docs/design/directions/wax-share.png`) uses a flat cut-paper wedge. The built 3D cheese was soft and shaded like a food photo, which clashed with the flat type, chips and stickers around it. Getting this wrong means a share card that looks like two designs pasted together.

**Options**
- **A. The 3D cheese in a flat print look** (chosen). Cost: a second set of materials in the cheese code and a second lighting setup; the crumbs and the fine grain on the cut face are dropped in this look.
- **B. The mockup's flat drawn wedge for everyone.** Cost: every Swiss neighborhood gets the same picture, so the image says nothing about your neighborhood, and only Swiss has holes.
- **C. The soft 3D cheese as it was.** Cost: none to build, but it keeps the clash.

**What we chose and why** — The controller picked A for Tarik's project (Claude built it). The cheese stays data: two neighborhoods with the same cheese still look different (hole count and placement, rind darkness), which a flat drawing can't do, and the print look keeps it in the mockup's style. The story's cheese card switched to the same look, so what people see in the story is what they post.

**What we gave up**
- The crumbs: outlined on a flat sheet they read as noise. Age now shows only as a slightly deeper paste.
- The soft look's cut-face grain, sheen and blue rim light (still available as `style: 'soft'`, used by the dev view).
- A halftone on the shaded side, which the mockup has. It was optional and skipped.
- Some faithfulness of color: shaded faces are a flat step darker, and a dark rind goes toward warm brown rather than near-black (darkened yellow printed flat turns olive).

**How we'll know if this was right**
- Shown a share image next to `wax-share.png`, Tarik reads them as the same design.
- People can tell two Swiss neighborhoods' images apart side by side.
- Shares per visit (the `share` analytics event) once the site is live.

**What actually happened** —

# 006 — Realistic cheese base models, with the data-driven details added in code

**Decision** — Each cheese type gets one realistic base 3D model, found first in a free model library and generated with Meshy (an AI service that turns a text or image prompt into a 3D model) only where the library has nothing usable. The parts that carry each neighborhood's data stay in code: holes cut in (3 to 60, tracking pothole share), rind darkness (lighting complaints) and aging (request volume).

**Why this came up** — Tarik asked whether Meshy could make the cheese look more accurate. The original plan drew every cheese purely in code, which keeps it light and fully data-driven but looks more illustrated than real. The risk on the other side: a Meshy model is a fixed object, so a Meshy Swiss would have the same holes for every neighborhood, and the cheese would stop telling that neighborhood's story.

**Options**
- **A. Hybrid.** A realistic base mesh per cheese; code varies the holes, rind and age per neighborhood. Cost: Meshy credits for up to 7 models, shrinking each to fit the page's load budget, and about a day more work in the cheese-model task for cutting holes or faking them in a shader (a small program that colors the surface).
- **B. All in code** (the original plan). Cost: a stylized, less realistic look.
- **C. All Meshy.** Cost: the data no longer shapes the cheese, and the files are heavy on phones.

**What we chose and why** — A, chosen by Tarik on Claude's recommendation. It keeps the one thing that makes the cheese personal (the numbers shape it) while raising how real it looks on a share card.

**What we gave up** — Simplicity and some load time. Hole cutting on a detailed mesh is harder than on a shape built in code, and a model from outside has to match the site's visual style. The Meshy connection has not been tested yet and needs Tarik to sign in.

**How we'll know if this was right** — The cheese reveal loads within the site's budget on a mid-range phone, two neighborhoods with different pothole shares look visibly different side by side, and people sharing their card react to the cheese.

**What actually happened** —

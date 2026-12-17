# 014 — The page-weight budget is checked on a separate test build, with every response gzipped

**Decision** — An automated test loads the production build of `/n/bay-view/` and `/` on a phone-sized screen and adds up the gzipped size of everything that arrives in the first 5 seconds; it fails above 1.5 MB. That build lives in its own folder (`site/dist-e2e/`), not the deploy folder, and the same build serves the "no WebGL" test.

**Why this came up** — The plan sets a first-load budget of 1.5 MB on a phone. The local test server (`vite preview`, which serves the built site) sends files uncompressed, while Vercel compresses text. Measuring raw bytes would fail a site that is fine in real life; measuring nothing would let it grow unchecked. A second problem: another test rebuilds the deploy folder from scratch while it runs, which would pull files out from under any test reading that folder at the same moment.

**Options**
- **A. Gzip each response in the test and sum that; give the tests their own build folder** (chosen). Cost: gzip is a stand-in for Vercel's compression (Brotli on text is a little smaller), so the number is close, not exact; and the test run builds the site once more, about 10 seconds.
- **B. Count the raw bytes.** Cost: about 2 MB raw for `/n/bay-view/` today, so it would fail a page that ships well under budget.
- **C. Measure only against a real Vercel deploy.** Cost: no check on pull requests, which is when growth sneaks in.

**What we chose and why** — The controller ruled A (Claude built it). It runs on every pull request in CI, its number tracks what a phone downloads, and it logs the raw bytes too, so a jump in either shows up. The real compressed size is checked once at deploy.

**What we gave up** — An exact figure. The test can disagree with Vercel by a few percent, and it counts only what lands in 5 seconds: a slow phone that keeps downloading after that is not measured here.

**How we'll know if this was right**
- At deploy, the Network panel on a phone shows the first load under 1.5 MB, near the test's number (903 KB gzipped for `/n/bay-view/` on 2026-12-16).
- Over the next changes, the budget test fails before a real phone notices the extra weight, not after.

**What actually happened** —

// First mobile load ≤ 1.5 MB. vite preview does not compress, so this gzips every response body that
// arrives in the first 5 s (the map preloads at 1.5 s, so three.js, map.json and the skyline count) and
// sums that. Real Vercel compression (Brotli on text, PNG/WOFF2 as they are) is checked at deploy.
// Runs against the production build (the "prod" project).
import { gzipSync } from 'node:zlib'
import { expect, test, type Response } from '@playwright/test'

const BUDGET = 1.5e6 // bytes
const WINDOW_MS = 5000
const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
test.describe.configure({ retries: 0 }) // a budget that passes only on retry has not passed

for (const path of ['/n/bay-view/', '/']) {
  test(`first load of ${path} transfers at most 1.5 MB (gzipped)`, async ({ page }) => {
    await page.route('**/_vercel/insights/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }))
    const responses: Response[] = []
    page.on('response', (r) => responses.push(r))
    await page.goto(path, { waitUntil: 'commit' })
    await page.waitForTimeout(WINDOW_MS)
    const got = responses.slice() // only what arrived inside the window
    const rows = await Promise.all(got.map(async (r) => {
      const body = await r.body().catch(() => Buffer.alloc(0)) // redirects and aborted requests have none
      return { url: new URL(r.url()).pathname, raw: body.length, gzip: body.length ? gzipSync(body).length : 0 }
    }))
    const raw = rows.reduce((s, r) => s + r.raw, 0)
    const gzip = rows.reduce((s, r) => s + r.gzip, 0)
    console.log(`${path}: ${rows.length} responses, ${kb(gzip)} gzipped, ${kb(raw)} raw`)
    for (const r of rows.sort((a, b) => b.gzip - a.gzip).slice(0, 8)) console.log(`  ${kb(r.gzip).padStart(7)}  ${kb(r.raw).padStart(7)} raw  ${r.url}`)
    expect(rows.length).toBeGreaterThan(3) // the page, its script, its CSS, city.json at least
    expect(gzip).toBeLessThanOrEqual(BUDGET)
  })
}

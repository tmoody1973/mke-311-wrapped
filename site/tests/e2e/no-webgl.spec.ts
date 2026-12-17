// Without WebGL the map and cheese chapters show the pre-rendered share images instead of canvases:
// the neighborhood's square card (share/<lang>/<slug>-square.png) and the citywide one (city-square.png).
// Runs against the production build (the "prod" project serves dist-e2e/), where those images live.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const SITE = resolve(import.meta.dirname, '../..')
const SLUG = 'bay-view'
const SHOTS = resolve(SITE, '../docs/design')

test.describe.configure({ mode: 'serial', timeout: 120_000 })
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })

test.beforeAll(() => {
  // Only the images these tests show, drawn by the dev server (which has WebGL) into the served build.
  execFileSync('node', ['scripts/render-share.ts', '--slug', `city,${SLUG}`, '--lang', 'en,es', '--format', 'square',
    '--out', 'dist-e2e/share'], { cwd: SITE, env: { ...process.env, RENDER_BASE_URL: 'http://localhost:4173', SITE_URL: 'http://localhost:4175' }, stdio: 'inherit' })
})

/** As if the browser had WebGL switched off or its GPU blocklisted: no WebGL context is ever handed out. */
async function withoutWebGL(page: Page): Promise<string[]> {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/i.test(kind) ? null : getContext.call(this, kind as '2d', ...(rest as []))
    } as typeof getContext
  })
  await page.route('**/_vercel/insights/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' })) // Vercel serves it
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}

/** Scrolls to every chapter in turn, as a reader would, and returns their ids. */
async function readThrough(page: Page): Promise<string[]> {
  await page.locator('#chapter-summary').waitFor({ state: 'attached' }) // the story has mounted
  const ids = await page.locator('section.card').evaluateAll((cards) => cards.map((c) => c.id))
  for (const id of ids) {
    await page.locator(`#${id}`).evaluate((el) => el.scrollIntoView())
    await expect(page.locator(`#${id}`)).toHaveClass(/is-active/)
  }
  return ids
}

const still = (page: Page, chapter: string) => page.locator(`#chapter-${chapter} .card__stage img.card__still`)

async function expectLoaded(page: Page, chapter: string, src: string) {
  await page.locator(`#chapter-${chapter}`).evaluate((el) => el.scrollIntoView())
  const img = still(page, chapter)
  await expect(img).toHaveAttribute('src', src)
  await expect(img).toHaveAttribute('alt', /\S/)
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(1080)
  await expect(page.locator(`#chapter-${chapter} .kinetic div`)).toHaveCount(0) // headline settled (for the screenshots)
}

test('EN neighborhood story completes with pictures in place of the map and the cheese', async ({ page }) => {
  const errors = await withoutWebGL(page)
  await page.goto(`/n/${SLUG}/`)
  const ids = await readThrough(page)
  expect(ids.at(-1)).toBe('chapter-summary')
  await expect(page.locator('canvas')).toHaveCount(0)
  await expectLoaded(page, 'pick', '/share/en/city-square.png')
  await page.screenshot({ path: `${SHOTS}/fallback-390x844-pick.png` })
  await expectLoaded(page, 'your-hood', `/share/en/${SLUG}-square.png`)
  await page.screenshot({ path: `${SHOTS}/fallback-390x844-your-hood.png` })
  await expectLoaded(page, 'cheese', `/share/en/${SLUG}-square.png`)
  await expect(page.locator('#chapter-cheese .cheese__holes')).toHaveText(/\d/) // the count is still DOM text
  await page.screenshot({ path: `${SHOTS}/fallback-390x844-cheese.png` })
  await page.waitForTimeout(2000) // past the map preload: it must not try to start WebGL
  expect(errors).toEqual([])
})

test('ES citywide story completes with the Spanish citywide picture', async ({ page }) => {
  const errors = await withoutWebGL(page)
  await page.goto('/es/')
  const ids = await readThrough(page)
  expect(ids.at(-1)).toBe('chapter-summary')
  await expect(page.locator('canvas')).toHaveCount(0)
  await expectLoaded(page, 'pick', '/share/es/city-square.png')
  await page.waitForTimeout(2000)
  expect(errors).toEqual([])
})

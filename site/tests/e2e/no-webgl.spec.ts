// Without WebGL the map and cheese chapters show the pre-rendered share images instead of canvases:
// the neighborhood's square card (share/<lang>/<slug>-square.png) and the citywide one (city-square.png).
// Runs against the production build (the "prod" project serves dist-e2e/), where those images live.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import en from '../../src/i18n/en.json' with { type: 'json' }

const SITE = resolve(import.meta.dirname, '../..')
const SLUG = 'bay-view'
const SHOTS = resolve(SITE, '../docs/design')
// The docs/design/fallback-*.png pictures are rewritten only on request, never on CI.
const UPDATE_SHOTS = process.env.UPDATE_DOCS_SHOTS === '1' && !process.env.CI
const shoot = (page: Page, name: string) => (UPDATE_SHOTS ? page.screenshot({ path: `${SHOTS}/fallback-390x844-${name}.png` }) : null)
// Without WebGL only the entry's own scripts load: never three.js, the map or the cheese.
const STATIC_JS = /\/assets\/(main|preload-helper)-[\w-]+\.js$/

test.describe.configure({ mode: 'serial', timeout: 120_000 })
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })

test.beforeAll(() => {
  // Only the images these tests show, drawn by the dev server (which has WebGL) into the served build.
  execFileSync('node', ['scripts/render-share.ts', '--slug', `city,${SLUG}`, '--lang', 'en,es', '--format', 'square',
    '--out', 'dist-e2e/share'], { cwd: SITE, env: { ...process.env, RENDER_BASE_URL: 'http://localhost:4173', SITE_URL: 'http://localhost:4175' }, stdio: 'inherit' })
})

/**
 * As if the browser had WebGL switched off or its GPU blocklisted: no WebGL context is ever handed out.
 * broken: a context is handed out, but one three.js can't use, so its renderer throws on creation.
 */
async function withoutWebGL(page: Page, broken = false): Promise<{ errors: string[]; scripts: string[]; data: string[] }> {
  await page.addInitScript((broken) => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      if (!/webgl/i.test(kind)) return getContext.call(this, kind as '2d', ...(rest as []))
      const w = window as unknown as { __rendererTries?: number }
      if (rest.length) w.__rendererTries = (w.__rendererTries ?? 0) + 1 // three.js asks with attributes; the probe doesn't
      return broken ? { canvas: this, getExtension: () => null } : null
    } as typeof getContext
  }, broken)
  await page.route('**/_vercel/insights/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' })) // Vercel serves it
  const errors: string[] = [], scripts: string[] = [], data: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname
    if (path.startsWith('/assets/') && path.endsWith('.js')) scripts.push(path) // our own bundles
    if (path.startsWith('/data/')) data.push(path)
  })
  return { errors, scripts, data }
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
  const { errors, scripts, data } = await withoutWebGL(page)
  await page.goto(`/n/${SLUG}/`)
  const ids = await readThrough(page)
  expect(ids.at(-1)).toBe('chapter-summary')
  await expect(page.locator('canvas')).toHaveCount(0)
  await expectLoaded(page, 'pick', '/share/en/city-square.png')
  await shoot(page, 'pick')
  await expectLoaded(page, 'your-hood', `/share/en/${SLUG}-square.png`)
  await shoot(page, 'your-hood')
  await expectLoaded(page, 'cheese', `/share/en/${SLUG}-square.png`)
  await expect(page.locator('#chapter-cheese .cheese__tally')).toHaveText(en['cheese.holesNote']) // still DOM text
  await shoot(page, 'cheese')
  await page.waitForTimeout(2000) // past the map preload: it must not try to start WebGL
  expect(errors).toEqual([])
  expect(scripts.filter((s) => !STATIC_JS.test(s))).toEqual([])
  expect(data.filter((d) => /\.bin$|map\.json$/.test(d))).toEqual([]) // no dots, buildings or map outlines either
})

test('ES citywide story completes with the Spanish citywide picture', async ({ page }) => {
  const { errors, scripts } = await withoutWebGL(page)
  await page.goto('/es/')
  const ids = await readThrough(page)
  expect(ids.at(-1)).toBe('chapter-summary')
  await expect(page.locator('canvas')).toHaveCount(0)
  await expectLoaded(page, 'pick', '/share/es/city-square.png')
  await page.waitForTimeout(2000)
  expect(errors).toEqual([])
  expect(scripts.filter((s) => !STATIC_JS.test(s))).toEqual([])
})

test('WebGL there but three.js can\'t start on it: the same pictures, and no "tap" hints', async ({ page }) => {
  const { errors } = await withoutWebGL(page, true)
  await page.setViewportSize({ width: 1280, height: 800 }) // wide enough that the map's "tap" hint would show
  await page.goto(`/n/${SLUG}/`)
  await readThrough(page)
  await expectLoaded(page, 'pick', '/share/en/city-square.png')
  await expect(page.locator('#chapter-pick .pick__hint')).toBeHidden()
  await expectLoaded(page, 'your-hood', `/share/en/${SLUG}-square.png`)
  await expect(page.locator('#chapter-your-hood')).not.toContainText(en['hood.tapHint'])
  await expectLoaded(page, 'cheese', `/share/en/${SLUG}-square.png`)
  await expect(page.locator('#chapter-cheese .cheese__tally')).toHaveText(en['cheese.holesNote'])
  await expect(page.locator('canvas:visible')).toHaveCount(0)
  await page.waitForTimeout(2000) // past the map preload
  // Tried once, logged once: after the first failure every chapter goes straight to its picture.
  // (three.js logs its own "THREE.WebGLRenderer: …" line as it throws; ours is the one other.)
  expect(await page.evaluate(() => (window as unknown as { __rendererTries?: number }).__rendererTries)).toBe(1)
  expect(errors.filter((e) => !e.startsWith('THREE.'))).toEqual([expect.stringContaining('WebGL failed to start')])
  expect(errors.length).toBeLessThanOrEqual(2)
})

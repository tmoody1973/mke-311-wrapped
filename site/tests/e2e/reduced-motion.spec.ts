// prefers-reduced-motion: the cheese is finished the moment it shows, no GSAP tween ever runs, the
// headlines are never split, and the map cuts instead of flying.
import { expect, test, type Page } from '@playwright/test'

const SLUG = 'bay-view'
const card = (page: Page, id: string) => page.locator(`#chapter-${id}`)

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })

/** Tweens and timelines GSAP is playing right now. Uses the page's own gsap instance (as kinetic.spec.ts). */
const activeTweens = (page: Page) =>
  page.evaluate(async () => {
    const src = await (await fetch('/src/story/kinetic.ts')).text()
    const { gsap } = await import(src.match(/["']([^"']*\/deps\/gsap\.js[^"']*)["']/)![1])
    return gsap.globalTimeline.getChildren(true, true, true).filter((t: { isActive(): boolean }) => t.isActive()).length
  })

test('the cheese shows finished at once, with its final hole count, and nothing tweens', async ({ page }) => {
  await page.goto(`/n/${SLUG}/`)
  await card(page, 'cheese').evaluate((el) => el.scrollIntoView())
  const holes = card(page, 'cheese').locator('.cheese__holes')
  await expect(holes).toHaveText(/\d/) // set once the cheese chunk has loaded
  const first = await holes.textContent()
  expect(await activeTweens(page)).toBe(0)
  await expect(card(page, 'cheese').locator('canvas.cheese-canvas')).toBeVisible()
  await page.waitForTimeout(1500) // a reveal would still be punching holes here
  expect(await holes.textContent()).toBe(first)
  expect(first).not.toMatch(/^0\b/)
  expect(await activeTweens(page)).toBe(0)
})

test('headlines are never split into animated words', async ({ page }) => {
  await page.goto(`/n/${SLUG}/`)
  for (const id of ['title', 'your-hood', 'cheese']) {
    await card(page, id).evaluate((el) => el.scrollIntoView())
    await expect(card(page, id)).toHaveClass(/is-active/)
    expect(await card(page, id).locator('.kinetic [aria-hidden], .kinetic div').count()).toBe(0)
    expect(await activeTweens(page)).toBe(0)
  }
})

test('the map lands on the neighborhood instantly: no camera flight', async ({ page }) => {
  await page.goto(`/n/${SLUG}/`)
  await card(page, 'your-hood').evaluate((el) => el.scrollIntoView())
  await expect(card(page, 'your-hood').locator('canvas.map-canvas')).toBeAttached()
  // window.__map exists on the dev server only; Playwright runs the dev server for this project.
  await expect.poll(() => page.evaluate(() => 'flyTo' in ((window as { __map?: object }).__map ?? {})), { timeout: 15_000 }).toBe(true)
  const r = await page.evaluate(async () => {
    const map = (window as unknown as { __map: { flyTo(s: string | null): Promise<void>; flight: unknown } }).__map
    const t0 = performance.now()
    await map.flyTo(null)
    const city = { ms: performance.now() - t0, flying: map.flight !== null }
    const t1 = performance.now()
    await map.flyTo('bay-view')
    return { city, hood: { ms: performance.now() - t1, flying: map.flight !== null } }
  })
  expect(r.city.flying || r.hood.flying).toBe(false)
  expect(r.city.ms).toBeLessThan(100) // a flight takes over a second
  expect(r.hood.ms).toBeLessThan(100)
})

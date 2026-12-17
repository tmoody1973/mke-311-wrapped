import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import en from '../../src/i18n/en.json' with { type: 'json' }
import es from '../../src/i18n/es.json' with { type: 'json' }

const SLUG = 'bay-view'
const hood = JSON.parse(readFileSync(new URL(`../../public/data/neighborhoods/${SLUG}.json`, import.meta.url), 'utf8'))
const card = (page: Page, id: string) => page.locator(`#chapter-${id}`)
const fmt = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n)

test.use({ viewport: { width: 390, height: 844 } })

/** A shown neighborhood dot whose screen point is on the map canvas (not under the copy or the Next button). */
function findTappableDot(): { i: number; p: [number, number] } | null {
  const map = (window as unknown as { __map?: { dotScreenPoint(i: number): [number, number] | null } }).__map
  const canvas = document.querySelector('#chapter-your-hood canvas.map-canvas')
  for (let i = 0; map && canvas && i < 400; i++) {
    const p = map.dotScreenPoint(i)
    if (p && document.elementFromPoint(p[0], p[1]) === canvas) return { i, p }
  }
  return null
}

test('EN /n/<slug>/: hood name, total, cheese, credits and a Share button', async ({ page }) => {
  await page.goto(`/n/${SLUG}/`)
  await expect(card(page, 'your-hood')).toContainText(hood.name)
  await expect(card(page, 'your-hood')).toContainText(fmt(hood.requests, 'en-US'))
  await expect(card(page, 'cheese')).toContainText(en[`cheese.${hood.cheese.type}` as keyof typeof en])
  await expect(card(page, 'summary')).toContainText(en['summary.credits'])
  await expect(card(page, 'summary').getByRole('button', { name: en['summary.share'] })).toBeVisible()
  await expect(page).toHaveTitle(en['site.titleHood'].replace('{name}', hood.name))
})

test('ES /es/n/<slug>/: Spanish copy throughout', async ({ page }) => {
  await page.goto(`/es/n/${SLUG}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'es')
  await expect(card(page, 'your-hood')).toContainText(fmt(hood.requests, 'es-US'))
  await expect(card(page, 'questions')).toContainText(es['questions.heading'])
  await expect(card(page, 'pick')).toContainText(es['pick.heading'])
  await expect(card(page, 'cheese')).toContainText(es[`cheese.${hood.cheese.type}` as keyof typeof es])
  await expect(card(page, 'summary')).toContainText(es['summary.credits'])
  await expect(card(page, 'summary').getByRole('button', { name: es['summary.share'] })).toBeVisible()
  await expect(card(page, 'your-hood')).not.toContainText(en['hood.share'].split('{')[0].trim())
})

test('tapping a dot shows type, month and block, never a house number', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }) // camera cuts instead of flying: dot positions are final at once
  await page.goto(`/n/${SLUG}/`)
  await card(page, 'your-hood').evaluate((el) => el.scrollIntoView())
  await expect(card(page, 'your-hood').locator('canvas.map-canvas')).toBeAttached()
  // window.__map exists in the dev server only (import.meta.env.DEV); Playwright runs the dev server.
  let hit: { i: number; p: [number, number] } | null = null
  await expect.poll(async () => (hit = await page.evaluate(findTappableDot)), { timeout: 15_000 }).not.toBeNull()
  const { p } = hit!
  await page.mouse.click(p[0], p[1])
  const popup = card(page, 'your-hood').locator('.map-popup')
  await expect(popup).toBeVisible()
  // Lines: request type, month, block. Standalone numbers only (\b skips ordinals like "3rd" in
  // "S 3rd St"). The block line holds exactly one, the block, a whole hundred (the tapped dot may be a
  // neighbor within the tap radius); no other line holds anything house-number-like (3+ digits).
  const [typeLine, monthLine, blockLine] = await popup.locator('strong, span').allInnerTexts()
  const standalone = (line: string) => (line.match(/\b\d+\b/g) ?? []).map(Number)
  const [block, ...rest] = standalone(blockLine)
  expect(rest).toEqual([])
  expect(block % 100).toBe(0)
  const blocks = new Set(hood.dots.map((d: { b: string }) => Number(d.b.split(' ')[0])))
  expect(blocks.has(block)).toBe(true)
  expect(blockLine).toMatch(/block/)
  for (const line of [typeLine, monthLine]) expect(standalone(line).filter((n) => n >= 100)).toEqual([])
})

test('denied geolocation shows the neighborhood list', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: (_ok: unknown, err: (e: { code: number }) => void) => setTimeout(() => err({ code: 1 }), 50) },
    })
  })
  await page.goto('/')
  const pick = card(page, 'pick')
  await pick.evaluate((el) => el.scrollIntoView())
  await expect(pick.locator('.hood-list')).toBeHidden()
  await pick.getByRole('button', { name: en['pick.locate'] }).click()
  await expect(pick).toContainText(en['locate.denied'])
  await expect(pick.locator('.hood-list')).toBeVisible()
  await expect(pick.getByRole('link', { name: hood.name, exact: true })).toBeVisible()
})

test('choosing from the list opens that neighborhood in place', async ({ page }) => {
  await page.goto('/')
  const pick = card(page, 'pick')
  await pick.evaluate((el) => el.scrollIntoView())
  await pick.getByRole('button', { name: en['pick.list'] }).click()
  await pick.getByRole('searchbox').fill('bay')
  await pick.getByRole('link', { name: hood.name, exact: true }).click()
  await expect(page).toHaveURL(`/n/${SLUG}/`)
  await expect(card(page, 'your-hood')).toHaveClass(/is-active/)
})

test('two quick picks show the last one even if the first loads later', async ({ page }) => {
  const second = JSON.parse(readFileSync(new URL('../../public/data/neighborhoods/tippecanoe.json', import.meta.url), 'utf8'))
  // Bay View answers slowly, so the second pick's file arrives first.
  await page.route(`**/neighborhoods/${SLUG}.json`, async (route) => {
    await new Promise((r) => setTimeout(r, 1500))
    await route.continue()
  })
  await page.goto('/')
  const pick = card(page, 'pick')
  await pick.evaluate((el) => el.scrollIntoView())
  await pick.getByRole('button', { name: en['pick.list'] }).click()
  await pick.getByRole('link', { name: hood.name, exact: true }).click()
  await pick.getByRole('link', { name: second.name, exact: true }).click()
  await page.waitForTimeout(2500) // past the slow Bay View response
  await expect(page).toHaveURL('/n/tippecanoe/')
  await expect(card(page, 'your-hood')).toContainText(second.name)
})

test('phone: the "tap your neighborhood" hint is hidden, the privacy line stays', async ({ page }) => {
  await page.goto('/')
  const pick = card(page, 'pick')
  await pick.evaluate((el) => el.scrollIntoView())
  await expect(pick.getByText(en['pick.privacy'])).toBeVisible()
  await expect(pick.getByText(en['pick.mapHint'])).toBeHidden()
})

test.describe('desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test('the "tap your neighborhood" hint shows', async ({ page }) => {
    await page.goto('/')
    const pick = card(page, 'pick')
    await pick.evaluate((el) => el.scrollIntoView())
    await expect(pick.getByText(en['pick.mapHint'])).toBeVisible()
  })
})

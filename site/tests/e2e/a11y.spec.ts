// axe-core on the chapters people read most, in both languages: no serious or critical violations
// (WCAG 2.1 A/AA rules). Moderate ones are printed for the report. Key numbers must be DOM text, not
// only pixels in a canvas. And the map's dot popup works from the keyboard.
import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const SLUG = 'bay-view'
const data = (p: string) => JSON.parse(readFileSync(new URL(`../../public/data/${p}`, import.meta.url), 'utf8'))
const hood = data(`neighborhoods/${SLUG}.json`)
const city = data('city.json')
const CHAPTERS = ['title', 'your-hood', 'cheese', 'summary']
const LANGS = [{ lang: 'en', path: `/n/${SLUG}/`, locale: 'en-US' }, { lang: 'es', path: `/es/n/${SLUG}/`, locale: 'es-US' }]
const card = (page: Page, id: string) => page.locator(`#chapter-${id}`)
const fmt = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n)

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }) // scan the settled page, not mid-animation
test.describe.configure({ timeout: 90_000 }) // axe walks the whole card; the first run also waits on Vite's cold start

async function scan(page: Page, selector: string) {
  const { violations } = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const brief = violations.map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)
  const minor = brief.filter((b) => !/^(serious|critical) /.test(b))
  if (minor.length) console.log(`${selector}: ${minor.join('; ')}`)
  return brief.filter((b) => /^(serious|critical) /.test(b))
}

for (const { lang, path, locale } of LANGS) {
  test(`${lang.toUpperCase()}: no serious or critical axe violations on title, your-hood, cheese and summary`, async ({ page }) => {
    await page.goto(path)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    for (const id of CHAPTERS) {
      await card(page, id).evaluate((el) => el.scrollIntoView())
      await expect(card(page, id)).toHaveClass(/is-active/)
      if (id === 'cheese') await expect(card(page, id).locator('.cheese__holes')).toHaveText(/\d/)
      expect(await scan(page, `#chapter-${id}`), `#chapter-${id}`).toEqual([])
    }
  })

  test(`${lang.toUpperCase()}: key numbers are DOM text`, async ({ page }) => {
    await page.goto(path)
    const text = (id: string, sel: string) => card(page, id).locator(sel).first()
    await expect(text('title', '.title__sticker-num')).toHaveText(fmt(city.total, locale))
    await expect(text('your-hood', '.number')).toHaveText(fmt(hood.requests, locale))
    await expect(card(page, 'your-hood')).toContainText(fmt(hood.rankPer1k, locale))
    await card(page, 'cheese').evaluate((el) => el.scrollIntoView())
    await expect(text('cheese', '.cheese__holes')).toHaveText(new RegExp(`^${fmt(hood.cheese.shape.holes, locale)}\\b`))
    await expect(text('summary', '.summary__stat-num')).toHaveText(fmt(hood.requests, locale))
  })
}

test('the map dot popup opens with Enter, closes with Escape, and gives focus back to the map', async ({ page }) => {
  await page.goto(`/n/${SLUG}/`)
  await card(page, 'your-hood').evaluate((el) => el.scrollIntoView())
  const canvas = card(page, 'your-hood').locator('canvas.map-canvas')
  const popup = card(page, 'your-hood').locator('.map-popup')
  await expect(canvas).toHaveAttribute('tabindex', '0')
  await expect(canvas).toHaveAccessibleName(/\S/)
  await canvas.focus()
  await page.keyboard.press('Enter')
  await expect(popup).toBeVisible({ timeout: 15_000 }) // the map may still be loading
  await expect(popup.locator('strong')).not.toBeEmpty()
  expect(await popup.evaluate((p) => p.contains(document.activeElement))).toBe(true)
  expect(await scan(page, '#chapter-your-hood .map-popup')).toEqual([])
  await page.keyboard.press('Escape')
  await expect(popup).toBeHidden()
  await expect(canvas).toBeFocused()
  // Enter again shows the next request; the close button also hands focus back.
  await page.keyboard.press('Enter')
  await expect(popup).toBeVisible()
  await popup.getByRole('button').press('Enter')
  await expect(popup).toBeHidden()
  await expect(canvas).toBeFocused()
})

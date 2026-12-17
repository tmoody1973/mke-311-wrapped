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
const CHAPTERS = ['title', 'city-top', 'questions', 'world-series', 'awards', 'your-hood', 'top-requests', 'cheese', 'summary']
const LANGS = [{ lang: 'en', path: `/n/${SLUG}/`, locale: 'en-US' }, { lang: 'es', path: `/es/n/${SLUG}/`, locale: 'es-US' }]
const card = (page: Page, id: string) => page.locator(`#chapter-${id}`)
const fmt = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n)

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }) // scan the settled page, not mid-animation
// axe walks the whole card; the first run also waits on Vite's cold start. No retries: an accessibility
// failure that passes on a second try is still a failure.
test.describe.configure({ timeout: 90_000, retries: 0 })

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
      if (id === 'cheese') await expect(card(page, id).locator('.horizon')).toHaveCount(0) // the 3D cheese (or its picture) took over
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
    await expect(card(page, 'cheese')).not.toContainText(/\d+ (holes|hoyos)/) // holes are a picture, never a count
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

/** Opens the popup from the keyboard; resolves with the popup and its close button. */
async function popupByKeyboard(page: Page) {
  await page.goto(`/n/${SLUG}/`)
  await card(page, 'your-hood').evaluate((el) => el.scrollIntoView())
  const canvas = card(page, 'your-hood').locator('canvas.map-canvas')
  await expect(canvas).toHaveAttribute('tabindex', '0')
  await canvas.focus()
  await page.keyboard.press('Enter')
  const popup = card(page, 'your-hood').locator('.map-popup')
  await expect(popup).toBeVisible({ timeout: 15_000 })
  const close = popup.getByRole('button')
  await expect(close).toBeFocused()
  return { popup, close }
}

test('the popup\'s text is announced with the focused close button', async ({ page }) => {
  const { popup, close } = await popupByKeyboard(page)
  const lines = await popup.locator('strong, span').allTextContents()
  expect(lines.length).toBe(3) // request type, month, block
  await expect(popup).toHaveAccessibleName(lines[0])
  await expect(close).toHaveAccessibleDescription(lines.join(' '))
})

test('the close button\'s focus ring shows against the popup (≥ 3 : 1, as rendered)', async ({ page, context }) => {
  const { popup, close } = await popupByKeyboard(page)
  const [ring, sheet] = await close.evaluate((b) => {
    const rgb = (c: string) => c.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number)
    return [rgb(getComputedStyle(b).outlineColor), rgb(getComputedStyle(b.closest('.map-popup')!).backgroundColor)]
  })
  const box = (await close.boundingBox())!
  const pad = 6 // the 3 px ring and a little popup around it
  const png = await page.screenshot({ clip: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad } })
  await expect(popup).toBeVisible()
  // Decoded in a blank page, so the map's WebGL frames can't hold up the counting.
  const blank = await context.newPage()
  const m = await blank.evaluate(async ([src, ring, sheet]) => {
    const img = new Image()
    img.src = `data:image/png;base64,${src}`
    await img.decode()
    const ctx = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const px = ctx.getImageData(0, 0, img.width, img.height).data
    const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    const near = (i: number, c: number[]) => Math.hypot(px[i] - c[0], px[i + 1] - c[1], px[i + 2] - c[2]) < 40
    const ringLum: number[] = []
    let sheetPx = 0
    for (let i = 0; i < px.length; i += 4) {
      if (near(i, ring) && !near(i, sheet)) ringLum.push(lum(px[i], px[i + 1], px[i + 2]))
      else if (near(i, sheet)) sheetPx++
    }
    ringLum.sort((a, b) => a - b)
    const r = ringLum[Math.floor(ringLum.length / 2)] ?? lum(sheet[0], sheet[1], sheet[2])
    const s = lum(sheet[0], sheet[1], sheet[2])
    return { ringPx: ringLum.length, sheetPx, ratio: (Math.max(r, s) + 0.05) / (Math.min(r, s) + 0.05) }
  }, [png.toString('base64'), ring, sheet] as const)
  await blank.close()
  expect(m.sheetPx, 'no popup background in the shot').toBeGreaterThan(50)
  expect(m.ringPx, 'no focus-ring pixels drawn').toBeGreaterThan(100)
  expect(m.ratio).toBeGreaterThanOrEqual(3)
})

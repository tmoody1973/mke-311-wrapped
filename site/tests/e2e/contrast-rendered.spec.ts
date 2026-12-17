// Contrast as rendered: grain, halftone and misprint included. tests/unit/contrast.test.ts checks the
// flat inks; this one screenshots each text/background pairing the story uses (device scale 2) and
// measures it from pixels, so a grain or texture change can't silently drop a pair below threshold.
//
// Text = median of the glyph-fill pixels (within 30 RGB of the text ink).
// Background = the ring of sheet pixels 2–6 device px outside the glyphs, kept clear of the misprint
// shadow by the same margin. A sheet pixel is the sheet ink darkened by grain or halftone
// (≈ k · sheet, k 0.5–1.02); anything else (other inks, blends at glyph edges) is left out.
// The ring's worst 10% is used: its darkest pixels for dark text, its lightest for light text.
import { expect, test, type Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })

// No WebGL: no text sits on a canvas, and on CI's software renderer each map frame blocks the page for
// seconds, starving the in-page measuring below. The stages show their share images instead.
test.beforeEach(({ page }) => page.addInitScript(() => {
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
    return /webgl/i.test(kind) ? null : getContext.call(this, kind as '2d', ...(rest as []))
  } as typeof getContext
}))

const BODY = 4.5
const LARGE = 3
// [route, selector, text token, sheet token, misprint-shadow token or '', minimum]
const PAIRS: [string, string, string, string, string, number][] = [
  ['/n/bay-view/', '#chapter-title .tape', 'paper', 'ink', '', BODY],
  ['/n/bay-view/', '#chapter-title .title__word:not(.title__word--big):not(.title__word--year)', 'ink', 'paper', 'wax-red', LARGE],
  ['/n/bay-view/', '#chapter-title .title__word--big', 'riso-blue', 'paper', 'ink', LARGE],
  ['/n/bay-view/', '#chapter-title .title__word--year', 'wax-red', 'paper', 'ink', LARGE],
  ['/n/bay-view/', '#chapter-title .lede', 'ink', 'paper', '', BODY],
  ['/n/bay-view/', '#chapter-title .sticker', 'cheese-yellow', 'ink', '', LARGE],
  ['/n/bay-view/', '#chapter-citywide .number', 'riso-blue-deep', 'cheese-yellow', 'ink', LARGE],
  ['/n/bay-view/', '#chapter-citywide .daily-chart__bars', 'riso-blue-deep', 'cheese-yellow', '', LARGE], // bars: 3 : 1 non-text
  ['/n/bay-view/', '#chapter-citywide .lede', 'ink', 'cheese-yellow', '', BODY],
  ['/n/bay-view/', '#chapter-citywide .facts', 'ink', 'cheese-yellow', '', BODY],
  ['/n/bay-view/', '#chapter-questions .display', 'paper', 'ink', 'wax-red', LARGE],
  ['/n/bay-view/', '#chapter-questions .questions__count', 'cheese-yellow', 'ink', 'wax-red', LARGE],
  ['/n/bay-view/', '#chapter-questions .lede', 'paper', 'ink', '', BODY],
  ['/n/bay-view/', '#chapter-pick .display', 'ink', 'paper', 'wax-red', LARGE],
  ['/n/bay-view/', '#chapter-your-hood .number', 'riso-blue', 'paper', 'ink', LARGE],
  ['/n/bay-view/', '#chapter-your-hood .lede', 'ink', 'paper', '', BODY],
  ['/n/bay-view/', '#chapter-top-requests .display', 'ink', 'cheese-yellow', 'wax-red', LARGE],
  ['/n/bay-view/', '#chapter-cheese .display', 'cheese-yellow', 'riso-blue', 'ink', LARGE],
  ['/n/bay-view/', '#chapter-cheese .cheese__holes', 'cheese-yellow', 'riso-blue', 'ink', LARGE],
  ['/n/bay-view/', '#chapter-summary .summary__verdict', 'cheese-yellow-on-red', 'wax-red', 'ink', LARGE],
  ['/n/bay-view/', '#chapter-summary .summary__sticker', 'paper', 'riso-blue', '', LARGE],
  ['/n/bay-view/', '#chapter-summary .summary__url', 'cheese-yellow', 'ink', '', BODY],
]

interface Measure { text: number; sheet: number; ratio: number; glyphs: number; ring: number }

/** Decodes the PNG in the page (no image library needed) and measures it. */
const measure = (page: Page, png: Buffer, inks: [string, string, string]) =>
  page.evaluate(async ([src, tokens]): Promise<Measure> => {
    const css = getComputedStyle(document.documentElement)
    const rgb = (token: string) => {
      const h = css.getPropertyValue(`--${token}`).trim()
      return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
    }
    const [fg, bg] = [rgb(tokens[0]), rgb(tokens[1])]
    const shadow = tokens[2] ? rgb(tokens[2]) : null
    const img = new Image()
    img.src = `data:image/png;base64,${src}`
    await img.decode()
    const { width: w, height: h } = img
    const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const px = ctx.getImageData(0, 0, w, h).data
    const lum = (r: number, g: number, b: number) => {
      const c = [r, g, b].map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
    }
    const dist = (i: number, c: number[]) => Math.hypot(px[i] - c[0], px[i + 1] - c[1], px[i + 2] - c[2])
    const n = w * h
    const isFg = new Uint8Array(n), isShadow = new Uint8Array(n), isSheet = new Uint8Array(n)
    const bb = bg[0] ** 2 + bg[1] ** 2 + bg[2] ** 2
    for (let p = 0; p < n; p++) {
      const i = p * 4
      if (dist(i, fg) < 30) isFg[p] = 1
      else if (shadow && dist(i, shadow) < 40) isShadow[p] = 1
      else {
        const k = (px[i] * bg[0] + px[i + 1] * bg[1] + px[i + 2] * bg[2]) / bb
        const off = Math.hypot(px[i] - k * bg[0], px[i + 1] - k * bg[1], px[i + 2] - k * bg[2])
        if (k > 0.5 && k < 1.02 && off < 14) isSheet[p] = 1
      }
    }
    // Square dilation, radius r (separable running max).
    const grow = (m: Uint8Array, r: number) => {
      const a = new Uint8Array(n), b = new Uint8Array(n)
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let v = 0
        for (let d = -r; d <= r && !v; d++) { const xx = x + d; if (xx >= 0 && xx < w && m[y * w + xx]) v = 1 }
        a[y * w + x] = v
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let v = 0
        for (let d = -r; d <= r && !v; d++) { const yy = y + d; if (yy >= 0 && yy < h && a[yy * w + x]) v = 1 }
        b[y * w + x] = v
      }
      return b
    }
    const near = grow(isFg, 6), tooNear = grow(isFg, 2), shadowNear = grow(isShadow, 2)
    const text: number[] = [], ring: number[] = []
    for (let p = 0; p < n; p++) {
      const i = p * 4
      if (isFg[p]) text.push(lum(px[i], px[i + 1], px[i + 2]))
      else if (isSheet[p] && near[p] && !tooNear[p] && !shadowNear[p]) ring.push(lum(px[i], px[i + 1], px[i + 2]))
    }
    text.sort((x, y) => x - y)
    ring.sort((x, y) => x - y)
    const t = text[Math.floor(text.length / 2)]
    const lighterText = t > ring[Math.floor(ring.length / 2)]
    const s = ring[Math.floor((lighterText ? 0.9 : 0.1) * (ring.length - 1))]
    const ratio = (Math.max(t, s) + 0.05) / (Math.min(t, s) + 0.05)
    return { text: t, sheet: s, ratio, glyphs: text.length, ring: ring.length }
  }, [png.toString('base64'), inks] as const)

async function shoot(page: Page, selector: string) {
  const target = page.locator(selector).first()
  await target.evaluate((node) => node.closest('.card')!.scrollIntoView())
  await page.waitForTimeout(150) // snap settles
  const box = (await target.boundingBox())!
  const pad = 8
  return page.screenshot({ clip: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad } })
}

for (const route of [...new Set(PAIRS.map((p) => p[0]))]) {
  test(`${route}: every text pairing meets its threshold as rendered (grain included)`, async ({ page }) => {
    await page.goto(route)
    await expect(page.locator('#chapter-summary')).toBeAttached()
    await page.evaluate(() => document.fonts.ready)
    const rows: string[] = []
    const failures: string[] = []
    for (const [, selector, fg, bg, shadow, min] of PAIRS.filter((p) => p[0] === route)) {
      const m = await measure(page, await shoot(page, selector), [fg, bg, shadow])
      expect(m.glyphs, `${selector}: no glyph pixels found`).toBeGreaterThan(50)
      expect(m.ring, `${selector}: no sheet pixels found around the glyphs`).toBeGreaterThan(50)
      const row = `${fg} on ${bg} (${selector}): ${m.ratio.toFixed(2)} (needs ${min})`
      rows.push(row)
      if (m.ratio < min) failures.push(row)
    }
    console.log(rows.join('\n'))
    expect(failures).toEqual([])
  })
}

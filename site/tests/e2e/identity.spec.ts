// "Cheese Wax Pop" identity: the self-hosted fonts actually load and are used on the title and summary
// cards, nothing is fetched from a font service (or any other host), and long headlines fit.
import { expect, test, type Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 } })

/** Requests to any host other than the site's own. */
function watchOffsite(page: Page): string[] {
  const offsite: string[] = []
  page.on('request', (r) => {
    if (new URL(r.url()).hostname !== 'localhost') offsite.push(r.url()) // the dev server Playwright starts
  })
  return offsite
}

const loadedFaces = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family.replace(/"/g, '')} ${f.weight}`)
  })

const fontOf = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontFamily)

test('title and summary cards render in Bagel Fat One and Space Mono, self-hosted', async ({ page }) => {
  const offsite = watchOffsite(page)
  await page.goto('/n/bay-view/')
  await expect(page.locator('#chapter-summary')).toBeAttached()
  for (const id of ['title', 'summary']) {
    await page.locator(`#chapter-${id}`).evaluate((el) => el.scrollIntoView())
    expect(await fontOf(page, `#chapter-${id} .display`)).toMatch(/^"?Bagel Fat One/)
    expect(await fontOf(page, `#chapter-${id} .tape`)).toMatch(/^"?(Space Mono|Bagel Fat One)/)
  }
  expect(await fontOf(page, '#chapter-title .lede')).toMatch(/^"?Space Mono/)
  // fonts.check() is also true for a family with no @font-face at all, so check the faces really loaded.
  await expect.poll(() => loadedFaces(page)).toEqual(expect.arrayContaining(['Bagel Fat One 400', 'Space Mono 700']))
  expect(await page.evaluate(() => document.fonts.check('700 16px "Space Mono"') && document.fonts.check('16px "Bagel Fat One"'))).toBe(true)
  expect(offsite.filter((u) => /fonts\.(googleapis|gstatic)\.com/.test(u))).toEqual([])
  expect(offsite).toEqual([])
})

test('the retired Anybody face is gone', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#chapter-title')).toBeAttached()
  const families = await page.evaluate(() => [...document.fonts].map((f) => f.family.replace(/"/g, '')))
  expect(families).not.toContain('Anybody')
})

for (const path of ['/n/menomonee-river-valley/', '/es/n/bay-view/']) {
  test(`${path}: no headline word breaks across lines`, async ({ page }) => {
    await page.goto(path)
    await expect(page.locator('#chapter-summary')).toBeAttached()
    await page.evaluate(() => document.fonts.ready)
    // overflow-wrap would rather break a long word than overflow, so look for words drawn on 2+ lines.
    const broken = await page.evaluate(() => {
      const out: string[] = []
      for (const node of document.querySelectorAll<HTMLElement>('.display, .number')) {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
        for (let t = walker.nextNode(); t; t = walker.nextNode()) {
          for (const m of (t.textContent ?? '').matchAll(/\S+/g)) {
            const r = document.createRange()
            r.setStart(t, m.index!)
            r.setEnd(t, m.index! + m[0].length)
            const tops = new Set([...r.getClientRects()].map((rect) => Math.round(rect.top)))
            if (tops.size > 1) out.push(m[0])
          }
        }
      }
      return out
    })
    expect(broken).toEqual([])
  })
}

// The print grain (.card::after, z-index 0) darkens whatever it covers. Words must sit above it, so the
// grain never darkens the type itself (it still darkens the sheet around it: contrast-rendered.spec.ts
// measures that). Every route the story renders; text outside any card has no grain to sit under.
for (const path of ['/', '/n/bay-view/', '/n/menomonee-river-valley/', '/es/', '/es/n/bay-view/']) {
  test(`${path}: every word sits above the grain`, async ({ page }) => {
    await page.goto(path)
    await expect(page.locator('#chapter-summary')).toBeAttached()
    const under = await page.evaluate(() => {
      const out: string[] = []
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        if (!t.textContent?.trim()) continue
        let node = t.parentElement
        let above = false
        while (node && !node.classList.contains('card')) {
          const cs = getComputedStyle(node)
          if (cs.position !== 'static' && Number(cs.zIndex) >= 1) { above = true; break }
          node = node.parentElement
        }
        if (!above && node) out.push(`${node.id}: ${t.textContent.trim().slice(0, 40)}`)
      }
      return out
    })
    expect(under).toEqual([])
  })
}

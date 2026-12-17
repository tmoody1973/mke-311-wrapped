import { expect, test } from '@playwright/test'

// Every card's copy block must sit inside its card (no clipped headline, no overflow into the next card).
// Later tasks must keep this green. Reduced motion: kinetic headlines render as plain text at once.
const SIZES = [[390, 844], [1004, 700], [1280, 640], [1440, 900]] as const
const PAGES = ['/n/bay-view/', '/n/veterans-affairs/', '/']

for (const [width, height] of SIZES) {
  for (const path of PAGES) {
    test(`copy fits its card: ${width}x${height} ${path}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(path)
      await page.locator('.card').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      const ids = await page.locator('.card').evaluateAll((cards) => cards.map((c) => c.id))
      const bad: string[] = []
      for (const id of ids) {
        const card = page.locator(`#${id}`)
        await card.evaluate((el) => el.scrollIntoView())
        await page.waitForTimeout(150)
        const r = await card.evaluate((el) => {
          const c = el.getBoundingClientRect()
          const k = el.querySelector('.card__copy')?.getBoundingClientRect()
          return k && { top: k.top - c.top, bottom: c.bottom - k.bottom, left: k.left - c.left, right: c.right - k.right }
        })
        if (r && Math.min(r.top, r.bottom, r.left, r.right) < -1) bad.push(`${id} ${JSON.stringify(r)}`)
      }
      expect(bad).toEqual([])
    })
  }
}

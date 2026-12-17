import { expect, test } from '@playwright/test'

// No card ever clips its content: the copy sits inside its card, nothing overflows it (a tall card grows and
// scrolls instead), a map stage stays usable, and the summary footer never covers the copy or the sticker.
// Later tasks must keep this green. Reduced motion: kinetic headlines render as plain text at once.
const SIZES = [[390, 844], [1004, 700], [1280, 640], [1440, 900], [826, 493], [844, 390]] as const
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
          const box = k && { top: k.top - c.top, bottom: c.bottom - k.bottom, left: k.left - c.left, right: c.right - k.right }
          // any piece of copy (or summary part) poking out of the card would be clipped by its overflow: hidden
          const clipped = [...el.querySelectorAll('.card__copy, .card__copy *, .summary__head, .summary__head *, .summary__stats, .summary__stats *, .summary__foot, .summary__sticker')]
            .filter((n) => { const o = n.getBoundingClientRect(); return o.width > 0 && o.height > 0 && (o.top < c.top - 1 || o.bottom > c.bottom + 1 || o.left < c.left - 1 || o.right > c.right + 1) })
            .map((n) => n.className || n.tagName)
          const stage = el.querySelector('.card__stage')?.getBoundingClientRect().height ?? 999
          const foot = el.querySelector('.summary__foot')?.getBoundingClientRect()
          const hit = foot && ['.card__copy', '.summary__head', '.summary__verdict', '.summary__sticker', '.summary__stats', '.summary__art']
            .filter((q) => { const o = el.querySelector(q)?.getBoundingClientRect(); return o && o.bottom > foot.top + 1 && o.top < foot.bottom - 1 && o.right > foot.left && o.left < foot.right })
          return { box, clipped, stage, hit }
        })
        if (r.box && Math.min(r.box.top, r.box.bottom, r.box.left, r.box.right) < -1) bad.push(`${id} outside ${JSON.stringify(r.box)}`)
        if (r.clipped.length) bad.push(`${id} clipped ${r.clipped}`)
        if (r.stage < 240 && !(width < 900 && (await card.evaluate((el) => el.classList.contains('is-listing'))))) bad.push(`${id} stage ${r.stage}`)
        if (r.hit?.length) bad.push(`${id} footer covers ${r.hit}`)
      }
      expect(bad).toEqual([])
    })
  }
}

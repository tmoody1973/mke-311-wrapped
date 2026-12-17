import { expect, test, type Page } from '@playwright/test'

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
]

// The story at / without a neighborhood: title, citywide, top requests, questions, world series, awards, pick, summary.
const CHAPTERS = 8
const cards = (page: Page) => page.locator('.story > .card')

/** Index of the card whose top is at the scroller's top (the snapped one). */
const snappedIndex = (page: Page) =>
  page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>('.story')!
    const top = scroller.getBoundingClientRect().top
    return [...scroller.querySelectorAll<HTMLElement>(':scope > .card')].findIndex(
      (c) => Math.abs(c.getBoundingClientRect().top - top) < 2,
    )
  })

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    test('every chapter fills the viewport', async ({ page }) => {
      await page.goto('/')
      await expect(cards(page)).toHaveCount(CHAPTERS)
      for (const card of await cards(page).all()) {
        const box = (await card.boundingBox())!
        expect(Math.round(box.width)).toBe(vp.width)
        expect(Math.round(box.height)).toBe(vp.height)
      }
    })

    test('no horizontal scroll', async ({ page }) => {
      await page.goto('/')
      await expect(cards(page)).toHaveCount(CHAPTERS)
      const overflow = await page.evaluate(() => {
        const s = document.querySelector<HTMLElement>('.story')!
        return [
          document.documentElement.scrollWidth - window.innerWidth,
          s.scrollWidth - s.clientWidth,
        ]
      })
      expect(overflow).toEqual([0, 0])
    })

    test('chapter enter fires for the visible card', async ({ page }) => {
      await page.goto('/')
      await expect(cards(page).first()).toHaveClass(/is-active/)
      await expect(cards(page).nth(1)).not.toHaveClass(/is-active/)
    })
  })
}

test.describe('desktop keyboard', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('ArrowDown moves to the next chapter, ArrowUp back', async ({ page }) => {
    await page.goto('/')
    await expect(cards(page)).toHaveCount(CHAPTERS)
    await expect.poll(() => snappedIndex(page)).toBe(0)
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => snappedIndex(page)).toBe(1)
    await expect(cards(page).nth(1)).toHaveClass(/is-active/)
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => snappedIndex(page)).toBe(2)
    await page.keyboard.press('ArrowUp')
    await expect.poll(() => snappedIndex(page)).toBe(1)
    await page.keyboard.press('End')
    await expect.poll(() => snappedIndex(page)).toBe(CHAPTERS - 1)
    await page.keyboard.press('ArrowDown') // already last: stays put
    await expect.poll(() => snappedIndex(page)).toBe(CHAPTERS - 1)
  })
})

test.describe('desktop keyboard mixed with scrolling', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('ArrowDown after a wheel/swipe scroll moves on from the visible card', async ({ page }) => {
    await page.goto('/')
    await expect(cards(page)).toHaveCount(CHAPTERS)
    await expect.poll(() => snappedIndex(page)).toBe(0)
    await page.keyboard.press('ArrowUp') // no-op on the first card
    await page.evaluate(() => {
      const s = document.querySelector<HTMLElement>('.story')!
      s.scrollTo({ top: s.querySelectorAll<HTMLElement>(':scope > .card')[1].offsetTop })
    })
    await expect(cards(page).nth(1)).toHaveClass(/is-active/)
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => snappedIndex(page)).toBe(2)
  })
})

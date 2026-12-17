import { expect, test, type Page } from '@playwright/test'
import en from '../../src/i18n/en.json' with { type: 'json' }

// Drag, zoom and Reset on the 3D map. window.__map exists in the dev server only (import.meta.env.DEV).
// Reduced motion: camera moves are cuts, so every reading below is final at once.
const card = (page: Page) => page.locator('#chapter-your-hood')

interface View { x: number; z: number; d: number }
const view = (page: Page): Promise<View> => page.evaluate(() => {
  const m = (window as unknown as { __map: { target: { x: number; z: number }; camera: { position: { distanceTo(v: unknown): number } } } }).__map
  return { x: m.target.x, z: m.target.z, d: m.camera.position.distanceTo(m.target) }
})

async function openHood(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/n/bay-view/')
  await card(page).evaluate((el) => el.scrollIntoView())
  await expect.poll(() => page.evaluate(() => {
    const m = (window as unknown as { __map?: { dotScreenPoint(i: number): unknown } }).__map
    return !!m?.dotScreenPoint(0)
  }), { timeout: 15_000 }).toBe(true)
}

test.describe('desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('dragging the map moves it; Reset puts the chapter framing back', async ({ page }) => {
    await openHood(page)
    const start = await view(page)
    const box = (await card(page).locator('canvas.map-canvas').boundingBox())!
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 200, y, { steps: 10 })
    await page.mouse.up()
    const moved = await view(page)
    expect(Math.hypot(moved.x - start.x, moved.z - start.z)).toBeGreaterThan(0.1) // km
    await expect(card(page).locator('.map-popup')).toBeHidden() // a drag is not a tap
    await card(page).getByRole('button', { name: en['map.reset'] }).click()
    const back = await view(page)
    expect(Math.hypot(back.x - start.x, back.z - start.z)).toBeLessThan(1e-6)
    expect(back.d).toBeCloseTo(start.d, 6)
  })

  test('a resize (a phone URL bar) keeps the reader\'s own view', async ({ page }) => {
    await openHood(page)
    const start = await view(page)
    const box = (await card(page).locator('canvas.map-canvas').boundingBox())!
    await page.mouse.move(box.x + 300, box.y + 300)
    await page.mouse.down()
    await page.mouse.move(box.x + 500, box.y + 400, { steps: 10 })
    await page.mouse.up()
    const moved = await view(page)
    await page.setViewportSize({ width: 1440, height: 860 })
    await page.waitForTimeout(300) // the ResizeObserver
    const after = await view(page)
    expect(Math.hypot(after.x - moved.x, after.z - moved.z)).toBeLessThan(1e-6)
    expect(Math.hypot(after.x - start.x, after.z - start.z)).toBeGreaterThan(0.1)
  })

  test('grabbing the map mid-flight stops the flight there', async ({ page }) => {
    await openHood(page)
    const start = await view(page)
    await page.emulateMedia({ reducedMotion: 'no-preference' }) // Reset flies now
    const box = (await card(page).locator('canvas.map-canvas').boundingBox())!
    const drag = async () => {
      await page.mouse.move(box.x + 300, box.y + 300)
      await page.mouse.down()
      await page.mouse.move(box.x + 500, box.y + 300, { steps: 5 })
      await page.mouse.up()
    }
    await drag()
    await card(page).getByRole('button', { name: en['map.reset'] }).click()
    await drag() // within the 1.6 s flight
    await page.waitForTimeout(2000) // past the flight's end
    const end = await view(page)
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeGreaterThan(0.1) // not flown back over the reader
  })

  test('a drag that comes back to where it started is still a drag, not a tap', async ({ page }) => {
    await openHood(page)
    const p = await page.evaluate(() => {
      const map = (window as unknown as { __map: { dotScreenPoint(i: number): [number, number] | null } }).__map
      const canvas = document.querySelector('#chapter-your-hood canvas.map-canvas')
      for (let i = 0; i < 400; i++) {
        const q = map.dotScreenPoint(i)
        if (q && document.elementFromPoint(q[0], q[1]) === canvas) return q
      }
      return null
    })
    expect(p).not.toBeNull()
    await page.mouse.move(p![0], p![1])
    await page.mouse.down()
    await page.mouse.move(p![0] + 100, p![1], { steps: 5 })
    await page.mouse.move(p![0] + 2, p![1], { steps: 5 })
    await page.mouse.up()
    await expect(card(page).locator('.map-popup')).toBeHidden()
  })

  test('on the pick map, a drag out and back does not open a neighborhood', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    const pick = page.locator('#chapter-pick')
    await pick.evaluate((el) => el.scrollIntoView())
    await expect.poll(() => page.evaluate(() => !!(window as unknown as { __map?: unknown }).__map), { timeout: 15_000 }).toBe(true)
    await page.waitForTimeout(500)
    const box = (await pick.locator('canvas.map-canvas').boundingBox())!
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 120, y + 40, { steps: 5 })
    await page.mouse.move(x + 1, y, { steps: 5 })
    await page.mouse.up()
    await page.waitForTimeout(500)
    expect(new URL(page.url()).pathname).toBe('/')
  })

  test('+ and − zoom in and out', async ({ page }) => {
    await openHood(page)
    const start = await view(page)
    await card(page).getByRole('button', { name: en['map.zoomIn'] }).click()
    const near = await view(page)
    expect(near.d).toBeLessThan(start.d * 0.9)
    await card(page).getByRole('button', { name: en['map.zoomOut'] }).click()
    await card(page).getByRole('button', { name: en['map.zoomOut'] }).click()
    expect((await view(page)).d).toBeGreaterThan(near.d * 1.5)
  })

  test('zooming in stops at a 400 m wide view', async ({ page }) => {
    await openHood(page)
    const zoomIn = card(page).getByRole('button', { name: en['map.zoomIn'] })
    for (let i = 0; i < 15; i++) await zoomIn.click()
    const across = await page.evaluate(() => {
      const m = (window as unknown as { __map: { target: unknown; camera: { fov: number; aspect: number; position: { distanceTo(v: unknown): number } } } }).__map
      return 2 * m.camera.position.distanceTo(m.target) * Math.tan((m.camera.fov * Math.PI) / 360) * m.camera.aspect
    })
    expect(across).toBeGreaterThanOrEqual(0.4 - 1e-6) // km
    expect(across).toBeLessThan(0.45) // ...and it really got there
  })

  test('the mouse wheel over the map scrolls the story on', async ({ page }) => {
    await openHood(page)
    const scroller = page.locator('main.story')
    const before = await scroller.evaluate((el) => el.scrollTop)
    const box = (await card(page).locator('canvas.map-canvas').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 800) // past half a card: scroll-snap lands on the next one
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(before + 100)
  })

  test('tapping a dot still opens its popup', async ({ page }) => {
    await openHood(page)
    const p = await page.evaluate(() => {
      const map = (window as unknown as { __map: { dotScreenPoint(i: number): [number, number] | null } }).__map
      const canvas = document.querySelector('#chapter-your-hood canvas.map-canvas')
      for (let i = 0; i < 400; i++) {
        const q = map.dotScreenPoint(i)
        if (q && document.elementFromPoint(q[0], q[1]) === canvas) return q
      }
      return null
    })
    expect(p).not.toBeNull()
    await page.mouse.move(p![0], p![1])
    await page.mouse.down()
    await page.mouse.move(p![0] + 3, p![1] + 2) // a hand is never still: under 8 px is still a tap
    await page.mouse.up()
    await expect(card(page).locator('.map-popup')).toBeVisible()
  })
})

test('lifting one finger of a pinch is not a tap', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openHood(page)
  // Synthetic pointers (Playwright has no multi-touch): finger 1 holds still on a dot, finger 2 comes and goes.
  const tapped = await page.evaluate(() => {
    const map = (window as unknown as { __map: { dotScreenPoint(i: number): [number, number] | null } }).__map
    const canvas = document.querySelector('#chapter-your-hood canvas.map-canvas')!
    let p: [number, number] | null = null
    for (let i = 0; i < 400 && !p; i++) {
      const q = map.dotScreenPoint(i)
      if (q && document.elementFromPoint(q[0], q[1]) === canvas) p = q
    }
    if (!p) return null
    const fire = (type: string, id: number, x: number, y: number) =>
      canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 }))
    fire('pointerdown', 1, p[0], p[1])
    fire('pointerdown', 2, p[0] + 150, p[1])
    fire('pointerup', 2, p[0] + 150, p[1])
    fire('pointerup', 1, p[0], p[1])
    return !(document.querySelector('#chapter-your-hood .map-popup') as HTMLElement).hidden
  })
  expect(tapped).toBe(false)
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('the map buttons are 44 px targets, and the two-finger hint shows once', async ({ page }) => {
    await openHood(page)
    for (const key of ['map.zoomIn', 'map.zoomOut', 'map.reset'] as const) {
      const b = (await card(page).getByRole('button', { name: en[key] }).boundingBox())!
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44)
    }
    const hint = card(page).getByText(en['map.twoFinger'])
    await expect(hint).toBeHidden()
    const box = (await card(page).locator('canvas.map-canvas').boundingBox())!
    await page.touchscreen.tap(box.x + 40, box.y + box.height - 60)
    await expect(hint).toBeVisible()
    await page.reload()
    await card(page).evaluate((el) => el.scrollIntoView())
    await expect(card(page).locator('canvas.map-canvas')).toBeAttached()
    await page.touchscreen.tap(box.x + 40, box.y + box.height - 60)
    await page.waitForTimeout(300)
    await expect(card(page).getByText(en['map.twoFinger'])).toBeHidden()
  })
})

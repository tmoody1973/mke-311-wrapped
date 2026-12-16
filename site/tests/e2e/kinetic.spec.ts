import { expect, test, type Page } from '@playwright/test'

// Kinetic headlines split into masked word spans while they animate, then go back to plain text.
// Runs the page's own kinetic module (Vite serves the same instance the story imported).
// The title headline keeps one span per word for its poster colors (.title__word); only what
// SplitText adds counts as "split".
const HEADLINE = '#chapter-title .kinetic'
const SPLIT = '*:not(.title__word)'
const KINETIC = '/src/story/kinetic.ts'

const headline = (page: Page) =>
  page.evaluate(([sel, split]) => {
    const node = document.querySelector<HTMLElement>(sel)!
    return { text: node.textContent, spans: node.querySelectorAll(split).length }
  }, [HEADLINE, SPLIT] as const)

async function settled(page: Page) {
  await page.goto('/')
  await page.locator(HEADLINE).waitFor()
  await expect.poll(() => headline(page).then((h) => h.spans)).toBe(0) // the first play has finished
  return (await headline(page)).text
}

/** Plays the title card's headline after each wait (ms), optionally stops it, and reports the result. */
const run = (page: Page, waits: number[], stop: boolean) =>
  page.evaluate(async ([sel, split, mod, waits, stop]) => {
    // the exact gsap instance the module uses (Vite rewrites the bare import to a deps URL)
    const src = await (await fetch(mod)).text()
    const { gsap } = await import(src.match(/["']([^"']*\/deps\/gsap\.js[^"']*)["']/)![1])
    const { playKinetic, stopKinetic } = await import(mod)
    const card = document.querySelector<HTMLElement>('#chapter-title')!
    for (const wait of waits) {
      playKinetic(card)
      await new Promise((r) => setTimeout(r, wait))
    }
    if (stop) stopKinetic(card)
    const node = document.querySelector<HTMLElement>(sel)!
    return { text: node.textContent, spans: node.querySelectorAll(split).length, tweens: gsap.globalTimeline.getChildren().length }
  }, [HEADLINE, SPLIT, KINETIC, waits, stop] as const)

// Three plays inside one animation window; the 3rd lands after the 1st tween ended (~1 s) while the
// 2nd still runs. The last wait outlasts the whole animation.
test('3 activations mid-animation still end as the original text', async ({ page }) => {
  const original = await settled(page)
  expect(await run(page, [500, 700, 2500], false)).toEqual({ text: original, spans: 0, tweens: 0 })
})

test('leave right after a play kills the animation at once', async ({ page }) => {
  const original = await settled(page)
  expect(await run(page, [100], true)).toEqual({ text: original, spans: 0, tweens: 0 })
})

test('leave after a replay, once the first tween has ended, still kills the running one', async ({ page }) => {
  const original = await settled(page)
  expect(await run(page, [500, 700], true)).toEqual({ text: original, spans: 0, tweens: 0 })
})

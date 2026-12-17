// three.js gets a working WebGL context, then a later build step throws (bad data here). Whatever was
// already built must be torn down: the render loop stopped, the renderer disposed and its context lost.
// Watched at the WebGL level: draw calls, WEBGL_lose_context, and three's own context-loss listener
// coming off the canvas (which WebGLRenderer.dispose() does).
import { expect, test, type Page } from '@playwright/test'

const SLUG = 'bay-view'
type Gl = { cls: string; draws: number; lost: boolean; disposed: boolean }

test.use({ viewport: { width: 1280, height: 800 } })

async function watchWebGL(page: Page): Promise<string[]> {
  await page.addInitScript(() => {
    const all: Gl[] = ((window as unknown as { __gl: Gl[] }).__gl = [])
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, attrs?: unknown) {
      const gl = getContext.call(this, kind as 'webgl2', attrs as WebGLContextAttributes) as (WebGL2RenderingContext & { spied?: true }) | null
      if (!gl || !attrs || !/webgl/i.test(kind) || gl.spied) return gl // attrs: three.js asks with them, the probe doesn't
      gl.spied = true
      const rec: Gl = { cls: this.className, draws: 0, lost: false, disposed: false }
      all.push(rec)
      for (const m of ['clear', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const) {
        const f = gl[m] as (...a: unknown[]) => void
        ;(gl as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => { rec.draws++; return f.apply(gl, a) }
      }
      const getExtension = gl.getExtension.bind(gl)
      gl.getExtension = ((name: string) => {
        const ext = getExtension(name) as WEBGL_lose_context | null
        if (ext && name === 'WEBGL_lose_context') {
          const lose = ext.loseContext.bind(ext)
          ext.loseContext = () => { rec.lost = true; lose() }
        }
        return ext
      }) as typeof gl.getExtension
      const off = this.removeEventListener.bind(this)
      this.removeEventListener = ((type: string, ...rest: [EventListener]) => {
        if (type === 'webglcontextlost') rec.disposed = true
        off(type, ...rest)
      }) as typeof this.removeEventListener
      return gl
    } as typeof getContext
  })
  const errors: string[] = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return errors
}

const contexts = (page: Page, cls: string) =>
  page.evaluate((cls) => (window as unknown as { __gl: Gl[] }).__gl.filter((g) => g.cls.includes(cls)), cls)

/** After the failure: the context was lost on purpose, three let go of the canvas, and nothing draws. */
async function expectTornDown(page: Page, cls: string) {
  await expect.poll(async () => (await contexts(page, cls)).length).toBe(1)
  await expect.poll(async () => (await contexts(page, cls))[0].lost).toBe(true)
  const [{ disposed, draws }] = await contexts(page, cls)
  expect(disposed).toBe(true)
  await page.waitForTimeout(600)
  expect((await contexts(page, cls))[0].draws).toBe(draws) // the render loop has stopped
}

test('map: a build step after the renderer throws, and the renderer is torn down', async ({ page }) => {
  await watchWebGL(page)
  await page.route('**/data/map.json', async (r) => {
    const geo = await (await r.fetch()).json()
    await r.fulfill({ json: { ...geo, water: null } }) // buildGround throws, after new WebGLRenderer
  })
  await page.goto(`/n/${SLUG}/`)
  await page.locator('#chapter-your-hood').evaluate((el) => el.scrollIntoView())
  await expect(page.locator('#chapter-your-hood img.card__still')).toBeAttached()
  await expectTornDown(page, 'map-canvas')
})

test('cheese: a build step after the stage throws, and the stage is torn down', async ({ page }) => {
  await watchWebGL(page)
  await page.route(`**/data/neighborhoods/${SLUG}.json`, async (r) => {
    const hood = await (await r.fetch()).json()
    await r.fulfill({ json: { ...hood, cheese: { ...hood.cheese, type: 'mystery' } } }) // buildCheese throws
  })
  await page.goto(`/n/${SLUG}/`)
  await page.locator('#chapter-cheese').evaluate((el) => el.scrollIntoView())
  await expect(page.locator('#chapter-cheese img.card__still')).toBeAttached()
  await expectTornDown(page, 'cheese-canvas')
})

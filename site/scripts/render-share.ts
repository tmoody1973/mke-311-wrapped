// Renders the share images: dist/share/<lang>/<slug>-<format>.png, for every neighborhood and the
// citywide card (slug "city"), both languages and the three sizes ((190 + 1) × 2 × 3 = 1,146). Run after
// `npm run build`:
//
//   SITE_URL=https://<host> node scripts/render-share.ts [--prod] [--slug a,b] [--lang en,es] [--format og,story,square] [--out dir] [--jobs 4]
//
// The address printed on each image is SITE_URL's host, resolved exactly as build-pages.ts resolves
// the og:image URLs (required with --prod; else the preview origin), so the images and the pages agree.
// It serves dist with `vite preview` on its own port and screenshots render.html in headless Chromium.
// Set RENDER_BASE_URL to use a server that is already running instead (the dev server works too).
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium, type Browser } from '@playwright/test'
import { CITY_IMAGE } from '../src/share/share.ts'
import { resolveSiteUrl } from './build-pages.ts'

type Format = 'og' | 'story' | 'square'
export const SIZES: Record<Format, { width: number; height: number }> = {
  og: { width: 1200, height: 630 },
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
}
const SITE = resolve(import.meta.dirname, '..')
const PORT = 4174 // not 4173: that is the dev server's (playwright.config.ts)
// Headless Chromium draws WebGL in software unless told otherwise; on a Mac, use the GPU (as playwright.config.ts).
const GPU_ARGS = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu']
  : process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] // CI: no GPU, ask for SwiftShader

const list = (v: string | undefined) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null)

function options() {
  const { values } = parseArgs({
    options: {
      slug: { type: 'string' }, lang: { type: 'string' }, format: { type: 'string' }, out: { type: 'string' }, jobs: { type: 'string' },
      prod: { type: 'boolean' },
    },
  })
  const allSlugs = () => [CITY_IMAGE, ...(JSON.parse(readFileSync(join(SITE, 'dist/data/city.json'), 'utf8')) as { neighborhoods: { slug: string }[] })
    .neighborhoods.map((n) => n.slug)]
  const slugs = list(values.slug) ?? allSlugs()
  const langs = list(values.lang) ?? ['en', 'es']
  const formats = (list(values.format) ?? Object.keys(SIZES)) as Format[]
  for (const f of formats) if (!(f in SIZES)) throw new Error(`Unknown format "${f}" (og, story, square)`)
  for (const l of langs) if (l !== 'en' && l !== 'es') throw new Error(`Unknown lang "${l}" (en, es)`)
  const site = new URL(resolveSiteUrl(process.env, values.prod === true || process.env.VERCEL_ENV === 'production')).host
  return { slugs, langs, formats, site, out: resolve(values.out ?? join(SITE, 'dist/share')), jobs: Math.max(1, Number(values.jobs ?? 4)) }
}

async function startPreview(): Promise<{ url: string; server: ChildProcess | null }> {
  if (process.env.RENDER_BASE_URL) return { url: process.env.RENDER_BASE_URL.replace(/\/$/, ''), server: null }
  // The vite binary itself, not `npx vite`: killing npx can leave vite running on the port.
  const server = spawn(join(SITE, 'node_modules/.bin/vite'), ['preview', '--port', String(PORT), '--strictPort'], { cwd: SITE, stdio: ['ignore', 'ignore', 'inherit'] })
  const url = `http://localhost:${PORT}`
  let exited: number | null | undefined
  server.once('exit', (code) => (exited = code))
  for (let tries = 0; tries < 100; tries++) { // up to ~20 s
    if (exited !== undefined) throw new Error(`vite preview exited (${exited}); did you run npm run build?`)
    if (await fetch(`${url}/render.html`).then((r) => r.ok, () => false)) return { url, server }
    await new Promise((r) => setTimeout(r, 200))
  }
  server.kill()
  throw new Error(`vite preview did not answer on ${url}`)
}

async function renderAll(browser: Browser, base: string, o: ReturnType<typeof options>): Promise<string[]> {
  const written: string[] = []
  for (const format of o.formats) {
    const context = await browser.newContext({ viewport: SIZES[format], deviceScaleFactor: 1, reducedMotion: 'reduce' })
    const queue = o.langs.flatMap((lang) => o.slugs.map((slug) => ({ slug, lang })))
    const worker = async () => {
      const page = await context.newPage()
      page.on('pageerror', (e) => console.error(`  page error: ${e.message}`))
      for (let job = queue.shift(); job; job = queue.shift()) {
        const file = join(o.out, job.lang, `${job.slug}-${format}.png`)
        await page.goto(`${base}/render.html?slug=${job.slug}&lang=${job.lang}&format=${format}&site=${encodeURIComponent(o.site)}`)
        await page.waitForFunction(() => window.__renderReady === true || window.__renderError !== undefined, null, { timeout: 30_000 })
        const error = await page.evaluate(() => window.__renderError)
        if (error) throw new Error(`${job.lang}/${job.slug}-${format}: ${error}`)
        mkdirSync(dirname(file), { recursive: true })
        await page.screenshot({ path: file, type: 'png' })
        written.push(file)
        if (written.length % 50 === 0) console.log(`  ${written.length} images`)
      }
      await page.close()
    }
    await Promise.all(Array.from({ length: o.jobs }, worker))
    await context.close()
  }
  return written
}

async function main(): Promise<void> {
  const o = options()
  const started = performance.now()
  const { url, server } = await startPreview()
  const browser = await chromium.launch({ args: GPU_ARGS })
  try {
    const files = await renderAll(browser, url, o)
    const sizes = files.map((f) => statSync(f).size)
    const mb = (b: number) => `${(b / 1e6).toFixed(2)} MB`
    console.log(`Wrote ${files.length} images to ${o.out} in ${((performance.now() - started) / 1000).toFixed(1)} s`)
    if (sizes.length) {
      console.log(`Total ${mb(sizes.reduce((a, b) => a + b, 0))}; each ${mb(Math.min(...sizes))} to ${mb(Math.max(...sizes))}`)
    }
  } finally {
    await browser.close()
    server?.kill()
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}

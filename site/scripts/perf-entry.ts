// Local perf check (not CI): reads the story like a visitor on a phone (one swipe per card, a few
// seconds on each) at 4× CPU, and reports, for the swipes into your-hood and cheese, the longest
// main-thread task and the median frame interval. Against a production build served by `vite preview`:
//   node scripts/perf-entry.ts --url http://localhost:4180/n/bay-view/ [--runs 3] [--network fast-4g]
//     [--software] [--profile out.cpuprofile]
// GPU: Metal through ANGLE on a Mac (as the e2e config); --software draws with SwiftShader instead
// (what CI has: every frame is slow there, so it says nothing about entry stalls).
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { chromium, type Page } from '@playwright/test'

const { values: arg } = parseArgs({ options: {
  url: { type: 'string', default: 'http://localhost:4180/n/bay-view/' },
  runs: { type: 'string', default: '3' },
  throttle: { type: 'string', default: '4' },
  network: { type: 'string' }, // fast-4g: no cache, 8.1 / 1.35 Mbps, 165 ms (as Task 15)
  read: { type: 'string', default: '2500' }, // ms on each card before the next swipe
  software: { type: 'boolean', default: false },
  profile: { type: 'string' }, // write a CPU profile of the first run's journey
} })

const ORDER = ['title', 'citywide', 'questions', 'pick', 'your-hood', 'top-requests', 'cheese']
const MEASURED = ['your-hood', 'cheese']
const WINDOW_MS = 2500 // each swipe is measured for this long from its start
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? NaN
type Entry = { longest: number; medianFrame: number; frames: number }

/** Smooth-scrolls to the card (a swipe's snap) and records long tasks and rAF gaps for WINDOW_MS. */
function swipeTo(page: Page, id: string): Promise<Entry> {
  return page.evaluate(async ({ id, ms }) => {
    const tasks: number[] = []
    const obs = new PerformanceObserver((l) => l.getEntries().forEach((e) => tasks.push(e.duration)))
    obs.observe({ type: 'longtask', buffered: false })
    const gaps: number[] = []
    let last = performance.now()
    const t0 = last
    await new Promise<void>((done) => {
      const tick = (now: number) => {
        gaps.push(now - last)
        last = now
        if (now - t0 < ms) requestAnimationFrame(tick)
        else done()
      }
      requestAnimationFrame(tick)
      document.querySelector('.story')!.scrollTo({ top: document.getElementById(`chapter-${id}`)!.offsetTop, behavior: 'smooth' })
    })
    await new Promise((r) => setTimeout(r, 50)) // let the observer deliver
    obs.disconnect()
    const sorted = gaps.slice(1).sort((a, b) => a - b)
    return { longest: Math.max(0, ...tasks), medianFrame: sorted[Math.floor(sorted.length / 2)], frames: sorted.length }
  }, { id, ms: WINDOW_MS })
}

async function run(profilePath?: string): Promise<Record<string, Entry>> {
  const args = arg.software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : []
  const browser = await chromium.launch({ args })
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  await page.route('**/_vercel/insights/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }))
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(arg.throttle) })
  if (arg.network === 'fast-4g') {
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 165, downloadThroughput: 8.1e6 / 8, uploadThroughput: 1.35e6 / 8 })
  } else if (arg.network) throw new Error(`unknown --network ${arg.network}`)
  if (profilePath) {
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.start')
  }
  await page.goto(arg.url!, { waitUntil: 'commit' })
  await page.locator('#chapter-title.is-active').waitFor({ timeout: 60_000 })
  const out: Record<string, Entry> = {}
  for (const id of ORDER.slice(1)) {
    await page.waitForTimeout(Number(arg.read))
    const e = await swipeTo(page, id)
    if (MEASURED.includes(id)) out[id] = e
  }
  if (profilePath) writeFileSync(profilePath, JSON.stringify((await cdp.send('Profiler.stop')).profile))
  await browser.close()
  return out
}

const results: Record<string, Entry>[] = []
for (let i = 0; i < Number(arg.runs); i++) {
  const r = await run(i === 0 ? arg.profile : undefined)
  console.log(`run ${i + 1}: ` + MEASURED.map((id) =>
    `${id} longest ${r[id].longest.toFixed(0)} ms, median frame ${r[id].medianFrame.toFixed(1)} ms (${r[id].frames} frames)`).join('; '))
  results.push(r)
}
const summary = (v: number[]) => `${median(v).toFixed(1)} (${Math.min(...v).toFixed(1)}–${Math.max(...v).toFixed(1)})`
for (const id of MEASURED)
  console.log(`${id.padEnd(10)} longest task ${summary(results.map((r) => r[id].longest))} ms, median frame ${summary(results.map((r) => r[id].medianFrame))} ms`)

import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import type { City } from '../../src/data/types.ts'
import { t } from '../../src/i18n/i18n.ts'
import { dailyChart } from '../../src/story/chapters/citywide.ts'

// Just enough DOM for dailyChart: elements with attributes, children and text.
class Node {
  attrs = new Map<string, string>()
  children: Node[] = []
  textContent = ''
  tag: string
  constructor(tag: string) { this.tag = tag }
  setAttribute(k: string, v: string) { this.attrs.set(k, v) }
  getAttribute(k: string) { return this.attrs.get(k) ?? null }
  append(...n: Node[]) { this.children.push(...n) }
  all(): Node[] { return [this, ...this.children.flatMap((c) => c.all())] }
}
beforeAll(() => {
  ;(globalThis as unknown as { document: unknown }).document = { createElementNS: (_: string, tag: string) => new Node(tag) }
})

const city = JSON.parse(readFileSync(new URL('../../public/data/city.json', import.meta.url), 'utf8')) as City
const draw = (w: number) => dailyChart(city, t, w) as unknown as Node
const bars = (root: Node) => root.all().filter((n) => n.tag === 'path')
const texts = (root: Node) => root.all().filter((n) => n.tag === 'text')

test('1 viewBox unit is 1 CSS px: the viewBox is as wide as the column', () => {
  expect(draw(1000).getAttribute('viewBox')!.split(' ')[2]).toBe('1000')
  expect(draw(360).getAttribute('viewBox')!.split(' ')[2]).toBe('360')
})

test('bars are at most 24px wide and at least 2px apart', () => {
  for (const w of [360, 1000, 2400]) {
    // path: M x0 base V .. Q x0 top .. H h Q x1 top ..: x0 is the 1st number, x1 the 9th
    const nums = bars(draw(w)).map((b) => b.getAttribute('d')!.match(/-?[\d.]+/g)!.map(Number))
    const xs = nums.map((n) => n[0])
    const widths = nums.map((n) => n[8] - n[0])
    expect(Math.max(...widths)).toBeLessThanOrEqual(24)
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(2)
  }
})

test('text never scales: same labels and font size at 360 and 1000', () => {
  const sig = (w: number) => texts(draw(w)).map((n) => `${n.textContent}|${n.getAttribute('font-size')}`).sort()
  const wide = texts(draw(1000)).map((n) => n.getAttribute('font-size'))
  expect(wide.every((s) => s === '14')).toBe(true)
  expect(sig(360)).toEqual(sig(1000))
})

test('at least 2 value gridlines, labeled with multiples of one round step', () => {
  const labels = draw(1000).all().filter((n) => n.tag === 'text' && n.getAttribute('class') === 'daily-chart__tick')
  const values = labels.map((n) => Number(n.textContent!.replace(/,/g, '')))
  expect(values.length).toBeGreaterThanOrEqual(2)
  const step = values[1] - values[0]
  expect(step).toBeGreaterThan(0)
  expect(String(step)).toMatch(/^[125]0*$/) // 1, 2 or 5 times a power of ten
  values.forEach((v) => expect(v % step).toBe(0))
})

test('mountDailyChart redraws on a width change, skips an unchanged width, and stops on dispose', async () => {
  const { mountDailyChart } = await import('../../src/story/chapters/citywide.ts')
  let notify = () => {}
  let disconnected = false
  const g = globalThis as unknown as Record<string, unknown>
  g.ResizeObserver = class { constructor(cb: () => void) { notify = cb } observe() {} disconnect() { disconnected = true } }
  let pending: (() => void) | null = null
  g.requestAnimationFrame = (cb: () => void) => { pending = cb; return 1 }
  g.cancelAnimationFrame = () => {}
  const host = { clientWidth: 1000, drawn: [] as Node[], replaceChildren(n: Node) { this.drawn.push(n) } }
  const stop = mountDailyChart(host as unknown as HTMLElement, city, t)
  notify()
  pending!()
  expect(host.drawn).toHaveLength(1)
  expect(host.drawn[0].getAttribute('viewBox')!.split(' ')[2]).toBe('1000')
  notify() // same width: no rebuild
  pending!()
  expect(host.drawn).toHaveLength(1)
  host.clientWidth = 500
  notify()
  pending!()
  expect(host.drawn).toHaveLength(2)
  expect(host.drawn[1].getAttribute('viewBox')!.split(' ')[2]).toBe('500')
  stop()
  expect(disconnected).toBe(true)
})

import type { City } from '../../data/types.ts'
import { formatDate, formatDateRange, formatDay, formatMonth, formatNumber, t as tr } from '../../i18n/i18n.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'

const SVG = 'http://www.w3.org/2000/svg'
const LEFT = 44 // room for the value labels
const TOP = 22 // room for the peak label
const AXIS = 24 // room for month labels
const MAX_BAR = 24
const GAP = 2 // surface showing between neighbouring bars
const RADIUS = 4
const LABEL = 14 // CSS px, matches --size-chart-label; text is never scaled

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string) {
  const node = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  if (text !== undefined) node.textContent = text
  return node
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** Smallest 1, 2 or 5 x 10^k step that puts at most 4 gridlines under the maximum. */
function niceStep(max: number): number {
  for (let p = 1; ; p *= 10) for (const m of [1, 2, 5]) if (Math.floor(max / (m * p)) <= 4) return m * p
}

/** Bar with a rounded data end (top) and a square base. */
const barPath = (x: number, w: number, top: number, base: number) => {
  const r = Math.min(RADIUS, w / 2, base - top)
  return `M${x} ${base}V${top + r}Q${x} ${top} ${x + r} ${top}H${x + w - r}Q${x + w} ${top} ${x + w} ${top + r}V${base}Z`
}

/** Daily requests from the timeline start as bars, drawn at `width` CSS px (1 unit = 1px). Every label is SVG <text>; each bar has a <title> for hover. */
export function dailyChart(city: City, t: typeof tr, width: number): SVGSVGElement {
  const H = width >= 600 ? 180 : 140
  const first = Math.max(0, daysBetween(city.period.start, city.timeline.start))
  const days = city.daily.slice(first)
  const max = Math.max(1, ...days)
  const peak = days.indexOf(max)
  const slot = (width - LEFT) / days.length
  const bw = Math.min(MAX_BAR, Math.max(slot - GAP, 1))
  const base = H - AXIS
  const y = (n: number) => base - (n / max) * (base - TOP)
  const range = formatDateRange(city.timeline.start, city.period.end)
  const root = svg('svg', { class: 'daily-chart', viewBox: `0 0 ${width} ${H}`, role: 'img' })
  root.append(svg('title', {}, t('city.chart.label', { range, max: formatNumber(max), day: formatDay(addDays(city.timeline.start, peak)) })))
  const grid = svg('g', { class: 'daily-chart__grid' })
  const step = niceStep(max)
  for (let v = step; v <= max; v += step) {
    grid.append(
      svg('line', { x1: LEFT, x2: width, y1: y(v), y2: y(v) }),
      svg('text', { class: 'daily-chart__tick', x: LEFT - 6, y: y(v) + 5, 'text-anchor': 'end', 'font-size': LABEL }, formatNumber(v)),
    )
  }
  const bars = svg('g', { class: 'daily-chart__bars' })
  days.forEach((n, i) => {
    const day = addDays(city.timeline.start, i)
    const g = svg('g', {})
    g.append(
      svg('title', {}, t('city.chart.day', { day: formatDay(day), count: formatNumber(n) })),
      svg('rect', { class: 'daily-chart__hit', x: LEFT + i * slot, y: TOP, width: slot, height: base - TOP }),
      svg('path', { d: barPath(LEFT + i * slot + (slot - bw) / 2, bw, y(n), base) }),
    )
    bars.append(g)
  })
  const axis = svg('g', { class: 'daily-chart__axis' })
  axis.append(svg('line', { x1: LEFT, x2: width, y1: base, y2: base }))
  days.forEach((_, i) => {
    const day = addDays(city.timeline.start, i)
    if (day.endsWith('-01')) axis.append(svg('text', { x: LEFT + i * slot, y: H - 6, 'font-size': LABEL }, formatMonth(Number(day.slice(5, 7)), 'short')))
  })
  const px = Math.min(Math.max(LEFT + (peak + 0.5) * slot, LEFT + 18), width - 18)
  axis.append(svg('text', { class: 'daily-chart__peak', x: px, y: TOP - 6, 'text-anchor': 'middle', 'font-size': LABEL }, formatNumber(max)))
  root.append(grid, bars, axis)
  return root
}

/** Puts the chart in `host` at the host's width and redraws when the column resizes (one redraw per frame, only if the width changed). Returns a function that stops watching. */
export function mountDailyChart(host: HTMLElement, city: City, t: typeof tr): () => void {
  let frame = 0
  let drawn = 0
  const draw = () => {
    frame = 0
    const width = Math.round(host.clientWidth)
    if (width <= 0 || width === drawn) return
    drawn = width
    host.replaceChildren(dailyChart(city, t, width))
  }
  const observer = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(draw) })
  observer.observe(host)
  return () => {
    observer.disconnect()
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }
}

export const citywideChapter = (): Chapter => {
  const stops: (() => void)[] = []
    return {
    id: 'citywide',
    render(card, { city, t }) {
      card.dataset.surface = 'yellow'
      const range = formatDateRange(city.period.start, city.period.end)
      const copy = el('div', 'card__copy')
      const facts = el('ul', 'facts')
      facts.append(
        el('li', '', t('city.pace', { date: formatDate(city.timeline.start), perDay: formatNumber(Math.round(city.pace.perDay)) })),
        el('li', '', t('city.weekdays', { ratio: formatNumber(city.pace.weekdayPerDay / city.pace.weekendPerDay, 1) })),
        el('li', '', t('city.busiest', { day: formatDay(city.busiestDay.date), count: formatNumber(city.busiestDay.count) })),
        el('li', '', t('city.quietest', { day: formatDay(city.quietestDay.date), count: formatNumber(city.quietestDay.count) })),
      )
      const chart = el('div', 'daily-chart-host')
      stops.push(mountDailyChart(chart, city, t))
      copy.append(
        el('p', 'number kinetic', formatNumber(city.total)),
        el('h2', 'lede', t('city.total.lede', { range })),
        facts,
        chart,
        el('p', 'note', t('timeline.note', { date: formatDate(city.timeline.start), start: formatDate(city.period.start) })),
      )
      card.append(copy)
    },
    dispose() {
      stops.splice(0).forEach((stop) => stop())
    },
  }
}

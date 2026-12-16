import type { City } from '../../data/types.ts'
import { formatDate, formatDateRange, formatDay, formatMonth, formatNumber, t as tr } from '../../i18n/i18n.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'

const SVG = 'http://www.w3.org/2000/svg'
const W = 400
const H = 150
const TOP = 18 // room for the peak label
const AXIS = 20 // room for month labels

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string) {
  const node = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  if (text !== undefined) node.textContent = text
  return node
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** Daily requests from the timeline start as bars. Every label is SVG <text>; each bar has a <title> for hover. */
export function dailyChart(city: City, t: typeof tr): SVGSVGElement {
  const first = Math.max(0, daysBetween(city.period.start, city.timeline.start))
  const days = city.daily.slice(first)
  const max = Math.max(1, ...days)
  const peak = days.indexOf(max)
  const bw = W / days.length
  const y = (n: number) => H - AXIS - (n / max) * (H - AXIS - TOP)
  const range = formatDateRange(city.timeline.start, city.period.end)
  const root = svg('svg', { class: 'daily-chart', viewBox: `0 0 ${W} ${H}`, role: 'img' })
  root.append(svg('title', {}, t('city.chart.label', { range, max: formatNumber(max), day: formatDay(addDays(city.timeline.start, peak)) })))
  const bars = svg('g', { class: 'daily-chart__bars' })
  days.forEach((n, i) => {
    const day = addDays(city.timeline.start, i)
    const g = svg('g', {})
    g.append(
      svg('title', {}, t('city.chart.day', { day: formatDay(day), count: formatNumber(n) })),
      svg('rect', { class: 'daily-chart__hit', x: i * bw, y: TOP, width: bw, height: H - AXIS - TOP }),
      svg('rect', { x: i * bw + bw * 0.15, y: y(n), width: Math.max(bw * 0.7, 0.8), height: H - AXIS - y(n) }),
    )
    bars.append(g)
  })
  const axis = svg('g', { class: 'daily-chart__axis' })
  axis.append(svg('line', { x1: 0, x2: W, y1: H - AXIS, y2: H - AXIS }))
  days.forEach((_, i) => {
    const day = addDays(city.timeline.start, i)
    if (day.endsWith('-01')) axis.append(svg('text', { x: i * bw, y: H - 5 }, formatMonth(Number(day.slice(5, 7)), 'short')))
  })
  const px = Math.min(Math.max(peak * bw, 18), W - 18)
  axis.append(svg('text', { class: 'daily-chart__peak', x: px, y: TOP - 5, 'text-anchor': 'middle' }, formatNumber(max)))
  root.append(bars, axis)
  return root
}

export const citywideChapter = (): Chapter => ({
  id: 'citywide',
  render(card, { city, t }) {
    card.dataset.surface = 'yellow'
    const range = formatDateRange(city.period.start, city.period.end)
    const copy = el('div', 'card__copy')
    const facts = el('ul', 'facts')
    facts.append(
      el('li', '', t('city.avg', { avg: formatNumber(Math.round(city.avgPerDay)) })),
      el('li', '', t('city.busiest', { day: formatDay(city.busiestDay.date), count: formatNumber(city.busiestDay.count) })),
      el('li', '', t('city.quietest', { day: formatDay(city.quietestDay.date), count: formatNumber(city.quietestDay.count) })),
    )
    copy.append(
      el('p', 'number kinetic', formatNumber(city.total)),
      el('h2', 'lede', t('city.total.lede', { range })),
      facts,
      dailyChart(city, t),
      el('p', 'note', t('timeline.note', { date: formatDate(city.timeline.start), start: formatDate(city.period.start) })),
    )
    card.append(copy)
  },
})

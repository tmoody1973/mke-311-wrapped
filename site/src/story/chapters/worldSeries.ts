import { formatDate, formatNumber, formatPercent, formatWeekday } from '../../i18n/i18n.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'

/** One horizontal bar: label, the bar (length = value / the bigger value, so both start at 0), then the number. */
function bar(label: string, value: number, max: number, unit: string, tone: 'games' | 'typical'): HTMLElement {
  const fill = el('span', `wsbar__fill wsbar__fill--${tone}`)
  fill.style.setProperty('--share', String(value / max))
  const track = el('span', 'wsbar__track')
  track.append(fill)
  const row = el('div', 'wsbar')
  row.append(
    el('span', 'wsbar__label', label),
    track,
    el('span', 'wsbar__value', `${formatNumber(Math.round(value))} ${unit}`),
  )
  return row
}

export const worldSeriesChapter = (): Chapter => ({
  id: 'world-series',
  render(card, { city, t }) {
    card.dataset.surface = 'paper'
    const { games, gameDays, expected, change, parade } = city.worldSeries
    const perGame = Math.max(1, games.length)
    const game = gameDays / perGame
    const typical = expected / perGame
    const max = Math.max(game, typical, 1)
    const bars = el('div', 'wsbars')
    bars.append(bar(t('ws.bar.games'), game, max, t('ws.unit'), 'games'), bar(t('ws.bar.typical'), typical, max, t('ws.unit'), 'typical'))
    const copy = el('div', 'card__copy')
    copy.append(
      el('h2', 'display display--small kinetic', t('ws.heading')),
      el('p', 'lede', t(change < 0 ? 'ws.fewer' : 'ws.more', { pct: formatPercent(Math.abs(change)) })),
      bars,
      el('p', 'ws__parade', t('ws.parade', {
        date: formatDate(parade.date), count: formatNumber(parade.count), expected: formatNumber(parade.expected), weekday: formatWeekday(parade.date),
      })),
      el('p', 'fine', t('ws.fine', { games: formatNumber(games.length) })),
    )
    card.append(copy)
  },
})

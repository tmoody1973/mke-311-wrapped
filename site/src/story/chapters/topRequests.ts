import type { Neighborhood } from '../../data/types.ts'
import { formatNumber, formatPercent } from '../../i18n/i18n.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'
import { rankedTable } from '../table.ts'

/** Under this many requests, bars and percentages say more than the numbers can bear: show a sentence list. */
export const SMALL_N = 30

export const topRequestsChapter = (hood: Neighborhood): Chapter => ({
  id: 'top-requests',
  render(card, { city, lang, t }) {
    card.dataset.surface = 'yellow'
    const copy = el('div', 'card__copy')
    copy.append(el('h2', 'display display--small kinetic', t('top.heading', { name: hood.name })))
    if (hood.topRequests.length === 0) {
      copy.append(el('p', 'lede', t('top.none', { name: hood.name })))
    } else {
      const rows = hood.topRequests.slice(0, 5).map(({ t: i, count }) => {
        const type = city.requestTypes[i]
        return { label: (lang === 'es' ? type?.labelEs : type?.title) ?? '', count }
      })
      if (hood.requests < SMALL_N) {
        const list = el('ul', 'facts')
        for (const r of rows) list.append(el('li', '', `${formatNumber(r.count)} ${r.label.toLowerCase()}`))
        copy.append(el('p', 'lede', t('top.small', { name: hood.name, count: formatNumber(hood.requests) })), list)
      } else {
        copy.append(
          rankedTable(rows, { caption: t('top.heading', { name: hood.name }) }),
          el('p', 'lede', t('top.takeaway', { type: rows[0].label, share: formatPercent(rows[0].count / hood.requests), name: hood.name })),
        )
      }
    }
    card.append(copy)
  },
})

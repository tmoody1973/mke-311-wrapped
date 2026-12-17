import { formatNumber } from '../../i18n/i18n.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'
import { rankedTable } from '../table.ts'

export const cityTopChapter = (): Chapter => ({
  id: 'city-top',
  render(card, { city, lang, t }) {
    card.dataset.surface = 'paper'
    const rows = city.topRequests.slice(0, 5).map(({ t: i, count }) => {
      const type = city.requestTypes[i]
      return { label: (lang === 'es' ? type?.labelEs : type?.title) ?? '', count }
    })
    const copy = el('div', 'card__copy')
    copy.append(el('h2', 'display display--small kinetic', t('cityTop.heading')), rankedTable(rows, { caption: t('cityTop.heading') }))
    if (rows.length) copy.append(el('p', 'lede', t('cityTop.takeaway', { type: rows[0].label, count: formatNumber(rows[0].count) })))
    card.append(copy)
  },
})

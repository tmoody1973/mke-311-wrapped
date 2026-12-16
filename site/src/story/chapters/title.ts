import { formatDateRange } from '../../i18n/i18n.ts'
import { el, stage } from '../dom.ts'
import type { Chapter } from '../Story.ts'

export const titleChapter = (): Chapter => ({
  id: 'title',
  render(card, { city, t }) {
    card.dataset.surface = 'lake'
    const copy = el('div', 'card__copy')
    copy.append(
      el('h1', 'display kinetic', t('title.heading')),
      el('p', 'lede', t('title.period', { range: formatDateRange(city.period.start, city.period.end) })),
    )
    card.append(copy, stage())
  },
})

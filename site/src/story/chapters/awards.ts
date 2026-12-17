import { formatNumber } from '../../i18n/i18n.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'

export const awardsChapter = (): Chapter => ({
  id: 'awards',
  render(card, { city, t }) {
    card.dataset.surface = 'ink'
    const list = el('ul', 'awards')
    for (const a of city.awards) {
      const tile = el('li', 'award')
      tile.append(
        el('h3', 'award__name', t(`award.${a.id}`)),
        el('p', 'award__hood', a.name),
        el('p', 'award__line', t(`award.${a.id}.line`, { count: formatNumber(a.count) })),
      )
      list.append(tile)
    }
    const copy = el('div', 'card__copy')
    copy.append(el('h2', 'display display--small kinetic', t('awards.heading')), list, el('p', 'fine', t('awards.fine')))
    card.append(copy)
  },
})

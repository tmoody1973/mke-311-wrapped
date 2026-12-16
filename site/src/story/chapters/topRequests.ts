import type { Neighborhood } from '../../data/types.ts'
import { formatNumber } from '../../i18n/i18n.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'

function ranked(rows: { label: string; count: number }[]): HTMLOListElement {
  const list = el('ol', 'ranked')
  const max = Math.max(1, ...rows.map((r) => r.count))
  for (const r of rows) {
    const li = el('li', '')
    li.style.setProperty('--share', String(r.count / max)) // bar length; color comes from the surface tokens
    li.append(el('span', 'ranked__label', r.label), el('span', 'ranked__count', formatNumber(r.count)))
    list.append(li)
  }
  return list
}

export const topRequestsChapter = (hood: Neighborhood): Chapter => ({
  id: 'top-requests',
  render(card, { city, lang, t }) {
    card.dataset.surface = 'yellow'
    const copy = el('div', 'card__copy')
    copy.append(el('h2', 'display display--small kinetic', t('top.heading', { name: hood.name })))
    if (hood.topRequests.length === 0) {
      copy.append(el('p', 'lede', t('top.none', { name: hood.name })))
    } else {
      const requests = hood.topRequests.slice(0, 5).map(({ t: i, count }) => {
        const type = city.requestTypes[i]
        return { label: (lang === 'es' ? type?.labelEs : type?.title) ?? '', count }
      })
      const departments = hood.topDepartments.slice(0, 3).map((d) => ({ label: lang === 'es' ? d.nameEs : d.name, count: d.count }))
      copy.append(ranked(requests), el('h3', 'lede', t('top.departments')), ranked(departments))
    }
    card.append(copy)
  },
})

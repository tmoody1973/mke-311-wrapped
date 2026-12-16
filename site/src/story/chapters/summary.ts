import type { Neighborhood } from '../../data/types.ts'
import { formatDateRange, formatNumber } from '../../i18n/i18n.ts'
import { routeFor } from '../../router.ts'
import { el, stage } from '../dom.ts'
import type { Chapter } from '../Story.ts'

// ponytail: shares the link only. Task 14's shareNeighborhood() replaces this with the image file + analytics.
async function shareLink(url: string, text: string, status: HTMLElement, copied: string): Promise<void> {
  try {
    if (navigator.share) return await navigator.share({ title: document.title, text, url })
    await navigator.clipboard.writeText(url)
    status.textContent = copied
  } catch (err) {
    if ((err as DOMException).name !== 'AbortError') console.error('Share failed', err) // AbortError = the visitor closed the sheet
  }
}

export const summaryChapter = (hood: Neighborhood | undefined): Chapter => ({
  id: 'summary',
  render(card, { city, lang, t }) {
    card.dataset.surface = 'lake'
    const cheese = hood ? t(`cheese.${hood.cheese.type}`) : ''
    const top = hood?.topRequests[0]
    const type = top ? city.requestTypes[top.t] : undefined
    const facts = el('ul', 'facts facts--big')
    if (hood) {
      facts.append(el('li', '', t('summary.requests', { count: formatNumber(hood.requests) })))
      if (type) facts.append(el('li', '', t('summary.top', { request: lang === 'es' ? type.labelEs : type.title })))
      facts.append(el('li', '', t('summary.cheese', { cheese })))
    } else {
      facts.append(
        el('li', '', t('summary.requests', { count: formatNumber(city.total) })),
        el('li', '', t('summary.cityCheese', { hoods: formatNumber(city.neighborhoods.length), cheeses: formatNumber(Object.keys(city.cheeseCounts).length) })),
      )
    }
    const status = el('p', 'note')
    status.setAttribute('aria-live', 'polite')
    const share = el('button', 'button button--primary', t('summary.share'))
    share.type = 'button'
    share.addEventListener('click', () => void shareLink(
      new URL(routeFor(lang, hood?.slug ?? null), location.origin).href,
      hood ? t('summary.shareText', { name: hood.name, cheese }) : t('summary.shareCityText'), status, t('summary.copied'),
    ))
    const again = el('a', 'button', t('summary.pickAnother'))
    again.href = '#chapter-pick'
    const actions = el('div', 'actions')
    actions.append(share, again)
    const copy = el('div', 'card__copy')
    copy.append(
      el('h2', 'display kinetic', hood ? t('summary.heading', { name: hood.name }) : t('summary.cityHeading')),
      facts, actions, status,
      el('p', 'note', `${t('summary.cutoff', { range: formatDateRange(city.period.start, city.period.end) })} ${t('summary.credits')}`),
    )
    card.append(copy, stage())
  },
})

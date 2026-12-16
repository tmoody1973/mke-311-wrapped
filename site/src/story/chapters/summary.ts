import type { Neighborhood } from '../../data/types.ts'
import { formatDateRange, formatNumber } from '../../i18n/i18n.ts'
import { routeFor } from '../../router.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'
import { wedgeSvg } from '../wedge.ts'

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

/** A stat on a paper (or yellow) label: the big number in Bagel, its caption in mono. */
function statChip(number: string, caption: string, yellow = false): HTMLElement {
  const chip = el('p', `chip summary__stat${yellow ? ' chip--yellow' : ''}`)
  chip.append(el('span', 'summary__stat-num', number), el('span', 'summary__stat-label', caption))
  return chip
}

// The share card, recreated from docs/design/directions/wax-share.png: tape with the name, the
// verdict, the cut-paper cheese, stats on labels, the "What's your hood?" sticker, the URL bar.
export const summaryChapter = (hood: Neighborhood | undefined): Chapter => ({
  id: 'summary',
  render(card, { city, lang, t }) {
    card.dataset.surface = 'red'
    card.classList.add('card--summary')
    const cheese = hood ? t(`cheese.${hood.cheese.type}`) : ''
    const ranked = city.neighborhoods.filter((n) => !n.nonResidential).length

    const head = el('div', 'card__copy summary__head')
    head.append(
      el('p', 'tape tape--name', hood ? hood.name : t('title.tape')),
      el('h2', 'display summary__verdict kinetic', hood ? t('summary.verdict', { cheese }) : t('summary.cityHeading')),
    )

    const art = el('div', 'summary__art')
    art.innerHTML = wedgeSvg(hood?.cheese.type ?? 'swiss')
    const sticker = el('a', 'sticker summary__sticker', t('pick.heading'))
    sticker.href = '#chapter-pick'
    art.append(sticker)

    const stats = el('div', 'summary__stats')
    stats.append(statChip(formatNumber(hood ? hood.requests : city.total), t('summary.requestsLabel')))
    if (hood?.rankPer1k != null && !hood.nonResidential) {
      stats.append(statChip(t('summary.rankNumber', { rank: formatNumber(hood.rankPer1k) }), t('summary.rankLabel', { of: formatNumber(ranked) }), true))
    } else if (!hood) {
      const cheeses = formatNumber(Object.keys(city.cheeseCounts).length)
      stats.append(statChip(formatNumber(city.neighborhoods.length), t('summary.hoodsLabel', { cheeses }), true))
    }

    const status = el('p', 'chip note summary__status')
    status.setAttribute('aria-live', 'polite')
    const share = el('button', 'button button--primary', t('summary.share'))
    share.type = 'button'
    share.addEventListener('click', () => void shareLink(
      new URL(routeFor(lang, hood?.slug ?? null), location.origin).href,
      hood ? t('summary.shareText', { name: hood.name, cheese }) : t('summary.shareCityText'), status, t('summary.copied'),
    ))
    const actions = el('div', 'actions')
    actions.append(share, status)
    stats.append(actions)

    const foot = el('footer', 'summary__foot')
    foot.append(
      el('p', 'note', `${t('summary.cutoff', { range: formatDateRange(city.period.start, city.period.end) })} ${t('summary.credits')}`),
      el('p', 'summary__url', t('site.url')),
    )
    card.append(head, art, stats, foot)
  },
})

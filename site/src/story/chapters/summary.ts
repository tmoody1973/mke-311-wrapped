import type { Neighborhood } from '../../data/types.ts'
import { formatDateRange, formatNumber, t as tr } from '../../i18n/i18n.ts'
import { routeFor, type Lang } from '../../router.ts'
import { trackShare } from '../../share/analytics.ts'
import { shareNeighborhood } from '../../share/share.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'
import { wedgeSvg } from '../wedge.ts'

const SHARE_FORMAT = 'story' // the tall image: what Instagram and WhatsApp stories take, and fine in a chat

/** The citywide card has no image of its own: it shares the link. */
async function shareCityLink(lang: Lang, text: string): Promise<'shared' | 'copied'> {
  const url = new URL(routeFor(lang, null), location.origin).href
  let result: 'shared' | 'copied' = 'copied'
  if (navigator.share) {
    await navigator.share({ title: document.title, text, url })
    result = 'shared'
  } else await navigator.clipboard.writeText(url)
  trackShare('link', lang)
  return result
}

async function onShare(hood: Neighborhood | undefined, lang: Lang, t: typeof tr, status: HTMLElement): Promise<void> {
  status.textContent = ''
  try {
    const result = hood
      ? await shareNeighborhood(hood.slug, lang, SHARE_FORMAT, {
          navigator, fetch: (u) => fetch(u), text: t('summary.shareText', { name: hood.name, cheese: t(`cheese.${hood.cheese.type}`) }),
        })
      : await shareCityLink(lang, t('summary.shareCityText'))
    status.textContent = t(`share.done.${result}`)
  } catch (err) {
    if ((err as DOMException).name === 'AbortError') return // the visitor closed the share sheet
    console.error('Share failed', err)
    status.textContent = t('share.failed')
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
    share.addEventListener('click', () => void onShare(hood, lang, t, status))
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

import { formatDateRange, formatNumber } from '../i18n/i18n.ts'
import { horizonSvg } from './horizon.ts'
import type { Chapter } from './Story.ts'

// ponytail: three stand-in chapters so the shell has real content; the real chapters replace this file.

function el(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function stage(): HTMLElement {
  const s = el('div', 'card__stage')
  s.innerHTML = horizonSvg()
  return s
}

export const placeholderChapters: Chapter[] = [
  {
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
  },
  {
    id: 'city-total',
    render(card, { city, t }) {
      card.dataset.surface = 'gold'
      const copy = el('div', 'card__copy')
      copy.append(
        el('p', 'number kinetic', formatNumber(city.total)),
        el('h2', 'lede', t('placeholder.total.lede')),
        el('p', 'note', t('timeline.note')),
      )
      card.append(copy)
    },
  },
  {
    id: 'pick-hood',
    render(card, { city, t }) {
      card.dataset.surface = 'cream'
      const copy = el('div', 'card__copy')
      copy.append(
        el('h2', 'display kinetic', t('placeholder.hood.heading')),
        el(
          'p',
          'lede',
          t('placeholder.hood.lede', {
            hoods: formatNumber(city.neighborhoods.length),
            cheeses: formatNumber(Object.keys(city.cheeseCounts).length),
          }),
        ),
        el('p', 'note', t('placeholder.hood.note')),
      )
      card.append(copy, stage())
    },
  },
]

import { formatDateRange, formatNumber } from '../../i18n/i18n.ts'
import { el, longestWord, stage } from '../dom.ts'
import type { Chapter } from '../Story.ts'

/** The poster headline: one word per line; the first number is the huge blue "311", the second the red year. */
function posterHeading(text: string): HTMLHeadingElement {
  const h1 = el('h1', 'display title__heading kinetic')
  h1.style.setProperty('--chars', String(longestWord(text.replace(/\d+/g, ''))))
  let numbers = 0
  for (const word of text.split(/\s+/)) {
    const num = /^\d+$/.test(word) ? ++numbers : 0
    h1.append(el('span', num === 1 ? 'title__word title__word--big' : num ? 'title__word title__word--year' : 'title__word', word), ' ')
  }
  return h1
}

export const titleChapter = (): Chapter => ({
  id: 'title',
  render(card, { city, t }) {
    card.dataset.surface = 'paper'
    card.classList.add('card--title')
    const sun = el('div', 'title__sun')
    sun.setAttribute('aria-hidden', 'true')
    const copy = el('div', 'card__copy')
    copy.append(
      el('p', 'tape', t('title.tape')),
      posterHeading(t('title.heading')),
      el('p', 'lede title__period', t('title.period', { range: formatDateRange(city.period.start, city.period.end) })),
    )
    const sticker = el('p', 'sticker title__sticker')
    sticker.append(el('span', 'title__sticker-num', formatNumber(city.total)), el('span', 'title__sticker-label', t('title.requests')))
    const s = stage('card__stage--title')
    s.append(sticker)
    card.append(sun, copy, s)
  },
})

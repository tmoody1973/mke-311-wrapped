import { formatNumber } from '../../i18n/i18n.ts'
import { el } from '../dom.ts'
import type { Chapter } from '../Story.ts'

const PREFIX = /^INFO ONLY:\s*/i

/** i18n key for an INFO ONLY title: "INFO ONLY: Leaf Disposal Info Request" -> "question.leaf-disposal-info-request". */
export const questionKey = (title: string): string =>
  `question.${title.replace(PREFIX, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`

export const questionsChapter = (): Chapter => ({
  id: 'questions',
  render(card, { city, t }) {
    card.dataset.surface = 'ink'
    const list = el('ol', 'questions')
    for (const q of city.infoOnlyTop.slice(0, 5)) {
      const key = questionKey(q.title)
      const asked = t(key)
      const li = el('li', '')
      // A title we have no phrasing for (new data) shows the city's own wording instead of a key.
      li.append(el('span', 'questions__count', t('questions.count', { count: formatNumber(q.count) })),
        el('span', 'questions__q', asked === key ? q.title.replace(PREFIX, '') : asked))
      list.append(li)
    }
    const intro = el('div', 'questions__intro')
    intro.append(
      el('h2', 'display kinetic', t('questions.heading')),
      el('p', 'lede', t('questions.lede', { count: formatNumber(city.excluded.infoOnly) })),
    )
    const copy = el('div', 'card__copy card__copy--split')
    copy.append(intro, list)
    card.append(copy)
  },
})

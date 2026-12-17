import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import type { City, Neighborhood } from '../../src/data/types.ts'
import { setLang, t } from '../../src/i18n/i18n.ts'
import { chaptersFor } from '../../src/story/chapters/index.ts'
import { requestLabel } from '../../src/story/dom.ts'
import { topRequestsChapter } from '../../src/story/chapters/topRequests.ts'
import type { Chapter, StoryContext } from '../../src/story/Story.ts'
import { FakeNode, installFakeDom } from './fakeDom.ts'

beforeAll(() => { installFakeDom(); setLang('en') })

const read = <T>(p: string) => JSON.parse(readFileSync(new URL(`../../public/data/${p}`, import.meta.url), 'utf8')) as T
const city = read<City>('city.json')
const hoods = {
  va: read<Neighborhood>('neighborhoods/veterans-affairs.json'),
  park: read<Neighborhood>('neighborhoods/brown-deer-park.json'),
  bay: read<Neighborhood>('neighborhoods/bay-view.json'),
}

const render = (chapter: Chapter): FakeNode => {
  const card = new FakeNode('section')
  chapter.render(card as unknown as HTMLElement, { city, hood: undefined, lang: 'en', t } as unknown as StoryContext)
  return card
}
const chapter = (hood: Neighborhood, id: string) => chaptersFor(hood).find((c) => c.id === id)!

test('a small neighborhood gets a sentence list, no table, no departments', () => {
  const card = render(topRequestsChapter(hoods.va))
  expect(card.find('table')).toHaveLength(0)
  expect(card.find('li').map((li) => li.textContent)).toEqual(['4 potholes', '1 damaged garbage cart', '1 street light out'])
  expect(card.textContent).toContain('Veterans Affairs made 6 requests this year:')
  expect(card.textContent).not.toContain('Who picked up')
})

test('a neighborhood with no requests says so, with no NaN or percent', () => {
  const card = render(topRequestsChapter(hoods.park))
  expect(card.textContent).toContain(t('top.none', { name: hoods.park.name }))
  expect(card.textContent).not.toMatch(/NaN|%/)
  expect(card.find('table')).toHaveLength(0)
})

test('a big neighborhood gets the table, a computed takeaway, and no departments', () => {
  const card = render(chapter(hoods.bay, 'top-requests'))
  expect(card.find('table')).toHaveLength(1)
  expect(card.find('tbody')[0].find('tr')).toHaveLength(5)
  expect(card.textContent).toMatch(/was No\. 1 here: 14\.7% of Bay View's requests\./)
  expect(card.textContent).not.toContain('Who picked up')
})

test('a non-residential place skips top-requests and cheese, and says it is a short story', () => {
  const ids = chaptersFor(hoods.va).map((c) => c.id)
  expect(ids).not.toContain('top-requests')
  expect(ids).not.toContain('cheese')
  expect(ids).toContain('summary')
  expect(render(chapter(hoods.va, 'your-hood')).textContent).toContain('Few people live here, so this is a short one.')
})

test('share line: under 0.5% says less than 1%, otherwise the percent', () => {
  expect(render(chapter(hoods.va, 'your-hood')).textContent).toContain('Less than 1% of every request in the city.')
  expect(render(chapter(hoods.va, 'your-hood')).textContent).not.toContain('0%')
  expect(render(chapter(hoods.bay, 'your-hood')).textContent).toContain("That's 4.4% of every request in the city.")
})

test('request labels: short label, Spanish label, and title when the label is empty', () => {
  const type = { title: 'Raw Long Title', label: 'Short', labelEs: 'Corto' }
  expect(requestLabel(type, 'en')).toBe('Short')
  expect(requestLabel(type, 'es')).toBe('Corto')
  expect(requestLabel({ ...type, label: '' }, 'en')).toBe('Raw Long Title')
  expect(requestLabel({ ...type, labelEs: '' }, 'es')).toBe('Raw Long Title')
})

test('top table uses the short label, and a blank label never leaves a blank row', () => {
  expect(render(chapter(hoods.bay, 'top-requests')).textContent).toContain('Brush pickup was No. 1 here')
  const blank = { ...city, requestTypes: city.requestTypes.map((r) => ({ ...r, label: '' })) }
  const card = new FakeNode('section')
  topRequestsChapter(hoods.bay).render(card as unknown as HTMLElement, { city: blank, hood: undefined, lang: 'en', t } as unknown as StoryContext)
  expect(card.textContent).toContain('Brush Pickup Request, Less than 2 Cubic Yards, April-November was No. 1 here')
})

test('story order: city top follows the citywide card', () => {
  expect(chaptersFor(undefined).map((c) => c.id)).toEqual(['title', 'citywide', 'city-top', 'questions', 'pick', 'summary'])
  expect(chaptersFor(hoods.bay).map((c) => c.id)).toEqual(
    ['title', 'citywide', 'city-top', 'questions', 'pick', 'your-hood', 'top-requests', 'cheese', 'summary'])
})

test('city top: table of five and a takeaway naming the leader', () => {
  const card = render(chaptersFor(undefined).find((c) => c.id === 'city-top')!)
  expect(card.find('tbody')[0].find('tr')).toHaveLength(5)
  expect(card.textContent).toContain('What Milwaukee asked for most')
  expect(card.textContent).toContain(`Potholes led the city: ${city.topRequests[0].count.toLocaleString('en-US')} requests.`)
})

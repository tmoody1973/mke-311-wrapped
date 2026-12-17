import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import type { City, Neighborhood } from '../../src/data/types.ts'
import { setLang, t } from '../../src/i18n/i18n.ts'
import { chaptersFor } from '../../src/story/chapters/index.ts'
import { requestLabel } from '../../src/story/dom.ts'
import { topRequestsChapter } from '../../src/story/chapters/topRequests.ts'
import { worldSeriesChapter } from '../../src/story/chapters/worldSeries.ts'
import { awardsChapter } from '../../src/story/chapters/awards.ts'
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
const chapter = (hood: Neighborhood, id: string) => chaptersFor(hood, city).find((c) => c.id === id)!

test('a small neighborhood gets a sentence list, no table, no departments', () => {
  const card = render(topRequestsChapter(hoods.va))
  expect(card.find('table')).toHaveLength(0)
  const items = card.find('li').map((li) => li.textContent)
  expect(items).toEqual(['Potholes: 4', 'Damaged garbage cart: 1', 'Street light out: 1'])
  expect(card.textContent).toContain('Veterans Affairs made 6 requests this year. The most common:')
  expect(card.textContent).not.toContain('Who picked up')
})

test('small-neighborhood items keep label capitalization (no lowercasing)', () => {
  const marquette = read<Neighborhood>('neighborhoods/marquette.json')
  const items = render(topRequestsChapter(marquette)).find('li').map((li) => li.textContent)
  expect(items.length).toBeGreaterThan(0)
  for (const i of items) expect(i).toMatch(/^[A-Z0-9].*: \d+$/)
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
  const ids = chaptersFor(hoods.va, city).map((c) => c.id)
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

test('share line is skipped when a neighborhood has no requests', () => {
  const card = render(chapter(hoods.park, 'your-hood')).textContent
  expect(card).not.toContain('of every request in the city')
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
  expect(chaptersFor(undefined, city).map((c) => c.id)).toEqual(['title', 'citywide', 'city-top', 'questions', 'world-series', 'awards', 'pick', 'summary'])
  expect(chaptersFor(hoods.bay, city).map((c) => c.id)).toEqual(
    ['title', 'citywide', 'city-top', 'questions', 'world-series', 'awards', 'pick', 'your-hood', 'top-requests', 'cheese', 'summary'])
})

test('city top: table of five and a takeaway naming the leader', () => {
  const card = render(chaptersFor(undefined, city).find((c) => c.id === 'city-top')!)
  expect(card.find('tbody')[0].find('tr')).toHaveLength(5)
  expect(card.textContent).toContain('What Milwaukee asked for most')
  expect(card.textContent).toContain(`Potholes led the city: ${city.topRequests[0].count.toLocaleString('en-US')} requests.`)
})

// ---- World Series and awards ----
const renderWith = (c: Chapter, over: Partial<City>): FakeNode => {
  const card = new FakeNode('section')
  c.render(card as unknown as HTMLElement, { city: { ...city, ...over }, hood: undefined, lang: 'en', t } as unknown as StoryContext)
  return card
}
const withClass = (n: FakeNode, cls: string) => n.all().filter((x) => x.className.split(' ').includes(cls))
const ws = (change: number) => ({ worldSeries: { ...city.worldSeries, change } })

test('world series: a drop says fewer with the percent; a rise says more', () => {
  const fewer = renderWith(worldSeriesChapter(), ws(-0.069))
  expect(fewer.textContent).toContain('6.9% fewer requests on World Series game days.')
  expect(fewer.textContent).toContain('The Brewers won the World Series. Did Milwaukee stop calling?')
  const more = renderWith(worldSeriesChapter(), ws(0.031))
  expect(more.textContent).toContain('3.1% more requests on World Series game days.')
  expect(more.textContent).not.toContain('fewer')
})

test('world series: two bars, labelled, with the per-day values printed beside them', () => {
  const card = renderWith(worldSeriesChapter(), {})
  const n = city.worldSeries.games.length
  const rows = withClass(card, 'wsbar')
  expect(rows).toHaveLength(2)
  expect(rows[0].textContent).toContain('Game days')
  expect(rows[0].textContent).toContain(String(Math.round(city.worldSeries.gameDays / n)))
  expect(rows[1].textContent).toContain('A typical day')
  expect(rows[1].textContent).toContain(String(Math.round(city.worldSeries.expected / n)))
  expect(card.textContent).toContain('requests a day')
  expect(card.textContent).toContain(`Just for fun: ${city.worldSeries.games.length} games is a small sample.`)
  expect(renderWith(worldSeriesChapter(), { worldSeries: { ...city.worldSeries, games: ['2026-10-23', '2026-10-24', '2026-10-26'] } }).textContent).toContain('Just for fun: 3 games is a small sample.')
  expect(card.textContent).toMatch(/Parade day, Oct 30, 2026: 363 requests, against 456 on a typical Friday\./)
})

test('awards: one tile per award, with the neighborhood and the line', () => {
  const card = renderWith(awardsChapter(), {})
  expect(withClass(card, 'award')).toHaveLength(3)
  expect(card.textContent).toContain('The Neighborhood Awards')
  expect(card.textContent).toContain('Most Artistic')
  expect(card.textContent).toContain('Bay View')
  expect(card.textContent).toContain('44 graffiti reports')
  expect(card.textContent).toContain('13 reports of parking on an unapproved surface')
  expect(card.textContent).toContain('11 rat reports')
  expect(card.textContent).toContain('Just for fun. Counts of requests, residential neighborhoods only.')
  expect(withClass(renderWith(awardsChapter(), { awards: city.awards.slice(0, 2) }), 'award')).toHaveLength(2)
})

test('story order: world series then awards after questions, awards omitted when empty', () => {
  const ids = chaptersFor(hoods.bay, city).map((c) => c.id)
  expect(ids.slice(ids.indexOf('questions'), ids.indexOf('questions') + 3)).toEqual(['questions', 'world-series', 'awards'])
  expect(chaptersFor(undefined, city).map((c) => c.id)).toContain('awards')
  expect(chaptersFor(undefined, { ...city, awards: [] }).map((c) => c.id)).not.toContain('awards')
})

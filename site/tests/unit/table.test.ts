import { beforeAll, expect, test } from 'vitest'
import { rankedTable } from '../../src/story/table.ts'
import { FakeNode, installFakeDom } from './fakeDom.ts'

beforeAll(installFakeDom)

const rows = [4288, 4127, 3855, 2979, 2804].map((count, i) => ({ label: `Type ${i + 1}`, count }))
const table = () => rankedTable(rows, { caption: 'Top five' }) as unknown as FakeNode

test('a real table with a caption and one body row per request', () => {
  const t = table()
  expect(t.tagName).toBe('TABLE')
  expect(t.find('caption')[0].textContent).toBe('Top five')
  const body = t.find('tbody')[0]
  expect(body.find('tr')).toHaveLength(5)
  expect(body.find('tr').map((tr) => tr.find('td')[0].textContent)).toEqual(['1', '2', '3', '4', '5'])
})

test('the count and its bar share one cell', () => {
  const first = table().find('tbody')[0].find('tr')[0]
  const cell = first.find('td').at(-1)!
  expect(cell.textContent).toBe('4,288')
  expect(cell.all().some((n) => n.className.includes('rtable__bar'))).toBe(true)
  expect(first.textContent).toContain('Type 1')
})

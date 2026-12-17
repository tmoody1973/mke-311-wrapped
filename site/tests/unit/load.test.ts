import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { loadCity, loadDots, loadMap, loadNeighborhood } from '../../src/data/load.ts'
import type { City, MapGeo, Neighborhood } from '../../src/data/types.ts'

const dir = new URL('../../public/data/', import.meta.url)
const readJson = <T>(p: string): T => JSON.parse(readFileSync(new URL(p, dir), 'utf8'))

afterEach(() => vi.unstubAllGlobals())

test('real neighborhood file matches the Neighborhood shape', () => {
  const first = readdirSync(new URL('neighborhoods/', dir)).sort()[0]
  const n = readJson<Neighborhood>(`neighborhoods/${first}`)
  const city = readJson<City>('city.json')
  expect(n.slug).toBe(first.replace('.json', ''))
  expect(typeof n.requests).toBe('number')
  expect(n.per1k === null || typeof n.per1k === 'number').toBe(true)
  expect(n.busiestMonth === null || /^\d{4}-\d{2}$/.test(n.busiestMonth)).toBe(true)
  expect(n.topRequests.every((r) => city.requestTypes[r.t] !== undefined)).toBe(true)
  expect(n.cheese.shape).toHaveProperty('holes')
  expect(Object.keys(n.categoryCounts)).toHaveLength(6)
  expect(n.dots.length).toBeGreaterThan(0)
  expect(Object.keys(n.dots[0]).sort()).toEqual(['b', 'm', 't', 'x', 'y'])
})

test('real city and map files have the contract fields', () => {
  const city = readJson<City>('city.json')
  expect(city.timeline.reason).toBe('publishing_change')
  expect(Object.keys(city.excluded).sort()).toEqual(['infoOnly', 'internalTransfer', 'nullAddress', 'unlocated'])
  expect(typeof city.matchRate).toBe('number')
  const map = readJson<MapGeo>('map.json')
  expect(map.bounds.slice(0, 2)).toEqual([0, 0])
  expect(map.origin).toHaveLength(2)
})

test('loaders fetch from BASE_URL/data and parse', async () => {
  const fetchMock = vi.fn(async (u: string) => {
    const rel = u.replace(`${import.meta.env.BASE_URL}data/`, '')
    return { ok: true, status: 200, json: async () => readJson(rel), arrayBuffer: async () => new Uint8Array(readFileSync(new URL(rel, dir))).buffer }
  })
  vi.stubGlobal('fetch', fetchMock)
  expect((await loadCity()).total).toBeGreaterThan(0)
  expect((await loadMap()).neighborhoods.length).toBeGreaterThan(0)
  const slug = readdirSync(new URL('neighborhoods/', dir))[0].replace('.json', '')
  expect((await loadNeighborhood(slug)).slug).toBe(slug)
  const dv = await loadDots()
  expect(dv.byteLength % 6).toBe(0)
  expect(dv.byteLength).toBeGreaterThan(0)
})

test('non-OK response throws with url and status', async () => {
  vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }))
  await expect(loadCity()).rejects.toThrow(/data\/city\.json.*404/)
})

test('bad slug is rejected without fetching', async () => {
  const f = vi.fn()
  vi.stubGlobal('fetch', f)
  await expect(loadNeighborhood('../x')).rejects.toThrow(/slug/)
  expect(f).not.toHaveBeenCalled()
})

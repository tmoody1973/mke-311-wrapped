import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import type { MapGeo } from '../../src/data/types.ts'
import { findNeighborhood, locate, utm16n } from '../../src/locate/locate.ts'

// Reference values from pyproj (EPSG:4326 -> EPSG:32616).
const BAY_VIEW: [number, number] = [-87.8988, 42.9886] // Humboldt & KK
const CITY_HALL: [number, number] = [-87.9097, 43.0416]
const CHICAGO: [number, number] = [-87.6298, 41.8781]

// A 400 m square neighborhood centered on the Bay View point, in a frame with the real origin.
const ORIGIN: [number, number] = [412775, 4752343]
const [bx, by] = [426726.535 - ORIGIN[0], 4759940.739 - ORIGIN[1]]
const fixture: MapGeo = {
  origin: ORIGIN,
  bounds: [0, 0, 17002, 30753],
  neighborhoods: [
    { slug: 'elsewhere', rings: [[[0, 0], [100, 0], [100, 100], [0, 100]]] },
    { slug: 'fixture-hood', rings: [[[bx - 200, by - 200], [bx + 200, by - 200], [bx + 200, by + 200], [bx - 200, by + 200]]] },
  ],
  water: [],
  streets: [],
}

type GetPosition = typeof navigator.geolocation.getCurrentPosition
const at = ([lon, lat]: [number, number]): GetPosition =>
  (ok) => ok({ coords: { longitude: lon, latitude: lat } } as GeolocationPosition)
const fails = (code: number): GetPosition => (_ok, err) => err?.({ code } as GeolocationPositionError)

afterEach(() => vi.useRealTimers())

test('utm16n matches pyproj to within a meter', () => {
  const [e1, n1] = utm16n(BAY_VIEW)
  expect(e1).toBeCloseTo(426726.535, 0)
  expect(n1).toBeCloseTo(4759940.739, 0)
  const [e2, n2] = utm16n(CITY_HALL)
  expect(Math.abs(e2 - 425901.676)).toBeLessThan(1)
  expect(Math.abs(n2 - 4765835.930)).toBeLessThan(1)
  const [e3, n3] = utm16n(CHICAGO)
  expect(Math.abs(e3 - 447741.917)).toBeLessThan(1)
  expect(Math.abs(n3 - 4636433.684)).toBeLessThan(1)
})

test('findNeighborhood: the fixture point, a miss, and Chicago', () => {
  expect(findNeighborhood(BAY_VIEW, fixture)).toBe('fixture-hood')
  expect(findNeighborhood(CITY_HALL, fixture)).toBeNull()
  expect(findNeighborhood(CHICAGO, fixture)).toBeNull()
})

test('findNeighborhood on the real map: Humboldt & KK is Bay View', () => {
  const geo = JSON.parse(readFileSync(new URL('../../public/data/map.json', import.meta.url), 'utf8')) as MapGeo
  expect(findNeighborhood(BAY_VIEW, geo)).toBe('bay-view')
  expect(findNeighborhood(CHICAGO, geo)).toBeNull()
})

test('locate: a point in the fixture hood gives its slug', async () => {
  await expect(locate(fixture, at(BAY_VIEW))).resolves.toEqual({ slug: 'fixture-hood' })
})

test('locate: Chicago is outside', async () => {
  await expect(locate(fixture, at(CHICAGO))).resolves.toEqual({ error: 'outside' })
})

test('locate: permission denied', async () => {
  await expect(locate(fixture, fails(1))).resolves.toEqual({ error: 'denied' })
})

test('locate: the browser times out or cannot find a position', async () => {
  await expect(locate(fixture, fails(3))).resolves.toEqual({ error: 'timeout' })
  await expect(locate(fixture, fails(2))).resolves.toEqual({ error: 'timeout' })
})

test('locate: no answer at all for 10 s is a timeout', async () => {
  vi.useFakeTimers()
  const never: GetPosition = () => {}
  const result = locate(fixture, never)
  await vi.advanceTimersByTimeAsync(9_999)
  let settled = false
  void result.then(() => (settled = true))
  await Promise.resolve()
  expect(settled).toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  await expect(result).resolves.toEqual({ error: 'timeout' })
})

test('locate: asks the browser with a 10 s timeout', async () => {
  const spy = vi.fn<GetPosition>((ok) => ok({ coords: { longitude: BAY_VIEW[0], latitude: BAY_VIEW[1] } } as GeolocationPosition))
  await locate(fixture, spy)
  expect(spy.mock.calls[0][2]).toMatchObject({ timeout: 10_000 })
})

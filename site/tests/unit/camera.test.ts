import { Box3, PerspectiveCamera, Vector3 } from 'three'
import { expect, test, vi } from 'vitest'
import { cityFraming, fitPosition } from '../../src/map/camera.ts'
import { DOWNTOWN_HOODS, downtownRect } from '../../src/map/geometry.ts'

const city = new Box3(new Vector3(-8, 0, -15), new Vector3(8, 0.1, 15))
const downtown = new Box3(new Vector3(0, 0, -2), new Vector3(3, 1, 2))
const cam = (aspect: number) => new PerspectiveCamera(35, aspect, 0.1, 400)

test('landscape citywide framing is the whole city, as before', () => {
  const c = cam(1440 / 900)
  const target = city.getCenter(new Vector3()).setY(0)
  const { pos, target: t } = cityFraming(c, city, downtown, false)
  expect(t.distanceTo(target)).toBeLessThan(1e-9)
  expect(pos.distanceTo(fitPosition(c, city, target, 0.94))).toBeLessThan(1e-9)
})

test.each([390 / 844, 390 / 332])('phone citywide framing (aspect %f) looks at downtown from much closer than the whole city', (aspect) => {
  const p = cam(aspect)
  const centre = city.getCenter(new Vector3()).setY(0)
  const whole = fitPosition(p, city, centre, 0.94).distanceTo(centre)
  const { pos, target } = cityFraming(p, city, downtown, true)
  expect(Math.hypot(target.x - 1.5, target.z)).toBeLessThan(0.5)
  expect(pos.distanceTo(target)).toBeLessThan(whole * 0.5)
})

test('phone without a downtown box falls back to the whole city', () => {
  const p = cam(390 / 844)
  const c = city.getCenter(new Vector3()).setY(0)
  expect(cityFraming(p, city, null, true).pos.distanceTo(fitPosition(p, city, c, 0.94))).toBeLessThan(1e-9)
})

test('downtownRect: scene-space box around the named neighborhoods, null if none exist', () => {
  const b: [number, number, number, number] = [0, 0, 2000, 4000]
  const hoods = [{ slug: DOWNTOWN_HOODS[0], rings: [[[1000, 2000], [1500, 2500], [1000, 2500]] as [number, number][]] }]
  expect(downtownRect(hoods, b)).toEqual([0, -0.5, 0.5, -0])
  expect(downtownRect([{ slug: 'nowhere', rings: [] }], b)).toBeNull()
})

test('every DOWNTOWN_HOODS slug exists in the real map.json, and a missing one is reported', async () => {
  const { readFileSync } = await import('node:fs')
  const geo = JSON.parse(readFileSync('public/data/map.json', 'utf8'))
  const slugs = geo.neighborhoods.map((n: { slug: string }) => n.slug)
  for (const s of DOWNTOWN_HOODS) expect(slugs).toContain(s)
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
  downtownRect(geo.neighborhoods.filter((n: { slug: string }) => n.slug !== DOWNTOWN_HOODS[0]), geo.bounds)
  expect(spy).toHaveBeenCalledWith(expect.stringContaining(DOWNTOWN_HOODS[0]))
  spy.mockRestore()
})

test('desktop 1440x900: the city fills the frame and every neighborhood centroid is on screen', async () => {
  const { readFileSync } = await import('node:fs')
  const { hoodsRect, toScene } = await import('../../src/map/geometry.ts')
  const geo = JSON.parse(readFileSync('public/data/map.json', 'utf8'))
  const r = hoodsRect(geo.neighborhoods, geo.bounds)!
  const box = new Box3(new Vector3(r[0], 0, r[1]), new Vector3(r[2], 0.02, r[3]))
  const c = cam(1440 / 900)
  const pts = geo.neighborhoods.flatMap((n: { rings: [number, number][][] }) => n.rings.flat()).map(([x, y]: [number, number]) => {
    const [sx, sz] = toScene(x, y, geo.bounds)
    return new Vector3(sx, 0, sz)
  })
  const { pos, target } = cityFraming(c, box, null, false, pts)
  c.position.copy(pos)
  c.lookAt(target)
  c.updateMatrixWorld()
  const ndc = (x: number, y: number) => {
    const [sx, sz] = toScene(x, y, geo.bounds)
    return new Vector3(sx, 0, sz).project(c)
  }
  const all = geo.neighborhoods.flatMap((n: { rings: [number, number][][] }) => n.rings.flat()).map(([x, y]: [number, number]) => ndc(x, y))
  const span = (k: 'x' | 'y') => (Math.max(...all.map((p: Vector3) => p[k])) - Math.min(...all.map((p: Vector3) => p[k]))) / 2
  expect(Math.max(span('x'), span('y'))).toBeGreaterThanOrEqual(0.85)
  for (const n of geo.neighborhoods) {
    const pts = n.rings.flat() as [number, number][]
    const p = ndc(pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length)
    expect(Math.abs(p.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(p.y)).toBeLessThanOrEqual(1)
  }
})

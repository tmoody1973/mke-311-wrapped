import { Color, type Mesh } from 'three'
import { expect, test } from 'vitest'
import { BuildingLayer } from '../../src/map/buildingLayer.ts'
import { buildingGeometry, decodeBuildings, type Tones } from '../../src/map/buildings.ts'

const bounds: [number, number, number, number] = [0, 0, 17002, 30753]
const Q = 65535
const tones: Tones = { roof: new Color(1, 1, 1), lit: new Color(0.9, 0.9, 0.9), side: new Color(0.6, 0.6, 0.6), shade: new Color(0.3, 0.3, 0.3) }

/** Mirrors pipeline/buildings.py encode_buildings. */
function encode(buildings: { h: number; hood: number; ring: [number, number][] }[]): DataView {
  const parts: number[][] = buildings.map(({ h, hood, ring }) => {
    const q = ring.map(([x, y]) => [Math.round((x / bounds[2]) * Q), Math.round((y / bounds[3]) * Q)])
    return [Math.round(h * 10), hood, q.length, q[0][0], q[0][1], ...q.slice(1).flatMap((p, k) => [p[0] - q[k][0], p[1] - q[k][1]])]
  })
  const view = new DataView(new ArrayBuffer(parts.reduce((n, p) => n + p.length * 2, 0)))
  let o = 0
  for (const p of parts) {
    p.forEach((v, k) => (k < 5 ? view.setUint16(o + k * 2, v, true) : view.setInt16(o + k * 2, v, true)))
    o += p.length * 2
  }
  return view
}

const square = (x: number, y: number, w: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + w], [x, y + w]]

test('decodeBuildings round-trips height, hood and ring within quantization error', () => {
  const ring: [number, number][] = [[1000, 2000], [1040.3, 2000], [1040.3, 2031.7], [1012, 2050]]
  const b = decodeBuildings(encode([{ h: 52.4, hood: 7, ring }, { h: 6, hood: 9, ring: square(16000, 30000, 12) }]), bounds)
  expect(b.count).toBe(2)
  expect(Array.from(b.height)).toEqual([expect.closeTo(52.4, 3), 6])
  expect(Array.from(b.hood)).toEqual([7, 9])
  expect(Array.from(b.start)).toEqual([0, 4, 8])
  ring.forEach(([x, y], k) => {
    expect(Math.abs(b.xy[k * 2] - x)).toBeLessThan(0.5)
    expect(Math.abs(b.xy[k * 2 + 1] - y)).toBeLessThan(0.5)
  })
})

test('decodeBuildings rejects a truncated file', () => {
  const v = encode([{ h: 6, hood: 0, ring: square(100, 100, 10) }])
  expect(() => decodeBuildings(new DataView(v.buffer, 0, v.byteLength - 2), bounds)).toThrow(/truncated/)
})

test('buildingGeometry: roof faces up, one quad per wall, ranges per neighborhood', () => {
  const b = decodeBuildings(encode([
    { h: 10, hood: 3, ring: square(100, 100, 20).reverse() }, // clockwise input is fixed
    { h: 20, hood: 3, ring: square(200, 100, 20) },
    { h: 30, hood: 5, ring: square(300, 100, 20) },
  ]), bounds)
  const { geometry, hoodRanges } = buildingGeometry(b, bounds, tones)
  const idx = geometry.index!.array
  expect(idx.length).toBe(3 * 3 * (2 + 8)) // 3 squares x (2 roof triangles + 4 walls x 2) x 3 indices
  expect(hoodRanges.get(3)).toEqual([0, 60])
  expect(hoodRanges.get(5)).toEqual([60, 30])
  const pos = geometry.getAttribute('position')
  const up = (t: number) => { // y of the normal of triangle t
    const [a, c, d] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
    const ex = pos.getX(c) - pos.getX(a); const ez = pos.getZ(c) - pos.getZ(a)
    const fx = pos.getX(d) - pos.getX(a); const fz = pos.getZ(d) - pos.getZ(a)
    return ez * fx - ex * fz
  }
  expect(up(0)).toBeGreaterThan(0)
  expect(up(1)).toBeGreaterThan(0)
  expect(pos.getY(idx[0])).toBeCloseTo(0.01) // 10 m = 0.01 km
})

const flush = () => new Promise((r) => setTimeout(r, 0))

test('BuildingLayer frees the neighborhood mesh on show(null) and hides its skyline copies meanwhile', async () => {
  const files: Record<string, DataView> = {
    city: encode([{ h: 40, hood: 0, ring: square(0, 0, 50) }, { h: 40, hood: 1, ring: square(100, 0, 50) }]),
    'bay-view': encode([{ h: 6, hood: 1, ring: square(100, 0, 10) }, { h: 6, hood: 1, ring: square(120, 0, 10) }]),
  }
  const layer = new BuildingLayer(bounds, tones, async (name) => files[name])
  await layer.loadSkyline()
  const skyline = layer.group.getObjectByName('skyline') as Mesh
  expect(skyline.geometry.groups).toEqual([{ start: 0, count: 60, materialIndex: 0 }])

  await layer.show('bay-view', 1)
  const hood = layer.group.getObjectByName('hood-buildings') as Mesh
  expect(hood).toBeTruthy()
  expect(skyline.geometry.groups.map((g) => g.materialIndex)).toEqual([0, 1, 0]) // hood 1's range hidden
  let freed = 0
  hood.geometry.addEventListener('dispose', () => freed++)
  ;(hood.material as Mesh['material'] & { addEventListener: Mesh['addEventListener'] }).addEventListener('dispose', () => freed++)

  await layer.show(null, -1)
  expect(freed).toBe(2) // geometry and material
  expect(layer.group.getObjectByName('hood-buildings')).toBeUndefined()
  expect(skyline.geometry.groups).toEqual([{ start: 0, count: 60, materialIndex: 0 }])
})

test('BuildingLayer drops a neighborhood that finishes loading after the view moved on', async () => {
  let release: (v: DataView) => void = () => {}
  const layer = new BuildingLayer(bounds, tones, (name) =>
    name === 'slow' ? new Promise((r) => (release = r)) : Promise.resolve(encode([{ h: 6, hood: 0, ring: square(0, 0, 10) }])))
  const pending = layer.show('slow', 0)
  await layer.show(null, -1)
  release(encode([{ h: 6, hood: 0, ring: square(0, 0, 10) }]))
  await pending
  await flush()
  expect(layer.group.children).toHaveLength(0)
})

test('BuildingLayer loads a neighborhood once when asked again (a resize re-frames the same view)', async () => {
  const loads: string[] = []
  const layer = new BuildingLayer(bounds, tones, async (name) => {
    loads.push(name)
    return encode([{ h: 6, hood: 0, ring: square(0, 0, 10) }])
  })
  await Promise.all([layer.show('a', 0), layer.show('a', 0)])
  await layer.show('a', 0)
  expect(loads).toEqual(['a'])
  await layer.show(null, -1)
  await layer.show('a', 0)
  expect(loads).toEqual(['a', 'a'])
})

test('BuildingLayer still frees the shown neighborhood on show(null) after another one failed to load', async () => {
  const layer = new BuildingLayer(bounds, tones, async (name) => {
    if (name === 'broken') throw new Error('404')
    return encode([{ h: 6, hood: 0, ring: square(0, 0, 10) }])
  })
  await layer.show('a', 0)
  await expect(layer.show('broken', 1)).rejects.toThrow('404')
  expect(layer.group.getObjectByName('hood-buildings')).toBeTruthy() // the old one stays until something replaces it
  await layer.show(null, -1)
  expect(layer.group.getObjectByName('hood-buildings')).toBeUndefined()
})

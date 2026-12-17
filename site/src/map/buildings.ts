// Building masses: decoding buildings/*.bin and turning them into one merged, flat-shaded mesh.
// File layout (written by pipeline/buildings.py; see data/types.ts): per building, little-endian,
//   uint16 height (decimeters), uint16 hood (index into MapGeo.neighborhoods), uint16 vertex count n,
//   uint16 x0, uint16 y0 (quantized across MapGeo.bounds like dots.bin), then n-1 x int16 (dx, dy) steps.
// The ring is closed implicitly (the first vertex is not repeated).
import { BufferAttribute, BufferGeometry, type Color, ShapeUtils, Vector2 } from 'three'
import { METERS_PER_UNIT, toScene, type Bounds } from './geometry.ts'

const Q = 65535
const HEAD = 10

export interface Buildings {
  count: number
  height: Float32Array // meters
  hood: Uint16Array
  /** Building i's vertices are xy[2 * start[i] .. 2 * start[i + 1]). */
  start: Uint32Array
  xy: Float32Array // local meters
}

export function decodeBuildings(view: DataView, bounds: Bounds): Buildings {
  let count = 0
  let verts = 0
  for (let o = 0; o + HEAD <= view.byteLength; count++) {
    const n = view.getUint16(o + 4, true)
    if (n < 1) throw new Error('Map: corrupt buildings file (empty ring)')
    verts += n
    o += HEAD + 4 * (n - 1)
    if (o > view.byteLength) throw new Error('Map: corrupt buildings file (truncated)')
  }
  const out: Buildings = {
    count, height: new Float32Array(count), hood: new Uint16Array(count),
    start: new Uint32Array(count + 1), xy: new Float32Array(verts * 2),
  }
  const [minX, minY, maxX, maxY] = bounds
  const sx = (maxX - minX) / Q
  const sy = (maxY - minY) / Q
  let o = 0
  let v = 0
  for (let i = 0; i < count; i++) {
    out.height[i] = view.getUint16(o, true) / 10
    out.hood[i] = view.getUint16(o + 2, true)
    const n = view.getUint16(o + 4, true)
    let qx = view.getUint16(o + 6, true)
    let qy = view.getUint16(o + 8, true)
    out.start[i] = v
    for (let k = 0; k < n; k++, v++) {
      if (k > 0) {
        qx += view.getInt16(o + HEAD + (k - 1) * 4, true)
        qy += view.getInt16(o + HEAD + (k - 1) * 4 + 2, true)
      }
      out.xy[v * 2] = minX + qx * sx
      out.xy[v * 2 + 1] = minY + qy * sy
    }
    o += HEAD + 4 * (n - 1)
  }
  out.start[count] = v
  return out
}

/** Flat print tones: roofs, and walls facing toward, across and away from the sun. */
export interface Tones { roof: Color; lit: Color; side: Color; shade: Color }

// Toward the sun in (east, north): low in the west-southwest. The camera looks from the south, so the
// walls it sees split into a light west face, a mid south face and a dark east face.
const SUN = new Vector2(-1, -0.25).normalize()

export interface BuildingMesh {
  geometry: BufferGeometry
  /** [first index, index count] of each neighborhood's buildings, for buildings sorted by hood. */
  hoodRanges: Map<number, [number, number]>
}

/**
 * One indexed geometry for every building: a roof (triangulated ring) and a quad per wall, with the
 * tone baked into vertex colors so an unlit material draws it in one call. Heights are true meters
 * (scene y = m / 1000); the caller exaggerates them with the mesh's scale.y.
 */
export function buildingGeometry(b: Buildings, bounds: Bounds, tones: Tones): BuildingMesh {
  const verts = b.start[b.count]
  const pos = new Float32Array(verts * 5 * 3) // n roof vertices + 4 per wall
  const col = new Uint8Array(verts * 5 * 3)
  const index: number[] = []
  const hoodRanges = new Map<number, [number, number]>()
  let v = 0
  const put = (x: number, y: number, z: number, c: Color) => {
    pos.set([x, y, z], v * 3)
    col.set([c.r * 255, c.g * 255, c.b * 255], v * 3)
    return v++
  }
  for (let i = 0; i < b.count; i++) {
    const ring: Vector2[] = []
    for (let k = b.start[i]; k < b.start[i + 1]; k++) ring.push(new Vector2(b.xy[k * 2], b.xy[k * 2 + 1]))
    if (ring.length < 3) continue
    if (ShapeUtils.isClockWise(ring)) ring.reverse() // counter-clockwise in (east, north): roofs face up
    const first = index.length
    const h = b.height[i] / METERS_PER_UNIT
    const scene = ring.map((p) => toScene(p.x, p.y, bounds))
    const roof = scene.map(([x, z]) => put(x, h, z, tones.roof))
    for (const [a, c, d] of ShapeUtils.triangulateShape(ring, [])) {
      const cross = (ring[c].x - ring[a].x) * (ring[d].y - ring[a].y) - (ring[c].y - ring[a].y) * (ring[d].x - ring[a].x)
      index.push(...(cross >= 0 ? [roof[a], roof[c], roof[d]] : [roof[a], roof[d], roof[c]]))
    }
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k]
      const q = ring[(k + 1) % ring.length]
      const out = new Vector2(q.y - p.y, p.x - q.x).normalize() // outward for a counter-clockwise ring
      const d = out.dot(SUN)
      const tone = d > 0.5 ? tones.lit : d > -0.5 ? tones.side : tones.shade
      const [ax, az] = scene[k]
      const [bx, bz] = scene[(k + 1) % ring.length]
      const a0 = put(ax, 0, az, tone)
      const b0 = put(bx, 0, bz, tone)
      const b1 = put(bx, h, bz, tone)
      const a1 = put(ax, h, az, tone)
      index.push(a0, b0, b1, a0, b1, a1)
    }
    const r = hoodRanges.get(b.hood[i])
    if (r) r[1] += index.length - first
    else hoodRanges.set(b.hood[i], [first, index.length - first])
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(pos.subarray(0, v * 3), 3))
  geometry.setAttribute('color', new BufferAttribute(col.subarray(0, v * 3), 3, true))
  geometry.setIndex(new BufferAttribute(new Uint32Array(index), 1))
  geometry.computeBoundingSphere()
  return { geometry, hoodRanges }
}

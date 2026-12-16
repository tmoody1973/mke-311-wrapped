// Flat cut faces of a cheese, and the holes punched into them.
// A hole is real geometry: the face is triangulated with a round opening (ShapeGeometry holes),
// and a hemisphere bowl (drawn from the inside) sits behind it, so its walls catch the light like
// a real eye. No CSG library: every face a hole lands on is flat, so a 2D shape with holes is enough.
import { BufferGeometry, Float32BufferAttribute, Matrix4, Path, Shape, ShapeGeometry, Vector2 } from 'three'
import type { CheeseTexture } from './params.ts'

/** A flat face: `outline` in the face's own plane (x, y), placed by `matrix` (+z = outward). */
export interface Face {
  outline: Vector2[]
  matrix: Matrix4
  band: number[] // rind band width along each outline edge (edge i runs from point i to i+1)
  holes: boolean // whether this face takes holes
  maxBowl?: (x: number, y: number) => number // deepest cavity that still stays inside the body here
}

export interface Hole { face: number; x: number; y: number; r: number; depth: number }

export const HOLE_SEGMENTS = 24 // the opening, the bowl rim and the plug share these vertices exactly
const MARGIN = 0.018 // paste left between two holes, or a hole and the rind
// fill = share of a face's paste the holes cover; cap = largest radius (one unit = about 10 cm)
const SIZING: Record<CheeseTexture, { fill: number; cap: number }> = {
  eyes: { fill: 0.42, cap: 0.24 },
  smooth: { fill: 0.09, cap: 0.075 },
  crumbly: { fill: 0.06, cap: 0.05 },
  curd: { fill: 0.07, cap: 0.045 },
}

const signedArea = (p: Vector2[]): number =>
  p.reduce((s, a, i) => s + a.cross(p[(i + 1) % p.length]), 0) / 2

/** Moves each edge of a convex polygon inward by its own width. Returns a counter-clockwise polygon. */
export function insetPolygon(poly: Vector2[], widths: number[]): Vector2[] {
  const ccw = signedArea(poly) > 0
  const p = ccw ? poly : [...poly].reverse()
  // reversing the points reverses the edges too: edge i becomes edge n-2-i (mod n)
  const w = ccw ? widths : p.map((_, i) => widths[(p.length * 2 - 2 - i) % p.length])
  const n = p.length
  const lines = p.map((a, i) => {
    const d = p[(i + 1) % n].clone().sub(a).normalize()
    const inward = new Vector2(-d.y, d.x)
    return { o: a.clone().addScaledVector(inward, w[i] ?? 0), d }
  })
  return lines.map((cur, i) => {
    const prev = lines[(i + n - 1) % n]
    const denom = prev.d.cross(cur.d)
    if (Math.abs(denom) < 1e-9) return cur.o.clone() // collinear edges: the offset point itself
    const t = cur.o.clone().sub(prev.o).cross(cur.d) / denom
    return prev.o.clone().addScaledVector(prev.d, t)
  })
}

/** Smallest distance from (x, y) to the polygon's edges; negative when outside (convex, CCW). */
function clearance(p: Vector2[], x: number, y: number): number {
  let best = Infinity
  for (let i = 0; i < p.length; i++) {
    const a = p[i]
    const d = p[(i + 1) % p.length].clone().sub(a).normalize()
    best = Math.min(best, d.x * (y - a.y) - d.y * (x - a.x))
  }
  return best
}

/** Spreads `count` holes over the faces that take them, by area, from a seeded random source. */
export function placeHoles(faces: Face[], count: number, rand: () => number, texture: CheeseTexture): Hole[] {
  const targets = faces.map((f, i) => ({ i, paste: insetPolygon(f.outline, f.band), on: f.holes }))
    .filter((t) => t.on)
  const areas = targets.map((t) => Math.abs(signedArea(t.paste)))
  const total = areas.reduce((a, b) => a + b, 0)
  // largest-remainder split, so the per-face counts always add up to `count`
  const exact = areas.map((a) => (count * a) / total)
  const counts = exact.map(Math.floor)
  exact.map((e, k) => [e - counts[k], k]).sort((a, b) => b[0] - a[0])
    .slice(0, count - counts.reduce((a, b) => a + b, 0)).forEach(([, k]) => counts[k]++)

  const { fill, cap } = SIZING[texture]
  const holes: Hole[] = []
  targets.forEach((t, k) => {
    const face = faces[t.i]
    const xs = t.paste.map((v) => v.x), ys = t.paste.map((v) => v.y)
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    let r0 = Math.min(cap, Math.sqrt((fill * areas[k]) / Math.max(1, counts[k]) / Math.PI))
    const mine: Hole[] = []
    for (let tries = 0; mine.length < counts[k]; tries++) {
      if (tries > 0 && tries % 400 === 0) r0 *= 0.85 // crowded: shrink until everything fits
      const x = x0 + rand() * (x1 - x0), y = y0 + rand() * (y1 - y0)
      const r = r0 * (0.6 + rand() * 0.7)
      const room = Math.min(clearance(t.paste, x, y) - MARGIN, face.maxBowl?.(x, y) ?? Infinity)
      if (r > room) continue
      if (mine.some((h) => Math.hypot(h.x - x, h.y - y) < h.r + r + MARGIN)) continue
      mine.push({ face: t.i, x, y, r, depth: r * (0.65 + rand() * 0.3) })
    }
    holes.push(...mine)
  })
  return holes
}

/** Paste (with openings) and rind band geometry for one face, already placed in body space. */
export function faceGeometry(face: Face, holes: Hole[]): { paste: BufferGeometry; band: BufferGeometry | null } {
  const hasBand = face.band.some((w) => w > 0)
  const inner = hasBand ? insetPolygon(face.outline, face.band) : face.outline
  const shape = new Shape(inner)
  for (const h of holes) shape.holes.push(new Path().absarc(h.x, h.y, h.r, 0, Math.PI * 2, true))
  const paste = placeFlat(new ShapeGeometry(shape, HOLE_SEGMENTS / 2), face.matrix)
  if (!hasBand) return { paste, band: null }
  const ring = new Shape(face.outline)
  ring.holes.push(new Path(inner))
  return { paste, band: placeFlat(new ShapeGeometry(ring), face.matrix) }
}

/** Bakes a flat geometry into place; a mirroring matrix gets its triangles turned back to face out. */
export function placeFlat(geometry: BufferGeometry, matrix: Matrix4): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  if (g !== geometry) geometry.dispose()
  g.applyMatrix4(matrix)
  if (matrix.determinant() < 0) {
    for (const attr of Object.values(g.attributes)) {
      const a = attr.array, s = attr.itemSize
      for (let v = 0; v < attr.count; v += 3) {
        for (let c = 0; c < s; c++) {
          const tmp = a[(v + 1) * s + c]
          a[(v + 1) * s + c] = a[(v + 2) * s + c]
          a[(v + 2) * s + c] = tmp
        }
      }
    }
  }
  return g
}

/** Planar UVs from each vertex's dominant normal axis, so the grain map never smears or pinches. */
export function planarUVs(g: BufferGeometry): BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
    const [u, v] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)]
    uv.set([u, v], i * 2)
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return g
}

/** Instance matrix of a hole: x/y scale = radius, z scale = depth (1 for its flat plug). */
export function holeMatrix(face: Face, h: Hole, depth: number, lift = 0): Matrix4 {
  const flip = face.matrix.determinant() < 0 ? -1 : 1 // keep each instance a proper rotation
  return face.matrix.clone()
    .multiply(new Matrix4().makeTranslation(h.x, h.y, lift))
    .multiply(new Matrix4().makeScale(h.r * flip, h.r, depth))
}

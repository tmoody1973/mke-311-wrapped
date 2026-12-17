// The body of each cheese: its outer skin (rind) and its flat cut faces (paste), in body space.
// One unit is about 10 cm; y is up; each body sits on y = 0 and its hero face turns toward the
// viewer by `yaw`. This is the piece a loaded GLB base mesh could replace later (decision 006):
// whatever replaces it only has to hand back the same `Body`.
import {
  BufferGeometry, Euler, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Matrix4, Quaternion, Shape,
  ShapeGeometry, Vector2, Vector3,
} from 'three'
import type { CheeseType } from '../data/types.ts'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { placeFlat, type Face } from './holes.ts'

export interface Body {
  rind: BufferGeometry[]
  faces: Face[]
  /** The rest of the wheel or loaf this piece was cut from; slides away in the reveal. */
  rest: { rind: BufferGeometry[]; faces: Face[]; away: Vector3 } | null
  yaw: number
  footprint: number // radius around the body where crumbs fall
  roll: number // height the body rides at while it rolls in on edge
  axle: boolean // true: the body's origin is its wheel's axle, so it rolls round that, not its centre
}

const VIEW = 0.42 // the hero face turns this far (radians) toward a camera at the front right

const basis = (x: Vector3, y: Vector3, z: Vector3, at = new Vector3()): Matrix4 =>
  new Matrix4().makeBasis(x, y, z).setPosition(at)

/** Copies one draw group (ExtrudeGeometry: 0 = both caps, 1 = sides) into its own geometry. */
function groupSlice(g: BufferGeometry, group: number): BufferGeometry {
  const { start, count } = g.groups[group]
  const out = new BufferGeometry()
  for (const [name, a] of Object.entries(g.attributes)) {
    const s = a.itemSize
    out.setAttribute(name, new Float32BufferAttribute(a.array.slice(start * s, (start + count) * s), s))
  }
  g.dispose()
  return toCreasedNormals(out, Math.PI / 3) // smooth round the soft corners, crisp at real edges
}

function roundedRect(w: number, h: number, r: number, segs = 5): Vector2[] {
  const pts: Vector2[] = []
  const corners: [number, number, number][] = [[w / 2 - r, r, -Math.PI / 2], [w / 2 - r, h - r, 0],
    [-w / 2 + r, h - r, Math.PI / 2], [-w / 2 + r, r, Math.PI]]
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * (Math.PI / 2)
      pts.push(new Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a)))
    }
  }
  return pts
}

const circle = (r: number, n = 40): Vector2[] =>
  Array.from({ length: n }, (_, i) => new Vector2(r * Math.cos((i / n) * Math.PI * 2), r + r * Math.sin((i / n) * Math.PI * 2)))

/**
 * A profile (front view, sitting on y = 0) pushed back `depth` along z, with soft bevelled sides.
 * Returns the sides plus the front (hero) and back faces, centred on z = 0.
 */
function prism(profile: Vector2[], depth: number, bevel: number, band: number, z0 = 0) {
  const lifted = profile.map((p) => new Vector2(p.x, p.y + bevel)) // the bevel bulges out by `bevel`
  const ext = new ExtrudeGeometry(new Shape(lifted), {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6,
  })
  ext.translate(0, 0, z0 - depth / 2)
  const sides = groupSlice(ext, 1)
  const zf = z0 + depth / 2 + bevel, zb = z0 - depth / 2 - bevel
  const widths = lifted.map(() => band)
  const front: Face = { outline: lifted, matrix: new Matrix4().makeTranslation(0, 0, zf), band: widths, holes: true }
  const back: Face = { outline: lifted, matrix: new Matrix4().makeScale(1, 1, -1).setPosition(0, 0, zb), band: [], holes: false }
  return { sides, front, back, length: depth + 2 * bevel }
}

function block(profile: Vector2[], depth: number, bevel: number, band: number, restDepth: number, away: Vector3): Body {
  const piece = prism(profile, depth, bevel, band)
  const rest = prism(profile, restDepth, bevel, 0, piece.length / 2 + restDepth / 2 + bevel)
  const footprint = Math.max(...profile.map((p) => Math.abs(p.x)), depth / 2) * 1.05
  return {
    rind: [piece.sides, flatFace(piece.back)],
    faces: [piece.front],
    rest: { rind: [rest.sides, flatFace(rest.front)], faces: [], away },
    yaw: VIEW, footprint, roll: Math.max(footprint, depth) * 0.7, axle: false,
  }
}

const flatFace = (f: Face): BufferGeometry => placeFlat(new ShapeGeometry(new Shape(f.outline)), f.matrix)

/** Wheel cross-section (radius, height) from the axis out and back: rounded corners, a slight bulge. */
function wheelProfile(R: number, H: number, c: number, bulge: number): Vector2[] {
  const pts = [new Vector2(0.001, 0)]
  const arc = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 4; i++) {
      const a = a0 + (i / 4) * (Math.PI / 2)
      pts.push(new Vector2(cx + c * Math.cos(a), cy + c * Math.sin(a)))
    }
  }
  arc(R - c, c, -Math.PI / 2)
  for (let i = 1; i < 6; i++) pts.push(new Vector2(R, c + ((H - 2 * c) * i) / 6))
  arc(R - c, H - c, 0)
  pts.push(new Vector2(0.001, H))
  // a bulge that is zero at the axis-side faces and smooth everywhere keeps the outline convex
  return pts.map((p) => (p.x <= 0.001 ? p : new Vector2(p.x + bulge * Math.sin((Math.PI * p.y) / H), p.y)))
}

/** A wedge of angle `theta` cut from a wheel. The lathe's phi = 0 is +z; the wedge spans 0..theta. */
function wedge(R: number, H: number, c: number, bulge: number, theta: number, band: number): Body {
  const prof = wheelProfile(R, H, c, bulge)
  const outline = prof.map((p) => new Vector2(p.x <= 0.001 ? 0 : p.x, p.y))
  const widths = outline.map((_, i) => (i === outline.length - 1 ? 0 : band)) // the axis edge is a cut, not rind
  const up = new Vector3(0, 1, 0)
  const dir = (phi: number) => new Vector3(Math.sin(phi), 0, Math.cos(phi))
  const out = (phi: number, sign: number) => new Vector3(Math.cos(phi), 0, -Math.sin(phi)).multiplyScalar(sign)
  const s = Math.sin(Math.min(theta, Math.PI / 2))
  const deep = (x: number, y: number) => Math.min(x * s, y, H - y) // stay clear of the far cut face
  const hero: Face = { outline, matrix: basis(dir(0), up, out(0, -1)), band: widths, holes: true, maxBowl: deep }
  const far: Face = { outline, matrix: basis(dir(theta), up, out(theta, 1)), band: widths, holes: false }
  const restA: Face = { outline, matrix: basis(dir(theta), up, out(theta, -1)), band: widths, holes: false }
  const restB: Face = { outline, matrix: basis(dir(0), up, out(0, 1)), band: widths, holes: false }
  const bisector = dir(theta / 2)
  return {
    rind: [new LatheGeometry(prof, 12, 0, theta).toNonIndexed()],
    faces: [hero, far],
    rest: { rind: [new LatheGeometry(prof, 48, theta, Math.PI * 2 - theta).toNonIndexed()], faces: [restA, restB],
      away: bisector.multiplyScalar(-R * 1.6).setY(-0.2) },
    yaw: Math.PI / 2 + VIEW, // turns the hero face's outward normal (-x) toward the viewer
    footprint: R * 0.6, roll: R + bulge, axle: true,
  }
}

function curds(rand: () => number): Body {
  const rind: BufferGeometry[] = []
  const faces: Face[] = []
  const layout = [...Array(7)].map((_, i): [number, number, number] => [0.62, (i / 7) * Math.PI * 2, 0])
    .concat([[0, 0, 0], [0.32, 0.5, 1], [0.32, 2.6, 1], [0.3, 4.4, 1], [0, 1, 2]])
  for (const [ring, angle, layer] of layout) {
    const n = 7, size = 0.3 + rand() * 0.12, aspect = 0.6 + rand() * 0.4, depth = 0.15, bt = 0.07
    const outline = [...Array(n)].map((_, i) => {
      const a = (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.3, r = size * (0.96 + rand() * 0.08)
      return new Vector2(r * Math.cos(a), r * Math.sin(a) * aspect)
    })
    const ext = new ExtrudeGeometry(new Shape(outline), {
      depth, bevelEnabled: true, bevelThickness: bt, bevelSize: 0.06, bevelSegments: 2, curveSegments: 4,
    })
    const tilt = layer === 0 ? 0.12 : 0.45
    const turn = new Euler((rand() - 0.5) * 2 * tilt, rand() * Math.PI * 2, (rand() - 0.5) * 2 * tilt)
    const place = new Matrix4().compose(
      new Vector3(ring * Math.cos(angle), bt + 0.04 + layer * 0.2, ring * Math.sin(angle)),
      new Quaternion().setFromEuler(turn), new Vector3(1, 1, 1),
    ).multiply(new Matrix4().makeRotationX(-Math.PI / 2)) // extrusion axis (z) points up
    rind.push(groupSlice(ext, 1).applyMatrix4(place))
    const top = new Matrix4().makeTranslation(0, 0, depth + bt), bottom = new Matrix4().makeScale(1, 1, -1).setPosition(0, 0, -bt)
    faces.push({ outline, matrix: place.clone().multiply(top), band: [], holes: true, maxBowl: () => depth })
    faces.push({ outline, matrix: place.clone().multiply(bottom), band: [], holes: false })
  }
  return { rind, faces, rest: null, yaw: 0, footprint: 1, roll: 0.6, axle: false }
}

export function makeBody(type: CheeseType, rand: () => number): Body {
  switch (type) {
    case 'swiss': return wedge(2.1, 0.95, 0.06, 0.03, 0.62, 0.05)
    case 'smoked_gouda': return wedge(1.65, 0.7, 0.22, 0.1, 1.05, 0.08)
    case 'brick': return block(roundedRect(2.1, 1.0, 0.12), 0.95, 0.05, 0.04, 0.6, new Vector3(2.4, 0, 1))
    case 'limburger': return block(roundedRect(1.35, 1.1, 0.3), 1.2, 0.1, 0.05, 0.5, new Vector3(2, 0, 1))
    case 'colby': return { ...block(circle(0.62), 1.7, 0.04, 0.03, 0.9, new Vector3(0, 0, 2.2)), yaw: 0.35 }
    case 'sharp_cheddar': return block(
      [[-0.95, 0], [0.95, 0], [1.0, 0.72], [0.4, 1.3], [-0.55, 1.18], [-1.0, 0.55]].map(([x, y]) => new Vector2(x, y)),
      0.9, 0.02, 0.04, 0.5, new Vector3(2, 0.2, 1))
    case 'fresh_curds': return curds(rand)
  }
}

// Builders for the map's meshes. Every builder returns plain three.js objects; MapScene owns them.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, Float32BufferAttribute,
  InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Shape,
  ShapeGeometry,
} from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { City, MapGeo } from '../data/types.ts'
import type { Tones } from './buildings.ts'
import { per1kStep, planeLevels, TINT_STEPS, toScene, type Bounds } from './geometry.ts'

// Ground layers (km): tiles at 0 to 1.2 m, water 2 m, streets 4 m, dots 5 m. Buildings stand on 0.
export const WATER_Y = 0.002
const TILE_STEP = 0.0004 // km between ground planes: what the depth buffer tells apart from across the city
const STREET_Y = 0.004
export const DOT_Y = 0.005
const HOOD_DOT_OPACITY = 0.85 // see-through enough that the tile's tint shows where thousands overlap

type Ring = [number, number][]

export const buildingTones = (): Tones => ({
  roof: cssColor('--map-roof'), lit: cssColor('--map-wall-lit'), side: cssColor('--map-wall'), shade: cssColor('--map-wall-shade'),
})

/** A tokens.css custom property as a three.js Color (converted to linear). */
export function cssColor(name: string): Color {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (!value) throw new Error(`Map: design token ${name} is not defined (is tokens.css loaded?)`)
  return new Color(value)
}

function shapeOf(ring: Ring, b: Bounds): Shape {
  // map.json rings repeat their first point at the end; a zero-length closing edge breaks the bevel.
  const [fx, fy] = ring[0]
  const [lx, ly] = ring[ring.length - 1]
  const open = fx === lx && fy === ly ? ring.slice(0, -1) : ring
  // Shape space is (east, north) in km; rotateX(-90°) later turns north into -z.
  return new Shape(open.map(([x, y]) => {
    const [sx, sz] = toScene(x, y, b)
    return { x: sx, y: -sz } as never
  }))
}

export interface Tiles {
  mesh: Mesh
  slugs: string[]
  /** [first vertex, vertex count] of each tile inside the merged (non-indexed) geometry. */
  ranges: [number, number][]
  /** Linear RGB per tile, before dimming. */
  base: Color[]
  /** What a dimmed tile fades toward (the paper). */
  fade: Color
}

/**
 * Neighborhoods as a flat ground layer, tinted by requests per 1,000 residents in five riso-blue steps
 * (quintiles). A neighborhood with nobody to rank is flat kraft, never a rank color. One merged
 * geometry, one draw call; per-tile color lives in vertex colors.
 */
export function buildTiles(geo: MapGeo, city: City): Tiles {
  const rate = new Map(city.neighborhoods.map((n) => [n.slug, n.nonResidential ? null : n.per1k]))
  const step = per1kStep([...rate.values()])
  const low = cssColor('--map-tile-low')
  const high = cssColor('--map-tile-high')
  const none = cssColor('--map-tile-none')
  const parts: BufferGeometry[] = []
  const tiles: Omit<Tiles, 'mesh'> = { slugs: [], ranges: [], base: [], fade: cssColor('--map-bg') }
  let first = 0
  // Overlapping neighbors sit on different planes, all between the board (-0.003) and y = 0.
  const levels = planeLevels(geo.neighborhoods.map((h) => h.rings))
  const gap = Math.min(TILE_STEP, 0.0028 / (Math.max(...levels) + 1))
  geo.neighborhoods.forEach((hood, i) => {
    const g = new ShapeGeometry(hood.rings.map((r) => shapeOf(r, geo.bounds)), 1)
      .rotateX(-Math.PI / 2).translate(0, -(levels[i] + 1) * gap, 0).toNonIndexed()
    const count = g.getAttribute('position').count
    const k = step(rate.get(hood.slug) ?? null)
    tiles.slugs.push(hood.slug)
    tiles.ranges.push([first, count])
    tiles.base.push(k < 0 ? none.clone() : low.clone().lerp(high, k / (TINT_STEPS - 1)))
    first += count
    parts.push(g)
  })
  const merged = mergeGeometries(parts)
  parts.forEach((g) => g.dispose())
  merged.setAttribute('color', new BufferAttribute(new Float32Array(first * 3), 3))
  const mesh = new Mesh(merged, new MeshBasicMaterial({ vertexColors: true }))
  mesh.name = 'tiles'
  const result = { ...tiles, mesh }
  paintTiles(result, tiles.slugs.map(() => 1))
  return result
}

/** Writes each tile's color into the vertex colors: 1 = its own tint, lower fades it toward the paper. */
export function paintTiles(tiles: Tiles, dims: number[]): void {
  const attr = tiles.mesh.geometry.getAttribute('color') as BufferAttribute
  const arr = attr.array as Float32Array
  const c = new Color()
  tiles.ranges.forEach(([first, count], i) => {
    c.copy(tiles.fade).lerp(tiles.base[i], dims[i])
    for (let v = first * 3; v < (first + count) * 3; v += 3) arr.set([c.r, c.g, c.b], v)
  })
  attr.needsUpdate = true
}

/**
 * The model's base board (land) and the water on it. The board runs from the city's west edge to the
 * lake polygon's offshore edge, so the city reads as a diorama with Lake Michigan glowing down its east side.
 */
export function buildGround(geo: MapGeo): Mesh[] {
  const pts = geo.water.flat()
  const [x0, z0] = toScene(geo.bounds[0], geo.bounds[3], geo.bounds)
  const [x1, z1] = toScene(Math.max(geo.bounds[2], ...pts.map((p) => p[0])), geo.bounds[1], geo.bounds)
  const thickness = 0.4
  const board = new Mesh(
    new BoxGeometry(x1 - x0, thickness, z1 - z0).translate((x0 + x1) / 2, -thickness / 2 - 0.003, (z0 + z1) / 2),
    new MeshBasicMaterial({ color: cssColor('--map-board') }),
  )
  board.name = 'board'
  // Rivers overlap the lake polygon; all water is one flat color, so where rings share a plane nothing shows.
  const rings = geo.water.map((r) => new ShapeGeometry(shapeOf(r, geo.bounds), 1).rotateX(-Math.PI / 2).translate(0, WATER_Y, 0))
  const flat = mergeGeometries(rings)
  rings.forEach((g) => g.dispose())
  const water = new Mesh(flat, new MeshBasicMaterial({ color: cssColor('--map-water') }))
  water.name = 'lake'
  return [board, water] // board top 3 m under the tiles
}

/** Street centerlines as one faint LineSegments just above the ground, between the buildings. */
export function buildStreets(geo: MapGeo): LineSegments {
  const pts: number[] = []
  for (const line of geo.streets) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = toScene(line[i - 1][0], line[i - 1][1], geo.bounds)
      const [bx, bz] = toScene(line[i][0], line[i][1], geo.bounds)
      pts.push(ax, STREET_Y, az, bx, STREET_Y, bz)
    }
  }
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pts, 3))
  const lines = new LineSegments(g, new LineBasicMaterial({ color: cssColor('--map-street'), transparent: true, opacity: 0.3 }))
  lines.name = 'streets'
  return lines
}

/**
 * One InstancedMesh of flat dots. `xyz` = scene positions; colors are set by the caller.
 * `round` = 16-gons (16 triangles) for the few tappable neighborhood dots; otherwise 2-triangle
 * squares, which at the ~1 px citywide size look the same and keep 50k dots at 100k triangles.
 */
export function buildDots(name: string, xyz: Float32Array, radius: number, round: boolean): InstancedMesh {
  const n = xyz.length / 3
  const shape = round ? new CircleGeometry(radius, 16) : new PlaneGeometry(radius * 2, radius * 2)
  // Dots lie a few meters above their tile: from citywide distance the depth buffer can't separate
  // them, so the offset pulls them toward the camera.
  const see = round ? { transparent: true, opacity: HOOD_DOT_OPACITY, depthWrite: false } : {}
  const material = new MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, ...see })
  const mesh = new InstancedMesh(shape.rotateX(-Math.PI / 2), material, n)
  if (round) mesh.renderOrder = 5 // among the transparent: after the streets, before the outline
  const m = new Matrix4()
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, m.makeTranslation(xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]))
  mesh.instanceMatrix.needsUpdate = true
  mesh.setColorAt(0, new Color()) // allocates instanceColor
  mesh.computeBoundingSphere()
  mesh.name = name
  return mesh
}

const OUTLINE_PX = 2.5 // CSS px: the ink line...
const CASING_PX = 6 // ...over a wider paper line, so it reads on the blue tile, the gray streets and the dark lake

/**
 * The "your neighborhood" outline: an ink line on a paper casing, both in CSS px (Line2: WebGL lines are 1 px).
 * Drawn last and over everything (no depth test) so the dots never cover it. Returns [casing, ink].
 */
export function buildOutline(rings: Ring[], b: Bounds): LineSegments2[] {
  const pts: number[] = []
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = toScene(ring[i][0], ring[i][1], b)
      const [bx, bz] = toScene(ring[(i + 1) % ring.length][0], ring[(i + 1) % ring.length][1], b)
      pts.push(ax, STREET_Y, az, bx, STREET_Y, bz)
    }
  }
  return ([['--map-highlight-casing', CASING_PX], ['--map-highlight', OUTLINE_PX]] as const).map(([token, px], k) => {
    // transparent: drawn in the same (later) pass as the see-through dots, so renderOrder puts it over them
    const material = new LineMaterial({ linewidth: px, depthTest: false, depthWrite: false, fog: false, transparent: true })
    material.color = cssColor(token)
    const line = new LineSegments2(new LineSegmentsGeometry().setPositions(pts), material)
    line.renderOrder = 10 + k // after the tiles, streets and dots
    line.name = k ? 'selection' : 'selection-casing'
    return line
  })
}

// Builders for the map's meshes. Every builder returns plain three.js objects; MapScene owns them.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ExtrudeGeometry, Float32BufferAttribute,
  InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PlaneGeometry, Shape, ShapeGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { City, MapGeo } from '../data/types.ts'
import { tileHeight, toScene, type Bounds } from './geometry.ts'

type Ring = [number, number][]

/** A tokens.css custom property as a three.js Color (converted to linear). */
export function cssColor(name: string): Color {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (!value) throw new Error(`Map: design token ${name} is not defined (is tokens.css loaded?)`)
  return new Color(value)
}

const BEVEL = 0.02 // km: the rounded, wax-dipped edge
// km: tiles shrink this much so a thin groove separates neighborhoods. Larger insets fold narrow
// polygons (downtown, river edges) over themselves, which z-fights.
const INSET = 0.035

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
  heights: number[]
  /** [first vertex, vertex count] of each tile inside the merged geometry. */
  ranges: [number, number][]
  /** Linear RGB per tile, before dimming. */
  base: Color[]
}

/** Neighborhood tiles: one merged geometry, one draw call; per-tile color lives in vertex colors. */
export function buildTiles(geo: MapGeo, city: City): Tiles {
  const per1k = new Map(city.neighborhoods.map((n) => [n.slug, n.per1k]))
  const max = Math.max(...city.neighborhoods.map((n) => n.per1k ?? 0))
  const low = cssColor('--lake')
  const high = cssColor('--lake-light')
  const none = cssColor('--lake-deep').lerp(low, 0.45)
  const parts: BufferGeometry[] = []
  const tiles: Omit<Tiles, 'mesh'> = { slugs: [], heights: [], ranges: [], base: [] }
  let first = 0
  let flat = 0
  for (const hood of geo.neighborhoods) {
    const rate = per1k.get(hood.slug) ?? null
    // Neighboring polygons overlap a little in the source data, so two no-rate tiles (all 0.2 tall)
    // would share a top plane and z-fight. Stagger those by 0-8 m: invisible, but no shared plane.
    const h = tileHeight(rate, max) + (rate === null ? (flat++ % 5) * 0.002 : 0)
    const g = new ExtrudeGeometry(hood.rings.map((r) => shapeOf(r, geo.bounds)), {
      depth: h - 2 * BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL,
      bevelOffset: -INSET, bevelSegments: 2, curveSegments: 1,
    })
    g.rotateX(-Math.PI / 2).translate(0, BEVEL, 0) // bottom on the ground, top at h
    const count = g.getAttribute('position').count
    tiles.slugs.push(hood.slug)
    tiles.heights.push(h)
    tiles.ranges.push([first, count])
    tiles.base.push(rate === null ? none.clone() : low.clone().lerp(high, 0.85 * (rate / max)))
    first += count
    parts.push(g)
  }
  const merged = mergeGeometries(parts)
  parts.forEach((g) => g.dispose())
  merged.setAttribute('color', new BufferAttribute(new Float32Array(first * 3), 3))
  // Cheese wax: a satin base under a thin glossy coat. Cool blue tiles so the warm cheese-colored dots pop.
  const material = new MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.6, clearcoat: 0.6, clearcoatRoughness: 0.3,
  })
  const mesh = new Mesh(merged, material)
  mesh.name = 'tiles'
  const result = { ...tiles, mesh }
  paintTiles(result, tiles.slugs.map(() => 1))
  return result
}

/** Writes each tile's base color times its dim factor (1 = full, lower = faded) into the vertex colors. */
export function paintTiles(tiles: Tiles, dims: number[]): void {
  const attr = tiles.mesh.geometry.getAttribute('color') as BufferAttribute
  const arr = attr.array as Float32Array
  tiles.ranges.forEach(([first, count], i) => {
    const { r, g, b } = tiles.base[i]
    const d = dims[i]
    for (let v = first * 3; v < (first + count) * 3; v += 3) {
      arr[v] = r * d
      arr[v + 1] = g * d
      arr[v + 2] = b * d
    }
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
    new BoxGeometry(x1 - x0, thickness, z1 - z0).translate((x0 + x1) / 2, -thickness / 2 - 0.03, (z0 + z1) / 2),
    new MeshStandardMaterial({ color: cssColor('--lake-deep').lerp(cssColor('--lake'), 0.22), roughness: 0.9 }),
  )
  board.name = 'board'
  // Rivers overlap the lake polygon: each ring sits 2 m above the last so no two share a plane.
  const rings = geo.water.map((r, i) => new ShapeGeometry(shapeOf(r, geo.bounds), 1).rotateX(-Math.PI / 2).translate(0, i * 0.002, 0))
  const flat = mergeGeometries(rings)
  rings.forEach((g) => g.dispose())
  const water = new Mesh(flat, new MeshBasicMaterial({ color: cssColor('--lake') }))
  water.name = 'lake'
  return [board, water] // water at y = 0, board top 3 cm (30 m) under it: no z-fighting
}

/** Street centerlines as one faint LineSegments at ground level, seen in the grooves and open land. */
export function buildStreets(geo: MapGeo): LineSegments {
  const pts: number[] = []
  for (const line of geo.streets) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = toScene(line[i - 1][0], line[i - 1][1], geo.bounds)
      const [bx, bz] = toScene(line[i][0], line[i][1], geo.bounds)
      pts.push(ax, 0.035, az, bx, 0.035, bz) // above the stacked water rings
    }
  }
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pts, 3))
  const lines = new LineSegments(g, new LineBasicMaterial({ color: cssColor('--lake-light'), transparent: true, opacity: 0.22 }))
  lines.name = 'streets'
  return lines
}

/**
 * One InstancedMesh of flat dots. `xyz` = scene positions; colors are set by the caller.
 * `round` = octagons (8 triangles) for the few tappable neighborhood dots; otherwise 2-triangle
 * squares, which at the ~1 px citywide size look the same and keep 50k dots at 100k triangles.
 */
export function buildDots(name: string, xyz: Float32Array, radius: number, round: boolean): InstancedMesh {
  const n = xyz.length / 3
  const shape = round ? new CircleGeometry(radius, 8) : new PlaneGeometry(radius * 2, radius * 2)
  // Dots lie a few meters above their tile: from citywide distance the depth buffer can't separate
  // them, so the offset pulls them toward the camera.
  const material = new MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })
  const mesh = new InstancedMesh(shape.rotateX(-Math.PI / 2), material, n)
  const m = new Matrix4()
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, m.makeTranslation(xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]))
  mesh.instanceMatrix.needsUpdate = true
  mesh.setColorAt(0, new Color()) // allocates instanceColor
  mesh.computeBoundingSphere()
  mesh.name = name
  return mesh
}

/** Gold outline around a tile's top, the one highlight color for "your neighborhood". */
export function buildOutline(rings: Ring[], h: number, b: Bounds): LineSegments {
  const pts: number[] = []
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = toScene(ring[i][0], ring[i][1], b)
      const [bx, bz] = toScene(ring[(i + 1) % ring.length][0], ring[(i + 1) % ring.length][1], b)
      pts.push(ax, h + 0.004, az, bx, h + 0.004, bz)
    }
  }
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pts, 3))
  const line = new LineSegments(g, new LineBasicMaterial({ color: cssColor('--gold') }))
  line.name = 'selection'
  return line
}

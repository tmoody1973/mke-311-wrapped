// Pure map math, no three.js: heights, coordinates, point-in-neighborhood lookup.
//
// SCENE UNITS: 1 scene unit = 1 km. map.json is in local meters (north = +y); the scene is
// centered on the bounds' middle, east = +x, up = +y, north = -z (three.js "forward").

export type Bounds = [number, number, number, number]
type Ring = [number, number][]

export const METERS_PER_UNIT = 1000
export const BASE_HEIGHT = 0.2
const HEIGHT_RANGE = 2.8

/** Tile height in scene units: 0.2 for no rate (non-residential), up to 3.0 for the city's highest per-1k. */
export function tileHeight(per1k: number | null, maxPer1k: number): number {
  if (per1k === null || !(maxPer1k > 0)) return BASE_HEIGHT
  const share = Math.min(Math.max(per1k / maxPer1k, 0), 1)
  return BASE_HEIGHT + HEIGHT_RANGE * share
}

/** Local meters to scene [x, z]. */
export function toScene(x: number, y: number, b: Bounds): [number, number] {
  return [(x - (b[0] + b[2]) / 2) / METERS_PER_UNIT, -(y - (b[1] + b[3]) / 2) / METERS_PER_UNIT]
}

function inRing(x: number, y: number, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/**
 * Returns hoodAt(x, y) -> index of the neighborhood whose rings contain the point, or -1.
 * A uniform grid of `cell` meters lists the neighborhoods whose bounding box touches each cell,
 * so a lookup tests a handful of polygons instead of all 190.
 */
export function hoodIndex(hoods: Ring[][], cell = 1000): (x: number, y: number) => number {
  const boxes = hoods.map((rings) => {
    const pts = rings.flat()
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  })
  const minX = Math.min(...boxes.map((b) => b[0]))
  const minY = Math.min(...boxes.map((b) => b[1]))
  const cols = Math.floor((Math.max(...boxes.map((b) => b[2])) - minX) / cell) + 1
  const rows = Math.floor((Math.max(...boxes.map((b) => b[3])) - minY) / cell) + 1
  const grid: number[][] = Array.from({ length: cols * rows }, () => [])
  boxes.forEach(([x0, y0, x1, y1], i) => {
    for (let c = Math.floor((x0 - minX) / cell); c <= Math.floor((x1 - minX) / cell); c++)
      for (let r = Math.floor((y0 - minY) / cell); r <= Math.floor((y1 - minY) / cell); r++) grid[r * cols + c].push(i)
  })
  return (x, y) => {
    const c = Math.floor((x - minX) / cell)
    const r = Math.floor((y - minY) / cell)
    if (c < 0 || r < 0 || c >= cols || r >= rows) return -1
    for (const i of grid[r * cols + c]) {
      const [x0, y0, x1, y1] = boxes[i]
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && hoods[i].some((ring) => inRing(x, y, ring))) return i
    }
    return -1
  }
}

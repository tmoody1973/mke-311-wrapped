// Pure map math, no three.js: tint steps, coordinates, point-in-neighborhood lookup.
//
// SCENE UNITS: 1 scene unit = 1 km. map.json is in local meters (north = +y); the scene is
// centered on the bounds' middle, east = +x, up = +y, north = -z (three.js "forward").

export type Bounds = [number, number, number, number]
type Ring = [number, number][]

export const METERS_PER_UNIT = 1000
export const TINT_STEPS = 5

/** Canvases narrower than this (CSS px) are a phone's: its card layout (the story's map stage is 390 x 332, wider than tall) never goes portrait. */
export const PHONE_MAX_WIDTH = 600

/**
 * Ground tint step for a requests-per-1,000 rate: 0..4 by quintile of `rates` (the city's residential
 * neighborhoods), or -1 for null (nobody lives there to rank, so no rank color).
 */
export function per1kStep(rates: (number | null)[]): (per1k: number | null) => number {
  const sorted = rates.filter((r): r is number => r !== null && Number.isFinite(r)).sort((a, b) => a - b)
  const cuts = [1, 2, 3, 4].map((k) => sorted[Math.floor((k * sorted.length) / TINT_STEPS)])
  return (r) => (r === null || sorted.length === 0 ? -1 : cuts.filter((c) => r >= c).length)
}

/**
 * A ground plane per neighborhood such that any two whose bounding boxes overlap get different
 * ones. Source polygons overlap along some borders (38 pairs in the 2026 data); tiles on one plane
 * would z-fight there. Greedy coloring: 0 is the lowest plane; 6 levels for the 2026 data.
 * ponytail: bounding boxes over-count overlap (more levels than needed); polygon tests if levels run out.
 */
export function planeLevels(hoods: Ring[][]): number[] {
  const boxes = hoods.map((rings) => {
    const xs = rings.flat().map((p) => p[0])
    const ys = rings.flat().map((p) => p[1])
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  })
  const levels: number[] = []
  boxes.forEach((a, i) => {
    const used = new Set(boxes.slice(0, i).flatMap((b, j) => (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3] ? [levels[j]] : [])))
    let k = 0
    while (used.has(k)) k++
    levels.push(k)
  })
  return levels
}

/** Local meters to scene [x, z]. */
export function toScene(x: number, y: number, b: Bounds): [number, number] {
  return [(x - (b[0] + b[2]) / 2) / METERS_PER_UNIT, -(y - (b[1] + b[3]) / 2) / METERS_PER_UNIT]
}

/**
 * How much of the city a phone's citywide view shows: the downtown core (the towers, the Milwaukee River's
 * mouth, the harbor and lakefront edge), one neighborhood name per piece. Everything else may run off the screen.
 */
export const DOWNTOWN_HOODS = ['kilbourn-town', 'juneau-town', 'yankee-hill', 'haymarket', 'historic-third-ward', 'lower-east-side']

/** [minX, minZ, maxX, maxZ] in scene units (km). */
export type Rect = [number, number, number, number]

/** Scene-space [minX, minZ, maxX, maxZ] around every ring of `hoods` (the city's built-up extent, not the board and lake), or null if empty. */
export function hoodsRect(hoods: { rings: Ring[] }[], b: Bounds): Rect | null {
  const xz = hoods.flatMap((h) => h.rings.flat()).map(([x, y]) => toScene(x, y, b))
  if (xz.length === 0) return null
  const xs = xz.map((p) => p[0])
  const zs = xz.map((p) => p[1])
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]
}

/** hoodsRect of the DOWNTOWN_HOODS present in `hoods`; reports (console.error) any that are missing. */
export function downtownRect(hoods: { slug: string; rings: Ring[] }[], b: Bounds): Rect | null {
  const missing = DOWNTOWN_HOODS.filter((s) => !hoods.some((h) => h.slug === s))
  if (missing.length) console.error(`Map: downtown neighborhoods missing from map.json: ${missing.join(', ')}`)
  return hoodsRect(hoods.filter((h) => DOWNTOWN_HOODS.includes(h.slug)), b)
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

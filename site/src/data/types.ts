// Mirrors schema/city.schema.json and schema/neighborhood.schema.json (repo root).

export type CheeseType =
  | 'swiss' | 'limburger' | 'smoked_gouda' | 'colby' | 'brick' | 'sharp_cheddar' | 'fresh_curds'

export type Category = 'pothole' | 'sanitation' | 'lighting' | 'yard' | 'property' | 'other'

/** Order of the category byte in dots.bin. */
export const CATEGORY_ORDER: readonly Category[] =
  ['pothole', 'sanitation', 'lighting', 'yard', 'property', 'other']

export interface DayCount { date: string; count: number }

export interface RequestType {
  title: string
  /** Short English name; fall back to title when empty. */
  label: string
  labelEs: string
  category: Category
  department: string
  departmentEs: string
}

export interface CityNeighborhood {
  slug: string
  name: string
  cheese: CheeseType
  requests: number
  per1k: number | null
  nonResidential: boolean
}

export interface City {
  period: { start: string; end: string }
  total: number
  avgPerDay: number
  busiestDay: DayCount
  quietestDay: DayCount
  daily: number[]
  timeline: { start: string; reason: 'publishing_change' }
  excluded: { infoOnly: number; internalTransfer: number; nullAddress: number; unlocated: number }
  infoOnlyTop: { title: string; count: number }[]
  /** City top 5 real requests; `t` indexes requestTypes. */
  topRequests: { t: number; count: number }[]
  /** Requests per day over [timeline.start, period.end]. */
  pace: { perDay: number; weekdayPerDay: number; weekendPerDay: number }
  worldSeries: {
    games: string[] // ISO dates
    gameDays: number // requests summed over game dates
    expected: number // sum over games of that weekday's median
    change: number // (gameDays - expected) / expected, e.g. -0.069
    parade: { date: string; count: number; expected: number }
  }
  awards: { id: 'most-artistic' | 'park-anywhere' | 'rat-pack'; slug: string; name: string; count: number }[]
  requestTypes: RequestType[]
  cheeseCounts: Record<CheeseType, number>
  neighborhoods: CityNeighborhood[]
  matchRate: number
}

export interface Dot {
  x: number // local meters
  y: number // local meters
  t: number // index into City.requestTypes
  m: number // month 1-12
  b: string
}

export interface Neighborhood {
  slug: string
  name: string
  population: number
  nonResidential: boolean
  requests: number
  per1k: number | null
  rankPer1k: number | null
  rankTotal: number
  rankOf: number
  shareOfCity: number
  busiestMonth: string | null // "YYYY-MM"
  topRequests: { t: number; count: number }[] // t indexes City.requestTypes
  topDepartments: { name: string; nameEs: string; count: number }[]
  categoryCounts: Record<Category, number>
  constructionRequests: number // 311 construction requests (decision 019)
  cheese: {
    type: CheeseType
    reason: string
    tastingNotes: { en: string; es: string }[]
    rarity: number
    shape: { holes: number; rindDarkness: number; age: number }
  }
  dots: Dot[]
}

/**
 * Map geometry (map.json). COORDINATES ARE LOCAL, NOT UTM:
 * - `origin` = [x0, y0] in EPSG:32616 (UTM 16N) meters. Add it only to get back to real-world coords.
 * - `bounds` = [minX, minY, maxX, maxY], origin-relative (real data: [0, 0, 17002, 30753]).
 * - All ring/street/water points are local meters [x, y].
 * - dots.bin x/y are uint16 quantized across `bounds`:
 *     x = minX + (u16 / 65535) * (maxX - minX), likewise y.
 *   Dot x/y in neighborhoods/<slug>.json are already local meters (no decoding).
 */
export interface MapGeo {
  origin: [number, number]
  bounds: [number, number, number, number]
  neighborhoods: { slug: string; rings: [number, number][][] }[]
  water: [number, number][][]
  streets: [number, number][][]
}

/**
 * buildings/city.bin (the skyline: buildings >= 12 m tall or >= 600 m2, footprints simplified 1.5 m) and
 * buildings/<slug>.bin (every building in that neighborhood, simplified 0.75 m). Written by
 * pipeline/buildings.py, decoded by src/map/buildings.ts. OSM-derived: ODbL 1.0 (LICENSE-buildings.txt).
 * Little-endian, records back to back, no header. Per building:
 *   uint16 height in decimeters
 *   uint16 neighborhood index (into MapGeo.neighborhoods); records are sorted by it
 *   uint16 n, the ring's vertex count (the ring closes implicitly; the first vertex is not repeated)
 *   uint16 x0, uint16 y0: first vertex, quantized across MapGeo.bounds exactly like dots.bin
 *   (n - 1) x [int16 dx, int16 dy]: each next vertex as a step in those quantized units
 * Geometry and height only: no taxkey, owner or address.
 */
export type BuildingsFile = DataView

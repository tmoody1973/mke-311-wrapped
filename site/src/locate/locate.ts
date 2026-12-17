// "Use my location": the browser's position, projected on the phone into the map's own frame and
// matched to a neighborhood. The position never leaves the device.
import type { MapGeo } from '../data/types.ts'
import { pointInPolygon } from './pip.ts'

export type LocateResult = { slug: string } | { error: 'denied' | 'timeout' | 'outside' }
type GetPosition = Geolocation['getCurrentPosition']

const TIMEOUT_MS = 10_000

// WGS84 -> UTM zone 16N (EPSG:32616) by the Krüger series to n³: under a millimeter in the zone.
const A_AXIS = 6378137
const F = 1 / 298.257223563
const N = F / (2 - F)
const A = (A_AXIS / (1 + N)) * (1 + N ** 2 / 4 + N ** 4 / 64)
const ALPHA = [N / 2 - (2 / 3) * N ** 2 + (5 / 16) * N ** 3, (13 / 48) * N ** 2 - (3 / 5) * N ** 3, (61 / 240) * N ** 3]
const K0 = 0.9996
const LON0 = (-87 * Math.PI) / 180 // zone 16's central meridian
const E0 = 500_000
const C = (2 * Math.sqrt(N)) / (1 + N)

/** [lon, lat] in degrees -> [easting, northing] in meters, UTM zone 16N. */
export function utm16n([lon, lat]: [number, number]): [number, number] {
  const phi = (lat * Math.PI) / 180
  const dl = (lon * Math.PI) / 180 - LON0
  const s = Math.sin(phi)
  const t = Math.sinh(Math.atanh(s) - C * Math.atanh(C * s))
  const xi = Math.atan2(t, Math.cos(dl))
  const eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t))
  let e = eta
  let n = xi
  ALPHA.forEach((a, k) => {
    const j = 2 * (k + 1)
    e += a * Math.cos(j * xi) * Math.sinh(j * eta)
    n += a * Math.sin(j * xi) * Math.cosh(j * eta)
  })
  return [E0 + K0 * A * e, K0 * A * n]
}

/** The slug of the neighborhood containing [lon, lat], or null when it's in none of them. */
export function findNeighborhood(lonLat: [number, number], geo: MapGeo): string | null {
  const [e, n] = utm16n(lonLat)
  const p: [number, number] = [e - geo.origin[0], n - geo.origin[1]]
  return geo.neighborhoods.find((h) => pointInPolygon(p, h.rings))?.slug ?? null
}

export function locate(
  geo: MapGeo,
  getPosition: GetPosition = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation),
): Promise<LocateResult> {
  return new Promise((resolve) => {
    // Our own clock too: some browsers never call back when the permission prompt is ignored.
    const timer = setTimeout(() => resolve({ error: 'timeout' }), TIMEOUT_MS)
    const done = (r: LocateResult) => {
      clearTimeout(timer)
      resolve(r)
    }
    getPosition(
      (pos) => {
        const slug = findNeighborhood([pos.coords.longitude, pos.coords.latitude], geo)
        done(slug ? { slug } : { error: 'outside' })
      },
      // 1 = permission denied; 2 (no position) reads the same to a visitor as 3 (timeout).
      (err) => done({ error: err.code === 1 ? 'denied' : 'timeout' }),
      { timeout: TIMEOUT_MS, maximumAge: 60_000 },
    )
  })
}

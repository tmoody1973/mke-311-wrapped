import type { BuildingsFile, City, MapGeo, Neighborhood } from './types.ts'

const url = (path: string) => `${import.meta.env.BASE_URL}data/${path}`

async function get(path: string): Promise<Response> {
  const u = url(path)
  const res = await fetch(u)
  if (!res.ok) throw new Error(`Failed to load ${u}: ${res.status}`)
  return res
}

export const loadCity = async (): Promise<City> => (await get('city.json')).json()
export const loadMap = async (): Promise<MapGeo> => (await get('map.json')).json()

export function loadNeighborhood(slug: string): Promise<Neighborhood> {
  if (!/^[a-z0-9-]+$/.test(slug)) return Promise.reject(new Error(`Invalid neighborhood slug: ${slug}`))
  return get(`neighborhoods/${slug}.json`).then((r) => r.json())
}

/**
 * Raw dots.bin: 6 bytes/record, little-endian:
 * uint16 x, uint16 y (quantized to MapGeo.bounds), uint8 category index
 * (pothole, sanitation, lighting, yard, property, other), uint8 month 1-12.
 */
export async function loadDots(): Promise<DataView> {
  return new DataView(await (await get('dots.bin')).arrayBuffer())
}

/** buildings/<name>.bin: "city" (the skyline) or a neighborhood slug. Layout: data/types.ts, BuildingsFile. */
export async function loadBuildings(name: string): Promise<BuildingsFile> {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`Invalid buildings file name: ${name}`)
  return new DataView(await (await get(`buildings/${name}.bin`)).arrayBuffer())
}

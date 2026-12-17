// dots.bin decoding. Format (see data/load.ts): 6 bytes/record, little-endian:
// uint16 x, uint16 y quantized across MapGeo.bounds, uint8 category, uint8 month.
import type { Color, InstancedBufferAttribute, InstancedMesh } from 'three'
import type { Bounds } from './geometry.ts'

const RECORD = 6
const Q = 65535

/** Local-meter [x0, y0, x1, y1, ...] pairs, one per record. */
export function decodeDots(view: DataView, bounds: Bounds): Float32Array {
  const n = Math.floor(view.byteLength / RECORD)
  const [minX, minY, maxX, maxY] = bounds
  const out = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    out[i * 2] = minX + (view.getUint16(i * RECORD, true) / Q) * (maxX - minX)
    out[i * 2 + 1] = minY + (view.getUint16(i * RECORD + 2, true) / Q) * (maxY - minY)
  }
  return out
}

/** Category byte per record, an index into CATEGORY_ORDER. */
export function dotCategories(view: DataView): Uint8Array {
  const n = Math.floor(view.byteLength / RECORD)
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) out[i] = view.getUint8(i * RECORD + 4)
  return out
}

/**
 * Cheese swatch (a tokens.css custom property) per category, in CATEGORY_ORDER.
 * Smoked Gouda is left out: its dark brown disappears on the blue tiles.
 */
export const CATEGORY_SWATCH: readonly string[] = [
  '--cheese-sharp-cheddar', // pothole
  '--cheese-colby', // sanitation
  '--cheese-swiss', // lighting
  '--cheese-limburger', // yard
  '--cheese-brick', // property
  '--cheese-fresh-curds', // other
]

/** Writes each instance's swatch (by category) into its color; categories other than `only` are dimmed by `dim`. */
export function paintDots(mesh: InstancedMesh, cats: ArrayLike<number>, swatches: Color[], only: number | null, dim: number): void {
  const attr = mesh.instanceColor as InstancedBufferAttribute
  const arr = attr.array as Float32Array
  for (let k = 0; k < cats.length; k++) {
    const c = swatches[cats[k]] ?? swatches[swatches.length - 1]
    const d = only === null || cats[k] === only ? 1 : dim
    arr.set([c.r * d, c.g * d, c.b * d], k * 3)
  }
  attr.needsUpdate = true
}

/**
 * Instance scale for a dot of true radius `radiusKm` seen at `kmPerPx`, so it measures between `minPx` and
 * `maxPx` across on screen: grown far out (else a speck), capped up close (else it buries the houses).
 * Its size never locates anything: the 25–60 m jitter and the 400 m view floor do.
 */
export function dotScale(kmPerPx: number, radiusKm: number, minPx: number, maxPx: number): number {
  const truePx = (2 * radiusKm) / kmPerPx
  return Math.min(Math.max(truePx, minPx), maxPx) / truePx
}

// dots.bin decoding. Format (see data/load.ts): 6 bytes/record, little-endian:
// uint16 x, uint16 y quantized across MapGeo.bounds, uint8 category, uint8 month.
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

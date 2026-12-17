// Cheese materials: a waxy paste that glows a little in its shadows (a cheap stand-in for light
// scattering under the surface), a rind whose darkness is data, and a seeded grain normal map.
import {
  Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, RepeatWrapping, RGBAFormat,
  Vector2, type MeshToonMaterial,
} from 'three'
import type { CheeseLook } from './params.ts'
import { RIND_DARKEST } from './params.ts'

const GRAIN = 64 // normal map size in texels; tiles, so small is fine

/** A tiling normal map of value noise: fine grain, plus pits and cracks for crumbly cheeses. */
function grainNormals(rand: () => number, rough: boolean): DataTexture {
  const n = GRAIN
  const lattice = (k: number) => Float32Array.from({ length: k * k }, rand)
  const fine = lattice(16), coarse = lattice(8)
  const sample = (g: Float32Array, k: number, x: number, y: number) => {
    const fx = (x / n) * k, fy = (y / n) * k, x0 = Math.floor(fx), y0 = Math.floor(fy)
    const tx = fx - x0, ty = fy - y0, at = (i: number, j: number) => g[((j % k) * k) + (i % k)]
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty)
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx
    const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx
    return top + (bot - top) * sy
  }
  const h = (x: number, y: number) => {
    const c = sample(coarse, 8, x, y)
    return sample(fine, 16, x, y) * 0.6 + (rough ? Math.max(0, 0.55 - c) * 2.2 : c * 0.4)
  }
  const data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = h((x + 1) % n, y) - h((x + n - 1) % n, y)
      const dy = h(x, (y + 1) % n) - h(x, (y + n - 1) % n)
      const len = Math.hypot(dx, dy, 0.5)
      data.set([(-dx / len) * 127 + 128, (-dy / len) * 127 + 128, (0.5 / len) * 127 + 128, 255], (y * n + x) * 4)
    }
  }
  const tex = new DataTexture(data, n, n, RGBAFormat)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.magFilter = LinearFilter
  tex.minFilter = LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.repeat.set(1.6, 1.6)
  tex.needsUpdate = true
  return tex
}

/** Physical for the soft look, toon for the print look (print.ts). */
export type CheeseMaterial = MeshPhysicalMaterial | MeshToonMaterial

export interface CheeseMaterials {
  paste: CheeseMaterial
  eyes: CheeseMaterial // the inside of the holes: a touch deeper and moister than the cut face
  rind: CheeseMaterial
  rindLight: Color // rind colour before it darkens (the reveal animates from here)
  rindDark: Color // rind colour at this neighborhood's darkness
}

/** `age` (0-1) dries and deepens the paste and roughens the surface; `rindDarkness` (0-1) darkens the rind. */
export function cheeseMaterials(look: CheeseLook, age: number, rindDarkness: number, rand: () => number): CheeseMaterials {
  const crumbly = look.texture === 'crumbly'
  const normalMap = grainNormals(rand, crumbly)
  const bump = crumbly ? 0.9 + age * 0.6 : 0.06 + age * 0.22 // young paste is smooth; age dries and roughens it
  const paste = new Color(look.paste).lerp(new Color('#7a4a10'), age * 0.12)
  const pasteMat = new MeshPhysicalMaterial({
    name: 'cheese-paste', color: paste, roughness: Math.min(0.95, 0.78 - look.gloss * 0.5 + age * 0.12),
    sheen: 0.6, sheenColor: paste.clone().lerp(new Color('#ffffff'), 0.35), sheenRoughness: 0.55,
    emissive: paste, emissiveIntensity: 0.06, normalMap, normalScale: new Vector2(bump, bump),
    shadowSide: DoubleSide, // cut faces are one-sided; their hole rims must still shade the eyes
  })
  const eyes = pasteMat.clone()
  eyes.name = 'cheese-eyes'
  eyes.color = paste.clone().lerp(new Color('#b97a1c'), 0.22) // warmer and deeper, not grey
  eyes.envMapIntensity = 0.5 // room light reaches less far into a hole
  eyes.roughness = Math.max(0.3, pasteMat.roughness - 0.15)
  eyes.normalScale.setScalar(bump * 0.3)

  const rindLight = new Color(look.rind)
  const rindDark = rindLight.clone().lerp(new Color('#1a0d05'), rindDarkness * RIND_DARKEST)
  const waxed = look.texture === 'smooth' ? look.gloss : look.gloss * 0.4
  const rind = new MeshPhysicalMaterial({
    name: 'cheese-rind', color: rindDark.clone(), roughness: Math.min(0.95, 0.85 - look.gloss * 0.45 + age * 0.08),
    clearcoat: waxed * 0.7, clearcoatRoughness: 0.45, sheen: 0.3, sheenColor: rindLight.clone(), sheenRoughness: 0.7,
    normalMap, normalScale: pasteMat.normalScale.clone().multiplyScalar(0.6), shadowSide: DoubleSide,
  })
  return { paste: pasteMat, eyes, rind, rindLight, rindDark }
}

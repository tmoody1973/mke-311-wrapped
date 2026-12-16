// The "print" look of a cheese, to sit on the flat Cheese Wax Pop sheets: flat toon tones (three per
// surface: lit, turned, shadow), an ink outline round each piece, ink-dark eyes. Same shape, holes,
// rind darkness and age as the soft look; only the surface changes, and there are no crumbs (outlined
// on a flat sheet they read as noise, not cheese; age still deepens the paste). See docs/design/README.md.
import {
  BackSide, BufferGeometry, Color, DataTexture, Mesh, MeshBasicMaterial, MeshToonMaterial, NearestFilter, RedFormat,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { CheeseLook } from './params.ts'
import { RIND_DARKEST } from './params.ts'
import type { CheeseMaterials } from './surface.ts'

const INK = '#161412' // tokens.css --ink
const TONES = [110, 190, 255] // gradient steps: shadow, turned, lit (of 255)
const OUTLINE = 0.045 // ink line width, scene units (a cheese is ~2 units across)
const WELD = 1e-3 // vertices closer than this share one outline normal, so the hull has no cracks

function toonGradient(): DataTexture {
  const tex = new DataTexture(new Uint8Array(TONES), TONES.length, 1, RedFormat)
  tex.minFilter = tex.magFilter = NearestFilter // required for hard steps
  tex.needsUpdate = true
  return tex
}

/** Toon materials: `age` deepens the paste a little, `rindDarkness` (0-1) darkens the rind, as in the soft look. */
export function printMaterials(look: CheeseLook, age: number, rindDarkness: number): CheeseMaterials {
  const gradientMap = toonGradient()
  const paste = new Color(look.paste).lerp(new Color('#7a4a10'), age * 0.12)
  const pasteMat = new MeshToonMaterial({ name: 'cheese-paste-print', color: paste, gradientMap })
  const eyes = new MeshToonMaterial({ name: 'cheese-eyes-print', color: paste.clone().lerp(new Color(INK), 0.72), gradientMap })
  const rindLight = new Color(look.rind)
  // Darkens toward a warm wax brown, not near-black: on a flat print, darkened yellow turns olive.
  const rindDark = rindLight.clone().lerp(new Color('#5c2a0c'), rindDarkness * RIND_DARKEST)
  const rind = new MeshToonMaterial({ name: 'cheese-rind-print', color: rindDark.clone(), gradientMap })
  return { paste: pasteMat, eyes, rind, rindLight, rindDark }
}

export const inkMaterial = (): MeshBasicMaterial => new MeshBasicMaterial({ name: 'cheese-ink', color: INK, side: BackSide })

/**
 * An inverted hull: the meshes' surfaces welded into one skin, pushed out along their averaged normals
 * and drawn inside out in ink, so only a rim shows past the silhouette.
 */
export function outlineHull(parts: BufferGeometry[], ink: MeshBasicMaterial): Mesh {
  const bare = parts.map((g) => {
    const c = g.index ? g.toNonIndexed() : g.clone()
    for (const name of Object.keys(c.attributes)) if (name !== 'position') c.deleteAttribute(name)
    return c
  })
  const merged = mergeGeometries(bare)
  bare.forEach((g) => g.dispose())
  if (!merged) throw new Error('Cheese: could not merge outline geometry')
  const hull = mergeVertices(merged, WELD)
  merged.dispose()
  hull.computeVertexNormals()
  const pos = hull.getAttribute('position'), nrm = hull.getAttribute('normal')
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nrm.getX(i) * OUTLINE, pos.getY(i) + nrm.getY(i) * OUTLINE, pos.getZ(i) + nrm.getZ(i) * OUTLINE)
  }
  pos.needsUpdate = true
  const mesh = new Mesh(hull, ink)
  mesh.name = 'outline'
  return mesh
}

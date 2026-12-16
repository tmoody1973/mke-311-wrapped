// What a tap on the map hits: a neighborhood dot (by screen distance) or a neighborhood tile (by ray).
import { type Camera, type InstancedMesh, type Mesh, Raycaster, Vector2, Vector3 } from 'three'
import type { Tiles } from './layers.ts'

const p = new Vector3()
const ray = new Raycaster()

/** Where instance k of `mesh` lands on screen, in client px. */
export function instanceOnScreen(mesh: InstancedMesh, k: number, camera: Camera, rect: DOMRect): [number, number] {
  const a = mesh.instanceMatrix.array
  p.set(a[k * 16 + 12], a[k * 16 + 13], a[k * 16 + 14]).project(camera)
  return [rect.left + ((p.x + 1) / 2) * rect.width, rect.top + ((1 - p.y) / 2) * rect.height]
}

/** Index of the instance nearest the client point within `maxPx`, or -1. */
export function nearestInstance(mesh: InstancedMesh, camera: Camera, rect: DOMRect, x: number, y: number, maxPx: number): number {
  let best = -1
  let bestD = maxPx
  for (let k = 0; k < mesh.count; k++) {
    const [sx, sy] = instanceOnScreen(mesh, k, camera, rect)
    const d = Math.hypot(sx - x, sy - y)
    if (d < bestD) [best, bestD] = [k, d]
  }
  return best
}

/** Slug of the tile under the client point, or null. The merged tile geometry is non-indexed, so face f owns vertices 3f..3f+2. */
export function tileAt(tiles: Tiles, camera: Camera, rect: DOMRect, x: number, y: number): string | null {
  ray.setFromCamera(new Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2), camera)
  const hit = ray.intersectObject(tiles.mesh as Mesh, false)[0]
  if (hit?.faceIndex == null) return null
  const v = hit.faceIndex * 3
  const i = tiles.ranges.findIndex(([first, count]) => v >= first && v < first + count)
  return i < 0 ? null : tiles.slugs[i]
}

// Camera framing for the map: which way it looks, and how far back it stands to fit a box.
import { type Box3, type PerspectiveCamera, Vector3 } from 'three'

/** From the south, low enough that building walls show; steeper and square-on on portrait screens so the tall city fills a phone. */
function viewDir(aspect: number): Vector3 {
  const portrait = aspect < 1
  const elevation = ((portrait ? 48 : 32) * Math.PI) / 180
  const yaw = portrait ? 0 : -0.12 // landscape: a quarter-turn from the southwest
  return new Vector3(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), Math.cos(yaw) * Math.cos(elevation))
}

export const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x))

/** Camera position along viewDir(aspect) from `target` at which every corner of `box` lands inside ±margin of the view. */
export function fitPosition(camera: PerspectiveCamera, box: Box3, target: Vector3, margin: number): Vector3 {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => new Vector3(
    n & 1 ? box.max.x : box.min.x, n & 2 ? box.max.y : box.min.y, n & 4 ? box.max.z : box.min.z,
  ))
  return fitPoints(camera, corners, target, margin)
}

/** Like fitPosition, for any set of points. */
export function fitPoints(camera: PerspectiveCamera, corners: Vector3[], target: Vector3, margin: number): Vector3 {
  const probe = camera.clone()
  const dir = viewDir(camera.aspect)
  const p = new Vector3()
  const fits = (d: number) => {
    probe.position.copy(target).addScaledVector(dir, d)
    probe.lookAt(target)
    probe.updateMatrixWorld()
    return corners.every((c) => {
      p.copy(c).project(probe)
      return p.z < 1 && Math.abs(p.x) <= margin && Math.abs(p.y) <= margin
    })
  }
  let [lo, hi] = [0.5, 300]
  for (let n = 0; n < 30; n++) {
    const mid = (lo + hi) / 2
    if (fits(mid)) hi = mid
    else lo = mid
  }
  return target.clone().addScaledVector(dir, hi)
}


/**
 * Citywide camera. On a phone (`narrow`) the whole city is a thumbnail, so frame the downtown box and let the
 * rest run off the edges. Otherwise fit the city's own outline (`cityPoints`, ground-level outline points: a
 * box would leave the empty corners of its bounds in the frame) tightly, centered, with a 6% margin
 * (0.94 of the half-view). Without points, fit the box.
 */
export function cityFraming(
  camera: PerspectiveCamera, city: Box3, downtown: Box3 | null, narrow: boolean, cityPoints?: Vector3[],
): { pos: Vector3; target: Vector3 } {
  if (!narrow && cityPoints?.length) return fitCentered(camera, cityPoints, city.getCenter(new Vector3()).setY(0), 0.94)
  const box = narrow && downtown ? downtown : city
  const target = box.getCenter(new Vector3()).setY(0)
  return { pos: fitPosition(camera, box, target, 0.94), target }
}

/** fitPoints, then slide the target over the ground until the points' projected extent is centered (a few rounds converge). */
function fitCentered(camera: PerspectiveCamera, pts: Vector3[], start: Vector3, margin: number): { pos: Vector3; target: Vector3 } {
  const target = start.clone()
  const probe = camera.clone()
  let pos = fitPoints(camera, pts, target, margin)
  const p = new Vector3()
  for (let n = 0; n < 6; n++) {
    probe.position.copy(pos)
    probe.lookAt(target)
    probe.updateMatrixWorld()
    const xs = pts.map((q) => p.copy(q).project(probe).x)
    const ys = pts.map((q) => p.copy(q).project(probe).y)
    const [cx, cy] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
    const ray = new Vector3(cx, cy, 0.5).unproject(probe).sub(pos).normalize()
    if (ray.y >= -1e-6) break
    target.copy(pos).addScaledVector(ray, -pos.y / ray.y).setY(0)
    pos = fitPoints(camera, pts, target, margin)
  }
  return { pos, target }
}

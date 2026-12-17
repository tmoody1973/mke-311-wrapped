// The cheese reveal: the wheel rolls in on edge, tips down, the wedge is cut free, the holes punch
// in one at a time while the count ticks up, then the rind darkens to this neighborhood's shade.
// Under reduced motion it lands on the finished cheese at once (a zero-length timeline).
import { gsap } from 'gsap'
import { Matrix4, type Group } from 'three'
import { cheeseParts, type CheeseParts } from './CheeseModel.ts'

export interface RevealOptions {
  reducedMotion: boolean // pass matchMedia('(prefers-reduced-motion: reduce)').matches
  onCount: (n: number) => void // the on-screen hole counter (real DOM text, owned by the caller)
}

const ROLL_FROM = -6 // scene units left of centre where the wheel starts
const PER_HOLE = 0.06 // seconds between punches
const scratch = new Matrix4()
const shrink = new Matrix4()

/** The finished cheese, exactly as buildCheese made it. */
function finish(group: Group, p: CheeseParts): void {
  group.position.set(0, 0, 0)
  group.rotation.set(0, 0, 0)
  p.stance.rotation.set(0, 0, 0)
  p.center.position.copy(p.centerOffset)
  if (p.rest) {
    p.rest.visible = false
    p.rest.position.set(0, 0, 0)
    p.rest.scale.setScalar(1)
  }
  p.plugs.visible = false
  p.crumbs.visible = true
  p.materials.rind.color.copy(p.materials.rindDark)
}

/** Plug i shrinks away as the punch counter `k` passes it. */
function setPlugs(p: CheeseParts, k: number): void {
  p.plugMatrices.forEach((m, i) => {
    const s = Math.max(1e-4, 1 - Math.min(1, Math.max(0, k - i)))
    p.plugs.setMatrixAt(i, scratch.copy(m).multiply(shrink.makeScale(s, s, 1)))
  })
  p.plugs.instanceMatrix.needsUpdate = true
}

export function revealTimeline(group: Group, opts: RevealOptions): gsap.core.Timeline {
  const p = cheeseParts(group)
  const n = p.holeCount
  if (opts.reducedMotion) {
    finish(group, p)
    opts.onCount(n)
    return gsap.timeline()
  }

  // Starting pose, set now so the first frame drawn is already the start (no flash of the end).
  group.position.set(ROLL_FROM, p.roll, 0)
  group.rotation.set(0, 0, -ROLL_FROM / p.roll) // turns one radius per radius travelled: it rolls, not slides
  p.stance.rotation.set(Math.PI / 2, 0, 0)
  if (p.axle) p.center.position.set(0, 0, 0) // a wheel turns round its axle
  if (p.rest) p.rest.visible = true
  p.plugs.visible = n > 0
  setPlugs(p, 0)
  p.crumbs.visible = false
  p.materials.rind.color.copy(p.materials.rindLight)
  opts.onCount(0)

  const punch = { k: 0 }
  const shade = { t: 0 }
  let shown = 0
  const tl = gsap.timeline({ onComplete: () => finish(group, p) })
  tl.to(group.position, { x: 0, duration: 1.2, ease: 'power2.out' }, 0)
    .to(group.rotation, { z: 0, duration: 1.2, ease: 'power2.out' }, 0)
    .to(p.stance.rotation, { x: 0, duration: 0.55, ease: 'back.out(1.6)' }, 1.05)
    .to(group.position, { y: 0, duration: 0.55, ease: 'bounce.out' }, 1.05)
    .to(p.center.position, { x: p.centerOffset.x, z: p.centerOffset.z, duration: 0.55, ease: 'power2.inOut' }, 1.05)
    .addLabel('cut', 1.7)
    .call(() => { p.crumbs.visible = true }, [], 'cut')
  if (p.rest) {
    tl.to(p.rest.position, { x: p.restAway.x, y: p.restAway.y, z: p.restAway.z, duration: 0.7, ease: 'power2.in' }, 'cut')
      .to(p.rest.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.3, ease: 'power1.in' }, 'cut+=0.45')
      .call(() => { if (p.rest) p.rest.visible = false }, [], 'cut+=0.75')
  }
  tl.to(punch, {
    k: n, duration: Math.max(0.6, n * PER_HOLE), ease: 'none',
    onUpdate: () => {
      setPlugs(p, punch.k)
      const whole = Math.floor(punch.k + 1e-6)
      if (whole !== shown) opts.onCount((shown = whole))
    },
  }, 'cut+=0.8')
    .call(() => { p.plugs.visible = false; opts.onCount(n) })
    .to(shade, {
      t: 1, duration: 0.7, ease: 'power1.inOut',
      onUpdate: () => { p.materials.rind.color.copy(p.materials.rindLight).lerp(p.materials.rindDark, shade.t) },
    })
  return tl
}

// Pointer input for the map: a mouse drag pans, two fingers pan and pinch, Ctrl+wheel (a trackpad
// pinch) zooms. One finger and the plain wheel are left alone: they scroll the story.
import { Vector3, type PerspectiveCamera } from 'three'
import { METERS_PER_UNIT, type Rect } from './geometry.ts'

export interface MapView {
  /** Moves the map with the pointer by this many CSS px. */
  pan(dxPx: number, dyPx: number): void
  /** > 1 zooms in. `atPx`: CSS px inside the canvas that stays put (default: the middle). */
  zoomBy(factor: number, atPx?: [number, number]): void
  reset(): void
}

const TAP_PX = 8 // a mouse moving less than this between down and up is a tap (MapScene picks), not a drag
const WHEEL_ZOOM = 0.01 // zoom factor per wheel delta unit: e^(-deltaY * this)

/**
 * The view's shorter side at the target per unit of camera distance: its width on a portrait stage, its
 * height on a landscape one (a phone held sideways is ~2.2:1, where the width alone would allow too close).
 */
export const acrossPerDistance = (camera: PerspectiveCamera): number =>
  2 * Math.tan((camera.fov * Math.PI) / 360) * Math.min(camera.aspect, 1)

/**
 * The view the map may show: never narrower than `minWidthM` across at the target (privacy: dots are only
 * jittered 25–60 m), never farther out than `maxDistance`, target inside `bounds`. Returns new values.
 */
export function clampView(
  target: Vector3, distance: number, bounds: Rect, minWidthM = 400, across = 2 * Math.tan((35 * Math.PI) / 360),
  maxDistance = Infinity,
): { target: Vector3; distance: number } {
  const minDistance = minWidthM / METERS_PER_UNIT / across
  return {
    target: new Vector3(Math.min(Math.max(target.x, bounds[0]), bounds[2]), target.y, Math.min(Math.max(target.z, bounds[1]), bounds[3])),
    distance: Math.max(minDistance, Math.min(distance, Math.max(maxDistance, minDistance))),
  }
}

/** Listens on `canvas` and drives `view`. Returns the function that removes every listener. */
export function attachControls(canvas: HTMLCanvasElement, view: MapView): () => void {
  const points = new Map<number, { x: number; y: number; type: string }>()
  let mouseFrom: [number, number] | null = null // where a mouse press started, until it becomes a drag
  const local = (x: number, y: number): [number, number] => {
    const r = canvas.getBoundingClientRect()
    return [x - r.left, y - r.top]
  }
  const touches = () => [...points.values()].filter((p) => p.type !== 'mouse')
  const pair = () => {
    const [a, b] = touches()
    return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (e.isPrimary) points.clear() // a new gesture: forget any pointer whose end we never heard
    points.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType })
    if (e.pointerType === 'mouse') {
      mouseFrom = [e.clientX, e.clientY]
      canvas.setPointerCapture?.(e.pointerId) // keep dragging past the canvas edge
    }
  }

  const onMove = (e: PointerEvent) => {
    const p = points.get(e.pointerId)
    if (!p) return
    if (p.type === 'mouse') {
      if (e.buttons === 0) return onUp(e) // released outside the page: its pointerup never came
      if (mouseFrom && Math.hypot(e.clientX - mouseFrom[0], e.clientY - mouseFrom[1]) < TAP_PX) return
      mouseFrom = null
      view.pan(e.clientX - p.x, e.clientY - p.y)
      points.set(e.pointerId, { ...p, x: e.clientX, y: e.clientY })
      return
    }
    if (touches().length !== 2) return // one finger is the story's
    const before = pair()
    points.set(e.pointerId, { ...p, x: e.clientX, y: e.clientY })
    const after = pair()
    view.pan(after.cx - before.cx, after.cy - before.cy)
    if (before.gap > 0 && after.gap !== before.gap) view.zoomBy(after.gap / before.gap, local(after.cx, after.cy))
  }

  const onUp = (e: PointerEvent) => {
    points.delete(e.pointerId)
    if (e.pointerType === 'mouse') mouseFrom = null
  }

  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return // a plain wheel scrolls the story
    e.preventDefault() // else the browser zooms the page
    view.zoomBy(Math.exp(-e.deltaY * WHEEL_ZOOM), local(e.clientX, e.clientY))
  }

  // touch-action: pan-y hands the page one-finger scrolls; a second finger on the map is ours.
  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length >= 2) e.preventDefault()
  }

  const listeners: [string, EventListener, AddEventListenerOptions?][] = [
    ['pointerdown', onDown as EventListener],
    ['pointermove', onMove as EventListener],
    ['pointerup', onUp as EventListener],
    ['pointercancel', onUp as EventListener],
    ['lostpointercapture', onUp as EventListener],
    ['wheel', onWheel as EventListener, { passive: false }],
    ['touchmove', onTouchMove as EventListener, { passive: false }],
  ]
  for (const [type, fn, opts] of listeners) canvas.addEventListener(type, fn, opts)
  return () => {
    for (const [type, fn] of listeners) canvas.removeEventListener(type, fn)
    points.clear()
  }
}

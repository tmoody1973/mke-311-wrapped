import { PerspectiveCamera, Vector3 } from 'three'
import { expect, test, vi } from 'vitest'
import { acrossPerDistance, attachControls, clampView, type MapView } from '../../src/map/controls.ts'

// The DOM bits attachControls uses: listeners, a rect, pointer capture. Node's EventTarget does the rest.
class FakeCanvas extends EventTarget {
  getBoundingClientRect() { return { left: 10, top: 20, width: 400, height: 300, right: 410, bottom: 320 } }
  setPointerCapture() {}
  releasePointerCapture() {}
}

const fire = (target: EventTarget, type: string, props: Record<string, unknown>): Event => {
  const e = Object.assign(new Event(type, { cancelable: true }), props)
  target.dispatchEvent(e)
  return e
}

function setup() {
  const canvas = new FakeCanvas()
  const view: MapView = { pan: vi.fn(), zoomBy: vi.fn(), reset: vi.fn() }
  const detach = attachControls(canvas as unknown as HTMLCanvasElement, view)
  const down = (id: number, x: number, y: number, pointerType = 'touch', isPrimary = false) => fire(canvas, 'pointerdown', { pointerId: id, pointerType, clientX: x, clientY: y, button: 0, buttons: 1, isPrimary })
  const move = (id: number, x: number, y: number, pointerType = 'touch', buttons = 1) => fire(canvas, 'pointermove', { pointerId: id, pointerType, clientX: x, clientY: y, buttons })
  const up = (id: number, x: number, y: number, pointerType = 'touch') => fire(canvas, 'pointerup', { pointerId: id, pointerType, clientX: x, clientY: y })
  return { canvas, view, detach, down, move, up }
}

const BOUNDS: [number, number, number, number] = [-5, -8, 5, 8] // km: the city, scene x/z
const ACROSS = 0.6 // visible ground width per km of camera distance

test('clampView never returns a view narrower than 400 m across, nor a target outside the city', () => {
  for (const [x, z, d] of [[0, 0, 0.01], [20, -30, 0.5], [-6, 9, 0.2], [1, 1, 3], [4.9, -7.9, 0.0001]]) {
    const v = clampView(new Vector3(x, 0, z), d, BOUNDS, 400, ACROSS)
    expect(v.distance * ACROSS).toBeGreaterThanOrEqual(0.4 - 1e-9)
    expect(v.target.x).toBeGreaterThanOrEqual(BOUNDS[0])
    expect(v.target.x).toBeLessThanOrEqual(BOUNDS[2])
    expect(v.target.z).toBeGreaterThanOrEqual(BOUNDS[1])
    expect(v.target.z).toBeLessThanOrEqual(BOUNDS[3])
  }
})

test('clampView keeps a view that is already fine, and does not change its input', () => {
  const t = new Vector3(1, 0, 2)
  const v = clampView(t, 3, BOUNDS, 400, ACROSS)
  expect(v.distance).toBe(3)
  expect(v.target.equals(t)).toBe(true)
  expect(v.target).not.toBe(t)
})

test('clampView caps how far out the view goes', () => {
  expect(clampView(new Vector3(), 500, BOUNDS, 400, ACROSS, 40).distance).toBe(40)
})

test('a plain wheel is left to the story scroller', () => {
  const { canvas, view } = setup()
  const e = fire(canvas, 'wheel', { deltaY: 120, ctrlKey: false, clientX: 50, clientY: 50 })
  expect(e.defaultPrevented).toBe(false)
  expect(view.zoomBy).not.toHaveBeenCalled()
})

test('Ctrl+wheel (a trackpad pinch) zooms at the pointer', () => {
  const { canvas, view } = setup()
  const e = fire(canvas, 'wheel', { deltaY: -50, ctrlKey: true, clientX: 110, clientY: 120 })
  expect(e.defaultPrevented).toBe(true)
  const [factor, at] = vi.mocked(view.zoomBy).mock.calls[0]
  expect(factor).toBeGreaterThan(1)
  expect(at).toEqual([100, 100]) // CSS px inside the canvas
  fire(canvas, 'wheel', { deltaY: 50, ctrlKey: true, clientX: 110, clientY: 120 })
  expect(vi.mocked(view.zoomBy).mock.calls[1][0]).toBeLessThan(1)
})

test('one touch pointer does nothing (one finger scrolls the story)', () => {
  const { view, down, move, up } = setup()
  down(1, 100, 100)
  move(1, 200, 250)
  up(1, 200, 250)
  expect(view.pan).not.toHaveBeenCalled()
  expect(view.zoomBy).not.toHaveBeenCalled()
})

test('two pointers pinching apart zoom in; moving together they pan', () => {
  const { view, down, move } = setup()
  down(1, 100, 100)
  down(2, 200, 100)
  move(1, 50, 100)
  move(2, 250, 100)
  expect(vi.mocked(view.zoomBy).mock.calls.some(([f]) => f > 1)).toBe(true)
  vi.mocked(view.pan).mockClear()
  move(1, 50, 140)
  move(2, 250, 140)
  const dy = vi.mocked(view.pan).mock.calls.reduce((s, [, y]) => s + y, 0)
  expect(dy).toBeCloseTo(40)
})

test('two fingers on the map keep the page from scrolling; one finger does not', () => {
  const { canvas } = setup()
  expect(fire(canvas, 'touchmove', { touches: [{}, {}] }).defaultPrevented).toBe(true)
  expect(fire(canvas, 'touchmove', { touches: [{}] }).defaultPrevented).toBe(false)
})

test('a mouse drag past 8 px pans by the whole movement; under 8 px it is a tap and does not', () => {
  const { view, down, move, up } = setup()
  down(1, 100, 100, 'mouse')
  move(1, 104, 103, 'mouse')
  expect(view.pan).not.toHaveBeenCalled()
  move(1, 130, 100, 'mouse')
  move(1, 140, 110, 'mouse')
  up(1, 140, 110, 'mouse')
  const sum = vi.mocked(view.pan).mock.calls.reduce(([sx, sy], [x, y]) => [sx + x, sy + y], [0, 0])
  expect(sum).toEqual([40, 10])
  vi.mocked(view.pan).mockClear()
  move(1, 300, 300, 'mouse') // button up: hovering does nothing
  expect(view.pan).not.toHaveBeenCalled()
})

test('detaching removes every listener', () => {
  const { canvas, view, detach, down, move } = setup()
  detach()
  down(1, 100, 100, 'mouse')
  move(1, 200, 200, 'mouse')
  const e = fire(canvas, 'wheel', { deltaY: -50, ctrlKey: true, clientX: 0, clientY: 0 })
  expect(e.defaultPrevented).toBe(false)
  expect(fire(canvas, 'touchmove', { touches: [{}, {}] }).defaultPrevented).toBe(false)
  expect(view.pan).not.toHaveBeenCalled()
  expect(view.zoomBy).not.toHaveBeenCalled()
})

test('on a wide stage the 400 m floor holds for the shorter (vertical) side too', () => {
  const wide = new PerspectiveCamera(35, 2.2, 0.1, 400) // a phone held sideways
  const across = acrossPerDistance(wide)
  expect(across).toBeCloseTo(2 * Math.tan((35 * Math.PI) / 360)) // min(aspect, 1): the vertical extent
  const v = clampView(new Vector3(), 0.01, BOUNDS, 400, across)
  const vertical = 2 * v.distance * Math.tan((35 * Math.PI) / 360)
  expect(vertical).toBeGreaterThanOrEqual(0.4 - 1e-9)
  expect(acrossPerDistance(new PerspectiveCamera(35, 0.5, 0.1, 400))).toBeCloseTo(2 * Math.tan((35 * Math.PI) / 360) * 0.5)
})

test('a touch whose pointerup was missed does not make the next finger count as two', () => {
  const { view, down, move } = setup()
  down(7, 300, 300, 'touch', true) // its up never arrives
  down(1, 100, 100, 'touch', true) // a new gesture: the first finger is primary
  move(1, 150, 200)
  expect(view.pan).not.toHaveBeenCalled()
  expect(view.zoomBy).not.toHaveBeenCalled()
})

test('pointercancel and lostpointercapture end a pointer like pointerup', () => {
  for (const end of ['pointercancel', 'lostpointercapture']) {
    const { canvas, view, down, move } = setup()
    down(1, 100, 100)
    down(2, 200, 100)
    fire(canvas, end, { pointerId: 2, pointerType: 'touch' })
    move(1, 50, 150)
    expect(view.pan).not.toHaveBeenCalled()
    expect(view.zoomBy).not.toHaveBeenCalled()
  }
})

test('a mouse moving with no button down (its pointerup was missed) stops panning', () => {
  const { view, down, move } = setup()
  down(1, 100, 100, 'mouse')
  move(1, 200, 100, 'mouse', 0)
  move(1, 300, 100, 'mouse', 1)
  expect(view.pan).not.toHaveBeenCalled()
})

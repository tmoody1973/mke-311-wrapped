import { expect, test } from 'vitest'
import { decodeDots, dotCategories, dotScale } from '../../src/map/dots.ts'

const bounds: [number, number, number, number] = [0, 0, 17002, 30753]

function encode(records: { x: number; y: number; cat: number; month: number }[]): DataView {
  const view = new DataView(new ArrayBuffer(records.length * 6))
  records.forEach((r, i) => {
    view.setUint16(i * 6, Math.round((r.x / bounds[2]) * 65535), true)
    view.setUint16(i * 6 + 2, Math.round((r.y / bounds[3]) * 65535), true)
    view.setUint8(i * 6 + 4, r.cat)
    view.setUint8(i * 6 + 5, r.month)
  })
  return view
}

test('decodeDots round-trips a 2-record buffer within quantization error', () => {
  const view = encode([{ x: 1234, y: 25000, cat: 0, month: 3 }, { x: 17002, y: 0, cat: 5, month: 12 }])
  const xy = decodeDots(view, bounds)
  expect(xy).toHaveLength(4)
  const tolerance = bounds[3] / 65535 // one quantization step, ~0.47 m
  expect(Math.abs(xy[0] - 1234)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(xy[1] - 25000)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(xy[2] - 17002)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(xy[3] - 0)).toBeLessThanOrEqual(tolerance)
})

test('decodeDots honours a non-zero minimum', () => {
  const view = new DataView(new ArrayBuffer(6))
  view.setUint16(0, 65535, true)
  const xy = decodeDots(view, [100, 200, 300, 400])
  expect(xy[0]).toBeCloseTo(300)
  expect(xy[1]).toBeCloseTo(200)
})

test('dotCategories reads the category byte of each record', () => {
  const view = encode([{ x: 0, y: 0, cat: 2, month: 1 }, { x: 0, y: 0, cat: 4, month: 6 }])
  expect(Array.from(dotCategories(view))).toEqual([2, 4])
})

test('dotScale keeps a dot between minPx and maxPx across on screen, at any distance', () => {
  const R = 0.018 // km
  const px = (kmPerPx: number, s: number) => (2 * R * s) / kmPerPx
  expect(px(0.02, dotScale(0.02, R, 8, 14))).toBeCloseTo(8) // far out: grown to the minimum
  expect(px(0.0005, dotScale(0.0005, R, 8, 14))).toBeCloseTo(14) // near the 400 m floor: capped, not 72 px
  expect(px(0.0036, dotScale(0.0036, R, 8, 14))).toBeCloseTo(10) // in range: true size
  expect(dotScale(0.0036, R, 8, 14)).toBeCloseTo(1)
  expect(px(0.02, dotScale(0.02, R, 5, 14))).toBeCloseTo(5)
})

import { expect, test } from 'vitest'
import { hoodIndex, per1kStep, planeLevels, toScene } from '../../src/map/geometry.ts'

test('per1kStep: quintiles 0..4, null is -1 (no rank color)', () => {
  const step = per1kStep([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, null])
  expect([10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(step)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4])
  expect(step(null)).toBe(-1)
  expect(step(5)).toBe(0)
  expect(step(500)).toBe(4)
  expect(per1kStep([null])(10)).toBe(-1)
})

test('toScene: km units, centered on bounds, north is -z', () => {
  const b: [number, number, number, number] = [0, 0, 2000, 4000]
  expect(toScene(1000, 2000, b)).toEqual([0, -0])
  expect(toScene(2000, 4000, b)).toEqual([1, -2])
  expect(toScene(0, 0, b)).toEqual([-1, 2])
})

test('hoodIndex finds which polygon a point falls in', () => {
  const square: [number, number][] = [[0, 0], [1000, 0], [1000, 1000], [0, 1000]]
  const lShape: [number, number][] = [[2000, 0], [4000, 0], [4000, 1000], [3000, 1000], [3000, 3000], [2000, 3000]]
  const at = hoodIndex([[square], [lShape]], 500)
  expect(at(500, 500)).toBe(0)
  expect(at(2500, 2500)).toBe(1)
  expect(at(3500, 2500)).toBe(-1) // inside the L's bounding box, outside the L
  expect(at(9000, 9000)).toBe(-1)
})

test('planeLevels: any two neighborhoods whose areas could overlap get different planes', () => {
  const sq = (x: number, y: number, w: number): [number, number][][] => [[[x, y], [x + w, y], [x + w, y + w], [x, y + w]]]
  // a, b and c overlap one another (as source polygons do along borders); d is far away
  const levels = planeLevels([sq(0, 0, 10), sq(9, 0, 10), sq(4, 9, 10), sq(100, 100, 10), sq(18, 0, 10)])
  expect(new Set(levels.slice(0, 3)).size).toBe(3)
  expect(levels[3]).toBe(0) // touches nothing, so it reuses the lowest plane
  expect(levels[4]).not.toBe(levels[1]) // b and e overlap
})

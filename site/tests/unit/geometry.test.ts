import { expect, test } from 'vitest'
import { hoodIndex, tileHeight, toScene } from '../../src/map/geometry.ts'

test('tileHeight: null is the base height, the maximum is 3.0', () => {
  expect(tileHeight(null, 100)).toBe(0.2)
  expect(tileHeight(100, 100)).toBeCloseTo(3.0)
  expect(tileHeight(50, 100)).toBeCloseTo(1.6)
  expect(tileHeight(0, 100)).toBe(0.2)
})

test('tileHeight never leaves 0.2..3.0, even with bad input', () => {
  expect(tileHeight(500, 100)).toBeCloseTo(3.0)
  expect(tileHeight(-5, 100)).toBe(0.2)
  expect(tileHeight(10, 0)).toBe(0.2)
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

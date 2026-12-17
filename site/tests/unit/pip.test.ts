import { expect, test } from 'vitest'
import { pointInPolygon } from '../../src/locate/pip.ts'

type Ring = [number, number][]
const square: Ring = [[0, 0], [10, 0], [10, 10], [0, 10]]
const hole: Ring = [[4, 4], [6, 4], [6, 6], [4, 6]]
const island: Ring = [[20, 20], [30, 20], [30, 30], [20, 30]]

test('inside and outside a single ring', () => {
  expect(pointInPolygon([5, 5], [square])).toBe(true)
  expect(pointInPolygon([1, 9], [square])).toBe(true)
  expect(pointInPolygon([11, 5], [square])).toBe(false)
  expect(pointInPolygon([-1, -1], [square])).toBe(false)
})

test('a point in a hole is outside; around the hole is inside', () => {
  expect(pointInPolygon([5, 5], [square, hole])).toBe(false)
  expect(pointInPolygon([2, 2], [square, hole])).toBe(true)
  expect(pointInPolygon([5, 7], [square, hole])).toBe(true)
})

test('a polygon made of two separate parts', () => {
  expect(pointInPolygon([25, 25], [square, island])).toBe(true)
  expect(pointInPolygon([15, 15], [square, island])).toBe(false)
})

test('a closed ring (first point repeated) works the same', () => {
  expect(pointInPolygon([5, 5], [[...square, square[0]]])).toBe(true)
  expect(pointInPolygon([15, 5], [[...square, square[0]]])).toBe(false)
})

test('no rings: never inside', () => {
  expect(pointInPolygon([0, 0], [])).toBe(false)
})

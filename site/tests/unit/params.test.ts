import { readFileSync } from 'node:fs'
import { InstancedMesh, Matrix4 } from 'three'
import { expect, test } from 'vitest'
import { buildCheese, cheeseParts, disposeCheese } from '../../src/cheese/CheeseModel.ts'
import { CHEESE_TYPES, cheeseLook } from '../../src/cheese/params.ts'
import { revealTimeline } from '../../src/cheese/reveal.ts'
import type { CheeseType, Neighborhood } from '../../src/data/types.ts'

const cheese = (type: CheeseType, holes: number): Neighborhood['cheese'] => ({
  type, reason: 'overindex', tastingNotes: [], rarity: 10, shape: { holes, rindDarkness: 0.5, age: 0.5 },
})

const holePositions = (mesh: InstancedMesh): number[] => {
  const m = new Matrix4()
  const out: number[] = []
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m)
    out.push(m.elements[12], m.elements[13], m.elements[14])
  }
  return out
}

test('there are seven cheese types and every one has a look', () => {
  expect(CHEESE_TYPES).toHaveLength(7)
  for (const type of CHEESE_TYPES) {
    const look = cheeseLook(type)
    expect(look.paste).toMatch(/^#[0-9a-f]{6}$/)
    expect(look.rind).toMatch(/^#[0-9a-f]{6}$/)
    expect(look.gloss).toBeGreaterThanOrEqual(0)
    expect(look.gloss).toBeLessThanOrEqual(1)
    expect(['smooth', 'crumbly', 'curd', 'eyes']).toContain(look.texture)
  }
})

test("each cheese's design-token swatch is its paste or its rind", () => {
  const css = readFileSync(new URL('../../src/design/tokens.css', import.meta.url), 'utf8')
  for (const type of CHEESE_TYPES) {
    const token = css.match(new RegExp(`--cheese-${type.replace('_', '-')}:\\s*(#[0-9a-f]{6})`))?.[1]
    const { paste, rind } = cheeseLook(type)
    expect([paste, rind]).toContain(token)
  }
})

test('buildCheese with holes: 12 cuts 12 cavities, each with a plug for the reveal', () => {
  for (const type of CHEESE_TYPES) {
    const parts = cheeseParts(buildCheese(cheese(type, 12), 'bay-view'))
    expect(parts.holes.count, type).toBe(12)
    expect(parts.plugs.count, type).toBe(12)
  }
  expect(cheeseParts(buildCheese(cheese('swiss', 60), 'bay-view')).holes.count).toBe(60)
})

test('the same seed places the holes in the same places; another seed moves them', () => {
  const a = holePositions(cheeseParts(buildCheese(cheese('swiss', 12), 'bay-view')).holes)
  const b = holePositions(cheeseParts(buildCheese(cheese('swiss', 12), 'bay-view')).holes)
  const c = holePositions(cheeseParts(buildCheese(cheese('swiss', 12), 'riverwest')).holes)
  expect(a).toEqual(b)
  expect(a).not.toEqual(c)
  expect(a.every(Number.isFinite)).toBe(true)
})

test('under reduced motion the reveal has zero duration and lands on the final state', () => {
  const group = buildCheese(cheese('swiss', 12), 'bay-view')
  const counts: number[] = []
  const tl = revealTimeline(group, { reducedMotion: true, onCount: (n) => counts.push(n) })
  expect(tl.duration()).toBe(0)
  expect(counts.at(-1)).toBe(12)
  const parts = cheeseParts(group)
  expect(parts.rest?.visible ?? false).toBe(false)
  expect(group.position.toArray()).toEqual([0, 0, 0])
})

test('the full reveal takes a few seconds and counts up to the hole count', () => {
  const tl = revealTimeline(buildCheese(cheese('colby', 20), 'x'), { reducedMotion: false, onCount: () => {} })
  expect(tl.duration()).toBeGreaterThan(2)
  expect(tl.duration()).toBeLessThan(8)
  tl.kill()
})

test('disposeCheese releases every geometry and material', () => {
  const group = buildCheese(cheese('sharp_cheddar', 30), 'x')
  let disposed = 0
  group.traverse((o) => {
    const mesh = o as InstancedMesh
    if (mesh.isMesh) mesh.geometry.addEventListener('dispose', () => disposed++)
  })
  disposeCheese(group)
  expect(disposed).toBeGreaterThan(3)
  expect(group.children).toHaveLength(0)
})

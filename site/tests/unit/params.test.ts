import { readFileSync } from 'node:fs'
import { InstancedMesh, Matrix4, type Material, type Mesh, type Texture } from 'three'
import { expect, test, vi } from 'vitest'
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

test('the full reveal takes a few seconds and its count climbs, one hole at a time, to the hole count', () => {
  const counts: number[] = []
  const group = buildCheese(cheese('colby', 20), 'x')
  const tl = revealTimeline(group, { reducedMotion: false, onCount: (n) => counts.push(n) })
  tl.pause()
  expect(tl.duration()).toBeGreaterThan(2)
  expect(tl.duration()).toBeLessThan(8)
  for (let i = 1; i <= 400; i++) tl.progress(i / 400) // scrub through the whole reveal, callbacks on
  expect(counts[0]).toBe(0)
  expect(counts.at(-1)).toBe(20)
  expect(counts.every((n, i) => i === 0 || n >= counts[i - 1])).toBe(true)
  expect(new Set(counts).size).toBeGreaterThan(10) // it ticks through the values, not 0 then 20
  const parts = cheeseParts(group)
  expect(parts.plugs.visible).toBe(false)
  expect(parts.rest?.visible).toBe(false)
  expect(parts.materials.rind.color.equals(parts.materials.rindDark)).toBe(true)
  tl.kill()
})

test('holes: 0 builds a cheese with no cavities and reveals to a count of 0', () => {
  for (const type of ['swiss', 'brick', 'fresh_curds'] as const) {
    const group = buildCheese(cheese(type, 0), 'x')
    expect(cheeseParts(group).holes.count, type).toBe(0)
    expect(cheeseParts(group).plugs.count, type).toBe(0)
    const counts: number[] = []
    const tl = revealTimeline(group, { reducedMotion: false, onCount: (n) => counts.push(n) })
    tl.progress(1)
    expect(counts.at(-1), type).toBe(0)
    tl.kill()
  }
})

test('a pile of fresh curds takes all 60 holes, like every other cheese', () => {
  for (const type of CHEESE_TYPES) {
    expect(cheeseParts(buildCheese(cheese(type, 60), 'bay-view')).holes.count, type).toBe(60)
  }
})

test('disposeCheese disposes every geometry, material, texture and instanced mesh, then empties the group', () => {
  const group = buildCheese(cheese('sharp_cheddar', 30), 'x')
  revealTimeline(group, { reducedMotion: true, onCount: () => {} }) // rest and plugs are still in the group
  const geometries = new Set<{ dispose(): void }>()
  const materials = new Set<Material>()
  const textures = new Set<Texture>()
  const instanced = new Set<InstancedMesh>()
  group.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) return
    geometries.add(m.geometry)
    if ((o as InstancedMesh).isInstancedMesh) instanced.add(o as InstancedMesh)
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      materials.add(mat)
      for (const v of Object.values(mat)) if ((v as Texture)?.isTexture) textures.add(v as Texture)
    }
  })
  expect(instanced.size).toBe(3) // holes, plugs, crumbs
  expect(textures.size).toBeGreaterThan(0) // the grain normal map
  const spies = [...geometries, ...materials, ...textures, ...instanced].map((x) => [x, vi.spyOn(x, 'dispose')] as const)
  disposeCheese(group)
  for (const [x, spy] of spies) expect(spy, (x as { name?: string }).name || x.constructor.name).toHaveBeenCalled()
  expect(group.children).toHaveLength(0)
  expect(() => cheeseParts(group)).toThrow()
})

test('print style: toon tones, an ink outline per piece, no crumbs, same holes; dispose releases all of it', () => {
  const soft = buildCheese(cheese('brick', 24), 'bay-view')
  const print = buildCheese(cheese('brick', 24), 'bay-view', { style: 'print' })
  const parts = cheeseParts(print)
  expect(parts.materials.paste.type).toBe('MeshToonMaterial')
  expect(parts.materials.rind.type).toBe('MeshToonMaterial')
  expect(holePositions(parts.holes)).toEqual(holePositions(cheeseParts(soft).holes)) // same shape, new surface
  expect(parts.crumbs.count).toBe(0)
  const outlines: Mesh[] = []
  print.traverse((o) => { if (o.name === 'outline') outlines.push(o as Mesh) })
  expect(outlines.length).toBe(2) // the piece and the rest of the loaf it was cut from
  // Two neighborhoods with the same cheese still differ in print: holes come from the data.
  expect(holePositions(cheeseParts(buildCheese(cheese('brick', 24), 'harambee', { style: 'print' })).holes))
    .not.toEqual(holePositions(parts.holes))

  revealTimeline(print, { reducedMotion: true, onCount: () => {} })
  const disposables = new Set<{ dispose(): void; name?: string }>()
  print.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh) return
    disposables.add(m.geometry)
    for (const mat of [m.material].flat()) {
      disposables.add(mat)
      for (const v of Object.values(mat)) if ((v as Texture)?.isTexture) disposables.add(v as Texture)
    }
  })
  const textures = [...disposables].filter((d) => (d as Texture).isTexture)
  expect(textures.length).toBeGreaterThan(0) // the toon gradient map
  const spies = [...disposables].map((d) => [d, vi.spyOn(d, 'dispose')] as const)
  disposeCheese(print)
  for (const [d, spy] of spies) expect(spy, d.name || d.constructor.name).toHaveBeenCalled()
  expect(print.children).toHaveLength(0)
  disposeCheese(soft)
})

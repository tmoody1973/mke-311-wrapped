import { expect, test } from 'vitest'
import { hasWebGL, isRendererFailure, prefersReducedMotion, rendererFailed } from '../../src/fallback/capabilities.ts'

type Ctx = Record<string, unknown> | null
const canvas = (contexts: Record<string, Ctx>) => {
  const asked: string[] = []
  return {
    asked,
    make: () => ({ getContext: (kind: string) => (asked.push(kind), contexts[kind] ?? null) }) as unknown as HTMLCanvasElement,
  }
}

test('hasWebGL is true when the browser hands out a WebGL 2 or WebGL 1 context', () => {
  expect(hasWebGL(canvas({ webgl2: {} }).make)).toBe(true)
  expect(hasWebGL(canvas({ webgl: {} }).make)).toBe(true)
})

test('hasWebGL is false when no WebGL context can be had (disabled, blocklisted GPU)', () => {
  expect(hasWebGL(canvas({}).make)).toBe(false)
  expect(hasWebGL(canvas({ '2d': {} }).make)).toBe(false)
})

test('hasWebGL is false, not a crash, when getContext throws', () => {
  const make = () => ({ getContext: () => { throw new Error('blocked') } }) as unknown as HTMLCanvasElement
  expect(hasWebGL(make)).toBe(false)
})

test('hasWebGL frees the probe context so it does not hold one of the page\'s few WebGL slots', () => {
  let lost = 0
  const gl = { getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext: () => lost++ } : null) }
  expect(hasWebGL(canvas({ webgl2: gl }).make)).toBe(true)
  expect(lost).toBe(1)
})

test('prefersReducedMotion reads the prefers-reduced-motion media query', () => {
  const queries: string[] = []
  const mm = (on: boolean) => (q: string) => (queries.push(q), { matches: on }) as MediaQueryList
  expect(prefersReducedMotion(mm(true))).toBe(true)
  expect(prefersReducedMotion(mm(false))).toBe(false)
  expect(queries[0]).toBe('(prefers-reduced-motion: reduce)')
})

test('rendererFailed stops and frees the renderer, logs once, and turns WebGL off for the visit', () => {
  const calls: string[] = []
  const renderer = {
    setAnimationLoop: (cb: unknown) => calls.push(`loop:${cb}`),
    forceContextLoss: () => calls.push('lose'),
    dispose: () => calls.push('dispose'),
  }
  const errors: unknown[] = []
  const log = console.error
  console.error = (...a: unknown[]) => errors.push(a)
  try {
    rendererFailed(new Error('boom'), renderer)
    rendererFailed(new Error('again'))
  } finally {
    console.error = log
  }
  expect(calls).toEqual(['loop:null', 'lose', 'dispose'])
  expect(errors).toHaveLength(1)
  expect(isRendererFailure()).toBe(true)
  expect(hasWebGL()).toBe(false) // without probing (no document here): the failure is remembered
})

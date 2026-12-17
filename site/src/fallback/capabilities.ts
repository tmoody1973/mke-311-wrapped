// What this browser can do. Without WebGL the map and cheese chapters show the pre-rendered share
// images instead of canvases; with reduced motion nothing tweens, flies or splits.

import type { WebGLRenderer } from 'three'

let webgl: boolean | undefined
let failed = false // three.js could not start on the WebGL this browser hands out

function probe(make: () => HTMLCanvasElement): boolean {
  try {
    const c = make()
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null
    gl?.getExtension?.('WEBGL_lose_context')?.loseContext() // free it at once: a page gets only a few contexts
    return gl !== null
  } catch {
    return false // a blocked or crashed GPU process can throw instead of returning null
  }
}

/**
 * Whether a WebGL context can be had, and three.js has not failed on it. Asked once per page; pass
 * `make` (tests) to probe a given canvas.
 */
export const hasWebGL = (make?: () => HTMLCanvasElement): boolean =>
  make ? probe(make) : !failed && (webgl ??= probe(() => document.createElement('canvas')))

/**
 * A renderer (or a step after it) threw while a scene was being built. Stops and frees what was built,
 * logs it once, and makes hasWebGL() false for the rest of the visit, so every chapter after this one
 * goes straight to its picture instead of trying again.
 */
export function rendererFailed(err: unknown, renderer?: Pick<WebGLRenderer, 'setAnimationLoop' | 'forceContextLoss' | 'dispose'>): void {
  renderer?.setAnimationLoop(null)
  renderer?.forceContextLoss()
  renderer?.dispose()
  if (!failed) console.error('WebGL failed to start; the story shows pictures instead', err)
  failed = true
}

/** Whether the failure is the one rendererFailed already logged (callers log their other errors). */
export const isRendererFailure = (): boolean => failed

export const prefersReducedMotion = (mm: (q: string) => MediaQueryList = (q) => matchMedia(q)): boolean =>
  mm('(prefers-reduced-motion: reduce)').matches

// What this browser can do. Without WebGL the map and cheese chapters show the pre-rendered share
// images instead of canvases; with reduced motion nothing tweens, flies or splits.

let webgl: boolean | undefined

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

/** Whether a WebGL context can be had. Asked once per page; pass `make` (tests) to probe a given canvas. */
export const hasWebGL = (make?: () => HTMLCanvasElement): boolean =>
  make ? probe(make) : (webgl ??= probe(() => document.createElement('canvas')))

export const prefersReducedMotion = (mm: (q: string) => MediaQueryList = (q) => matchMedia(q)): boolean =>
  mm('(prefers-reduced-motion: reduce)').matches

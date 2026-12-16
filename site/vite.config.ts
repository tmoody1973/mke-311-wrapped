import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Two pages: the story, and render.html, which draws one share image for scripts/render-share.ts.
export default defineConfig({
  input: {
    main: resolve(import.meta.dirname, 'index.html'),
    render: resolve(import.meta.dirname, 'render.html'),
  },
})

import { defineConfig, devices } from '@playwright/test'

const PORT = 4173 // dev server: most specs (window.__map and the page's own modules exist only here)
const PROD_PORT = 4175 // the production build in dist-e2e/ (4174 is render-share.ts's preview)
const PROD_SPECS = /(budget|no-webgl)\.spec\.ts$/
// Headless Chromium draws WebGL in software (SwiftShader), where one full-screen map frame takes
// seconds and blocks the page. On a Mac, draw on the GPU through ANGLE/Metal like a real browser.
// On CI (Linux, no GPU) SwiftShader is all there is, and Chromium only hands it to WebGL when asked.
const GPU_ARGS = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu']
  : process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []
const chrome = { ...devices['Desktop Chrome'], launchOptions: { args: GPU_ARGS } }

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  // Software WebGL on CI, and the pixel-reading contrast spec, run past Playwright's default 30 s.
  timeout: 90_000,
  // There a map frame can block the page for seconds mid-scroll; give assertions longer, and retry once
  // (a retried pass is reported as "flaky", so it stays visible).
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'on-first-retry' }, // a retried test on CI leaves a trace in the HTML report
  projects: [
    { name: 'chromium', testIgnore: PROD_SPECS, use: { ...chrome, baseURL: `http://localhost:${PORT}` } },
    { name: 'prod', testMatch: PROD_SPECS, use: { ...chrome, baseURL: `http://localhost:${PROD_PORT}` } },
  ],
  webServer: [
    {
      command: `npx vite --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // Its own build, so pages.spec.ts rebuilding dist/ never pulls files out from under these specs.
      // --bypass-lock: Vite 8 allows one `vite preview` per project, and render-share.ts starts its own.
      command: `npx vite build --outDir dist-e2e --emptyOutDir --logLevel error --bypass-lock && node scripts/build-pages.ts --out dist-e2e`
        + ` && npx vite preview --outDir dist-e2e --port ${PROD_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${PROD_PORT}`,
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
})

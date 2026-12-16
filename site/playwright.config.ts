import { defineConfig, devices } from '@playwright/test'

const PORT = 4173
// Headless Chromium draws WebGL in software (SwiftShader), where one full-screen map frame takes
// seconds and blocks the page. On a Mac, draw on the GPU through ANGLE/Metal like a real browser.
const GPU_ARGS = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : []

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: GPU_ARGS } } }],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
})

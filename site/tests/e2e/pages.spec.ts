// Per-neighborhood pages and share images, built the way the deploy builds them: vite build, then
// scripts/build-pages.ts, then scripts/render-share.ts (which serves dist with vite preview).
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'

const SITE = resolve(import.meta.dirname, '../..')
const SLUG = 'bay-view'
const SITE_URL = 'https://mke311.example'
const run = (script: string, args: string[] = [], env: Record<string, string> = {}) =>
  execFileSync('node', [script, ...args], { cwd: SITE, env: { ...process.env, ...env }, encoding: 'utf8' })

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: string): { width: number; height: number } {
  const b = readFileSync(file)
  expect(b.subarray(1, 4).toString()).toBe('PNG')
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
}

test.describe.configure({ mode: 'serial', timeout: 180_000 })

test.beforeAll(() => {
  execFileSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: SITE })
  run('scripts/build-pages.ts', ['--prod'], { SITE_URL })
})

test('each neighborhood page carries its own link preview, in both languages', () => {
  const head = (path: string) => readFileSync(join(SITE, 'dist', path, 'index.html'), 'utf8')
  const meta = (html: string, key: string) => html.match(new RegExp(`(?:property|name)="${key}" content="([^"]*)"`))?.[1]
  const en = head(`n/${SLUG}`)
  expect(meta(en, 'og:image')).toBe(`${SITE_URL}/share/en/${SLUG}-og.png`)
  expect(meta(en, 'og:image')).toMatch(new RegExp(`/share/en/${SLUG}-og\\.png$`))
  expect(meta(en, 'twitter:card')).toBe('summary_large_image')
  expect(meta(en, 'og:title')).toContain('Bay View')
  expect(en).toContain('<html lang="en"')
  expect(en).toMatch(/<title>Bay View · Milwaukee 311 Wrapped<\/title>/)
  const es = head(`es/n/${SLUG}`)
  expect(es).toContain('<html lang="es"')
  expect(meta(es, 'og:image')).toBe(`${SITE_URL}/share/es/${SLUG}-og.png`)
  expect(meta(es, 'og:description')).toContain('¿Y tu barrio?')
  expect(head('es')).toContain('<html lang="es"')
})

test('a production page build without SITE_URL fails with a clear message', () => {
  const r = spawnSync('node', ['scripts/build-pages.ts'], { cwd: SITE, env: { ...process.env, SITE_URL: '', VERCEL_ENV: 'production' }, encoding: 'utf8' })
  expect(r.status).toBe(1)
  expect(r.stderr).toContain('SITE_URL is not set')
})

test('the render script writes the three share images at their exact sizes', () => {
  const out = mkdtempSync(join(tmpdir(), 'share-'))
  try {
    run('scripts/render-share.ts', ['--slug', SLUG, '--lang', 'en', '--out', out])
    expect(pngSize(join(out, 'en', `${SLUG}-og.png`))).toEqual({ width: 1200, height: 630 })
    expect(pngSize(join(out, 'en', `${SLUG}-story.png`))).toEqual({ width: 1080, height: 1920 })
    expect(pngSize(join(out, 'en', `${SLUG}-square.png`))).toEqual({ width: 1080, height: 1080 })
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
})

test('render.html reports a bad request instead of hanging', async ({ page }) => {
  await page.goto('/render.html?slug=bay-view&lang=fr&format=og')
  await expect.poll(() => page.evaluate(() => window.__renderError)).toContain('lang must be en or es')
})

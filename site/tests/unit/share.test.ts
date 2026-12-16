import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

vi.mock('@vercel/analytics', () => ({ track: vi.fn(), inject: vi.fn() }))
const { track } = await import('@vercel/analytics')
const { shareNeighborhood, shareImagePath } = await import('../../src/share/share.ts')
const { trackShare } = await import('../../src/share/analytics.ts')
const { shareStats } = await import('../../src/share/stats.ts')
const { setLang, t } = await import('../../src/i18n/i18n.ts')
import type { Neighborhood } from '../../src/data/types.ts'

const ORIGIN = 'https://mke311.example'
const png = () => new Response(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), { status: 200 })

/** A fake navigator, fetch and document: only what shareNeighborhood touches. */
function fakes(opts: { canShare?: boolean; image?: boolean } = {}) {
  const share = vi.fn(async (_data: ShareData) => {})
  const writeText = vi.fn(async (_text: string) => {})
  const navigator = {
    share,
    clipboard: { writeText },
    ...(opts.canShare === undefined ? {} : { canShare: vi.fn(() => opts.canShare as boolean) }),
  } as unknown as Navigator
  const fetch = vi.fn(async (_url: string) => (opts.image === false ? new Response('nope', { status: 404 }) : png()))
  const anchor = { href: '', download: '', click: vi.fn() }
  const document = { createElement: vi.fn(() => anchor) } as unknown as Document
  return { share, writeText, navigator, fetch: fetch as unknown as typeof globalThis.fetch, fetchSpy: fetch, anchor, document }
}

beforeEach(() => vi.mocked(track).mockClear())
afterEach(() => setLang('en'))

test('canShare true: shares exactly one PNG File through the native sheet', async () => {
  const f = fakes({ canShare: true })
  const result = await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })
  expect(result).toBe('shared')
  expect(f.fetchSpy).toHaveBeenCalledWith('/share/en/bay-view-story.png')
  expect(f.share).toHaveBeenCalledTimes(1)
  const files = f.share.mock.calls[0][0].files!
  expect(files).toHaveLength(1)
  expect(files[0]).toBeInstanceOf(File)
  expect(files[0].type).toBe('image/png')
  expect(files[0].name).toBe('bay-view-story.png')
  expect(f.anchor.click).not.toHaveBeenCalled()
})

test('canShare missing: downloads the image through an anchor and copies the link', async () => {
  const f = fakes()
  const result = await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })
  expect(result).toBe('downloaded')
  expect(f.share).not.toHaveBeenCalled()
  expect(f.anchor.click).toHaveBeenCalledTimes(1)
  expect(f.anchor.download).toBe('bay-view-story.png')
  expect(f.writeText).toHaveBeenCalledWith(`${ORIGIN}/n/bay-view/`)
})

test('canShare false for files: also downloads, and the Spanish link is /es/n/<slug>/', async () => {
  const f = fakes({ canShare: false })
  expect(await shareNeighborhood('harambee', 'es', 'square', { ...f, origin: ORIGIN })).toBe('downloaded')
  expect(f.share).not.toHaveBeenCalled()
  expect(f.writeText.mock.calls[0][0]).toContain('/es/n/harambee/')
})

test('no image on the server: copies the link only', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const f = fakes({ canShare: true, image: false })
  expect(await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })).toBe('copied')
  expect(f.share).not.toHaveBeenCalled()
  expect(f.anchor.click).not.toHaveBeenCalled()
  expect(f.writeText.mock.calls[0][0]).toContain('/n/bay-view/')
  warn.mockRestore()
})

test('trackShare sends one "share" event per share, with format and lang', async () => {
  await shareNeighborhood('bay-view', 'en', 'story', { ...fakes({ canShare: true }), origin: ORIGIN })
  await shareNeighborhood('bay-view', 'es', 'square', { ...fakes(), origin: ORIGIN })
  expect(track).toHaveBeenCalledTimes(2)
  expect(track).toHaveBeenNthCalledWith(1, 'share', { format: 'story', lang: 'en' })
  expect(track).toHaveBeenNthCalledWith(2, 'share', { format: 'square', lang: 'es' })
  vi.mocked(track).mockClear()
  trackShare('og', 'en')
  expect(track).toHaveBeenCalledExactlyOnceWith('share', { format: 'og', lang: 'en' })
})

test('a cancelled share sheet is not counted as a share', async () => {
  const f = fakes({ canShare: true })
  f.share.mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'))
  await expect(shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })).rejects.toThrow('cancelled')
  expect(track).not.toHaveBeenCalled()
})

test('shareImagePath', () => {
  expect(shareImagePath('bay-view', 'es', 'og')).toBe('/share/es/bay-view-og.png')
})

// The "one surprising number" rule (src/share/stats.ts), against the real neighborhood files.
const hood = (slug: string): Neighborhood =>
  JSON.parse(readFileSync(new URL(`../../public/data/neighborhoods/${slug}.json`, import.meta.url), 'utf8'))

test('stats: the number is the count behind the cheese reason, then the per-resident rank', () => {
  const bayView = hood('bay-view') // Fresh Curds for its new-construction permits
  const [number, rank] = shareStats(bayView, 158, t)
  expect(number).toEqual({ value: String(bayView.newConstructionPermits), label: t('share.stat.permits') })
  expect(number.label).toBe('new-construction permits') // a real string, not a missing key
  expect(rank).toEqual({ value: `#${bayView.rankPer1k}`, label: t('summary.rankLabel', { of: '158' }) })
})

test('stats: a non-residential hood never shows a rank', () => {
  const mrv = hood('menomonee-river-valley') // Swiss, non-residential
  const stats = shareStats(mrv, 158, t)
  expect(stats[0]).toEqual({ value: String(mrv.categoryCounts.pothole), label: t('share.stat.pothole') })
  expect(stats.map((s) => s.value).join(' ')).not.toContain('#')
  expect(stats[1]).toEqual({ value: String(mrv.requests), label: t('summary.requestsLabel') })
  setLang('es')
  expect(shareStats(mrv, 158, t)[0].label).toBe('baches reportados')
  setLang('en')
  expect(shareStats(hood('brown-deer-park'), 158, t)).toEqual([{ value: '0', label: t('summary.requestsLabel') }]) // quiet: no repeat
})

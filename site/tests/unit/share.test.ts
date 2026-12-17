import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

vi.mock('@vercel/analytics', () => ({ track: vi.fn(), inject: vi.fn() }))
const { track } = await import('@vercel/analytics')
const { shareNeighborhood, shareImagePath, shareStatus } = await import('../../src/share/share.ts')
const { trackShare } = await import('../../src/share/analytics.ts')
const { shareStats } = await import('../../src/share/stats.ts')
const { setLang, t } = await import('../../src/i18n/i18n.ts')
import type { Neighborhood } from '../../src/data/types.ts'

const ORIGIN = 'https://mke311.example'
const png = () => new Response(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), { status: 200 })

/** A fake navigator, fetch and document: only what shareNeighborhood touches. */
function fakes(opts: { canShare?: boolean; image?: boolean; clipboard?: boolean; webShare?: boolean } = {}) {
  const share = vi.fn(async (_data: ShareData) => {})
  const writeText = vi.fn(async (_text: string) => {})
  const navigator = {
    ...(opts.webShare === false ? {} : { share }),
    ...(opts.clipboard === false ? {} : { clipboard: { writeText } }),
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

test('no image on the server: opens the share sheet with the link only', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const f = fakes({ canShare: true, image: false })
  expect(await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN, text: 'Bay View got curds' })).toBe('shared')
  expect(f.share).toHaveBeenCalledExactlyOnceWith({ text: 'Bay View got curds', url: `${ORIGIN}/n/bay-view/` })
  expect(f.anchor.click).not.toHaveBeenCalled()
  warn.mockRestore()
})

test('server answers 200 with a web page (SPA fallback): never saves it as the PNG', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const f = fakes({ webShare: false })
  f.fetchSpy.mockImplementation(async () => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }))
  expect(await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })).toBe('copied')
  expect(f.anchor.click).not.toHaveBeenCalled()
  warn.mockRestore()
})

test('no image and no share sheet: copies the link only', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const f = fakes({ image: false, webShare: false })
  expect(await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })).toBe('copied')
  expect(f.anchor.click).not.toHaveBeenCalled()
  expect(f.writeText).toHaveBeenCalledWith(`${ORIGIN}/n/bay-view/`)
  warn.mockRestore()
})

test('a prefetched image is shared without fetching again (keeps the tap\'s user activation)', async () => {
  const f = fakes({ canShare: true })
  const image = new File([new Uint8Array([1])], 'bay-view-story.png', { type: 'image/png' })
  expect(await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN, image: Promise.resolve(image) })).toBe('shared')
  expect(f.fetchSpy).not.toHaveBeenCalled()
  expect(f.share.mock.calls[0][0].files![0]).toBe(image)
})

test('NotAllowedError from the share sheet (activation lost) falls back to download + copy', async () => {
  const f = fakes({ canShare: true })
  f.share.mockRejectedValueOnce(new DOMException('no activation', 'NotAllowedError'))
  expect(await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })).toBe('downloaded')
  expect(f.anchor.click).toHaveBeenCalledTimes(1)
  expect(f.writeText).toHaveBeenCalledWith(`${ORIGIN}/n/bay-view/`)
  expect(track).toHaveBeenCalledExactlyOnceWith('share', { format: 'story', lang: 'en' })
})

test('clipboard denied after the download: "saved", never claims the link was copied', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const f = fakes()
  f.writeText.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
  expect(await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })).toBe('saved')
  expect(f.anchor.click).toHaveBeenCalledTimes(1)
  warn.mockRestore()
})

test('no navigator.clipboard (insecure context): the download still counts, result "saved"', async () => {
  const f = fakes({ clipboard: false })
  expect(await shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })).toBe('saved')
  expect(f.anchor.click).toHaveBeenCalledTimes(1)
  expect(track).toHaveBeenCalledTimes(1)
})

test('nothing to share with (no image, no sheet, no clipboard) rejects', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const f = fakes({ image: false, webShare: false, clipboard: false })
  await expect(shareNeighborhood('bay-view', 'en', 'story', { ...f, origin: ORIGIN })).rejects.toThrow()
  expect(track).not.toHaveBeenCalled()
  warn.mockRestore()
})

test('the citywide card shares its own image, and its link is the home page', async () => {
  const f = fakes({ canShare: false })
  expect(await shareNeighborhood(null, 'es', 'story', { ...f, origin: ORIGIN })).toBe('downloaded')
  expect(f.fetchSpy).toHaveBeenCalledWith('/share/es/city-story.png')
  expect(f.anchor.download).toBe('city-story.png')
  expect(f.writeText).toHaveBeenCalledWith(`${ORIGIN}/es/`)
})

// shareStatus: what the Share button's status line says (summary.ts sets it as-is).
test('status: a closed share sheet says nothing and downloads nothing', async () => {
  const f = fakes({ canShare: true })
  f.share.mockRejectedValueOnce(new DOMException('cancelled', 'AbortError'))
  expect(await shareStatus('bay-view', 'en', 'story', t, { ...f, origin: ORIGIN })).toBe('')
  expect(f.anchor.click).not.toHaveBeenCalled()
  expect(track).not.toHaveBeenCalled()
})

test('status: each result has its own confirmation, and a real failure says so', async () => {
  expect(await shareStatus('bay-view', 'en', 'story', t, { ...fakes({ canShare: true }), origin: ORIGIN })).toBe(t('share.done.shared'))
  const denied = fakes()
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  denied.writeText.mockRejectedValueOnce(new Error('denied'))
  const saved = await shareStatus('bay-view', 'en', 'story', t, { ...denied, origin: ORIGIN })
  expect(saved).toBe(t('share.done.saved'))
  expect(saved).not.toMatch(/copied/i)
  const notAllowed = fakes({ canShare: true })
  notAllowed.share.mockRejectedValueOnce(new DOMException('no activation', 'NotAllowedError'))
  expect(await shareStatus('bay-view', 'en', 'story', t, { ...notAllowed, origin: ORIGIN })).toBe(t('share.done.downloaded'))
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = fakes({ canShare: true })
  broken.share.mockRejectedValueOnce(new TypeError('boom'))
  expect(await shareStatus('bay-view', 'en', 'story', t, { ...broken, origin: ORIGIN })).toBe(t('share.failed'))
  expect(error).toHaveBeenCalled()
  warn.mockRestore(); error.mockRestore()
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
  expect(shareImagePath(null, 'en', 'square')).toBe('/share/en/city-square.png')
})

// The "one surprising number" rule (src/share/stats.ts), against the real neighborhood files.
const hood = (slug: string): Neighborhood =>
  JSON.parse(readFileSync(new URL(`../../public/data/neighborhoods/${slug}.json`, import.meta.url), 'utf8'))

test('stats: the number is the count behind the cheese reason, then the per-resident rank', () => {
  const harambee = hood('harambee') // Fresh Curds for its 311 construction requests
  expect(harambee.cheese.type).toBe('fresh_curds')
  const [number, rank] = shareStats(harambee, 158, t)
  expect(number).toEqual({ value: String(harambee.constructionRequests), label: t('share.stat.construction') })
  expect(number.label).toBe('construction requests') // a real string, not a missing key
  expect(rank).toEqual({ value: `#${harambee.rankPer1k}`, label: t('summary.rankLabel', { of: '158' }) })
})

test('the rank says which way it runs, matching the data: #1 has the most requests per resident', () => {
  // pipeline/stats.py sorts residential hoods by -per1k, so rank 1 is the highest rate.
  expect(hood('metcalfe-park').rankPer1k).toBe(1)
  expect(hood('metcalfe-park').per1k!).toBeGreaterThan(hood('servite-woods').per1k!)
  expect(t('summary.rankLabel', { of: '158' })).toBe('of 158 for requests per resident (#1\u00a0=\u00a0most)') // no-break spaces: the bracket never splits
  setLang('es')
  expect(t('summary.rankLabel', { of: '158' })).toBe('de 158 en solicitudes por residente (n.º\u00a01\u00a0=\u00a0más)')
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

// The Share button: the pre-rendered image through the phone's share sheet when the browser can send
// files (Web Share API level 2), otherwise download the image and copy the link. The citywide card
// (slug null) shares /share/<lang>/city-<format>.png and the home page.
import type { Lang } from '../router.ts'
import { routeFor } from '../router.ts'
import { trackShare, type ShareFormat } from './analytics.ts'

/** shared: the share sheet took it. downloaded: image saved, link copied. saved: image saved, the copy failed. copied: link only. */
export type ShareResult = 'shared' | 'downloaded' | 'saved' | 'copied'

/** The citywide image's file name stem. build-pages.ts refuses a neighborhood with this slug. */
export const CITY_IMAGE = 'city'

export interface ShareDeps {
  navigator: Navigator
  fetch: typeof fetch
  document?: Document // defaults to the page's
  origin?: string // defaults to location.origin
  text?: string // the line that goes with the image in the share sheet
  /** The image, fetched ahead of the tap (fetchShareImage): iOS refuses share() once a slow fetch has used up the tap. */
  image?: Promise<File | null>
}

/** Where render-share.ts writes the image (dist/share/<lang>/<slug>-<format>.png). */
export const shareImagePath = (slug: string | null, lang: Lang, format: ShareFormat): string =>
  `/share/${lang}/${slug ?? CITY_IMAGE}-${format}.png`

/** The share image as a File, or null if it can't be had (then the link is shared alone). */
export async function fetchShareImage(slug: string | null, lang: Lang, format: ShareFormat, fetchFn: typeof fetch): Promise<File | null> {
  const path = shareImagePath(slug, lang, format)
  try {
    const res = await fetchFn(path)
    if (!res.ok) throw new Error(`${res.status}`)
    // A host with an SPA fallback answers a missing image with 200 and the home page.
    const type = res.headers.get('content-type') ?? ''
    if (!type.startsWith('image/')) throw new Error(`not an image (${type || 'no content-type'})`)
    return new File([await res.blob()], `${slug ?? CITY_IMAGE}-${format}.png`, { type: 'image/png' })
  } catch (err) {
    console.warn(`Share image ${path} unavailable; sharing the link only`, err)
    return null
  }
}

function download(doc: Document, file: File): void {
  const a = doc.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000) // give the browser time to start the download
}

/** True if the link was copied. No clipboard (insecure context, some webviews) or a refusal is false. */
async function copy(nav: Navigator, url: string): Promise<boolean> {
  if (!nav.clipboard?.writeText) return false
  try {
    await nav.clipboard.writeText(url)
    return true
  } catch (err) {
    console.warn('Copying the link failed', err)
    return false
  }
}

/** True if the sheet took it; false if the browser refused for lack of a user activation (NotAllowedError). */
async function sheet(nav: Navigator, data: ShareData): Promise<boolean> {
  try {
    await nav.share(data)
    return true
  } catch (err) {
    if ((err as DOMException).name === 'NotAllowedError') return false
    throw err // AbortError (the visitor closed the sheet) and real failures go to the caller
  }
}

async function attempt(slug: string | null, lang: Lang, format: ShareFormat, deps: ShareDeps): Promise<ShareResult> {
  const nav = deps.navigator
  const url = new URL(routeFor(lang, slug), deps.origin ?? location.origin).href
  const image = await (deps.image ?? fetchShareImage(slug, lang, format, deps.fetch))
  if (image) {
    const text = deps.text ? `${deps.text} ${url}` : url
    if (nav.canShare?.({ files: [image] }) && await sheet(nav, { files: [image], text })) return 'shared'
    download(deps.document ?? document, image)
    return (await copy(nav, url)) ? 'downloaded' : 'saved'
  }
  if ('share' in nav && await sheet(nav, { text: deps.text, url })) return 'shared'
  if (await copy(nav, url)) return 'copied'
  throw new Error('Nothing to share with: no image, no share sheet, no clipboard')
}

/** Shares a neighborhood (or the city, slug null) and counts it. A closed share sheet rejects with an AbortError and is not counted. */
export async function shareNeighborhood(
  slug: string | null, lang: Lang, format: ShareFormat, deps: ShareDeps = { navigator, fetch: (u) => fetch(u) },
): Promise<ShareResult> {
  const result = await attempt(slug, lang, format, deps)
  trackShare(format, lang)
  return result
}

/** What the Share button's status line says afterwards: a confirmation, nothing if the sheet was closed, or the failure line. */
export async function shareStatus(
  slug: string | null, lang: Lang, format: ShareFormat, t: (key: string) => string, deps?: ShareDeps,
): Promise<string> {
  try {
    return t(`share.done.${await shareNeighborhood(slug, lang, format, deps)}`)
  } catch (err) {
    if ((err as DOMException).name === 'AbortError') return ''
    console.error('Share failed', err)
    return t('share.failed')
  }
}

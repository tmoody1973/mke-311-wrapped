// The Share button: the neighborhood's pre-rendered image through the phone's share sheet when the
// browser can send files (Web Share API level 2), otherwise download the image and copy the link.
import type { Lang } from '../router.ts'
import { routeFor } from '../router.ts'
import { trackShare, type ShareFormat } from './analytics.ts'

export type ShareResult = 'shared' | 'downloaded' | 'copied'

export interface ShareDeps {
  navigator: Navigator
  fetch: typeof fetch
  document?: Document // defaults to the page's
  origin?: string // defaults to location.origin
  text?: string // the line that goes with the image in the share sheet
}

/** Where render-share.ts writes the image (dist/share/<lang>/<slug>-<format>.png). */
export const shareImagePath = (slug: string, lang: Lang, format: ShareFormat): string => `/share/${lang}/${slug}-${format}.png`

async function fetchImage(slug: string, lang: Lang, format: ShareFormat, fetchFn: typeof fetch): Promise<File | null> {
  const path = shareImagePath(slug, lang, format)
  try {
    const res = await fetchFn(path)
    if (!res.ok) throw new Error(`${res.status}`)
    return new File([await res.blob()], `${slug}-${format}.png`, { type: 'image/png' })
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

/**
 * Shares one neighborhood. "shared": the share sheet took the image. "downloaded": the image was saved
 * and the link copied. "copied": no image to send, so the link was copied. A closed share sheet rejects
 * with an AbortError and is not counted.
 */
export async function shareNeighborhood(
  slug: string, lang: Lang, format: ShareFormat, deps: ShareDeps = { navigator, fetch: (u) => fetch(u) },
): Promise<ShareResult> {
  const url = new URL(routeFor(lang, slug), deps.origin ?? location.origin).href
  const image = await fetchImage(slug, lang, format, deps.fetch)
  let result: ShareResult
  if (image && deps.navigator.canShare?.({ files: [image] })) {
    await deps.navigator.share({ files: [image], text: deps.text ? `${deps.text} ${url}` : url })
    result = 'shared'
  } else if (image) {
    download(deps.document ?? document, image)
    await deps.navigator.clipboard.writeText(url).catch((err) => console.warn('Copying the link failed', err))
    result = 'downloaded'
  } else {
    await deps.navigator.clipboard.writeText(url)
    result = 'copied'
  }
  trackShare(format, lang)
  return result
}

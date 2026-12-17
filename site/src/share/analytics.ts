// Vercel Web Analytics: cookie-free page views plus one custom event, "share". Nothing per visitor.
import { inject, track } from '@vercel/analytics'
import type { Lang } from '../router.ts'

/** Which share image was shared: og (link preview), story (1080×1920) or square. The citywide card shares its own image too. */
export type ShareFormat = 'og' | 'story' | 'square'

export const trackShare = (format: ShareFormat, lang: Lang): void => track('share', { format, lang })

/** Production only: in dev the package would load its debug script from another host. */
export const startAnalytics = (): void => inject({ mode: 'production' })

// Vercel Web Analytics: cookie-free page views plus one custom event, "share". Nothing per visitor.
import { inject, track } from '@vercel/analytics'
import type { Lang } from '../router.ts'

/** og / story / square = which share image; link = the citywide card, which shares its link only. */
export type ShareFormat = 'og' | 'story' | 'square'

export const trackShare = (format: ShareFormat | 'link', lang: Lang): void => track('share', { format, lang })

/** Production only: in dev the package would load its debug script from another host. */
export const startAnalytics = (): void => inject({ mode: 'production' })

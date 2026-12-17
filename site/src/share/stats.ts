// The share image's numbers. Rule (documented in docs/design/README.md, "Share images"):
// 1. The one surprising number is the count behind the cheese's reason: the category it over-indexes on
//    or leads with (Swiss = potholes, Limburger = garbage, Smoked Gouda = streetlights, Colby = yard,
//    Brick = property), construction requests for Fresh Curds, requests per 1,000 residents for Sharp
//    Cheddar, and total requests for anything else (a quiet year).
// 2. Then the per-resident rank. A non-residential hood has no fair rank, so it shows total requests
//    instead, never a "#": unless rule 1 already showed total requests.
import type { Category, CheeseType, Neighborhood } from '../data/types.ts'
import { formatNumber, type t as tr } from '../i18n/i18n.ts'

export interface ShareStat { value: string; label: string }

// Which request category a cheese stands for (pipeline/cheese.py CHEESE_BY_CATEGORY, reversed).
export const CATEGORY_OF: Partial<Record<CheeseType, Category>> = {
  swiss: 'pothole', limburger: 'sanitation', smoked_gouda: 'lighting', colby: 'yard', brick: 'property',
}

function surprising(hood: Neighborhood, t: typeof tr): ShareStat {
  const { type, reason } = hood.cheese
  const cat = CATEGORY_OF[type]
  if ((reason === 'overindex' || reason === 'largest') && cat) {
    return { value: formatNumber(hood.categoryCounts[cat]), label: t(`share.stat.${cat}`) }
  }
  if (reason === 'construction') return { value: formatNumber(hood.constructionRequests), label: t('share.stat.construction') }
  if (reason === 'volume' && hood.per1k != null) return { value: formatNumber(Math.round(hood.per1k)), label: t('share.stat.per1k') }
  return { value: formatNumber(hood.requests), label: t('summary.requestsLabel') }
}

/** The number, then the rank (or total requests): one or two stats. `ranked` = neighborhoods in the ranking. */
export function shareStats(hood: Neighborhood, ranked: number, t: typeof tr): ShareStat[] {
  const first = surprising(hood, t)
  if (!hood.nonResidential && hood.rankPer1k != null) {
    return [first, { value: t('summary.rankNumber', { rank: formatNumber(hood.rankPer1k) }), label: t('summary.rankLabel', { of: formatNumber(ranked) }) }]
  }
  const total = { value: formatNumber(hood.requests), label: t('summary.requestsLabel') }
  return first.label === total.label ? [first] : [first, total]
}

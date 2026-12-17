import type { City, Neighborhood } from '../../data/types.ts'
import { hasWebGL } from '../../fallback/capabilities.ts'
import { formatMonth, formatNumber, formatPercent, t as tr } from '../../i18n/i18n.ts'
import type { Lang } from '../../router.ts'
import { shareImagePath } from '../../share/share.ts'
import { el, requestLabel, stage, still } from '../dom.ts'
import type { Chapter, StoryContext } from '../Story.ts'

/** Under half a percent, "0%" reads as nothing: say "less than 1%" instead. */
const SMALL_SHARE = 0.005
const DIRECTIONS = new Set(['N', 'S', 'E', 'W'])

/** "2600 S HOWELL AV" -> "2600 S Howell Av". The pipeline already rounded the number down to its block. */
export const blockLabel = (b: string): string =>
  b.split(/\s+/).map((w) => (DIRECTIONS.has(w) || /\d/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ')

/** Popup lines for one dot: request type, month, street block. Never a house number. */
export function describeDot(hood: Neighborhood, city: City, lang: Lang, t: typeof tr, index: number): string[] {
  const d = hood.dots[index]
  const type = city.requestTypes[d.t]
  return [requestLabel(type, lang), formatMonth(d.m), t('dot.block', { block: blockLabel(d.b) })]
}

export function yourHoodChapter(hood: Neighborhood): Chapter {
  let host: HTMLElement | null = null
  let ctx: StoryContext | null = null
  let fallBack: (() => void) | null = null // set while the map is still to be tried
  return {
    id: 'your-hood',
    render(card, c) {
      ctx = c
      const { city, lang, t } = c
      card.dataset.surface = 'paper'
      const ranked = city.neighborhoods.filter((n) => !n.nonResidential).length
      const rank = hood.nonResidential
        ? t('hood.short')
        : hood.rankPer1k === null || hood.per1k === null
        ? t('hood.nonResidential', { name: hood.name })
        : t('hood.rank', { per1k: formatNumber(Math.round(hood.per1k)), rank: formatNumber(hood.rankPer1k), of: formatNumber(ranked) })
      const copy = el('div', 'card__copy')
      copy.append(
        el('h2', 'display kinetic', hood.name),
        el('p', 'number', formatNumber(hood.requests)),
        el('p', 'lede', t('hood.lede', { name: hood.name })),
        el('p', '', rank),
        ...(hood.requests === 0 ? [] : [el('p', '', hood.shareOfCity < SMALL_SHARE ? t('hood.shareSmall') : t('hood.share', { share: formatPercent(hood.shareOfCity) }))]),
      )
      host = stage('card__stage--map')
      const stageHost = host
      const tapHint = hood.dots.length ? el('p', 'note', t('hood.tapHint')) : null
      // No map (no WebGL, or three.js failed on it), so no dots to tap: this neighborhood's share image.
      const showStill = () => {
        fallBack = null
        tapHint?.remove()
        stageHost.replaceChildren(still(shareImagePath(hood.slug, lang, 'square'),
          t('fallback.hood', { name: hood.name, cheese: t(`cheese.${hood.cheese.type}`) })))
      }
      if (tapHint) copy.append(tapHint)
      if (hasWebGL()) fallBack = showStill
      else showStill()
      card.append(copy, host)
    },
    enter() {
      if (!host || !ctx || !fallBack) return
      const { city, lang, t } = ctx
      void ctx.map.show(host, {
        kind: 'hood', hood, closeLabel: t('dot.close'), mapLabel: t('map.dotsKey', { name: hood.name }), onFail: fallBack,
        describeDot: (i) => describeDot(hood, city, lang, t, i),
      })
    },
  }
}

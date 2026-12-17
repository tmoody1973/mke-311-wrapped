// render.html?slug=<slug>&lang=en|es&format=og|story|square[&site=<host>] draws one share image at the
// viewport's size (scripts/render-share.ts opens it at 1200×630, 1080×1920 or 1080×1080 and takes a
// screenshot). No slug, or slug=city: the citywide card. site: the address printed on the image, which
// render-share.ts takes from SITE_URL (as build-pages.ts does); without it, this page's own host. Nothing
// moves: it waits for the fonts and the first cheese frame, then sets window.__renderReady = true. On a
// bad request or a failed load it sets window.__renderError instead.
import './design/tokens.css'
import './share/card.css'
import { loadCity, loadNeighborhood } from './data/load.ts'
import type { City, Neighborhood } from './data/types.ts'
import { formatNumber, setLang, t } from './i18n/i18n.ts'
import type { Lang } from './router.ts'
import type { ShareFormat } from './share/analytics.ts'
import { CITY_IMAGE } from './share/share.ts'
import { shareStats, type ShareStat } from './share/stats.ts'

declare global {
  interface Window { __renderReady?: boolean; __renderError?: string }
}

const FORMATS: readonly ShareFormat[] = ['og', 'story', 'square']
const CHEESE_MARGIN = 0.8
// The least of the card's height the cheese gets: the verdict shrinks (from its size in card.css) to leave it.
const ART_MIN: Record<ShareFormat, number> = { story: 0.22, square: 0.42, og: 0.5 }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text // data is never HTML
  return node
}

// The citywide card's cheese: Swiss, as on the site's citywide summary card, at middling values.
const CITY_CHEESE: Neighborhood['cheese'] = {
  type: 'swiss', reason: 'overindex', tastingNotes: [], rarity: 0, shape: { holes: 30, rindDarkness: 0.5, age: 0.5 },
}

function readParams(q: URLSearchParams): { slug: string | null; lang: Lang; format: ShareFormat; site: string } {
  const raw = q.get('slug'), lang = q.get('lang'), format = q.get('format') as ShareFormat
  const slug = raw === null || raw === '' || raw === CITY_IMAGE ? null : raw
  if (slug !== null && !/^[a-z0-9-]+$/.test(slug)) throw new Error(`render: bad slug "${slug}"`)
  if (lang !== 'en' && lang !== 'es') throw new Error(`render: lang must be en or es, got "${lang}"`)
  if (!FORMATS.includes(format)) throw new Error(`render: format must be ${FORMATS.join(', ')}, got "${format}"`)
  const site = q.get('site') ?? location.host
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(site)) throw new Error(`render: site must be a host, got "${site}"`)
  return { slug, lang, format, site }
}

interface CardText { tape: string; verdict: string; stats: ShareStat[] }

function cardText(hood: Neighborhood | null, city: City): CardText {
  if (!hood) {
    const cheeses = formatNumber(Object.keys(city.cheeseCounts).length)
    return {
      tape: t('title.tape'),
      verdict: t('summary.cityHeading'),
      stats: [
        { value: formatNumber(city.total), label: t('summary.requestsLabel') },
        { value: formatNumber(city.neighborhoods.length), label: t('summary.hoodsLabel', { cheeses }) },
      ],
    }
  }
  const ranked = city.neighborhoods.filter((n) => !n.nonResidential).length
  return { tape: hood.name, verdict: t('summary.verdict', { cheese: t(`cheese.${hood.cheese.type}`) }), stats: shareStats(hood, ranked, t) }
}

function card(text: CardText, format: ShareFormat, site: string): { root: HTMLElement; canvas: HTMLCanvasElement } {
  const root = el('main', `sc sc--${format}`)
  const head = el('header', 'sc__head')
  head.append(el('p', 'sc__tape', text.tape), el('h1', 'sc__verdict', text.verdict))
  const art = el('div', 'sc__art')
  const canvas = el('canvas', 'sc__cheese')
  art.append(canvas, el('p', 'sc__sticker', t('share.challenge')))
  const stats = el('div', 'sc__stats')
  for (const s of text.stats) {
    const chip = el('p', 'sc__stat')
    chip.append(el('span', 'sc__num', s.value), el('span', 'sc__label', s.label))
    stats.append(chip)
  }
  root.append(head, art, stats, el('p', 'sc__url', site))
  return { root, canvas }
}

/** Shrinks `node`'s font size from its CSS size until no word overflows its width and `fits()` holds. */
function fit(node: HTMLElement, fits: () => boolean = () => true): void {
  const max = parseFloat(getComputedStyle(node).fontSize)
  for (let size = max; size > max * 0.3; size *= 0.96) {
    node.style.fontSize = `${size}px`
    if (node.scrollWidth <= node.clientWidth && fits()) return
  }
}

const frames = (n: number) => new Promise<void>((done) => {
  const step = (left: number) => (left === 0 ? done() : requestAnimationFrame(() => step(left - 1)))
  step(n)
})

async function render(): Promise<void> {
  const { slug, lang, format, site } = readParams(new URLSearchParams(location.search))
  setLang(lang)
  const [city, hood] = await Promise.all([loadCity(), slug ? loadNeighborhood(slug) : null])
  const { root, canvas } = card(cardText(hood, city), format, site)
  document.querySelector('#card')!.replaceChildren(root)
  await Promise.all([document.fonts.load('40px "Bagel Fat One"'), document.fonts.load('700 16px "Space Mono"')])
  await document.fonts.ready

  const q = (sel: string) => root.querySelector<HTMLElement>(sel)!
  fit(q('.sc__tape'))
  // The words may not run into the numbers (they share a column in og and square) or crowd the cheese.
  fit(q('.sc__verdict'), () => q('.sc__head').getBoundingClientRect().bottom <= q('.sc__stat').getBoundingClientRect().top
    && q('.sc__art').clientHeight >= innerHeight * ART_MIN[format])

  const [{ buildCheese }, { createCheeseStage }] = await Promise.all([import('./cheese/CheeseModel.ts'), import('./cheese/stage.ts')])
  const view = createCheeseStage(canvas, null, { print: true })
  const cheese = buildCheese(hood?.cheese ?? CITY_CHEESE, hood?.slug ?? CITY_IMAGE, { style: 'print' })
  view.scene.add(cheese)
  view.frame([cheese], CHEESE_MARGIN)
  await frames(3) // the resize observer sizes the canvas, then a frame is drawn
  window.__renderReady = true
}

render().catch((err: unknown) => {
  console.error('Share render failed', err)
  window.__renderError = err instanceof Error ? err.message : String(err)
})

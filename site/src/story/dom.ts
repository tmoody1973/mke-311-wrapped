// Small DOM helpers shared by the chapters. Text always goes in as textContent (data is never HTML).
import { prefersReducedMotion } from '../fallback/capabilities.ts'
import { horizonSvg } from './horizon.ts'

/** Letters in the longest word: .display / .number size themselves so that word fits the column. */
export const longestWord = (text: string): number => Math.max(1, ...text.split(/\s+/).map((w) => [...w].length))

const FITTED = /\b(display|number)\b/

/** A request type's short display name (English `label`, Spanish `labelEs`); never blank: falls back to the raw title. */
export const requestLabel = (type: { title: string; label?: string; labelEs?: string } | undefined, lang: string): string =>
  (lang === 'es' ? type?.labelEs : type?.label) || type?.title || ''

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  if (text !== undefined && FITTED.test(className)) node.style.setProperty('--chars', String(longestWord(text)))
  return node
}

/** The card's 3D/picture area, with the cheese-sun-over-the-lake cutout underneath as the stand-in until a canvas arrives. */
export function stage(extraClass = ''): HTMLElement {
  const s = el('div', `card__stage ${extraClass}`.trim())
  s.innerHTML = horizonSvg()
  return s
}

export const reducedMotion = (): boolean => prefersReducedMotion()

/** Without WebGL: the pre-rendered picture (a share image) that goes in a stage instead of its canvas. */
export function still(src: string, alt: string): HTMLImageElement {
  const img = el('img', 'card__still')
  img.src = src
  img.alt = alt
  img.decoding = 'async'
  img.loading = 'lazy'
  return img
}

/**
 * Calls onChange(true/false) as `target` scrolls into / out of view or the tab is shown / hidden,
 * so a WebGL scene only draws while someone can see it. Returns a stop function.
 */
export function watchVisible(target: Element, onChange: (visible: boolean) => void): () => void {
  let inView = false
  const update = () => onChange(inView && document.visibilityState === 'visible')
  const io = new IntersectionObserver((entries) => {
    inView = entries.some((e) => e.isIntersecting)
    update()
  })
  io.observe(target)
  document.addEventListener('visibilitychange', update)
  return () => {
    io.disconnect()
    document.removeEventListener('visibilitychange', update)
  }
}

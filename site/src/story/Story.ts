import type { City, Neighborhood } from '../data/types.ts'
import type { Lang } from '../router.ts'
import type { t as translate } from '../i18n/i18n.ts'
import { reducedMotion } from './dom.ts'
import { playKinetic, stopKinetic } from './kinetic.ts'
import type { MapStage } from './mapStage.ts'

export interface StoryContext {
  city: City
  hood?: Neighborhood
  lang: Lang
  t: typeof translate
  /** The one shared map (pick and your-neighborhood chapters). */
  map: MapStage
  /** Switch the story to this neighborhood (URL, data, remount). */
  choose: (slug: string) => void
}

export interface Chapter {
  id: string
  /** Fill the card. Set el.dataset.surface ('paper' | 'yellow' | 'ink' | 'red' | 'blue'; small text on red or blue goes on a .chip); add a .card__copy and, optionally, a .card__stage. */
  render(el: HTMLElement, ctx: StoryContext): void
  enter?(): void
  leave?(): void
  /** Free what render/enter made (WebGL, observers). Called when the story is torn down or remounted. */
  dispose?(): void
}

const NEXT_KEYS = new Set(['ArrowDown', 'PageDown', ' '])
const PREV_KEYS = new Set(['ArrowUp', 'PageUp'])
const ARROW_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v15M5 12l7 7 7-7"/></svg>'

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/** Full-screen chapter cards in one vertical scroll-snap scroller. Touch swipe is native snap scrolling. */
export class Story {
  private readonly root: HTMLElement
  private readonly chapters: Chapter[]
  private scroller: HTMLElement | null = null
  private cards: HTMLElement[] = []
  private segments: HTMLElement[] = []
  private next: HTMLButtonElement | null = null
  private observer: IntersectionObserver | null = null
  private active = -1
  private pending: number | null = null

  constructor(root: HTMLElement, chapters: Chapter[]) {
    this.root = root
    this.chapters = chapters
  }

  mount(ctx: StoryContext): void {
    this.destroy()
    const scroller = document.createElement('main')
    scroller.className = 'story'
    scroller.setAttribute('aria-label', ctx.t('story.label'))
    this.cards = this.chapters.map((chapter) => this.renderCard(chapter, ctx))
    scroller.append(...this.cards)

    const progress = document.createElement('div')
    progress.className = 'story-progress'
    progress.setAttribute('aria-hidden', 'true')
    this.segments = this.cards.map(() => document.createElement('span'))
    progress.append(...this.segments)

    const next = document.createElement('button')
    next.type = 'button'
    next.className = 'story-next'
    next.setAttribute('aria-label', ctx.t('story.next'))
    next.innerHTML = ARROW_SVG
    next.addEventListener('click', () => this.step(1))

    this.root.classList.add('story-root')
    this.root.replaceChildren(scroller, progress, next)
    this.scroller = scroller
    this.next = next

    this.observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) this.activate(this.cards.indexOf(e.target as HTMLElement))
      },
      // The card across the middle fifth of the screen is the active one; a ratio threshold would never fire for a card taller than the screen.
      { root: scroller, rootMargin: '-40% 0px -40% 0px', threshold: 0 },
    )
    for (const card of this.cards) this.observer.observe(card)
    // Any scroll that settles (ours, or a wheel/swipe that interrupted ours) ends the key chain.
    scroller.addEventListener('scrollend', () => (this.pending = null))
    window.addEventListener('keydown', this.onKey)
  }

  goTo(index: number, opts: { instant?: boolean } = {}): void {
    if (!this.scroller || this.cards.length === 0) return
    const i = Math.max(0, Math.min(this.cards.length - 1, index))
    if (i === (this.pending ?? this.active)) return // already there or already headed there
    this.pending = i
    this.scroller.scrollTo({ top: this.cards[i].offsetTop, behavior: opts.instant || reducedMotion() ? 'auto' : 'smooth' })
  }

  destroy(): void {
    this.observer?.disconnect()
    window.removeEventListener('keydown', this.onKey)
    this.observer = null
    this.cards.forEach(stopKinetic)
    for (const chapter of this.chapters) chapter.dispose?.()
    this.active = -1
    this.pending = null
  }

  private step(delta: number): void {
    this.goTo((this.pending ?? this.active) + delta)
  }

  private renderCard(chapter: Chapter, ctx: StoryContext): HTMLElement {
    const el = document.createElement('section')
    el.className = 'card'
    el.id = `chapter-${chapter.id}`
    el.dataset.surface = 'paper'
    try {
      chapter.render(el, ctx)
    } catch (err) {
      console.error(`Chapter "${chapter.id}" failed to render`, err)
      const p = document.createElement('p')
      p.className = 'card__copy lede'
      p.textContent = ctx.t('error.chapter')
      el.replaceChildren(p)
    }
    return el
  }

  private activate(index: number): void {
    if (index < 0 || index === this.active) return
    const prev = this.active
    if (prev >= 0) {
      this.cards[prev].classList.remove('is-active')
      stopKinetic(this.cards[prev])
      this.chapters[prev].leave?.()
    }
    this.active = index
    if (this.pending === index) this.pending = null
    const card = this.cards[index]
    card.classList.add('is-active')
    this.root.dataset.surface = card.dataset.surface
    this.segments.forEach((s, i) => s.toggleAttribute('data-done', i <= index))
    if (this.next) this.next.hidden = index === this.cards.length - 1
    playKinetic(card)
    this.chapters[index].enter?.()
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return
    if (e.key === ' ' && e.target instanceof HTMLButtonElement) return // let Space press the button
    const back = PREV_KEYS.has(e.key) || (e.key === ' ' && e.shiftKey)
    if (back) this.step(-1)
    else if (NEXT_KEYS.has(e.key)) this.step(1)
    else if (e.key === 'Home') this.goTo(0)
    else if (e.key === 'End') this.goTo(this.cards.length - 1)
    else return
    e.preventDefault()
  }
}

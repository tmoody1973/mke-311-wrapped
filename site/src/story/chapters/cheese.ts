import type { Category, CheeseType, Neighborhood } from '../../data/types.ts'
import { formatNumber, t as tr } from '../../i18n/i18n.ts'
import { el, reducedMotion, stage, watchVisible } from '../dom.ts'
import type { Chapter, StoryContext } from '../Story.ts'

// Which request category a cheese stands for (pipeline/cheese.py CHEESE_BY_CATEGORY, reversed).
const CATEGORY_OF: Partial<Record<CheeseType, Category>> = {
  swiss: 'pothole', limburger: 'sanitation', smoked_gouda: 'lighting', colby: 'yard', brick: 'property',
}
// Framing margins around the finished cheese (and its crumbs). A cut cheese starts as the whole wheel,
// about twice the wedge's size, which overfilled a tight frame for the first ~1.5 s (T12): leave it room.
const WHEEL_MARGIN = 1.4
const MARGIN = 1.0

/** The line that says why this neighborhood got this cheese. */
export function reasonLine(hood: Neighborhood, t: typeof tr): string {
  const { type, reason } = hood.cheese
  const cat = CATEGORY_OF[type]
  if ((reason === 'overindex' || reason === 'largest') && cat) return t(`reason.${reason}.${cat}`, { name: hood.name })
  if (reason === 'permits') return t('reason.permits', { count: formatNumber(hood.newConstructionPermits) })
  if (reason === 'volume' || reason === 'quiet') return t(`reason.${reason}`, { name: hood.name })
  return ''
}

export function cheeseChapter(hood: Neighborhood): Chapter {
  let canvas: HTMLCanvasElement | null = null
  let counter: HTMLElement | null = null
  let started = false
  let cleanup: (() => void) | null = null

  async function start(): Promise<void> {
    const [{ buildCheese, cheeseParts, disposeCheese }, { revealTimeline }, { createCheeseStage }] = await Promise.all([
      import('../../cheese/CheeseModel.ts'), import('../../cheese/reveal.ts'), import('../../cheese/stage.ts')])
    if (!canvas || !counter) return // disposed while loading
    const view = createCheeseStage(canvas, null) // transparent: the card's surface shows through
    canvas.parentElement?.querySelector('.horizon')?.remove() // the stand-in picture would show through too
    const cheese = buildCheese(hood.cheese, hood.slug)
    view.scene.add(cheese)
    view.frame([cheese], cheeseParts(cheese).rest ? WHEEL_MARGIN : MARGIN) // measured on the finished cheese, before the reveal moves it
    const out = counter
    const tl = revealTimeline(cheese, { reducedMotion: reducedMotion(), onCount: (n) => (out.textContent = tr('cheese.holes', { count: formatNumber(n) })) })
    const stopWatching = watchVisible(canvas, (visible) => (visible ? view.resume() : view.pause()))
    cleanup = () => {
      tl.kill()
      stopWatching()
      disposeCheese(cheese)
      view.dispose()
    }
  }

  return {
    id: 'cheese',
    render(card, { city, lang, t }: StoryContext) {
      card.dataset.surface = 'cream'
      const name = t(`cheese.${hood.cheese.type}`)
      const rarest = hood.cheese.rarity === Math.min(...Object.values(city.cheeseCounts))
      const notes = [...new Set(hood.cheese.tastingNotes.map((n) => n[lang]))] // two request types can share a note
      counter = el('p', 'cheese__holes') // filled by the reveal as the holes punch in
      const copy = el('div', 'card__copy')
      copy.append(
        el('p', 'lede', t('cheese.kicker', { name: hood.name })),
        el('h2', 'display kinetic', name),
        el('p', '', reasonLine(hood, t)),
      )
      if (notes.length) copy.append(el('p', '', t('cheese.notes', { notes: notes.join(', ') })))
      copy.append(
        el('p', 'note', t(rarest ? 'cheese.rarest' : 'cheese.rarity',
          { count: formatNumber(hood.cheese.rarity), of: formatNumber(city.neighborhoods.length), cheese: name })),
      )
      const s = stage('card__stage--cheese')
      canvas = el('canvas', 'cheese-canvas')
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', t('cheese.label', { cheese: name, name: hood.name }))
      s.append(canvas, counter, el('p', 'cheese__holes-note note', t('cheese.holesNote')))
      card.append(copy, s)
    },
    enter() {
      if (started) return
      started = true
      start().catch((err) => {
        console.error('Cheese failed to start; the card keeps its picture instead', err)
        canvas?.remove()
      })
    },
    dispose() {
      cleanup?.()
      cleanup = null
      canvas = null
      counter = null
    },
  }
}

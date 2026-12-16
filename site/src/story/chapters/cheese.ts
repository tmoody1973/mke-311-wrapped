import type { Category, CheeseType, Neighborhood } from '../../data/types.ts'
import { formatNumber, t as tr } from '../../i18n/i18n.ts'
import { el, reducedMotion, stage, watchVisible } from '../dom.ts'
import type { Chapter, StoryContext } from '../Story.ts'

// Which request category a cheese stands for (pipeline/cheese.py CHEESE_BY_CATEGORY, reversed).
const CATEGORY_OF: Partial<Record<CheeseType, Category>> = {
  swiss: 'pothole', limburger: 'sanitation', smoked_gouda: 'lighting', colby: 'yard', brick: 'property',
}
// Framing margins around the finished cheese (and its crumbs). A cut cheese starts as the whole wheel,
// several times the wedge's size, so the camera starts wide and pushes in on the wedge once it is cut
// free. A fixed wide frame left the finished wedge small, with an empty band above it (T13a).
const WHEEL_MARGIN = 2.4
const MARGIN = 0.85 // the box includes stray crumbs, so a hair under 1 still clears the wedge itself
const PUSH_IN = 1.1 // seconds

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
    // Measured on the finished cheese, before the reveal moves it. Only a rolling wheel needs the wide
    // start; with reduced motion the finished cheese appears at once in the tight frame.
    const wheel = cheeseParts(cheese).rest !== null && !reducedMotion()
    view.frame([cheese], wheel ? WHEEL_MARGIN : MARGIN)
    const out = counter
    const tl = revealTimeline(cheese, { reducedMotion: reducedMotion(), onCount: (n) => (out.textContent = tr('cheese.holes', { count: formatNumber(n) })) })
    if (wheel) {
      const zoom = { margin: WHEEL_MARGIN }
      tl.to(zoom, { margin: MARGIN, duration: PUSH_IN, ease: 'power2.inOut', onUpdate: () => view.setMargin(zoom.margin) }, 'cut')
    }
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
      card.dataset.surface = 'blue' // every cheese swatch, pale curds to dark gouda, reads on riso blue
      const name = t(`cheese.${hood.cheese.type}`)
      const rarest = hood.cheese.rarity === Math.min(...Object.values(city.cheeseCounts))
      const notes = [...new Set(hood.cheese.tastingNotes.map((n) => n[lang]))] // two request types can share a note
      counter = el('p', 'cheese__holes') // filled by the reveal as the holes punch in
      // Small text can't sit on blue (paper on blue is 4.05 : 1), so it goes on a paper label.
      const label = el('div', 'chip cheese__label')
      label.append(el('p', '', reasonLine(hood, t)))
      if (notes.length) label.append(el('p', '', t('cheese.notes', { notes: notes.join(', ') })))
      label.append(el('p', 'note', t(rarest ? 'cheese.rarest' : 'cheese.rarity',
        { count: formatNumber(hood.cheese.rarity), of: formatNumber(city.neighborhoods.length), cheese: name })))
      const copy = el('div', 'card__copy')
      copy.append(
        el('p', 'tape tape--name', t('cheese.kicker', { name: hood.name })),
        el('h2', 'display kinetic', name),
        label,
      )
      const s = stage('card__stage--cheese')
      canvas = el('canvas', 'cheese-canvas')
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', t('cheese.label', { cheese: name, name: hood.name }))
      const tally = el('div', 'cheese__tally')
      tally.append(counter, el('p', 'chip note', t('cheese.holesNote')))
      s.append(canvas, tally)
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

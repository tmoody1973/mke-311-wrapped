import './design/tokens.css'
import './design/base.css'
import { loadCity, loadMap, loadNeighborhood } from './data/load.ts'
import { setLang, t } from './i18n/i18n.ts'
import { detectLang } from './router.ts'
import { placeholderChapters } from './story/placeholders.ts'
import { Story } from './story/Story.ts'

async function main(app: HTMLElement): Promise<void> {
  const lang = detectLang(navigator.languages, location.pathname)
  setLang(lang)
  document.title = t('site.title')
  try {
    const city = await loadCity()
    new Story(app, placeholderChapters).mount({ city, lang, t })
  } catch (err) {
    console.error('Story failed to start', err)
    const p = document.createElement('p')
    p.className = 'lede'
    p.setAttribute('role', 'alert')
    p.textContent = t('error.load')
    app.replaceChildren(p)
  }
}

// ponytail: dev view until Task 13 puts the map in the story. `?map` = the citywide map full screen,
// `?map=<slug>` = flown to that neighborhood with its own dots. The scene is on window.__map.
async function mapView(app: HTMLElement, slug: string): Promise<void> {
  const [{ MapScene }, city, geo] = await Promise.all([import('./map/MapScene.ts'), loadCity(), loadMap()])
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display:block;position:fixed;inset:0;width:100vw;height:100dvh'
  app.replaceChildren(canvas)
  const map = new MapScene(canvas, geo, city)
  if (slug) {
    map.showNeighborhoodDots(await loadNeighborhood(slug))
    await map.flyTo(slug, { instant: true })
  }
}

// ponytail: dev view until Task 13 puts the cheese in the story. `?cheese` = all seven side by side;
// `?cheese=swiss&holes=12,60&rind=0.1,0.9&age=0.1,0.9` = one Swiss per comma value; `&reveal` loops
// the reveal. Groups are on window.__cheese.
async function cheeseView(app: HTMLElement, q: URLSearchParams): Promise<void> {
  const [{ Group }, { buildCheese }, { revealTimeline }, { createCheeseStage }, { CHEESE_TYPES }] = await Promise.all([
    import('three'), import('./cheese/CheeseModel.ts'), import('./cheese/reveal.ts'), import('./cheese/stage.ts'),
    import('./cheese/params.ts')])
  const canvas = document.createElement('canvas')
  canvas.style.cssText = 'display:block;position:fixed;inset:0;width:100vw;height:100dvh'
  app.replaceChildren(canvas)
  const list = (k: string, d: number) => (q.get(k) ?? String(d)).split(',').map(Number)
  const [holes, rind, age] = [list('holes', 24), list('rind', 0.5), list('age', 0.5)]
  const one = CHEESE_TYPES.find((c) => c === q.get('cheese'))
  const types = one ? holes.map(() => one) : CHEESE_TYPES
  const stage = createCheeseStage(canvas)
  const cols = innerWidth < innerHeight ? 2 : types.length
  const groups = types.map((type, i) => {
    const at = (k: number[]) => k[Math.min(i, k.length - 1)]
    const g = buildCheese({ type, reason: 'dev', tastingNotes: [], rarity: 0,
      shape: { holes: at(holes), rindDarkness: at(rind), age: at(age) } }, `dev-${i}`)
    const slot = new Group() // the reveal owns the cheese's own position, so place a parent instead
    slot.position.set((i % cols) * 3.6, 0, Math.floor(i / cols) * 3.6)
    slot.add(g)
    stage.scene.add(slot)
    return g
  })
  stage.frame(groups.map((g) => g.parent!))
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const play = (): void => {
    groups.forEach((g, i) => {
      const tl = revealTimeline(g, { reducedMotion: reduced, onCount: () => {} })
      if (i === 0) void tl.then(() => setTimeout(play, 1200))
    })
  }
  if (q.has('reveal') && !reduced) play()
  ;(window as unknown as { __cheese?: unknown }).__cheese = { groups, stage }
}

const app = document.querySelector<HTMLElement>('#app')!
const query = new URLSearchParams(location.search)
// Dev views never ship: in a production build import.meta.env.DEV is false and they drop out.
const devView = !import.meta.env.DEV ? null
  : query.has('cheese') ? cheeseView(app, query)
  : query.has('map') ? mapView(app, query.get('map') ?? '') : null
void (devView === null
  ? main(app)
  : devView.catch((err) => {
      console.error('Dev view failed to start', err)
      app.textContent = t('error.load')
    }))

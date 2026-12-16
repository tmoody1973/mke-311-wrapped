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

const app = document.querySelector<HTMLElement>('#app')!
const mapParam = new URLSearchParams(location.search).get('map')
void (mapParam === null
  ? main(app)
  : mapView(app, mapParam).catch((err) => {
      console.error('Map view failed to start', err)
      app.textContent = t('error.load')
    }))

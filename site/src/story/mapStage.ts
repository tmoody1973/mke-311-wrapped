// One map for the whole story: one canvas, one WebGL context, one MapScene. The pick and
// your-neighborhood chapters borrow it by moving the canvas into their stage on enter. It only
// draws while on screen. All map use goes through the MapScene API.
import { loadMap } from '../data/load.ts'
import type { City, MapGeo, Neighborhood } from '../data/types.ts'
import type { MapScene } from '../map/MapScene.ts'
import { hasWebGL, isRendererFailure } from '../fallback/capabilities.ts'
import { t } from '../i18n/i18n.ts'
import { el, watchVisible } from './dom.ts'

const svg = (path: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
const ZOOM_STEP = 1.6 // one press of + or −
const HINT_KEY = 'map.twoFinger.seen'
const HINT_MS = 3500

const CLOSE_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'

export type MapMode =
  /** onFail: three.js could not start here (WebGL there but unusable): the chapter shows its picture instead. */
  | { kind: 'pick'; onPick: (slug: string) => void; onFail: () => void }
  | { kind: 'hood'; hood: Neighborhood; describeDot: (index: number) => string[]; closeLabel: string; mapLabel: string; onFail: () => void }

let geo: Promise<MapGeo> | null = null
/** map.json, fetched once (the map and "Use my location" both need it). */
export const loadGeo = (): Promise<MapGeo> => (geo ??= loadMap().catch((err) => { geo = null; throw err }))

export class MapStage {
  private readonly canvas = el('canvas', 'map-canvas')
  private readonly popup = el('div', 'map-popup')
  private readonly credit = el('small', 'map-credit', t('map.credit')) // ODbL: credit where the buildings show
  private readonly controls = el('div', 'map-controls')
  private readonly hint = el('p', 'map-hint', t('map.twoFinger'))
  private scene: Promise<MapScene> | null = null
  private mode: MapMode | null = null
  private visible = false
  private keyDot = -1 // the dot Enter showed last (keyboard readers step through them)
  private readonly city: City

  constructor(city: City) {
    this.city = city
    // Named by its first line; the close button, which takes focus, is described by every line.
    this.popup.setAttribute('role', 'group')
    this.popup.setAttribute('aria-labelledby', 'map-popup-0')
    this.popup.hidden = true
    this.canvas.addEventListener('keydown', this.onCanvasKey)
    this.canvas.addEventListener('pointerdown', this.onCanvasTouch)
    this.hint.setAttribute('role', 'status')
    this.hint.hidden = true
    this.controls.append(
      this.button('map.zoomIn', svg('M12 5v14M5 12h14'), (m) => m.zoomBy(ZOOM_STEP)),
      this.button('map.zoomOut', svg('M5 12h14'), (m) => m.zoomBy(1 / ZOOM_STEP)),
      this.button('map.reset', svg('M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4'), (m) => void m.resetView()),
    )
    this.popup.addEventListener('keydown', (e) => e.key === 'Escape' && this.closePopup())
    watchVisible(this.canvas, (visible) => {
      this.visible = visible
      this.scene?.then((m) => (visible ? m.resume() : m.pause()), () => {}) // a failed map is handled in show()
    })
  }

  /** Starts loading three.js and the map in the background. Safe to call often. */
  preload(): Promise<MapScene> {
    return (this.scene ??= Promise.all([import('../map/MapScene.ts'), loadGeo()]).then(([{ MapScene }, g]) => {
      const map = new MapScene(this.canvas, g, this.city)
      map.onHoodTap((slug) => this.mode?.kind === 'pick' && this.mode.onPick(slug))
      map.onDotTap((i) => this.showPopup(map, i))
      map.onMove(() => this.closePopup()) // the popup would point at where its dot was
      if (!this.visible) map.pause() // preloaded off screen: draw nothing until a chapter shows it
      return map
    }).catch((err) => {
      this.scene = null
      throw err
    }))
  }

  /** Moves the map into `host` and sets it up for `mode`. */
  async show(host: HTMLElement, mode: MapMode): Promise<void> {
    this.mode = mode
    this.popup.hidden = true
    if (!hasWebGL()) return this.fail(mode) // three.js already failed on this browser: don't try again
    if (this.canvas.parentElement !== host) host.append(this.canvas, this.popup, this.credit, this.controls, this.hint)
    try {
      const map = await this.preload()
      if (this.mode !== mode) return // another chapter took the map meanwhile
      map.showNeighborhoodDots(mode.kind === 'hood' ? mode.hood : null)
      this.keyboard(mode)
      await map.flyTo(mode.kind === 'hood' ? mode.hood.slug : null)
    } catch (err) {
      if (!isRendererFailure()) console.error('Map failed to start; the card shows its picture instead', err) // else logged
      this.fail(mode)
    }
  }

  private fail(mode: MapMode): void {
    this.canvas.remove()
    this.credit.remove()
    this.popup.remove()
    this.controls.remove()
    this.hint.remove()
    mode.onFail()
  }

  /** A map button: its i18n label is its accessible name (and tooltip); the icon is decoration. */
  private button(key: string, icon: string, act: (map: MapScene) => void): HTMLButtonElement {
    const b = el('button', 'map-controls__button')
    b.type = 'button'
    b.innerHTML = icon
    b.setAttribute('aria-label', t(key))
    b.title = t(key)
    b.addEventListener('click', () => {
      this.closePopup()
      void this.scene?.then(act, () => {}) // a failed map is handled in show()
    })
    return b
  }

  /** The first finger on the map, on a touch screen: once per browser, say that two fingers move it. */
  private readonly onCanvasTouch = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' || !matchMedia('(pointer: coarse)').matches || hintSeen()) return
    markHintSeen()
    this.hint.hidden = false
    setTimeout(() => (this.hint.hidden = true), HINT_MS)
  }

  /** With dots, the map is a button: Enter (or Space) shows the next request, Escape closes it. */
  private keyboard(mode: MapMode): void {
    const dots = mode.kind === 'hood' && mode.hood.dots.length > 0
    this.keyDot = -1
    this.canvas.tabIndex = dots ? 0 : -1
    this.canvas.setAttribute('role', dots ? 'button' : 'img')
    this.canvas.setAttribute('aria-label', dots && mode.kind === 'hood' ? mode.mapLabel : t('map.label'))
  }

  private readonly onCanvasKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') return this.closePopup()
    if ((e.key !== 'Enter' && e.key !== ' ') || this.mode?.kind !== 'hood' || !this.scene) return
    e.preventDefault()
    e.stopPropagation() // Space is the story's "next chapter" key everywhere else
    const n = this.mode.hood.dots.length
    void this.scene.then((map) => {
      const box = this.canvas.getBoundingClientRect()
      // The next dot that is on screen (any, if none is).
      for (let k = 1; k <= n; k++) {
        const i = (this.keyDot + k) % n
        const p = map.dotScreenPoint(i)
        if (k === n || (p && p[0] >= box.left && p[0] <= box.right && p[1] >= box.top && p[1] <= box.bottom)) {
          this.keyDot = i
          break
        }
      }
      this.showPopup(map, this.keyDot)
      this.popup.querySelector('button')?.focus()
    })
  }

  /** Hides the popup; if focus was in it, gives it back to the map. */
  private closePopup(): void {
    const hadFocus = this.popup.contains(document.activeElement)
    this.popup.hidden = true
    if (hadFocus) this.canvas.focus()
  }

  private showPopup(map: MapScene, index: number): void {
    const mode = this.mode
    const host = this.canvas.parentElement
    const at = map.dotScreenPoint(index)
    if (mode?.kind !== 'hood' || !host || !at) return
    const close = el('button', 'map-popup__close')
    close.innerHTML = CLOSE_SVG // an icon, not a glyph: the only words are the i18n aria-label
    close.type = 'button'
    close.setAttribute('aria-label', mode.closeLabel)
    close.addEventListener('click', () => this.closePopup())
    const [title, ...rest] = mode.describeDot(index)
    const lines = [el('strong', '', title), ...rest.map((line) => el('span', '', line))]
    lines.forEach((line, i) => (line.id = `map-popup-${i}`))
    close.setAttribute('aria-describedby', lines.map((l) => l.id).join(' '))
    this.popup.replaceChildren(...lines, close)
    const box = host.getBoundingClientRect()
    // Keep the popup inside the stage: centered over the dot, flipped below it near the top edge.
    this.popup.style.setProperty('--x', `${Math.min(Math.max(at[0] - box.left, 120), box.width - 120)}px`)
    this.popup.style.setProperty('--y', `${at[1] - box.top}px`)
    this.popup.classList.toggle('is-below', at[1] - box.top < 140)
    this.popup.hidden = false
  }
}

let hintShown = false // when storage is off (private mode), once per page
const hintSeen = (): boolean => {
  try { return hintShown || localStorage.getItem(HINT_KEY) === '1' } catch { return hintShown }
}
const markHintSeen = (): void => {
  hintShown = true
  try { localStorage.setItem(HINT_KEY, '1') } catch { /* storage off: the flag above covers this page */ }
}

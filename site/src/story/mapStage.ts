// One map for the whole story: one canvas, one WebGL context, one MapScene. The pick and
// your-neighborhood chapters borrow it by moving the canvas into their stage on enter. It only
// draws while on screen. All map use goes through the MapScene API.
import { loadMap } from '../data/load.ts'
import type { City, MapGeo, Neighborhood } from '../data/types.ts'
import type { MapScene } from '../map/MapScene.ts'
import { t } from '../i18n/i18n.ts'
import { el, watchVisible } from './dom.ts'

const CLOSE_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'

export type MapMode =
  | { kind: 'pick'; onPick: (slug: string) => void }
  | { kind: 'hood'; hood: Neighborhood; describeDot: (index: number) => string[]; closeLabel: string }

let geo: Promise<MapGeo> | null = null
/** map.json, fetched once (the map and "Use my location" both need it). */
export const loadGeo = (): Promise<MapGeo> => (geo ??= loadMap().catch((err) => { geo = null; throw err }))

export class MapStage {
  private readonly canvas = el('canvas', 'map-canvas')
  private readonly popup = el('div', 'map-popup')
  private readonly credit = el('small', 'map-credit', t('map.credit')) // ODbL: credit where the buildings show
  private scene: Promise<MapScene> | null = null
  private mode: MapMode | null = null
  private visible = false
  private readonly city: City

  constructor(city: City) {
    this.city = city
    this.popup.setAttribute('role', 'status')
    this.popup.hidden = true
    watchVisible(this.canvas, (visible) => {
      this.visible = visible
      void this.scene?.then((m) => (visible ? m.resume() : m.pause()))
    })
  }

  /** Starts loading three.js and the map in the background. Safe to call often. */
  preload(): Promise<MapScene> {
    return (this.scene ??= Promise.all([import('../map/MapScene.ts'), loadGeo()]).then(([{ MapScene }, g]) => {
      const map = new MapScene(this.canvas, g, this.city)
      map.onHoodTap((slug) => this.mode?.kind === 'pick' && this.mode.onPick(slug))
      map.onDotTap((i) => this.showPopup(map, i))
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
    if (this.canvas.parentElement !== host) host.append(this.canvas, this.popup, this.credit)
    try {
      const map = await this.preload()
      if (this.mode !== mode) return // another chapter took the map meanwhile
      map.showNeighborhoodDots(mode.kind === 'hood' ? mode.hood : null)
      await map.flyTo(mode.kind === 'hood' ? mode.hood.slug : null)
    } catch (err) {
      console.error('Map failed to start; the card keeps its picture instead', err)
      this.canvas.remove()
      this.credit.remove()
    }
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
    close.addEventListener('click', () => (this.popup.hidden = true))
    const [title, ...rest] = mode.describeDot(index)
    this.popup.replaceChildren(el('strong', '', title), ...rest.map((line) => el('span', '', line)), close)
    const box = host.getBoundingClientRect()
    // Keep the popup inside the stage: centered over the dot, flipped below it near the top edge.
    this.popup.style.setProperty('--x', `${Math.min(Math.max(at[0] - box.left, 120), box.width - 120)}px`)
    this.popup.style.setProperty('--y', `${at[1] - box.top}px`)
    this.popup.classList.toggle('is-below', at[1] - box.top < 140)
    this.popup.hidden = false
  }
}

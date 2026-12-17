// The city as a paper model: tinted ground, building masses, request dots. All unlit (MeshBasicMaterial;
// building faces carry baked print tones, see buildings.ts). Units and axes: geometry.ts (1 unit = 1 km, north = -z).
import { Box3, Color, Fog, InstancedMesh, Line, LineBasicMaterial, LineSegments, Mesh, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { loadBuildings, loadDots } from '../data/load.ts'
import { CATEGORY_ORDER, type City, type MapGeo, type Neighborhood } from '../data/types.ts'
import { rendererFailed } from '../fallback/capabilities.ts'
import { t } from '../i18n/i18n.ts'
import { CATEGORY_SWATCH, decodeDots, dotCategories, paintDots } from './dots.ts'
import { downtownRect, hoodsRect, PHONE_MAX_WIDTH, toScene } from './geometry.ts'
import { cityFraming, easeOutExpo, fitPosition } from './camera.ts'
import { BuildingLayer } from './buildingLayer.ts'
import { buildDots, buildGround, buildingTones, buildOutline, buildStreets, buildTiles, cssColor, DOT_Y, paintTiles, type Tiles } from './layers.ts'
import { instanceOnScreen, nearestInstance, tileAt } from './pick.ts'

const FLIGHT_MS = 1600
const DIM_OTHERS = 0.3 // how much of their tint the tiles that aren't the selected neighborhood keep
const DIM_SKYLINE = 0.3 // opacity of the skyline around a selected neighborhood
const LIFT_CITY = 8 // height exaggeration: towers need it to read from across the city...
const LIFT_HOOD = 2.5 // ...houses up close much less
const DIM_DOTS = 0.2 // brightness of dots outside the highlighted category
const TAP_PX = 22 // a tap within this many CSS px of a dot hits it (44 px target)
const HOOD_DOT_RADIUS = 0.018 // km: small enough to sit between houses; taps use TAP_PX, not this
const DOWNTOWN_TOP = 0.1 // km: framing height for downtown's towers (before the LIFT_CITY exaggeration)
const CITY_TOP = 0.02 // km: height of the box the citywide view fits (the ground; towers poke past it harmlessly)
const HOOD_TOP = 0.03 // km: framing height for a flown-to neighborhood (its buildings, exaggerated)
interface Flight {
  start: number
  fromPos: Vector3; toPos: Vector3; fromTarget: Vector3; toTarget: Vector3
  fromDims: number[]; toDims: number[]; fromZoom: number; toZoom: number
  done: () => void
}

export class MapScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(35, 1, 0.1, 400)
  private readonly target = new Vector3()
  private readonly tiles: Tiles
  private readonly swatches: Color[]
  private readonly resize: ResizeObserver
  private readonly buildings: BuildingLayer
  private readonly streets: LineSegments
  private dims: number[]
  private zoom = 0 // 0 = citywide, 1 = in a neighborhood: drives skyline tone and height exaggeration
  private flight: Flight | null = null
  private slug: string | null = null
  private category: number | null = null
  private cityDots: InstancedMesh | null = null
  private cityCats: Uint8Array | null = null
  private hoodDots: InstancedMesh | null = null
  private hoodCats: number[] = []
  private outline: LineSegments | null = null
  private tapListeners: ((dotIndex: number) => void)[] = []
  private hoodTapListeners: ((slug: string) => void)[] = []
  private running = false
  private pointerStart: [number, number] | null = null
  private disposed = false

  private readonly canvas: HTMLCanvasElement
  private readonly geo: MapGeo
  private readonly city: City

  constructor(canvas: HTMLCanvasElement, geo: MapGeo, city: City) {
    this.canvas = canvas
    this.geo = geo
    this.city = city
    let renderer: WebGLRenderer | undefined
    let resize: ResizeObserver | undefined
    try {
      this.renderer = renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', t('map.label'))
      const bg = cssColor('--map-bg')
      this.scene.background = bg
      this.scene.fog = new Fog(bg, 30, 90)
      this.tiles = buildTiles(geo, city)
      this.dims = this.tiles.slugs.map(() => 1)
      this.swatches = CATEGORY_SWATCH.map(cssColor)
      this.buildings = new BuildingLayer(geo.bounds, buildingTones(), loadBuildings)
      this.streets = buildStreets(geo)
      this.scene.add(this.tiles.mesh, ...buildGround(geo), this.streets, this.buildings.group)
      this.resize = resize = new ResizeObserver(() => this.onResize())
      this.resize.observe(canvas)
      this.onResize()
      canvas.addEventListener('pointerdown', this.onPointerDown)
      canvas.addEventListener('pointerup', this.onPointerUp)
      this.resume()
    } catch (err) { // free the half-built map (the chapter shows its picture instead)
      resize?.disconnect()
      canvas.removeEventListener('pointerdown', this.onPointerDown)
      canvas.removeEventListener('pointerup', this.onPointerUp)
      rendererFailed(err, renderer)
      throw err
    }
    void this.loadCityDots()
    this.buildings.loadSkyline().catch((err) => console.error('Map: skyline failed to load; the map shows without it', err))
    // For dev tools, the paprika harness and the e2e dot-tap test (Playwright runs the dev server). Not in production.
    if (import.meta.env.DEV) (window as unknown as { __map?: MapScene }).__map = this
  }

  /** Frames one neighborhood (dimming the rest), or the whole city for null. */
  flyTo(slug: string | null, opts: { instant?: boolean } = {}): Promise<void> {
    const i = slug === null ? -1 : this.tiles.slugs.indexOf(slug)
    if (slug !== null && i < 0) return Promise.reject(new Error(`Map: unknown neighborhood ${slug}`))
    this.slug = slug
    const toDims = this.tiles.slugs.map((_, j) => (i < 0 || j === i ? 1 : DIM_OTHERS))
    this.setOutline(i)
    this.buildings.show(slug, i).catch((err) => console.error(`Map: buildings of ${slug} failed to load`, err))
    const toZoom = i < 0 ? 0 : 1
    const { pos, target } = this.framing(i)
    this.flight?.done()
    this.flight = null
    const instant = opts.instant || matchMedia('(prefers-reduced-motion: reduce)').matches
    if (instant) {
      this.place(pos, target, toDims, toZoom)
      return Promise.resolve()
    }
    return new Promise((done) => {
      this.flight = {
        start: performance.now(), fromPos: this.camera.position.clone(), toPos: pos,
        fromTarget: this.target.clone(), toTarget: target, fromDims: [...this.dims], toDims,
        fromZoom: this.zoom, toZoom, done,
      }
    })
  }

  /** Dims every dot whose category isn't `cat` (an index into CATEGORY_ORDER); null shows all. */
  highlightCategory(cat: number | null): void {
    this.category = cat
    if (this.cityDots && this.cityCats) this.colorDots(this.cityDots, this.cityCats)
    if (this.hoodDots) this.colorDots(this.hoodDots, this.hoodCats)
  }

  /** Swaps the citywide dots for this neighborhood's own (tappable) dots; null restores the citywide view. */
  showNeighborhoodDots(hood: Neighborhood | null): void {
    if (this.hoodDots) this.release(this.hoodDots)
    this.hoodDots = null
    if (this.cityDots) this.cityDots.visible = hood === null
    if (hood === null) return
    const y = DOT_Y
    const xyz = new Float32Array(hood.dots.length * 3)
    hood.dots.forEach((d, k) => {
      const [x, z] = toScene(d.x, d.y, this.geo.bounds)
      xyz.set([x, y, z], k * 3)
    })
    this.hoodCats = hood.dots.map((d) => CATEGORY_ORDER.indexOf(this.city.requestTypes[d.t]?.category ?? 'other'))
    this.hoodDots = buildDots('hood-dots', xyz, HOOD_DOT_RADIUS, true)
    this.colorDots(this.hoodDots, this.hoodCats)
    this.scene.add(this.hoodDots)
  }

  /** Called with an index into the shown neighborhood's `dots` when one is tapped. */
  onDotTap(cb: (dotIndex: number) => void): void {
    this.tapListeners.push(cb)
  }

  /** Called with a neighborhood's slug when its tile is tapped (and no dot was hit). */
  onHoodTap(cb: (slug: string) => void): void { this.hoodTapListeners.push(cb) }

  /** Client px of the shown neighborhood's dot `index`, or null (none shown / out of range). For tests and popups. */
  dotScreenPoint(index: number): [number, number] | null {
    if (!this.hoodDots || index < 0 || index >= this.hoodDots.count) return null
    return instanceOnScreen(this.hoodDots, index, this.camera, this.canvas.getBoundingClientRect())
  }

  /** Stops drawing (off-screen, hidden tab). A flight in progress finishes on resume. */
  pause(): void {
    this.running = false
    this.renderer.setAnimationLoop(null)
  }

  resume(): void {
    if (this.running || this.disposed) return
    this.running = true
    this.renderer.setAnimationLoop(() => this.frame())
  }

  dispose(): void {
    this.disposed = true
    this.flight?.done()
    this.flight = null
    this.pause()
    this.buildings.dispose()
    this.resize.disconnect()
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.scene.traverse((o) => {
      if (o instanceof InstancedMesh) o.dispose() // instanceMatrix + instanceColor buffers
      if (o instanceof Mesh || o instanceof Line) {
        o.geometry.dispose()
        ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose())
      }
    })
    this.renderer.dispose()
    this.tapListeners = []
    this.hoodTapListeners = []
    const w = window as unknown as { __map?: MapScene }
    if (w.__map === this) delete w.__map
  }

  private async loadCityDots(): Promise<void> {
    try {
      const view = await loadDots()
      if (this.disposed) return
      const xy = decodeDots(view, this.geo.bounds)
      const xyz = new Float32Array((xy.length / 2) * 3)
      for (let k = 0; k < xy.length / 2; k++) {
        const [x, z] = toScene(xy[k * 2], xy[k * 2 + 1], this.geo.bounds)
        xyz.set([x, DOT_Y, z], k * 3)
      }
      this.cityCats = dotCategories(view)
      this.cityDots = buildDots('dots', xyz, 0.016, false)
      this.cityDots.visible = this.hoodDots === null
      this.colorDots(this.cityDots, this.cityCats)
      this.scene.add(this.cityDots)
    } catch (err) {
      console.error('Map: request dots failed to load; the map shows without them', err) // ponytail: tiles still tell the story
    }
  }

  private colorDots(mesh: InstancedMesh, cats: ArrayLike<number>): void {
    paintDots(mesh, cats, this.swatches, this.category, DIM_DOTS)
  }

  private setOutline(i: number): void {
    if (this.outline) this.release(this.outline)
    this.outline = null
    if (i < 0) return
    this.outline = buildOutline(this.geo.neighborhoods[i].rings, this.geo.bounds)
    this.scene.add(this.outline)
  }

  private release(o: Mesh | LineSegments): void {
    this.scene.remove(o)
    if (o instanceof InstancedMesh) o.dispose() // geometry and material are not included: freed below
    o.geometry.dispose()
    ;(o.material as { dispose(): void }).dispose()
  }

  /** Camera position and target that fit tile i (or the whole city for -1) in view. */
  private framing(i: number): { pos: Vector3; target: Vector3 } {
    if (i < 0) return cityFraming(this.camera, this.cityBox(), this.downtown(), this.canvas.clientWidth < PHONE_MAX_WIDTH, this.cityPoints())
    const box = new Box3()
    for (const ring of this.geo.neighborhoods[i].rings)
      for (const [x, y] of ring) {
        const [sx, sz] = toScene(x, y, this.geo.bounds)
        box.expandByPoint(new Vector3(sx, 0, sz)).expandByPoint(new Vector3(sx, HOOD_TOP, sz))
      }
    const target = box.getCenter(new Vector3()).setY(0)
    return { pos: fitPosition(this.camera, box, target, 0.8), target }
  }

  /** Every neighborhood ring point on the ground, in scene units: the outline the wide citywide view fits. */
  private cityPoints(): Vector3[] {
    return this.geo.neighborhoods.flatMap((h) => h.rings.flat()).map(([x, y]) => {
      const [sx, sz] = toScene(x, y, this.geo.bounds)
      return new Vector3(sx, 0, sz)
    })
  }

  /** The built-up city (every neighborhood), not the board and lake around it: the citywide view fits this tightly. */
  private cityBox(): Box3 {
    const r = hoodsRect(this.geo.neighborhoods, this.geo.bounds)
    return r ? new Box3(new Vector3(r[0], 0, r[1]), new Vector3(r[2], CITY_TOP, r[3])) : new Box3().setFromObject(this.tiles.mesh)
  }

  /** The downtown core as a box, tall enough for its exaggerated towers (see DOWNTOWN_HOODS). */
  private downtown(): Box3 | null {
    const r = downtownRect(this.geo.neighborhoods, this.geo.bounds)
    return r && new Box3(new Vector3(r[0], 0, r[1]), new Vector3(r[2], DOWNTOWN_TOP * LIFT_CITY, r[3]))
  }

  private place(pos: Vector3, target: Vector3, dims: number[], zoom: number): void {
    this.camera.position.copy(pos)
    this.target.copy(target)
    this.camera.lookAt(this.target)
    const d = pos.distanceTo(target)
    ;(this.scene.fog as Fog).near = d * 0.9
    ;(this.scene.fog as Fog).far = d * 3
    this.camera.near = d * 0.02 // tight near plane: the ground layers are only meters apart
    this.camera.updateProjectionMatrix()
    this.dims = dims
    paintTiles(this.tiles, dims)
    this.zoom = zoom
    this.buildings.setSkylineOpacity(1 - (1 - DIM_SKYLINE) * zoom)
    this.buildings.group.scale.y = LIFT_CITY + (LIFT_HOOD - LIFT_CITY) * zoom
    ;(this.streets.material as LineBasicMaterial).opacity = 0.04 + 0.5 * zoom // citywide the grid would fill every pixel
  }

  private frame(): void {
    const f = this.flight
    if (f) {
      const k = easeOutExpo((performance.now() - f.start) / FLIGHT_MS)
      this.place(
        f.fromPos.clone().lerp(f.toPos, k), f.fromTarget.clone().lerp(f.toTarget, k),
        f.fromDims.map((d, j) => d + (f.toDims[j] - d) * k), f.fromZoom + (f.toZoom - f.fromZoom) * k,
      )
      if (k >= 1) {
        this.flight = null
        f.done()
      }
    }
    this.renderer.render(this.scene, this.camera)
  }

  private onResize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    if (!this.flight) void this.flyTo(this.slug, { instant: true })
  }

  private readonly onPointerDown = (e: PointerEvent) => {
    this.pointerStart = [e.clientX, e.clientY]
  }

  private readonly onPointerUp = (e: PointerEvent) => {
    const s = this.pointerStart
    this.pointerStart = null
    if (!s || Math.hypot(e.clientX - s[0], e.clientY - s[1]) > 8) return
    const rect = this.canvas.getBoundingClientRect()
    const hit = this.hoodDots ? nearestInstance(this.hoodDots, this.camera, rect, e.clientX, e.clientY, TAP_PX) : -1
    if (hit >= 0) return this.tapListeners.forEach((cb) => cb(hit))
    if (this.hoodTapListeners.length === 0) return
    const slug = tileAt(this.tiles, this.camera, rect, e.clientX, e.clientY)
    if (slug) this.hoodTapListeners.forEach((cb) => cb(slug))
  }
}

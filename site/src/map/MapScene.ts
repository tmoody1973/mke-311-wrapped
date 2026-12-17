// The city as a paper model: tinted ground, building masses, request dots. All unlit (MeshBasicMaterial;
// building faces carry baked print tones, see buildings.ts). Units and axes: geometry.ts (1 unit = 1 km, north = -z).
import { Box3, Color, Fog, InstancedMesh, Line, LineBasicMaterial, LineSegments, Matrix4, Mesh, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { loadBuildings, loadDots } from '../data/load.ts'
import { CATEGORY_ORDER, type City, type MapGeo, type Neighborhood } from '../data/types.ts'
import { rendererFailed } from '../fallback/capabilities.ts'
import { t } from '../i18n/i18n.ts'
import { CATEGORY_SWATCH, decodeDots, dotCategories, dotScale, paintDots } from './dots.ts'
import { downtownRect, hoodsRect, PHONE_MAX_WIDTH, toScene, type Rect } from './geometry.ts'
import { cityFraming, easeOutExpo, fitPosition } from './camera.ts'
import { acrossPerDistance, attachControls, clampView } from './controls.ts'
import { BuildingLayer } from './buildingLayer.ts'
import { buildDots, buildGround, buildingTones, buildOutline, buildStreets, buildTiles, cssColor, DOT_Y, paintTiles, type Tiles } from './layers.ts'
import { instanceOnScreen, nearestInstance, tileAt } from './pick.ts'

const FLIGHT_MS = 1600
const DIM_OTHERS = 0.3 // how much of their tint the tiles that aren't the selected neighborhood keep
const DIM_SKYLINE = 0.15 // opacity of the skyline around a selected neighborhood: quiet, so the one in focus reads
const LIFT_CITY = 8 // height exaggeration: towers need it to read from across the city...
const LIFT_HOOD = 2.5 // ...houses up close much less
const DIM_DOTS = 0.2 // brightness of dots outside the highlighted category
const TAP_PX = 22 // a tap within this many CSS px of a dot hits it (44 px target)
const HOOD_DOT_RADIUS = 0.018 // km: small enough to sit between houses; taps use TAP_PX, not this
const DOWNTOWN_TOP = 0.1 // km: framing height for downtown's towers (before the LIFT_CITY exaggeration)
const CITY_TOP = 0.02 // km: height of the box the citywide view fits (the ground; towers poke past it harmlessly)
const HOOD_TOP = 0.03 // km: framing height for a flown-to neighborhood (its buildings, exaggerated)
// CSS px a neighborhood dot measures across on screen, at any zoom: at least 8 (5 on a narrow stage, where
// 2,000 dots at 8 px merge into one mass over the tile tint), at most 14 (up close they'd bury the houses).
const DOT_MIN_PX = 8
const DOT_MIN_PX_NARROW = 5
const DOT_MAX_PX = 14
const MIN_VIEW_M = 400 // privacy: the closest view is this wide (dots are jittered only 25–60 m)
const MAX_OUT = 1.3 // the farthest view: this many times the distance that fits the whole city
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
  private outline: Mesh[] = [] // the ink line and its paper casing
  private tapListeners: ((dotIndex: number) => void)[] = []
  private hoodTapListeners: ((slug: string) => void)[] = []
  private running = false
  private pointerStart: [number, number] | null = null
  private readonly pointersDown = new Set<number>()
  private multiTouch = false // a second finger joined this gesture: no tap at its end
  private dragged = false // the map moved during this gesture (pan or zoom): no tap at its end
  private disposed = false
  private userView = false // the reader has moved the map since the last flyTo: a resize keeps their view
  private moveListeners: (() => void)[] = []
  private hoodXyz: Float32Array | null = null
  private dotScale = 0 // the neighborhood dots' current scale (see sizeHoodDots)
  private readonly detachControls: () => void

  private readonly canvas: HTMLCanvasElement
  private readonly geo: MapGeo
  private readonly city: City

  constructor(canvas: HTMLCanvasElement, geo: MapGeo, city: City) {
    this.canvas = canvas
    this.geo = geo
    this.city = city
    let renderer: WebGLRenderer | undefined
    let resize: ResizeObserver | undefined
    let detach: (() => void) | undefined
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
      canvas.addEventListener('pointercancel', this.onPointerUp)
      canvas.addEventListener('lostpointercapture', this.onPointerUp)
      this.detachControls = detach = attachControls(canvas, {
        pan: (dx, dy) => this.pan(dx, dy),
        zoomBy: (f, at) => this.zoomBy(f, at),
        reset: () => void this.resetView(),
      })
      this.resume()
    } catch (err) { // free the half-built map (the chapter shows its picture instead)
      resize?.disconnect()
      detach?.()
      canvas.removeEventListener('pointerdown', this.onPointerDown)
      canvas.removeEventListener('pointerup', this.onPointerUp)
      canvas.removeEventListener('pointercancel', this.onPointerUp)
      canvas.removeEventListener('lostpointercapture', this.onPointerUp)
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
    this.userView = false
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

  /** Back to the chapter's own framing (the last flyTo). */
  resetView(): Promise<void> {
    return this.flyTo(this.slug)
  }

  /** Moves the map with the pointer: `dxPx`, `dyPx` CSS px of drag, applied at the view's middle. */
  pan(dxPx: number, dyPx: number): void {
    this.takeOver()
    this.dragged = true
    const pos = this.camera.position
    const dir = this.target.clone().sub(pos).normalize()
    const kmPerPx = (2 * pos.distanceTo(this.target) * Math.tan((this.camera.fov * Math.PI) / 360)) / (this.canvas.clientHeight || 1)
    const ahead = new Vector3(dir.x, 0, dir.z).normalize()
    const right = new Vector3(-ahead.z, 0, ahead.x)
    // Grabbed ground follows the pointer: the camera goes the other way. Ground seen at a slant is
    // foreshortened vertically by the elevation's sine (-dir.y).
    const shift = right.multiplyScalar(-dxPx * kmPerPx).addScaledVector(ahead, (dyPx * kmPerPx) / Math.max(-dir.y, 0.1))
    this.setView(this.target.clone().add(shift), pos.clone().add(shift))
    this.moveListeners.forEach((cb) => cb())
  }

  /** factor > 1 zooms in, keeping the ground under `atPx` (CSS px in the canvas; default: the middle) in place. */
  zoomBy(factor: number, atPx?: [number, number]): void {
    if (!(factor > 0)) return
    this.takeOver()
    this.dragged = true
    // Clamp the factor first: at the floor or the cap a zoom about `atPx` would only slide the view.
    const { bounds, across, far } = this.limits()
    const d = this.camera.position.distanceTo(this.target)
    const f = d / clampView(this.target, d / factor, bounds, MIN_VIEW_M, across, far).distance
    if (Math.abs(f - 1) < 1e-9) return
    const at = (atPx && this.groundAt(atPx)) || this.target.clone()
    const toward = (p: Vector3) => at.clone().add(p.clone().sub(at).divideScalar(f))
    this.setView(toward(this.target), toward(this.camera.position))
    this.moveListeners.forEach((cb) => cb())
  }

  /** Called whenever the reader pans or zooms (an open popup would point at the wrong spot). */
  onMove(cb: () => void): void { this.moveListeners.push(cb) }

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
    this.hoodXyz = null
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
    this.hoodXyz = xyz
    this.dotScale = 0
    this.sizeHoodDots()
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
    this.canvas.removeEventListener('pointercancel', this.onPointerUp)
    this.canvas.removeEventListener('lostpointercapture', this.onPointerUp)
    this.detachControls()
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
    this.moveListeners = []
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
    this.outline.forEach((o) => this.release(o))
    this.outline = i < 0 ? [] : buildOutline(this.geo.neighborhoods[i].rings, this.geo.bounds)
    if (this.outline.length) this.scene.add(...this.outline)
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
    const pos = fitPosition(this.camera, box, target, 0.8)
    // A small neighborhood on a big screen would fit closer than the privacy limit.
    const { distance } = clampView(target, pos.distanceTo(target), this.cityRect(), MIN_VIEW_M, acrossPerDistance(this.camera))
    return { pos: target.clone().add(pos.clone().sub(target).setLength(distance)), target }
  }

  private cityRectCache: Rect | null = null
  /** The built-up city (every neighborhood) in scene units: where the view may be centered. Computed once. */
  private cityRect(): Rect {
    if (this.cityRectCache) return this.cityRectCache
    const b = this.geo.bounds
    const [x0, z1] = toScene(b[0], b[1], b)
    const [x1, z0] = toScene(b[2], b[3], b)
    return (this.cityRectCache = hoodsRect(this.geo.neighborhoods, b) ?? [x0, z0, x1, z1])
  }

  /** What clampView needs for the reader's view: the city, the view's shorter side per km of distance, the farthest out. */
  private limits(): { bounds: Rect; across: number; far: number } {
    const city = this.cityBox()
    const centre = city.getCenter(new Vector3()).setY(0)
    return {
      bounds: this.cityRect(),
      across: acrossPerDistance(this.camera),
      far: fitPosition(this.camera, city, centre, 0.94).distanceTo(centre) * MAX_OUT,
    }
  }

  /** Puts the camera at `pos` looking at `target` (same direction), clamped: at least MIN_VIEW_M across, the target over the city. */
  private setView(target: Vector3, pos: Vector3): void {
    const { bounds, across, far } = this.limits()
    const v = clampView(target, pos.distanceTo(target), bounds, MIN_VIEW_M, across, far)
    this.place(v.target.clone().add(pos.clone().sub(target).setLength(v.distance)), v.target, this.dims, this.zoom)
  }

  /** The reader takes the camera: a flight stops where it is (its tones jump to the end) and its promise resolves. */
  private takeOver(): void {
    this.userView = true
    const f = this.flight
    if (!f) return
    this.flight = null
    this.place(this.camera.position.clone(), this.target.clone(), f.toDims, f.toZoom)
    f.done()
  }

  /** The ground point (y = 0) under CSS px `at` of the canvas, or null (sky). */
  private groundAt([x, y]: [number, number]): Vector3 | null {
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    if (!w || !h) return null
    this.camera.updateMatrixWorld() // a pan or zoom earlier in this frame moved it
    const pos = this.camera.position
    const ray = new Vector3((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(this.camera).sub(pos)
    if (ray.y >= -1e-6) return null
    return pos.clone().addScaledVector(ray, -pos.y / ray.y)
  }

  /** Scales the neighborhood dots to DOT_MIN_PX..DOT_MAX_PX across, seen at the target from where the camera is now. */
  private sizeHoodDots(): void {
    const dots = this.hoodDots
    const xyz = this.hoodXyz
    const h = this.canvas.clientHeight
    if (!dots || !xyz || !h) return
    const kmPerPx = (2 * this.camera.position.distanceTo(this.target) * Math.tan((this.camera.fov * Math.PI) / 360)) / h
    const min = this.canvas.clientWidth < PHONE_MAX_WIDTH ? DOT_MIN_PX_NARROW : DOT_MIN_PX
    const s = dotScale(kmPerPx, HOOD_DOT_RADIUS, min, DOT_MAX_PX)
    if (Math.abs(s / this.dotScale - 1) < 0.01) return // unchanged: skip re-uploading every matrix
    this.dotScale = s
    const m = new Matrix4()
    for (let k = 0; k < dots.count; k++) dots.setMatrixAt(k, m.makeScale(s, 1, s).setPosition(xyz[k * 3], xyz[k * 3 + 1], xyz[k * 3 + 2]))
    dots.instanceMatrix.needsUpdate = true
    dots.computeBoundingSphere()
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
    const r = this.cityRect()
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
    this.sizeHoodDots()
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
    if (this.flight) return
    // Phones resize all the time (the URL bar): keep the reader's own view, only re-clamped to the new shape.
    if (this.userView) this.setView(this.target.clone(), this.camera.position.clone())
    else void this.flyTo(this.slug, { instant: true })
  }

  private readonly onPointerDown = (e: PointerEvent) => {
    if (e.isPrimary) { // a new gesture: forget any pointer whose end we never heard, and the last gesture
      this.pointersDown.clear()
      this.multiTouch = false
      this.dragged = false
    }
    this.pointersDown.add(e.pointerId)
    if (this.pointersDown.size > 1) this.multiTouch = true
    this.pointerStart = [e.clientX, e.clientY]
  }

  /** Also on pointercancel (the browser took the touch for a scroll) and lostpointercapture: those end it without a tap. */
  private readonly onPointerUp = (e: PointerEvent) => {
    const s = this.pointerStart
    const multi = this.multiTouch
    this.pointersDown.delete(e.pointerId)
    if (this.pointersDown.size === 0) this.multiTouch = false
    this.pointerStart = null
    if (e.type !== 'pointerup' || multi || this.dragged) return // a drag that came back is still a drag
    if (!s || Math.hypot(e.clientX - s[0], e.clientY - s[1]) > 8) return
    const rect = this.canvas.getBoundingClientRect()
    const hit = this.hoodDots ? nearestInstance(this.hoodDots, this.camera, rect, e.clientX, e.clientY, TAP_PX) : -1
    if (hit >= 0) return this.tapListeners.forEach((cb) => cb(hit))
    if (this.hoodTapListeners.length === 0) return
    const slug = tileAt(this.tiles, this.camera, rect, e.clientX, e.clientY)
    if (slug) this.hoodTapListeners.forEach((cb) => cb(slug))
  }
}

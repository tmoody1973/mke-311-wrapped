// The building masses MapScene draws: the citywide skyline (one draw call) and, when flown in,
// every building of one neighborhood (one more). Owns their GPU buffers and frees them.
import { Group, Mesh, MeshBasicMaterial } from 'three'
import { buildingGeometry, decodeBuildings, type Tones } from './buildings.ts'
import type { Bounds } from './geometry.ts'

type Load = (name: string) => Promise<DataView>

export class BuildingLayer {
  /** Add this to the scene. Its scale.y is the height exaggeration. */
  readonly group = new Group()
  private readonly skylineMat = new MeshBasicMaterial({ vertexColors: true })
  private readonly hiddenMat = new MeshBasicMaterial({ visible: false })
  private skyline: Mesh | null = null
  private ranges = new Map<number, [number, number]>()
  private hood: Mesh | null = null
  private hoodIndex = -1
  private request = 0
  private wanted: string | null | undefined = null // undefined: unknown (after a failed load)
  private pending: Promise<void> = Promise.resolve()
  private disposed = false

  private readonly bounds: Bounds
  private readonly tones: Tones
  private readonly load: Load

  constructor(bounds: Bounds, tones: Tones, load: Load) {
    this.bounds = bounds
    this.tones = tones
    this.load = load
    this.group.name = 'buildings'
  }

  async loadSkyline(): Promise<void> {
    const view = await this.load('city')
    if (this.disposed) return
    const { geometry, hoodRanges } = buildingGeometry(decodeBuildings(view, this.bounds), this.bounds, this.tones)
    this.ranges = hoodRanges
    this.skyline = new Mesh(geometry, [this.skylineMat, this.hiddenMat])
    this.skyline.name = 'skyline'
    this.group.add(this.skyline)
    this.hideSkylineOf(this.hood ? this.hoodIndex : -1)
  }

  /**
   * Shows every building of neighborhood `index` (slug for its file), or none for null. Resolves once
   * drawn. Asking again for what is already shown or loading (a resize re-frames) does nothing new.
   */
  show(slug: string | null, index: number): Promise<void> {
    if (slug === this.wanted) return this.pending
    this.wanted = slug
    this.pending = this.swap(slug, index, ++this.request).catch((err) => {
      if (this.wanted === slug) this.wanted = undefined // the next ask, null included, runs again
      throw err
    })
    return this.pending
  }

  private async swap(slug: string | null, index: number, req: number): Promise<void> {
    if (slug === null) return this.clearHood()
    const view = await this.load(slug)
    if (req !== this.request || this.disposed) return // superseded while loading
    this.clearHood()
    const { geometry } = buildingGeometry(decodeBuildings(view, this.bounds), this.bounds, this.tones)
    this.hood = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true }))
    this.hood.name = 'hood-buildings'
    this.hoodIndex = index
    this.group.add(this.hood)
    this.hideSkylineOf(index) // its skyline copies would z-fight the detailed ones
  }

  /** 1 = solid; lower fades the skyline (not the shown neighborhood) into the paper. */
  setSkylineOpacity(k: number): void {
    const see = k < 1
    if (see !== this.skylineMat.transparent) this.skylineMat.needsUpdate = true // blending changes the program
    this.skylineMat.transparent = see
    this.skylineMat.opacity = k
  }

  dispose(): void {
    this.disposed = true
    this.clearHood()
    this.skyline?.geometry.dispose()
    this.skylineMat.dispose()
    this.hiddenMat.dispose()
    this.group.clear()
  }

  private clearHood(): void {
    if (!this.hood) return
    this.group.remove(this.hood)
    this.hood.geometry.dispose()
    ;(this.hood.material as MeshBasicMaterial).dispose()
    this.hood = null
    this.hoodIndex = -1
    this.hideSkylineOf(-1)
  }

  /** Draw groups: everything with the skyline material except neighborhood i's range. */
  private hideSkylineOf(i: number): void {
    const g = this.skyline?.geometry
    if (!g) return
    const total = g.index?.count ?? 0
    const r = this.ranges.get(i)
    g.clearGroups()
    if (!r) return g.addGroup(0, total, 0)
    g.addGroup(0, r[0], 0)
    g.addGroup(r[0], r[1], 1)
    g.addGroup(r[0] + r[1], total - r[0] - r[1], 0)
  }
}

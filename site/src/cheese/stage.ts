// Where a cheese is shown: renderer, light and camera, sized to its canvas. Lit like a food shot:
// a warm key from the upper left, a riso-blue rim from behind, soft room reflections, and a
// contact shadow on an invisible floor so it sits on whatever card colour is behind it.
import {
  Box3, Color, DirectionalLight, HemisphereLight, InstancedMesh, Mesh, NeutralToneMapping, NoToneMapping, Object3D, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, Sphere, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { cssColor } from '../map/layers.ts'

const ELEVATION = 0.5 // radians the camera looks down; each body turns its own hero face to it
const FOV = 30
// Print look: even ambient plus a key, summing to the swatch on a fully lit face (three's Lambert
// divides by pi, hence the factor). The toon steps (print.ts) then set the turned and shadow tones.
const PRINT_AMBIENT = 0.45 * Math.PI
const PRINT_KEY = 0.6 * Math.PI
const PRINT_SHADE = '#fff0e0' // warm ambient: shaded yellow goes toward orange, not olive

export interface CheeseStage {
  scene: Scene
  camera: PerspectiveCamera
  renderer: WebGLRenderer
  /** Points the camera so `objects`, as they are now, fill the view with a margin (kept on resize). */
  frame(objects: Object3D[], margin?: number): void
  /** Same framing, new margin (no re-measure): for pushing in once the cut wheel has gone. */
  setMargin(margin: number): void
  /** Stop / restart drawing (off-screen, hidden tab). Drawing starts running. */
  pause(): void
  resume(): void
  dispose(): void
}

/** Bounds of what is drawn: hidden parts (the cut-away rest of the wheel) don't count. */
function visibleBounds(objects: Object3D[]): Box3 {
  const box = new Box3()
  for (const root of objects) {
    root.updateWorldMatrix(true, true)
    root.traverseVisible((o) => {
      if (!(o instanceof Mesh)) return
      if (o instanceof InstancedMesh) o.computeBoundingBox()
      else o.geometry.computeBoundingBox()
      const b = (o instanceof InstancedMesh ? o.boundingBox : o.geometry.boundingBox)!.clone()
      box.union(b.applyMatrix4(o.matrixWorld))
    })
  }
  return box
}

export interface StageOptions {
  /**
   * For a cheese built with style 'print': flat light so the toon tones land on the swatches (no tone
   * mapping, no room reflections), and no soft floor shadow (the card draws a hard ink one in CSS).
   */
  print?: boolean
}

export function createCheeseStage(canvas: HTMLCanvasElement, background: Color | null = cssColor('--ink'), { print = false }: StageOptions = {}): CheeseStage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: background === null })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = print ? NoToneMapping : NeutralToneMapping // neutral keeps the soft cheese true to its swatches
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap // r187 dropped PCFSoft; PCF now filters softly

  const scene = new Scene()
  scene.background = background
  if (!print) {
    const pmrem = new PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    scene.environment = pmrem.fromScene(room, 0.04).texture
    scene.environmentIntensity = 0.35
    room.dispose()
    pmrem.dispose()
  }

  scene.add(print ? new HemisphereLight(PRINT_SHADE, PRINT_SHADE, PRINT_AMBIENT) : new HemisphereLight(cssColor('--paper'), cssColor('--ink'), 0.35))
  const key = new DirectionalLight(print ? '#ffffff' : '#fff0d2', print ? PRINT_KEY : 3.2)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  const rim = new DirectionalLight(cssColor('--riso-blue-light'), print ? 0 : 1.4)
  scene.add(key, key.target, rim)
  const floor = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.32 }))
  floor.receiveShadow = true
  floor.visible = !print
  floor.name = 'floor'
  scene.add(floor)

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 200)
  let framed: { box: Box3; margin: number } | null = null
  const aim = () => {
    if (framed) {
      const box = framed.box
      const size = box.getSize(new Vector3()), center = box.getCenter(new Vector3())
      const s = box.getBoundingSphere(new Sphere())
      const tanV = Math.tan((FOV * Math.PI) / 360), tanH = tanV * camera.aspect
      const halfW = size.x / 2, halfH = (size.y * Math.cos(ELEVATION) + size.z * Math.sin(ELEVATION)) / 2
      const dist = Math.max(halfW / tanH, halfH / tanV) * framed.margin + size.z / 2
      camera.position.copy(center).add(new Vector3(0, Math.sin(ELEVATION), Math.cos(ELEVATION)).multiplyScalar(dist))
      camera.lookAt(center)
      const r = s.radius
      key.position.copy(s.center).add(new Vector3(-0.8 * r, 2 * r, 1.2 * r))
      key.target.position.copy(s.center)
      Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 5 })
      key.shadow.camera.updateProjectionMatrix()
      rim.position.copy(s.center).add(new Vector3(r, r, -1.5 * r))
      floor.position.set(s.center.x, 0, s.center.z)
      floor.scale.setScalar(r * 6)
    }
    camera.updateProjectionMatrix()
  }
  const fit = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    aim()
  }
  const resize = new ResizeObserver(fit)
  resize.observe(canvas)
  const draw = () => renderer.render(scene, camera)
  renderer.setAnimationLoop(draw)

  return {
    scene, camera, renderer,
    frame(objects, margin = 1.05) {
      framed = { box: visibleBounds(objects), margin } // measured now: later moves (the reveal) don't reframe
      fit()
    },
    setMargin(margin) {
      if (framed) framed.margin = margin
      aim()
    },
    pause: () => renderer.setAnimationLoop(null),
    resume: () => renderer.setAnimationLoop(draw),
    dispose() {
      renderer.setAnimationLoop(null)
      resize.disconnect()
      scene.environment?.dispose()
      floor.geometry.dispose()
      floor.material.dispose()
      key.shadow.map?.dispose()
      renderer.dispose()
    },
  }
}

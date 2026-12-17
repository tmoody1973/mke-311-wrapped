// A neighborhood's cheese as a three.js group. The data shapes it (spec, "What the data shapes"):
// holes = shape.holes (potholes), rind darkness = shape.rindDarkness (lighting requests),
// crumble and dryness = shape.age (request volume). Same seed, same cheese, every time.
//
// group "cheese"            position + rotation.z: the reveal rolls it in
//   stance                  rotation.x: stands it on edge while it rolls
//     body                  yaw: hero face toward the viewer
//       center              piece centred on the origin (the axle, while a wheel rolls)
//         piece: rind, paste, holes, plugs
//         rest (the rest of the wheel/loaf, hidden once cut)
//       crumbs
import {
  BackSide, Box3, BufferGeometry, CircleGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, Object3D,
  SphereGeometry, Vector3, type Material, type MeshBasicMaterial, type Texture,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Neighborhood } from '../data/types.ts'
import { makeBody } from './bodies.ts'
import { faceGeometry, holeMatrix, placeHoles, planarUVs, type Face, type Hole } from './holes.ts'
import { cheeseLook, seededRandom } from './params.ts'
import { inkMaterial, outlineHull, printMaterials } from './print.ts'
import { cheeseMaterials, type CheeseMaterials } from './surface.ts'

/** soft: the lit food look. print: flat toon tones and an ink outline, for the flat Wax Pop sheets (print.ts). */
export type CheeseStyle = 'soft' | 'print'
export interface CheeseOptions { style?: CheeseStyle }

const MAX_HOLES = 120 // the pipeline emits 3..60; anything above this is bad data
const PLUG_LIFT = 0.0015 // plugs sit a hair proud of the face so they cover the opening cleanly

export interface CheeseParts {
  stance: Group
  body: Group
  center: Group
  centerOffset: Vector3 // where `center` sits once the cheese has landed
  roll: number
  axle: boolean
  rest: Group | null
  restAway: Vector3
  holes: InstancedMesh // one cavity per hole
  plugs: InstancedMesh // the paste each hole punches out (reveal only)
  plugMatrices: Matrix4[]
  crumbs: InstancedMesh
  materials: CheeseMaterials
  holeCount: number
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const mesh = (name: string, g: BufferGeometry, m: Material) => Object.assign(new Mesh(g, m), { name, castShadow: true, receiveShadow: true })

function bowlGeometry(): BufferGeometry {
  return new SphereGeometry(1, 24, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2) // rim on z = 0, cup toward -z
}

function instanced(name: string, g: BufferGeometry, m: Material, matrices: Matrix4[]): InstancedMesh {
  const im = new InstancedMesh(g, m, Math.max(1, matrices.length))
  im.name = name
  im.count = matrices.length
  matrices.forEach((mx, i) => im.setMatrixAt(i, mx))
  im.instanceMatrix.needsUpdate = true
  im.frustumCulled = false // instances move during the reveal; a stale bounding sphere would cull them
  im.receiveShadow = true
  return im
}

/** Rind + paste meshes for a set of faces (holes cut where given), and their ink outline if `ink`. */
function skin(rindParts: BufferGeometry[], faces: Face[], holes: Hole[], mats: CheeseMaterials, ink: MeshBasicMaterial | null): Mesh[] {
  const paste: BufferGeometry[] = []
  const rind = rindParts.map(planarUVs)
  faces.forEach((f, i) => {
    const g = faceGeometry(f, holes.filter((h) => h.face === i))
    paste.push(g.paste)
    if (g.band) rind.push(g.band)
  })
  const out: Mesh[] = [mesh('rind', merge(rind), mats.rind)]
  if (paste.length) out.push(mesh('paste', merge(paste), mats.paste))
  return ink ? [...out, outlineHull(out.map((m) => m.geometry), ink)] : out
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts)
  if (!merged) throw new Error('Cheese: could not merge body geometry')
  parts.forEach((p) => p.dispose())
  return merged
}

function crumbMatrices(count: number, footprint: number, rand: () => number): Matrix4[] {
  return Array.from({ length: count }, () => {
    const a = rand() * Math.PI * 2, d = footprint * (0.85 + rand() * 0.6), s = 0.02 + rand() * 0.05
    return new Matrix4().compose(new Vector3(Math.cos(a) * d, s * 0.6, Math.sin(a) * d),
      new Object3D().rotateX(rand() * 6).rotateY(rand() * 6).quaternion, new Vector3(s, s * 0.7, s))
  })
}

export function buildCheese(c: Neighborhood['cheese'], seed: string, { style = 'soft' }: CheeseOptions = {}): Group {
  const look = cheeseLook(c.type)
  const holeCount = Math.min(MAX_HOLES, Math.max(0, Math.round(c.shape.holes) || 0))
  const age = clamp01(c.shape.age)
  const rindDarkness = clamp01(c.shape.rindDarkness)
  const print = style === 'print'
  const mats = print ? printMaterials(look, age, rindDarkness) : cheeseMaterials(look, age, rindDarkness, seededRandom(`${seed}:grain`))
  const ink = print ? inkMaterial() : null
  const body = makeBody(c.type, seededRandom(`${seed}:${c.type}:body`))
  const holes = placeHoles(body.faces, holeCount, seededRandom(`${seed}:${c.type}:holes`), look.texture)

  const piece = new Group()
  piece.name = 'piece'
  piece.add(...skin(body.rind, body.faces, holes, mats, ink))
  const bowls = holes.map((h) => holeMatrix(body.faces[h.face], h, h.depth))
  const plugMatrices = holes.map((h) => holeMatrix(body.faces[h.face], h, 1, PLUG_LIFT))
  const holeMesh = instanced('holes', bowlGeometry(), mats.eyes, bowls)
  const plugs = instanced('plugs', new CircleGeometry(1, 24), mats.paste, plugMatrices)
  plugs.visible = false // the finished cheese has every hole open
  mats.eyes.side = BackSide // the bowl is seen from inside
  piece.add(holeMesh, plugs)

  let rest: Group | null = null
  if (body.rest) {
    rest = new Group()
    rest.name = 'rest'
    rest.add(...skin(body.rest.rind, body.rest.faces, [], mats, ink))
    rest.visible = false
  }

  const center = new Group()
  center.add(piece, ...(rest ? [rest] : []))
  const [cx, cz] = centerXZ(piece)
  center.position.set(-cx, 0, -cz)

  const crumbCount = print ? 0 : Math.round(age * (look.texture === 'crumbly' ? 36 : 10)) + (look.texture === 'crumbly' ? 10 : 2)
  const crumbs = instanced('crumbs', new IcosahedronGeometry(1, 0), mats.paste,
    crumbMatrices(crumbCount, body.footprint, seededRandom(`${seed}:crumbs`)))
  crumbs.castShadow = true

  const bodyGroup = new Group()
  bodyGroup.name = 'body'
  bodyGroup.rotation.y = body.yaw
  bodyGroup.add(center, crumbs)
  const stance = new Group()
  stance.name = 'stance'
  stance.add(bodyGroup)
  const group = new Group()
  group.name = 'cheese'
  group.add(stance)
  const parts: CheeseParts = {
    stance, body: bodyGroup, center, centerOffset: center.position.clone(), roll: body.roll, axle: body.axle, rest, restAway: body.rest?.away ?? new Vector3(), holes: holeMesh, plugs, plugMatrices,
    crumbs, materials: mats, holeCount: holes.length,
  }
  group.userData.cheese = parts
  return group
}

/** Centre of a group's meshes in x and z, from their geometry bounds. */
function centerXZ(g: Group): [number, number] {
  const box = new Box3()
  for (const o of g.children) {
    if (!(o instanceof Mesh) || o instanceof InstancedMesh) continue
    o.geometry.computeBoundingBox()
    box.union(o.geometry.boundingBox!)
  }
  return [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2]
}

export function cheeseParts(group: Object3D): CheeseParts {
  const parts = group.userData.cheese as CheeseParts | undefined
  if (!parts) throw new Error('Cheese: this group was not made by buildCheese')
  return parts
}

/** Releases every geometry, material and texture of a cheese and empties the group. */
export function disposeCheese(group: Group): void {
  const materials = new Set<Material>()
  group.traverse((o) => {
    if (o instanceof InstancedMesh) o.dispose()
    if (o instanceof Mesh) {
      o.geometry.dispose()
      ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => materials.add(m))
    }
  })
  for (const m of materials) {
    for (const v of Object.values(m)) if ((v as Texture | null)?.isTexture) (v as Texture).dispose() // normal / gradient maps
    m.dispose()
  }
  group.clear()
  delete group.userData.cheese
}

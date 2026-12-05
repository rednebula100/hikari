// The 고전 form: a vintage marble chess set (Poly Haven "Chess Set", CC0, by Riley Queen), one of each piece, sealed
// like every third-party model (public/models/classic.bin). Scaled so its king stands as tall as the original set's,
// each piece seated on the board. Its own PBR marble (base colour, normal, ARM) stays: it is the reason to own it.
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { openSealed } from './sealed'
import type { Kind, Side } from '../engine/rules'

const NAME: Record<Kind, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }
let loading: Promise<(k: Kind, s: Side) => T.Object3D> | null = null
export function classicSet(kingHeight: number): Promise<(k: Kind, s: Side) => T.Object3D> {
  loading ??= (async () => {
    const buf = await openSealed(import.meta.env.BASE_URL + 'models/classic.bin')
    const gltf = await new GLTFLoader().parseAsync(buf, '')
    const root = gltf.scene; root.updateMatrixWorld(true)
    const find = (k: Kind, s: Side) => root.getObjectByName(`piece_${NAME[k]}_${s === 'w' ? 'white' : 'black'}` + (k === 'k' || k === 'q' ? '' : '_01'))!
    const kb = new T.Box3().setFromObject(find('k', 'w')), scale = kingHeight / (kb.max.y - kb.min.y)
    const templates = new Map<string, T.Object3D>()
    for (const k of Object.keys(NAME) as Kind[]) for (const s of ['w', 'b'] as Side[]) {
      const src = find(k, s), t = src.clone(true)
      t.position.set(0, 0, 0); t.updateMatrixWorld(true)
      const b = new T.Box3().setFromObject(t)
      const inner = new T.Group(), turn = new T.Group(); turn.add(t); inner.add(turn)
      t.scale.multiplyScalar(scale); t.position.set(-(b.min.x + b.max.x) / 2 * scale, -b.min.y * scale, -(b.min.z + b.max.z) / 2 * scale)
      // the set's knights face +x in the model; the original set's face the opponent (white looks toward black)
      if (k === 'n') turn.rotation.y = s === 'w' ? -Math.PI / 2 : Math.PI / 2
      inner.traverse(o => { const m = o as T.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; const mt = m.material as T.MeshStandardMaterial; mt.envMapIntensity = 1.2 } })
      templates.set(k + s, inner)
    }
    return (k: Kind, s: Side) => { const g = new T.Group(); g.add(templates.get(k + s)!.clone(true)); g.userData.kind = k; g.userData.side = s; return g }
  })()
  return loading
}

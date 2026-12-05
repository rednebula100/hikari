// node tools/assets/v18-models.mjs
// The v1.8 third-party models (Poly Haven, CC0; licences in docs/ASSET-LICENSES.md), trimmed to what the game uses,
// textures down to 512, then sealed like every third-party model (tools/assets/seal.mjs):
//   candles.bin  the small brass candleholder and the candelabra with their candles and flames (the 성탄 frame)
//   classic.bin  one of each piece of the vintage marble chess set (the 고전 set form), board dropped
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, dedup, weld, textureCompress } from '@gltf-transform/functions'
import sharp from 'sharp'
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const B = 'tools/assets/out/v18/'
async function run(src, keep, out, size) {
  const doc = await io.read(B + src)
  const scene = doc.getRoot().listScenes()[0]
  for (const n of doc.getRoot().listNodes()) if (!keep(n.getName()) && n.listParents().some(p => p === scene || p.propertyType === 'Scene')) n.dispose()
  await doc.transform(prune(), dedup(), weld(), textureCompress({ encoder: sharp, resize: [size, size], targetFormat: 'jpeg', quality: 86 }))
  const glb = B + out + '.glb'
  await io.write(glb, doc)
  execFileSync('node', ['tools/assets/seal.mjs', glb, 'public/models/' + out + '.bin'], { stdio: 'inherit' })
  console.log(out, (statSync('public/models/' + out + '.bin').size / 1e6).toFixed(2), 'MB')
}
await run('brass_candleholders/brass_candleholders.gltf', n => n === 'brass_candleholder_01' || n === 'brass_candleholder_02', 'candles', 512)
const KEEP = new Set(['rook', 'pawn', 'bishop', 'queen', 'king', 'knight'].flatMap(k => ['white', 'black'].map(c => `piece_${k}_${c}` + (k === 'queen' || k === 'king' ? '' : '_01'))))
await run('chess_set/chess_set.gltf', n => KEEP.has(n), 'classic', 512)

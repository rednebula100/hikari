// node tools/assets/prep-tex.mjs
// v1.8 product textures: CC0 sets from Poly Haven and ambientCG (downloaded into the git-ignored tools/assets/out/v18,
// licences in docs/ASSET-LICENSES.md), resized and compressed into public/tex/<name>_{c,n,r}.jpg. Colour and normal
// at 1024, roughness at 512 (it is low frequency). Loaded lazily, only when a product that uses them is shown.
import sharp from 'sharp'
import { mkdirSync, statSync } from 'node:fs'
const B = 'tools/assets/out/v18/', OUT = 'public/tex/'
mkdirSync(OUT, { recursive: true })
const ph = n => ({ c: `tex/${n}/Diffuse.jpg`, n: `tex/${n}/nor_gl.jpg`, r: `tex/${n}/Rough.jpg` })
const cg = n => ({ c: `cg/${n}/${n}_1K-JPG_Color.jpg`, n: `cg/${n}/${n}_1K-JPG_NormalGL.jpg`, r: `cg/${n}/${n}_1K-JPG_Roughness.jpg` })
const SETS = {
  ebony: ph('flamed_black_veneer'), maple: ph('black_walnut_veneer_01'), rosewood: ph('rosewood_veneer1'),
  slab: ph('slab_tiles'), granite: ph('granite_tile_03'),
  brass: cg('Metal048B'), steel: cg('Metal009'), jade: cg('Ice002'), marble: cg('Marble016'), moss: cg('Moss002'),
}
let total = 0
for (const [name, maps] of Object.entries(SETS)) for (const [k, f] of Object.entries(maps)) {
  const out = `${OUT}${name}_${k}.jpg`, size = k === 'r' ? 512 : 1024
  await sharp(B + f).resize(size, size).jpeg({ quality: k === 'n' ? 90 : 82, mozjpeg: true }).toFile(out)
  total += statSync(out).size
}
console.log('textures', (total / 1e6).toFixed(2), 'MB')

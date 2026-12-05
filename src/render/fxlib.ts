// v1.8 shared ground for the products (tiles, sets, frames, effects): one clock, a texture cache that loads off the
// critical path, GLSL noise, and a way to patch three's physical material so a product keeps real lighting, shadows,
// reflections and clearcoat while adding its own colour, emission or relief.
import * as T from 'three'

/** One clock for every product shader (seconds). The stage advances it each frame. */
export const CLOCK = { value: 0 }

const texCache = new Map<string, T.Texture>()
const loader = new T.TextureLoader()
/** A product texture from public/tex (name_c | name_n | name_r), cached, repeating, decoded in the background. */
export function tex(name: string, kind: 'c' | 'n' | 'r'): T.Texture {
  const key = name + '_' + kind
  let t = texCache.get(key)
  if (t) return t
  t = loader.load(import.meta.env.BASE_URL + 'tex/' + key + '.jpg')
  t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8
  t.colorSpace = kind === 'c' ? T.SRGBColorSpace : T.NoColorSpace
  texCache.set(key, t)
  return t
}
/** Resolves when every texture the cache has started is decoded (so a swap never shows a black frame). */
export function texReady(): Promise<void> {
  return Promise.all([...texCache.values()].map(t => t.image ? Promise.resolve() : new Promise<void>(r => { const i = setInterval(() => { if (t.image) { clearInterval(i); r() } }, 30) }))).then(() => {})
}

// ── GLSL ─────────────────────────────────────────────────────────────────
export const NOISE = /* glsl */`
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 h22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float h31(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec3 h33(vec3 p3){ p3 = fract(p3 * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
float vn2(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), u.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), u.x), u.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), u.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), u.x), u.y), u.z); }
float fbm2(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * vn2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
float fbm3(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vn3(p); p = p * 2.02 + vec3(1.7, 9.2, 4.1); a *= .5; } return s; }
// Voronoi: x = distance to the nearest feature, y = distance to the border between cells, z = the cell's id
vec3 voro2(vec2 p){ vec2 n = floor(p), f = fract(p), mg, mr; float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec2 g = vec2(i, j), o = h22(n + g), r = g + o - f; float d = dot(r, r); if (d < md){ md = d; mr = r; mg = g; } }
  float bd = 8.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++){ vec2 g = mg + vec2(i, j), o = h22(n + g), r = g + o - f; if (dot(mr - r, mr - r) > .00001) bd = min(bd, dot(.5 * (mr + r), normalize(r - mr))); }
  return vec3(sqrt(md), bd, h21(n + mg)); }
vec3 voro3(vec3 p){ vec3 n = floor(p), f = fract(p); float d1 = 8., d2 = 8.; float id = 0.;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){ vec3 g = vec3(i, j, k), r = g + h33(n + g) - f; float d = dot(r, r);
    if (d < d1){ d2 = d1; d1 = d; id = h31(n + g); } else if (d < d2) d2 = d; }
  return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), id); }
mat2 rot2(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 spectrum(float x){ return clamp(vec3(abs(x * 6. - 3.) - 1., 2. - abs(x * 6. - 2.), 2. - abs(x * 6. - 4.)), 0., 1.); }
`

export interface Patch {
  /** a key that tells three's program cache this patch apart */
  key: string
  uniforms?: Record<string, T.IUniform>
  /** declarations shared by both stages (varyings are declared for you: vWp world position, vOp object position, vWn world normal) */
  head?: string
  vertHead?: string
  /** runs after `transformed` and `objectNormal` exist (displace here) */
  vert?: string
  fragHead?: string
  /** after the map: may change diffuseColor */
  color?: string
  /** after roughness and metalness are read: may change roughnessFactor, metalnessFactor */
  rough?: string
  /** after the normal map: may change normal (view space) */
  normal?: string
  /** after emission is read: may change totalEmissiveRadiance */
  emissive?: string
  /** at the very end (gl_FragColor is final, before tone mapping and fog) */
  end?: string
}
/**
 * Patch a standard or physical material in place. vWp (world position), vOp (the object's own position, as the mesh
 * stores it) and vWn (world normal) are available in the fragment stage; uTime is the shared clock.
 */
export function patch<M extends T.MeshStandardMaterial>(m: M, p: Patch): M {
  const uniforms: Record<string, T.IUniform> = { uTime: CLOCK, ...(p.uniforms ?? {}) }
  m.userData.uniforms = uniforms; m.userData.patchSpec = p
  m.customProgramCacheKey = () => 'shou:' + p.key
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms)
    const decl = Object.keys(uniforms).map(k => {
      const v = uniforms[k].value
      const ty = typeof v === 'number' ? 'float' : v instanceof T.Color ? 'vec3' : v instanceof T.Vector2 ? 'vec2' : v instanceof T.Vector3 ? 'vec3' : v instanceof T.Vector4 ? 'vec4' : v instanceof T.Texture ? 'sampler2D' : v instanceof T.Matrix4 ? 'mat4' : Array.isArray(v) ? 'vec3' : 'float'
      return Array.isArray(v) ? `uniform vec3 ${k}[${v.length}];` : `uniform ${ty} ${k};`
    }).join('\n')
    const vary = 'varying vec3 vWp; varying vec3 vOp; varying vec3 vWn;\n'
    sh.vertexShader = decl + '\n' + vary + NOISE + (p.head ?? '') + (p.vertHead ?? '') + '\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (p.vert ?? ''))
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vOp = transformed; vWp = (modelMatrix * vec4(transformed, 1.)).xyz; vWn = normalize(mat3(modelMatrix) * objectNormal);')
    sh.fragmentShader = decl + '\n' + vary + NOISE + (p.head ?? '') + (p.fragHead ?? '') + '\n' + sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + (p.color ?? ''))
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + (p.rough ?? ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (p.normal ?? ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (p.emissive ?? ''))
      .replace('#include <dithering_fragment>', (p.end ?? '') + '\n#include <dithering_fragment>')
  }
  // three only defines worldpos_vertex's position when a feature needs it; vWp must exist regardless
  const md = m as unknown as { defines?: Record<string, string> }; md.defines = { ...(md.defines ?? {}), USE_SHOU: '' }
  return m
}

/** A copy of a material that keeps a product's patch (three's clone() drops onBeforeCompile). */
export function cloneMaterial<M extends T.Material>(m: M, keySuffix = '-c'): M {
  const c = m.clone() as M
  const ps = m.userData.patchSpec as Patch | undefined
  if (ps && (c as unknown as T.MeshStandardMaterial).isMeshStandardMaterial) {
    patch(c as unknown as T.MeshStandardMaterial, { ...ps, key: ps.key + keySuffix })
    c.userData.patchSpec = ps
  }
  return c
}
/** A Points cloud that lives only in its shader: positions are functions of seeds and time (no CPU per frame). */
export function points(n: number, attrs: (i: number) => number[], material: T.ShaderMaterial): T.Points {
  const g = new T.BufferGeometry(), seed = new Float32Array(n * 4), pos = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const a = attrs(i); for (let k = 0; k < 4; k++) seed[i * 4 + k] = a[k] ?? Math.random() }
  g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('seed', new T.BufferAttribute(seed, 4))
  const p = new T.Points(g, material); p.frustumCulled = false
  return p
}
/** A round soft point sprite (fragment helper for point clouds). */
export const SOFT = /* glsl */`float soft(){ vec2 c = gl_PointCoord - .5; float r = dot(c, c); return r > .25 ? 0. : (1. - r * 4.) * (1. - r * 4.); }`

// v1.8 프레임: the board's outer border (the original board mesh, re-dressed), its engraved coordinates, its walls and,
// for one frame, things that stand on it. Patterns are computed in the board's own space (16 units per metre in the
// model; the playing squares span -4..4 and the frame runs out to 5.64), so they follow the board anywhere.
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { patch, tex, type Patch } from './fxlib'
import { openSealed } from './sealed'

export type FrameStyle = 'abg' | 'armillary' | 'watch' | 'crystal' | 'slab' | 'stained' | 'ebony' | 'candle' | 'dome'
/** The walls of a frame (stage.wallSkin): slate (original), a curtain of light, a gear wheel, crystal, coloured glass, or the frame's own body. */
export type WallKind = 'slate' | 'light' | 'gear' | 'ice' | 'glass' | 'body'
export const FRAME_WALL: Record<FrameStyle, WallKind> = { abg: 'slate', armillary: 'light', watch: 'gear', crystal: 'ice', slab: 'slate', stained: 'glass', ebony: 'body', candle: 'body', dome: 'body' }
/** The colour the coordinates are inked in (multiplies the engraved gold). */
export const FRAME_INK: Record<FrameStyle, number> = { abg: 0xffffff, armillary: 0xffffff, watch: 0x3a4a80, crystal: 0xd8f0ff, slab: 0x9fe0d0, stained: 0x2a2a2a, ebony: 0xffe4b0, candle: 0xfff0c0, dome: 0xd8e6ff }

const PRE = /* glsl */`
  vec3 Q = vOp * 16.; vec3 Nw = normalize(vWn);
  float ax = max(abs(Q.x), abs(Q.z));                  // 4 at the squares' edge, 5.64 at the rim
  float top = smoothstep(.6, .9, Nw.y);                  // the flat top faces (engraving and inlay live there)
  // a coordinate along the frame: s runs round the board, w across the band (0 inner, 1 outer)
  float side = abs(Q.x) > abs(Q.z) ? 1. : 0.;
  float s = side > .5 ? Q.z * sign(Q.x) : -Q.x * sign(Q.z);
  float w = clamp((ax - 4.) / 1.64, 0., 1.);
  float corner = step(4., min(abs(Q.x), abs(Q.z)));
  vec3 alb = vec3(.5); float rgh = .4, mtl = 0.; vec3 glow = vec3(0.);
`
const OUT = /* glsl */`
  if (uRev.x < 1.5) { float a = atan(Q.z, Q.x) / 6.2832 + .5; float m = uRev.x * 1.08 - a - .04; if (m < 0.) discard; glow += vec3(1., .85, .55) * (1. - smoothstep(0., .03, m)) * 3.; }
`
const TRI = /* glsl */`
vec3 tri(sampler2D t, vec3 p, vec3 n, float s){ vec3 w = pow(abs(n), vec3(4.)); w /= dot(w, vec3(1.));
  return texture2D(t, p.zy * s).rgb * w.x + texture2D(t, p.xz * s).rgb * w.y + texture2D(t, p.xy * s).rgb * w.z; }
float star8(vec2 p){ float a = atan(p.y, p.x), r = length(p); float k = .5 + .5 * cos(a * 8.); return r - mix(.05, .2, pow(k, 6.)); }
`
interface FSpec { mat: T.MeshPhysicalMaterialParameters; maps?: Record<string, T.Texture>; body: string }
function specOf(f: FrameStyle): FSpec | null {
  switch (f) {
    case 'abg': return null
    // 천구의: polished brass engraved like an armillary ring: a degree scale on the outer band, a lapis enamel channel
    // with gold stars, compass roses at the corners
    case 'armillary': return { mat: { metalness: 1, roughness: .22, clearcoat: .5, clearcoatRoughness: .1 }, maps: { tB: tex('brass', 'c') }, body: /* glsl */`
      alb = tri(tB, Q, Nw, .45) * vec3(1.08, .86, .52); mtl = 1.; rgh = .24;
      float tick = abs(fract(s * 6.) - .5), tick5 = abs(fract(s * 1.2) - .5);
      float scale = top * step(.8, w) * step(w, .95) * (smoothstep(.06, .03, tick) + smoothstep(.025, .01, tick5) * step(w, .99));
      float lines = top * (smoothstep(.012, .004, abs(w - .8)) + smoothstep(.012, .004, abs(w - .62)) + smoothstep(.012, .004, abs(w - .07)));
      float chan = top * step(.66, w) * step(w, .77) * (1. - corner);
      vec2 sg = vec2(s * 5., w * 30.); float st = step(.93, h21(floor(sg))) * smoothstep(.3, 0., length(fract(sg) - .5));
      alb = mix(alb, vec3(.07, .12, .38), chan); mtl = mix(mtl, 0., chan); rgh = mix(rgh, .12, chan);
      glow += chan * vec3(1., .8, .45) * st * 1.4;
      vec2 cq = vec2(abs(Q.x) - 4.82, abs(Q.z) - 4.82);
      float rose = top * corner * (smoothstep(.015, 0., abs(star8(cq))) + smoothstep(.012, 0., abs(length(cq) - .3)));
      float eng = clamp(scale + lines + rose, 0., 1.);
      alb *= 1. - eng * .75; rgh = mix(rgh, .6, eng);`,
    }
    // 시계공: watchmaker's steel: Côtes de Genève on the top, a minute track at the inner edge, blued screws, a polished bevel
    case 'watch': return { mat: { metalness: 1, roughness: .28, clearcoat: .3 }, maps: { tS: tex('steel', 'c') }, body: /* glsl */`
      alb = tri(tS, Q, Nw, .5) * vec3(.88, .9, .94); mtl = 1.; rgh = .3;
      float cot = .5 + .5 * sin((Q.x + Q.z) * 9.);
      alb *= mix(1., .78 + .3 * cot, top);
      float track = top * step(.05, w) * step(w, .2) * (smoothstep(.05, .02, abs(fract(s * 7.5) - .5)) * step(w, .14) + smoothstep(.04, .015, abs(fract(s * 1.5) - .5)));
      float ring = top * (smoothstep(.01, .003, abs(w - .05)) + smoothstep(.01, .003, abs(w - .2)));
      alb *= 1. - clamp(track + ring, 0., 1.) * .8;
      vec2 sp = vec2(fract(s / 2.) - .5, w - .62); float sc = smoothstep(.07, .06, length(sp)) * top;
      float slot = smoothstep(.012, .0, abs(sp.x * .7 + sp.y * .7)) * sc;
      alb = mix(alb, vec3(.12, .2, .55) * (1. - slot * .7), sc); rgh = mix(rgh, .15, sc);
      float bev = smoothstep(.04, .0, w) * top; alb += bev * .25; rgh = mix(rgh, .08, bev);`,
    }
    // 수정: rock crystal, cut in facets, with veils inside
    case 'crystal': return { mat: { transmission: .92, thickness: 1.2, ior: 1.54, roughness: .05, clearcoat: 1, dispersion: 2, attenuationColor: new T.Color(0xe8f4ff), attenuationDistance: 3 }, body: /* glsl */`
      alb = vec3(.95, .97, 1.); rgh = .05;
      vec3 vc = voro3(Q * 1.6); float veil = smoothstep(.5, .85, fbm3(Q * 2.5)) * .25;
      glow += vec3(.7, .85, 1.) * (smoothstep(.03, 0., vc.y) * .25 + veil * .15);`,
    }
    // 고대 석판: carved dark stone with copper in its joints; runes cut along the band, a faint glow in the cuts
    case 'slab': return { mat: { roughness: .8 }, maps: { tSl: tex('slab', 'c'), tMo: tex('moss', 'c') }, body: /* glsl */`
      alb = tri(tSl, Q, Nw, .3) * vec3(.9, .92, .95); rgh = .78;
      // a rune per cell along the band: three strokes between points of a 3 x 3 grid
      vec2 rc = vec2(s * 2.2, (w - .55) * 3.6); vec2 id = floor(rc); vec2 f = fract(rc);
      float rune = 1e3;
      if (abs(w - .55) < .14 && corner < .5) for (int k = 0; k < 3; k++) {
        vec2 a = floor(h22(id + float(k) * 3.1) * 3.) / 2. * .6 + .2, b = floor(h22(id + float(k) * 7.7) * 3.) / 2. * .6 + .2;
        vec2 pa = f - a, ba = b - a + 1e-4; float hh = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); rune = min(rune, length(pa - ba * hh)); }
      float cut = top * smoothstep(.06, .03, rune);
      alb *= 1. - cut * .6;
      glow += cut * vec3(.3, .9, .8) * (.25 + .2 * sin(uTime * .8 + id.x));
      float moss = smoothstep(.62, .8, fbm2(Q.xz * 1.5)) * top * (1. - cut);
      alb = mix(alb, tri(tMo, Q, Nw, .8) * .5, moss * .6);`,
    }
    // 스테인드글라스: coloured glass in lead, lit from inside the frame
    case 'stained': return { mat: { roughness: .1, clearcoat: 1 }, body: /* glsl */`
      vec3 v = voro2(vec2(s * 1.8, w * 3.2));
      float lead = smoothstep(.05, .02, v.y) + (1. - top) + smoothstep(.04, .0, w) + smoothstep(.96, 1., w);
      lead = clamp(lead, 0., 1.);
      float hue = v.z;
      vec3 pal = hue < .25 ? vec3(.75, .05, .08) : hue < .5 ? vec3(.06, .16, .7) : hue < .75 ? vec3(.95, .6, .08) : vec3(.05, .5, .2);
      pal *= .8 + .4 * fbm2(vec2(s, w) * 12.);
      alb = mix(pal * .25, vec3(.08, .08, .085), lead); rgh = mix(.08, .45, lead); mtl = lead * .6;
      glow += pal * (1. - lead) * (.7 + .3 * sin(uTime * .5 + hue * 20.)) * 1.1;`,
    }
    // 흑단: French-polished ebony with brass stringing and mother-of-pearl dots
    case 'ebony': return { mat: { roughness: .25, clearcoat: 1, clearcoatRoughness: .04, iridescence: 0 }, maps: { tE: tex('ebony', 'c'), tB: tex('brass', 'c') }, body: /* glsl */`
      alb = tri(tE, Q * vec3(1., 1., 1.), Nw, .35) * .38; rgh = .3;
      float str = top * (smoothstep(.012, .004, abs(w - .12)) + smoothstep(.012, .004, abs(w - .88)));
      alb = mix(alb, tri(tB, Q, Nw, 1.) * vec3(1.05, .85, .5), str); mtl = str;
      vec2 dp = vec2(fract(s / 1.) - .5, w - .5); float dot1 = smoothstep(.07, .06, length(dp)) * top * (1. - corner);
      vec2 cq = vec2(abs(Q.x) - 4.82, abs(Q.z) - 4.82); float cd = smoothstep(.16, .15, length(cq)) * top * corner;
      float pearl = max(dot1, cd);
      vec3 vd = normalize(cameraPosition - vWp);
      alb = mix(alb, vec3(.92, .9, .88) + spectrum(fract(dot(vd, Nw) * 2. + fbm2(Q.xz * 9.))) * .25, pearl); rgh = mix(rgh, .15, pearl);`,
    }
    // 관측창: black anodised aluminium, machined: a fine brush along the band, a polished chamfer that catches the lamp,
    // an hour scale engraved in white (right ascension, 24 hours round the board), and a cold status light at each
    // corner that breathes, each on its own beat
    case 'dome': return { mat: { metalness: .85, roughness: .32, clearcoat: .45, clearcoatRoughness: .18 }, body: /* glsl */`
      alb = vec3(.034, .036, .042) * (.9 + .2 * fbm2(vec2(s * 30., w * 2.))); mtl = .85;
      rgh = .34 - .06 * (.5 + .5 * sin(s * 700. + fbm2(vec2(s * 2., w * 40.)) * 5.));
      float minor = top * step(.7, w) * step(w, .8) * smoothstep(.01, .004, abs(fract(s * 4.) - .5) * .25);
      float major = top * step(.62, w) * step(w, .86) * smoothstep(.012, .005, abs(fract(s * .5) - .5) * 2.);
      float rings = top * (smoothstep(.01, .004, abs(w - .9)) + smoothstep(.01, .004, abs(w - .58)));
      float eng = clamp(minor + major + rings, 0., 1.) * (1. - corner);
      alb = mix(alb, vec3(.78, .8, .84), eng); rgh = mix(rgh, .5, eng); mtl = mix(mtl, .3, eng); glow += eng * vec3(.5, .6, .8) * .025;
      float bev = smoothstep(.045, .0, w) * top; alb = mix(alb, vec3(.55, .57, .6), bev); rgh = mix(rgh, .1, bev); mtl = max(mtl, bev);
      vec2 cq = vec2(abs(Q.x) - 4.82, abs(Q.z) - 4.82); float led = smoothstep(.075, .05, length(cq)) * top * corner;
      float ring2 = smoothstep(.012, .004, abs(length(cq) - .16)) * top * corner;
      alb = mix(alb, vec3(.02, .03, .05), led); alb = mix(alb, vec3(.7, .72, .76), ring2);
      glow += vec3(.35, .68, 1.) * led * (.25 + .75 * pow(.5 + .5 * sin(uTime * (.9 + .3 * sign(Q.x)) + sign(Q.z) * 1.9), 3.)) * 1.8;`,
    }
    // 성탄: deep green lacquer with a gilt holly garland
    case 'candle': return { mat: { roughness: .2, clearcoat: 1, clearcoatRoughness: .05 }, maps: { tB: tex('brass', 'c') }, body: /* glsl */`
      alb = vec3(.02, .12, .07) * (.85 + .3 * fbm2(Q.xz * 3.)); rgh = .25;
      float vine = abs(w - .5 - .12 * sin(s * 3.2));
      float stem = smoothstep(.02, .008, vine);
      vec2 lp = vec2(fract(s * 1.6) - .5, (w - .5 - .12 * sin(s * 3.2)) * 3.);
      float leaf = smoothstep(.04, .0, abs(length(lp * vec2(1., 1.6)) - .26)) * step(.2, abs(lp.x));
      float berry = smoothstep(.055, .045, length(vec2(fract(s * 1.6 + .5) - .5, (w - .5 - .12 * sin(s * 3.2)) * 3.)));
      float gold = top * clamp(stem + leaf, 0., 1.);
      alb = mix(alb, tri(tB, Q, Nw, 1.) * vec3(1.1, .85, .45), gold); mtl = gold; rgh = mix(rgh, .25, gold);
      alb = mix(alb, vec3(.45, .02, .03), berry * top); rgh = mix(rgh, .1, berry * top);
      float edgeL = top * (smoothstep(.012, .004, abs(w - .06)) + smoothstep(.012, .004, abs(w - .94)));
      alb = mix(alb, vec3(1., .78, .38), edgeL); mtl = max(mtl, edgeL);`,
    }
  }
}
const cache = new Map<FrameStyle, T.MeshPhysicalMaterial | null>()
export function frameMaterial(f: FrameStyle): T.MeshPhysicalMaterial | null {
  if (cache.has(f)) return cache.get(f)!
  const s = specOf(f)
  if (!s) { cache.set(f, null); return null }
  const m = new T.MeshPhysicalMaterial({ color: 0xffffff, ...s.mat })
  const uniforms: Record<string, T.IUniform> = { uRev: { value: new T.Vector4(2, 0, 0, 0) } }
  for (const [k, t] of Object.entries(s.maps ?? {})) uniforms[k] = { value: t }
  const p: Patch = { key: 'frame-' + f, uniforms, head: TRI, color: PRE + s.body + OUT + '\n diffuseColor.rgb = alb * diffuse;', rough: 'roughnessFactor = rgh; metalnessFactor = mtl;', emissive: 'totalEmissiveRadiance += glow;' }
  patch(m, p)
  cache.set(f, m)
  return m
}
export function setFrameReveal(m: T.Material, progress: number) {
  const u = m.userData.uniforms; if (u) (u.uRev.value as T.Vector4).x = progress >= 1 ? 2 : progress
}
/** A copy of a frame material for a wall (its own clipping planes). */
export function frameClone(m: T.MeshPhysicalMaterial, clip: T.Plane[]): T.MeshPhysicalMaterial {
  const c = m.clone(); const ps = m.userData.patchSpec as Patch | undefined
  if (!ps) { c.clippingPlanes = clip; return c }
  patch(c, { ...ps, key: ps.key + '-wall', color: (ps.color ?? '').replace('if (uRev.x < 1.5)', 'if (false)') })
  c.clippingPlanes = clip
  return c
}

// ── props: things that stand on a frame (the 성탄 frame's candles) ──
let candles: Promise<T.Group> | null = null
/** Brass candleholders at the four corners, each with a living flame (the model's flame is replaced by a shader). */
export function candleProps(): Promise<T.Group> {
  candles ??= (async () => {
    const buf = await openSealed(import.meta.env.BASE_URL + 'models/candles.bin')
    const gltf = await new GLTFLoader().parseAsync(buf, '')
    const src = gltf.scene, small = src.getObjectByName('brass_candleholder_01')!, tall = src.getObjectByName('brass_candleholder_02')!
    const out = new T.Group(); out.name = 'candles'
    const flameMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `uniform float uTime; varying vec2 vUv; varying float vSeed; attribute float seed;
        void main(){ vUv = uv; vec3 p = position; float h = clamp(uv.y, 0., 1.); p.x += sin(uTime * 7. + position.y * 40.) * .004 * h; vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        void main(){ float f = .85 + .15 * sin(uTime * 13.) * sin(uTime * 7.3); vec3 c = mix(vec3(1., .45, .1), vec3(1., .95, .75), smoothstep(.0, .6, 1. - vUv.y)); gl_FragColor = vec4(c * f * 1.6, 1.); }`,
    })
    const glowTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!; const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,200,120,1)'); gr.addColorStop(.3, 'rgba(255,150,60,.35)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(cv) })()
    const dress = (o: T.Object3D) => {
      const c = o.clone(true)
      const flames: T.Vector3[] = []
      c.traverse(x => {
        const m = x as T.Mesh; if (!m.isMesh) return
        m.castShadow = true; m.receiveShadow = true
        const mn = (m.material as T.Material).name
        if (mn.includes('flame')) {
          m.material = flameMat; m.castShadow = false
          m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox!; flames.push(b.getCenter(new T.Vector3()))
        }
      })
      // a halo where each flame is (a sprite: always facing the camera)
      for (const f of flames) { const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, blending: T.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); s.position.copy(f); s.scale.setScalar(.09); s.userData.halo = true; c.add(s) }
      return c
    }
    // the model is life size (a 40 cm candelabra beside a 70 cm board would hide the game): table-piece scale, the
    // candelabra at the far corners, a single candle at the near ones (low, out of the line of sight)
    const put = (o: T.Object3D, x: number, z: number, rot: number, k: number) => { const c = dress(o); c.scale.setScalar(k); c.position.set(x, 0, z); c.rotation.y = rot; out.add(c) }
    put(tall, -5.0, 5.0, -.8, 4.6); put(tall, 5.0, 5.0, .8, 4.6); put(small, 5.0, -5.0, 2.1, 2.6); put(small, -5.0, -5.0, -2.1, 2.6)
    out.userData.flame = flameMat
    return out
  })()
  return candles
}

// v1.8 기물: every set is the original "A Beautiful Game" form (so no set is cruder than the default), with a material
// of its own: patterns live in the piece's own space (they ride with it, never swim), lighting stays physical.
// Legendary sets also carry an aura: one cloud of points for the whole board that follows the pieces (one draw call).
import * as T from 'three'
import { patch, tex, SOFT, NOISE, CLOCK, cloneMaterial, type Patch } from './fxlib'

export type PieceStyle = 'abg' | 'classic' | 'glass' | 'brass' | 'porcelain' | 'kintsugi' | 'ember' | 'prism' | 'ferro' | 'royal' | 'nebula' | 'moon' | 'fossil' | 'mercury' | 'ornament' | 'eclipse'

/** GLSL: triplanar sampling in the piece's own space. */
const TRI = /* glsl */`
vec3 tri(sampler2D t, vec3 p, vec3 n, float s){ vec3 w = pow(abs(n), vec3(4.)); w /= dot(w, vec3(1.));
  return texture2D(t, p.zy * s).rgb * w.x + texture2D(t, p.xz * s).rgb * w.y + texture2D(t, p.xy * s).rgb * w.z; }
`
// the piece's own position (world units, from its base) and height share
const HEAD = /* glsl */`varying vec3 vPo; varying vec3 vPn;`
const VHEAD = /* glsl */`attribute vec3 opos; attribute vec3 onrm;`
const VERT = /* glsl */`vPo = opos; vPn = onrm;`

interface PSpec { w: T.MeshPhysicalMaterialParameters; b: T.MeshPhysicalMaterialParameters; p?: Omit<Patch, 'key'>; side?: boolean }
const S = (w: boolean) => w ? '1.' : '0.'
function spec(style: Exclude<PieceStyle, 'abg' | 'classic'>, white: boolean): { mat: T.MeshPhysicalMaterialParameters; patch?: Omit<Patch, 'key'> } {
  const W = white
  switch (style) {
    case 'glass': return { mat: W ? { transmission: 1, roughness: .04, ior: 1.5, thickness: .9, clearcoat: 1, attenuationColor: new T.Color(0xeaf6ff), attenuationDistance: 2.4 }
      : { color: 0x9aa8b8, transmission: .94, roughness: .07, ior: 1.5, thickness: .9, clearcoat: 1, attenuationColor: new T.Color(0x2c3644), attenuationDistance: 1.1 } }
    case 'brass': return W ? { mat: { color: 0xffffff, metalness: 1, roughness: .26, clearcoat: .3 }, patch: { uniforms: { tB: { value: tex('brass', 'c') } }, color: `diffuseColor.rgb *= tri(tB, vPo, vPn, 1.6) * vec3(1.06, .9, .62);` } }
      : { mat: { color: 0xffffff, roughness: .3, clearcoat: .9, clearcoatRoughness: .14 }, patch: { uniforms: { tE: { value: tex('ebony', 'c') } }, color: `diffuseColor.rgb *= tri(tE, vPo * vec3(1., .35, 1.), vPn, 1.3) * .32;` } }
    case 'porcelain': return W ? { mat: { color: 0xf4f1ea, roughness: .14, clearcoat: 1, clearcoatRoughness: .04, sheen: .3, sheenColor: new T.Color(0xdfe8ff) } }
      : { mat: { color: 0xffffff, roughness: .1, clearcoat: 1, clearcoatRoughness: .03 }, patch: {
        // tenmoku: black glaze that breaks to rust brown where it runs thin (the rims, the top)
        color: `float thin = pow(1. - abs(dot(normalize(vPn), vec3(0., 1., 0.))), 6.) * .0 + smoothstep(.55, 1., fbm3(vPo * 9.)) * .5 + smoothstep(.0, .02, vPo.y) * 0.;
                diffuseColor.rgb *= mix(vec3(.02, .015, .012), vec3(.35, .16, .06), thin * .7 + .15 * smoothstep(.6, .9, fbm3(vPo * 30.)));` } }
    // 금계: craquelure in the glaze, and a few breaks mended with gold (kintsugi); the gold stands proud and shines
    case 'kintsugi': return { mat: { color: 0xffffff, roughness: W ? .16 : .08, clearcoat: 1, clearcoatRoughness: .05 }, patch: {
      color: `vec3 v = voro3(vPo * 7.); vec3 big = voro3(vPo * 2.6 + 3.);
        float crackle = smoothstep(.025, .0, v.y) * ${S(W)};
        float gold = smoothstep(.03, .008, big.y) * step(.45, fbm3(vPo * 3. + 1.));
        vec3 glaze = ${W ? 'mix(vec3(.86, .9, .82), vec3(.78, .86, .76), fbm3(vPo * 4.))' : 'mix(vec3(.025, .02, .02), vec3(.09, .02, .015), smoothstep(.4, .8, fbm3(vPo * 3.)))'};
        glaze *= 1. - crackle * .35;
        shouGold = gold;
        diffuseColor.rgb *= mix(glaze, vec3(1., .74, .3), gold);`,
      fragHead: 'float shouGold = 0.;',
      rough: 'roughnessFactor = mix(roughnessFactor, .2, shouGold); metalnessFactor = mix(metalnessFactor, 1., shouGold);',
      emissive: 'totalEmissiveRadiance += vec3(1., .7, .3) * shouGold * .06;' } }
    // 불씨: basalt with magma in its fissures, breathing and creeping upward; white is pale pumice with cooler veins
    case 'ember': return { mat: { color: 0xffffff, roughness: W ? .7 : .35, clearcoat: W ? 0 : .5 }, patch: {
      color: `vec3 v = voro3(vPo * 6. + vec3(0., -uTime * .08, 0.)); float n = fbm3(vPo * 12.);
        shouHeat = smoothstep(.06, .0, v.y - .02 * n) * (.55 + .45 * sin(uTime * 2.1 + v.z * 20.));
        vec3 rock = ${W ? 'vec3(.62, .58, .54) * (.75 + .25 * n)' : 'vec3(.04, .035, .033) * (.7 + .6 * n)'};
        diffuseColor.rgb *= mix(rock, vec3(.1, .02, .0), shouHeat);`,
      fragHead: 'float shouHeat = 0.;',
      emissive: `totalEmissiveRadiance += mix(vec3(1., .25, .02), vec3(1., .8, .35), shouHeat * shouHeat) * shouHeat * ${W ? '1.4' : '2.4'};` } }
    // 분광: crystal that splits light (dispersion), cut into facets
    case 'prism': return { mat: W ? { color: 0xffffff, transmission: 1, roughness: .02, ior: 1.7, thickness: 1.3, dispersion: 6, clearcoat: 1, iridescence: .35, iridescenceIOR: 1.5 }
      : { color: 0xb8a0d8, transmission: .96, roughness: .03, ior: 1.72, thickness: 1.3, dispersion: 6, clearcoat: 1, attenuationColor: new T.Color(0x3a1d5e), attenuationDistance: .9 }, patch: {
      normal: `vec3 f = voro3(vPo * 8.); vec3 fn = normalize(h33(vec3(f.z * 91.)) - .5);
        normal = normalize(normal + (mat3(viewMatrix) * fn) * .35 * (1. - smoothstep(.0, .04, f.y)) + (mat3(viewMatrix) * fn) * .18);` } }
    // 자성유체: a liquid that answers a field: Rosensweig spikes rise and fall on a lattice; mirror black or quicksilver
    case 'ferro': return { mat: { color: W ? 0xd8dde4 : 0x0c0c0e, metalness: W ? 1 : .6, roughness: W ? .05 : .08, clearcoat: 1, clearcoatRoughness: .02 }, patch: {
      vert: `{ vec3 c = voro3(opos * 9.); float pulse = .5 + .5 * sin(uTime * 1.3 + opos.y * 6.);
          float up = smoothstep(.0, .25, onrm.y + .3);
          float spike = pow(max(0., 1. - c.x * 2.6), 2.2) * (.35 + .65 * pulse) * up;
          transformed += normal * spike * .02 / uLocal; }`,
      uniforms: { uLocal: { value: 1 } },
      normal: `vec3 dn = normalize(cross(dFdx(vWp), dFdy(vWp))); normal = normalize(mix(normal, (viewMatrix * vec4(dn, 0.)).xyz, .65));` } }
    // 왕립학회: a turned instrument: boxwood or rosewood with brass collars engraved like a rule
    case 'royal': return { mat: { color: 0xffffff, roughness: .38, clearcoat: .6, clearcoatRoughness: .2 }, patch: {
      uniforms: { tW: { value: tex(W ? 'maple' : 'rosewood', 'c') }, tBr: { value: tex('brass', 'c') } },
      color: `float y = vPo.y; float band = step(.5, fract(y * 5.2 + .1)) * 0.;
        float collar = smoothstep(.004, .0, abs(fract(y * 4.) - .5) - .055);
        float ticks = step(.82, fract(atan(vPo.z, vPo.x) * 9.549)) * smoothstep(.01, 0., abs(fract(y * 4.) - .5) - .03);
        vec3 wood = tri(tW, vPo * vec3(1., .25, 1.), vPn, 1.4) * ${W ? 'vec3(1.08, .98, .82)' : 'vec3(.7, .5, .42)'};
        vec3 br = tri(tBr, vPo, vPn, 2.) * vec3(1.05, .86, .55);
        shouBr = collar;
        diffuseColor.rgb *= mix(wood, br * (1. - ticks * .7), collar);`,
      fragHead: 'float shouBr = 0.;',
      rough: 'roughnessFactor = mix(roughnessFactor, .24, shouBr); metalnessFactor = mix(metalnessFactor, 1., shouBr);' } }
    // 성운: a glass shell with a nebula inside it, marched through the piece's own volume
    case 'nebula': return { mat: W ? { color: 0xd3dcef, roughness: .03, transmission: .55, thickness: 1, ior: 1.5, clearcoat: 1, metalness: 0 }
      : { color: 0x0c0e1a, roughness: .05, clearcoat: 1, clearcoatRoughness: .03, metalness: 0 }, patch: {
      // a slow, soft cloud (domain-warped, low frequency) seen through the glass with parallax, and a few far stars
      emissive: `{ vec3 rd = normalize(vWp - cameraPosition); vec3 acc = vec3(0.); float tr = 1.;
          for (int i = 0; i < 10; i++) { vec3 p = vPo + rd * (float(i) * .05 + .02);
            float inside = smoothstep(.36, .16, length(p.xz));
            vec3 q = p * 2.6 + vec3(0., uTime * .025, uTime * .015);
            float d = fbm3(q + .7 * vec3(fbm3(q * 1.7 + 4.), 0., fbm3(q * 1.7 - 3.)));
            float dd = smoothstep(.5, .85, d) * inside;
            float hue = fbm3(p * 1.4 + 7.);
            vec3 c = ${W ? 'mix(vec3(.22, .5, .95), vec3(.95, .72, .42), hue)' : 'mix(vec3(.6, .12, .55), vec3(.12, .22, .9), hue)'};
            acc += tr * c * dd * ${W ? '.2' : '.3'}; tr *= 1. - dd * .3;
            acc += step(.9965, h31(floor(p * 34.))) * inside * tr * vec3(1., .96, .9) * .8; }
          totalEmissiveRadiance += acc; }` } }
    // 월광: moonstone and labradorite: a blue light that floats under the surface and slides as you move
    case 'moon': return { mat: W ? { color: 0xe9ecf2, roughness: .12, clearcoat: 1, clearcoatRoughness: .04, transmission: .25, thickness: .8, sheen: .6, sheenColor: new T.Color(0xbfd4ff) }
      : { color: 0x2a2e33, roughness: .14, clearcoat: 1, clearcoatRoughness: .05 }, patch: {
      emissive: `{ vec3 vd = normalize(cameraPosition - vWp); vec3 n = normalize(vWn);
          ${W ? `float sch = pow(max(0., dot(reflect(-vd, n), normalize(vec3(.2, 1., .35)))), 3.) * (.6 + .4 * fbm3(vPo * 3. + uTime * .03));
                 totalEmissiveRadiance += vec3(.35, .55, 1.) * sch * .55;`
              : `float patchN = fbm3(vPo * 3.5); float ang = dot(n, vd) * 3. + patchN * 4.;
                 vec3 lab = spectrum(fract(ang * .25 + .3)) * vec3(.4, .9, 1.) ;
                 float on = smoothstep(.45, .7, patchN) * pow(max(0., dot(reflect(-vd, n), normalize(vec3(-.3, 1., .4)))), 2.);
                 totalEmissiveRadiance += lab * on * .7;`} }` } }
    // 화석: stone with ammonites in it: cream limestone with brown shells, or slate with pyrite (gold) ones
    case 'fossil': return { mat: { color: 0xffffff, roughness: .62 }, patch: {
      uniforms: { tSt: { value: tex(W ? 'granite' : 'marble', 'c') } },
      color: `vec3 st = tri(tSt, vPo, vPn, 1.6) * ${W ? 'vec3(1.25, 1.12, .92)' : 'vec3(.55, .55, .6)'};
        // ammonites: logarithmic spirals around a few centres in the piece's space
        float shell = 0., ridge = 0.;
        for (int k = 0; k < 3; k++) { vec3 c = (h33(vec3(float(k) * 7.1, 3., 1.)) - .5) * vec3(.4, 1.2, .4) + vec3(0., .5, 0.);
          vec3 d = vPo - c; vec2 q = vec2(length(d.xz) * sign(d.x + 1e-4), d.y); float r = length(q) + 1e-4, a = atan(q.y, q.x);
          float sp = fract((log(r) * 4.4 - a) / 6.2832);
          float inR = smoothstep(.13, .11, r);
          shell = max(shell, inR); ridge = max(ridge, inR * smoothstep(.12, .0, abs(sp - .5) - .38) + inR * step(.86, fract(a * 4.77 + log(r) * 6.)) * .5); }
        shouPy = ${W ? '0.' : 'shell'};
        vec3 sc = ${W ? 'vec3(.55, .38, .22)' : 'vec3(.95, .75, .38)'};
        diffuseColor.rgb *= mix(st, sc * (.6 + .4 * (1. - ridge)), shell);`,
      fragHead: 'float shouPy = 0.;',
      rough: 'roughnessFactor = mix(roughnessFactor, .28, shouPy); metalnessFactor = mix(metalnessFactor, .95, shouPy);' } }
    // 수은: liquid metal with slow ripples climbing it
    case 'mercury': return { mat: { color: W ? 0xe6e9ee : 0x30343b, metalness: 1, roughness: W ? .03 : .06, clearcoat: 1, clearcoatRoughness: .02 }, patch: {
      normal: `float w = sin(vPo.y * 38. - uTime * 2.2 + fbm3(vPo * 6.) * 3.); vec3 g = vec3(0., w, 0.) * .08 + (vec3(fbm3(vPo * 14. + uTime * .2), 0., fbm3(vPo * 14. - uTime * .2)) - .5) * .12;
        normal = normalize(normal + mat3(viewMatrix) * g);` } }
    // 일식: the black side is a body in eclipse: black glass whose rim burns with a thin corona (hot at the very edge,
    // moving like a solar limb); the white side is pale platinum with cold starlight on its edges
    case 'eclipse': return { mat: W ? { color: 0xdfe2e8, metalness: .9, roughness: .17, clearcoat: 1, clearcoatRoughness: .05 }
      : { color: 0x040406, roughness: .04, clearcoat: 1, clearcoatRoughness: .02 }, patch: {
      emissive: `{ vec3 vd = normalize(cameraPosition - vWp); vec3 n = normalize(vWn); float f = 1. - abs(dot(n, vd));
          ${W ? `totalEmissiveRadiance += vec3(.5, .66, 1.) * pow(f, 5.) * .45;`
              : `float flick = .7 + .3 * sin(uTime * 1.3 + vPo.y * 22. + fbm3(vPo * 7. + vec3(0., uTime * .25, 0.)) * 6.);
                 totalEmissiveRadiance += (mix(vec3(1., .4, .08), vec3(1., .9, .7), pow(f, 10.)) * pow(f, 5.5) * 1.1 + vec3(1., .95, .85) * pow(f, 14.) * 2.4) * flick;`} }` } }
    // 성탄 장식: antique mercury glass: silvering that is mottled and foxed, coloured glass over silver, gold bands
    case 'ornament': return { mat: { color: 0xffffff, metalness: 1, roughness: .1, clearcoat: 1, clearcoatRoughness: .03 }, patch: {
      color: `float fox = smoothstep(.55, .75, fbm3(vPo * 14.)) * .55 + smoothstep(.7, .85, fbm3(vPo * 40.)) * .3;
        float bandY = fract(vPo.y * 3.2); float band = smoothstep(.02, .0, abs(bandY - .5) - .04);
        vec3 glassC = ${W ? 'vec3(.92, .93, .96)' : 'vec3(.55, .05, .07)'};
        shouBand = band;
        diffuseColor.rgb *= mix(glassC * (1. - fox * .55) + vec3(.06, .05, .04) * fox, vec3(1., .78, .38), band);`,
      fragHead: 'float shouBand = 0.;',
      rough: 'roughnessFactor = mix(roughnessFactor + .0, .22, shouBand);' } }
  }
}

/** The piece's own space, baked once per geometry: position and normal relative to the piece's base, in world units. */
function bake(mesh: T.Mesh, root: T.Object3D) {
  const g = mesh.geometry
  if (g.getAttribute('opos')) return
  root.updateMatrixWorld(true)
  const rel = new T.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld), nm = new T.Matrix3().getNormalMatrix(rel)
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), op = new Float32Array(p.count * 3), on = new Float32Array(p.count * 3), v = new T.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(rel); op.set([v.x, v.y, v.z], i * 3)
    if (n) { v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); on.set([v.x, v.y, v.z], i * 3) }
  }
  g.setAttribute('opos', new T.BufferAttribute(op, 3)); g.setAttribute('onrm', new T.BufferAttribute(on, 3))
  // the local-to-world scale (displacement is written in world units)
  const s = new T.Vector3(); rel.decompose(new T.Vector3(), new T.Quaternion(), s); g.userData.local = s.x
}

const mats = new Map<string, T.MeshPhysicalMaterial>()
function material(style: Exclude<PieceStyle, 'abg' | 'classic'>, white: boolean, local: number): T.MeshPhysicalMaterial {
  const key = style + (white ? 'w' : 'b') + (style === 'ferro' ? local.toFixed(5) : '')
  let m = mats.get(key)
  if (m) return m
  const s = spec(style, white)
  m = new T.MeshPhysicalMaterial({ color: 0xffffff, ...s.mat })
  const p = s.patch ?? {}
  const uniforms = { ...(p.uniforms ?? {}) }
  if (style === 'ferro') uniforms.uLocal = { value: local }
  patch(m, { ...p, uniforms, key: 'set-' + key, head: HEAD + TRI + (p.head ?? ''), vertHead: VHEAD, vert: VERT + (p.vert ?? '') })
  mats.set(key, m)
  return m
}
/** A tunable copy of a product material (the editor's colour and finish over the product's own pattern). */
export function retune(m: T.Material): T.MeshPhysicalMaterial | null {
  if (!m.userData.patchSpec) return null
  return cloneMaterial(m as T.MeshPhysicalMaterial, '-tuned')
}
/** Dress a piece made from the original set in a style (in place). */
export function dress(obj: T.Object3D, style: PieceStyle) {
  if (style === 'abg' || style === 'classic') return obj
  const white = obj.userData.side === 'w'
  obj.updateMatrixWorld(true)
  obj.traverse(x => {
    const m = x as T.Mesh; if (!m.isMesh) return
    bake(m, obj)
    m.material = material(style, white, (m.geometry.userData.local as number) || 1)
  })
  return obj
}

// ── auras: the legendary sets' particles, one cloud for every piece on the board ──
export type Aura = 'embers' | 'stars' | 'gold' | 'filings' | 'glints' | 'mist' | 'snow' | 'orbit'
export const AURA: Partial<Record<PieceStyle, Aura>> = { ember: 'embers', nebula: 'stars', kintsugi: 'gold', ferro: 'filings', prism: 'glints', moon: 'mist', ornament: 'snow', eclipse: 'orbit' }
const AURA_MODE: Record<Aura, number> = { embers: 0, stars: 1, gold: 2, filings: 3, glints: 4, mist: 5, snow: 6, orbit: 7 }
const AURA_COL: Record<Aura, [number, number]> = { embers: [0xffa040, 0xff5010], stars: [0xbfd8ff, 0xa9b6ff], gold: [0xffd890, 0xffc060], filings: [0xc8d0dc, 0x606878], glints: [0xffffff, 0xd8c0ff], mist: [0xcfe0ff, 0x9fb0d0], snow: [0xffffff, 0xfff4e0], orbit: [0xcfe0ff, 0xffb27a] }
export class AuraCloud {
  readonly points: T.Points
  private mat: T.ShaderMaterial
  private slots: T.Vector4[] = Array.from({ length: 32 }, () => new T.Vector4(0, -99, 0, 0))
  constructor(px: number) {
    const N = 32 * 28
    const g = new T.BufferGeometry(), seed = new Float32Array(N * 4)
    for (let i = 0; i < N; i++) seed.set([Math.floor(i / 28), Math.random(), Math.random(), Math.random()], i * 4)
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('seed', new T.BufferAttribute(seed, 4))
    this.mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uTime: CLOCK, px: { value: px }, uP: { value: this.slots }, mode: { value: 0 }, cW: { value: new T.Color() }, cB: { value: new T.Color() }, on: { value: 0 } },
      vertexShader: `uniform float uTime;` + NOISE + /* glsl */`uniform float px, mode, on; uniform vec4 uP[32]; attribute vec4 seed; varying float a; varying float side; varying float vm;
        void main(){
          vec4 P = uP[int(seed.x)]; side = mod(P.w, 2.); vm = mode;
          float t = uTime, s1 = seed.y, s2 = seed.z, s3 = seed.w, h = floor(P.w / 2.) / 100.;   // P: x, y, z, w = side + 2 * height (cm)
          vec3 o = vec3(0.); a = 0.;
          if (mode < .5) { float life = fract(t * (.25 + s2 * .2) + s1); float an = s3 * 6.28; o = vec3(cos(an) * (.15 + .08 * s2), h * .3 + life * (h * 1.1 + .4), sin(an) * (.15 + .08 * s2)) + vec3(sin(t * 3. + s1 * 30.), 0., cos(t * 2.7 + s2 * 30.)) * .04 * life; a = sin(life * 3.1416) * .9; }
          else if (mode < 1.5) { float an = s1 * 6.28 + t * (.3 + s2 * .4) * (s3 > .5 ? 1. : -1.); float rr = .28 + s2 * .18; o = vec3(cos(an) * rr, h * (.15 + .8 * s3), sin(an) * rr); a = .55 + .45 * sin(t * 4. + s1 * 40.); }
          else if (mode < 2.5) { float life = fract(t * .12 + s1); o = vec3((s2 - .5) * .7, h * (1.1 - life * 1.1), (s3 - .5) * .7) + vec3(sin(t + s1 * 9.), 0., cos(t * .8 + s2 * 9.)) * .08; a = sin(life * 3.1416) * (.4 + .6 * pow(max(0., sin(t * 3. + s1 * 50.)), 6.)); }
          else if (mode < 3.5) { float u = fract(t * .18 + s1) * 6.2832, side2 = s2 > .5 ? 1. : -1., rr = .2 + s3 * .35; o = vec3(sin(u) * rr * side2, h * .5 + cos(u) * rr * 1.3, 0.); o.xz = mat2(cos(s3 * 6.28), -sin(s3 * 6.28), sin(s3 * 6.28), cos(s3 * 6.28)) * o.xz; a = .5; }
          else if (mode < 4.5) { o = vec3((s1 - .5) * .45, h * s2 * 1.05, (s3 - .5) * .45); a = pow(max(0., sin(t * (1. + s3 * 2.) + s1 * 60.)), 24.) * 1.4; }
          else if (mode < 5.5) { float life = fract(t * .07 + s1); float an = s2 * 6.28 + t * .1; o = vec3(cos(an), 0., sin(an)) * (.3 + life * .35) + vec3(0., .02 + s3 * .1, 0.); a = sin(life * 3.1416) * .22; }
          else if (mode > 6.5) { float an = s1 * 6.2832 + t * (.8 + s2 * .5); float rr = .3 + s3 * .06; vec3 ring = vec3(cos(an) * rr, 0., sin(an) * rr);
            float tilt = .5 + s3 * .2; o = vec3(ring.x, h * .55 + ring.z * sin(tilt), ring.z * cos(tilt)); a = .25 + .75 * pow(.5 + .5 * sin(an + t * .5), 6.); }
          else { float life = fract(t * (.06 + s2 * .04) + s1); o = vec3((s2 - .5) * .8 + sin(t * .6 + s1 * 20.) * .06, h * 1.6 * (1. - life) + .05, (s3 - .5) * .8); a = smoothstep(0., .1, life) * smoothstep(1., .85, life) * .8; }
          if (P.y < -50.) a = 0.;
          a *= on;
          vec4 mv = viewMatrix * vec4(P.xyz + o, 1.);
          gl_PointSize = (mode > 6.5 ? 1.4 : mode > 5.5 ? 2.2 : mode > 4.5 ? 14. : mode > 3.5 ? 2.6 : mode > 2.5 ? 1.3 : 1.8) * (40. / -mv.z) * px;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: SOFT + /* glsl */`uniform vec3 cW, cB; varying float a; varying float side; varying float vm;
        void main(){ float s = soft(); if (s <= 0.) discard; vec3 c = side > .5 ? cW : cB; gl_FragColor = vec4(c * a * s, 1.); }`,
    })
    this.points = new T.Points(g, this.mat); this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 4
  }
  set(aura: Aura | undefined) {
    this.points.visible = !!aura; this.mat.uniforms.on.value = aura ? 1 : 0
    if (!aura) return
    this.mat.uniforms.mode.value = AURA_MODE[aura]
    ;(this.mat.uniforms.cW.value as T.Color).setHex(AURA_COL[aura][0]); (this.mat.uniforms.cB.value as T.Color).setHex(AURA_COL[aura][1])
  }
  /** Follow the pieces (only the ones that stand on the board; a falling piece leaves its aura behind). */
  update(pieces: Iterable<T.Object3D>, surface: number) {
    if (!this.points.visible) return
    let i = 0
    for (const o of pieces) {
      if (i >= 32) break
      const v = this.slots[i++], ok = o.visible && Math.abs(o.position.y - surface) < .6
      v.set(o.position.x, ok ? o.position.y : -99, o.position.z, (o.userData.side === 'w' ? 1 : 0) + 2 * Math.round(((o.userData.h as number) ?? .8) * 100))
    }
    for (; i < 32; i++) this.slots[i].y = -99
  }
}

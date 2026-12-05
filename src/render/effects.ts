// v1.8 이펙트: three slots, bought apart: how pieces arrive (등장), what a collision throws off (충돌), how a fallen piece
// goes (낙하). Entrances and falls run inside the stage (they own the pieces); collisions are here: short-lived clouds
// and rings that live in their shaders (seed + time), bound to the contact point and the line's direction.
import * as T from 'three'
import { SOFT, NOISE } from './fxlib'

export type Enter = 'drop' | 'condense' | 'assemble' | 'crystal' | 'rise' | 'ignite' | 'shimmer' | 'snow' | 'warp'
export type Hit = 'spark' | 'prism' | 'wave' | 'gold' | 'bell' | 'pulsar'
export type Fall = 'dust' | 'ash' | 'stardust' | 'drip' | 'freeze' | 'petals' | 'snow' | 'singularity'
/** the dust shader's motion for each fall (stage.dustMaterial) and its sprite shape */
export const FALL_MODE: Record<Fall, number> = { dust: 0, ash: 1, drip: 2, stardust: 3, freeze: 4, petals: 5, snow: 6, singularity: 7 }
export const FALL_COL: Record<Fall, [number, number, boolean]> = {
  dust: [0xe4d9c2, 0x3a322c, false], ash: [0xffc46a, 0xff5a1a, true], drip: [0xdfe3e8, 0x6a7078, false], stardust: [0x9fc8ff, 0xff6ad0, true],
  freeze: [0xb8e2ff, 0x78b4f0, true], petals: [0xffd6e4, 0xc0304a, false], snow: [0xffffff, 0xe8f0ff, true],
  singularity: [0xcfe2ff, 0xffb27a, true],
}
/** sprite shapes in the fragment stage (mode: 4 shard, 5 petal, 6 snowflake, else round) */
export const SHAPES = /* glsl */`
float shapeOf(float mode, vec2 q, float sd){
  if (mode > 6.5) { float r = dot(q, q); return r > .25 ? 0. : (1. - r * 4.); }
  if (mode > 5.5) { float r = length(q), a = atan(q.y, q.x); float k = abs(fract(a / 1.0472 + sd) - .5); return step(r, .5) * (smoothstep(.07, .02, k * r * 2.) + smoothstep(.16, .1, r)); }
  if (mode > 4.5) { vec2 p = mat2(cos(sd * 6.), -sin(sd * 6.), sin(sd * 6.), cos(sd * 6.)) * q; return smoothstep(.5, .4, length(p * vec2(1., 2.2))); }
  if (mode > 3.5) { vec2 p = mat2(cos(sd * 6.), -sin(sd * 6.), sin(sd * 6.), cos(sd * 6.)) * q; return step(p.y, .35) * step(-.4, p.y) * step(abs(p.x), (.35 - p.y) * .5); }
  float r = dot(q, q); return r > .25 ? 0. : (1. - r * 4.);
}`

interface Live { obj: T.Object3D; t0: number; life: number; tick?: (k: number) => void; dispose: () => void }
export class HitFx {
  private live: Live[] = []
  constructor(private scene: T.Scene, private px: number, private surface: () => number) {}
  /** A collision at `at`, along the line `dir`, with a strength 0..10. */
  play(kind: Hit, at: T.Vector3, power: number, dir: T.Vector3) {
    if (kind === 'spark') return
    const now = performance.now(), d = dir.clone().setY(0).normalize()
    if (kind === 'prism' || kind === 'gold') {
      const N = kind === 'prism' ? 220 : 160, g = new T.BufferGeometry(), seed = new Float32Array(N * 4)
      for (let i = 0; i < N; i++) seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4)
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('seed', new T.BufferAttribute(seed, 4))
      const m = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending,
        uniforms: { t: { value: 0 }, px: { value: this.px }, c: { value: at.clone() }, d: { value: d }, pw: { value: Math.min(1.6, .5 + power / 8) }, mode: { value: kind === 'prism' ? 0 : 1 } },
        vertexShader: NOISE + /* glsl */`uniform float t, px, pw, mode; uniform vec3 c, d; attribute vec4 seed; varying vec3 col; varying float a; varying float sd;
          void main(){
            vec3 side = normalize(cross(d, vec3(0., 1., 0.))); sd = seed.w;
            vec3 p = c;
            if (mode < .5) {
              // a burst of rays split into colours, thrown sideways off the line (where a real prism would bend them)
              float an = (seed.x - .5) * 2.4, sp = (2.5 + seed.y * 4.) * pw;
              vec3 dirv = normalize(side * cos(an) * (seed.z > .5 ? 1. : -1.) + vec3(0., sin(an) * .6 + .35, 0.) + d * (seed.w - .5) * .6);
              float k = 1. - exp(-t * 6.); p += dirv * sp * k * .35;
              col = spectrum(seed.y) * 1.4; a = (1. - smoothstep(.15, .7, t)) * (.6 + .4 * seed.z);
            } else {
              // gold leaf: thrown up, then fluttering down, catching the light as it turns
              float an = seed.x * 6.2832; vec3 out3 = vec3(cos(an), 0., sin(an)) * (.6 + seed.y * 1.4) * pw;
              p += out3 * (1. - exp(-t * 3.)) * .6 + vec3(0., (2.2 + seed.z * 1.5) * pw * t - 2.2 * t * t, 0.) + vec3(sin(t * 6. + seed.w * 20.), 0., cos(t * 5. + seed.x * 20.)) * .06 * t;
              p.y = max(p.y, c.y - .35);
              float flick = pow(abs(sin(t * (5. + seed.w * 6.) + seed.x * 30.)), 3.);
              col = mix(vec3(1., .72, .3), vec3(1., .92, .65), flick) * (.5 + 1.2 * flick); a = 1. - smoothstep(1.2, 2., t);
            }
            vec4 mv = modelViewMatrix * vec4(p, 1.);
            gl_PointSize = (mode < .5 ? 3.4 + seed.z * 3. : 3.5 + seed.w * 3.) * (40. / -mv.z) * px;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: SOFT + /* glsl */`uniform float mode; varying vec3 col; varying float a; varying float sd;
          void main(){ vec2 q = gl_PointCoord - .5; float s = mode < .5 ? soft() : step(abs(q.x * cos(sd * 6.) + q.y * sin(sd * 6.)), .3) * step(abs(-q.x * sin(sd * 6.) + q.y * cos(sd * 6.)), .22);
            if (s <= 0.) discard; gl_FragColor = vec4(col * a * s, 1.); }`,
      })
      const p = new T.Points(g, m); p.frustumCulled = false
      this.add({ obj: p, t0: now, life: kind === 'prism' ? 900 : 2100, tick: k => { m.uniforms.t.value = k }, dispose: () => { g.dispose(); m.dispose() } })
    }
    if (kind === 'prism') {
      // the light itself on the board: a fan of rays on both sides of the line, split by colour like light through a
      // prism (red bends least), running out from the contact and fading
      const geo = new T.PlaneGeometry(1, 1), side = new T.Vector3(-d.z, 0, d.x)
      const m = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
        uniforms: { t: { value: 0 }, c: { value: at.clone() }, sd: { value: side }, dd: { value: d }, pw: { value: Math.min(1.5, .5 + power / 8) } },
        vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: NOISE + `uniform float t, pw; uniform vec3 c, sd, dd; varying vec3 vW;
          void main(){ vec2 q = vW.xz - c.xz; float along = dot(q, sd.xz), across = dot(q, dd.xz), r = length(q);
            float an = atan(across, abs(along)), spread = .5;
            float fan = smoothstep(spread, spread - .08, abs(an));
            vec3 col = spectrum(clamp(an / spread * .5 + .5, 0., 1.) * .8);
            float rays = .55 + .45 * pow(.5 + .5 * cos(an * 46. + h21(vec2(floor(an * 7.3), 1.)) * 6.), 3.);
            float front = t * 7.;
            float k = smoothstep(front, front - 1.2, r) * smoothstep(.05, .35, r) * (1. - smoothstep(.2, .85, t)) * smoothstep(3.2, 1.6, r);
            gl_FragColor = vec4(col * fan * rays * k * .9 * pw, 1.); }`,
      })
      const mesh = new T.Mesh(geo, m); mesh.rotation.x = -Math.PI / 2; mesh.position.set(at.x, this.surface() + .012, at.z); mesh.scale.setScalar(7)
      this.add({ obj: mesh, t0: now, life: 900, tick: k => { m.uniforms.t.value = k }, dispose: () => { geo.dispose(); m.dispose() } })
    }
    if (kind === 'pulsar') {
      // a pulsar: two beams of cold light from the contact, sweeping round the board like a lighthouse, quickly slowing
      const geo = new T.PlaneGeometry(1, 1), m = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
        uniforms: { t: { value: 0 }, pw: { value: Math.min(1.5, .5 + power / 8) }, a0: { value: Math.atan2(d.z, d.x) } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `uniform float t, pw, a0; varying vec2 vUv;
          void main(){ vec2 q = (vUv - .5) * 2.; float r = length(q); if (r > 1.) discard;
            float rot = a0 + 7.5 * (1. - exp(-t * 2.2)); float dA = abs(sin(atan(q.y, q.x) - rot));
            float beam = exp(-pow(dA * (2. + r * 10.), 2.)) * smoothstep(1., .25, r) * smoothstep(.0, .06, r);
            float life = 1. - smoothstep(.45, 1.05, t), core = exp(-r * 22.) * (1. - smoothstep(0., .35, t)) * 2.5;
            float pulse = .7 + .3 * cos(t * 40.);
            gl_FragColor = vec4(vec3(.7, .84, 1.) * (beam * pulse * life * 1.3 + core) * pw, 1.); }`,
      })
      const mesh = new T.Mesh(geo, m); mesh.rotation.x = -Math.PI / 2; mesh.position.set(at.x, this.surface() + .012, at.z); mesh.scale.setScalar(6)
      this.add({ obj: mesh, t0: now, life: 1100, tick: k => { m.uniforms.t.value = k }, dispose: () => { geo.dispose(); m.dispose() } })
    }
    if (kind === 'wave' || kind === 'bell') {
      // a ring on the board: a gravitational wave stretches and squeezes in a quadrupole (plus polarisation),
      // a bell's ring is a clean circle of light that climbs
      const geo = new T.PlaneGeometry(1, 1)
      const m = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
        uniforms: { t: { value: 0 }, mode: { value: kind === 'wave' ? 0 : 1 }, pw: { value: Math.min(1.5, .5 + power / 8) } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `uniform float t, mode, pw; varying vec2 vUv;
          void main(){ vec2 q = (vUv - .5) * 2.; float r = length(q), a = atan(q.y, q.x);
            float c = 0.;
            if (mode < .5) { float front = t * .55; float rr = r + .05 * cos(2. * a) * sin(r * 30. - t * 12.);
              c = pow(sin(rr * 42. - t * 16.) * .5 + .5, 8.) * smoothstep(front, front - .45, r) * smoothstep(.04, .12, r) * (1. - smoothstep(.6, 1.5, t)) * 1.3;
              gl_FragColor = vec4(vec3(.65, .7, 1.) * c * pw, 1.); }
            else { float rad = .25 + t * .6; c = smoothstep(.03, 0., abs(r - rad)) * (1. - smoothstep(.3, 1., t)); gl_FragColor = vec4(vec3(1., .86, .55) * c * 1.6, 1.); }
            if (r > 1.) discard; }`,
      })
      const mesh = new T.Mesh(geo, m); mesh.rotation.x = -Math.PI / 2; mesh.position.set(at.x, this.surface() + .01, at.z)
      const size = kind === 'wave' ? 7 : 2.4; mesh.scale.setScalar(size)
      this.add({ obj: mesh, t0: now, life: kind === 'wave' ? 1600 : 1100, tick: k => { m.uniforms.t.value = k; if (kind === 'bell') mesh.position.y = this.surface() + .01 + k * .5 }, dispose: () => { geo.dispose(); m.dispose() } })
    }
  }
  private add(l: Live) { this.scene.add(l.obj); this.live.push(l) }
  /** Advance; returns whether anything is still alive (the stage keeps drawing while it is). */
  update(now: number) {
    if (!this.live.length) return false
    this.live = this.live.filter(l => {
      const k = (now - l.t0) / 1000
      l.tick?.(k)
      if (now - l.t0 < l.life) return true
      this.scene.remove(l.obj); l.dispose(); return false
    })
    return true
  }
}

import * as T from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Lift, OPENING } from './lift';
import { loadPhone, loadSteam, type SteamEngine } from './props';
import { loadSet, type ChessSet } from './assets';
import { Chalk, type Owner } from './chalk';
import { Debris } from './physics';
import { tableMaterial, tuned, applySpec, specOf, type Look, type Part, type MatSpec } from './looks';
import { skinOf, type Skin } from './skins';
import { CLOCK, cloneMaterial } from './fxlib';
import { tileMaterial, ripple, tintTiles, setReveal, revealsInShader, ARRIVAL, type TileStyle } from './tiles';
import { dress, retune, AuraCloud, AURA, type PieceStyle } from './sets';
import { frameMaterial, frameClone, setFrameReveal, candleProps, FRAME_INK, type FrameStyle } from './frames';
import { HitFx, SHAPES } from './effects';
import { classicSet } from './classic';
import { buildWorld, type Built, type WorldId } from './worlds';
import { C, gamma } from '../engine/collide';
import { Squash } from './squash';
import { Formulae, fmt } from './formulae';
import { MASS, make, type Mode, type Move, cheb, file, rank, ringOf, type Outcome, type Pos, type Piece, type Kind, type Side } from '../engine/rules';
import type { Sound } from '../ui/audio';

export const X = (s: number) => -(file(s) - 3.5);
export const Z = (s: number) => rank(s) - 3.5;
const ease = (u: number) => u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

interface Anim { update(now: number): boolean } // return false when finished

export type Quality = 'auto' | 'ultra' | 'high' | 'mid' | 'low';
/** Tungsten-to-blue colour of a black body (approximation after Tanner Helland), linear-ish sRGB 0..1. */
export function kelvin(k: number): T.Color {
  const t = k / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (x: number) => Math.min(255, Math.max(0, x)) / 255;
  return new T.Color().setRGB(c(r), c(g), c(b), T.SRGBColorSpace);
}

/** Where the mill engine stands beside the table (world x, z of its middle) and how far it is turned from facing the
 *  board's centre: drawn forward and turned a little so its working side faces the players (owner's sketch, v1.7). */
const ENGINE = { x: 18.0, z: 1.75, turn: .24 }; // the flywheel stays outside the table opening (r 10.35) that opens for the lift: nearest point 10.6
export class Stage {
  /** the owner of the chalk the current move draws (see Chalk.own) */
  private playInk: Owner = { tag: 'play', gen: 0 };
  readonly renderer: T.WebGLRenderer;
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(34, 1, .05, 900);
  set!: ChessSet;
  chalk!: Chalk;
  surface = 0.28;
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private pieces = new Map<string, T.Object3D>();
  private ghosts = new T.Group();
  private heat = new Map<number, { mesh: T.Mesh; level: number }>();
  private anims: Anim[] = [];
  private flashLight = new T.PointLight(0xfff4e0, 0, 6, 2);
  private spot!: T.SpotLight;
  private dust!: T.Points;
  private board!: T.Object3D;
  /** The table and its brass rulers: they step aside when the pyramid opens below the board. */
  private floor = new T.Group();
  /** Everything that belongs to the night lab only (lamp, table, rulers, blackboard). */
  private lab = new T.Group();
  private rim!: T.DirectionalLight; private fill!: T.HemisphereLight;
  private worlds = new Map<WorldId, Built>();
  world: WorldId = 'lab';
  private ground: T.Object3D = this.floor;
  private keyI = 220;
  private boardChalk!: { canvas: HTMLCanvasElement; tex: T.CanvasTexture; lines: string[] };
  private last = performance.now();
  private size = { w: 1, h: 1 };
  // camera
  /** Orbit camera: yaw, pitch (radians) and distance. Public so scripted shots (the ending) can tween them. */
  yaw = 0; pitch = .9; dist = 21.5;
  private camOverride: { pos: T.Vector3; look: T.Vector3; k: number } | null = null;
  private look = new T.Vector3(0, 0, -.9);
  /** Where the seat camera aims (moves toward White when the notebook covers the bottom of the screen). */
  aimZ = -1.4;
  /** Sideways offset of the aim (the title menu sits on the left). Eased. */
  aimX = 0; private aimXNow = 0;
  /** look above the board (the gramophone's horn stands tall) */
  aimY = 0;
  private drag?: { x: number; y: number; moved: boolean; button: number };
  private hoverSq = -1;
  // ── performance state ─────────────────────────────────────────────────
  private dprCap = 1;
  private shadowDirty = true;
  private lastInput = 0;
  private frame = 0;
  private settled = false;
  /** Frame-time statistics for the quality governor and the ?perf overlay. */
  readonly perf = { fps: 60, ms: 16, level: 0, steps: [] as string[] };
  private perfWindow: number[] = [];
  private perfEl: HTMLElement | null = null;
  /** Quality preset. 'auto' = full quality with the governor as a last resort; the others are fixed. */
  quality: Quality = 'auto';
  private cone!: T.Mesh<T.ConeGeometry, T.ShaderMaterial>;
  private lampOn = true; private lampColor = new T.Color(0xffc98a);
  /** Pieces thrown off the board (rigid bodies). */
  private debris = new Debris();
  private hulls = new Map<string, Float32Array>();
  /** Secondary motion: every piece leans with inertia and rocks on its base (damped spring per piece). */
  private wob = new Map<string, { px: number; pz: number; vx: number; vz: number; tx: number; tz: number; wx: number; wz: number }>();
  /** Time-scale for secondary motion (slow-motion replays rock slowly too). */
  private warp = 1;
  private tmpA = new T.Vector3(); private tmpB = new T.Vector3(); private tmpC = new T.Vector3();
  private hoverMesh = new T.Mesh(new T.PlaneGeometry(.96, .96), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .06, depthWrite: false }));
  onSquare: (sq: number, button: number) => void = () => {};
  onHover: (sq: number) => void = () => {};
  /** How fast the world's own motion runs (the ending slows the nebula to a stop). */
  worldSpeed = 1;
  private worldClock = 0;
  /** 관람 시점: a free camera to look around the world (zoom far out, look up). The play camera is untouched. */
  spectate = false;
  private spec = { tilt: 0, tiltGoal: 0, saved: null as null | { yaw: number; pitch: number; dist: number } };
  setSpectate(on: boolean) {
    if (on === this.spectate) return;
    if (on) { this.spec.saved = { yaw: this.yaw, pitch: this.pitch, dist: this.dist }; this.spectate = true; this.camLocked = false; return; }
    this.spectate = false; this.spec.tiltGoal = 0;
    const s = this.spec.saved; if (!s) return;
    const y0 = this.yaw, p0 = this.pitch, d0 = this.dist;
    // the shortest way back round
    const dy = Math.atan2(Math.sin(s.yaw - y0), Math.cos(s.yaw - y0));
    void this.tween(900, u => { const e = u * u * (3 - 2 * u); this.yaw = y0 + dy * e; this.pitch = p0 + (s.pitch - p0) * e; this.dist = d0 + (s.dist - d0) * e; });
  }
  /** Pieces drop from the sky one by one in a random order when a game starts. Resolves when the last one lands. */
  private drops: { o: T.Object3D; y1: number; y0: number; t0: number; mass: number }[] = [];
  private dropDone: (() => void) | null = null;
  async dropIn(delay = 250, after?: Promise<unknown>): Promise<void> {
    if (this.reduced || !this.pieces.size) return;
    // hide the set at once (the world may still be loading), then start the rain when it is in view
    const list = [...this.pieces.values()].sort(() => Math.random() - .5);
    for (const o of list) o.visible = false;
    if (after) await after.catch(() => {});
    let t = performance.now() + delay;
    const kind = this.skin.entrance
    this.drops = list.map(o => {
      const y1 = o.position.y, y0 = kind === 'drop' || kind === 'ignite' ? y1 + 9 + Math.random() * 6 : y1, d = { o, y1, y0, t0: t, mass: MASS[o.userData.kind as Kind] ?? 3 };
      o.position.y = y0;
      // irregular rhythm: bursts and short pauses, like hail on a tin roof
      t += Math.random() < .2 ? 160 + Math.random() * 180 : 25 + Math.random() * 70;
      return d;
    });
    return new Promise<void>(r => { this.dropDone = r; });
  }
  private updateDrops(now: number) {
    if (!this.drops.length) return false;
    const kind = this.skin.entrance, fall = kind === 'warp' ? 430 : kind === 'condense' ? 760 : kind === 'snow' ? 900 : kind === 'assemble' ? 720 : kind === 'crystal' ? 640 : kind === 'rise' ? 640 : kind === 'shimmer' ? 560 : 520;
    this.drops = this.drops.filter(d => {
      if (now < d.t0) return true;
      if (!d.o.visible) {
        d.o.visible = true;
        if (kind === 'condense' || kind === 'shimmer' || kind === 'snow' || kind === 'crystal' || kind === 'warp') this.arrival(d.o, kind);
        if (kind === 'warp' && Math.random() < .3) this.sound.swell();
        if (kind === 'rise') this.puddle(d.o, fall);
        if (kind === 'crystal') this.iceShell(d.o, fall);
        if (kind === 'assemble') this.cutIn(d.o);
        if (kind === 'snow' && Math.random() < .25) this.sound.chime(1.5 + Math.random() * .5, .015);
      }
      const k = Math.min(1, (now - d.t0) / fall);
      if (kind === 'condense' || kind === 'snow') { const e = 1 - Math.pow(1 - k, 3); d.o.scale.setScalar(Math.max(.001, e)); d.o.rotation.y = (1 - e) * (kind === 'snow' ? 1.2 : 2.2) }       // gathered out of the dust (or the snow)
      else if (kind === 'crystal') { const e = Math.min(1, k * 1.6); d.o.scale.setScalar(.94 + .06 * e) }
      else if (kind === 'assemble') { const cut = d.o.userData.cut as T.Plane | undefined; if (cut) { cut.constant = d.y1 + ((d.o.userData.h as number) ?? 1) * (k * 1.04) + .01; const ring = d.o.userData.ring as T.Mesh | undefined; if (ring) { ring.position.y = cut.constant - d.y1; (ring.material as T.MeshBasicMaterial).opacity = Math.sin(k * Math.PI) } if (Math.random() < .25) this.sound.gearTick(.3) } }
      else if (kind === 'rise') { const e = k < 1 ? 1 + Math.sin(k * Math.PI * 1.5) * (1 - k) * .25 : 1; d.o.scale.set(1, Math.max(.001, k * e), 1) } // drawn up out of a puddle
      else if (kind === 'warp') { const e = 1 - Math.pow(1 - k, 3), s = 1 - e; d.o.scale.set(1 - .7 * s, 1 + 6 * s, 1 - .7 * s); d.o.position.y = d.y1 + s * 1.4 }   // out of hyperspace: stretched, then whole
      else if (kind === 'shimmer') { const e = Math.min(1, k * 1.4); d.o.scale.setScalar(.92 + .08 * e); d.o.position.y = d.y1 + (1 - e) * .35 }
      else d.o.position.y = d.y0 - (d.y0 - d.y1) * k * k;
      if (k < 1) return true;
      d.o.scale.setScalar(1); d.o.rotation.y = 0;
      if (kind === 'assemble') this.cutOut(d.o);
      d.o.position.y = d.y1; if (kind === 'crystal') this.sound.ping(1.2 + Math.random() * .3); else this.sound.thud(d.mass, 3 + d.mass * .25);
      if (kind === 'ignite') this.arrival(d.o, 'ignite');
      if (kind === 'warp') this.arrival(d.o, 'flare');
      this.shadowDirty = true;
      return false;
    });
    if (!this.drops.length) { const f = this.dropDone; this.dropDone = null; setTimeout(() => f?.(), 220); }
    return true;
  }
  /** A captured piece that came to rest on the board crumbles to dust from the top down and blows away. */
  private dusts: { pts: T.Points; obj: T.Object3D; plane: T.Plane; y0: number; y1: number; t0: number }[] = [];
  private dissolve(obj: T.Object3D) {
    this.debris.release(obj);
    obj.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(obj), y0 = box.max.y, y1 = box.min.y, h = Math.max(.01, y0 - y1);
    const meshes: T.Mesh[] = []; obj.traverse(m => { if ((m as T.Mesh).isMesh) meshes.push(m as T.Mesh); });
    const N = 2600, per = Math.max(1, Math.ceil(N / Math.max(1, meshes.length)));
    const pos: number[] = [], seed: number[] = [], p = new T.Vector3();
    for (const m of meshes) {
      let sampler: MeshSurfaceSampler;
      try { sampler = new MeshSurfaceSampler(m).build(); } catch { continue; }
      for (let i = 0; i < per; i++) { sampler.sample(p); p.applyMatrix4(m.matrixWorld); pos.push(p.x, p.y, p.z); seed.push(Math.random(), (y0 - p.y) / h, Math.random(), Math.random()); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('seed', new T.Float32BufferAttribute(seed, 4));
    const white = obj.userData.side === 'w', ang = Math.random() * Math.PI * 2;
    const mat = this.dustMaterial(white, ang); (mat.uniforms.ctr.value as T.Vector3).set((box.min.x + box.max.x) / 2, y1 + h * .45, (box.min.z + box.max.z) / 2);
    const pts = new T.Points(g, mat); pts.frustumCulled = false; this.scene.add(pts);
    // the solid piece is cut away from the top as the dust leaves it
    const plane = new T.Plane(new T.Vector3(0, -1, 0), y0 + .01);
    this.renderer.localClippingEnabled = true;
    obj.traverse(m => { const mm = m as T.Mesh; if (mm.isMesh) { const c = cloneMaterial(mm.material as T.Material, '-cut'); c.clippingPlanes = [plane]; mm.material = c; mm.castShadow = false; } });
    this.dusts.push({ pts, obj, plane, y0, y1, t0: performance.now() });
    this.sound.whoosh();
  }
  private dustMaterial(white: boolean, ang: number) {
    const d = this.skin.dust
    return new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: d.glow ? T.AdditiveBlending : T.NormalBlending,
      uniforms: { t: { value: 0 }, ctr: { value: new T.Vector3() }, px: { value: this.renderer.getPixelRatio() }, col: { value: new T.Color(white ? d.w : d.b) }, wind: { value: new T.Vector3(Math.cos(ang), 0, Math.sin(ang)) }, mode: { value: d.mode } },
      vertexShader: `uniform float t; uniform float px; uniform vec3 wind, ctr; uniform float mode; attribute vec4 seed; varying float a; varying float sd;
        void main(){
          float lt = max(0., t - seed.y * .9 - seed.x * .08);           // the top crumbles first
          vec3 drift = wind * (1.2 + seed.z * 1.6) * lt * lt * 1.4 + vec3(0., (.5 + seed.w) * lt * 1.1, 0.)
                     + vec3(sin(seed.x * 40. + lt * 6.), 0., cos(seed.z * 40. + lt * 5.)) * .12 * lt;
          if (abs(mode - 1.) < .5) drift = vec3(sin(seed.x * 30. + lt * 3.), 0., cos(seed.z * 30. + lt * 3.)) * .25 * lt + vec3(0., (1.2 + seed.w * 2.2) * lt, 0.);   // embers rise
          if (abs(mode - 2.) < .5) drift = vec3((seed.x - .5) * .6, -2.2 * lt * lt, (seed.z - .5) * .6) * lt + vec3(0., .25 * lt, 0.);                           // droplets fall
          if (abs(mode - 3.) < .5) { float an = seed.x * 6.28 + lt * (2. + seed.z * 2.); drift = vec3(cos(an), 0., sin(an)) * (.3 + lt * .8) + vec3(0., (.8 + seed.w) * lt * 1.3, 0.); } // stardust spirals
          if (abs(mode - 4.) < .5) drift = vec3((seed.x - .5) * 1.4, .8 * seed.w, (seed.z - .5) * 1.4) * lt - vec3(0., 3.2 * lt * lt, 0.);                                        // ice shards burst and drop
          if (abs(mode - 5.) < .5) drift = wind * (.8 + seed.z) * lt * 1.2 + vec3(sin(lt * 5. + seed.x * 30.) * .25, (.25 - lt * .5) * (.5 + seed.w), cos(lt * 4. + seed.z * 30.) * .2) * lt * 1.3; // petals flutter off
          if (abs(mode - 6.) < .5) drift = vec3(sin(lt * 2. + seed.x * 30.) * .2, -.35 * lt * (.6 + seed.w), cos(lt * 1.7 + seed.z * 30.) * .2) + wind * .25 * lt;               // snow settles
          if (abs(mode - 7.) < .5) { vec3 rel = position - ctr; float k = clamp((t - seed.y * .25) * 1.15, 0., 1.), e = k * k * (3. - 2. * k), an = e * (6. + seed.z * 4.);   // into a point, spiralling
            vec2 xz = mat2(cos(an), -sin(an), sin(an), cos(an)) * rel.xz; drift = ctr + vec3(xz.x, rel.y, xz.y) * (1. - e) - position; lt = k * 1.4; }
          sd = seed.w;
          vec4 mv = modelViewMatrix * vec4(position + drift, 1.);
          a = lt > 0. ? (1. - smoothstep(.15, 1.7, lt)) : 0.;
          gl_PointSize = (mode > 3.5 && mode < 6.5 ? 2.5 : 1.) * (1. + seed.w * 1.6) * (42. / -mv.z) * px;
          if (mode > 3.5 && mode < 6.5 && fract(seed.z * 13.7) > .3) gl_PointSize = 0.;
          if (mode > 6.5) { if (fract(seed.z * 13.7) > .35) gl_PointSize = 0.; a *= 1. - smoothstep(.4, 1.3, lt) * .85; }   // a point is many grains: keep it a point, not a blaze   // shapes need room: a third of the grains, each one legible
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: SHAPES + `uniform vec3 col; uniform float mode; varying float a; varying float sd;
        void main(){ vec2 c = gl_PointCoord - .5; float s = shapeOf(mode, c, sd); if (s <= 0.) discard; gl_FragColor = vec4(col, a * s * (mode > 6.5 ? .55 : mode > 5.5 ? .45 : mode > 4.5 ? .75 : mode > 3.5 ? .5 : .9)); }`,
    });
  }
  /**
   * A piece arriving with its set's own effect: stardust that gathers into it (condense), a ring of mother-of-pearl
   * light (shimmer), or sparks thrown up where it lands (ignite). Particles from the piece's own surface.
   */
  private arrival(obj: T.Object3D, kind: 'condense' | 'shimmer' | 'ignite' | 'snow' | 'crystal' | 'warp' | 'flare') {
    if (this.reduced) return
    obj.updateMatrixWorld(true)
    const meshes: T.Mesh[] = []; obj.traverse(m => { if ((m as T.Mesh).isMesh) meshes.push(m as T.Mesh) })
    const N = kind === 'condense' || kind === 'snow' ? 700 : kind === 'crystal' || kind === 'warp' ? 380 : 260, pos: number[] = [], seed: number[] = [], p = new T.Vector3()
    const sc = obj.scale.clone(); obj.scale.setScalar(1); obj.updateMatrixWorld(true)
    for (const m of meshes) { let sm: MeshSurfaceSampler; try { sm = new MeshSurfaceSampler(m).build() } catch { continue } for (let i = 0; i < N / meshes.length; i++) { sm.sample(p); p.applyMatrix4(m.matrixWorld); pos.push(p.x, p.y, p.z); seed.push(Math.random(), Math.random(), Math.random(), Math.random()) } }
    obj.scale.copy(sc); obj.updateMatrixWorld(true)
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('seed', new T.Float32BufferAttribute(seed, 4))
    const ENTER_COL: Record<string, [number, number]> = { condense: [0x9fc8ff, 0xff6ad0], shimmer: [0xf6eee4, 0x8a90b0], ignite: [0xffc46a, 0xff5a1a], snow: [0xffffff, 0xeaf2ff], crystal: [0xe6f8ff, 0xa8d8ff], warp: [0xd6e6ff, 0xa9c0ff], flare: [0xcfe2ff, 0xbcd0ff] }
    const col = new T.Color(ENTER_COL[kind][obj.userData.side === 'w' ? 0 : 1])
    const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { t: { value: 0 }, px: { value: this.renderer.getPixelRatio() }, col: { value: col }, mode: { value: kind === 'condense' || kind === 'snow' ? 0 : kind === 'shimmer' || kind === 'flare' ? 1 : kind === 'ignite' ? 2 : kind === 'warp' ? 4 : 3 }, c: { value: obj.position.clone() }, shape: { value: kind === 'snow' ? 6 : kind === 'crystal' ? 4 : 0 } },
      vertexShader: `uniform float t; uniform float px; uniform float mode; uniform vec3 c; uniform float shape; attribute vec4 seed; varying float a; varying float sd; varying float vm;
        void main(){
          vec3 p = position, out3 = normalize(vec3(seed.x - .5, seed.y * .6, seed.z - .5) + 1e-3);
          if (mode < .5) { float k = clamp(t / .75, 0., 1.); float e = 1. - pow(1. - k, 3.); float an = (1. - e) * (3. + seed.w * 4.); vec3 off = out3 * (1. - e) * (1.6 + seed.w * 1.6); off.xz = mat2(cos(an), -sin(an), sin(an), cos(an)) * off.xz; p += off; a = (1. - smoothstep(.75, 1.1, t)) * .9; }
          else if (mode < 1.5) { vec3 r = p - c; r.y = 0.; p = c + vec3(r.x, 0., r.z) * (1. + t * 3.) + vec3(0., position.y - c.y, 0.) * .05; a = 1. - smoothstep(.1, .7, t); }
          else if (mode < 2.5) { p += vec3(seed.x - .5, 1.2 + seed.y * 1.4, seed.z - .5) * t + vec3(0., -2.4 * t * t, 0.); a = 1. - smoothstep(.2, .8, t); }
          else if (mode < 3.5) { float k = max(0., t - .35); p += out3 * (.9 + seed.w) * k * 1.6 + vec3(0., -1.8 * k * k, 0.); a = (t < .35 ? .25 : 1.) * (1. - smoothstep(.45, .95, t)); }
          else { float k = clamp(t / .43, 0., 1.); float e = 1. - pow(1. - k, 3.); p += vec3(0., (1. - e) * (3. + seed.w * 6.), 0.); a = (1. - smoothstep(.3, .6, t)) * (.5 + .5 * seed.z); }   // warp: light rushing down onto the piece
          sd = seed.w; vm = mode;
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = (shape > 3.5 ? 3.4 : 1.2) * (1. + seed.w * 1.2) * (40. / -mv.z) * px; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: SHAPES + `uniform vec3 col; uniform float shape; varying float a; varying float sd; varying float vm; void main(){ vec2 q = gl_PointCoord - .5; float s = shapeOf(shape, q, sd); if (s <= 0.) discard; gl_FragColor = vec4(col, a * s); }` })
    const pts = new T.Points(g, mat); pts.frustumCulled = false; this.scene.add(pts)
    const t0 = performance.now(), life = kind === 'condense' || kind === 'snow' ? 1250 : 900
    this.anims.push({ update: now => { const k = (now - t0) / 1000; mat.uniforms.t.value = k; if (now - t0 < life) return true; this.scene.remove(pts); g.dispose(); mat.dispose(); return false } })
  }
  /** 조립: the piece is built from its base up: a plane cuts it, a brass ring rides the cut. */
  private cutIn(o: T.Object3D) {
    this.renderer.localClippingEnabled = true
    const plane = new T.Plane(new T.Vector3(0, -1, 0), o.position.y + .01); o.userData.cut = plane
    o.traverse(x => { const m = x as T.Mesh; if (!m.isMesh) return; m.userData.uncut = m.material; const c = cloneMaterial(m.material as T.Material, '-cut'); c.clippingPlanes = [plane]; m.material = c })
    const ring = new T.Mesh(new T.RingGeometry(.2, .33, 40), new T.MeshBasicMaterial({ color: 0xffc870, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, side: T.DoubleSide }))
    ring.rotation.x = -Math.PI / 2; o.add(ring); o.userData.ring = ring
  }
  private cutOut(o: T.Object3D) {
    o.traverse(x => { const m = x as T.Mesh; if (!m.isMesh || !m.userData.uncut) return; (m.material as T.Material).dispose(); m.material = m.userData.uncut as T.Material; delete m.userData.uncut })
    const ring = o.userData.ring as T.Mesh | undefined; if (ring) { o.remove(ring); ring.geometry.dispose(); (ring.material as T.Material).dispose() }
    delete o.userData.cut; delete o.userData.ring
  }
  /** 결정화: the piece stands inside a shell of ice that cracks and falls away in shards (the shards are arrival's). */
  private iceShell(o: T.Object3D, ms: number) {
    if (this.reduced) return
    const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { k: { value: 0 } },
      vertexShader: 'varying vec3 n; varying vec3 v; varying vec3 lp; void main(){ lp = position; vec4 mv = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); v = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float k; varying vec3 n; varying vec3 v; varying vec3 lp; void main(){ float rim = pow(1. - abs(dot(normalize(n), normalize(v))), 1.6); float facet = step(.5, fract(dot(lp, vec3(91., 57., 73.)))) * .3 + .7; gl_FragColor = vec4(vec3(.75, .92, 1.) * (.25 + rim) * facet * (1. - smoothstep(.35, .7, k)), 1.); }' })
    const shell = new T.Group()
    o.traverse(x => { const m = x as T.Mesh; if (!m.isMesh) return; const c = new T.Mesh(m.geometry, mat); m.updateMatrixWorld(); c.matrixAutoUpdate = false; c.matrix.copy(new T.Matrix4().copy(o.matrixWorld).invert().multiply(m.matrixWorld)); shell.add(c) })
    shell.scale.setScalar(1.08); o.add(shell); this.sound.frost()
    const t0 = performance.now()
    this.anims.push({ update: now => { const k = (now - t0) / ms; mat.uniforms.k.value = k; if (k < 1) return true; o.remove(shell); mat.dispose(); return false } })
  }
  /** Replay the look's entrance (the shop's preview). */
  demoEnter() { if (!this.pieces.size) return; void this.dropIn(60) }
  /** One piece goes the way the look's fallen pieces go (the shop's preview; the app puts it back with sync). */
  demoFall(): boolean {
    const list = [...this.pieces.entries()].filter(([, o]) => Math.abs(o.position.x) < 2.6 || Math.random() < .3)
    if (!list.length) return false
    const [id, o] = list[Math.floor(Math.random() * list.length)]
    this.pieces.delete(id); this.wob.delete(id); this.hulls.delete(id); this.dissolve(o); this.sound.clack(2, 1)
    return true
  }
  /** A mercury piece is drawn up out of a little pool of itself, which shrinks as the piece rises. */
  private puddle(obj: T.Object3D, ms: number) {
    if (this.reduced) return
    const m = new T.Mesh(new T.CircleGeometry(.38, 40), new T.MeshPhysicalMaterial({ color: obj.userData.side === 'w' ? 0xe3e6ea : 0x2c3036, metalness: 1, roughness: .04, clearcoat: 1, polygonOffset: true, polygonOffsetFactor: -2 }))
    m.rotation.x = -Math.PI / 2; m.position.set(obj.position.x, this.surface + .004, obj.position.z); this.scene.add(m)
    const t0 = performance.now()
    this.anims.push({ update: now => { const k = (now - t0) / ms; m.scale.setScalar(Math.max(.01, k < .3 ? .5 + k / .3 * .7 : 1.2 * (1 - (k - .3) / .7))); if (k < 1) return true; this.scene.remove(m); m.geometry.dispose(); (m.material as T.Material).dispose(); return false } })
  }
  /** The walls take the board's own form: slate (the original), a curtain of light, ice, or a gear wheel. */
  private wallSkin(kind: 'slate' | 'light' | 'ice' | 'gear' | 'glass' | 'body') {
    for (const w of this.wallSegs) {
      const body = w.wall.children[0] as T.Mesh, cap = w.wall.children[1] as T.Mesh, straps = w.wall.children.slice(2) as T.Mesh[]
      const clip = (body.material as T.Material).clippingPlanes
      body.userData.slate ??= body.material; body.userData.slateGeo ??= body.geometry
      const H = w.wall.userData.H as number
      let m: T.Material = body.userData.slate as T.Material, geo: T.BufferGeometry = body.userData.slateGeo as T.BufferGeometry
      if (kind === 'light') m = new T.MeshBasicMaterial({ color: 0xffd38a, transparent: true, opacity: .55, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, side: T.DoubleSide, clippingPlanes: clip })
      if (kind === 'ice') m = new T.MeshPhysicalMaterial({ color: 0xd8f2ff, roughness: .06, transmission: .7, thickness: .3, ior: 1.31, clearcoat: 1, clippingPlanes: clip })
      if (kind === 'glass') m = new T.MeshPhysicalMaterial({ color: [0xc8202a, 0x2040c0, 0xe0a020, 0x20a050][this.wallSegs.indexOf(w) % 4], roughness: .1, transmission: .6, thickness: .2, clearcoat: 1, emissive: [0xc8202a, 0x2040c0, 0xe0a020, 0x20a050][this.wallSegs.indexOf(w) % 4], emissiveIntensity: .35, clippingPlanes: clip })
      if (kind === 'body' && this.frameMat) m = frameClone(this.frameMat as T.MeshPhysicalMaterial, clip ?? [])
      if (kind === 'gear') {
        const sh = new T.Shape(), R = H * .62, r = H * .5, teeth = 14
        for (let i = 0; i <= teeth * 2; i++) { const a = i / (teeth * 2) * Math.PI * 2, rr = i % 2 ? r : R; i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) }
        const hole = new T.Path(); hole.absarc(0, 0, H * .16, 0, Math.PI * 2, true); sh.holes.push(hole)
        geo = new T.ExtrudeGeometry(sh, { depth: .1, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 1 }); geo.translate(0, 0, -.05)
        m = new T.MeshStandardMaterial({ color: 0xb08a4a, metalness: .95, roughness: .3, clippingPlanes: clip })
      }
      body.material = m; body.geometry = geo; body.userData.spin = kind === 'gear'
      cap.visible = kind === 'slate' || kind === 'ice' || kind === 'glass' || kind === 'body'; for (const x of straps) x.visible = kind === 'slate' || kind === 'glass'
    }
  }
  /** Every piece, on the board or lying where it fell, crumbles to dust where it stands. */
  crumbleAll() {
    if (this.reduced) { for (const [id, o] of [...this.pieces]) { this.scene.remove(o); this.pieces.delete(id); } this.debris.clear(); return; }
    for (const [id, o] of [...this.pieces]) { this.pieces.delete(id); this.wob.delete(id); this.dissolve(o); }
    for (const o of this.debris.objects()) this.dissolve(o);
  }
  private updateDust(now: number) {
    if (this.debris.ready && !this.reduced && !this.flickMode) {
      // a chess game: a captured piece that comes to rest on the board crumbles. A 알까기 game: the pieces on the board
      // are the game itself (they rest there between shots); only one that came to rest off the board is dead
      const onBoard = (x: number, y: number, z: number) => Math.abs(x) < 4.05 && Math.abs(z) < 4.05 && y > this.surface - .3;
      const inside = this.flickGame ? (x: number, y: number, z: number) => !onBoard(x, y, z) && y > this.surface - 3
        : (x: number, y: number, z: number) => Math.abs(x) < 4.2 && Math.abs(z) < 4.2 && y > this.surface - .4;
      for (const o of this.debris.settled(now, inside, this.flickGame ? 2600 : 650)) this.dissolve(o); // (a 알까기 shot is judged first)
    }
    if (!this.dusts.length) return false;
    this.dusts = this.dusts.filter(d => {
      const t = (now - d.t0) / 1000;
      (d.pts.material as T.ShaderMaterial).uniforms.t.value = t;
      d.plane.constant = d.y0 - (d.y0 - d.y1 + .02) * Math.min(1, t / .95);
      if (t < 2.9) return true;
      this.scene.remove(d.pts); d.pts.geometry.dispose(); (d.pts.material as T.Material).dispose();
      d.obj.parent?.remove(d.obj);
      return false;
    });
    this.shadowDirty = true;
    return true;
  }
  /** The lab lamp was clicked (true = the low, moody light). */
  onLamp: (moody: boolean) => void = () => {};
  /** Lamp mode: 0 = the working light, 1 = low amber light pooled on the board. Eased in the loop. */
  private mood = { goal: 0, u: 0, flick: 0, nextFlick: 0, applied: -1 };
  private lampHit!: T.Mesh;

  constructor(private host: HTMLElement, private sound: Sound) {
    this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // the lamp never moves: re-render shadows only when pieces do
    this.dprCap = Math.min(devicePixelRatio || 1, 2);
    // the glass pawn tops sample a roughness-blurred copy of the scene: half resolution is visually identical
    this.renderer.transmissionResolutionScale = .5;
    this.renderer.setClearColor(0x05060a);
    host.append(this.renderer.domElement);
    this.renderer.domElement.className = 'stage-canvas';
    this.scene.fog = new T.FogExp2(0x05060a, .012);
    new ResizeObserver(() => this.resize()).observe(host); this.resize();
    this.bindInput();
    requestAnimationFrame(t => this.loop(t));
  }

  async load(onProgress?: (f: number) => void, hipoly = false) {
    const pm = new T.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; this.scene.environmentIntensity = .22; pm.dispose();
    this.set = await loadSet(this.renderer, onProgress, hipoly);
    this.setQuality(this.quality);
    this.surface = this.set.surface;
    this.board = this.set.board; this.scene.add(this.board);
    const box = new T.Box3().setFromObject(this.board);
    this.buildRoom(box);
    this.chalk = new Chalk(box.max.y - .002); // above the raised frame so margin notes stay visible
    this.coords = this.coordLabels(box);
    this.buildWalls(box);
    this.scene.add(this.chalk.mesh, this.ghosts, this.flashLight, this.coords, this.walls);
    this.hoverMesh.rotation.x = -Math.PI / 2; this.hoverMesh.visible = false; this.scene.add(this.hoverMesh);
    this.buildTiles();
    this.buildQuakeTiles();
    this.props.position.y = box.max.y; this.scene.add(this.props);
    this.hitFx = new HitFx(this.scene, this.renderer.getPixelRatio(), () => this.surface);
    this.debris.onImpact = (m, v) => this.sound.thud(m, v);
    setTimeout(() => void this.debris.init(box, this.surface), 400); // after first paint: the WASM engine loads lazily
  }

  // ── home walls (衝 v1.5): hidden in the frame behind each first rank, one per file. When a body is about to leave the
  // board over that edge, a hatch the size of the wall unlatches (drops a little), its two leaves slide in under the
  // frame, and the wall is wound up through the slot on a ratchet; it holds, then winds down and the hatch closes.
  // What each segment has left is engraved as a number in the outer corner of its first-rank square. ──
  readonly walls = new T.Group();
  private wallSegs: { slot: T.Group; wall: T.Group; leaves: [T.Mesh, T.Mesh]; num: T.Mesh; up: number; busy: Promise<void> | null; down: number }[] = [];
  private wallHp: number[] = [];
  private wallNumTex: T.Texture[] = [];
  private buildWalls(box: T.Box3) {
    const W = .92, H = .34, D = .16, y0 = box.max.y, zOff = 4 + .19;
    // slate for the wall, brass for its fittings, a dark lacquer for the hatch leaves (inlaid, with a brass hairline)
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const g = cv.getContext('2d')!;
    g.fillStyle = '#2a2826'; g.fillRect(0, 0, 256, 96);
    for (let i = 0; i < 900; i++) { const v = 30 + Math.random() * 26; g.fillStyle = `rgb(${v},${v - 2},${v - 4})`; g.fillRect(Math.random() * 256, Math.random() * 96, 2, 2); }
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2; for (const x of [64, 128, 192]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 96); g.stroke(); } // dressed stone courses
    const stone = new T.CanvasTexture(cv); stone.colorSpace = T.SRGBColorSpace;
    const lc = document.createElement('canvas'); lc.width = 128; lc.height = 32; const l = lc.getContext('2d')!;
    l.fillStyle = '#1b1a19'; l.fillRect(0, 0, 128, 32); l.strokeStyle = 'rgba(200,160,90,.75)'; l.lineWidth = 1.5; l.strokeRect(1, 1, 126, 30);
    l.fillStyle = 'rgba(200,160,90,.8)'; for (const x of [8, 120]) { l.beginPath(); l.arc(x, 16, 2.2, 0, Math.PI * 2); l.fill(); } // two pins
    const leafTex = new T.CanvasTexture(lc); leafTex.colorSpace = T.SRGBColorSpace;
    const brass = new T.MeshStandardMaterial({ color: 0xb08a4a, metalness: .95, roughness: .3 });
    const pitMat = new T.MeshBasicMaterial({ color: 0x050403 });
    // the numbers: brass while whole, amber when once struck, a struck-through red nought when broken
    this.wallNumTex = ['0', '1', '2'].map(d => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
      const col = d === '2' ? '#e0bd78' : d === '1' ? '#ff9b46' : '#d2483a';
      x.font = '600 92px "Cormorant Garamond", Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = 'rgba(0,0,0,.55)'; x.fillText(d, 66, 70); x.fillStyle = col; x.fillText(d, 64, 66);
      if (d === '0') { x.strokeStyle = col; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.moveTo(34, 98); x.lineTo(94, 34); x.stroke(); }
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
    });
    const above = new T.Plane(new T.Vector3(0, 1, 0), -y0 + .001); // nothing of the wall shows below the frame's face
    for (let i = 0; i < 16; i++) {
      const f = i % 8, white = i < 8, x = X(f), z = white ? -zOff : zOff;
      const slot = new T.Group(); slot.position.set(x, y0, z);
      const pit = new T.Mesh(new T.PlaneGeometry(W, D), pitMat); pit.rotation.x = -Math.PI / 2; pit.position.y = .0006; pit.renderOrder = 1;
      // each leaf is clipped to the slot: sliding sideways it disappears under the frame rather than over it
      const clip = [new T.Plane(new T.Vector3(1, 0, 0), -(x - W / 2)), new T.Plane(new T.Vector3(-1, 0, 0), x + W / 2)];
      const leafMat = new T.MeshStandardMaterial({ map: leafTex, roughness: .5, metalness: .3, clippingPlanes: clip });
      const leaves = [-1, 1].map(sd => { const m = new T.Mesh(new T.BoxGeometry(W / 2, .012, D), leafMat); m.position.set(sd * W / 4, .002, 0); m.receiveShadow = true; return m as T.Mesh; }) as unknown as [T.Mesh, T.Mesh];
      const wall = new T.Group();
      const bodyMat = new T.MeshStandardMaterial({ map: stone, roughness: .78, metalness: .05, clippingPlanes: [above] });
      const capMat = brass.clone(); capMat.clippingPlanes = [above];
      const body = new T.Mesh(new T.BoxGeometry(W - .02, H, D - .02), bodyMat); body.castShadow = true;
      const cap = new T.Mesh(new T.BoxGeometry(W, .035, D + .02), capMat); cap.position.y = H / 2 + .017;
      wall.add(body, cap);
      for (const sx of [-1, 1]) { const strap = new T.Mesh(new T.BoxGeometry(.05, H, D + .006), capMat); strap.position.x = sx * (W / 2 - .05); wall.add(strap); }
      wall.position.y = -H / 2 - .06; // wound down, out of sight
      wall.userData.H = H;
      slot.add(pit, ...leaves, wall);
      // the number: in the outer corner of the first-rank square (a piece's base is round; the corners stay clear)
      const num = new T.Mesh(new T.PlaneGeometry(.3, .3), new T.MeshBasicMaterial({ map: this.wallNumTex[2], transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 }));
      num.rotation.x = -Math.PI / 2; num.rotation.z = Math.PI; num.position.set(x + .31, this.surface + .004, white ? -3.5 - .31 : 3.5 + .31); num.renderOrder = 3;
      this.walls.add(slot, num);
      this.wallSegs.push({ slot, wall, leaves, num, up: 0, busy: null, down: 0 }); this.wallHp.push(2);
    }
    this.walls.visible = false;
  }
  /** The segment behind a square of a first rank (−1 elsewhere). */
  private segAt(sq: number) { const f = sq % 8, r = sq >> 3; return r === 0 ? f : r === 7 ? 8 + f : -1; }
  /** Numbers read from the player's seat. */
  private wallSeat(side: 'w' | 'b') { for (const w of this.wallSegs) w.num.rotation.z = side === 'w' ? Math.PI : 0; }
  /** Show the walls as the position has them (none: no hatches, no numbers). */
  setWalls(w: number[] | undefined, _animate = false) {
    this.walls.visible = !!w;
    if (!w) return;
    w.forEach((hp, i) => {
      const s = this.wallSegs[i]; this.wallHp[i] = hp;
      (s.num.material as T.MeshBasicMaterial).map = this.wallNumTex[Math.max(0, Math.min(2, hp))];
    });
    this.shadowDirty = true;
  }
  /** Wind a segment up through its hatch (resolves when it stands). Broken segments do not rise. */
  private raiseWall(i: number) {
    const s = this.wallSegs[i]; if (!s) return Promise.resolve();
    s.down = 0; // a pending wind-down is cancelled
    if (s.up >= 1 || this.wallHp[i] <= 0) return s.busy ?? Promise.resolve();
    const H = s.wall.userData.H as number, [a, b] = s.leaves;
    s.up = 1;
    const run = async () => {
      if (this.reduced) { a.position.x = -.71; b.position.x = .71; s.wall.position.y = H / 2; return; }
      this.sound.switch();
      await this.tween(90, u => { a.position.y = b.position.y = .002 - .018 * u; }); // unlatch: the hatch drops a hair
      void this.tween(200, u => { const e = 1 - (1 - u) ** 3; a.position.x = -.23 - .48 * e; b.position.x = .23 + .48 * e; }); // the leaves draw in under the frame
      let tooth = -1;
      await this.tween(380, u => { // the ratchet: the wall climbs tooth by tooth, a little overshoot, then the pawl catches
        const k = Math.min(1, u * 1.08), e = 1 - (1 - k) ** 2.4, step = Math.floor(e * 9);
        if (step !== tooth) { tooth = step; this.sound.gearTick(.08); }
        s.wall.position.y = -H / 2 - .06 + (H + .06) * (e + .02 * Math.sin(u * Math.PI) - .004 * Math.sin(e * Math.PI * 18));
        if ((s.wall.children[0] as T.Mesh).userData.spin) s.wall.children[0].rotation.z = e * Math.PI * 2;
      });
      s.wall.position.y = H / 2; this.sound.bolts(); this.shadowDirty = true;
    };
    s.busy = run().finally(() => { s.busy = null; });
    return s.busy;
  }
  /** Wind a segment back down and close its hatch, slowly (the engine is in no hurry once the danger has passed). */
  private async lowerWall(i: number, fast = false) {
    const s = this.wallSegs[i]; if (!s || s.up <= 0) return;
    if (s.busy) await s.busy;
    const H = s.wall.userData.H as number, [a, b] = s.leaves, y1 = s.wall.position.y;
    s.up = 0;
    if (this.reduced) { s.wall.position.y = -H / 2 - .06; a.position.set(-.23, .002, 0); b.position.set(.23, .002, 0); return; }
    let tooth = -1;
    await this.tween(fast ? 260 : 900, u => {
      const e = fast ? u * u : u * u * (3 - 2 * u), step = Math.floor(e * 9);
      if (step !== tooth) { tooth = step; this.sound.gearTick(fast ? .1 : .04); }
      s.wall.position.y = y1 + (-H / 2 - .06 - y1) * e;
    });
    await this.tween(fast ? 140 : 260, u => { const e = u * u * (3 - 2 * u); a.position.x = -.71 + .48 * e; b.position.x = .71 - .48 * e; });
    await this.tween(90, u => { a.position.y = b.position.y = -.016 + .018 * u; });
    this.sound.switch(); this.shadowDirty = true;
  }
  /** After a move: every raised wall waits, then winds down (unless another blow raises it again meanwhile). */
  private lowerWallsLater(ms = 1500) {
    const t = performance.now() + ms;
    for (const s of this.wallSegs) if (s.up > 0) s.down = t;
    window.setTimeout(() => {
      this.wallSegs.forEach((s, i) => { if (s.down && performance.now() >= s.down - 5) { s.down = 0; void this.lowerWall(i); } });
    }, ms);
  }
  /** A body struck a raised wall: it shudders, a flash, a dull knock. A blow that breaks it strips the ratchet: the
   *  wall drops back through the slot at once and the hatch slams. */
  private wallStrike(i: number, p: number, breaks: boolean) {
    const s = this.wallSegs[i]; if (!s) return;
    const at = s.slot.getWorldPosition(new T.Vector3());
    this.sound.thud(8, Math.min(9, 2 + p / 6)); this.flash(at.clone().setY(this.surface + .35), Math.min(9, 3 + p / 8));
    if (this.reduced) return;
    const out = at.z < 0 ? -1 : 1, amp = Math.min(.06, .012 + p / 900);
    void this.tween(260, u => { s.wall.position.z = out * amp * Math.sin(u * Math.PI * 3) * (1 - u); }).then(() => {
      if (!breaks) return;
      this.sound.brake(); this.flash(at.clone().setY(this.surface + .1), 6);
      void this.lowerWall(i, true);
    });
  }
  // ── problem targets: a reticle that turns on the marked square (a gun-sight ring, brackets that close in and breathe) ──
  private reticles: T.Group[] = [];
  private reticleTex: { ring: T.Texture; brackets: T.Texture } | null = null;
  private reticleTextures() {
    if (this.reticleTex) return this.reticleTex;
    const make = (draw: (g: CanvasRenderingContext2D, under: boolean) => void) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 512; const g = cv.getContext('2d')!;
      g.translate(256, 256); g.lineCap = 'round';
      g.save(); g.globalAlpha = .55; g.filter = 'blur(3px)'; g.lineWidth = 1; g.strokeStyle = '#1a0603'; g.fillStyle = '#1a0603'; draw(g, true); g.restore();
      g.shadowColor = 'rgba(255,90,60,.9)'; g.shadowBlur = 12; draw(g, false);
      const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
    };
    const red = '#ff5b46';
    const ring = make((g, u) => {
      const w = u ? 10 : 0; g.strokeStyle = u ? '#1a0603' : red; g.fillStyle = u ? '#1a0603' : red; g.lineWidth = 15 + w; // the outer ring in four arcs (the circle stays a circle)
      for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(0, 0, 200, i * Math.PI / 2 + .2, (i + 1) * Math.PI / 2 - .2); g.stroke(); }
      g.lineWidth = 11 + w; // the cross-hair: four ticks pointing in, stopping short of the centre
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.beginPath(); g.moveTo(Math.cos(a) * 236, Math.sin(a) * 236); g.lineTo(Math.cos(a) * 120, Math.sin(a) * 120); g.stroke(); }
      g.lineWidth = 5 + w; g.setLineDash([14, 12]); g.beginPath(); g.arc(0, 0, 150, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.lineWidth = 4 + w; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r0 = i % 6 === 0 ? 168 : 178; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * 188, Math.sin(a) * 188); g.stroke(); }
      g.beginPath(); g.arc(0, 0, 13 + w / 2, 0, Math.PI * 2); g.fill();
    });
    const brackets = make((g, u) => {
      g.strokeStyle = u ? '#1a0603' : red; g.lineWidth = u ? 22 : 12; // four corner brackets, like a lock-on frame
      for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2 + Math.PI / 4); g.beginPath(); g.arc(0, 0, 236, -.32, .32); g.stroke();
        g.beginPath(); g.moveTo(Math.cos(-.32) * 236, Math.sin(-.32) * 236); g.lineTo(Math.cos(-.32) * 206, Math.sin(-.32) * 206); g.stroke();
        g.beginPath(); g.moveTo(Math.cos(.32) * 236, Math.sin(.32) * 236); g.lineTo(Math.cos(.32) * 206, Math.sin(.32) * 206); g.stroke(); g.restore(); }
    });
    return this.reticleTex = { ring, brackets };
  }
  /**
   * Mark the problem's target pieces by identity (v1.7). One system for show, follow, release: a reticle is bound to
   * a piece id, rides with the piece wherever it is pushed, and when the piece leaves the board (falls, is crushed)
   * the sight opens and fades where it last stood. Calling again with the same ids keeps the running reticles (no
   * re-lock animation on every redraw); ids no longer listed are released; [] removes all at once.
   */
  /** the pieces the reticles are bound to (kept: a piece that is not on the board yet gets its reticle when it lands) */
  private targetIds: readonly string[] = [];
  setTargets(ids: readonly string[]) {
    this.targetIds = ids;
    if (!ids.length) { for (const r of this.reticles) this.scene.remove(r); this.reticles = []; this.tickers.delete(this.turnReticles); return; }
    for (const g of this.reticles) if (!ids.includes(g.userData.id) && g.userData.out < 0) g.userData.out = performance.now();
    this.bindReticles();
    this.tickers.add(this.turnReticles);
  }
  private onBoard(o: T.Object3D | undefined): o is T.Object3D {
    return !!o && !!o.parent && o.position.y >= this.surface - .15 && Math.abs(o.position.x) <= 4.2 && Math.abs(o.position.z) <= 4.2;
  }
  /** a reticle for every bound piece that stands on the board and has none */
  private bindReticles() {
    const tex = this.reticleTextures();
    const mat = (map: T.Texture) => new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -20 });
    for (const id of this.targetIds) {
      if (this.reticles.some(g => g.userData.id === id && g.userData.out < 0)) continue;
      const o = this.pieces.get(id); if (!this.onBoard(o) || this.released.has(id)) continue;
      const g = new T.Group(); g.position.set(o.position.x, this.surface + .02, o.position.z);
      const ring = new T.Mesh(new T.PlaneGeometry(1.5, 1.5), mat(tex.ring)); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 6; // outside the piece's base
      const br = new T.Mesh(new T.PlaneGeometry(1.62, 1.62), mat(tex.brackets)); br.rotation.x = -Math.PI / 2; br.renderOrder = 6;
      g.add(ring, br); g.userData = { ring, br, t0: performance.now(), id, out: -1 };
      this.scene.add(g); this.reticles.push(g);
    }
  }
  /** pieces whose reticle was let go (they fell): never bound again on this board */
  private released = new Set<string>();
  private turnReticles = (dt: number) => {
    const now = performance.now();
    for (const g of this.reticles) {
      const u = g.userData as { ring: T.Mesh; br: T.Mesh; t0: number; id: string; out: number }, { ring, br } = u, age = (now - u.t0) / 1000;
      const o = this.pieces.get(u.id);
      // follow the piece while it stands on the board; the moment it is gone (thrown off, crushed, sinking) let go
      if (u.out < 0) {
        if (!this.onBoard(o)) { u.out = now; this.released.add(u.id); }
        else { g.position.x = o.position.x; g.position.z = o.position.z; }
      }
      ring.rotation.z -= dt * (u.out < 0 ? .9 : 3.2); br.rotation.z += dt * .45; // the sight turns one way, the lock-on frame the other
      if (u.out >= 0) { // released: the brackets spring open, the ring widens, both fade (.55 s)
        const r = Math.min(1, (now - u.out) / 550), e = 1 - Math.pow(1 - r, 3);
        br.scale.setScalar(1 + e * .9); ring.scale.setScalar(1 + e * .35);
        (ring.material as T.MeshBasicMaterial).opacity = .9 * (1 - r); (br.material as T.MeshBasicMaterial).opacity = .9 * (1 - r);
        continue;
      }
      const lock = Math.min(1, age / .45), k = 1.6 - .6 * (1 - Math.pow(1 - lock, 3)); // the brackets close in when the mark appears
      br.scale.setScalar(k * (1 + .06 * Math.sin(now / 260)));
      (ring.material as T.MeshBasicMaterial).opacity = .78 + .18 * Math.sin(now / 340);
      (br.material as T.MeshBasicMaterial).opacity = Math.min(1, age / .3) * .9;
    }
    if (this.reticles.length < this.targetIds.length) this.bindReticles(); // a bound piece that has just landed
    const done = this.reticles.filter(g => g.userData.out >= 0 && now - g.userData.out > 560);
    for (const g of done) { this.scene.remove(g); (g.children as T.Mesh[]).forEach(m => (m.material as T.Material).dispose()); }
    if (done.length) this.reticles = this.reticles.filter(g => !done.includes(g));
    return (this.reticles.length > 0 && (!this.reduced || this.reticles.some(g => g.userData.out >= 0))) || this.reticles.length < this.targetIds.length - this.released.size;
  };

  /** Files and ranks engraved into the frame, read like a tournament board: upright for the side the camera sits on. */
  coords!: T.Mesh;
  private coordSide: 'w' | 'b' = 'w';
  private coordDraw: (side: 'w' | 'b') => void = () => {};
  private coordLabels(box: T.Box3) {
    const R = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z), N = 2048, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d')!, px = (v: number) => (v + R) / (2 * R) * N, m = 4 + (R - 4) * .36;
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    this.coordDraw = side => {
      g.clearRect(0, 0, N, N);
      g.font = '600 ' + Math.round(N / (2 * R) * .3) + "px 'Hahmlet','Noto Serif KR',serif"; g.textAlign = 'center'; g.textBaseline = 'middle';
      const put = (t: string, x: number, z: number) => {
        g.save(); g.translate(px(x), px(z)); if (side === 'w') g.rotate(Math.PI);
        g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(t, 0, 2); g.fillStyle = 'rgba(214,184,122,.92)'; g.fillText(t, 0, 0); g.restore();
      };
      for (let i = 0; i < 8; i++) {
        const f = 'abcdefgh'[i], r = String(i + 1);
        put(f, X(i), -m); put(f, X(i), m); put(r, m, Z(i * 8)); put(r, -m, Z(i * 8));
      }
      tex.needsUpdate = true; this.coordSide = side;
    };
    this.coordDraw('w');
    const mesh = new T.Mesh(new T.PlaneGeometry(2 * R, 2 * R), new T.MeshStandardMaterial({ map: tex, transparent: true, roughness: .35, metalness: .6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.y = box.max.y + .003; mesh.renderOrder = 1;
    return mesh;
  }

  // ── the night physics lab ──────────────────────────────────────────────
  private buildRoom(box: T.Box3) {
    const bulbPos = new T.Vector3(0, 9.2, 0); // bulb, shade, cord, light cone, dust and the spot share one axis over the board centre
    // incandescent lamp: warm spot, cone of light, dust
    this.spot = new T.SpotLight(0xffc98a, 220, 30, .62, .75, 1.6);
    this.spot.position.copy(bulbPos); this.spot.target.position.set(0, 0, 0);
    this.spot.castShadow = true; this.spot.shadow.mapSize.set(2048, 2048); this.spot.shadow.bias = -.00015; this.spot.shadow.radius = 4;
    const rim = this.rim = new T.DirectionalLight(0x8fb6ff, .55); rim.position.set(-6, 3.5, 9);
    const fill = this.fill = new T.HemisphereLight(0x2a3550, 0x0b0806, .25);
    this.scene.add(this.spot, this.spot.target, rim, fill, this.lab);
    const bulb = new T.Mesh(new T.SphereGeometry(.18, 24, 16), new T.MeshBasicMaterial({ color: 0xfff0c8, toneMapped: false }));
    bulb.position.copy(bulbPos);
    const shade = new T.Mesh(new T.ConeGeometry(.75, .55, 40, 1, true), new T.MeshStandardMaterial({ color: 0x1c1d20, metalness: .8, roughness: .35, side: T.DoubleSide }));
    shade.position.copy(bulbPos).add(new T.Vector3(0, .12, 0));
    const cord = new T.Mesh(new T.CylinderGeometry(.015, .015, 6, 6), new T.MeshBasicMaterial({ color: 0x111111 }));
    cord.position.copy(bulbPos).add(new T.Vector3(0, 3.3, 0));
    const cone = this.cone = new T.Mesh(new T.ConeGeometry(6.2, bulbPos.y, 64, 1, true), new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.FrontSide, // invisible from inside, like real light shafts
      uniforms: { tint: { value: new T.Color(0xffc98a) } },
      vertexShader: 'varying float h; varying vec3 n; varying vec3 vw; void main(){ h = uv.y; n = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vw = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 tint; varying float h; varying vec3 n; varying vec3 vw; void main(){ float rim = pow(1.-abs(dot(n,vw)), 1.5); float a = .045*(1.-rim)*smoothstep(0.,.35,h)*(0.35+0.65*h); gl_FragColor = vec4(tint*a, 1.); }',
    }));
    cone.position.set(bulbPos.x, bulbPos.y / 2, bulbPos.z);
    const dustGeo = new T.BufferGeometry(), N = 700, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const h = Math.random(), r = Math.sqrt(Math.random()) * 6 * (1 - h); const a = Math.random() * Math.PI * 2; pos.set([Math.cos(a) * r, h * bulbPos.y, bulbPos.z + Math.sin(a) * r], i * 3); }
    dustGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
    this.dust = new T.Points(dustGeo, new T.PointsMaterial({ color: 0xffdcaa, size: .035, transparent: true, opacity: .55, depthWrite: false, blending: T.AdditiveBlending }));
    this.lampHit = new T.Mesh(new T.SphereGeometry(1.05, 12, 8), new T.MeshBasicMaterial({ visible: false }));
    this.lampHit.position.copy(bulbPos);
    this.lab.add(bulb, shade, cord, cone, this.dust, this.lampHit);
    // walnut lab table
    const wood = document.createElement('canvas'); wood.width = 1024; wood.height = 1024; const w = wood.getContext('2d')!;
    w.fillStyle = '#20150f'; w.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 260; i++) { w.strokeStyle = `rgba(${60 + Math.random() * 30},${38 + Math.random() * 18},${24},${.08 + Math.random() * .12})`; w.lineWidth = 1 + Math.random() * 3; w.beginPath(); const y = Math.random() * 1024; w.moveTo(0, y); for (let x = 0; x <= 1024; x += 64) w.lineTo(x, y + Math.sin(x / 140 + i) * 6); w.stroke(); }
    const wt = new T.CanvasTexture(wood); wt.wrapS = wt.wrapT = T.RepeatWrapping; wt.repeat.set(3, 3); wt.colorSpace = T.SRGBColorSpace;
    // the table has a round opening round the board: the top of the clockwork lift (청음실), closed by two leaves
    const top = new T.Shape();
    top.moveTo(-30, -30); top.lineTo(30, -30); top.lineTo(30, 30); top.lineTo(-30, 30); top.closePath();
    const opening = new T.Path(); opening.absarc(0, 0, OPENING, 0, Math.PI * 2, true); top.holes.push(opening);
    const tableGeo = new T.ShapeGeometry(top, 64), tp = tableGeo.attributes.position, tuv = tableGeo.attributes.uv;
    for (let i = 0; i < tp.count; i++) tuv.setXY(i, (tp.getX(i) + 30) / 60, (tp.getY(i) + 30) / 60);
    const table = this.table = new T.Mesh(tableGeo, new T.MeshStandardMaterial({ map: wt, roughness: .55, metalness: .05 }));
    table.rotation.x = -Math.PI / 2; table.position.y = box.min.y - .002; table.receiveShadow = true;
    this.floor.add(table); this.lab.add(this.floor);
    // a Victorian telephone at the far corner of the table, just inside the lamp's reach
    void loadPhone().then(p => {
      const k = 21; p.scale.setScalar(k); p.rotation.y = Math.PI + .62; p.updateMatrixWorld(true);
      // stand it on its base plate (the widest part): one small cylinder of the model hangs below the base, and
      // standing on that left the telephone hovering over the table
      let base: T.Box3 | null = null, area = 0;
      p.traverse(o => { if ((o as T.Mesh).isMesh) { const bb = new T.Box3().setFromObject(o), a2 = (bb.max.x - bb.min.x) * (bb.max.z - bb.min.z); if (a2 > area && bb.max.y - bb.min.y < 1) { area = a2; base = bb; } } });
      const b = base ?? new T.Box3().setFromObject(p);
      p.position.set(-12.2, box.min.y - (b as T.Box3).min.y, 9.4);
      this.lab.add(p); this.phone = p; this.shadowDirty = true;
    }).catch(e => console.warn('phone', e));
    // the mill engine: a giant at the far end of the table, its working side (crank, rod, crosshead) towards the players.
    // Its flywheel runs in a pit in the floor, as in a real engine house; it idles, and drives hard while the lift runs.
    // its own lamp, warm and high, finding the brass from the front (no shadows: the board's lamp keeps those). It
    // exists from the start, dark until the engine stands: a light added later changes the light count and every
    // material would be compiled again
    const engineLamp = new T.SpotLight(0xffb070, 0, 40, .5, .8, 1.4); engineLamp.position.set(12, 14, -6); engineLamp.target.position.set(ENGINE.x, 2, ENGINE.z);
    this.lab.add(engineLamp, engineLamp.target);
    void loadSteam().then(engine => {
      const obj = engine.obj, rig = new T.Group();
      obj.scale.setScalar(.42); obj.rotation.set(Math.PI, 0, 0); // the CAD file stands upside down
      // beside the table, outside the lift's ring and clear of the blackboard, its working side turned to White's seat
      rig.add(obj); rig.rotation.y = Math.atan2(18.5, 16) + Math.PI + ENGINE.turn; rig.updateMatrixWorld(true); // turned so the working side (crank, rod, crosshead) is what the players see
      // stand it on its foot plane: the face of the base plate it was bolted to (model z = −9.1, the model's up is −z).
      // What reached below that plate (the flywheel's rim, the lower valve chests) goes down into pits in the floor.
      const FOOT = -9.1, all = new T.Box3().setFromObject(obj), mid = all.getCenter(new T.Vector3());
      const footY = new T.Vector3(0, FOOT, 0).applyMatrix4(obj.matrixWorld).y;
      rig.position.set(ENGINE.x - mid.x, box.min.y - footY, ENGINE.z - mid.z); rig.updateMatrixWorld(true);
      const pitMat = new T.MeshStandardMaterial({ color: 0x040302, roughness: 1 });
      for (const [x0, x1, y0, y1] of [[10.4, 26.3, 2.4, 9.2], [-14.2, -2.4, -9.2, -5.4]]) { // model x and y ranges: flywheel, valve chests
        const pit = new T.Mesh(new T.BoxGeometry(x1 - x0, .02, y1 - y0), pitMat);
        pit.position.set((x0 + x1) / 2, FOOT - .015, -(y0 + y1) / 2); pit.receiveShadow = true; obj.add(pit); // glTF: y = model z, z = −model y
      }
      const c = new T.Box3().setFromObject(obj).getCenter(new T.Vector3());
      engineLamp.position.set(c.x - 7, 14, c.z - 9); engineLamp.target.position.copy(c); engineLamp.intensity = 110;
      this.lab.add(rig); this.steam = engine; this.shadowDirty = true;
    }).catch(e => console.warn('steam', e));
    // brass rulers along the cliff edges (they ride the platform with the board)
    const brass = new T.MeshStandardMaterial({ color: 0xb08a4a, metalness: .95, roughness: .28 });
    const inner = (box.max.x - box.min.x) / 2 + .07, outer = inner + .22;
    this.lift = new Lift(box.min.y, outer, table.material as T.Material);
    this.lab.add(this.lift.group);
    // the brass ring round the opening: the one mark that tells the table is a door (the leaves meet without a seam)
    const seam = new T.Mesh(new T.RingGeometry(OPENING, OPENING + .07, 128, 1), brass);
    seam.rotation.x = -Math.PI / 2; seam.position.y = box.min.y + .001; this.floor.add(seam);

    const ring = new T.Shape(); ring.moveTo(-outer, -outer); ring.lineTo(outer, -outer); ring.lineTo(outer, outer); ring.lineTo(-outer, outer); ring.closePath();
    const hole = new T.Path(); hole.moveTo(-inner, -inner); hole.lineTo(-inner, inner); hole.lineTo(inner, inner); hole.lineTo(inner, -inner); hole.closePath(); ring.holes.push(hole);
    const rulers = new T.Mesh(new T.ExtrudeGeometry(ring, { depth: .05, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2 }), brass);
    rulers.rotation.x = -Math.PI / 2; rulers.position.y = box.min.y; rulers.castShadow = rulers.receiveShadow = true; this.floor.add(rulers); this.rulers = [rulers];
    // engraved ticks along each edge, like a real rule
    const tickGeo = new T.BoxGeometry(.012, .004, .07), tickMat = new T.MeshStandardMaterial({ color: 0x3a2a14, metalness: .4, roughness: .6 });
    const ticks = new T.InstancedMesh(tickGeo, tickMat, 4 * 40), o = new T.Object3D(); let n = 0;
    for (let side = 0; side < 4; side++) for (let i = 0; i < 40; i++) {
      const u = -inner + (i + .5) * (2 * inner) / 40, w = (inner + outer) / 2, len = i % 5 === 0 ? 1.6 : 1;
      const [x, z] = side === 0 ? [u, -w] : side === 1 ? [u, w] : side === 2 ? [-w, u] : [w, u];
      o.position.set(x, box.min.y + .064, z); o.rotation.y = side < 2 ? 0 : Math.PI / 2; o.scale.set(1, 1, len); o.updateMatrix(); ticks.setMatrixAt(n++, o.matrix);
    }
    this.floor.add(ticks); this.rulers.push(ticks, this.walls);
    // blackboard far behind Black: the match is written up as it happens
    const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024;
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    const bb = new T.Mesh(new T.PlaneGeometry(18, 9), new T.MeshStandardMaterial({ map: tex, roughness: .9, color: 0x9aa59c }));
    bb.position.set(0, 5.2, 16); bb.rotation.y = Math.PI; this.lab.add(bb);
    const frame = new T.Mesh(new T.BoxGeometry(18.6, 9.6, .2), new T.MeshStandardMaterial({ color: 0x3a2a1c, roughness: .7 }));
    frame.position.set(0, 5.2, 16.12); this.lab.add(frame);
    this.boardChalk = { canvas: cv, tex, lines: [] };
    this.writeBlackboard([]);
  }

  writeBlackboard(lines: string[]) {
    const { canvas: cv, tex } = this.boardChalk, c = cv.getContext('2d')!;
    c.fillStyle = '#1c2621'; c.fillRect(0, 0, 2048, 1024);
    for (let i = 0; i < 1600; i++) { c.fillStyle = `rgba(255,255,255,${Math.random() * .025})`; c.fillRect(Math.random() * 2048, Math.random() * 1024, 40 + Math.random() * 200, 2 + Math.random() * 6); }
    c.fillStyle = 'rgba(240,236,224,.85)'; c.font = "64px 'Nanum Pen Script', cursive";
    c.fillText('p = γmv     γ = 1/√(1 − v²/c²)     c = 4 칸/턴', 90, 120);
    c.font = "52px 'Nanum Pen Script', cursive";
    lines.slice(-12).forEach((l, i) => c.fillText(l, 90, 230 + i * 64));
    tex.needsUpdate = true;
  }

  // ── pieces ─────────────────────────────────────────────────────────────
  private model(p: Piece) {
    let m = this.pieces.get(p.id);
    if (m && m.userData.kind !== p.kind) { this.scene.remove(m); m = undefined; }
    if (!m) { m = this.makePiece(p.kind, p.side); Squash.wrap(m); m.userData.id = p.id; this.pieces.set(p.id, m); this.scene.add(m); }
    return m;
  }
  /** Bumped whenever the board is replaced; stale playbacks must not write back. */
  private epoch = 0;
  /** Snap every model to the position (no animation). */
  sync(pos: Pos, bump = true) {
    this.shadowDirty = true;
    this.setFallen(pos.fallen ?? 0);
    if (bump) this.wallSegs.forEach((w, i) => { if (w.up > 0) void this.lowerWall(i, true); });
    this.setWalls(pos.walls);
    if (this.chalk) this.chalk.avoid = pos.board.flatMap((p, s) => p ? [[X(s), Z(s)] as [number, number]] : []);
    if (bump) { this.squash.reset(); this.airFx?.clear(); this.released.clear(); this.flickGame = false; this.setTargets([]); for (const h of this.heat.values()) this.scene.remove(h.mesh); this.heat.clear(); this.epoch++; this.railLight(false, []); this.camOverride = null; this.debris.clear(); this.debris.max = 14;
      // strobe exposures of a move that was cut short (a screen changed mid-move) would otherwise stay
      for (const g of [...this.ghosts.children]) { (g.userData.mat as T.Material | undefined)?.dispose(); this.ghosts.remove(g) } }
    const live = new Set<string>();
    pos.board.forEach((p, s) => {
      if (!p) return;
      const m = this.model(p); live.add(p.id);
      m.position.set(X(s), this.surface, Z(s)); m.rotation.set(0, 0, 0); m.scale.setScalar(1); m.visible = true;
      const w = this.wob.get(p.id); if (w) { w.px = m.position.x; w.pz = m.position.z; w.vx = w.vz = 0; if (bump) w.tx = w.tz = w.wx = w.wz = 0; }
    });
    for (const [id, m] of this.pieces) if (!live.has(id)) { this.scene.remove(m); this.pieces.delete(id); }
  }
  pieceObject(id: string) { return this.pieces.get(id); }

  // ── 光: the light pyramid ─────────────────────────────────────────────
  // The board dissolves into 64 glass tiles that sink by their light delay from
  // the King (a square d away is seen d-1 plies late). Enemy afterimages hang at the
  // depth of the instant their light left them.
  private pyr = { on: false, eye: 4, depth: new Map<string, number>(), u: 0, was: false, lastU: -1, dirty: true };
  private tiles?: T.InstancedMesh;
  private pyrLines = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
  setPyramid(on: boolean, eye: number, depth: Map<string, number>) { this.pyr.on = on; this.pyr.eye = eye; this.pyr.depth = depth; this.pyr.dirty = true; }
  get pyramidOpen() { return this.pyr.u > .02; }
  private buildTiles() {
    const geo = new T.BoxGeometry(.97, .06, .97); geo.translate(0, -.03, 0);
    this.tiles = new T.InstancedMesh(geo, new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .22, metalness: .05, clearcoat: 1, transparent: true, opacity: .9 }), 64);
    const light = new T.Color(0xd8cbb5), dark = new T.Color(0x23302b);
    for (let s2 = 0; s2 < 64; s2++) this.tiles.setColorAt(s2, (file(s2) + rank(s2)) % 2 ? light : dark);
    this.tiles.visible = false; this.tiles.receiveShadow = true; this.tiles.castShadow = true;
    this.pyrLines.frustumCulled = false; this.pyrLines.renderOrder = 6;
    this.scene.add(this.tiles, this.pyrLines);
  }
  private updatePyramid(u: number) {
    const H = .5, top = this.surface, eye = this.pyr.eye;
    this.board.visible = u < .25;
    this.ground.visible = u < .2;
    this.chalk.mesh.visible = u < .05;
    if (u > .05) this.hoverMesh.visible = false;
    const t = this.tiles!; t.visible = u > .003;
    (t.material as T.MeshPhysicalMaterial).opacity = Math.min(.9, u * 3);
    const o = new T.Object3D();
    for (let s2 = 0; s2 < 64; s2++) { o.position.set(X(s2), top - u * H * Math.max(0, cheb(s2, eye) - 1), Z(s2)); o.updateMatrix(); t.setMatrixAt(s2, o.matrix); }
    t.instanceMatrix.needsUpdate = true;
    // afterimages sink to the moment their light left them
    for (const [id, d] of this.pyr.depth) { const m = this.pieces.get(id); if (m) m.position.y = top - u * H * Math.min(d, 14); }
    // stepped light-cone edges + stalks from the present down to each afterimage
    const pos: number[] = [], col: number[] = [];
    const seg = (a: number[], b: number[], c: [number, number, number], k: number) => { pos.push(...a, ...b); col.push(c[0] * k, c[1] * k, c[2] * k, c[0] * k, c[1] * k, c[2] * k); };
    const cyan: [number, number, number] = [.62, .89, 1], rose: [number, number, number] = [1, .55, .62], gold: [number, number, number] = [1, .83, .55];
    const ex = X(eye), ez = Z(eye), clip = (v: number) => Math.max(-4, Math.min(4, v));
    for (let d = 1; d <= 8; d++) {
      const y = top + .01 - u * H * (d - 1), yn = top + .01 - u * H * d, h = d + .5;
      const X0 = ex - h, X1 = ex + h, Z0 = ez - h, Z1 = ez + h, x0 = clip(X0), x1 = clip(X1), z0 = clip(Z0), z1 = clip(Z1);
      if (x0 >= x1 || z0 >= z1) continue;
      const k = .75 * u * (1 - d / 11);
      const side = (a: number[], b: number[]) => { seg(a, b, cyan, k); seg([a[0], yn, a[2]], [b[0], yn, b[2]], cyan, k * .45); };
      if (Z0 > -4) side([x0, y, Z0], [x1, y, Z0]);
      if (Z1 < 4) side([x0, y, Z1], [x1, y, Z1]);
      if (X0 > -4) side([X0, y, z0], [X0, y, z1]);
      if (X1 < 4) side([X1, y, z0], [X1, y, z1]);
      for (const [cx, cz] of [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]]) if (Math.abs(cx) < 4 && Math.abs(cz) < 4) seg([cx, y, cz], [cx, yn, cz], cyan, k * .8);
    }
    const P = [[-4, top + .02, -4], [4, top + .02, -4], [4, top + .02, 4], [-4, top + .02, 4]];
    P.forEach((a, i) => seg(a, P[(i + 1) % 4], gold, .6 * u)); // the present
    for (const [id] of this.pyr.depth) {
      const m = this.pieces.get(id); if (!m) continue;
      for (let y = top; y > m.position.y + .05; y -= .3) seg([m.position.x, y, m.position.z], [m.position.x, Math.max(m.position.y, y - .16), m.position.z], rose, .7 * u);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    this.pyrLines.geometry.dispose(); this.pyrLines.geometry = g; this.pyrLines.visible = u > .003;
  }
  private stale = new Map<string, { age: number; label: HTMLElement }>();
  /** 光 mode: enemy pieces shown where their light left them — translucent, with an age in moves. */
  showStale(ages: Map<string, number>) {
    for (const [id, st] of this.stale) if (!ages.has(id) || !this.pieces.has(id)) { st.label.remove(); this.stale.delete(id); this.restore(id); }
    for (const [id, age] of ages) {
      const m = this.pieces.get(id); if (!m) continue;
      let st = this.stale.get(id);
      if (!st) { const label = document.createElement('span'); label.className = 'age'; this.host.append(label); st = { age, label }; this.stale.set(id, st); }
      st.age = age; st.label.textContent = age + '수 전';
      m.traverse(o => { const x = o as T.Mesh; if (x.isMesh) { if (!x.userData.mat) x.userData.mat = x.material; x.material = STALE; x.castShadow = false; } });
    }
  }
  private restore(id: string) {
    this.pieces.get(id)?.traverse(o => { const x = o as T.Mesh; if (x.isMesh && x.userData.mat) { x.material = x.userData.mat; x.castShadow = true; } });
  }

  // ── choreography: replay the engine's outcome ──────────────────────────
  clearStrobe() { this.ghosts.clear(); }
  async play(before: Pos, out: Outcome, after: Pos): Promise<void> {
    const epoch = this.epoch;
    this.clearStrobe();
    this.cool();
    const m = out.move, mover = before.board[m.from]!;
    const obj = this.model(mover);
    // what this move draws belongs to its own owner: a later move or a new selection rubs it out, and its timers die with it
    this.playInk = this.chalk.own('play', 160);
    if (!out.clash) this.chalk.erase(220); // only what is on the board now; collisions keep the sketch until contact
    if (out.walls?.length && before.walls && epoch === this.epoch) for (const w of out.walls) void this.raiseWall(w.seg);
    if (out.clash) await this.playClash(before, out);
    else if (out.stomp) await this.playStomp(obj, m.from, m.to, out.stomp.victim);
    else if (m.flag === 'k' || m.flag === 'q') {
      await this.slide(obj, m.from, m.to);
      const rf = m.flag === 'k' ? m.from + 3 : m.from - 4, rt = m.flag === 'k' ? m.from + 1 : m.from - 1;
      const rook = before.board[rf]; if (rook) await this.slide(this.model(rook), rf, rt);
    } else if (m.kind === 'n') { await this.hop(obj, m.from, m.to); this.squash.hit(obj, null, 2.2, MASS.n); this.quake(X(m.to), Z(m.to), 6); }
    else {
      if (m.via !== undefined) { await this.slide(obj, m.from, m.via); this.sound.clack(4, .4); await this.slide(obj, m.via, m.to); }
      else await this.slide(obj, m.from, m.to);
      for (const v of out.removed) { const vo = this.pieces.get(v.id); if (vo) { this.sound.clack(MASS[v.kind] + MASS[m.kind], 1); await this.sink(vo); } }
    }
    if (out.shock?.length && epoch === this.epoch) await this.playShock(m.to, out.shock);
    if (out.walls?.length && epoch === this.epoch) { this.setWalls(after.walls, true); this.lowerWallsLater(); }
    if (out.collapse?.length && epoch === this.epoch) for (const c of out.collapse) await this.playCollapse(c.ring, c.gone);
    if (out.collapse?.length && epoch === this.epoch) this.setWalls(after.walls, true);
    if (epoch !== this.epoch) return; // the board was replaced meanwhile (e.g. title demo skipped)
    this.sound.settle();
    this.sync(after, false);
    setTimeout(() => { if (epoch === this.epoch) this.fadeGhosts(); }, 900);
  }

  /** The knight's landing shockwave: neighbours slide one square away, or over the cliff. */
  private async playShock(land: number, list: { id: string; from: number; to: number | null }[]) {
    this.sound.stomp(3); this.flash(new T.Vector3(X(land), this.surface + .2, Z(land)), 5); this.hit(new T.Vector3(X(land), this.surface + .2, Z(land)), 4, new T.Vector3(1, 0, 0));
    const ink = this.playInk
    this.chalk.as(ink, () => { this.chalk.circle([X(land), Z(land)], .7, { dur: 160, alpha: .5 }); this.chalk.circle([X(land), Z(land)], 1.25, { dur: 260, delay: 60, alpha: .3 }); });
    this.chalk.later(ink, 1100, () => this.chalk.eraseOwn(ink, 500));
    await Promise.all(list.map(async x => {
      const o = this.pieces.get(x.id); if (!o) return;
      if (x.to !== null) return this.slide(o, x.from, x.to);
      const dir = new T.Vector3(X(x.from) - X(land), 0, Z(x.from) - Z(land)).normalize();
      const a = o.position.clone(), b = a.clone().addScaledVector(dir, .55);
      await this.tween(this.reduced ? 60 : 160, u => o.position.lerpVectors(a, b, u));
      this.fall(o, dir, 1.6);
    }));
  }
  private slide(obj: T.Object3D, from: number, to: number) {
    const d = Math.max(Math.abs(file(to) - file(from)), Math.abs(rank(to) - rank(from)));
    const dur = this.reduced ? 120 : 240 + 70 * d, a = new T.Vector3(X(from), this.surface, Z(from)), b = new T.Vector3(X(to), this.surface, Z(to));
    this.sound.slide(d / 4, dur);
    // pushed: quick start, long friction stop (the lean/rock comes from the inertia spring)
    return this.tween(dur * 1.15, u => { obj.position.lerpVectors(a, b, 1 - (1 - Math.min(1, u * 1.04)) ** 2.6); });
  }
  private hop(obj: T.Object3D, from: number, to: number, apexHold = 0, height = 1.1) {
    const a = new T.Vector3(X(from), this.surface, Z(from)), b = new T.Vector3(X(to), this.surface, Z(to));
    const dur = this.reduced ? 160 : 460 + apexHold;
    return this.tween(dur, u => {
      // hang at the apex: remap time around 0.5
      const h = apexHold / dur, k = u < .5 - h / 2 ? u / (1 - h) : u > .5 + h / 2 ? (u - h) / (1 - h) : .5;
      obj.position.lerpVectors(a, b, k);
      obj.position.y = this.surface + height * 4 * k * (1 - k);
    });
  }
  private sink(obj: T.Object3D) {
    const y0 = obj.position.y;
    return this.tween(this.reduced ? 100 : 520, u => { obj.position.y = y0 - u * .9; obj.scale.setScalar(1 - u * .35); obj.rotation.z = u * .25; });
  }
  private async playStomp(obj: T.Object3D, from: number, to: number, victim: Piece) {
    this.sound.whistle();
    const vo = this.pieces.get(victim.id);
    const vh = vo ? Math.max(.2, new T.Box3().setFromObject(vo).max.y - this.surface) : .8;
    const a = new T.Vector3(X(from), this.surface, Z(from)), b = new T.Vector3(X(to), this.surface, Z(to)), H = 2.2, flat = .06;
    // up and across, hang over the target …
    await this.tween(this.reduced ? 120 : 420, u => { const k = ease(u); obj.position.lerpVectors(a, b, k); obj.position.y = this.surface + H * Math.sin(k * Math.PI / 2); });
    if (!this.reduced) await wait(240);
    // … then fall: the victim is pressed flat under the knight's base, never inside it
    await this.tween(this.reduced ? 80 : 230, u => {
      const y = this.surface + vh * flat + (H - vh * flat) * (1 - u * u);
      obj.position.set(b.x, y, b.z);
      if (vo) { const sy = Math.min(1, Math.max(flat, (y - this.surface) / vh)); const w = 1 + (1 - sy) * .28; vo.scale.set(w, sy, w); vo.userData.noWobble = true; }
    });
    this.quake(b.x, b.z, 9); this.squash.hit(obj, null, 3, MASS.n);
    if (this.airOn) this.air.emit(b, 'E = mc² = ' + fmt(MASS[victim.kind] * C * C, 0), { life: 2400, hue: '#ffb48a' }); // the crushed piece's rest energy, as heat
    this.sound.stomp(MASS[victim.kind]);
    this.flash(new T.Vector3(X(to), this.surface + .3, Z(to)), 7); this.hit(new T.Vector3(X(to), this.surface + .3, Z(to)), 7, new T.Vector3(0, 0, 1));
    const ink = this.playInk
    this.chalk.eraseTag('pre', 300)
    this.chalk.as(ink, () => { this.chalk.circle([X(to), Z(to)], .55, { dur: 160 }); this.chalk.circle([X(to), Z(to)], .85, { dur: 220, delay: 60, alpha: .5 }); });
    this.heatUp(to, 1);
    if (vo) {
      // the pancake turns to heat and is gone; the knight settles onto the board
      const s0 = vo.scale.clone();
      await this.tween(this.reduced ? 60 : 420, u => { vo.scale.set(s0.x * (1 + u * .1), s0.y * (1 - u), s0.z * (1 + u * .1)); obj.position.y = this.surface + vh * flat * (1 - u); });
      this.scene.remove(vo); this.pieces.delete(victim.id);
    }
    obj.position.y = this.surface;
    this.sound.sizzle();
    this.chalk.later(ink, 900, () => this.chalk.eraseOwn(ink, 500));
  }

  private async playClash(before: Pos, out: Outcome) {
    const cl = out.clash!, line = cl.line;
    if (this.airFx) { this.airFx.pieces = before.board.flatMap((q, s2) => q ? [[X(s2), Z(s2)] as [number, number]] : []); this.airFx.avoid = [X(line[0]), Z(line[0]), X(line.at(-1)!), Z(line.at(-1)!)]; }
    const step = new T.Vector3(X(line[1] ?? line[0]) - X(line[0]), 0, Z(line[1] ?? line[0]) - Z(line[0]));
    const origin = new T.Vector3(X(line[0]), this.surface, Z(line[0]));
    const at = (s: number) => origin.clone().addScaledVector(step, s);
    const attacker = this.pieces.get(cl.attacker)!;
    const contact = cl.sim.contacts[0];
    // 1. run-up (accelerating) to the contact square
    const startTrack = cl.sim.tracks.find(t => t.id === cl.attacker)!;
    const from = new T.Vector3(X(out.move.from), this.surface, Z(out.move.from)), touch = at(startTrack.keys[0].s);
    this.railLight(true, line);
    this.sound.slide(cl.speed / C, 160 + cl.run * 80);
    if (out.move.via !== undefined) {
      // cushion: the run-up bends once at the rim
      const v = new T.Vector3(X(out.move.via), this.surface, Z(out.move.via)), l1 = from.distanceTo(v), l2 = v.distanceTo(touch), tot = l1 + l2;
      let banked = false;
      await this.tween(this.reduced ? 120 : 160 + cl.run * 80, u => {
        const d = u * u * tot;
        if (d <= l1) attacker.position.lerpVectors(from, v, d / l1);
        else { if (!banked) { banked = true; this.sound.clack(4, .6); const ink = this.playInk; this.chalk.as(ink, () => this.chalk.circle([v.x, v.z], .3, { dur: 120, alpha: .7 })); this.chalk.later(ink, 700, () => this.chalk.eraseOwn(ink, 300)); } attacker.position.lerpVectors(v, touch, (d - l1) / Math.max(1e-3, l2)); }
      });
    } else await this.tween(this.reduced ? 120 : 160 + cl.run * 80, u => attacker.position.lerpVectors(from, touch, u * u));
    // 2. camera on the rail, time slows
    const mid = contact ? at(contact.s) : touch;
    if (!this.reduced && !this.calm) this.railCam(mid, step);
    this.flashScreen();
    // 3. replay one turn of the simulation with a slow-motion time warp
    const P = this.reduced ? 500 : 1700, strobeDt = 1 / 12;
    let nextStrobe = 0, contactIx = 0, wallIx = 0;
    const exited = new Set<string>();
    const lastExposure = new Map<string, T.Vector3>();
    const pos = (id: string, t: number) => {
      const tr = cl.sim.tracks.find(x => x.id === id)!;
      const keys = tr.keys; let k = keys[0];
      for (const x of keys) { if (x.t <= t) k = x; else break; }
      return { s: k.s + k.v * (Math.min(t, tr.exit?.t ?? 1) - k.t), v: k.v };
    };
    await this.tween(P, u => {
      const t = this.reduced ? u : u < .3 ? .05 * (u / .3) : .05 + .95 * ((u - .3) / .7) ** 1.25;
      this.warp = this.reduced || u >= .3 ? 1 : .3;
      for (const tr of cl.sim.tracks) {
        const o = this.pieces.get(tr.id); if (!o || exited.has(tr.id)) continue;
        const { s, v } = pos(tr.id, t);
        o.position.copy(at(s));
        if (tr.exit && t >= tr.exit.t) { exited.add(tr.id); this.fall(o, step.clone().multiplyScalar(Math.sign(tr.exit.v)), Math.abs(tr.exit.v)); }
      }
      while (wallIx < cl.sim.walls.length && cl.sim.walls[wallIx].t <= t) {
        const w = cl.sim.walls[wallIx++], seg = this.segAt(w.end === 'hi' ? cl.line[cl.line.length - 1] : cl.line[0]);
        const hit = out.walls?.find(x => x.seg === seg), last = !cl.sim.walls.slice(wallIx).some(x => x.end === w.end);
        if (seg >= 0) this.wallStrike(seg, w.p, !!hit && hit.hp <= 0 && last);
        if (seg >= 0 && this.airOn) this.air.emit(at(w.end === 'hi' ? cl.line.length - .5 : -.5), 'J = Δp = ' + fmt(Math.abs(w.p), 1), { life: 2000 });
      }
      while (contactIx < cl.sim.contacts.length && cl.sim.contacts[contactIx].t <= t) {
        const c = cl.sim.contacts[contactIx++];
        if (contactIx === 1) this.chalk.erase(360); // (marks only what exists now) the sketch said what would happen; now it happens
        const ma = MASS[(before.board.find(p => p?.id === c.a) ?? before.board[out.move.from])!.kind as Kind] ?? 1;
        const mb = MASS[(before.board.find(p => p?.id === c.b))?.kind ?? 'p'];
        this.sound.clack(ma + mb, Math.abs(c.before[0] - c.after[0]) * ma, contactIx);
        this.flash(at(c.s).setY(this.surface + .4), contactIx === 1 ? 9 : 4);
        this.hit(at(c.s).setY(this.surface + .35), contactIx === 1 ? 7 + cl.speed : 3, step);
        this.kick(c.a, step, c.after[0] - c.before[0], ma); this.kick(c.b, step, c.after[1] - c.before[1], mb);
        for (const [id, dv, mm] of [[c.a, c.after[0] - c.before[0], ma], [c.b, c.after[1] - c.before[1], mb]] as const) { const o = this.pieces.get(id); if (o && !exited.has(id)) this.squash.hit(o, step, dv, mm); }
        // the physics of the contact, in the air: momentum is the same before and after; a chain passes it on by
        // velocity addition (why the far piece never outruns light)
        if (contactIx === 1) this.airFx?.release('pre');
        if (this.airOn) {
          const pc = (m: number, v: number) => gamma(v) * m * v, sum = pc(ma, c.before[0]) + pc(mb, c.before[1]);
          if (contactIx === 1) this.air.emit(at(c.s), 'Σp = Σp′ = ' + fmt(Math.abs(sum), 1), { life: 2200, hue: '#ffd59a', lift: this.camOverride ? 1 : 0 }); // above the pieces on the rail camera
          else if (contactIx === 2) this.air.emit(at(c.s), 'u ⊕ v = (u+v)/(1+uv/c²)', { life: 2400, lift: this.camOverride ? 1.2 : 0 });
        }
      }
      while (t >= nextStrobe && nextStrobe <= 1) {
        for (const tr of cl.sim.tracks) {
          if (exited.has(tr.id)) continue;
          const o = this.pieces.get(tr.id); if (!o) continue;
          // a strobe photo only shows separate exposures where the piece actually moved
          const lastS = lastExposure.get(tr.id);
          if (lastS === undefined || o.position.distanceTo(lastS) > .32) { this.ghost(o); lastExposure.set(tr.id, o.position.clone()); }
        }
        if (nextStrobe > 0) this.sound.strobe();
        nextStrobe += strobeDt;
      }
    });
    this.warp = 1;
    // 4. friction: survivors keep their last velocity and slide to rest on their square (the engine rounds; we decelerate)
    const settle: [T.Object3D, number, number, number][] = [];
    for (const tr of cl.sim.tracks) {
      if (exited.has(tr.id) || tr.exit) continue;
      const o = this.pieces.get(tr.id); if (!o) continue;
      const k = tr.keys[tr.keys.length - 1], s1 = k.s, r = Math.min(line.length - 1, Math.max(0, Math.round(s1)));
      if (Math.abs(s1 - r) > 1e-3 || Math.abs(k.v) > 1e-3) settle.push([o, s1, r, k.v * .8]);
    }
    if (settle.length && !this.reduced) {
      const D = .34;
      await this.tween(D * 1000, u => {
        for (const [o, s1, r, v] of settle) {
          const m0 = Math.max(-1.2, Math.min(1.2, v * D)), h = s1 * (2 * u ** 3 - 3 * u ** 2 + 1) + m0 * (u ** 3 - 2 * u ** 2 + u) + r * (-2 * u ** 3 + 3 * u ** 2);
          o.position.copy(at(h));
        }
      });
    }
    this.camOverride = null;
    this.railLight(false, line);
    await wait(this.reduced ? 0 : 160);
  }

  // ── strobe exposures: shells of light that dim with age ──
  private ghost(o: T.Object3D) {
    const g = o.clone(true), mat = GHOST.clone();
    g.traverse(x => { const m = x as T.Mesh; if (m.isMesh) { m.material = mat; m.castShadow = false; m.receiveShadow = false; } });
    g.position.copy(o.position); g.scale.copy(o.scale); g.userData.mat = mat;
    for (const old of this.ghosts.children) { const u = (old.userData.mat as T.ShaderMaterial).uniforms.opacity; u.value *= .9; }
    this.ghosts.add(g);
  }
  /** After the move, exposures fade out oldest first. */
  private fadeGhosts() {
    const list = [...this.ghosts.children], t0 = performance.now(), n = list.length;
    if (!n) return;
    const start = list.map(g => (g.userData.mat as T.ShaderMaterial).uniforms.opacity.value as number);
    this.anims.push({ update: now => {
      const t = (now - t0) / 2600;
      list.forEach((g, i) => { const k = Math.min(1, Math.max(0, t * 1.6 - (i / n) * .6)); (g.userData.mat as T.ShaderMaterial).uniforms.opacity.value = start[i] * (1 - k); });
      if (t >= 1) { for (const g of list) { this.ghosts.remove(g); (g.userData.mat as T.ShaderMaterial).dispose(); } return false; }
      return true;
    } });
  }

  // ── ground ripple: 64 tiles cut from the board's own texture, shown only while the floor moves ──
  private qTiles: T.Mesh[] = [];
  private themed = false;
  private table!: T.Mesh;
  private makePiece: (k: Kind, s: Side) => T.Object3D = (k, s) => this.set.make(k, s);
  /** Detail-editor materials, per part, keyed by the material they were copied from (shared between pieces). */
  private tunedMats = new Map<Part, Map<T.Material, T.MeshPhysicalMaterial>>();
  private custom: NonNullable<Look['custom']> = {};
  private tuneMat(part: Part, base: T.Material, spec: MatSpec) {
    let byBase = this.tunedMats.get(part);
    if (!byBase) this.tunedMats.set(part, byBase = new Map());
    let m = byBase.get(base);
    if (!m) { const r = retune(base); if (r) applySpec(r, spec); byBase.set(base, m = r ?? tuned(base, spec)) }
    return m;
  }
  /** 꾸미기 (v1.8): a look is four slots of products plus the table and the editor. setLook changes only what
   *  changed (a new frame does not rebuild the pieces); `animate` plays the product's own arrival. After a change of
   *  pieces the stage calls onRebuilt (the app re-syncs the position). */
  private applied: { pieces?: string; board?: string; frame?: string; table?: string } = {};
  private aura: AuraCloud | null = null;
  private hitFx: HitFx | null = null;
  private props = new T.Group();
  private tileMat: T.Material | null = null;
  private frameMat: T.Material | null = null;
  private demoHad: { hp: number[]; shown: boolean } | null = null;
  /** the shop shows the walls' floor (hatches and numbers) for as long as it is open; the player raises them */
  private shopWallsOn = false;
  shopWalls(on: boolean) {
    if (on === this.shopWallsOn) return
    this.shopWallsOn = on
    if (on) { this.demoHad = { hp: this.wallHp.slice(), shown: this.walls.visible }; this.setWalls(Array(16).fill(2)); this.walls.visible = true }
    else {
      this.wallSegs.forEach((s, i) => { if (s.up > 0) void this.lowerWall(i, true) })
      const had = this.demoHad; this.demoHad = null
      if (had) { this.setWalls(had.hp.length ? had.hp : undefined); this.walls.visible = had.shown }
    }
  }
  /** Raise every wall, or lower them (the shop's button). Resolves when they stand or are down. */
  async toggleWalls(up: boolean) {
    if (!this.shopWallsOn) this.shopWalls(true)
    const order = [...this.wallSegs.keys()].sort((a, b) => Math.abs((a % 8) - 3.5) - Math.abs((b % 8) - 3.5))
    await Promise.all(order.map((i, k) => wait(k * 45).then(() => up ? this.raiseWall(i) : this.lowerWall(i))))
  }
  get wallsUp() { return this.wallSegs.some(s => s.up > 0) }
  /** what the chosen look does (entrance, dust, sparks, walls): see skins.ts */
  skin: Skin = skinOf({ pieces: 'abg', board: 'marble', table: 'walnut' });
  private lookCur: Look = { pieces: 'abg', board: 'marble', table: 'walnut' };
  get lookNow(): Look { return this.lookCur }
  private tableCache = new Map<string, T.Material>();
  setLook(look: Look, animate = false) {
    if (!this.set) return;
    const prev = { ...this.applied }, cust = look.custom ?? {}
    this.lookCur = { ...look }
    this.skin = skinOf(look); this.squash.give = this.skin.give;
    const key = (o: unknown) => JSON.stringify(o ?? null)
    const piecesKey = look.pieces + key(cust.wp) + key(cust.bp)
    const boardKey = look.board + '|' + key(cust.light) + key(cust.dark) + '|' + (look.frame ?? 'abg') + key(cust.frame)
    this.custom = { ...cust };
    // ── pieces ──
    if (prev.pieces !== piecesKey) {
      for (const p of ['wp', 'bp'] as Part[]) { const byBase = this.tunedMats.get(p); if (byBase) { for (const m of byBase.values()) m.dispose(); this.tunedMats.delete(p) } }
      const king = new T.Box3().setFromObject(this.set.make('k', 'w')), kh = king.max.y - king.min.y;
      const style = look.pieces as PieceStyle;
      this.makePiece = this.withCustom((k, s) => dress(this.set.make(k, s), style === 'classic' ? 'abg' : style));
      if (style === 'classic') {
        // the model streams in; until it has, the original form stands in (the swap re-syncs when it arrives)
        void classicSet(kh).then(f => { if (this.lookCur.pieces !== 'classic') return; this.makePiece = this.withCustom(f); this.rebuildPieces() })
      }
      if (prev.pieces !== undefined) this.rebuildPieces(); else { for (const o of this.pieces.values()) this.scene.remove(o); this.pieces.clear(); this.hulls.clear(); this.wob.clear() }
      this.aura ??= (() => { const a = new AuraCloud(this.renderer.getPixelRatio()); this.scene.add(a.points); return a })();
      this.aura.set(AURA[style]);
      this.applied.pieces = piecesKey;
    }
    // ── table ──
    const tableKey = look.table + key(cust.table)
    if (prev.table !== tableKey) {
      let tm = this.tableCache.get(look.table); if (!tm) { tm = tableMaterial(look.table); this.tableCache.set(look.table, tm) }
      const old = this.tunedMats.get('table'); if (old) { for (const m of old.values()) m.dispose(); this.tunedMats.delete('table') }
      this.table.material = cust.table ? this.tuneMat('table', tm, cust.table) : tm;
      this.lift?.slab(this.table.material as T.Material);
      this.applied.table = tableKey;
    }
    // ── tiles and frame ──
    if (prev.board !== boardKey) {
      const oldT = prev.board?.split('|')[0], newF = look.frame ?? 'abg', oldF = prev.frame
      this.applyBoard(look, animate && !!oldT && oldT !== look.board, animate && !!oldF && oldF !== newF)
      this.applied.board = boardKey; this.applied.frame = newF
    }
    this.wallSkin(this.skin.wall); // after the frame: a wall of the frame's own body is cut from it
    this.shadowDirty = true;
  }
  private withCustom(make: (k: Kind, s: Side) => T.Object3D) {
    return (k: Kind, side: Side) => {
      const o = make(k, side), part: Part = side === 'w' ? 'wp' : 'bp', spec = this.custom[part];
      if (spec) o.traverse(x => { const m = x as T.Mesh; if (m.isMesh) m.material = this.tuneMat(part, m.material as T.Material, spec); });
      // the piece's height (an aura climbs it)
      const b = new T.Box3().setFromObject(o); o.userData.h = b.max.y - b.min.y;
      return o;
    };
  }
  private rebuildPieces() {
    for (const o of this.pieces.values()) this.scene.remove(o);
    this.pieces.clear(); this.hulls.clear(); this.wob.clear();
    this.onRebuilt();
  }
  /** called after the pieces were taken off for a new set (the app re-syncs the position and plays the entrance) */
  onRebuilt: () => void = () => {};
  private applyBoard(look: Look, animTiles: boolean, animFrame: boolean) {
    const cl = this.custom.light, cd = this.custom.dark, cf = this.custom.frame
    const original = (this.qTiles[0]?.userData.boardMat ?? (this.qTiles[0]?.material as T.Material[] | undefined)?.[2]) as T.MeshStandardMaterial | undefined;
    const fs = (look.frame ?? 'abg') as FrameStyle
    const shader = tileMaterial(look.board as TileStyle)
    this.themed = !!shader || !!cl || !!cd || !!cf || fs !== 'abg';
    for (const p of ['light', 'dark', 'frame'] as Part[]) { const byBase = this.tunedMats.get(p); if (byBase) { for (const m of byBase.values()) m.dispose(); this.tunedMats.delete(p) } }
    let L: T.Material | undefined, D: T.Material | undefined
    if (shader) { tintTiles(shader, cl?.color ?? null, cd?.color ?? null); L = D = shader }
    else { L = cl && original ? this.tuneMat('light', original, cl) : original; D = cd && original ? this.tuneMat('dark', original, cd) : original }
    const assign = () => this.qTiles.forEach((m, i) => {
      const mats = m.material as T.Material[];
      m.userData.boardMat ??= mats[2];
      mats[2] = ((file(i) + rank(i)) % 2 ? L : D) ?? (m.userData.boardMat as T.Material);
      m.visible = this.themed && ringOf(i) >= this.fallen;
    });
    this.tileMat = shader
    if (animTiles && !this.reduced) void this.tileArrival(look.board as TileStyle, shader ?? original!, assign)
    else { this.tileTok++; assign() }
    // the frame: the board mesh itself, re-dressed (its squares are under the tiles whenever anything is themed)
    if (original) {
      const fm = frameMaterial(fs)
      original.color.set(0xffffff)
      const body = fm ? (cf ? this.tuneFrame(fm, cf) : fm) : cf ? this.tuneMat('frame', original, cf) : original
      const put = () => this.board.traverse(x => {
        const m = x as T.Mesh; if (!m.isMesh) return;
        m.userData.ownMat ??= m.material;
        if (m.userData.ownMat !== original) return;
        m.material = body;
      })
      if (animFrame && fm && !this.reduced) void this.frameArrival(body as T.MeshPhysicalMaterial, put)
      else put()
      this.frameMat = body
      ;(this.coords.material as T.MeshStandardMaterial).color.setHex(FRAME_INK[fs])
      // props: the 성탄 frame's candles
      this.props.clear()
      if (fs === 'candle') void candleProps().then(g => { if ((this.lookCur.frame ?? 'abg') !== 'candle') return; this.props.clear(); this.props.add(g); void this.renderer.compileAsync(g, this.camera, this.scene).catch(() => {}) })
    }
    this.shadowDirty = true;
  }
  private tuneFrame(fm: T.MeshPhysicalMaterial, spec: MatSpec) {
    const c = cloneMaterial(fm, '-tuned') as T.MeshPhysicalMaterial; c.color.set(spec.color)
    this.tunedMats.set('frame', new Map([[fm as T.Material, c]])); return c
  }
  /** A tile style arrives in its own way: tiles that turn over (in a sweep or shuffled), a mechanism re-assembled, or
   *  a reveal with its own edge (ice spreading, the sky opening, a tide, ink, a curtain, leaves). */
  private tileTok = 0;
  private async tileArrival(style: TileStyle, mat: T.Material, assign: () => void) {
    const tok = ++this.tileTok, arr = ARRIVAL[style]
    await this.precompile(mat)
    if (tok !== this.tileTok) return
    if (revealsInShader(arr)) {
      // the new tiles are drawn over the old on one plane and revealed by their own pattern
      const over = new T.Mesh(new T.PlaneGeometry(8, 8), mat); over.rotation.x = -Math.PI / 2
      over.position.y = (this.qTiles[0].userData.top as number) + .0025; over.receiveShadow = true
      this.scene.add(over)
      if (style === 'glacier') this.sound.frost(); else if (style === 'horizon' || style === 'observatory' || style === 'deepspace') this.sound.swell(); else this.sound.whoosh()
      await this.tween(1500, u => { if (tok === this.tileTok) setReveal(mat, u * u * (3 - 2 * u), arr) })
      setReveal(mat, 2, arr); this.scene.remove(over); over.geometry.dispose()
      if (tok === this.tileTok) assign()
      return
    }
    // tile by tile: a diagonal sweep from a1, a shuffled order, or a spiral re-assembly (each tile sinks, turns and rises)
    const order = [...Array(64).keys()].filter(i => ringOf(i) >= this.fallen)
    if (arr === 'flip') order.sort((a, b) => (file(a) + rank(a)) - (file(b) + rank(b)))
    else if (arr === 'shuffle') order.sort(() => Math.random() - .5)
    else order.sort((a, b) => Math.hypot(X(a), Z(a)) - Math.hypot(X(b), Z(b)) || Math.atan2(Z(a), X(a)) - Math.atan2(Z(b), X(b)))
    // what assign() gives each tile, without showing it yet
    const saved = this.qTiles.map(m => (m.material as T.Material[])[2]); assign()
    const next = this.qTiles.map(m => (m.material as T.Material[])[2]); this.qTiles.forEach((m, i) => { (m.material as T.Material[])[2] = saved[i]; m.visible = true })
    const D = arr === 'assemble' ? 1500 : 1100, per = arr === 'assemble' ? 460 : 360, t0 = performance.now(); let ticks = 0
    if (arr !== 'assemble') this.sound.whoosh()
    await this.tween(D + per, () => {
      if (tok !== this.tileTok) return
      const now = performance.now()
      order.forEach((i, k) => {
        const m = this.qTiles[i], u = Math.max(0, Math.min(1, (now - t0 - (k / order.length) * D) / per))
        if (u <= 0) return
        const mats = m.material as T.Material[], half = u < .5 ? u : u - 1
        if (u >= .5 && mats[2] !== next[i]) { mats[2] = next[i]; if (arr === 'assemble' ? ticks++ % 2 === 0 : ticks++ % 6 === 0) arr === 'assemble' ? this.sound.gearTick(.5) : this.sound.tick() }
        if (arr === 'assemble') { m.position.y = (m.userData.top as number) - .16 * Math.sin(u * Math.PI); m.rotation.set(0, half * Math.PI * .5, 0) }
        else { const ax = arr === 'flip' ? 1 : (i % 2 ? 1 : -1); m.rotation.set(half * Math.PI * ax * .7071, 0, -half * Math.PI * ax * .7071); m.position.y = (m.userData.top as number) + .08 * Math.sin(u * Math.PI) }
      })
    })
    for (const m of this.qTiles) { m.rotation.set(0, 0, 0); m.position.y = m.userData.top as number }
    if (tok === this.tileTok) assign()
  }
  /** A frame arrives as a sweep round the board, like a hand round a dial, with a bright edge. */
  private async frameArrival(mat: T.MeshPhysicalMaterial, put: () => void) {
    await this.precompile(mat)
    const ghost = (this.board as T.Mesh).clone(); ghost.material = mat; ghost.renderOrder = 1
    mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2
    this.scene.add(ghost); this.sound.whoosh()
    await this.tween(1100, u => setFrameReveal(mat, u))
    setFrameReveal(mat, 2); this.scene.remove(ghost); mat.polygonOffset = false; put()
  }
  /** Compile a material before it is shown (three's parallel compile), so a swap never stalls the frame. */
  private async precompile(mat: T.Material) {
    const probe = new T.Mesh(new T.PlaneGeometry(.01, .01), mat); probe.position.set(0, -50, 0); probe.frustumCulled = false; this.scene.add(probe)
    try { await this.renderer.compileAsync(probe, this.camera, this.scene) } catch { /* older drivers: compile on first draw */ }
    this.scene.remove(probe); probe.geometry.dispose()
  }
  /** The look of one part right now (the editor's starting values). */
  partSpec(part: Part): MatSpec {
    if (this.custom[part]) return { ...this.custom[part]! };
    let mat: T.Material | undefined;
    if (part === 'wp' || part === 'bp') {
      const side = part === 'wp' ? 'w' : 'b';
      const o = [...this.pieces.values()].find(p => p.userData.side === side) ?? this.makePiece('p', side);
      o.traverse(x => { if (!mat && (x as T.Mesh).isMesh) mat = (x as T.Mesh).material as T.Material; });
    } else if (part === 'table') mat = this.table.material as T.Material;
    else if (part === 'frame') mat = this.frameMat ?? this.qTiles[0]?.userData.boardMat as T.Material;
    else mat = this.tileMat ? undefined : (this.qTiles[part === 'light' ? 1 : 0]?.material as T.Material[] | undefined)?.[2];
    const s = specOf(mat); if (this.tileMat && (part === 'light' || part === 'dark')) s.color = '#ffffff';
    return s;
  }
  /** Live retune while a slider moves. Returns true when the pieces were rebuilt (the caller re-syncs them). */
  tune(part: Part, spec: MatSpec | null, look: Look): boolean {
    if (spec && this.tileMat && (part === 'light' || part === 'dark')) {
      this.custom[part] = spec; tintTiles(this.tileMat, this.custom.light?.color ?? null, this.custom.dark?.color ?? null)
      this.lookCur = { ...look }; this.applied.board = look.board + '|' + JSON.stringify(this.custom.light ?? null) + JSON.stringify(this.custom.dark ?? null) + '|' + (look.frame ?? 'abg') + JSON.stringify(this.custom.frame ?? null)
      return false
    }
    const live = this.tunedMats.get(part);
    if (spec && live?.size) { this.custom[part] = spec; for (const m of live.values()) applySpec(m, spec); this.shadowDirty = true; return false; }
    this.setLook(look); return part === 'wp' || part === 'bp';
  }
  private quakes: { x: number; z: number; a: number; t0: number }[] = [];
  private buildQuakeTiles() {
    const ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0);
    const probe = (x: number, z: number) => { ray.set(new T.Vector3(x, 5, z), down); return ray.intersectObject(this.board, true)[0]; };
    const h0 = probe(-3.999, -3.999), hx = probe(3.999, -3.999), hz = probe(-3.999, 3.999);
    if (!h0?.uv || !hx?.uv || !hz?.uv) return;
    const top = h0.point.y, boardMat = (h0.object as T.Mesh).material as T.Material;
    const du = hx.uv.clone().sub(h0.uv).divideScalar(7.998), dv = hz.uv.clone().sub(h0.uv).divideScalar(7.998);
    const uvAt = (x: number, z: number) => h0.uv!.clone().addScaledVector(du, x + 3.999).addScaledVector(dv, z + 3.999);
    const side = new T.MeshStandardMaterial({ color: 0x15120f, roughness: .7 });
    for (let s2 = 0; s2 < 64; s2++) {
      const g = new T.BoxGeometry(1, .14, 1); g.translate(0, -.07, 0);
      const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
      // each tile samples the board's own UVs at its four corners (the board's UV layout is not one linear sheet)
      const corner = new Map<string, T.Vector2>()
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const h = probe(X(s2) + sx * .485, Z(s2) + sz * .485)
        corner.set(sx + ',' + sz, h?.uv ? h.uv.clone().addScaledVector(h.uv.clone().sub(probe(X(s2), Z(s2))?.uv ?? h.uv), .015 / .485) : uvAt(X(s2) + sx * .5, Z(s2) + sz * .5))
      }
      for (let i = 0; i < pos.count; i++) { const q = corner.get(Math.sign(pos.getX(i)) + ',' + Math.sign(pos.getZ(i)))!; uv.setXY(i, q.x, q.y); }
      const m = new T.Mesh(g, [side, side, boardMat, side, side, side]);
      m.position.set(X(s2), top + .0015, Z(s2)); m.visible = false; m.receiveShadow = true; m.userData.top = top + .0015;
      this.qTiles.push(m); this.scene.add(m);
    }
  }
  // ── collapse: rings of the board fall away ──
  private holes: T.Mesh[] = [];
  private fallen = 0;
  private holeMat?: T.MeshBasicMaterial;
  /** Show fallen rings as holes (instant; used by sync). */
  setFallen(n: number) {
    if (!this.qTiles.length) return;
    if (!this.holes.length) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 4, 32, 32, 46); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#0d0a08'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      this.holeMat = new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), toneMapped: false });
      for (let s2 = 0; s2 < 64; s2++) { const m = new T.Mesh(new T.PlaneGeometry(1, 1), this.holeMat); m.rotation.x = -Math.PI / 2; m.position.set(X(s2), (this.qTiles[0].userData.top as number) + .004, Z(s2)); m.visible = false; this.holes.push(m); this.scene.add(m); }
    }
    this.fallen = n;
    this.holes.forEach((m, i) => { m.visible = ringOf(i) < n; m.position.y = (this.qTiles[0].userData.top as number) + .004; });
    this.qTiles.forEach((m, i) => { if (ringOf(i) < n) m.visible = false; });
    this.shadowDirty = true;
  }
  /** Warn of the next ring: red chalk cracks along it (k = 0 clears). */
  warnCollapse(ring: number, k: number) {
    this.chalk.remove('warn');
    if (k <= 0 || ring > 2) return;
    this.chalk.layer = 'warn';
    const lo = ring - .5, hi = 7.5 - ring, w = (f: number, r: number): [number, number] => [-(f - 3.5), r - 3.5];
    const edge = (a: [number, number], b: [number, number]) => {
      const pts: [number, number][] = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([a[0] + (b[0] - a[0]) * t + (Math.random() - .5) * .14 * k, a[1] + (b[1] - a[1]) * t + (Math.random() - .5) * .14 * k]); }
      this.chalk.path(pts, { color: '#ff7a64', width: .03 + .025 * k, alpha: .5 + .4 * k, dur: 300 });
    };
    const inner = [w(lo + 1, lo + 1), w(hi - 1, lo + 1), w(hi - 1, hi - 1), w(lo + 1, hi - 1)];
    for (let i = 0; i < 4; i++) edge(inner[i], inner[(i + 1) % 4]);
    this.chalk.layer = '';
  }
  private async playCollapse(ring: number, gone: { id: string; sq: number }[]) {
    this.chalk.remove('warn');
    this.sound.fall(); this.flashScreen();
    // pieces on the ring go over the edge
    for (const g of gone) {
      const o = this.pieces.get(g.id); if (!o) continue;
      const dir = new T.Vector3(X(g.sq), 0, Z(g.sq)).normalize();
      this.fall(o, dir, .9);
    }
    // the tiles of the ring break away one after another around the board
    const ringSq = [...Array(64).keys()].filter(i => ringOf(i) === ring).sort((a, b) => Math.atan2(Z(a), X(a)) - Math.atan2(Z(b), X(b)));
    const t0 = performance.now(), D = this.reduced ? 200 : 1300;
    for (const i of ringSq) { const m = this.qTiles[i]; m.visible = true; m.userData.spin = (Math.random() - .5) * 2; }
    await this.tween(D, () => {
      const now = performance.now();
      ringSq.forEach((i, k) => {
        const m = this.qTiles[i], local = Math.max(0, (now - t0 - (k / ringSq.length) * D * .55) / (D * .45));
        m.position.y = (m.userData.top as number) - local * local * 4; m.rotation.x = local * m.userData.spin; m.rotation.z = -local * m.userData.spin * .7;
        if (local > .05 && this.holes[i]) this.holes[i].visible = true;
      });
    });
    for (const i of ringSq) { const m = this.qTiles[i]; m.visible = false; m.rotation.set(0, 0, 0); m.position.y = m.userData.top as number; }
    this.setFallen(ring + 1);
  }
  /** A circular wave on the floor from (x, z); strength ~ impulse. */
  quake(x: number, z: number, strength: number) {
    ripple(x, z, CLOCK.value);
    if (this.reduced || !this.qTiles.length || this.pyr.u > .01) return;
    this.quakes = [{ x, z, a: Math.min(.14, .05 + strength * .008), t0: performance.now() }]; // one wave at a time
  }
  private quakeWas = false;
  private updateQuake(now: number) {
    if (!this.quakes.length && !this.quakeWas) return false;
    // a single circular wave: one sine period (crest ahead, trough behind) travels outward at V squares/s;
    // outside that band the floor is exactly flat, so once the band has left the board every tile is back at rest
    const V = 8, W = 1.25, R = 11.5;
    this.quakes = this.quakes.filter(q => (now - q.t0) / 1000 * V < R + W);
    const live = this.quakes.length > 0, height = new Float32Array(64);
    for (const q of this.quakes) {
      const front = (now - q.t0) / 1000 * V;
      for (let s2 = 0; s2 < 64; s2++) {
        const r = Math.hypot(X(s2) - q.x, Z(s2) - q.z), x = (r - front) / W;
        if (x <= -1 || x >= 1) continue;
        height[s2] += q.a * Math.sin(Math.PI * x) * (1 / (1 + r * .18)); // crest ahead, trough behind, 0 at both ends
      }
    }
    this.qTiles.forEach((m, i) => { m.visible = (live || this.themed) && ringOf(i) >= this.fallen; m.position.y = (m.userData.top as number) + height[i]; });
    // pieces ride the tile under them (offset on the inner model, so playback can keep owning the group)
    for (const o of this.pieces.values()) {
      const inner = (o.userData.inner ?? o.children[0]) as T.Object3D | undefined; if (!inner) continue;
      inner.userData.seat ??= inner.position.y;
      const f = Math.round(3.5 - o.position.x), r = Math.round(o.position.z + 3.5);
      const h = live && f >= 0 && f < 8 && r >= 0 && r < 8 && Math.abs(o.position.y - this.surface) < .05 ? height[r * 8 + f] : 0;
      inner.position.y = (inner.userData.seat as number) + h;
    }
    const r = live || this.quakeWas; this.quakeWas = live;
    return r;
  }
  private fall(o: T.Object3D, dir: T.Vector3, speed: number) {
    this.squash.reset(o); // off the line: no more contraction or wobble on the way down
    const id = o.userData.id as string, kind = o.userData.kind as Kind;
    if (this.debris.ready && !this.reduced) {
      const d = dir.clone().setY(0).normalize(), top = new T.Box3().setFromObject(this.board).max.y;
      o.position.y = Math.max(o.position.y, top) + .02; o.scale.set(1, 1, 1);
      const sp = 2 + speed * 1.15;
      if (this.debris.throw(o, this.hull(o), new T.Vector3(d.x * sp, 1.6 + speed * .35, d.z * sp), MASS[kind] ?? 1)) {
        this.pieces.delete(id); this.wob.delete(id);
        this.sound.whistle();
        return;
      }
    }
    o.userData.noWobble = true;
    const v0 = dir.clone().normalize().multiplyScalar(1.2 + speed * 1.1), p0 = o.position.clone(), spin = (Math.random() - .5) * 6;
    const t0 = performance.now();
    this.sound.fall();
    this.anims.push({ update: now => {
      const t = (now - t0) / 1000;
      o.position.copy(p0).addScaledVector(v0, t); o.position.y = p0.y - 9 * t * t;
      o.rotation.x += dir.z * .06; o.rotation.z -= dir.x * .06; o.rotation.y += spin * .01;
      if (t > 1.6) { o.visible = false; return false; }
      return true;
    } });
  }
  private heatUp(sq: number, level: number) {
    let h = this.heat.get(sq);
    if (!h) {
      const mesh = new T.Mesh(new T.CircleGeometry(.48, 40), new T.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(X(sq), this.surface - .005, Z(sq)); this.scene.add(mesh);
      h = { mesh, level: 0 }; this.heat.set(sq, h);
    }
    h.level = Math.min(1.2, h.level + level);
  }
  /** Heat dissipates a little every move (kinetic energy → heat → room). */
  private cool() { for (const [s, h] of this.heat) { h.level *= .6; if (h.level < .05) { this.scene.remove(h.mesh); this.heat.delete(s); } } }

  /** The collision effect the look wears (effects.ts), with its sound. */
  private hit(at: T.Vector3, power: number, dir: T.Vector3) {
    if (this.reduced || !this.hitFx) return
    const h = this.skin.hit
    this.hitFx.play(h, at, power, dir)
    if (h === 'prism') this.sound.ping(1 + Math.random() * .1); else if (h === 'wave') this.sound.swell(); else if (h === 'bell') this.sound.chime(1.2, .04); else if (h === 'gold') this.sound.ping(.62); else if (h === 'pulsar') { this.sound.ping(1.9); this.sound.swell() }
  }
  /** Play the look's collision effect at a square (the shop's preview). */
  demoHit(sq: number, where?: T.Vector3, shake = true) { const at = where ? where.clone().setY(this.surface + .35) : new T.Vector3(X(sq), this.surface + .35, Z(sq)); this.flash(at, 9); this.hit(at, 9, new T.Vector3(1, 0, 0)); if (shake) this.quake(at.x, at.z, 8); this.sound.clack(5, 3) }
  private flash(p: T.Vector3, power: number) {
    this.flashLight.position.copy(p); this.flashLight.intensity = power * 6; this.flashLight.color.setHex(this.skin.spark);
    const t0 = performance.now();
    this.anims.push({ update: now => { const k = (now - t0) / 260; this.flashLight.intensity = power * 6 * Math.max(0, 1 - k); return k < 1; } });
  }
  private flashScreen() {
    if (this.reduced) return;
    const f = document.getElementById('flash'); if (!f) return;
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  }
  private railLight(on: boolean, line: number[]) {
    this.scene.remove(...this.scene.children.filter(o => o.userData.rail));
    if (!on) return;
    for (const s of line) {
      const m = new T.Mesh(new T.PlaneGeometry(.9, .9), new T.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: .13, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(X(s), this.surface + .004, Z(s)); m.userData.rail = true; this.scene.add(m);
      const hole = new T.Mesh(new T.CircleGeometry(.05, 12), new T.MeshBasicMaterial({ color: 0xd8f0ff, toneMapped: false }));
      hole.rotation.x = -Math.PI / 2; hole.position.set(X(s), this.surface + .006, Z(s)); hole.userData.rail = true; this.scene.add(hole);
    }
  }
  private railCam(at: T.Vector3, step: T.Vector3) {
    const axis = step.clone().setY(0).normalize();
    let side = new T.Vector3(-axis.z, 0, axis.x);
    if (side.dot(this.camera.position.clone().sub(at)) < 0) side.negate();
    this.camOverride = { pos: at.clone().addScaledVector(side, 9).add(new T.Vector3(0, 3.2, 0)), look: at.clone().setY(this.surface + .8), k: 0 };
  }

  /** Convex hull points of a piece model in its own frame (cached per kind/side). */
  private hull(o: T.Object3D): Float32Array {
    const key = o.userData.kind + o.userData.side;
    let h = this.hulls.get(key);
    if (h) return h;
    const probe = this.makePiece(o.userData.kind, o.userData.side); probe.updateMatrixWorld(true);
    const pts: number[] = [], v = new T.Vector3();
    probe.traverse(x => {
      const m = x as T.Mesh; if (!m.isMesh) return;
      const a = m.geometry.getAttribute('position'), stride = Math.max(1, Math.floor(a.count / 220));
      for (let i = 0; i < a.count; i += stride) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); pts.push(v.x, v.y, v.z); }
    });
    h = new Float32Array(pts); this.hulls.set(key, h); return h;
  }
  /** An impulse on a piece's lean: Δv along the line (squares/turn) → the top lags behind. */
  private kick(id: string, dir: T.Vector3, dv: number, mass: number) {
    const w = this.wobState(id); if (!w) return;
    const d = dir.clone().setY(0).normalize(), k = -dv * .55 * 3 / (mass + 2);
    w.wx += d.x * k; w.wz += d.z * k;
  }
  private wobState(id: string) {
    const o = this.pieces.get(id); if (!o) return null;
    let w = this.wob.get(id);
    if (!w) { w = { px: o.position.x, pz: o.position.z, vx: 0, vz: 0, tx: 0, tz: 0, wx: 0, wz: 0 }; this.wob.set(id, w); }
    return w;
  }
  private wobble(dtMs: number) {
    if (this.pyr.u > .01) return false;
    const dt = Math.min(.05, dtMs / 1000), ds = dt * this.warp;
    let live = false;
    for (const [id, o] of this.pieces) {
      if (o.userData.noWobble) continue;
      const w = this.wobState(id)!;
      const vx = (o.position.x - w.px) / dt, vz = (o.position.z - w.pz) / dt;
      w.px = o.position.x; w.pz = o.position.z;
      const m = MASS[o.userData.kind as Kind] ?? 3, g = .11 * 3 / (m + 2) / Math.max(.3, this.warp);
      w.wx -= Math.max(-6, Math.min(6, (vx - w.vx) * g)); w.wz -= Math.max(-6, Math.min(6, (vz - w.vz) * g));
      w.vx = vx; w.vz = vz;
      // damped spring about the base (≈2 Hz, ζ≈.18)
      w.wx += (-160 * w.tx - 4.6 * w.wx) * ds; w.wz += (-160 * w.tz - 4.6 * w.wz) * ds;
      w.tx = Math.max(-.2, Math.min(.2, w.tx + w.wx * ds)); w.tz = Math.max(-.2, Math.min(.2, w.tz + w.wz * ds));
      o.rotation.x = w.tz; o.rotation.z = -w.tx;
      if (Math.abs(w.tx) + Math.abs(w.tz) + Math.abs(w.wx) + Math.abs(w.wz) > 2e-3) live = true;
      else { w.tx = w.tz = w.wx = w.wz = 0; }
    }
    return live;
  }

  private tween(ms: number, f: (u: number) => void) {
    return new Promise<void>(res => {
      const t0 = performance.now();
      this.anims.push({ update: now => { const u = Math.min(1, (now - t0) / Math.max(1, ms)); f(u); if (u >= 1) { res(); return false; } return true; } });
    });
  }

  // ── input & camera ─────────────────────────────────────────────────────
  // ── title easter egg: flick the pieces (alkkagi) ──
  flickMode = false;
  onFlick: () => void = () => {};
  private aim: { obj: T.Object3D } | null = null;
  private planeAt(cx: number, cy: number) {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), this.camera);
    return { ray, p: ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -this.surface), new T.Vector3()) };
  }
  private grab(cx: number, cy: number): T.Object3D | null {
    if (!this.debris.ready) return null;
    const { ray } = this.planeAt(cx, cy), all = [...this.pieces.values(), ...this.debris.objects()];
    const hit = ray.intersectObjects(all, true)[0]; if (!hit) return null;
    let o: T.Object3D | null = hit.object; while (o && !all.includes(o)) o = o.parent;
    return o;
  }
  /** Every piece on the title board becomes a resting rigid body (once). */
  private physicalize(shrink = 1) {
    for (const [id, o] of [...this.pieces]) {
      o.updateMatrixWorld();
      let hull = this.hull(o);
      if (shrink !== 1) { hull = hull.slice(); for (let i = 0; i < hull.length; i += 3) { hull[i] *= shrink; hull[i + 2] *= shrink; } }
      if (this.debris.throw(o, hull, new T.Vector3(), MASS[o.userData.kind as Kind] ?? 3, false)) { this.pieces.delete(id); this.wob.delete(id); }
    }
  }
  // ── 알까기 as a rule: the same flick, turn by turn ──
  /** whose pieces may be picked up (null: anyone's, as on the title) */
  flickSide: Side | null = null;
  /** No more chess moves: every piece on the board becomes a resting body. */
  /** a 알까기 game is on: the bodies on the board are its pieces, not captured debris */
  flickGame = false;
  flickStart() { this.flickGame = true; this.debris.max = 40; this.physicalize(.9); } // a whole set stands close: a hair of room between neighbours
  /** Every body of the flicking game, and whether it is still on the board. */
  flickPieces() {
    return this.debris.objects().filter(o => o.userData.kind).map(o => ({
      obj: o, side: o.userData.side as Side, kind: o.userData.kind as Kind, x: o.position.x, z: o.position.z,
      on: Math.abs(o.position.x) < 4.05 && Math.abs(o.position.z) < 4.05 && o.position.y > this.surface - .3,
    }));
  }
  /** Flick a piece: `pull` is the drag (scene units, at most 4), as a player's hand would give it. */
  flickShoot(o: T.Object3D, pull: { x: number; z: number }) { const v = new T.Vector3(pull.x, 0, pull.z); this.debris.push(o, v.clone().multiplyScalar(4.2)); this.sound.clack(4, v.length()); }
  /** Resolves once everything has come to rest (or after `maxMs`). */
  flickSettle(maxMs = 8000) {
    // settled = nothing on (or at the edge of) the board has moved more than a hair over the last half second; a piece
    // rocking on its foot or one rolling away across the table does not hold the game up
    const t0 = performance.now(), snaps: { t: number; at: Map<T.Object3D, [number, number]> }[] = [];
    return new Promise<void>(res => {
      const check = () => {
        const now = performance.now(), at = new Map<T.Object3D, [number, number]>();
        for (const o of this.debris.objects()) if (Math.abs(o.position.x) < 4.6 && Math.abs(o.position.z) < 4.6 && o.position.y > this.surface - .6) at.set(o, [o.position.x, o.position.z]);
        snaps.push({ t: now, at }); while (snaps.length && now - snaps[0].t > 520) snaps.shift();
        const old = snaps[0], still = now - t0 > 700 && now - old.t > 400 && [...at].every(([o, [x, z]]) => { const p = old.at.get(o); return !!p && Math.hypot(x - p[0], z - p[1]) < .03; });
        if (still || now - t0 > maxMs) res(); else setTimeout(check, 100);
      };
      setTimeout(check, 200);
    });
  }
  /** Have all flicked pieces left the board? */
  boardEmpty() {
    return this.pieces.size === 0 && this.debris.objects().every(o => Math.abs(o.position.x) > 4.3 || Math.abs(o.position.z) > 4.3 || o.position.y < this.surface - .3);
  }
  private bindInput() {
    const c = this.renderer.domElement;
    c.addEventListener('contextmenu', e => e.preventDefault());
    for (const ev of ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const) window.addEventListener(ev, () => { this.lastInput = performance.now(); }, { passive: true });
    c.addEventListener('pointerdown', e => {
      if (this.pointerHook?.('down', this.hookRay(e), e)) { c.setPointerCapture(e.pointerId); return; }
      if (this.flickMode && e.button === 0) { const o = this.grab(e.clientX, e.clientY); if (o && (!this.flickSide || (o.userData.side === this.flickSide && Math.abs(o.position.x) < 4.05 && Math.abs(o.position.z) < 4.05 && o.position.y > this.surface - .3))) { this.aim = { obj: o }; c.setPointerCapture(e.pointerId); return; } }
      this.drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button }; c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', e => {
      if (this.pointerHook?.('move', this.hookRay(e), e)) return;
      if (this.aim) {
        const { p } = this.planeAt(e.clientX, e.clientY), o = this.aim.obj; if (!p) return;
        const pull = new T.Vector3(o.position.x - p.x, 0, o.position.z - p.z); if (pull.length() > 4) pull.setLength(4);
        this.chalk.remove('flick'); this.chalk.layer = 'flick';
        this.chalk.path([[o.position.x, o.position.z], [o.position.x - pull.x, o.position.z - pull.z]], { dur: 0, alpha: .5, dash: .1 });
        this.chalk.arrow([o.position.x, o.position.z], [o.position.x + pull.x, o.position.z + pull.z], { dur: 0, alpha: .9, color: '#ffc98a' });
        this.chalk.layer = ''; this.aim = { obj: o }; (this.aim as unknown as { pull: T.Vector3 }).pull = pull;
        return;
      }
      const d = this.drag;
      if (d && !this.camLocked && (d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5)) {
        d.moved = true; this.yaw -= e.movementX * .005;
        if (!this.spectate) { this.pitch = Math.min(1.35, Math.max(.22, this.pitch + e.movementY * .004)); return; }
        // 관람: dragging up past the horizon tilts the view up to the sky
        const dy = e.movementY * .004, tg = this.spec;
        if (dy < 0 && this.pitch <= .04) tg.tiltGoal = Math.min(1.25, tg.tiltGoal - dy * 1.4);
        else if (dy > 0 && tg.tiltGoal > 0) tg.tiltGoal = Math.max(0, tg.tiltGoal - dy * 1.4);
        else this.pitch = Math.min(1.45, Math.max(.03, this.pitch + dy));
        return;
      }
      c.style.cursor = this.overLamp(e.clientX, e.clientY) || this.overPhone(e.clientX, e.clientY) ? 'pointer' : '';
      const s = this.pick(e.clientX, e.clientY);
      if (s !== this.hoverSq) { this.hoverSq = s; this.onHover(s); }
    });
    c.addEventListener('pointerup', e => {
      if (this.pointerHook?.('up', this.hookRay(e), e)) return;
      if (this.aim) {
        const pull = (this.aim as unknown as { pull?: T.Vector3 }).pull, o = this.aim.obj; this.aim = null; this.chalk.remove('flick');
        if (pull && pull.length() > .25) { this.physicalize(); this.debris.push(o, pull.clone().multiplyScalar(4.2)); this.sound.clack(4, pull.length()); this.onFlick(); }
        return;
      }
      const d = this.drag; this.drag = undefined; if (!d || d.moved) return;
      if (d.button === 0 && this.overLamp(e.clientX, e.clientY)) { this.setMood(!this.mood.goal); return; }
      if (d.button === 0 && this.overPhone(e.clientX, e.clientY)) { this.onPhone(); return; }
      if (this.spectate) return; // looking around, not playing
      this.onSquare(this.pick(e.clientX, e.clientY), d.button);
    });
    c.addEventListener('pointerleave', () => { this.hoverSq = -1; this.onHover(-1); });
    c.addEventListener('wheel', e => { e.preventDefault(); if (this.camLocked) return; this.dist = this.spectate ? Math.min(170, Math.max(8, this.dist * Math.exp(Math.sign(e.deltaY) * .1))) : Math.min(32, Math.max(11, this.dist * Math.exp(Math.sign(e.deltaY) * .07))); }, { passive: false });
  }
  /** the telephone on the table (it rings through to the developer's line) */
  phone: T.Object3D | null = null;
  /** the mill engine (runs every frame: idling, or driving while the lift runs) */
  steam: SteamEngine | null = null;
  onPhone: () => void = () => {};
  private overPhone(x: number, y: number) {
    if (this.world !== 'lab' || !this.phone || !this.phone.visible) return false;
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera);
    return ray.intersectObject(this.phone, true).length > 0;
  }
  private overLamp(x: number, y: number) {
    if (this.world !== 'lab' || !this.lampHit) return false;
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera);
    return ray.intersectObject(this.lampHit, false).length > 0;
  }
  get moody() { return this.mood.goal === 1; }
  /** Lamp mode: a real change of light (colour, cone, fill, environment, exposure, fog), not a screen filter. */
  setMood(on: boolean, silent = false) {
    if (on === this.moody) return;
    this.mood.goal = on ? 1 : 0; this.mood.nextFlick = performance.now() + 4000 + Math.random() * 9000;
    if (!silent) { this.sound.clack(1, .4); this.onLamp(on); }
  }
  private applyMood(now: number, dt: number) {
    const m = this.mood;
    if (this.world !== 'lab') { if (m.goal) { m.goal = 0; this.onLamp(false); } m.u = 0; m.applied = -1; return; }
    m.u = this.reduced ? m.goal : T.MathUtils.damp(m.u, m.goal, 3.2, dt / 1000);
    if (Math.abs(m.u - m.goal) < .002) m.u = m.goal;
    // a rare, short flicker of the old filament (only in the low light)
    let f = 1;
    if (m.goal && !this.reduced) {
      if (now > m.nextFlick) { m.flick = now; m.nextFlick = now + 7000 + Math.random() * 16000; }
      const t = now - m.flick;
      if (t < 420) f = .35 + .65 * Math.abs(Math.sin(t * .09 + Math.sin(t * .23) * 2)) * (t > 300 ? 1 : .8 + .2 * Math.random());
    }
    const u = m.u, key = u + (f < 1 ? 10 : 0);
    if (key === m.applied) return;
    m.applied = key;
    const warm = new T.Color(0xff7a2e);
    this.spot.color.copy(this.lampColor).lerp(warm, .45 * u);
    this.spot.angle = .62 - .16 * u; this.spot.penumbra = .75 - .6 * u; // a hard-edged pool on the board
    this.spot.intensity = (this.lampOn ? this.keyI : 0) * (1 + .9 * u) * f;
    this.rim.intensity = .55 * (1 - u);
    this.fill.intensity = .25 * (1 - .97 * u);
    this.scene.environmentIntensity = .22 * (1 - .96 * u);
    this.renderer.toneMappingExposure = 1 - .04 * u;
    if (this.scene.fog instanceof T.FogExp2) this.scene.fog.density = .012 + .03 * u;
    this.cone.material.uniforms.tint.value.copy(this.spot.color).multiplyScalar(1 + .6 * u);
    (this.dust.material as T.PointsMaterial).opacity = .55 + .3 * u;
    this.shadowDirty = true;
  }
  /** The side of the table the player sits on (0 = White's side, π = Black's). */
  homeYaw = 0;
  /** No close-ups: collisions play out from the seat (the ending). */
  calm = false;
  resetCamera() { this.yaw = this.homeYaw; this.pitch = .9; this.dist = 21.5; this.aimY = 0; }
  /** Lowest camera pitch the current world allows (the ship's deckhouses stand around the board). */
  camFloor = 0;
  camFar = Infinity;
  /** The title screen keeps a composed shot; a secret key frees it. */
  camLocked = false;
  pick(cx: number, cy: number) {
    if (this.pyr.u > .02) return -1;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), this.camera);
    const p = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -this.surface), new T.Vector3());
    if (!p) return -1;
    const f = Math.round(3.5 - p.x), rk = Math.round(p.z + 3.5);
    return f >= 0 && f < 8 && rk >= 0 && rk < 8 && Math.abs(p.x) < 4 && Math.abs(p.z) < 4 ? rk * 8 + f : -1;
  }
  project(sq: number) {
    const v = new T.Vector3(X(sq), this.surface, Z(sq)).project(this.camera), r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }
  setHover(sq: number) { this.hoverMesh.visible = sq >= 0; if (sq >= 0) this.hoverMesh.position.set(X(sq), this.surface + .003, Z(sq)); }
  private resize() {
    this.size = { w: Math.max(1, this.host.clientWidth), h: Math.max(1, this.host.clientHeight) };
    this.renderer.setPixelRatio(this.dprCap);
    this.renderer.setSize(this.size.w, this.size.h, false); if (this.world !== 'lab') this.worlds?.get(this.world)?.resize?.(this.size.w, this.size.h);
    this.camera.aspect = this.size.w / this.size.h; this.camera.updateProjectionMatrix();
  }
  lampFlicker(on: boolean) { this.lampOn = on; this.mood.applied = -1; if (this.spot) this.spot.intensity = on ? this.keyI : 0; }
  private boardTop = 0;
  /** Move the board to another place. The swap itself is instant; the UI covers it with a fade. */
  setWorld(id: WorldId) {
    if (!this.spot || id === this.world) return;
    const box = new T.Box3().setFromObject(this.board); this.boardTop = box.min.y;
    if (this.world !== 'lab') this.worlds.get(this.world)?.leave?.(this.renderer);
    for (const [k, w] of this.worlds) w.group.visible = k === id;
    this.lab.visible = id === 'lab';
    this.mood.applied = -1;
    // open-air worlds have no table under the board: whatever leaves the edge falls out of the world
    this.debris.setGround(id === 'lab' ? 40 : this.ensureWorld(id).floor ?? 0);
    this.world = id; this.camFloor = id === 'lab' ? 0 : this.ensureWorld(id).minPitch ?? 0; this.camFar = id === 'lab' ? Infinity : this.ensureWorld(id).maxDist ?? Infinity;
    if (id === 'lab') {
      this.ground = this.floor;
      this.spot.position.set(0, 9.2, 0); this.spot.angle = .62; this.spot.penumbra = .75; this.spot.color.copy(this.lampColor);
      this.keyI = 220; this.rim.color.set(0x8fb6ff); this.rim.intensity = .55; this.rim.position.set(-6, 3.5, 9);
      this.fill.color.set(0x2a3550); this.fill.groundColor.set(0x0b0806); this.fill.intensity = .25;
      this.scene.fog = new T.FogExp2(0x05060a, .012); this.renderer.toneMappingExposure = 1; this.renderer.setClearColor(0x05060a);
      this.scene.environmentIntensity = .22;
    } else {
      const w = this.ensureWorld(id);
      w.group.visible = true; this.ground = w.ground;
      const L = w.light;
      this.spot.position.set(...L.keyPos); this.spot.angle = L.keyAngle; this.spot.penumbra = L.penumbra; this.spot.color.set(L.key); this.keyI = L.keyI;
      this.rim.color.set(L.rim); this.rim.intensity = L.rimI; this.rim.position.set(...L.rimPos);
      this.fill.color.set(L.sky); this.fill.groundColor.set(L.gnd); this.fill.intensity = L.hemiI;
      this.scene.fog = L.fogD > 0 ? new T.FogExp2(L.fog, L.fogD) : null; this.renderer.toneMappingExposure = L.exposure; this.renderer.setClearColor(L.bg);
      this.scene.environmentIntensity = L.env;
    }
    this.spot.intensity = this.lampOn ? this.keyI : 0;
    this.shadowDirty = true;
    if (id !== 'lab') { const w = this.worlds.get(id)!; w.enter?.(this.renderer); w.resize?.(this.size.w, this.size.h); }
  }
  private ensureWorld(id: Exclude<WorldId, 'lab'>): Built {
    let w = this.worlds.get(id);
    if (!w) {
      this.boardTop = new T.Box3().setFromObject(this.board).min.y;
      w = buildWorld(id, this.boardTop); w.group.visible = false; this.worlds.set(id, w); this.scene.add(w.group); w.setQuality?.(this.quality);
    }
    return w;
  }
  /** Switch a world's look (the theatre's curtain: 0 closed, 1 up). */
  worldVariant(id: WorldId, v: number) { if (id !== 'lab') this.worlds.get(id)?.variant?.(v); }
  /** Does entering this world need a loading screen (assets or pipelines not ready yet)? */
  needsPrepare(id: WorldId) { if (id === 'lab') return false; const w = this.worlds.get(id); return !w || (!!w.prepare && !w.group.userData.prepared); }
  /** Load a world's heavy assets before it is shown. */
  async prepareWorld(id: WorldId, progress: (f: number) => void) {
    if (id === 'lab') return;
    const w = this.ensureWorld(id);
    if (w.prepare && !w.group.userData.prepared) { await w.prepare(this.renderer, this.scene, this.camera, progress); w.group.userData.prepared = true; }
    progress(1);
  }
  /** Establishing shot: start level with the horizon (the sky of the new place), then tilt down onto the board. */
  /**
   * The sea's arrival: the camera starts far astern and high, the whole ship against the sunset, sweeps in along a
   * curve over the rigging and comes down into the player's seat (the world's own distance limit would otherwise keep
   * the ship out of sight). Resolves when the seat is reached, so the pieces drop in after it.
   */
  async flyIn(ms = 7400) {
    if (this.reduced) return;
    const yaw = this.homeYaw, p = .9, d = 21.5, s = Math.sign(Math.cos(yaw)) || 1;
    const seat = new T.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p)).multiplyScalar(d);
    const path = new T.CatmullRomCurve3([new T.Vector3(120, 62, -250 * s), new T.Vector3(70, 36, -120 * s), new T.Vector3(22, 22, -46 * s), seat.clone()], false, 'centripetal');
    const look = new T.CatmullRomCurve3([new T.Vector3(0, 9, 10 * s), new T.Vector3(0, 6, 4 * s), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 0)]);
    this.yaw = yaw; this.pitch = p; this.dist = d; this.aimX = 0; this.aimY = 0; this.aimZ = 0;
    this.camOverride = { pos: path.getPoint(0), look: look.getPoint(0), k: 1 };
    this.camera.position.copy(path.getPoint(0)); this.look.copy(look.getPoint(0));
    await this.tween(ms, u => {
      const e = u < .5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2; // ease in and out: a slow start, a long glide, a soft landing
      if (!this.camOverride) return;
      this.camOverride.pos.copy(path.getPoint(e)); this.camOverride.look.copy(look.getPoint(e)); this.camOverride.k = 1;
    });
    this.camOverride = null;
  }
  establish(ms = 2600) {
    if (this.reduced) return;
    const p1 = .9, d1 = 21.5;
    this.pitch = .02; this.dist = 30; this.yaw = this.homeYaw;
    this.camera.position.set(0, this.surface + 2, -30); this.look.set(0, 2, 20);
    void this.tween(ms, u => { const k = u < .25 ? 0 : (u - .25) / .75, e = k * k * (3 - 2 * k); this.pitch = .02 + (p1 - .02) * e; this.dist = 30 + (d1 - 30) * e; });
  }
  /** Colour temperature of the lamp (the problem book cools the room as difficulty rises). */
  setLamp(k: number) {
    this.lampColor = k <= 2800 ? new T.Color(0xffc98a) : kelvin(k); this.mood.applied = -1;
    if (!this.spot || this.world !== 'lab') return;
    this.spot.color.copy(this.lampColor);
    this.cone.material.uniforms.tint.value.copy(this.lampColor);
    (this.dust.material as T.PointsMaterial).color.copy(this.lampColor).lerp(new T.Color(0xffffff), .25);
    this.shadowDirty = true;
  }
  /** Apply a quality preset. 'ultra' additionally needs the high-poly set (loaded at boot). */
  setQuality(q: Quality) {
    this.quality = q;
    const dev = Math.min(devicePixelRatio || 1, 2);
    const cfg = { auto: [dev, .5, 2048], ultra: [dev, .5, 2048], high: [dev, .5, 2048], mid: [Math.min(dev, 1.25), .25, 1024], low: [1, .25, 1024] }[q];
    this.dprCap = cfg[0]; this.renderer.transmissionResolutionScale = cfg[1];
    if (this.spot && this.spot.shadow.mapSize.x !== cfg[2]) { this.spot.shadow.mapSize.set(cfg[2], cfg[2]); this.spot.shadow.map?.dispose(); this.spot.shadow.map = null; }
    this.perf.level = 0; this.perf.steps = []; this.perfWindow.length = 0; this.shadowDirty = true;
    for (const w of this.worlds?.values() ?? []) w.setQuality?.(q);
    document.body.classList.toggle('q-low', q === 'low');
    this.resize();
  }
  /** Capture the current view as a small JPEG data URL (codex plates, problem thumbnails). */
  /** A still from a chosen eye (the shop's thumbnails are photographed in the game itself; dev only). */
  still(eye: T.Vector3, target: T.Vector3, w: number, h: number, fov = 30): string {
    const cam = this.camera as T.PerspectiveCamera, was = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, aspect: cam.aspect }
    const size = this.renderer.getSize(new T.Vector2())
    cam.position.copy(eye); cam.lookAt(target); cam.fov = fov; cam.aspect = size.x / size.y; cam.updateProjectionMatrix()
    const url = this.snapshot(w, h, 'image/webp')
    cam.position.copy(was.p); cam.quaternion.copy(was.q); cam.fov = was.fov; cam.aspect = was.aspect; cam.updateProjectionMatrix()
    return url
  }
  /** world position of a square at the board's surface (for stills) */
  squareAt(sq: number) { return new T.Vector3(X(sq), this.surface, Z(sq)) }
  snapshot(w = 320, h = 180, type = 'image/jpeg'): string {
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const sw = src.width, sh = src.height, k = Math.max(w / sw, h / sh), dw = w / k, dh = h / k;
    cv.getContext('2d')!.drawImage(src, (sw - dw) / 2, (sh - dh) / 2, dw, dh, 0, 0, w, h);
    try { return cv.toDataURL(type, type === 'image/webp' ? .8 : .72); } catch { return ''; }
  }

  /** Per-frame work of other parts (the record player): return true while something moves. */
  readonly tickers = new Set<(dt: number) => boolean>();
  /** squash and stretch of the pieces at a blow (visual only; see squash.ts) */
  private readonly squash = new Squash();
  private readonly squashTick = this.tickers.add(dt => { this.squash.warp = this.warp; return this.squash.update(dt); });
  /** formulas in the air (formulae.ts): the physics behind a blow, as an effect apart from the chalk */
  private airFx: Formulae | null = null;
  /** shown with the aiming chalk (A) */
  airOn = true;
  get air() {
    if (!this.airFx) { this.airFx = new Formulae(this.camera, this.surface); this.scene.add(this.airFx.group); }
    this.airFx.on = this.airOn; this.airFx.reduced = this.reduced;
    return this.airFx;
  }
  private readonly airTick = this.tickers.add(dt => this.airFx ? this.airFx.update(dt) : false);
  /** The run-up of a previewed blow, computed in the air beside the mover: β, γ, p (the engine's own numbers). */
  airPreview(pos: Pos, m: Move, mode: Mode, newton = false) {
    let r: ReturnType<typeof make>; try { r = make(pos, m, mode, { newton }); } catch { return; }
    const cl = r.out.clash, at = new T.Vector3(X(m.from), this.surface, Z(m.from)), air = this.air;
    air.release('pre');
    if (!cl) return;
    air.pieces = pos.board.flatMap((q, s) => q ? [[X(s), Z(s)] as [number, number]] : []);
    const v = cl.speed, mass = MASS[m.kind], b = v / C, g = newton ? 1 : gamma(v), p = g * mass * v;
    const hit = cl.sim.contacts[0]?.s ?? cl.sim.tracks.find(t => t.id === cl.attacker)!.keys[0].s, line = cl.line;
    const sx = X(line[0]) + (X(line[1] ?? line[0]) - X(line[0])) * hit, sz = Z(line[0]) + (Z(line[1] ?? line[0]) - Z(line[0])) * hit;
    air.avoid = [X(m.from), Z(m.from), sx, sz];
    if (newton) { air.emit(at, 'p = mv = ' + fmt(p, 1), { life: 2400, tag: 'pre' }); return; }
    air.emit(at, 'β = v/c = ' + fmt(b), { life: 2600, tag: 'pre' });
    air.emit(at, 'γ = 1/√(1−β²) = ' + fmt(g), { delay: 240, life: 2600, tag: 'pre' });
    air.emit(at, 'p = γmv = ' + fmt(p, 1), { delay: 480, life: 2800, hue: '#ffd59a', tag: 'pre' });
  }
  /** Lets another part (the record player) take pointer events first; return true to consume one. */
  pointerHook: ((type: 'down' | 'move' | 'up', ray: T.Raycaster, e: PointerEvent) => boolean) | null = null;
  /**
   * Upload an object's textures and compile its shader programs now, parked out of sight, so its first frame on screen
   * does not stall for seconds (the record players, the machine hall). Also warms whatever hidden group is passed.
   */
  async warm(o: T.Object3D | null, ...hidden: T.Object3D[]) {
    // parked on the board, inside the lamp's shadow frustum, and drawn only into a small target off screen
    const parked = new T.Group(); parked.position.set(0, this.surface + .4, 0);
    if (o) { parked.add(o); this.scene.add(parked); }
    const was = hidden.map(h => h.visible); hidden.forEach(h => { h.visible = true; });
    try { await this.renderer.compileAsync(this.scene, this.camera); } catch { /* compiled on first draw instead */ }
    // compileAsync makes the on-screen programs only. A glass piece on the board makes every frame draw the scene a
    // second time into a linear target (transmission), and the shadow map needs depth programs: one real draw into a
    // linear target, shadows on, makes those variants too (they were the stall when the listening room first opened)
    this.offscreen(parked, ...hidden);
    const tex = new Set<T.Texture>();
    for (const root of [o, ...hidden]) root?.traverse(m => {
      const mesh = m as T.Mesh; if (!mesh.isMesh) return;
      for (const mt of [mesh.material].flat() as unknown as Record<string, unknown>[]) for (const v of Object.values(mt)) if (v instanceof T.Texture) tex.add(v);
    });
    for (const t of tex) this.renderer.initTexture(t);
    hidden.forEach((h, i) => { h.visible = was[i]; });
    if (o) { parked.remove(o); this.scene.remove(parked); }
    this.shadowDirty = true;
  }
  private warmTarget: T.WebGLRenderTarget | null = null;
  /** One draw of the scene into a small linear target with the shadow map updated, nothing culled under `roots`. */
  private offscreen(...roots: T.Object3D[]) {
    const culled: [T.Object3D, boolean][] = [];
    for (const r of roots) r.traverse(m => { culled.push([m, m.frustumCulled]); m.frustumCulled = false; });
    const rt = this.warmTarget ??= new T.WebGLRenderTarget(64, 64, { type: T.HalfFloatType });
    const prev = this.renderer.getRenderTarget();
    this.renderer.shadowMap.needsUpdate = true;
    try { this.renderer.setRenderTarget(rt); this.renderer.render(this.scene, this.camera); } finally { this.renderer.setRenderTarget(prev); }
    for (const [m, c] of culled) m.frustumCulled = c;
  }
  /**
   * The crumble's programs, made before they are needed: each kind of piece in both colours with its material cut by a
   * clipping plane, and the dust itself. (Opening the listening room crumbles the whole set at once.)
   */
  prewarmEffects() {
    if (!this.set) return;
    const g = new T.Group(); g.position.set(0, this.surface, 0);
    const plane = new T.Plane(new T.Vector3(0, -1, 0), this.surface + 1);
    this.renderer.localClippingEnabled = true;
    const made: T.Material[] = [];
    for (const side of ['w', 'b'] as Side[]) for (const k of ['k', 'q', 'r', 'b', 'n', 'p'] as Kind[]) {
      const o = this.makePiece(k, side);
      o.traverse(m => { const mm = m as T.Mesh; if (mm.isMesh) { const c = cloneMaterial(mm.material as T.Material, '-cut'); c.clippingPlanes = [plane]; made.push(c); mm.material = c; mm.castShadow = false; } });
      g.add(o);
    }
    const dust = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([0, 0, 0], 3)).setAttribute('seed', new T.Float32BufferAttribute([0, 0, 0, 0], 4)), this.dustMaterial(true, 0));
    g.add(dust); this.scene.add(g);
    try { this.offscreen(g); } finally { this.scene.remove(g); for (const m of made) m.dispose(); dust.geometry.dispose(); (dust.material as T.Material).dispose(); }
  }
  private hookRay(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    return ray;
  }
  // ── the clockwork lift (청음실) ─────────────────────────────────────────
  lift!: Lift;
  private rulers: T.Object3D[] = [];
  private riding: T.Object3D[] = [];
  /** Put the board and its pieces on the platform (or take them off again, back into the room). */
  ride(on: boolean) {
    if (on) {
      this.riding = [this.board, ...this.pieces.values(), this.chalk.mesh, this.coords, ...this.rulers];
      for (const o of this.riding) { o.userData.home = o.parent; this.lift.carrier.attach(o); }
    } else { for (const o of this.riding) (o.userData.home as T.Object3D ?? this.scene).attach(o); this.riding = []; }
  }
  /** Show or hide what rides on the platform (it is swapped down in the dark of the shaft). */
  /** The engraved files and ranks on the frame (꾸미기 can hide them; the lift's own hiding is separate). */
  showCoords(on: boolean) { for (const c of this.coords.children) c.visible = on; }
  riders(visible: boolean) { for (const o of this.riding) o.visible = visible; }
  /** Drive the platform to a height over `ms`, with a motor's start and a brake's stop; resolves when it locks. */
  liftTo(h: number, ms: number, onStep?: (speed: number) => void): Promise<void> {
    const h0 = this.lift.h, d = h - h0;
    if (!d) return Promise.resolve();
    // velocity: a quarter of the time to spin up, a third to brake (s-curves), cruise between
    const a = .25, b = .33, area = 1 - (a + b) / 2;
    const pos = (u: number) => {
      if (u < a) return (u * u / (2 * a)) / area;
      if (u < 1 - b) return (a / 2 + (u - a)) / area;
      const v = 1 - u; return (1 - v * v / (2 * b) / area);
    };
    return new Promise(res => {
      const t0 = performance.now();
      const step = () => {
        const u = Math.min(1, (performance.now() - t0) / ms), p = pos(u);
        const before = this.lift.h; this.lift.set(h0 + d * p); this.shadowDirty = true;
        onStep?.(Math.abs(this.lift.h - before));
        if (u < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }
  /** Stop drawing (the record shelf covers the screen with its own deck). */
  paused = false;
  private loop(now: number) {
    requestAnimationFrame(t => this.loop(t));
    if (this.paused) { this.last = now; return; }
    const dt = Math.min(60, now - this.last); this.last = now;
    const facing = Math.cos(this.homeYaw) < 0 ? 'b' : 'w'; if (facing !== this.coordSide) { this.coordDraw(facing); if (this.chalk) this.chalk.seat = facing; this.wallSeat(facing); }
    this.anims = this.anims.filter(a => a.update(now));
    const physics = this.debris.step(dt), rocking = this.wobble(dt), quaking = this.updateQuake(now), dropping = this.updateDrops(now), crumbling = this.updateDust(now);
    this.worldClock += dt / 1000 * this.worldSpeed;
    CLOCK.value = now / 1000;
    const flame = this.props.children[0]?.userData.flame as T.ShaderMaterial | undefined; if (flame) flame.uniforms.uTime.value = CLOCK.value;
    this.aura?.update(this.pieces.values(), this.surface);
    const fxLive = !!this.hitFx?.update(now);
    if (this.world !== 'lab') this.worlds.get(this.world)?.update(this.worldClock, this.renderer);
    if (physics || rocking || quaking || dropping) this.shadowDirty = true;
    // camera: player seat with slow breathing, or the collision rail
    const goal = this.pyr.on ? 1 : 0;
    this.pyr.u = this.reduced ? goal : T.MathUtils.damp(this.pyr.u, goal, 5, dt / 1000);
    if (Math.abs(this.pyr.u - goal) < .002) this.pyr.u = goal;
    const u = this.pyr.u;
    if (this.tiles && (u > 0 || this.pyr.was) && (u !== this.pyr.lastU || this.pyr.dirty)) {
      this.updatePyramid(u); this.pyr.was = u > 0; this.pyr.lastU = u; this.pyr.dirty = false; this.shadowDirty = true;
    }
    if (this.spot) this.applyMood(now, dt);
    const breathe = this.reduced ? 0 : Math.sin(now / 4200) * .004;
    const sp = this.spectate;
    this.spec.tilt += (this.spec.tiltGoal - this.spec.tilt) * Math.min(1, dt / 160);
    const yaw = this.yaw + breathe + .62 * u, pitch = sp ? this.pitch : Math.max(this.camFloor, this.pitch - .45 * u), dist = sp ? this.dist : Math.min(this.camFar, this.dist) * (1 + .1 * u);
    const seat = this.tmpA.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist);
    this.aimXNow += (this.aimX - this.aimXNow) * Math.min(1, dt / 220);
    const aim = this.tmpB.set(this.aimXNow * (1 - u), this.aimY * (1 - u) - 1.5 * u + this.spec.tilt * dist * .9, this.aimZ * (1 - u) + .2 * u);
    if (this.camOverride) {
      this.camOverride.k = Math.min(1, this.camOverride.k + dt / 380);
      const k = ease(this.camOverride.k);
      this.camera.position.lerpVectors(seat, this.camOverride.pos, k);
      this.look.lerpVectors(aim, this.camOverride.look, k);
    } else {
      this.camera.position.lerp(seat, this.reduced ? 1 : .12);
      this.look.lerp(aim, this.reduced ? 1 : .08);
    }
    this.camera.lookAt(this.look);
    // dust drifts in the lamp light; heat glows and fades
    if (this.dust) { this.dust.rotation.y += dt * .00003; (this.dust.material as T.PointsMaterial).opacity = .45 + .1 * Math.sin(now / 900); }
    // the heat of a stomp leaves the square in about two seconds (it used to wait for the next move, and stayed)
    // (the engine stands outside the lamp's shadow frustum: its motion never needs the shadow map redrawn)
    if (this.steam && this.world === 'lab') { const lifting = this.lift?.h < -.001; this.steam.update(dt / 1000, lifting ? 7.5 : 1.6); }
    for (const [sq, h] of this.heat) {
      h.level -= dt / 2200;
      if (h.level <= 0) { this.scene.remove(h.mesh); this.heat.delete(sq); continue; }
      (h.mesh.material as T.MeshBasicMaterial).opacity = Math.min(1, h.level) * (.55 + .08 * Math.sin(now / 120));
    }
    for (const g of this.ghosts.children) g.visible = true;
    this.chalk?.update(dt);
    for (const [id, st] of this.stale) {
      const m = this.pieces.get(id); if (!m) continue;
      const v = this.tmpC.copy(m.position).add(LABEL_OFFSET).project(this.camera); // at the front edge of the base
      st.label.style.transform = `translate(${(v.x + 1) / 2 * this.size.w}px,${(1 - v.y) / 2 * this.size.h}px)`;
      st.label.style.opacity = String(Math.max(0, 1 - this.pyr.u * 3)); // depth says it in the pyramid
    }
    // ── pacing: full rate while anything moves, half rate when the room is still ──
    let ticking = false;
    for (const f of this.tickers) ticking = f(dt / 1000) || ticking;
    if (ticking) this.shadowDirty = true;
    const moving = this.heat.size > 0 || ticking || this.anims.length > 0 || physics || rocking || quaking || dropping || crumbling || sp || this.camOverride !== null || this.chalk?.busy || u !== goal
      || this.camera.position.distanceToSquared(seat) > 1e-4 || now - this.lastInput < 1500 || fxLive;
    this.frame++;
    if (this.shadowDirty || this.anims.length) { this.renderer.shadowMap.needsUpdate = true; this.shadowDirty = false; }
    if (!moving && this.settled && this.frame % 2) return;
    this.settled = !moving;
    const t0 = performance.now();
    const W = this.world !== 'lab' ? this.worlds.get(this.world) : undefined;
    if (W?.render) W.render(this.renderer, this.scene, this.camera); else this.renderer.render(this.scene, this.camera);
    this.govern(now, performance.now() - t0, moving);
  }

  /**
   * Quality governor — the last resort. It does nothing while frames are fast enough.
   * Only when the frame interval stays above ~33 ms (below 30 fps) for 3 s of active
   * rendering does it step quality down, cheapest visual loss first.
   */
  private govern(now: number, cpuMs: number, moving: boolean) {
    const w = this.perfWindow;
    w.push(now);
    while (w.length && now - w[0] > 3000) w.shift();
    if (w.length > 2) { const span = (w[w.length - 1] - w[0]) / (w.length - 1); this.perf.ms = span; this.perf.fps = 1000 / span; }
    if (this.perfEl) this.perfEl.textContent = `${this.perf.fps.toFixed(0)} fps / ${this.perf.ms.toFixed(1)} ms/frame / render ${cpuMs.toFixed(1)} ms cpu / `
      + `${this.renderer.info.render.calls} calls / ${(this.renderer.info.render.triangles / 1000).toFixed(0)}k tris / dpr ${this.renderer.getPixelRatio()} / level ${this.perf.level}${this.perf.steps.length ? ' (' + this.perf.steps.join(', ') + ')' : ''}`;
    // ≥30 frames in the window: a genuinely slow machine (≥10 fps), not a throttled background tab
    if (this.quality !== 'auto' || !moving || w.length < 30 || this.perf.ms < 33 || document.hidden) return;
    const steps: [string, () => void][] = [
      ['dpr 1.5', () => { this.dprCap = Math.min(this.dprCap, 1.5); this.resize(); }],
      ['glass ¼', () => { this.renderer.transmissionResolutionScale = .25; }],
      ['dpr 1.25', () => { this.dprCap = Math.min(this.dprCap, 1.25); this.resize(); }],
      ['shadow 1024', () => { this.spot.shadow.mapSize.set(1024, 1024); this.spot.shadow.map?.dispose(); this.spot.shadow.map = null; this.shadowDirty = true; }],
      ['dpr 1', () => { this.dprCap = 1; this.resize(); }],
    ];
    if (this.perf.level >= steps.length) return;
    const [name, apply] = steps[this.perf.level++];
    apply(); this.perf.steps.push(name); w.length = 0;
  }
  /** ?perf overlay. */
  /** FPS line at the bottom of the screen (settings → FPS 표시). */
  showPerf(on = true) {
    if (on && !this.perfEl) { this.perfEl = document.createElement('div'); this.perfEl.className = 'perf'; document.body.append(this.perfEl); }
    else if (!on && this.perfEl) { this.perfEl.remove(); this.perfEl = null; }
  }
}
const LABEL_OFFSET = new T.Vector3(0, .05, -.62);
const STALE = new T.MeshStandardMaterial({ color: 0xffa0ae, emissive: 0x401018, transparent: true, opacity: .34, depthWrite: false, roughness: .3 });
const GHOST = new T.ShaderMaterial({
  uniforms: { opacity: { value: 1 }, tint: { value: new T.Color(0xcfe0ff) } },
  transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  vertexShader: 'varying vec3 n; varying vec3 v; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
  fragmentShader: 'uniform float opacity; uniform vec3 tint; varying vec3 n; varying vec3 v; void main(){ float rim = pow(1. - abs(dot(normalize(n), normalize(v))), 2.2); gl_FragColor = vec4(tint * (.035 + .55 * rim) * opacity, 1.); }',
});
export type { Side };

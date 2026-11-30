// The record players of the listening room (청음실). Two imported models, opened from their sealed files:
//   'a'  a 1960s portable record player (CGTrader, licensed): tone arm, platter, power lamp, speed knob, front knobs
//   'b'  Stewart's antique gramophone (horn, crank): tone arm with sound box, platter, a winding crank
// The player stands on the clockwork lift in the main scene, and every part of it is handled, not clicked:
//   the platter has inertia: a motor (or the gramophone's spring) drives it towards its speed; a hand on the record
//   holds it, slows it, spins it either way; the music follows the platter (playback rate = its speed against the
//   speed the record was cut at, silence when it barely turns, a rasp while the hand drags the stylus), after the
//   groove-cursor idea of Riyoway's vinyl-simulator (MIT): the disc's motion, not a switch, is what you hear;
//   the record player's knobs turn under the pointer: power (with a detent), volume, pitch (±8 %, a centre detent),
//   and the 33/45 selector; the gramophone's crank winds a spring that runs down while it plays (the record sags in
//   speed and pitch as it does); the arm is lifted and set down on any groove.
// The camera leans towards whatever part is in the hand. The disc on the platter is our own (grooves, the label).
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { openSealed } from './sealed';

export type DeckKind = 'a' | 'b';
interface Spec {
  url: string; scale: number; turn: number
  /** model coordinates (metres, y up) */
  center: [number, number, number]; R: number; rOut: number; rIn: number; label: number
  pivot: [number, number, number]; stylus: [number, number, number]
  rpm: number
}
const SPECS: Record<DeckKind, Spec> = {
  a: { url: 'models/deck-a.bin', scale: 18, turn: Math.PI, center: [-.014, .1172, -.174], R: .152, rOut: .144, rIn: .062, label: .05, pivot: [.187, .12, -.213], stylus: [.0795, .118, -.0815], rpm: 100 / 3 },
  b: { url: 'models/deck-b.bin', scale: 8.2, turn: Math.PI * .85, center: [0, .3182, 0], R: .15, rOut: .141, rIn: .066, label: .045, pivot: [0, .42, -.2555], stylus: [-.136, .32, -.022], rpm: 78 },
};

/** Vinyl: grooves as fine rings, smooth margins, and the anisotropy running round the disc (the light rings round). */
function grooves(rOut: number, rIn: number) {
  const N = 1024, rough = document.createElement('canvas'), aniso = document.createElement('canvas');
  rough.width = rough.height = aniso.width = aniso.height = N;
  const gr = rough.getContext('2d')!, ga = aniso.getContext('2d')!;
  const R = gr.createImageData(N, N), A = ga.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (x + .5) / N * 2 - 1, dy = (y + .5) / N * 2 - 1, r = Math.hypot(dx, dy), i = (y * N + x) * 4;
    const inBand = r > rIn && r < rOut;
    const ring = .5 + .5 * Math.sin(r * 2600), mod = .5 + .5 * Math.sin(r * 90 + Math.sin(r * 23) * 2);
    const v = inBand ? 70 + ring * 40 + mod * 30 : r < rIn ? 36 : r < 1 ? 46 : 120;
    R.data[i] = R.data[i + 1] = R.data[i + 2] = v; R.data[i + 3] = 255;
    const tx = r > 0 ? -dy / r : 1, ty = r > 0 ? dx / r : 0;
    A.data[i] = (tx * .5 + .5) * 255; A.data[i + 1] = (-ty * .5 + .5) * 255; A.data[i + 2] = inBand ? 255 : 90; A.data[i + 3] = 255;
  }
  gr.putImageData(R, 0, 0); ga.putImageData(A, 0, 0);
  const tr = new T.CanvasTexture(rough), ta = new T.CanvasTexture(aniso);
  for (const t of [tr, ta]) { t.colorSpace = T.NoColorSpace; t.anisotropy = 8; }
  return { rough: tr, aniso: ta };
}

export interface DeckEvents {
  play(frac: number): void
  stop(): void
  position(): number | null
  rate(r: number): void
  sound(kind: 'needle' | 'lift' | 'click' | 'crank' | 'switch'): void
  motor(on: boolean): void
  /** the record's level as heard: the volume knob, and silence while the platter barely turns */
  level(v: number): void
  /** a hand dragging the record under the stylus (signed speed against its playing speed; 0 = none) */
  scratch(v: number): void
  /** a part is in the hand (its place in the world), or let go (null) */
  focus(at: T.Vector3 | null): void
  /** the controls changed (for the side panel) */
  changed(): void
}
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(import.meta.env.BASE_URL + 'decoders/draco/'));
const cache = new Map<DeckKind, Promise<T.Group>>();
function model(kind: DeckKind, progress?: (f: number) => void) {
  let p = cache.get(kind);
  if (!p) {
    p = openSealed(import.meta.env.BASE_URL + SPECS[kind].url, progress).then(buf => loader.parseAsync(buf, '')).then(g => g.scene as unknown as T.Group);
    cache.set(kind, p); p.catch(() => cache.delete(kind));
  }
  return p;
}
/** Start fetching a player before it is needed (the lift ride hides the wait). */
export function preloadDeck(kind: DeckKind) { void model(kind); }

export class Deck {
  /** what stands on the lift's platform */
  readonly object = new T.Group();
  readonly kind: DeckKind;
  private spec: Spec;
  private root!: T.Object3D;
  private arm!: T.Object3D; private platter: T.Object3D[] = []; private crank: T.Object3D | null = null;
  private disc!: T.Group; private label!: T.Mesh<T.CircleGeometry, T.MeshStandardMaterial>;
  private lamp: T.MeshStandardMaterial[] = []; private knobs: T.Object3D[] = []; private speedKnob: T.Object3D | null = null;
  state: 'empty' | 'idle' | 'cueing' | 'playing' | 'lifted' = 'empty';
  rpm: 33 | 45 = 33;
  loaded = 0;
  /** the record player's switch, its volume (0..1) and pitch (−0.08..0.08); the gramophone's spring (0..1) */
  power = false; volume = .8; pitch = 0; wound = 0;
  private a = 0; private aGoal = 0; private lift = 0; private liftGoal = 0;
  private spin = 0; private omega = 0; private crankA = 0;
  private range = { rest: 0, out: 0, in: 0, lead: 0 };
  private drag = false; private hover = false;
  /** what the pointer holds: a knob, the crank, the record (with the last hand angle and time) */
  private grip: { part: string; x: number; y: number; v0: number; angle?: number; t?: number; handOmega?: number; moved?: boolean } | null = null;
  private lastRate = 1; private lastLevel = 1;
  private swap: Promise<void> = Promise.resolve();

  private constructor(kind: DeckKind, private ev: DeckEvents) { this.kind = kind; this.spec = SPECS[kind]; }

  static async create(kind: DeckKind, ev: DeckEvents, progress?: (f: number) => void) {
    const d = new Deck(kind, ev);
    const src = await model(kind, progress);
    d.build(src.clone(true));
    return d;
  }

  private build(root: T.Object3D) {
    const s = this.spec;
    this.root = root;
    root.traverse(o => {
      const m = o as T.Mesh; if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats as T.MeshStandardMaterial[]) {
        mat.envMapIntensity = .9;
        // the case (mint in the model) takes the white pieces' colour, lacquered rather than metal
        if (mat.name === 'Light blue metal') { mat.userData.body = true; mat.metalness = .12; mat.roughness = .3; }
        if (/^(light indicator|light ?|dark light)$/i.test(mat.name.trim()) || mat.name.trim() === 'light') { mat.emissive = new T.Color(0xff5a2a); mat.emissiveIntensity = 0; this.lamp.push(mat); }
      }
    });
    this.arm = root.getObjectByName('ARM')!;
    this.crank = root.getObjectByName('CRANK') ?? null;
    for (const n of ['PLATTER', 'RECORD']) { const o = root.getObjectByName(n); if (o) this.platter.push(o); }
    root.getObjectByName('PLATTER')?.traverse(o => { const m = o as T.Mesh; if (m.isMesh) m.geometry.computeVertexNormals(); });
    // the model's own disc is replaced by ours (the record changes with the sleeve)
    const rec = root.getObjectByName('RECORD'); if (rec) rec.visible = false;
    if (this.kind === 'a') {
      this.knobs = ['Cylinder001', 'Cylinder002', 'Cylinder003'].map(n => root.getObjectByName(n)).filter(Boolean) as T.Object3D[];
      this.knobs.forEach(k => { k.userData.rest = k.rotation.y; }); // a knob turns about its own shaft: the cylinder's axis (local y), which faces the player
      this.speedKnob = root.getObjectByName('Cylinder008') ?? null;
    }
    // our disc: grooves that catch the light and the record's own paper label
    const g = grooves(s.rOut / s.R, s.rIn / s.R);
    const vinyl = new T.MeshPhysicalMaterial({ color: 0x050505, roughness: .32, roughnessMap: g.rough, clearcoat: .5, clearcoatRoughness: .2, anisotropy: .9, anisotropyMap: g.aniso });
    const edge = new T.MeshStandardMaterial({ color: 0x070707, roughness: .4 });
    const disc = new T.Mesh(new T.CylinderGeometry(s.R, s.R, .0022, 128), [edge, vinyl, vinyl]);
    disc.castShadow = true;
    this.label = new T.Mesh(new T.CircleGeometry(s.label, 64), new T.MeshStandardMaterial({ roughness: .75 }));
    this.label.rotation.x = -Math.PI / 2; this.label.position.y = .00115;
    this.disc = new T.Group(); this.disc.add(disc, this.label);
    this.disc.position.set(s.center[0], s.center[1] + .0011, s.center[2]); this.disc.visible = false;
    root.add(this.disc);
    // the arm's geometry: where the stylus sits on the record for each arm angle
    const r = (a: number) => { const p = this.stylusAt(a); return Math.hypot(p.x - s.center[0], p.z - s.center[2]); };
    const dir = r(.05) > r(0) ? 1 : -1; // which way swings the arm out
    const solve = (target: number) => { let lo = -1.4 * dir, hi = 1.4 * dir; // bisection across the swing, r decreasing towards lo
      for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (r(m) > target) hi = m; else lo = m; } return (lo + hi) / 2; };
    this.range.out = solve(s.rOut); this.range.in = solve(s.rIn); this.range.lead = solve(s.rOut + .004);
    this.range.rest = solve(s.R + .02);
    this.a = this.aGoal = this.range.rest; this.arm.rotation.y = this.a;
    // stand it on the platform: scaled, turned to face the room, centred
    root.scale.setScalar(s.scale); root.rotation.y = s.turn;
    this.object.add(root);
    const box = new T.Box3().setFromObject(root), c = box.getCenter(new T.Vector3());
    root.position.set(-c.x, -box.min.y, -c.z);
  }
  /** stylus position (model coordinates) for an arm angle about the vertical pivot */
  private stylusAt(a: number) {
    const s = this.spec, vx = s.stylus[0] - s.pivot[0], vz = s.stylus[2] - s.pivot[2], c = Math.cos(a), n = Math.sin(a);
    return { x: s.pivot[0] + vx * c + vz * n, z: s.pivot[2] - vx * n + vz * c };
  }
  private fracOf(a: number) { const s = this.spec, p = this.stylusAt(a); return (s.rOut - Math.hypot(p.x - s.center[0], p.z - s.center[2])) / (s.rOut - s.rIn); }
  private angleOf(f: number) { // linear in radius: invert by bisection between out and in
    let lo = this.range.out, hi = this.range.in;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (this.fracOf(m) < f) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  /** where the disc is on screen (for the record carried in from the sleeve) */
  discScreen(camera: T.Camera, w: number, h: number) {
    const s = this.spec, wp = (x: number, z: number) => this.root.localToWorld(new T.Vector3(x, s.center[1], z)).project(camera);
    const c = wp(s.center[0], s.center[2]), ex = wp(s.center[0] + s.R, s.center[2]), ez = wp(s.center[0], s.center[2] + s.R);
    const px = (v: T.Vector3) => [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h];
    const [cx, cy] = px(c), [xx, xy] = px(ex), [zx, zy] = px(ez);
    return { x: cx, y: cy, rx: Math.hypot(xx - cx, xy - cy), rz: Math.hypot(zx - cx, zy - cy) };
  }

  // ── what the room asks of it ─────────────────────────────────────────
  load(no: number, label: HTMLCanvasElement) {
    this.swap = this.swap.then(async () => {
      if (this.state === 'playing' || this.state === 'lifted' || this.state === 'cueing') { this.ev.stop(); await this.toRest(); }
      const t = new T.CanvasTexture(label); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
      this.label.material.map?.dispose(); this.label.material.map = t; this.label.material.needsUpdate = true;
      // the disc settles onto the spindle
      this.disc.visible = true; this.loaded = no; this.state = 'idle';
      const y0 = this.disc.position.y; this.disc.position.y = y0 + .02;
      await this.until(() => { this.disc.position.y = damp(this.disc.position.y, y0, 9, 1 / 60); return Math.abs(this.disc.position.y - y0) < .0002; });
      this.disc.position.y = y0;
      this.ev.sound('click');
      if (this.crank) { // three turns of the crank by hand (it is wound on screen, turn by turn)
        if (this.wound < .5) { this.ev.sound('crank'); const goal = this.crankA + Math.PI * 2 * 3, w0 = this.wound; await this.until(() => { this.crankA = damp(this.crankA, goal, 2.6, 1 / 60); this.wound = Math.min(1, w0 + (this.crankA - (goal - Math.PI * 6)) / (Math.PI * 2) * .2); return goal - this.crankA < .05; }); }
      } else if (!this.power) this.setPower(true);
      this.ev.changed();
      await this.cueAt(0);
    });
    return this.swap;
  }
  hideDisc() { this.disc.visible = false; }
  stop() { this.swap = this.swap.then(async () => { if (this.state !== 'empty' && this.state !== 'idle') { this.ev.stop(); await this.toRest(); } }); return this.swap; }
  setRpm(r: 33 | 45) { if (r === this.rpm) return; this.rpm = r; this.ev.sound('switch'); this.ev.changed(); }
  setPower(on: boolean) {
    if (this.kind !== 'a' || on === this.power) return;
    this.power = on; this.ev.sound('switch'); this.ev.motor(on);
    const k = this.knobs[0]; if (k) k.userData.turn = on ? .9 : 0;
    this.ev.changed();
  }
  setVolume(v: number) { this.volume = Math.max(0, Math.min(1, v)); const k = this.knobs[1]; if (k) k.userData.turn = (this.volume - .5) * 4.2; this.ev.changed(); }
  setPitch(v: number) { this.pitch = Math.abs(v) < .006 ? 0 : Math.max(-.08, Math.min(.08, v)); const k = this.knobs[2]; if (k) k.userData.turn = this.pitch / .08 * 2.1; this.ev.changed(); }
  /** a turn of the gramophone's crank (radians, either way only winds) */
  wind(rad: number) { if (!this.crank) return; this.crankA += Math.abs(rad); const before = this.wound; this.wound = Math.min(1, this.wound + Math.abs(rad) / (Math.PI * 2) * .2); if (Math.floor(before * 25) !== Math.floor(this.wound * 25)) this.ev.sound('crank'); this.ev.changed(); }
  /** the platter's speed as the record hears it: 1 = the speed it was cut at */
  get speed() { return this.omega / this.cutOmega; }
  private get cutOmega() { return (this.kind === 'b' ? 78 : 100 / 3) / 60 * Math.PI * 2 * .5; }
  private get driveOmega() {
    if (this.kind === 'b') return this.wound > 0 ? this.cutOmega * (.82 + .18 * Math.min(1, this.wound * 4)) : 0; // a tired spring sags
    return this.power ? (this.rpm === 45 ? 45 : 100 / 3) / 60 * Math.PI * 2 * .5 * (1 + this.pitch) : 0;
  }
  cue() {
    if (this.state === 'playing') { this.state = 'lifted'; this.liftGoal = 1; this.ev.stop(); this.ev.sound('lift'); }
    else if (this.state === 'lifted') void this.lower();
  }
  ended() { if (this.state === 'playing') { this.state = 'cueing'; void this.toRest(); } }

  private async cueAt(frac: number) {
    this.state = 'cueing'; this.liftGoal = 1;
    await this.until(() => this.lift > .95);
    this.aGoal = frac <= 0 ? this.range.lead : this.angleOf(frac);
    await this.until(() => Math.abs(this.a - this.aGoal) < .003);
    await this.lower();
  }
  private async lower() {
    this.state = 'cueing'; this.liftGoal = 0;
    await this.until(() => this.lift < .03);
    this.ev.sound('needle'); this.state = 'playing';
    this.ev.play(Math.max(0, this.fracOf(this.a)));
  }
  private async toRest() {
    this.state = 'cueing'; this.liftGoal = 1;
    await this.until(() => this.lift > .95);
    this.aGoal = this.range.rest;
    await this.until(() => Math.abs(this.a - this.range.rest) < .003);
    this.liftGoal = 0; await this.until(() => this.lift < .03);
    this.state = 'idle';
  }
  private until(f: () => boolean) { return new Promise<void>(r => { const t0 = performance.now(); const k = () => (f() || performance.now() - t0 > 7000 ? r() : requestAnimationFrame(k)); k(); }); }

  // ── pointer (through the stage) ───────────────────────────────────────
  /** the part under the hand glows faintly (its own copy of the materials, so nothing else lights up) */
  private lit: T.Object3D | null = null;
  private glow(o: T.Object3D | null) {
    if (o === this.lit) return;
    const set = (x: T.Object3D | null, on: boolean) => x?.traverse(m => {
      const mesh = m as T.Mesh; if (!mesh.isMesh) return;
      if (!mesh.userData.ownMat) { mesh.material = (mesh.material as T.Material).clone(); mesh.userData.ownMat = true; }
      const mt = mesh.material as T.MeshStandardMaterial; if (!mt.emissive) return;
      mt.emissive.setHex(on ? 0x6a4a20 : 0x000000);
    });
    set(this.lit, false); set(o, true); this.lit = o;
  }
  private partObj(part: string): T.Object3D | null {
    return part === 'arm' ? this.arm : part === 'speed' ? this.speedKnob : part === 'crank' ? this.crank : part === 'record' ? null
      : part === 'power' ? this.knobs[0] ?? null : part === 'volume' ? this.knobs[1] ?? null : part === 'pitch' ? this.knobs[2] ?? null : null;
  }
  private hit(ray: T.Raycaster): { part: string; at: T.Vector3 } | null {
    const test = (o: T.Object3D | null, part: string) => { if (!o) return null; const h = ray.intersectObject(o, true)[0]; return h ? { part, at: h.point, d: h.distance } : null; };
    const hits = [
      this.loaded ? test(this.arm, 'arm') : null,
      test(this.speedKnob, 'speed'),
      ...this.knobs.map((k, i) => test(k, ['power', 'volume', 'pitch'][i])),
      test(this.crank, 'crank'),
      this.disc.visible ? test(this.disc, 'record') : null,
    ].filter(Boolean) as { part: string; at: T.Vector3; d: number }[];
    hits.sort((x, y) => x.d - y.d);
    return hits[0] ?? null;
  }
  private armAngleFrom(ray: T.Raycaster) {
    const s = this.spec, pv = this.root.localToWorld(new T.Vector3(...s.pivot));
    const p = new T.Vector3(); if (!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -pv.y), p)) return null;
    const local = this.root.worldToLocal(p), vx = s.stylus[0] - s.pivot[0], vz = s.stylus[2] - s.pivot[2];
    const want = Math.atan2(local.x - s.pivot[0], local.z - s.pivot[2]), base = Math.atan2(vx, vz);
    let a = want - base; while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  /** the hand's angle round the spindle (model plane), for holding and spinning the record */
  private handAngle(ray: T.Raycaster) {
    const s = this.spec, c = this.root.localToWorld(new T.Vector3(...s.center));
    const p = new T.Vector3(); if (!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -c.y), p)) return null;
    const l = this.root.worldToLocal(p); return Math.atan2(l.z - s.center[2], l.x - s.center[0]);
  }
  pointer(type: 'down' | 'move' | 'up', ray: T.Raycaster, canvas: HTMLElement, e?: PointerEvent): boolean {
    const x = e?.clientX ?? 0, y = e?.clientY ?? 0;
    if (type === 'down') {
      const h = this.hit(ray); if (!h) return false;
      const k = h.part;
      this.ev.focus(h.at); canvas.style.cursor = 'grabbing';
      if (k === 'arm') {
        if (this.state === 'cueing') return true;
        if (this.state === 'playing') this.ev.stop();
        this.state = 'cueing'; this.liftGoal = 1; this.ev.sound('lift'); this.drag = true; return true;
      }
      const v0 = k === 'volume' ? this.volume : k === 'pitch' ? this.pitch : k === 'power' ? (this.power ? 1 : 0) : 0;
      this.grip = { part: k, x, y, v0, moved: false };
      if (k === 'record') { this.grip.angle = this.handAngle(ray) ?? 0; this.grip.t = performance.now(); this.grip.handOmega = 0; }
      return true;
    }
    if (type === 'move') {
      if (this.drag) { const a = this.armAngleFrom(ray); if (a !== null) this.aGoal = this.clampArm(a); return true; }
      const g = this.grip;
      if (g) {
        const dx = x - g.x, dy = g.y - y, d = dx + dy; // right or up turns a knob clockwise
        if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true;
        if (g.part === 'volume') this.setVolume(g.v0 + d / 260);
        else if (g.part === 'pitch') this.setPitch(g.v0 + d / 1600);
        else if (g.part === 'power') { const on = g.v0 + d / 60 > .5; if (on !== this.power) this.setPower(on); }
        else if (g.part === 'speed') { if (Math.abs(d) > 24) this.setRpm(d > 0 ? 45 : 33); }
        else if (g.part === 'crank') { const turn = (Math.hypot(x - g.x, y - g.y)) / 90; this.wind(turn); g.x = x; g.y = y; }
        else if (g.part === 'record') {
          const a = this.handAngle(ray), now = performance.now();
          if (a !== null && g.angle !== undefined) {
            let da = a - g.angle; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
            const dt = Math.max(1, now - (g.t ?? now)) / 1000;
            g.handOmega = damp(g.handOmega ?? 0, da / dt, .5, 1); // the disc turns with the hand: its rotation about y changes by −da
            this.spin -= da; g.angle = a; g.t = now;
          }
        }
        return true;
      }
      const h = this.hit(ray), over = !!h; this.glow(h ? this.partObj(h.part) : null); if (over !== this.hover) { this.hover = over; canvas.style.cursor = over ? 'grab' : ''; }
      return over;
    }
    // up
    canvas.style.cursor = this.hover ? 'grab' : '';
    this.ev.focus(null);
    const g = this.grip; this.grip = null;
    if (g) {
      if (!g.moved) { // a click: the natural action of each part
        if (g.part === 'power') this.setPower(!this.power);
        else if (g.part === 'speed') this.setRpm(this.rpm === 33 ? 45 : 33);
        else if (g.part === 'crank') this.wind(Math.PI / 2);
        else if (g.part === 'pitch') this.setPitch(0);
      }
      if (g.part === 'record') { this.omega = g.handOmega ?? this.omega; this.ev.scratch(0); } // let go: it keeps the hand's spin, the motor takes it from there
      return true;
    }
    if (!this.drag) return false;
    this.drag = false;
    // set down over the grooves: play from there; anywhere else: back to the rest
    const onRecord = (this.range.out - this.range.lead) * (this.aGoal - this.range.lead) <= 0 || Math.abs(this.aGoal - this.range.out) < Math.abs(this.range.rest - this.range.out) * .5;
    if (onRecord && this.fracOf(this.aGoal) > -0.05 && this.fracOf(this.aGoal) < 1.02) void (async () => { await this.until(() => Math.abs(this.a - this.aGoal) < .003); await this.lower(); })();
    else void this.toRest();
    return true;
  }
  private clampArm(a: number) { const lo = Math.min(this.range.in, this.range.rest), hi = Math.max(this.range.in, this.range.rest); return Math.max(lo, Math.min(hi, a)); }

  /** per frame; true while something moves */
  update(dt: number): boolean {
    const held = this.grip?.part === 'record';
    if (held) {
      // the hand has the record: it turns only as the hand turns it, and the hand's speed decays when it rests
      const g = this.grip!; if (performance.now() - (g.t ?? 0) > 60) g.handOmega = damp(g.handOmega ?? 0, 0, 12, dt);
      this.omega = g.handOmega ?? 0;
    } else {
      // a motor (or spring) pulls the platter to its speed; off, it coasts down on its bearing
      const goal = this.driveOmega, k = goal > 0 ? (this.kind === 'b' ? 1.4 : 1.9) : .45;
      this.omega = damp(this.omega, goal, k, dt);
      this.spin -= this.omega * dt;
    }
    if (this.kind === 'b' && this.wound > 0 && this.omega > .05) { const before = this.wound; this.wound = Math.max(0, this.wound - this.omega / this.cutOmega * dt / 150); if (Math.floor(before * 20) !== Math.floor(this.wound * 20)) this.ev.changed(); }
    for (const o of this.platter) o.rotation.y = this.spin;
    this.disc.rotation.y = this.spin;
    // the music follows the platter (needle down only)
    if (this.state === 'playing') {
      const sp = this.speed, rate = Math.max(.0625, Math.abs(sp)), level = (Math.abs(sp) < .12 ? 0 : Math.min(1, (Math.abs(sp) - .12) / .25)) * this.volume;
      if (Math.abs(rate - this.lastRate) > .004) { this.lastRate = rate; this.ev.rate(rate); }
      if (Math.abs(level - this.lastLevel) > .01) { this.lastLevel = level; this.ev.level(level); }
      this.ev.scratch(held ? sp - (this.driveOmega / this.cutOmega) : 0);
    } else if (this.lastLevel !== this.volume) { this.lastLevel = this.volume; this.ev.level(this.volume); }
    if (this.state === 'playing' && !this.drag) { const f = this.ev.position(); if (f !== null) this.aGoal = this.angleOf(f); }
    const before = this.a;
    this.a = this.drag ? damp(this.a, this.aGoal, 14, dt) : damp(this.a, this.aGoal, this.state === 'playing' ? 20 : 3.2, dt);
    if (Math.abs(this.a - this.aGoal) < .0004) this.a = this.aGoal;
    this.arm.rotation.y = this.a;
    this.lift = damp(this.lift, this.liftGoal, 5, dt); if (Math.abs(this.lift - this.liftGoal) < .002) this.lift = this.liftGoal;
    this.arm.position.y = this.spec.pivot[1] + .012 * this.lift;
    if (this.crank) this.crank.rotation.x = this.crankA;
    for (const k of this.knobs) k.rotation.y = damp(k.rotation.y, (k.userData.rest ?? 0) - (k.userData.turn ?? 0), 14, dt);
    if (this.speedKnob) this.speedKnob.rotation.y = damp(this.speedKnob.rotation.y, this.rpm === 45 ? -1.2 : 0, 8, dt);
    for (const m of this.lamp) m.emissiveIntensity = damp(m.emissiveIntensity, this.power ? 2.5 : 0, 6, dt);
    return Math.abs(this.omega) > .001 || Math.abs(before - this.a) > 1e-5 || Math.abs(this.lift - this.liftGoal) > .002 || this.drag || !!this.grip;
  }
  /** The player's body takes the colour of the white pieces (a lacquered case in the set's own ivory). */
  tint(hex: string) {
    if (this.kind !== 'a') return;
    const c = new T.Color(hex);
    this.root.traverse(o => { const m = o as T.Mesh; if (!m.isMesh) return; for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as T.MeshStandardMaterial[]) if (mat.userData.body) mat.color.copy(c); });
  }
  dispose() { this.ev.motor(false); this.ev.scratch(0); this.ev.level(1); this.object.removeFromParent(); }
}

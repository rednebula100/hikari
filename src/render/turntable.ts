// The record players of the listening room (청음실). Two imported models, opened from their sealed files:
//   'a'  a 1960s portable record player (CGTrader, licensed): tone arm, platter, power lamp, speed knob, front knobs
//   'b'  Stewart's antique gramophone (horn, crank): tone arm with sound box, platter, a winding crank
// The player stands on the clockwork lift in the main scene. Its arm follows the real playing position, can be dragged
// to any groove, lifts on the cue, returns at the end of the side; the platter turns at 33⅓ or 45 with inertia.
// The disc on the platter is our own (grooves that catch the light, the record's label) on whichever player.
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
  b: { url: 'models/deck-b.bin', scale: 9.5, turn: Math.PI * .85, center: [0, .3182, 0], R: .15, rOut: .141, rIn: .066, label: .045, pivot: [0, .42, -.2555], stylus: [-.136, .32, -.022], rpm: 78 },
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
  private a = 0; private aGoal = 0; private lift = 0; private liftGoal = 0;
  private spin = 0; private omega = 0; private crankA = 0; private crankGoal = 0;
  private range = { rest: 0, out: 0, in: 0, lead: 0 };
  private drag = false; private hover = false;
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
      if (this.crank) { this.ev.sound('crank'); this.crankGoal += Math.PI * 2 * 3; await this.until(() => Math.abs(this.crankA - this.crankGoal) < .05); }
      await this.cueAt(0);
    });
    return this.swap;
  }
  hideDisc() { this.disc.visible = false; }
  stop() { this.swap = this.swap.then(async () => { if (this.state !== 'empty' && this.state !== 'idle') { this.ev.stop(); await this.toRest(); } }); return this.swap; }
  setRpm(r: 33 | 45) { this.rpm = r; this.ev.rate(this.kind === 'b' ? 1 : r === 45 ? 45 / (100 / 3) : 1); this.ev.sound('switch'); }
  cue() {
    if (this.state === 'playing') { this.state = 'lifted'; this.liftGoal = 1; this.ev.stop(); this.ev.sound('lift'); }
    else if (this.state === 'lifted') void this.lower();
  }
  ended() { if (this.state === 'playing') { this.state = 'cueing'; void this.toRest(); } }

  private async cueAt(frac: number) {
    this.state = 'cueing'; this.liftGoal = 1;
    await this.until(() => this.lift > .95);
    this.aGoal = frac <= 0 ? this.range.lead : this.angleOf(frac);
    this.ev.motor(true);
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
    this.state = 'idle'; this.ev.motor(false);
  }
  private until(f: () => boolean) { return new Promise<void>(r => { const t0 = performance.now(); const k = () => (f() || performance.now() - t0 > 7000 ? r() : requestAnimationFrame(k)); k(); }); }

  // ── pointer (through the stage) ───────────────────────────────────────
  private hit(ray: T.Raycaster) {
    const arm = ray.intersectObject(this.arm, true)[0];
    if (arm && this.loaded) return 'arm';
    if (this.speedKnob && ray.intersectObject(this.speedKnob, true)[0]) return 'speed';
    for (let i = 0; i < this.knobs.length; i++) if (ray.intersectObject(this.knobs[i], true)[0]) return 'knob' + i;
    if (this.crank && ray.intersectObject(this.crank, true)[0]) return 'crank';
    return '';
  }
  private armAngleFrom(ray: T.Raycaster) {
    const s = this.spec, pv = this.root.localToWorld(new T.Vector3(...s.pivot));
    const p = new T.Vector3(); if (!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -pv.y), p)) return null;
    const local = this.root.worldToLocal(p), vx = s.stylus[0] - s.pivot[0], vz = s.stylus[2] - s.pivot[2];
    const want = Math.atan2(local.x - s.pivot[0], local.z - s.pivot[2]), base = Math.atan2(vx, vz);
    let a = want - base; while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  pointer(type: 'down' | 'move' | 'up', ray: T.Raycaster, canvas: HTMLElement): boolean {
    if (type === 'down') {
      const k = this.hit(ray); if (!k) return false;
      if (k === 'arm' && this.state !== 'cueing') { if (this.state === 'playing') this.ev.stop(); this.state = 'cueing'; this.liftGoal = 1; this.ev.sound('lift'); this.ev.motor(true); this.drag = true; }
      else if (k === 'speed') this.setRpm(this.rpm === 33 ? 45 : 33);
      else if (k === 'knob0') this.setRpm(this.rpm === 33 ? 45 : 33);
      else if (k === 'knob1') { this.ev.sound('click'); this.cue(); }
      else if (k === 'knob2') { this.ev.sound('click'); if (this.loaded) void this.stop(); }
      else if (k === 'crank') { this.ev.sound('crank'); this.crankGoal += Math.PI * 2; }
      if (k.startsWith('knob')) { const o = this.knobs[+k.slice(4)]; o.userData.turn = (o.userData.turn ?? 0) + Math.PI / 3; }
      return true;
    }
    if (type === 'move') {
      if (this.drag) { const a = this.armAngleFrom(ray); if (a !== null) this.aGoal = this.clampArm(a); return true; }
      const over = !!this.hit(ray); if (over !== this.hover) { this.hover = over; canvas.style.cursor = over ? 'pointer' : ''; }
      return over;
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
    const motorOn = this.state !== 'idle' && this.state !== 'empty';
    const rpm = this.kind === 'b' ? 78 : this.rpm === 45 ? 45 : 100 / 3;
    const target = motorOn ? rpm / 60 * Math.PI * 2 * .5 : 0; // shown at half speed: kinder to the eye than the real thing
    this.omega = damp(this.omega, target, motorOn ? 2.2 : .6, dt);
    this.spin -= this.omega * dt;
    for (const o of this.platter) o.rotation.y = this.spin;
    this.disc.rotation.y = this.spin;
    if (this.state === 'playing' && !this.drag) { const f = this.ev.position(); if (f !== null) this.aGoal = this.angleOf(f); }
    const before = this.a;
    this.a = this.drag ? damp(this.a, this.aGoal, 14, dt) : damp(this.a, this.aGoal, this.state === 'playing' ? 20 : 3.2, dt);
    if (Math.abs(this.a - this.aGoal) < .0004) this.a = this.aGoal;
    this.arm.rotation.y = this.a;
    this.lift = damp(this.lift, this.liftGoal, 5, dt); if (Math.abs(this.lift - this.liftGoal) < .002) this.lift = this.liftGoal;
    this.arm.position.y = this.spec.pivot[1] + .012 * this.lift;
    if (this.crank) { this.crankA = damp(this.crankA, this.crankGoal, 2.4, dt); this.crank.rotation.x = this.crankA; }
    for (const k of this.knobs) k.rotation.z = damp(k.rotation.z, k.userData.turn ?? 0, 10, dt);
    if (this.speedKnob) this.speedKnob.rotation.y = damp(this.speedKnob.rotation.y, this.rpm === 45 ? -1.2 : 0, 8, dt);
    for (const m of this.lamp) m.emissiveIntensity = damp(m.emissiveIntensity, motorOn ? 2.5 : 0, 6, dt);
    return this.omega > .001 || Math.abs(before - this.a) > 1e-5 || Math.abs(this.lift - this.liftGoal) > .002 || this.drag;
  }
  dispose() { this.ev.motor(false); this.object.removeFromParent(); }
}

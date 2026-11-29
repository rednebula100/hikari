// The record player, built in code so every moving part is its own object and it wears the lab's own finishes:
// walnut plinth, brass-rimmed platter with a rubber mat, spindle, S-shaped tonearm (counterweight, headshell,
// stylus), arm rest, cue lever, 33/45 knob and a hinged acrylic dust cover. Grooves are an anisotropic surface map
// (the light runs round the record like on real vinyl), the label is drawn per track.
//
// `buildTurntable()` gives the model (the lab keeps one on the table); `TurntableView` is the playable deck of the
// record shelf with its own renderer, pointer handling and animation.
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const DECK = {
  /** platter centre (local x, z) and record radius */
  cx: -.55, cz: 0, R: 1.5,
  /** outermost and innermost groove radius */
  rOut: 1.44, rIn: .62,
  /** tonearm pivot and effective length (pivot to stylus) */
  px: 1.6, pz: -1.15, L: 2.32,
  /** height of the record's top surface above the plinth */
  recY: .262,
};
/** the headshell's place at the end of the arm tube and the stylus inside it (local to the arm, which runs along -z) */
const SHELL = { x: -.2, z: -DECK.L + .36, rot: -.38, nz: -.32 };
const NX = SHELL.x + SHELL.nz * Math.sin(SHELL.rot), NZ = SHELL.z + SHELL.nz * Math.cos(SHELL.rot);
/** Stylus position for an arm angle (radians about y; π points the arm straight to the front). */
const stylusAt = (a: number) => ({ x: DECK.px + NX * Math.cos(a) + NZ * Math.sin(a), z: DECK.pz - NX * Math.sin(a) + NZ * Math.cos(a) });
const radiusAt = (a: number) => { const s = stylusAt(a); return Math.hypot(s.x - DECK.cx, s.z - DECK.cz); };
/** Arm angle at which the stylus sits on radius r (numeric: r decreases as the arm swings in). */
function angleFor(r: number) {
  let lo = Math.PI - 1.1, hi = Math.PI; // lo = far in, hi = rest side
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (radiusAt(m) > r) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
export const ARM = { rest: Math.PI + .06, out: angleFor(DECK.rOut), in: angleFor(DECK.rIn), lead: angleFor(DECK.rOut + .03) };
/** Fraction of the side played (0 at the lead-in, 1 at the run-out) ↔ arm angle. Groove pitch is even in radius. */
export const angleOfFrac = (f: number) => angleFor(DECK.rOut - (DECK.rOut - DECK.rIn) * Math.max(0, Math.min(1, f)));
export const fracOfAngle = (a: number) => (DECK.rOut - radiusAt(a)) / (DECK.rOut - DECK.rIn);

// ── surfaces ────────────────────────────────────────────────────────────
function walnut() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d')!;
  g.fillStyle = '#3b2414'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    const y = Math.random() * 512, w = .5 + Math.random() * 2.2;
    g.strokeStyle = Math.random() < .5 ? 'rgba(20,10,4,.35)' : 'rgba(120,74,40,.18)'; g.lineWidth = w;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * .01 + i) * 6 + Math.sin(x * .043 + i * .3) * 2);
    g.stroke();
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
}
/** Vinyl: grooves as fine rings, the lead-in and run-out smooth, and the anisotropy direction running round the disc. */
function grooves() {
  const N = 1024, rough = document.createElement('canvas'), aniso = document.createElement('canvas');
  rough.width = rough.height = aniso.width = aniso.height = N;
  const gr = rough.getContext('2d')!, ga = aniso.getContext('2d')!;
  const R = gr.createImageData(N, N), A = ga.createImageData(N, N);
  const rOut = DECK.rOut / DECK.R, rIn = DECK.rIn / DECK.R;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (x + .5) / N * 2 - 1, dy = (y + .5) / N * 2 - 1, r = Math.hypot(dx, dy), i = (y * N + x) * 4;
    // grooved band: very fine rings plus a slow modulation (louder passages look wider); smooth margins
    const inBand = r > rIn && r < rOut;
    const ring = .5 + .5 * Math.sin(r * 2600), mod = .5 + .5 * Math.sin(r * 90 + Math.sin(r * 23) * 2);
    const v = inBand ? 70 + ring * 40 + mod * 30 : r < rIn ? 36 : r < 1 ? 46 : 120;
    R.data[i] = R.data[i + 1] = R.data[i + 2] = v; R.data[i + 3] = 255;
    // direction: tangent to the circle, in [-1,1] mapped to [0,1]; strength only on the grooves
    const tx = r > 0 ? -dy / r : 1, ty = r > 0 ? dx / r : 0;
    A.data[i] = (tx * .5 + .5) * 255; A.data[i + 1] = (-ty * .5 + .5) * 255; A.data[i + 2] = inBand ? 255 : 90; A.data[i + 3] = 255;
  }
  gr.putImageData(R, 0, 0); ga.putImageData(A, 0, 0);
  const tr = new T.CanvasTexture(rough), ta = new T.CanvasTexture(aniso);
  for (const t of [tr, ta]) { t.colorSpace = T.NoColorSpace; t.anisotropy = 8; }
  return { rough: tr, aniso: ta };
}

export interface Turntable {
  group: T.Group
  platter: T.Group
  record: T.Group
  label: T.Mesh<T.CircleGeometry, T.MeshStandardMaterial>
  /** rotates about y at the pivot */ arm: T.Group
  /** tilts the arm up (cue) */ lift: T.Group
  cover: T.Group
  cue: T.Group
  knob: T.Group
  hits: { arm: T.Mesh; cover: T.Mesh; cue: T.Mesh; knob: T.Mesh; record: T.Mesh }
}

export function buildTurntable(): Turntable {
  const group = new T.Group();
  const brass = new T.MeshStandardMaterial({ color: 0xc9a35a, metalness: 1, roughness: .26 });
  const steel = new T.MeshStandardMaterial({ color: 0xb8bcc4, metalness: 1, roughness: .22 });
  const black = new T.MeshStandardMaterial({ color: 0x0c0b0a, roughness: .6 });
  const invisible = new T.MeshBasicMaterial({ visible: false });
  // plinth: a rounded walnut slab with a brass inlay line
  const w = 4.8, d = 3.7, h = .42, rr = .18;
  const s = new T.Shape();
  s.moveTo(-w / 2 + rr, -d / 2); s.lineTo(w / 2 - rr, -d / 2); s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + rr);
  s.lineTo(w / 2, d / 2 - rr); s.quadraticCurveTo(w / 2, d / 2, w / 2 - rr, d / 2); s.lineTo(-w / 2 + rr, d / 2);
  s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - rr); s.lineTo(-w / 2, -d / 2 + rr); s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + rr, -d / 2);
  const wood = walnut(); wood.repeat.set(.22, .22);
  const plinth = new T.Mesh(new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 3, curveSegments: 6 }),
    new T.MeshPhysicalMaterial({ map: wood, roughness: .42, clearcoat: .6, clearcoatRoughness: .25 }));
  plinth.rotation.x = Math.PI / 2; plinth.position.y = 0; plinth.castShadow = plinth.receiveShadow = true;
  const inlay = new T.Mesh(new T.BoxGeometry(w - .2, .012, .02), brass); inlay.position.set(0, -h * .5, d / 2 + .035);
  for (const [x, z] of [[-w / 2 + .4, -d / 2 + .4], [w / 2 - .4, -d / 2 + .4], [-w / 2 + .4, d / 2 - .4], [w / 2 - .4, d / 2 - .4]]) {
    const foot = new T.Mesh(new T.CylinderGeometry(.2, .24, .12, 20), brass); foot.position.set(x, -h - .09, z); group.add(foot);
  }
  group.add(plinth, inlay);
  // platter: brass rim, strobe dots on the edge, rubber mat
  const platter = new T.Group(); platter.position.set(DECK.cx, 0, DECK.cz);
  const rim = new T.Mesh(new T.CylinderGeometry(1.56, 1.56, .16, 96), brass); rim.position.y = .1; rim.castShadow = true;
  const mat = new T.Mesh(new T.CylinderGeometry(1.5, 1.5, .02, 96), new T.MeshStandardMaterial({ color: 0x141312, roughness: .95 })); mat.position.y = .19;
  for (let i = 0; i < 72; i++) {
    const a = i / 72 * Math.PI * 2, dot = new T.Mesh(new T.BoxGeometry(.025, .05, .012), black);
    dot.position.set(Math.cos(a) * 1.562, .1, Math.sin(a) * 1.562); dot.rotation.y = -a; platter.add(dot);
  }
  const spindle = new T.Mesh(new T.CylinderGeometry(.035, .035, .32, 16), steel); spindle.position.y = .32;
  platter.add(rim, mat, spindle);
  // the record: an anisotropic vinyl disc and its paper label
  const g = grooves();
  const vinyl = new T.MeshPhysicalMaterial({ color: 0x050505, roughness: .32, roughnessMap: g.rough, metalness: 0, clearcoat: .5, clearcoatRoughness: .2, anisotropy: .9, anisotropyMap: g.aniso, anisotropyRotation: 0 });
  const record = new T.Group(); record.position.y = DECK.recY - .006;
  const disc = new T.Mesh(new T.CylinderGeometry(DECK.R, DECK.R, .012, 128, 1), [new T.MeshStandardMaterial({ color: 0x070707, roughness: .4 }), vinyl, vinyl]);
  // map the cylinder caps' UVs to the disc (CylinderGeometry already does a planar map on the caps)
  disc.castShadow = true;
  const label = new T.Mesh(new T.CircleGeometry(.52, 64), new T.MeshStandardMaterial({ color: 0xffffff, roughness: .75 }));
  label.rotation.x = -Math.PI / 2; label.position.y = .0065;
  const recordHit = new T.Mesh(new T.CylinderGeometry(DECK.R, DECK.R, .1, 32), invisible);
  record.add(disc, label, recordHit);
  platter.add(record);
  group.add(platter);
  // tonearm: pillar, gimbal, S-shaped tube, headshell and stylus; a counterweight behind the pivot
  const armBase = new T.Mesh(new T.CylinderGeometry(.32, .36, .1, 32), brass); armBase.position.set(DECK.px, .05, DECK.pz);
  const pillar = new T.Mesh(new T.CylinderGeometry(.1, .12, .46, 20), steel); pillar.position.set(DECK.px, .33, DECK.pz);
  group.add(armBase, pillar);
  const arm = new T.Group(); arm.position.set(DECK.px, .56, DECK.pz); arm.rotation.y = ARM.rest;
  const lift = new T.Group(); arm.add(lift);
  const gimbal = new T.Mesh(new T.SphereGeometry(.12, 20, 14), brass);
  // the arm runs along local -z; the S bend keeps the headshell tangent to the groove
  const L = DECK.L, drop = .56 - DECK.recY;
  const path = new T.CatmullRomCurve3([
    new T.Vector3(0, 0, .05), new T.Vector3(0, 0, -.5), new T.Vector3(.1, 0, -1.25), new T.Vector3(-.02, 0, -1.85), new T.Vector3(SHELL.x, 0, SHELL.z),
  ]);
  const tube = new T.Mesh(new T.TubeGeometry(path, 64, .035, 12, false), steel); tube.castShadow = true;
  const shellAt = path.getPoint(1);
  const shell = new T.Group(); shell.position.copy(shellAt); shell.rotation.y = SHELL.rot;
  const plate = new T.Mesh(new T.BoxGeometry(.16, .03, .42), new T.MeshStandardMaterial({ color: 0x1b1714, metalness: .6, roughness: .35 })); plate.position.set(0, -.02, -.2);
  const finger = new T.Mesh(new T.CylinderGeometry(.012, .012, .2, 8), brass); finger.rotation.z = Math.PI / 2; finger.position.set(.16, -.02, -.3);
  const cart = new T.Mesh(new T.BoxGeometry(.12, drop - .1, .2), new T.MeshStandardMaterial({ color: 0x8a1c14, roughness: .4 })); cart.position.set(0, -.03 - (drop - .1) / 2, -.26);
  const needle = new T.Mesh(new T.ConeGeometry(.012, .07, 8), steel); needle.rotation.x = Math.PI; needle.position.set(0, -drop + .035 + .006, SHELL.nz);
  shell.add(plate, finger, cart, needle);
  const weight = new T.Mesh(new T.CylinderGeometry(.17, .17, .26, 28), steel); weight.rotation.x = Math.PI / 2; weight.position.z = .42;
  const stub = new T.Mesh(new T.CylinderGeometry(.03, .03, .4, 10), steel); stub.rotation.x = Math.PI / 2; stub.position.z = .22;
  const armHit = new T.Mesh(new T.BoxGeometry(.5, .4, L + .5), invisible); armHit.position.set(-.05, -.1, -L / 2);
  lift.add(gimbal, tube, shell, weight, stub, armHit);
  group.add(arm);
  // arm rest: a small brass post with a cradle, where the arm sits at ARM.rest
  const sa = stylusAt(ARM.rest), restAt = { x: DECK.px + (sa.x - DECK.px) * .72, z: DECK.pz + (sa.z - DECK.pz) * .72 };
  const rest = new T.Mesh(new T.CylinderGeometry(.04, .05, .5, 12), brass); rest.position.set(restAt.x, .25, restAt.z);
  const cradle = new T.Mesh(new T.TorusGeometry(.07, .02, 8, 16, Math.PI), black); cradle.position.set(restAt.x, .49, restAt.z); cradle.rotation.set(0, ARM.rest, Math.PI);
  group.add(rest, cradle);
  // cue lever and speed knob, front right
  const cue = new T.Group(); cue.position.set(2.05, .05, -.1);
  const cueBase = new T.Mesh(new T.BoxGeometry(.16, .1, .5), brass);
  const cueStick = new T.Mesh(new T.CylinderGeometry(.03, .03, .32, 10), black); cueStick.position.set(0, .16, .12); cueStick.rotation.x = -.5;
  const cueKnob = new T.Mesh(new T.SphereGeometry(.06, 12, 8), black); cueKnob.position.set(0, .3, .2);
  const cueHit = new T.Mesh(new T.BoxGeometry(.5, .6, .8), invisible); cueHit.position.y = .2;
  cue.add(cueBase, cueStick, cueKnob, cueHit);
  const knob = new T.Group(); knob.position.set(1.95, .02, 1.3);
  const knobBody = new T.Mesh(new T.CylinderGeometry(.26, .28, .14, 36), brass); knobBody.position.y = .06;
  const knobMark = new T.Mesh(new T.BoxGeometry(.04, .02, .18), black); knobMark.position.set(0, .14, -.12);
  const knobHit = new T.Mesh(new T.CylinderGeometry(.4, .4, .4, 12), invisible); knobHit.position.y = .1;
  knob.add(knobBody, knobMark, knobHit);
  group.add(cue, knob);
  // the dust cover: thin acrylic, hinged at the back edge
  const cover = new T.Group(); cover.position.set(0, .02, -d / 2);
  const acrylic = new T.MeshPhysicalMaterial({ color: 0x9aa0aa, roughness: .04, metalness: 0, transparent: true, opacity: .08, clearcoat: 1, side: T.DoubleSide, depthWrite: false });
  const ch = 1.05, lidTop = new T.Mesh(new T.BoxGeometry(w - .04, .02, d - .04), acrylic); lidTop.position.set(0, ch, d / 2);
  const front = new T.Mesh(new T.BoxGeometry(w - .04, ch, .02), acrylic); front.position.set(0, ch / 2, d - .04);
  const back = new T.Mesh(new T.BoxGeometry(w - .04, ch, .02), acrylic); back.position.set(0, ch / 2, .0);
  const sideA = new T.Mesh(new T.BoxGeometry(.02, ch, d - .04), acrylic); sideA.position.set(-w / 2 + .02, ch / 2, d / 2);
  const sideB = sideA.clone(); sideB.position.x = w / 2 - .02;
  const hinge = new T.Mesh(new T.CylinderGeometry(.04, .04, .5, 10), brass); hinge.rotation.z = Math.PI / 2;
  const hinge2 = hinge.clone(); hinge.position.x = -1.5; hinge2.position.x = 1.5;
  const coverHit = new T.Mesh(new T.BoxGeometry(w, .2, d), invisible); coverHit.position.set(0, ch, d / 2);
  cover.add(lidTop, front, back, sideA, sideB, hinge, hinge2, coverHit);
  for (const m of [lidTop, front, back, sideA, sideB]) m.renderOrder = 2;
  group.add(cover);
  return { group, platter, record, label, arm, lift, cover, cue, knob, hits: { arm: armHit, cover: coverHit, cue: cueHit, knob: knobHit, record: recordHit } };
}

// ── the playable deck ─────────────────────────────────────────────────
export interface DeckEvents {
  /** the stylus has come down on the record at a fraction of the side */ play(frac: number): void
  /** the stylus has left the record */ stop(): void
  /** current fraction of the side played (null when silent) */ position(): number | null
  rate(r: number): void
  sound(kind: 'needle' | 'lift' | 'click' | 'cover'): void
  motor(on: boolean): void
}
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

export class TurntableView {
  readonly tt = buildTurntable();
  private renderer: T.WebGLRenderer;
  private scene = new T.Scene();
  /** public for the dev hook (projecting parts to the screen in tests) */
  camera = new T.PerspectiveCamera(32, 1, .1, 100);
  private raf = 0; private last = performance.now();
  private spin = 0; private omega = 0;
  /** what the deck is doing */
  state: 'empty' | 'idle' | 'cueing' | 'playing' | 'lifted' = 'empty';
  private armA = ARM.rest; private armGoal = ARM.rest; private liftU = 1; private liftGoal = 0;
  private coverU = 0; private coverGoal = 0;
  rpm: 33 | 45 = 33;
  private drag: { id: number } | null = null;
  private ray = new T.Raycaster(); private ptr = new T.Vector2();
  private hover = '';
  private ro: ResizeObserver;
  loaded = 0;
  private swap: Promise<void> = Promise.resolve();

  constructor(private host: HTMLElement, private ev: DeckEvents) {
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.toneMapping = T.ACESFilmicToneMapping; this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    host.append(this.renderer.domElement);
    const pm = new T.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; this.scene.environmentIntensity = .35; pm.dispose();
    const key = new T.SpotLight(0xffd2a0, 90, 30, .55, .7, 1.6); key.position.set(-3.5, 8, 4); key.target.position.set(-.3, 0, 0);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0004;
    const rim = new T.DirectionalLight(0x8fb6ff, .6); rim.position.set(5, 3, -6);
    const fill = new T.HemisphereLight(0x2a3550, 0x0b0806, .5);
    const floor = new T.Mesh(new T.CircleGeometry(14, 48), new T.MeshStandardMaterial({ color: 0x0b0806, roughness: .9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -.58; floor.receiveShadow = true;
    this.scene.add(key, key.target, rim, fill, floor, this.tt.group);
    this.tt.record.visible = false;
    this.camera.position.set(0, 6.9, 6.3); this.camera.lookAt(0, -.15, .05);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', e => this.up(e));
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.resize();
    this.raf = requestAnimationFrame(t => this.loop(t));
  }
  dispose() {
    cancelAnimationFrame(this.raf); this.ro.disconnect();
    this.renderer.dispose(); this.renderer.domElement.remove();
    this.ev.motor(false);
  }
  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    // keep the whole deck in view on narrow screens
    this.camera.fov = w / h < 1.15 ? 32 * 1.15 / (w / h) : 32;
    this.camera.updateProjectionMatrix();
  }

  /** Put a record on the deck (the old one goes back to its sleeve first) and play it from the lead-in. */
  load(no: number, label: HTMLCanvasElement) {
    this.swap = this.swap.then(async () => {
      if (this.state === 'playing' || this.state === 'lifted' || this.state === 'cueing') { this.ev.stop(); await this.toRest(); }
      this.coverGoal = 1; await this.until(() => this.coverU > .97);
      const rec = this.tt.record;
      if (rec.visible) { await this.slide(rec, 0, 1); rec.visible = false; }
      const tex = new T.CanvasTexture(label); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
      this.tt.label.material.map?.dispose(); this.tt.label.material.map = tex; this.tt.label.material.needsUpdate = true;
      rec.visible = true; this.loaded = no; this.state = 'idle';
      await this.slide(rec, 1, 0);
      this.ev.sound('click');
      await this.cueAt(0);
    });
    return this.swap;
  }
  /** Lift the arm and return it (playback stops). */
  stop() { this.swap = this.swap.then(async () => { if (this.state !== 'empty' && this.state !== 'idle') { this.ev.stop(); await this.toRest(); } }); return this.swap; }
  toggleCover() { this.coverGoal = this.coverGoal ? 0 : 1; this.ev.sound('cover'); }
  setRpm(r: 33 | 45) { this.rpm = r; this.ev.rate(r === 45 ? 45 / (100 / 3) : 1); this.ev.sound('click'); }
  /** the cue lever: lift the stylus off (silence, the platter keeps turning), or lower it where it is */
  cue() {
    if (this.state === 'playing') { this.state = 'lifted'; this.liftGoal = 1; this.ev.stop(); this.ev.sound('lift'); }
    else if (this.state === 'lifted') { void this.lower(); }
  }

  private async cueAt(frac: number) {
    this.state = 'cueing'; this.liftGoal = 1;
    await this.until(() => this.liftU > .95);
    this.armGoal = angleOfFrac(frac) + (frac <= 0 ? ARM.lead - ARM.out : 0);
    this.ev.motor(true);
    await this.until(() => Math.abs(this.armA - this.armGoal) < .004);
    await this.lower();
  }
  private async lower() {
    this.state = 'cueing'; this.liftGoal = 0;
    await this.until(() => this.liftU < .03);
    this.ev.sound('needle');
    this.state = 'playing';
    this.ev.play(Math.max(0, fracOfAngle(this.armA)));
  }
  private async toRest() {
    this.state = 'cueing'; this.liftGoal = 1;
    await this.until(() => this.liftU > .95);
    this.armGoal = ARM.rest;
    await this.until(() => Math.abs(this.armA - ARM.rest) < .004);
    this.liftGoal = 0; await this.until(() => this.liftU < .03);
    this.state = 'idle'; this.ev.motor(false);
  }
  /** the side ran out: the arm lifts and goes home by itself (an auto-return deck) */
  ended() { if (this.state === 'playing') { this.state = 'cueing'; void this.toRest(); } }

  private until(f: () => boolean) { return new Promise<void>(r => { const t0 = performance.now(); const k = () => (f() || performance.now() - t0 > 6000 ? r() : requestAnimationFrame(k)); k(); }); }
  private slide(rec: T.Object3D, from: number, to: number) {
    return new Promise<void>(r => {
      const t0 = performance.now(), D = 900;
      const k = () => {
        const u = Math.min(1, (performance.now() - t0) / D), e = u * u * (3 - 2 * u), v = from + (to - from) * e;
        // the offset is meant in the deck's frame; the record sits on the turning platter, so undo its turn
        const X = -v * 4.2, Z = -v * 1.2, c = Math.cos(this.spin), s = Math.sin(this.spin);
        rec.position.set(X * c - Z * s, DECK.recY - .006 + Math.sin(v * Math.PI) * .9 + v * .6, X * s + Z * c);
        if (u < 1) requestAnimationFrame(k); else r();
      };
      k();
    });
  }

  // ── pointer ─────────────────────────────────────────────────────────
  private pick(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    this.ray.setFromCamera(this.ptr, this.camera);
    const h = this.tt.hits, list: [string, T.Mesh][] = [['arm', h.arm], ['cue', h.cue], ['knob', h.knob], ['cover', h.cover]];
    let best = '', bestD = Infinity;
    for (const [k, m] of list) { const x = this.ray.intersectObject(m, false)[0]; if (x && x.distance < bestD && (k !== 'cover' || this.coverU < .5)) { best = k; bestD = x.distance; } }
    return best;
  }
  private planeAngle(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    this.ray.setFromCamera(this.ptr, this.camera);
    const p = new T.Vector3(); this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -.56), p);
    this.tt.group.worldToLocal(p);
    return Math.atan2(-(p.x - DECK.px), -(p.z - DECK.pz));
  }
  private down(e: PointerEvent) {
    const k = this.pick(e);
    if (k === 'arm' && this.loaded && this.state !== 'cueing') {
      if (this.state === 'playing') this.ev.stop();
      this.state = 'cueing'; this.liftGoal = 1; this.ev.sound('lift'); this.ev.motor(true);
      this.drag = { id: e.pointerId }; this.renderer.domElement.setPointerCapture(e.pointerId);
    } else if (k === 'cue') { this.ev.sound('click'); this.cue(); }
    else if (k === 'knob') this.setRpm(this.rpm === 33 ? 45 : 33);
    else if (k === 'cover') this.toggleCover();
  }
  private move(e: PointerEvent) {
    if (this.drag) {
      let a = this.planeAngle(e); if (a < 0) a += Math.PI * 2;
      this.armGoal = Math.max(ARM.in, Math.min(ARM.rest, a));
      return;
    }
    const k = this.pick(e);
    if (k !== this.hover) { this.hover = k; this.renderer.domElement.style.cursor = k && (k !== 'arm' || this.loaded) ? (k === 'arm' ? 'grab' : 'pointer') : ''; }
  }
  private up(e: PointerEvent) {
    if (!this.drag || this.drag.id !== e.pointerId) return;
    this.drag = null;
    const a = this.armGoal;
    // set down over the grooves: play from there; anywhere else: back to the rest
    if (a <= ARM.lead + .01) void (async () => { await this.until(() => Math.abs(this.armA - this.armGoal) < .004); await this.lower(); })();
    else void this.toRest();
  }

  private loop(now: number) {
    this.raf = requestAnimationFrame(t => this.loop(t));
    const dt = Math.min(.06, (now - this.last) / 1000); this.last = now;
    const tt = this.tt;
    // platter: 33⅓ or 45 rpm with a little inertia; slows to a stop when the motor is off
    const motorOn = this.state !== 'idle' && this.state !== 'empty';
    const target = motorOn ? (this.rpm === 45 ? 45 : 100 / 3) / 60 * Math.PI * 2 * .5 : 0; // shown at half speed: easier on the eye
    this.omega = damp(this.omega, target, motorOn ? 2.2 : .7, dt);
    this.spin -= this.omega * dt; tt.platter.rotation.y = this.spin;
    // arm follows the music while playing; otherwise eases toward its goal
    if (this.state === 'playing') { const f = this.ev.position(); if (f !== null) this.armGoal = angleOfFrac(f); }
    this.armA = this.drag ? damp(this.armA, this.armGoal, 14, dt) : damp(this.armA, this.armGoal, this.state === 'playing' ? 20 : 3.2, dt);
    if (Math.abs(this.armA - this.armGoal) < .0005) this.armA = this.armGoal;
    tt.arm.rotation.y = this.armA;
    this.liftU = damp(this.liftU, this.liftGoal, 5, dt); if (Math.abs(this.liftU - this.liftGoal) < .002) this.liftU = this.liftGoal;
    tt.lift.rotation.x = .07 * this.liftU;
    tt.cue.rotation.x = -.35 * this.liftU;
    tt.knob.rotation.y = damp(tt.knob.rotation.y, this.rpm === 45 ? -.9 : 0, 8, dt);
    this.coverU = damp(this.coverU, this.coverGoal, 3, dt);
    tt.cover.rotation.x = -1.32 * this.coverU;
    this.renderer.render(this.scene, this.camera);
  }
}

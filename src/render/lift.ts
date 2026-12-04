// The clockwork lift under the lab table (청음실). A disc of the table opens (two leaves slide away under the top) over a
// machine hall: the platform rides four lead screws down into the dark, their pinions all in one 168-tooth ring just
// under the floor, four more pinions in the ring, a motor and a bevel pair below, and on the far wall of the hall a
// cascade of compound gears that steps down into the dark, each stage slower than the last.
// Every part turns from the platform's height by its exact ratio (src/render/lift-machine.json, drawn, phased and
// checked for interference by tools/assets/machine.mjs with @rulecad/gears), so the teeth stay in mesh at every frame
// and nothing turns for show. The screws are the worm's own thread (its axial profile swept along its lead).
import * as T from 'three';
import MACHINE from './lift-machine.json';

const S = .06; // scene units per mm
type Part = (typeof MACHINE.parts)[number];
/** the opening in the table (the ring's teeth show just inside it, its rim stays under the top) */
export const OPENING = 10.35;

function tex(url: string, repeat: number, srgb = false) {
  const t = new T.TextureLoader().load(url);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8;
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  return t;
}
/** a gear's outline (mm loops from the generator) extruded `width` units, centred on its plane */
function extrude(loops: number[][][], width: number, lighten = 0) {
  const [outer, ...holes] = loops;
  const shape = new T.Shape(outer.map(([x, y]) => new T.Vector2(x * S, y * S)));
  for (const h of holes) shape.holes.push(new T.Path(h.map(([x, y]) => new T.Vector2(x * S, y * S))));
  if (lighten) { // spokes: the web between hub and rim cut away, as a clockmaker would
    const n = lighten >= 100 ? 6 : 5, rIn = 1.1, rOut = ((lighten - 2.5) * MACHINE.module / 2 - 7) * S;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2 + .2, a1 = ((k + 1) / n) * Math.PI * 2 - .2, p = new T.Path();
      p.absarc(0, 0, rOut, a0, a1, false); p.absarc(0, 0, rIn, a1 - .12, a0 + .12, true); p.closePath();
      shape.holes.push(p);
    }
  }
  const geo = new T.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: .015, bevelSize: .012, bevelSegments: 2, curveSegments: 8 });
  geo.translate(0, 0, -width / 2);
  return geo;
}
/** The lead screw: the worm's axial thread profile (a trapezoid at the pressure angle) swept along its lead. One lead
 *  long, y up; it repeats seamlessly, so the screw is a stack of these. */
function screwGeometry() {
  const w = MACHINE.screw, p = w.axialPitch, rp = w.pitch / 2, tip = w.tip / 2, root = w.root / 2, t = p / 4, k = Math.tan(w.pressureAngle * Math.PI / 180);
  // u measured from a space's centre: d = distance from the tooth's centre
  const prof = (u: number) => { const m = ((u % p) + p) % p, d = Math.min(m, p - m); return Math.min(tip, Math.max(root, rp + (t - d) / k)); };
  const around = 56, rows = 40, pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const y = j / rows * w.lead;
    for (let i = 0; i <= around; i++) {
      const th = i / around * Math.PI * 2, r = prof(y - w.lead * th / (Math.PI * 2)) * S;
      pos.push(r * Math.cos(th), y * S, -r * Math.sin(th));
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i, b = a + around + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
async function bevelGeometry(url: string) {
  const buf = await (await fetch(url)).arrayBuffer(), head = new Uint32Array(buf, 0, 2), nv = head[0], ni = head[1];
  const v = new Int16Array(buf, 8, nv * 3), i = new Uint16Array(buf, 8 + nv * 6, ni);
  const pos = new Float32Array(nv * 3); for (let k = 0; k < v.length; k++) pos[k] = v[k] / 100 * S;
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(new T.BufferAttribute(i, 1));
  const flat = g.toNonIndexed(); flat.computeVertexNormals(); // faceted, like cut metal
  return flat;
}

export class Lift {
  readonly group = new T.Group();
  /** everything under the floor: drawn only while the leaves are open */
  readonly hall = new T.Group();
  /** the moving platform; whatever rides on it (the board, the record player) is attached here */
  readonly carrier = new T.Group();
  readonly lights: T.PointLight[] = [];
  h = 0; // platform height, scene units (0 = flush with the table, negative = down)
  /** how far it goes down: past the last lamp, into the dark */
  readonly travel = 30;
  private turners: { obj: T.Object3D; p: Part }[] = [];
  private screws!: T.InstancedMesh;
  private screwAt: [number, number][] = [];
  private segs = 0;
  private doors: T.Mesh[] = [];
  private lid!: T.Mesh;
  private top: number;
  private lastTick = 0;
  onTooth: (speed: number) => void = () => {};

  /**
   * @param top table surface height
   * @param inner half-size of the platform (the board and its rulers ride on it)
   * @param slabMat the table's own material, so the platform's top and the leaves are the same wood
   */
  constructor(top: number, inner: number, slabMat: T.Material) {
    this.top = top;
    const base = import.meta.env.BASE_URL + 'lift/';
    const metal = (u: string, r: number) => ({ map: tex(u + '_diff.jpg', r, true), normalMap: tex(u + '_nor_gl.jpg', r), roughnessMap: tex(u + '_rough.jpg', r) });
    const brass = new T.MeshStandardMaterial({ color: 0xc9a35a, metalness: 1, roughness: .34, roughnessMap: tex(base + 'machined_rough.jpg', 1), envMapIntensity: 1.2 });
    const steel = new T.MeshStandardMaterial({ color: 0x9a9da3, metalness: 1, roughness: .36, roughnessMap: brass.roughnessMap });
    const blued = new T.MeshStandardMaterial({ color: 0x343a44, metalness: 1, roughness: .42 });
    const iron = new T.MeshStandardMaterial({ ...metal(base + 'rusty_metal_04', 2), color: 0x6d655c, metalness: .7, roughness: .75 });
    const mats: Record<string, T.Material> = { brass, steel, blued, iron };

    // ── the hall: riveted plate far out on every side, much deeper than the light reaches ─────────────
    const X = 17, Z0 = -12, Z1 = 16, D = 48;
    const wall = new T.MeshStandardMaterial({ ...metal(base + 'metal_plate', 6), color: 0x5d5850, metalness: .5, roughness: .9, side: T.BackSide });
    const hall = new T.Mesh(new T.BoxGeometry(2 * X, D, Z1 - Z0), [wall, wall, new T.MeshBasicMaterial({ visible: false }), wall, wall, wall]);
    hall.position.set(0, top - D / 2 - .02, (Z0 + Z1) / 2); hall.receiveShadow = true; this.hall.add(hall);
    // the underside of the table: black, so the hall reads as a room under the floor
    const ceil = new T.Mesh(new T.RingGeometry(OPENING, 40, 96, 1), new T.MeshBasicMaterial({ color: 0x050403, side: T.DoubleSide }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = top - .4; this.hall.add(ceil);
    // girders: columns at the hall's corners and beams under the floor
    const girder = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new T.Mesh(new T.BoxGeometry(w, h, d), iron); g.position.set(x, y, z); g.castShadow = g.receiveShadow = true; this.hall.add(g); };
    for (const x of [-X + .6, X - .6]) for (const z of [Z0 + .6, Z1 - .6]) girder(.8, D, .8, x, top - D / 2, z);
    for (const z of [-11.2, 11.6]) girder(2 * X, .7, .5, 0, top - .8, z);
    for (const x of [-11.6, 11.6]) girder(.5, .7, Z1 - Z0, x, top - .8, (Z0 + Z1) / 2);
    // darkness by depth: veils of black, one after another, so whatever goes down fades out of sight
    const veil = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .17, depthWrite: false });
    for (let k = 0; k < 16; k++) {
      const v = new T.Mesh(new T.PlaneGeometry(2 * X, Z1 - Z0), veil); v.rotation.x = -Math.PI / 2;
      v.position.set(0, top - 3.2 - k * 1.75, (Z0 + Z1) / 2); v.renderOrder = 2; this.hall.add(v);
    }

    // ── the leaves: two halves of the disc, cut round the platform; they drop a hair and slide away ─────────
    const P = inner + .02;
    for (const side of [1, -1]) {
      const s = new T.Shape(); s.moveTo(0, -OPENING); s.absarc(0, 0, OPENING, -Math.PI / 2, Math.PI / 2, side < 0);
      s.lineTo(0, P); s.lineTo(side * P, P); s.lineTo(side * P, -P); s.lineTo(0, -P); s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: .3, bevelEnabled: false, curveSegments: 48 }), pa = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < pa.count; i++) uv.setXY(i, (pa.getX(i) + 30) / 60, (pa.getY(i) + 30) / 60); // the table's own grain
      g.translate(0, 0, -.3);
      const leaf = new T.Mesh(g, slabMat); leaf.rotation.x = -Math.PI / 2; leaf.position.y = top - .002; leaf.receiveShadow = true; leaf.visible = false;
      leaf.userData.side = side; this.doors.push(leaf); this.group.add(leaf);
    }
    // closed, the floor is one piece: the ring between the platform and the opening, cut from the table's own grain,
    // so no seam shows (the two leaves only appear once it starts to open)
    const lid = new T.Shape(); lid.absarc(0, 0, OPENING + .01, 0, Math.PI * 2, false);
    const notch = new T.Path(); notch.moveTo(-P, -P); notch.lineTo(-P, P); notch.lineTo(P, P); notch.lineTo(P, -P); notch.closePath(); lid.holes.push(notch);
    const lg = new T.ShapeGeometry(lid, 96), lp = lg.attributes.position, luv = lg.attributes.uv;
    for (let i = 0; i < lp.count; i++) luv.setXY(i, (lp.getX(i) + 30) / 60, (lp.getY(i) + 30) / 60);
    this.lid = new T.Mesh(lg, slabMat); this.lid.rotation.x = -Math.PI / 2; this.lid.position.y = top - .002; this.lid.receiveShadow = true;
    this.group.add(this.lid);

    // ── plan: the ring and its pinions, just under the floor ────────────────────────────────────────
    const plan = new T.Group(); plan.rotation.x = -Math.PI / 2; plan.position.y = top - .72; this.hall.add(plan);
    const shapes = fetch(base + 'profiles.json').then(r => r.json() as Promise<Profiles>);
    const gear = (p: Part, width: number, holes: number, pv: T.Object3D) => void shapes.then(pr => {
      const m = new T.Mesh(extrude(p.kind === 'internal' ? pr.ring : pr.spur[p.teeth], width, holes), mats[p.mat]); m.castShadow = m.receiveShadow = true;
      pv.add(m); this.turners.push({ obj: m, p }); this.set(this.h);
    });
    for (const p of MACHINE.parts.filter(q => q.frame === 'plan')) {
      const pv = new T.Group(); pv.position.set(p.pos![0] * S, p.pos![1] * S, 0); plan.add(pv);
      gear(p, p.kind === 'internal' ? .5 : .46, 0, pv);
      if ('screw' in p) this.screwAt.push([p.pos![0] * S, -p.pos![1] * S]);
      else if (p.kind !== 'internal') { // a stub shaft down into a bearing, capped just under the leaves
        const rod = new T.Mesh(new T.CylinderGeometry(.13, .13, 1.4, 16), steel); rod.rotation.x = Math.PI / 2; rod.position.z = -.42; pv.add(rod);
        const cap = new T.Mesh(new T.CylinderGeometry(.26, .26, .08, 20), brass); cap.rotation.x = Math.PI / 2; cap.position.z = .28; pv.add(cap);
        const brg = new T.Mesh(new T.CylinderGeometry(.42, .42, .3, 20), iron); brg.rotation.x = Math.PI / 2; brg.position.z = -1.05; pv.add(brg);
      }
    }
    // the ring's own carriers: four iron brackets from the beams to its rim
    for (let k = 0; k < 8; k++) {
      const a = (k + .5) / 8 * Math.PI * 2, r = (MACHINE.ring.rim / 2) * S + .3;
      girder(.5, .9, .5, r * Math.cos(a), top - .75, r * Math.sin(a));
    }

    // ── the screws: four stacks of one lead each, turning together ─────────────────────────────────
    const lead = MACHINE.screw.lead * S, len = this.travel + 6; this.segs = Math.ceil(len / lead);
    this.screws = new T.InstancedMesh(screwGeometry(), steel, 4 * this.segs); this.screws.castShadow = true; this.screws.frustumCulled = false;
    this.hall.add(this.screws);
    for (const [x, z] of this.screwAt) { // thrust bearings at the top
      const cap = new T.Mesh(new T.CylinderGeometry(.55, .55, .3, 24), brass); cap.position.set(x, top - .32, z); this.hall.add(cap);
    }

    // ── the motor and the bevel pair below the far pinion, and the shaft to the far wall ──────────────
    const far = MACHINE.parts.find(p => 'motor' in p && p.motor)!;
    const fx = far.pos![0] * S, fz = -far.pos![1] * S, apex = MACHINE.bevel.apex * S, Q = new T.Vector3(fx, top - 3.4, fz);
    const vShaft = new T.Mesh(new T.CylinderGeometry(.15, .15, 3.3, 16), steel); vShaft.position.set(fx, top - .72 - 1.65 + .3, fz); this.hall.add(vShaft);
    const motor = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 2.4, 32), blued); motor.position.set(fx, Q.y - apex - 1.9, fz); motor.castShadow = true; this.hall.add(motor);
    for (const dy of [-1.2, 1.2]) { const band = new T.Mesh(new T.CylinderGeometry(1.16, 1.16, .16, 32), brass); band.position.set(fx, motor.position.y + dy, fz); this.hall.add(band); }
    const mShaft = new T.Mesh(new T.CylinderGeometry(.15, .15, 2.2, 16), steel); mShaft.position.set(fx, Q.y - .9, fz); this.hall.add(mShaft);
    const wallZ = Z1 - .5;
    void bevelGeometry(base + 'bevel.bin').then(geo => {
      for (const name of ['bevelA', 'bevelB']) {
        const p = MACHINE.parts.find(q => q.name === name)!, m = new T.Mesh(geo, brass); m.castShadow = true;
        const pv = new T.Group();
        if (name === 'bevelA') { pv.position.set(Q.x, Q.y + apex, Q.z); pv.rotation.x = Math.PI / 2; } // axis down
        else { pv.position.set(Q.x, Q.y, Q.z + apex); pv.rotation.y = Math.PI; } // axis towards the hall
        pv.add(m); this.hall.add(pv); this.turners.push({ obj: m, p });
      }
      this.set(this.h);
    });
    const hLen = wallZ - (Q.z + apex), hShaft = new T.Mesh(new T.CylinderGeometry(.15, .15, hLen, 16), steel);
    hShaft.rotation.x = Math.PI / 2; hShaft.position.set(Q.x, Q.y, Q.z + apex + hLen / 2); this.hall.add(hShaft);

    // ── the far wall: the cascade ───────────────────────────────────────────────────────────────────
    const wf = new T.Group(); wf.rotation.y = Math.PI; wf.position.set(Q.x, Q.y, wallZ); this.hall.add(wf);
    const layerZ = (l: number) => .3 + l * .36, gw = .26;
    for (const p of MACHINE.parts.filter(q => q.frame === 'wall')) {
      const pv = new T.Group(); pv.position.set(p.pos![0] * S, p.pos![1] * S, layerZ(p.layer!)); wf.add(pv);
      gear(p, gw, p.teeth >= 54 ? p.teeth : 0, pv);
      if (!('shaftOf' in p)) {
        const L = layerZ(p.layer!) + gw / 2 + .5, rod = new T.Mesh(new T.CylinderGeometry(.12, .12, L, 16), steel);
        rod.rotation.x = Math.PI / 2; rod.position.set(p.pos![0] * S, p.pos![1] * S, L / 2); wf.add(rod);
        const plate = new T.Mesh(new T.CylinderGeometry(.6, .66, .12, 32), iron); plate.rotation.x = Math.PI / 2; plate.position.set(p.pos![0] * S, p.pos![1] * S, .06); wf.add(plate);
      }
      // a cap on whichever of a shaft's gears is nearest the viewer
      const nearest = !MACHINE.parts.some(q => q.frame === 'wall' && (('shaftOf' in q && q.shaftOf === p.name) || ('shaftOf' in p && (q.name === p.shaftOf || ('shaftOf' in q && q.shaftOf === p.shaftOf)))) && q.layer! > p.layer!);
      if (nearest) { const cap = new T.Mesh(new T.CylinderGeometry(.22, .22, .1, 20), brass); cap.rotation.x = Math.PI / 2; cap.position.set(p.pos![0] * S, p.pos![1] * S, layerZ(p.layer!) + gw / 2 + .5); wf.add(cap); }
    }

    // ── the platform: the table's square of walnut on an oxidised frame, nuts on the four screws ───────
    // its top carries the table's own grain at the same coordinates, so at rest the square does not show either
    const sg = new T.BoxGeometry(2 * P, .5, 2 * P), sp = sg.attributes.position, suv = sg.attributes.uv, sn = sg.attributes.normal;
    for (let i = 0; i < sp.count; i++) if (sn.getY(i) > .5) suv.setXY(i, (sp.getX(i) + 30) / 60, (-sp.getZ(i) + 30) / 60);
    const slab = new T.Mesh(sg, slabMat);
    slab.position.y = -.25 - .003; slab.castShadow = slab.receiveShadow = true; this.slabMesh = slab;
    const frame = new T.Mesh(new T.BoxGeometry(2 * P, .6, 2 * P), iron); frame.position.y = -.8;
    this.carrier.add(slab, frame);
    for (const [x, z] of this.screwAt) {
      const d = Math.hypot(x, z), a = Math.atan2(z, x), reach = d - P * Math.SQRT2 + 1.2;
      const arm = new T.Mesh(new T.BoxGeometry(reach, .4, .5), iron); arm.position.set((d - reach / 2) * Math.cos(a), -1.3, (d - reach / 2) * Math.sin(a)); arm.rotation.y = -a; arm.castShadow = true;
      const nut = new T.Mesh(new T.CylinderGeometry(1.25, 1.25, 1.1, 6), brass); nut.position.set(x, -1.45, z); nut.castShadow = true;
      this.carrier.add(arm, nut);
    }
    this.carrier.position.set(0, top, 0);
    this.group.add(this.carrier, this.hall);

    // ── lamps: two under the floor, two down the far wall; dark until the lift moves ──────────────────
    for (const [x, y, z, k] of [[7.5, -2.2, -7.5, 1], [-8, -2.6, 8.4, 1], [-6, -9, wallZ - 2, .7], [5.5, -18, wallZ - 2.5, .45]] as const) {
      const l = new T.PointLight(0xffb070, 0, 22, 1.6); l.position.set(x, top + y, z); l.userData.k = k; this.lights.push(l); this.group.add(l); // in the always-visible group (dark, not hidden): a light that
      // appears with the hall changes the scene's light count, and every material in view would be compiled again
      const bulb = new T.Mesh(new T.SphereGeometry(.12, 12, 8), new T.MeshBasicMaterial({ color: 0x3a2a18 })); bulb.position.copy(l.position); bulb.userData.bulb = l; this.hall.add(bulb);
    }
    this.set(0);
  }

  /** Move the platform; the leaves, every gear and the screws follow from the height. */
  set(h: number) {
    const prev = this.h; this.h = h;
    this.hall.visible = h < -.0005;
    this.carrier.position.y = this.top + h;
    // the leaves: once the platform has cleared them, a hair down, then away under the top (a cam on the drive)
    const u = Math.min(1, Math.max(0, (-h - .3) / 1.8)), drop = Math.min(1, u / .12), slide = Math.max(0, (u - .12) / .88);
    const ease = slide * slide * (3 - 2 * slide);
    for (const d of this.doors) { d.position.x = d.userData.side * ease * (OPENING + .4); d.position.y = this.top - .002 - .07 * drop; }
    const open = u > 0; this.lid.visible = !open; for (const d of this.doors) d.visible = open;
    const phi = -2 * Math.PI * (h / S) / MACHINE.screw.lead, deg = Math.PI / 180;
    for (const { obj, p } of this.turners) obj.rotation.z = p.base * deg + p.ratio * phi;
    const m = new T.Matrix4(), q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), phi), one = new T.Vector3(1, 1, 1), at = new T.Vector3();
    const lead = MACHINE.screw.lead * S;
    let n = 0;
    for (const [x, z] of this.screwAt) for (let k = 0; k < this.segs; k++) {
      at.set(x, this.top - .45 - (k + 1) * lead, z); this.screws.setMatrixAt(n++, m.compose(at, q, one));
    }
    this.screws.instanceMatrix.needsUpdate = true;
    // a quarter turn of the screws: the ratchet on the ring ticks (the caller makes it a sound)
    const tick = Math.floor(phi / (Math.PI / 2));
    if (tick !== this.lastTick) { this.lastTick = tick; this.onTooth(Math.abs(h - prev)); }
  }
  private slabMesh!: T.Mesh;
  slab(mat: T.Material) { if (this.slabMesh) this.slabMesh.material = mat; for (const d of this.doors) d.material = mat; if (this.lid) this.lid.material = mat; }
  /** Hall lamps on (0..1). */
  glow(u: number) {
    for (const l of this.lights) l.intensity = 30 * u * l.userData.k;
    this.hall.traverse(o => { if (o.userData.bulb) ((o as T.Mesh).material as T.MeshBasicMaterial).color.setRGB(.23 + .77 * u, .16 + .6 * u, .09 + .35 * u); });
  }
}

type Profiles = { ring: number[][][]; spur: Record<string, number[][][]> };

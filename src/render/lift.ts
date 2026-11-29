// The clockwork lift under the lab table (청음실). A square of the table is the top of a platform; when it goes, the
// platform sinks into an iron-lined shaft on a roller chain, and the drive that moves it is in plain view on the far
// wall: the chain sprocket and a 54-tooth wheel on one shaft, an 18/36 compound beside it, a 17-tooth motor pinion.
// Every gear turns from the platform's height by its exact ratio (src/render/lift-gears.json, drawn and checked by
// @rulecad/gears), so the teeth stay in mesh at every frame and nothing turns for show.
import * as T from 'three';
import DRIVE from './lift-gears.json';

const S = .06; // scene units per mm (a module of 2 mm becomes 0.12)
type Gear = (typeof DRIVE.gears)[number];

function tex(url: string, repeat: number, srgb = false) {
  const t = new T.TextureLoader().load(url);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8;
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  return t;
}
/** a gear's teeth as an extruded involute outline, with a hub and spokes cut by its bore only (the teeth are the part) */
function gearGeometry(g: Gear, width: number) {
  const [outer, ...holes] = g.loops;
  const shape = new T.Shape(outer.map(([x, y]) => new T.Vector2(x * S, y * S)));
  for (const h of holes) shape.holes.push(new T.Path(h.map(([x, y]) => new T.Vector2(x * S, y * S))));
  // lightening holes in the big wheels, as a clockmaker would cut them
  if (g.teeth >= 36) {
    const n = g.teeth >= 54 ? 6 : 5, rIn = (10 + 6) * S, rOut = (g.root / 2 - 6) * S;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2 + .16, a1 = ((k + 1) / n) * Math.PI * 2 - .16, p = new T.Path();
      p.absarc(0, 0, rOut, a0, a1, false); p.absarc(0, 0, rIn + .02, a1 - .05, a0 + .05, true); p.closePath();
      shape.holes.push(p);
    }
  }
  const geo = new T.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: .012, bevelSize: .01, bevelSegments: 2, curveSegments: 6 });
  geo.translate(0, 0, -width / 2);
  return geo;
}

export interface LiftEvents { tooth(speed: number): void }

export class Lift {
  readonly group = new T.Group();
  /** the moving platform; whatever rides on it (the board, the record player) is attached here */
  readonly carrier = new T.Group();
  readonly lights: T.PointLight[] = [];
  h = 0; // platform height, scene units (0 = flush with the table, negative = down)
  private drive = new T.Group();
  private parts: { obj: T.Object3D; g: Gear }[] = [];
  private chain!: T.InstancedMesh;
  private chainLen = 0; private run = 0;
  private lastTooth = 0;
  readonly travel: number;
  onTooth: (speed: number) => void = () => {};

  /**
   * @param top table surface height
   * @param inner half-size of the platform (the hole in the table)
   * @param slabMat the table's own material, so the platform's top is the same wood
   */
  constructor(top: number, inner: number, slabMat: T.Material) {
    const gap = 1.35, zW = inner + gap, depth = 17;
    const metal = (u: string) => ({ map: tex(u + '_diff.jpg', 3, true), normalMap: tex(u + '_nor_gl.jpg', 3), roughnessMap: tex(u + '_rough.jpg', 3) });
    const base = import.meta.env.BASE_URL + 'lift/';
    // the shaft: riveted iron plate, open at the top; the far wall is set back to make room for the drive
    const wall = new T.MeshStandardMaterial({ ...metal(base + 'metal_plate'), color: 0x8a8378, metalness: .55, roughness: .9, side: T.BackSide });
    const w = inner + .3, shaft = new T.Mesh(new T.BoxGeometry(2 * w, depth, w + zW), [wall, wall, new T.MeshBasicMaterial({ visible: false }), wall, wall, wall]);
    shaft.position.set(0, top - depth / 2 - .01, (zW - w) / 2); shaft.receiveShadow = true;
    this.group.add(shaft);
    // the platform: the table's square of walnut on an oxidised steel frame
    const slab = new T.Mesh(new T.BoxGeometry(2 * inner - .02, .5, 2 * inner - .02), slabMat);
    slab.position.y = -.25 - .003; slab.castShadow = slab.receiveShadow = true; this.slabMesh = slab;
    const iron = new T.MeshStandardMaterial({ ...metal(base + 'rusty_metal_04'), color: 0x6d655c, metalness: .7, roughness: .75 });
    const frame = new T.Mesh(new T.BoxGeometry(2 * inner, .6, 2 * inner), iron); frame.position.y = -.8;
    this.carrier.add(slab, frame);
    this.carrier.position.set(0, top, 0);
    this.group.add(this.carrier);
    // the drive, on the far wall. Local frame: +x to the viewer's right, +y up, +z off the wall towards the viewer
    this.drive.rotation.y = Math.PI; this.drive.position.set(0, top, zW);
    const brass = new T.MeshStandardMaterial({ color: 0xc9a35a, metalness: 1, roughness: .34, roughnessMap: tex(base + 'machined_rough.jpg', 1), envMapIntensity: 1.2 });
    const steel = new T.MeshStandardMaterial({ color: 0x9a9da3, metalness: 1, roughness: .38, roughnessMap: brass.roughnessMap });
    const blued = new T.MeshStandardMaterial({ color: 0x3a3f48, metalness: 1, roughness: .42 });
    const g1 = DRIVE.gears.find(g => g.name === 'G1')!;
    const y0 = -(g1.tip / 2) * S - .3; // the big wheel just clears the underside of the table
    const layerZ = (l: number) => .22 + l * .34, width = .26;
    for (const g of DRIVE.gears) {
      const mat = g.name === 'S' || g.name === 'B' ? steel : g.name === 'M' ? blued : brass;
      const m = new T.Mesh(gearGeometry(g, width), mat); m.castShadow = m.receiveShadow = true;
      const pivot = new T.Group(); pivot.position.set(g.pos[0] * S, y0 + g.pos[1] * S, layerZ(g.layer)); pivot.add(m);
      this.drive.add(pivot); this.parts.push({ obj: pivot, g });
    }
    // shafts, bearing plates and the motor
    const shafts: [number, number, number][] = [[0, 0, 2], [-72, 0, 1], [0, -DRIVE.run, 2], [-72, -53, 0]];
    for (const [x, y, l] of shafts) {
      const len = layerZ(l) + width / 2 + .18, rod = new T.Mesh(new T.CylinderGeometry(.11, .11, len, 20), steel);
      rod.rotation.x = Math.PI / 2; rod.position.set(x * S, y0 + y * S, len / 2); rod.castShadow = true;
      const cap = new T.Mesh(new T.CylinderGeometry(.2, .2, .08, 24), brass); cap.rotation.x = Math.PI / 2; cap.position.set(x * S, y0 + y * S, len);
      const plate = new T.Mesh(new T.CylinderGeometry(.55, .6, .1, 32), iron); plate.rotation.x = Math.PI / 2; plate.position.set(x * S, y0 + y * S, .05);
      this.drive.add(rod, cap, plate);
    }
    // the chain: a loop of links over the two sprockets
    const rS = DRIVE.sprocketRadius, pitch = DRIVE.chainPitch;
    const n = Math.round((2 * DRIVE.run + 2 * Math.PI * rS) / pitch);
    this.chainLen = n * pitch; this.run = (this.chainLen - 2 * Math.PI * rS) / 2;
    const link = new T.BoxGeometry(pitch * S * 1.02, .15, width + .08);
    this.chain = new T.InstancedMesh(link, blued, n); this.chain.castShadow = true;
    this.chain.position.set(0, y0, layerZ(2)); // in the sprockets' plane: the teeth come up between the rollers
    this.drive.add(this.chain);
    // the platform hangs on the chain's right run by a hanger (world x is mirrored by the drive's turn): an iron strap
    // from the frame down past the sprocket to the run, between the platform's edge and the chain
    const hang = -y0 + .5 - .6, hanger = new T.Mesh(new T.BoxGeometry(.22, hang, .16), iron);
    hanger.position.set(-rS * S, -.6 - hang / 2, inner + .22); hanger.castShadow = true;
    const clamp = new T.Mesh(new T.BoxGeometry(.5, .3, .3), iron); clamp.position.set(-rS * S, y0 - .5, inner + .34);
    const arm = new T.Mesh(new T.BoxGeometry(.22, .16, .5), iron); arm.position.set(-rS * S, -.7, inner + .1);
    this.carrier.add(hanger, clamp, arm);
    this.group.add(this.drive);
    // warm work lamps inside the shaft, dark until the lift moves
    for (const [x, y] of [[4.2, -2.2], [-4.4, -6.5]] as const) {
      const l = new T.PointLight(0xffb070, 0, 12, 2); l.position.set(x, top + y, zW - 1.1); this.lights.push(l); this.group.add(l);
      const bulb = new T.Mesh(new T.SphereGeometry(.09, 12, 8), new T.MeshBasicMaterial({ color: 0x3a2a18 })); bulb.position.copy(l.position); bulb.userData.bulb = l; this.group.add(bulb);
    }
    this.travel = this.run * S - 1.4; // the hanger stops well above the bottom sprocket
    this.group.userData.top = top;
    this.set(0);
  }

  /** Move the platform; every gear and link follows from the height. */
  set(h: number) {
    const prev = this.h; this.h = h;
    this.carrier.position.y = this.group.userData.top + h;
    const hmm = h / S, rS = DRIVE.sprocketRadius, deg = Math.PI / 180;
    const thetaS = hmm / rS; // radians; the right run moves with the platform
    for (const { obj, g } of this.parts) obj.rotation.z = g.base * deg + g.ratio * thetaS;
    // links along the loop, starting at the top of the right run (the drive's local +x side)
    const m = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), z = new T.Vector3(0, 0, 1), one = new T.Vector3(1, 1, 1);
    const n = this.chain.count, run = this.run;
    for (let k = 0; k < n; k++) {
      let u = (((k * DRIVE.chainPitch - hmm) % this.chainLen) + this.chainLen) % this.chainLen, x: number, y: number, a: number;
      if (u < run) { x = rS; y = -u; a = -Math.PI / 2; }
      else if ((u -= run) < Math.PI * rS) { const t = u / rS; x = rS * Math.cos(t); y = -run - rS * Math.sin(t); a = Math.atan2(-Math.cos(t), -Math.sin(t)); }
      else if ((u -= Math.PI * rS) < run) { x = -rS; y = -run + u; a = Math.PI / 2; }
      else { u -= run; const t = u / rS; x = -rS * Math.cos(t); y = rS * Math.sin(t); a = Math.atan2(Math.cos(t), Math.sin(t)); }
      p.set(x * S, y * S, 0); q.setFromAxisAngle(z, a);
      this.chain.setMatrixAt(k, m.compose(p, q, one));
    }
    this.chain.instanceMatrix.needsUpdate = true;
    // a tooth of the big wheel passing: the ratchet ticks (the caller turns it into sound)
    const tooth = Math.floor(thetaS / (Math.PI * 2 / 54));
    if (tooth !== this.lastTooth) { this.lastTooth = tooth; this.onTooth(Math.abs(h - prev)); }
  }
  private slabMesh!: T.Mesh;
  slab(mat: T.Material) { if (this.slabMesh) this.slabMesh.material = mat; }
  /** Shaft lamps on (0..1). */
  glow(u: number) {
    for (const l of this.lights) l.intensity = 26 * u;
    this.group.traverse(o => { if (o.userData.bulb) ((o as T.Mesh).material as T.MeshBasicMaterial).color.setRGB(.23 + .77 * u, .16 + .6 * u, .09 + .35 * u); });
  }
}

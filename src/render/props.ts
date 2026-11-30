// Props of the night lab, imported (sealed like the record players: their licences are the authors', not ours).
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { openSealed } from './sealed';

const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(import.meta.env.BASE_URL + 'decoders/draco/'));

/** The Victorian telephone: its Blender materials were procedural, so they are given real ones here by name. */
const PHONE: Record<string, (m: T.MeshStandardMaterial) => void> = {
  Black: m => { m.roughnessMap = m.map; m.map = null; m.color.set(0x15110e); m.metalness = .15; m.roughness = .32; },
  Black_Numbers: m => { m.color.set(0x9a8d7a); m.metalness = .05; m.roughness = .45; },
  Gold: m => { m.color.set(0xc9a35a); m.metalness = 1; m.roughness = .3; },
  metal: m => { m.color.set(0x9a9da3); m.metalness = 1; m.roughness = .35; },
  Rubber: m => { m.color.set(0x141210); m.roughness = .85; },
  Wire: m => { m.roughnessMap = m.map; m.map = null; m.color.set(0x3a2a1c); m.roughness = .9; },
  Wood: m => { m.roughness = .55; },
  '': m => { m.color.set(0xe8dfcf); m.roughness = .38; m.metalness = 0; },
};

export async function loadPhone(): Promise<T.Object3D> {
  const g = await loader.parseAsync(await openSealed(import.meta.env.BASE_URL + 'models/phone.bin'), '');
  g.scene.traverse(o => {
    const m = o as T.Mesh; if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    for (const mat of ([] as T.Material[]).concat(m.material)) PHONE[mat.name]?.(mat as T.MeshStandardMaterial);
  });
  return g.scene;
}

/**
 * The valve steam engine (a horizontal mill engine, from an STL: tools/assets/export-steam.py regrouped its parts by
 * what they do, each moving group with its origin on its pivot). It runs as a real slider-crank: the crank turns, the
 * connecting rod follows the crank pin, the crosshead and piston rod slide in the guide, the camshaft turns 1:1 with
 * the crank (bevel gears), and the governor spins on its spindle. `update(dt, goal)` brings the flywheel towards `goal`
 * radians per second with the inertia a flywheel has.
 */
export interface SteamEngine { obj: T.Object3D; update(dt: number, goal: number): boolean; omega: number }
export async function loadSteam(): Promise<SteamEngine> {
  const g = await loader.parseAsync(await openSealed(import.meta.env.BASE_URL + 'models/steam.bin'), '');
  // no shadows of its own: it stands beyond the reach of the lamp's shadow map (casting would only cost frames)
  g.scene.traverse(o => { const m = o as T.Mesh; if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; for (const mat of ([] as T.Material[]).concat(m.material)) (mat as T.MeshStandardMaterial).envMapIntensity = 1.2; } });
  const n = (k: string) => g.scene.getObjectByName(k) ?? null;
  const fly = n('FLY'), rod = n('ROD'), xhead = n('XHEAD'), cam = n('CAM'), gov = n('GOV'), pin = n('PIN');
  if (!fly || !rod || !xhead || !pin) return { obj: g.scene, omega: 0, update: () => false };
  // the geometry at rest (glTF axes: the crank turns about z; crank and crosshead move in the x-y plane)
  const C = fly.position.clone(), p0 = pin.position.clone(), H0 = rod.position.clone();
  const P0 = new T.Vector2(C.x + p0.x, C.y + p0.y), L = Math.hypot(P0.x - H0.x, P0.y - H0.y);
  const rod0 = Math.atan2(P0.y - H0.y, P0.x - H0.x), x0 = xhead.position.x;
  let theta = 0, govA = 0;
  const e: SteamEngine = {
    obj: g.scene, omega: 0,
    update(dt, goal) {
      e.omega += (goal - e.omega) * Math.min(1, dt * (goal > e.omega ? .9 : .45)); // a heavy wheel: slow to wind up, slower to run down
      if (Math.abs(e.omega) < 1e-4) return false;
      theta += e.omega * dt;
      const c = Math.cos(theta), s = Math.sin(theta);
      const px = C.x + p0.x * c - p0.y * s, py = C.y + p0.x * s + p0.y * c;
      const hx = px - Math.sqrt(Math.max(0, L * L - (py - H0.y) ** 2));
      fly.rotation.z = theta;
      xhead.position.x = x0 + (hx - H0.x);
      rod.position.x = hx; rod.rotation.z = Math.atan2(py - H0.y, px - hx) - rod0;
      if (cam) cam.rotation.x = -theta;
      if (gov) { govA += e.omega * dt * 1.6; gov.rotation.y = govA; }
      return true;
    },
  };
  return e;
}

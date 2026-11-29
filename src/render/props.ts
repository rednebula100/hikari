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

/** The valve steam engine (a model engineer's engine, from an STL: its parts were given iron, brass and steel in
 *  tools/assets/export-steam.py). Its flywheel turns about its own axis (the FLY node; the axis is local z). */
export async function loadSteam(): Promise<{ obj: T.Object3D; fly: T.Object3D | null }> {
  const g = await loader.parseAsync(await openSealed(import.meta.env.BASE_URL + 'models/steam.bin'), '');
  g.scene.traverse(o => { const m = o as T.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; for (const mat of ([] as T.Material[]).concat(m.material)) (mat as T.MeshStandardMaterial).envMapIntensity = 1.1; } });
  return { obj: g.scene, fly: g.scene.getObjectByName('FLY') ?? null };
}


// 월드 — where the board stands. The lab is built by the stage; these are the places beyond it.
// Each world is a group (sky dome / surfaces / platform) plus a lighting recipe. Board, pieces, chalk and physics
// are shared. Shaders are hand-written and cheap: one sky dome and one surface each, no reflection passes.
import * as T from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { FFTOcean } from './ocean';
import type { CloudPipeline } from './cloudworld';

export type WorldId = 'lab' | 'sea' | 'clouds' | 'aurora' | 'orbit' | 'wr104' | 'club';
export const WORLDS: { id: WorldId; name: string; sub: string }[] = [
  { id: 'lab', name: '밤의 실험실', sub: '텅스텐 램프 한 개' },
  { id: 'sea', name: '해 질 녘의 바다', sub: '수평선 위 작은 배' },
  { id: 'clouds', name: '달빛 구름 위', sub: '구름바다 위의 대리석 단' },
  { id: 'aurora', name: '오로라 빙원', sub: '북쪽 하늘이 흐른다' },
  { id: 'orbit', name: '궤도', sub: '발아래 푸른 행성' },
  { id: 'wr104', name: 'WR 104', sub: '울프-레이에 별의 바람개비' },
  { id: 'club', name: '심야의 재즈 클럽', sub: '조명 하나, 무대 위의 대국' },
];
/** Problem tier → world: the higher the stars, the farther away the board is set. */
export const TIER_WORLD: WorldId[] = ['lab', 'lab', 'sea', 'sea', 'clouds', 'clouds', 'aurora', 'aurora', 'orbit', 'wr104'];

export interface Lighting {
  key: number; keyI: number; keyPos: [number, number, number]; keyAngle: number; penumbra: number
  rim: number; rimI: number; rimPos: [number, number, number]
  sky: number; gnd: number; hemiI: number
  fog: number; fogD: number; exposure: number; bg: number; env: number
}
export interface Built {
  group: T.Group; ground: T.Object3D; light: Lighting
  /** Half-size (squares) of solid ground around the board; 0 or absent = open air, pieces fall off the edge. */
  floor?: number
  /** Lowest camera pitch (radians) that keeps the camera clear of the world's own geometry. */
  minPitch?: number
  /** Farthest camera distance for the same reason. */
  maxDist?: number
  update(t: number, renderer?: T.WebGLRenderer): void
  /** Heavy worlds load assets / compile pipelines here; the UI shows a loading screen meanwhile. */
  prepare?(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, progress: (f: number) => void): Promise<void>
  setQuality?(q: string): void
  /** Worlds with their own render pipeline (post-processing) take over the frame. */
  render?(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera): void
  enter?(renderer: T.WebGLRenderer): void
  leave?(renderer: T.WebGLRenderer): void
  resize?(w: number, h: number): void
}

const GLSL = /* glsl */`
float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a*n2(p); p = p*2.03 + vec2(1.7, 9.2); a *= .5; } return v; }
float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbmS(vec3 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a*n3(p); p = p*2.05 + vec3(1.7, 9.2, 3.1); a *= .5; } return v; }
float fbm3(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 3; i++){ v += a*n2(p); p = p*2.03 + vec2(1.7, 9.2); a *= .5; } return v; }
vec3 stars(vec3 d, float dens, float t){
  vec2 uv = vec2(atan(d.z, d.x) / 6.2832 + .5, asin(clamp(d.y, -1., 1.)) / 3.1416 + .5) * vec2(900., 450.);
  vec2 c = floor(uv), f = fract(uv) - .5;
  float r = h1(c), on = step(1. - dens, r);
  float tw = .65 + .35*sin(t*1.7 + r*80.);
  float b = on * smoothstep(.16 + .14*h1(c+7.), 0., length(f)) * tw * (0.4 + 1.6*h1(c+2.));
  return b * mix(vec3(.78,.86,1.), vec3(1.,.88,.74), h1(c+3.));
}`;
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const VS_WORLD = 'varying vec3 wp; void main(){ vec4 w = modelMatrix*vec4(position,1.); wp = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }';
const VS_DIR = 'varying vec3 vd; void main(){ vd = normalize(position); vec4 w = modelMatrix*vec4(position,1.); gl_Position = projectionMatrix*viewMatrix*w; gl_Position.z = gl_Position.w*.99999; }';

function dome(frag: string, uniforms: Record<string, T.IUniform>) {
  const m = new T.Mesh(new T.SphereGeometry(500, 64, 32), new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, ...uniforms }, vertexShader: VS_DIR, fragmentShader: GLSL + frag, side: T.BackSide, depthWrite: false, fog: false,
  }));
  m.renderOrder = -10; m.frustumCulled = false;
  return m;
}
function surface(frag: string, uniforms: Record<string, T.IUniform>, size = 1400, transparent = false) {
  const m = new T.Mesh(new T.PlaneGeometry(size, size), new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, ...uniforms }, vertexShader: VS_WORLD, fragmentShader: GLSL + frag, transparent, depthWrite: !transparent, fog: false,
  }));
  m.rotation.x = -Math.PI / 2; m.frustumCulled = false;
  return m;
}
const c3 = (hex: number) => new T.Color(hex);
const dir = (x: number, y: number, z: number) => new T.Vector3(x, y, z).normalize();
const shadowed = (o: T.Object3D) => { o.traverse(x => { if ((x as T.Mesh).isMesh) { x.castShadow = true; x.receiveShadow = true; } }); return o; };

function plankTexture(base: string, line: string) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; const g = cv.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 42) {
    g.fillStyle = `rgba(0,0,0,${.18 + Math.random() * .12})`; g.fillRect(x, 0, 2, 512);
    for (let i = 0; i < 18; i++) { g.strokeStyle = `rgba(255,220,170,${Math.random() * .05})`; g.beginPath(); const xx = x + 4 + Math.random() * 34; g.moveTo(xx, 0); g.bezierCurveTo(xx + 6, 160, xx - 6, 340, xx + 3, 512); g.stroke(); }
    const j = Math.random() * 512; g.fillStyle = line; g.fillRect(x, j, 42, 2);
  }
  const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// ── ★3–4 해 질 녘의 바다 ───────────────────────────────────────────────
function sea(top: number): Built {
  const g = new T.Group(), far = new T.Group(); g.add(far);
  const sunDir = dir(0, Math.sin(2.6 * Math.PI / 180), 1);
  const sky = new Sky(); sky.scale.setScalar(480);
  const u = sky.material.uniforms;
  u.turbidity.value = 6.5; u.rayleigh.value = 2.4; u.mieCoefficient.value = .006; u.mieDirectionalG.value = .86; u.sunPosition.value.copy(sunDir);
  sky.renderOrder = -10; sky.frustumCulled = false;
  // FFT ocean ported from dli/waves (MIT) — see ocean.ts
  const fft = new FFTOcean({ wind: [7, 9], choppiness: 1.4, sunDir, horizon: c3(0xf08a52), zenith: c3(0x37548a), deep: c3(0x0f2e44), sunCol: c3(0xffd59a) });
  const ocean = fft.mesh; ocean.userData.fft = fft;
  ocean.position.y = top - 1.15;
  far.add(sky, ocean);
  // the little boat: a hull and a deck cut from the same outline, a lantern at the bow
  const outline = (s: number) => { const sh = new T.Shape(); sh.moveTo(-5.6 * s, -8 * s); sh.lineTo(5.6 * s, -8 * s); sh.quadraticCurveTo(6.4 * s, 4 * s, 0, 12 * s); sh.quadraticCurveTo(-6.4 * s, 4 * s, -5.6 * s, -8 * s); return sh; };
  const hull = new T.Mesh(new T.ExtrudeGeometry(outline(1), { depth: 2.6, bevelEnabled: true, bevelSize: .25, bevelThickness: .25, bevelSegments: 2, curveSegments: 24 }), new T.MeshStandardMaterial({ color: 0x2a1610, roughness: .6 }));
  hull.rotation.x = Math.PI / 2; hull.position.y = top - .3;
  const deck = new T.Mesh(new T.ExtrudeGeometry(outline(.94), { depth: .3, bevelEnabled: false, curveSegments: 24 }), new T.MeshStandardMaterial({ map: plankTexture('#6b4a30', 'rgba(0,0,0,.25)'), roughness: .75 }));
  (deck.material as T.MeshStandardMaterial).map!.repeat.set(.09, .09);
  deck.rotation.x = Math.PI / 2; deck.position.y = top;
  const rail = new T.Shape(); rail.add(outline(1)); rail.holes.push(outline(.93) as unknown as T.Path);
  const gun = new T.Mesh(new T.ExtrudeGeometry(rail, { depth: .45, bevelEnabled: false, curveSegments: 24 }), new T.MeshStandardMaterial({ color: 0x3b2216, roughness: .5 }));
  gun.rotation.x = Math.PI / 2; gun.position.y = top + .45;
  const post = new T.Mesh(new T.CylinderGeometry(.06, .08, 2.6, 8), new T.MeshStandardMaterial({ color: 0x2a1a10 })); post.position.set(0, top + 1.3, 10);
  const lamp = new T.Mesh(new T.SphereGeometry(.18, 16, 12), new T.MeshBasicMaterial({ color: 0xffd28a, toneMapped: false })); lamp.position.set(0, top + 2.65, 10);
  const pl = new T.PointLight(0xffb060, 9, 10, 1.6); pl.position.copy(lamp.position);
  const boat = new T.Group(); boat.add(shadowed(hull), shadowed(deck), shadowed(gun), post, lamp, pl); g.add(boat);
  return {
    group: g, ground: boat, minPitch: .8, maxDist: 25, floor: 30,
    light: { key: 0xffd6a8, keyI: 250, keyPos: [2, 11, -3], keyAngle: .9, penumbra: 1, rim: 0xff9a55, rimI: 1.6, rimPos: [0, 3, 40], sky: 0x8090c0, gnd: 0x3a2414, hemiI: .6, fog: 0xc98a6a, fogD: .0, exposure: .62, bg: 0x1a1420, env: .35 },
    // the real ship: Poly Haven "Ship Pinnace" (CC0) — beam ≈ 2.4 boards, masts far above the camera
    async prepare(_r, _scene, _cam, progress) {
      if (boat.userData.ship) return;
      const base = import.meta.env.BASE_URL, draco = new DRACOLoader().setDecoderPath(base + 'decoders/draco/');
      const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(base + 'assets/pinnace.glb', e => { if (e.total) progress(e.loaded / e.total * .9); });
      draco.dispose();
      const ship = gltf.scene;
      // at anchor: sails furled (they would hang right where the player's camera sits); masts and rigging stay
      ship.traverse(o => { const m = o as T.Mesh; if (m.isMesh) { m.castShadow = !/rigging/.test(m.name); m.receiveShadow = true; if (/sails/.test(m.name)) m.visible = false; } });
      // measured offline from the model (scene units): the waist between the main and fore masts is mast-free,
      // the main deck there is flat at y 2.98, and the ship's boat stowed on it (x ±2, z 1..5.8) is cleared away
      const DECK = 2.98, SPOT = new T.Vector3(0, DECK, 3.4)
      const size = new T.Box3().setFromObject(ship).getSize(new T.Vector3())
      const S = 62 / size.x; ship.scale.setScalar(S) // a big ship: the board is a crate on its main deck
      // the camera stands aft and looks forward over the board to the foremast and the forecastle
      ship.rotation.y = Math.PI; ship.updateMatrixWorld(true)
      const at = ship.localToWorld(SPOT.clone())
      ship.position.set(-at.x, top - at.y, -at.z); ship.updateMatrixWorld(true)
      // remove the stowed boat (and the rope ends above it) with a clipping box: only fragments inside all six planes vanish
      const cut = new T.Box3().setFromPoints([new T.Vector3(-2.1, DECK + .03, .9), new T.Vector3(2.1, 9, 5.9)].map(v => ship.localToWorld(v)))
      const planes = [
        new T.Plane(new T.Vector3(1, 0, 0), -cut.max.x), new T.Plane(new T.Vector3(-1, 0, 0), cut.min.x),
        new T.Plane(new T.Vector3(0, 1, 0), -cut.max.y), new T.Plane(new T.Vector3(0, -1, 0), cut.min.y),
        new T.Plane(new T.Vector3(0, 0, 1), -cut.max.z), new T.Plane(new T.Vector3(0, 0, -1), cut.min.z),
      ]
      _r.localClippingEnabled = true
      ship.traverse(o => { const m = o as T.Mesh; if (m.isMesh) for (const mat of [m.material].flat() as T.Material[]) { mat.clippingPlanes = planes; mat.clipIntersection = true; mat.clipShadows = true } })
      // the boat stood over the cargo hatch: close it with a plank lid the board can rest on
      const lidMat = new T.MeshStandardMaterial({ map: plankTexture('#3b2c22', 'rgba(0,0,0,.35)'), roughness: .85 })
      const lidC = ship.localToWorld(new T.Vector3(0, DECK, 3.4)), lidSize = cut.getSize(new T.Vector3())
      lidMat.map!.wrapS = lidMat.map!.wrapT = T.RepeatWrapping; lidMat.map!.repeat.set(lidSize.x / 9, lidSize.z / 9)
      const lid = shadowed(new T.Mesh(new T.BoxGeometry(lidSize.x, .3, lidSize.z), lidMat)); lid.position.set(lidC.x, top - .14, lidC.z)
      lid.receiveShadow = true
      ship.userData.deck = top
      boat.clear(); boat.add(ship, lid); boat.add(pl); pl.position.set(0, top + 5, 14)
      boat.userData.ship = ship
      // the waterline sits ~3 m below the main deck
      ocean.position.y = top - 2.5 * S
      progress(1);
    },
    update(t, r) {
      if (r) fft.update(r, t * 1000);
      // the sea and the sky roll; the boat — and the board — stay level for play
      far.rotation.z = Math.sin(t * .45) * .012; far.rotation.x = Math.sin(t * .31) * .008;
      (pl as T.PointLight).intensity = 8 + Math.sin(t * 9) * .4 + Math.sin(t * 23) * .3;
    },
  };
}

// ── ★5–6 달빛 구름 위 ─────────────────────────────────────────────────
function clouds(top: number): Built {
  const g = new T.Group();
  const moon = dir(-.3, .16, 1);
  const sky = dome(/* glsl */`
    uniform float t; uniform vec3 moon; varying vec3 vd;
    void main(){
      vec3 d = normalize(vd); float e = d.y;
      vec3 col = mix(vec3(.035,.05,.1), vec3(.008,.012,.035), smoothstep(-.1, .6, e));
      col += stars(d, .05, t) * smoothstep(-.05, .15, e);
      float m = dot(d, moon);
      vec3 q = d - moon*m; float rr = length(q) / .055;
      float disc = smoothstep(1., .97, rr);
      float maria = fbm(q.xy*60. + 3.) * .35;
      col = mix(col, vec3(1., .97, .9)*(1.05 - maria), disc);
      col += vec3(.55,.62,.85) * (pow(max(m, 0.), 900.)*.8 + pow(max(m, 0.), 60.)*.18 + pow(max(m, 0.), 8.)*.05);
      gl_FragColor = vec4(col, 1.);${OUT}}`, { moon: { value: moon } });
  const slab = new T.Mesh(new T.BoxGeometry(12, .8, 12), new T.MeshStandardMaterial({ color: 0x23252c, roughness: .22, metalness: .1 })); slab.position.y = top - .4;
  const trim = new T.Mesh(new T.BoxGeometry(12.3, .14, 12.3), new T.MeshStandardMaterial({ color: 0xb59252, metalness: .95, roughness: .3 })); trim.position.y = top - .06;
  const under = new T.Mesh(new T.BoxGeometry(11.4, .5, 11.4), new T.MeshStandardMaterial({ color: 0x15161b, roughness: .5, metalness: .2 })); under.position.y = top - 1.05;
  const ground = new T.Group(); ground.add(shadowed(slab), shadowed(trim), under);
  g.add(sky, ground);
  // takram volumetric clouds + physical sky (MIT), loaded the first time this world is drawn
  let pipe: CloudPipeline | null = null, loading = false, active = false, size: [number, number] = [1, 1], quality = 'auto';
  return {
    group: g, ground, floor: 6,
    light: { key: 0xd2dcff, keyI: 170, keyPos: [-3, 12, 3], keyAngle: .95, penumbra: 1, rim: 0xb4c4ff, rimI: 1.2, rimPos: [-12, 6, 40], sky: 0x2a3c6a, gnd: 0x0a0c18, hemiI: .45, fog: 0x0b1328, fogD: 0, exposure: 1, bg: 0x060a16, env: .2 },
    update(t) { (sky.material as T.ShaderMaterial).uniforms.t.value = t; },
    render(r, scene, camera) { if (pipe) pipe.render(); else r.render(scene, camera); },
    async prepare(r, scene, camera, progress) {
      if (pipe || loading) return;
      loading = true;
      try {
        progress(.05);
        const m = await import('./cloudworld');
        const p = await m.createCloudPipeline(r, scene, camera, moon, 2600, progress, quality);
        pipe = p; sky.visible = false; p.setSize(...size); if (active) p.enter(r);
        p.render(); // compile the effect shaders behind the loading screen
        progress(1);
      } catch (e) { console.warn('clouds unavailable', e); }
    },
    setQuality(q) { quality = q; pipe?.setQuality(q); },
    enter(r) { active = true; pipe?.enter(r); },
    leave(r) { active = false; pipe?.leave(r); },
    resize(w, h) { size = [w, h]; pipe?.setSize(w, h); },
  };
}

// ── ★7–8 오로라 빙원 ──────────────────────────────────────────────────
function aurora(top: number): Built {
  const g = new T.Group();
  const AUR = /* glsl */`
    vec3 aurora(vec3 d, float t){
      if (d.y < -.02) return vec3(0.);
      float ang = atan(d.x, d.z), acc = 0.; vec3 col = vec3(0.);
      for (int i = 0; i < 3; i++){
        float fi = float(i);
        float lo = .06 + .05*sin(ang*1.6 + t*.07 + fi*1.9) + .04*fbm3(vec2(ang*2. + fi*3., t*.03));
        float e = d.y - lo;
        float band = smoothstep(-.012, .02, e) * exp(-max(e, 0.)*(9. - fi*2.));
        float rays = .55 + .45*sin(ang*140. + fbm3(vec2(ang*6., t*.12 + fi))*24.);
        float w = band * rays * (.6 + .4*fbm3(vec2(ang*4. - t*.05, fi)));
        col += w * mix(vec3(.15,1.,.55), vec3(.85,.3,1.), smoothstep(0., .35, e)) * (1. - fi*.25);
      }
      return col * smoothstep(-.02, .04, d.y);
    }`;
  const sky = dome(AUR + /* glsl */`
    uniform float t; varying vec3 vd;
    void main(){
      vec3 d = normalize(vd);
      vec3 col = mix(vec3(.02,.07,.09), vec3(.004,.012,.024), smoothstep(-.05, .5, d.y));
      col += stars(d, .045, t) * smoothstep(0., .2, d.y);
      col += aurora(d, t) * 1.4;
      gl_FragColor = vec4(col, 1.);${OUT}}`, {});
  const snow = surface(AUR + /* glsl */`
    uniform float t; varying vec3 wp;
    void main(){
      vec3 v = normalize(cameraPosition - wp);
      vec2 p = wp.xz*.15; float h = fbm(p*.3);
      vec3 col = mix(vec3(.07,.1,.13), vec3(.14,.19,.24), h);
      vec3 sky = aurora(normalize(vec3(-v.x, .1, -v.z)), t);
      float d = length(wp.xz - cameraPosition.xz);
      col += sky*.22*smoothstep(10., 90., d);
      vec2 c = floor(wp.xz*7.); float sp = step(.992, h1(c)) * pow(max(0., sin(t*2.5 + h1(c+1.)*40.)), 10.) * smoothstep(40., 12., d);
      col += vec3(.7,.9,1.)*sp;
      col = mix(col, vec3(.015,.045,.055), smoothstep(60., 420., d));
      gl_FragColor = vec4(col, 1.);${OUT}}`, {});
  snow.position.y = top - 1.2;
  // far mountains: a jagged ring
  const ring = new T.CylinderGeometry(330, 330, 1, 256, 1, true), pa = ring.getAttribute('position');
  for (let i = 0; i < pa.count; i++) if (pa.getY(i) > 0) { const a = Math.atan2(pa.getZ(i), pa.getX(i)); const h = 14 + 22 * Math.abs(Math.sin(a * 3.1)) * (.5 + .5 * Math.sin(a * 17.3)) + 10 * Math.sin(a * 41) ** 2; pa.setY(i, h); } else pa.setY(i, 0);
  ring.computeVertexNormals();
  const mtn = new T.Mesh(ring, new T.MeshBasicMaterial({ color: 0x050d12, side: T.BackSide, fog: false })); mtn.position.y = top - 1.2;
  const ice = new T.Mesh(new T.BoxGeometry(12, 1.2, 12), new T.MeshPhysicalMaterial({ color: 0xbfe6f2, roughness: .06, clearcoat: 1, metalness: 0, transparent: true, opacity: .93 }));
  ice.position.y = top - .6;
  const ground = new T.Group(); ground.add(shadowed(ice));
  g.add(sky, snow, mtn, ground);
  return {
    group: g, ground, floor: 6,
    light: { key: 0xe4f4ff, keyI: 200, keyPos: [2, 12, -2], keyAngle: .95, penumbra: 1, rim: 0x5effb6, rimI: .6, rimPos: [0, 8, 40], sky: 0x1c4a50, gnd: 0x0a141a, hemiI: .55, fog: 0x06141a, fogD: 0, exposure: 1, bg: 0x02070a, env: .25 },
    update(t) { (sky.material as T.ShaderMaterial).uniforms.t.value = t; (snow.material as T.ShaderMaterial).uniforms.t.value = t; },
  };
}

// ── ★9 궤도 ──────────────────────────────────────────────────────────
function orbit(top: number): Built {
  const g = new T.Group();
  const sun = dir(.6, .35, -.7);
  const sky = dome(/* glsl */`
    uniform float t; varying vec3 vd;
    void main(){
      vec3 d = normalize(vd), N = normalize(vec3(.3, .8, .5));
      float band = exp(-pow(dot(d, N)*5., 2.));
      vec3 col = band * (vec3(.10,.09,.13) + vec3(.35,.3,.45)*fbm(vec2(atan(d.z, d.x)*6., d.y*6.))) * .6;
      col += stars(d, .11, t) * (1. + band*1.5);
      gl_FragColor = vec4(col, 1.);${OUT}}`, {});
  const planet = new T.Mesh(new T.SphereGeometry(160, 128, 96), new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, sun: { value: sun } }, fog: false,
    vertexShader: 'varying vec3 n; varying vec3 wp; void main(){ n = normalize(normal); vec4 w = modelMatrix*vec4(position,1.); wp = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: GLSL + /* glsl */`
      uniform float t; uniform vec3 sun; varying vec3 n; varying vec3 wp;
      void main(){
        float land = smoothstep(.5, .56, fbmS(n*2.4 + 4.));
        vec3 surf = mix(vec3(.02,.09,.22), mix(vec3(.13,.24,.1), vec3(.36,.3,.2), fbmS(n*9.)), land);
        float cl = smoothstep(.5, .8, fbmS(n*4.5 + vec3(t*.004, 0., 0.)) * .7 + fbmS(n*13.)*.35);
        float l = max(dot(n, sun), 0.);
        vec3 col = mix(surf, vec3(.95), cl) * (l*1.15 + .015);
        float night = smoothstep(.1, -.1, dot(n, sun));
        col += night * land * (1. - cl) * step(.9, h3(floor(n*300.))) * vec3(1., .75, .4) * .9;
        vec3 v = normalize(cameraPosition - wp);
        float rim = pow(1. - max(dot(n, v), 0.), 3.);
        col += vec3(.25,.55,1.) * rim * (.25 + l) * 1.2;
        gl_FragColor = vec4(col, 1.);${OUT}}`,
  }));
  planet.position.set(0, top - 230, 170);
  const atmo = new T.Mesh(new T.SphereGeometry(168, 96, 64), new T.ShaderMaterial({
    uniforms: { sun: { value: sun } }, transparent: true, depthWrite: false, side: T.BackSide, blending: T.AdditiveBlending, fog: false,
    vertexShader: 'varying vec3 n; varying vec3 wp; void main(){ n = normalize(normal); vec4 w = modelMatrix*vec4(position,1.); wp = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform vec3 sun; varying vec3 n; varying vec3 wp; void main(){ vec3 v = normalize(cameraPosition - wp); float r = pow(max(0., 1. - abs(dot(-n, v))*1.6), 3.); float l = .25 + max(dot(-n, sun), 0.); gl_FragColor = vec4(vec3(.3,.6,1.)*r*l, 1.);${OUT}}`,
  }));
  atmo.position.copy(planet.position);
  const plate = new T.Mesh(new T.CylinderGeometry(9.4, 9.0, .7, 6), new T.MeshStandardMaterial({ color: 0x1a1d22, metalness: .85, roughness: .32 }));
  plate.position.y = top - .35; plate.rotation.y = Math.PI / 6;
  const glow = new T.Mesh(new T.CylinderGeometry(9.45, 9.45, .06, 6, 1, true), new T.MeshBasicMaterial({ color: 0x6fb2ff, toneMapped: false, side: T.DoubleSide }));
  glow.position.y = top - .05; glow.rotation.y = Math.PI / 6;
  const ground = new T.Group(); ground.add(shadowed(plate), glow);
  g.add(sky, planet, atmo, ground);
  return {
    group: g, ground, floor: 8,
    light: { key: 0xfff3e2, keyI: 260, keyPos: [6, 12, -4], keyAngle: .9, penumbra: .55, rim: 0x5a9cff, rimI: 1.2, rimPos: [0, -10, 20], sky: 0x0a0f1a, gnd: 0x0a2240, hemiI: .3, fog: 0, fogD: 0, exposure: 1, bg: 0x000000, env: .18 },
    update(t) { (sky.material as T.ShaderMaterial).uniforms.t.value = t; (planet.material as T.ShaderMaterial).uniforms.t.value = t; planet.rotation.y = t * .004; },
  };
}

// ── ★10 WR 104 ───────────────────────────────────────────────────────
function wr104(top: number): Built {
  const g = new T.Group();
  const C = dir(0, -.28, 1), U = new T.Vector3().crossVectors(C, new T.Vector3(0, 1, 0)).normalize(), V = new T.Vector3().crossVectors(U, C).normalize();
  const sky = dome(/* glsl */`
    uniform float t; uniform vec3 C, U, V; varying vec3 vd;
    void main(){
      vec3 d = normalize(vd);
      vec3 col = stars(d, .09, t) * .9;
      float k = dot(d, C);
      if (k > 0.) {
        vec2 q = vec2(dot(d, U), dot(d, V)) / k;
        float r = length(q), th = atan(q.y, q.x);
        q *= 1.5; r = length(q);
        float arm = .5 + .5*cos(th + log(r + .015)*4.2 - t*.03);
        float spiral = pow(arm, 3.) * exp(-r*2.2) * (.35 + .65*smoothstep(.02, .25, r));
        float dust = fbm(q*5. + vec2(t*.01, 0.));
        vec3 neb = mix(vec3(.55,.18,1.), vec3(1.,.3,.62), smoothstep(.0, .7, r)) * spiral * (.55 + dust);
        neb += vec3(1.,.66,.38) * exp(-r*9.) * 1.6;
        neb += vec3(.22,.08,.35) * exp(-r*1.2) * dust * .8;
        float core = exp(-r*60.)*8.;
        col += neb*1.6 + vec3(1.,.95,1.)*core;
        col += vec3(.7,.5,1.) * pow(max(0., 1. - abs(q.y - q.x*.02)*30.), 4.) * exp(-abs(q.x)*3.) * .5;
      }
      gl_FragColor = vec4(col, 1.);${OUT}}`, { C: { value: C }, U: { value: U }, V: { value: V } });
  const slab = new T.Mesh(new T.BoxGeometry(12, .7, 12), new T.MeshPhysicalMaterial({ color: 0x0c0a12, metalness: .2, roughness: .1, clearcoat: 1 })); slab.position.y = top - .35;
  const edge = new T.MeshBasicMaterial({ color: 0xc08bff, toneMapped: false });
  const ground = new T.Group(); ground.add(shadowed(slab));
  for (const [x, z, w, d] of [[0, 6.02, 12, .05], [0, -6.02, 12, .05], [6.02, 0, .05, 12], [-6.02, 0, .05, 12]]) { const e = new T.Mesh(new T.BoxGeometry(w, .05, d), edge); e.position.set(x, top - .02, z); ground.add(e); }
  g.add(sky, ground);
  return {
    group: g, ground, floor: 6,
    light: { key: 0xf2dcff, keyI: 240, keyPos: [0, 12, 2], keyAngle: .9, penumbra: .8, rim: 0xb07bff, rimI: 1.6, rimPos: [0, -2, 40], sky: 0x2a1046, gnd: 0x06030c, hemiI: .5, fog: 0, fogD: 0, exposure: 1, bg: 0x000000, env: .2 },
    update(t) { (sky.material as T.ShaderMaterial).uniforms.t.value = t; },
  };
}

// ── 심야의 재즈 클럽 (ranked only): a small stage under one spotlight; the room is dark, candles on the tables ──
function club(top: number): Built {
  const g = new T.Group();
  // the room: near-black walls with a faint warm falloff toward the stage
  const room = dome(/* glsl */`
    varying vec3 vd;
    void main(){ vec3 d = normalize(vd); float up = clamp(d.y, -1., 1.);
      vec3 col = mix(vec3(.012,.008,.006), vec3(.05,.025,.015), smoothstep(-.2, .25, -up) * .6);
      col += vec3(.06,.02,.015) * exp(-abs(d.y + .05) * 9.) * smoothstep(.2, -.6, d.z);
      gl_FragColor = vec4(col, 1.);${OUT}}`, {});
  // stage floor: dark oak planks, slightly raised, the board stands in its middle
  const planks = plankTexture('#5a3a22', 'rgba(0,0,0,.4)'); planks.repeat.set(4, 4);
  const stage = new T.Mesh(new T.CylinderGeometry(15, 15.4, 1.2, 64), new T.MeshStandardMaterial({ map: planks, roughness: .62, metalness: .05 }));
  stage.position.y = top - .6;
  const lip = new T.Mesh(new T.TorusGeometry(15.2, .09, 8, 96), new T.MeshStandardMaterial({ color: 0xb08a4a, metalness: .9, roughness: .3 }));
  lip.rotation.x = Math.PI / 2; lip.position.y = top + .01;
  // velvet curtain behind the stage: deep folds lit only at their crests
  const curtainGeo = new T.CylinderGeometry(19, 19, 26, 160, 1, true, Math.PI * .62, Math.PI * .76);
  const curtain = new T.Mesh(curtainGeo, new T.ShaderMaterial({
    side: T.BackSide, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vp; void main(){ vUv = uv; vp = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`uniform float t; varying vec2 vUv; varying vec3 vp;
      void main(){ float folds = .5 + .5 * sin(vUv.x * 120. + sin(vUv.y * 3. + t * .2) * .6);
        float lit = pow(folds, 3.) * smoothstep(1., .15, vUv.y) * (.55 + .45 * smoothstep(.0, .5, 1. - abs(vUv.x - .5) * 2.));
        vec3 col = vec3(.5, .04, .07) * (.18 + 1.1 * lit) + vec3(.9, .4, .15) * pow(lit, 6.) * .3;
        gl_FragColor = vec4(col, 1.);${OUT}}`,
  }));
  curtain.position.y = top + 12;
  // the spotlight's beam in the haze
  const beam = new T.Mesh(new T.ConeGeometry(7.5, 26, 64, 1, true), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: 'varying float h; varying vec3 n; varying vec3 vw; void main(){ h = uv.y; n = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vw = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'varying float h; varying vec3 n; varying vec3 vw; void main(){ float rim = pow(1.-abs(dot(n,vw)), 1.4); float a = .05*(1.-rim)*smoothstep(0.,.5,h)*(.4+.6*h); gl_FragColor = vec4(vec3(1.,.82,.55)*a, 1.); }',
  }));
  beam.position.set(0, top + 13, 0);
  // the band's instruments, waiting in the half-dark at the back of the stage
  const lacquer = new T.MeshPhysicalMaterial({ color: 0x050405, roughness: .18, clearcoat: 1, clearcoatRoughness: .08 });
  const piano = new T.Group();
  const lid = new T.Shape(); lid.moveTo(0, 0); lid.lineTo(2.6, 0); lid.bezierCurveTo(2.6, 3.2, 1.8, 6.4, .6, 6.8); lid.lineTo(0, 6.8); lid.closePath();
  const body = new T.Mesh(new T.ExtrudeGeometry(lid, { depth: 1.1, bevelEnabled: false, curveSegments: 24 }), lacquer);
  body.rotation.x = -Math.PI / 2; body.position.set(-1.3, 1.1, 0);
  const top2 = new T.Mesh(new T.ExtrudeGeometry(lid, { depth: .05, bevelEnabled: false, curveSegments: 24 }), lacquer);
  top2.rotation.set(-Math.PI / 2 + .55, 0, 0); top2.position.set(-1.3, 2.2, 0);
  for (const [x, z] of [[-1.1, .3], [1.1, .3], [-.6, 6.2]] as const) { const leg = new T.Mesh(new T.CylinderGeometry(.09, .07, 1.1, 10), lacquer); leg.position.set(x, .55, z); piano.add(leg); }
  piano.add(body, top2); piano.position.set(-8.5, top, -10.5); piano.rotation.y = .55; piano.scale.setScalar(1.25);
  // double bass: a lathe-turned silhouette leaning on its endpin
  const bassProfile = [[0, 0], [.9, .15], [1.25, .8], [1.2, 1.6], [.85, 2.15], [.95, 2.7], [1.0, 3.3], [.7, 3.9], [.18, 4.15], [.12, 6.4], [.2, 6.8], [0, 7.0]].map(([x, y]) => new T.Vector2(x, y));
  const bass = new T.Mesh(new T.LatheGeometry(bassProfile, 40), new T.MeshPhysicalMaterial({ color: 0x3a1608, roughness: .35, clearcoat: .8 }));
  bass.scale.set(1, 1, .38); bass.position.set(7.8, top + .3, -11.5); bass.rotation.set(0, -.4, .2);
  // microphone stand in brass, between the board and the band
  const brass = new T.MeshStandardMaterial({ color: 0xc9a35a, metalness: 1, roughness: .28 });
  const mic = new T.Group();
  const pole = new T.Mesh(new T.CylinderGeometry(.04, .04, 5.2, 10), brass); pole.position.y = 2.6;
  const footing = new T.Mesh(new T.CylinderGeometry(.6, .7, .08, 24), brass);
  const head = new T.Mesh(new T.CapsuleGeometry(.16, .35, 6, 12), new T.MeshStandardMaterial({ color: 0x9a9aa0, metalness: .9, roughness: .45 })); head.position.y = 5.35;
  mic.add(pole, footing, head); mic.position.set(3.2, top, -8.2);
  // the audience: small round tables in the dark, one candle each
  const tables = new T.Group(), candles: T.PointLight[] = [];
  const tableMat = new T.MeshStandardMaterial({ color: 0x120c08, roughness: .5 }), glass = new T.MeshBasicMaterial({ color: 0xffb35c, toneMapped: false });
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (.08 + i * .105) + Math.PI * .5, r = 24 + (i % 3) * 4.5;
    const t = new T.Group();
    const disc = new T.Mesh(new T.CylinderGeometry(1.6, 1.6, .12, 28), tableMat); disc.position.y = 3.2;
    const stem = new T.Mesh(new T.CylinderGeometry(.12, .5, 3.2, 12), tableMat); stem.position.y = 1.6;
    const flame = new T.Mesh(new T.SphereGeometry(.09, 8, 6), glass); flame.position.y = 3.55;
    t.add(disc, stem, flame);
    t.position.set(Math.cos(a) * r, top - 6, Math.sin(a) * r);
    if (i % 2 === 0) { const l = new T.PointLight(0xff9a4a, 6, 9, 2); l.position.set(t.position.x, t.position.y + 3.7, t.position.z); candles.push(l); g.add(l); }
    tables.add(t);
  }
  // coloured washes on the band, the way a club lights its stage (no shadows: cheap)
  const washA = new T.SpotLight(0xff5a8a, 90, 40, .45, .8, 1.4); washA.position.set(-14, top + 12, 6); washA.target.position.set(-7, top, -10);
  const washB = new T.SpotLight(0xffb070, 90, 40, .45, .8, 1.4); washB.position.set(14, top + 12, 6); washB.target.position.set(7, top, -10);
  const ground = new T.Group(); ground.add(shadowed(stage), lip);
  g.add(washA, washA.target, washB, washB.target);
  g.add(room, ground, curtain, beam, shadowed(piano), shadowed(bass), shadowed(mic), tables);
  g.rotation.y = Math.PI; // White's seat looks toward +z: the band plays behind Black's side of the board
  return {
    group: g, ground, floor: 15,
    light: { key: 0xffd9a8, keyI: 330, keyPos: [0, 14, 1.5], keyAngle: .5, penumbra: .55, rim: 0x6a3cff, rimI: .55, rimPos: [-10, 5, -14], sky: 0x1a0e08, gnd: 0x050302, hemiI: .38, fog: 0x070403, fogD: 0, exposure: 1.05, bg: 0x030202, env: .16 },
    update(t) {
      (curtain.material as T.ShaderMaterial).uniforms.t.value = t;
      // candles breathe, each on its own beat
      candles.forEach((c, i) => { c.intensity = 5 + 1.4 * Math.sin(t * 7.3 + i * 2.1) * Math.sin(t * 2.9 + i); });
    },
  };
}

export function buildWorld(id: Exclude<WorldId, 'lab'>, top: number): Built {
  return { sea, clouds, aurora, orbit, wr104, club }[id](top);
}

// 꾸미기 — procedural looks: lathe-turned piece sets, table finishes and board themes.
// Everything is generated (no downloaded assets): clean licensing, zero bytes, and shapes that match the
// loading silhouettes, the physics hulls and the shadows.
import * as T from 'three';
import { LATHE, KNIGHT } from './profiles';
import type { Kind, Side } from '../engine/rules';

export type PieceStyle = 'abg' | 'glass' | 'brass' | 'porcelain' | 'nebula' | 'mercury' | 'nacre' | 'ember';
export type TableStyle = 'walnut' | 'felt' | 'marble' | 'maple';
export type BoardStyle = 'marble' | 'wood' | 'obsidian' | 'jade' | 'observatory' | 'glacier' | 'clockwork';
/** Parts the detail editor can retune: colour (multiplies any texture), opacity and the PBR knobs. */
export type Part = 'wp' | 'bp' | 'light' | 'dark' | 'frame' | 'table';
export interface MatSpec { color: string; alpha: number; rough: number; metal: number; glass: number; coat: number }
export interface Look { pieces: PieceStyle; table: TableStyle; board: BoardStyle; custom?: Partial<Record<Part, MatSpec>> }
export const PART_NAMES: Record<Part, string> = { wp: '백 기물', bp: '흑 기물', light: '밝은 칸', dark: '어두운 칸', frame: '테두리', table: '테이블' };
/** Ready-made looks shown before the player's own presets. */
export const FACTORY: { name: string; look: Look }[] = [
  { name: '청자와 흑유', look: { pieces: 'porcelain', board: 'jade', table: 'walnut', custom: { wp: { color: '#9fc9b4', alpha: 1, rough: .14, metal: 0, glass: 0, coat: 1 } } } },
  { name: '붉은 유리', look: { pieces: 'glass', board: 'obsidian', table: 'marble', custom: { bp: { color: '#d0303a', alpha: 1, rough: .06, metal: 0, glass: .9, coat: 1 } } } },
  { name: '은과 묵', look: { pieces: 'brass', board: 'wood', table: 'felt', custom: { wp: { color: '#dfe3ea', alpha: 1, rough: .18, metal: 1, glass: 0, coat: 0 } } } },
];
/** A physical copy of `from` (keeps its textures) with the spec applied. */
export function tuned(from: T.Material, spec: MatSpec): T.MeshPhysicalMaterial {
  const o = from as T.MeshPhysicalMaterial;
  const m = new T.MeshPhysicalMaterial({ map: o.map ?? null, normalMap: o.normalMap ?? null, roughnessMap: o.roughnessMap ?? null, metalnessMap: o.metalnessMap ?? null, aoMap: o.aoMap ?? null, ior: 1.5, thickness: .8, clearcoatRoughness: .08, side: o.side });
  if (o.normalScale) m.normalScale.copy(o.normalScale);
  applySpec(m, spec);
  return m;
}
export function applySpec(m: T.MeshPhysicalMaterial, s: MatSpec) {
  m.color.set(s.color); m.roughness = s.rough; m.metalness = s.metal; m.transmission = s.glass; m.clearcoat = s.coat;
  const see = s.alpha < .999;
  if (m.transparent !== see) { m.transparent = see; m.needsUpdate = true; }
  m.opacity = s.alpha;
}
/** What a material looks like now, as a spec (the editor's starting point). */
export function specOf(from: T.Material | undefined): MatSpec {
  const o = (from ?? {}) as Partial<T.MeshPhysicalMaterial>;
  const clamp = (v: number | undefined, d: number) => Math.max(0, Math.min(1, v ?? d));
  return { color: '#' + (o.color ? o.color.getHexString() : 'ffffff'), alpha: clamp(o.opacity, 1), rough: clamp(o.roughness, .5), metal: clamp(o.metalness, 0), glass: clamp(o.transmission, 0), coat: clamp(o.clearcoat, 0) };
}
export const DEFAULT_LOOK: Look = { pieces: 'abg', table: 'walnut', board: 'marble' };
export const NAMES = {
  pieces: { abg: 'A Beautiful Game', glass: '유리', brass: '황동과 흑단', porcelain: '백자와 흑유', nebula: '성운', mercury: '수은', nacre: '자개', ember: '불씨' },
  table: { walnut: '호두나무', felt: '초록 펠트', marble: '흑대리석', maple: '단풍나무' },
  board: { marble: '대리석 (원본)', wood: '원목', obsidian: '흑요석과 금', jade: '비취와 상아', observatory: '천문대', glacier: '빙하', clockwork: '태엽' },
} as const;

// ── piece sets ─────────────────────────────────────────────────────────────
/** Textures that live (the nebula drifts inside its glass, embers breathe): advanced by the stage every frame. */
export const LIVE: { tex: T.Texture[]; mats: { m: T.MeshStandardMaterial; base: number; amp: number; rate: number }[] } = { tex: [], mats: [] };
export function liveStep(t: number) {
  for (const x of LIVE.tex) { x.offset.x = (t * .012) % 1; x.offset.y = (t * .007) % 1; }
  for (const x of LIVE.mats) x.m.emissiveIntensity = x.base + x.amp * (.5 + .5 * Math.sin(t * x.rate));
}
/** Procedural nebula: clouds of colour and a scatter of stars (the emission inside the 성운 set). */
function nebulaTex(a: string, b: string) {
  const t = canvas(512, (g, n) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 70; i++) { const x = Math.random() * n, y = Math.random() * n, r = 30 + Math.random() * 120, gr = g.createRadialGradient(x, y, 0, x, y, r); const c = Math.random() < .5 ? a : b; gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = .12 + Math.random() * .25; g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    g.globalAlpha = 1; for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${Math.random()})`; g.fillRect(Math.random() * n, Math.random() * n, 1.4, 1.4); }
  }, 1)
  LIVE.tex.push(t); return t
}
/** Glowing fissures for the 불씨 set. */
function emberTex(c: string) {
  return canvas(512, (g, n) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.strokeStyle = c; g.lineCap = 'round'
    for (let i = 0; i < 26; i++) { g.lineWidth = .8 + Math.random() * 2.6; g.globalAlpha = .4 + Math.random() * .6; g.beginPath(); let x = Math.random() * n, y = Math.random() * n; g.moveTo(x, y); for (let k = 0; k < 14; k++) { x += (Math.random() - .5) * 46; y += (Math.random() - .5) * 46; g.lineTo(x, y) } g.stroke() }
    g.globalAlpha = 1
  }, 2)
}
function premium(style: 'nebula' | 'mercury' | 'nacre' | 'ember', side: Side): T.Material {
  const w = side === 'w'
  if (style === 'nebula') {
    const m = new T.MeshPhysicalMaterial({ color: w ? 0xc9d4ff : 0x1a1030, transmission: w ? .55 : .25, thickness: .8, roughness: .05, ior: 1.45, clearcoat: 1, iridescence: .35,
      emissive: 0xffffff, emissiveMap: nebulaTex(w ? '#6fb6ff' : '#ff4fb0', w ? '#b48cff' : '#5b2cff'), emissiveIntensity: w ? .9 : 1.3 })
    return m
  }
  if (style === 'mercury') return new T.MeshPhysicalMaterial({ color: w ? 0xe3e6ea : 0x2c3036, metalness: 1, roughness: w ? .035 : .07, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.5 })
  if (style === 'nacre') return new T.MeshPhysicalMaterial({ color: w ? 0xf6f1e7 : 0x121520, roughness: .16, clearcoat: 1, clearcoatRoughness: .05, iridescence: 1, iridescenceIOR: 1.55, iridescenceThicknessRange: w ? [180, 720] : [320, 900], sheen: .6, sheenColor: new T.Color(w ? 0xe8f0ff : 0x6070a0) })
  const m = new T.MeshPhysicalMaterial({ color: w ? 0xcfc7bb : 0x0b0908, roughness: w ? .55 : .2, clearcoat: w ? .2 : 1, emissive: w ? 0xffc46a : 0xff5a1a, emissiveMap: emberTex(w ? '#ffd38a' : '#ff6a20'), emissiveIntensity: 1.4 })
  LIVE.mats.push({ m, base: w ? .9 : 1.2, amp: .8, rate: w ? 1.3 : 1.7 })
  return m
}
function materials(style: Exclude<PieceStyle, 'abg'>, side: Side): T.Material {
  if (style === 'nebula' || style === 'mercury' || style === 'nacre' || style === 'ember') return premium(style, side);
  if (style === 'glass') return side === 'w'
    ? new T.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, roughness: .05, ior: 1.5, thickness: .9, clearcoat: 1, attenuationColor: new T.Color(0xe8f4ff), attenuationDistance: 2.5 })
    : new T.MeshPhysicalMaterial({ color: 0x9fb0c4, transmission: .92, roughness: .08, ior: 1.5, thickness: .9, clearcoat: 1, attenuationColor: new T.Color(0x3a4656), attenuationDistance: 1.6 });
  if (style === 'brass') return side === 'w'
    ? new T.MeshStandardMaterial({ color: 0xd8ab5c, metalness: 1, roughness: .24 })
    : new T.MeshPhysicalMaterial({ color: 0x1b1510, roughness: .38, clearcoat: .8, clearcoatRoughness: .2 });
  return side === 'w'
    ? new T.MeshPhysicalMaterial({ color: 0xf3efe6, roughness: .18, clearcoat: 1, clearcoatRoughness: .05, sheen: .3, sheenColor: new T.Color(0xdfe8ff) })
    : new T.MeshPhysicalMaterial({ color: 0x0e0d0c, roughness: .12, clearcoat: 1, clearcoatRoughness: .04 });
}
function knightGeometry(scale: number): T.BufferGeometry {
  const nums = KNIGHT.match(/-?\d+(\.\d+)?/g)!.map(Number), shape = new T.Shape();
  for (let i = 0; i < nums.length; i += 2) { const x = nums[i] * scale, y = (90 - nums[i + 1]) * scale; i ? shape.lineTo(x, y) : shape.moveTo(x, y); }
  const g = new T.ExtrudeGeometry(shape, { depth: 13 * scale, bevelEnabled: true, bevelSize: 1.6 * scale, bevelThickness: 1.6 * scale, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -6.5 * scale);
  return g;
}
/** A lathe-turned Staunton set scaled so its king matches the height `kingHeight`. */
export function latheSet(style: Exclude<PieceStyle, 'abg'>, kingHeight: number) {
  const top = LATHE.k[LATHE.k.length - 1][1], s = kingHeight / top;
  const geos = new Map<Kind, T.BufferGeometry>();
  for (const k of ['p', 'r', 'b', 'q', 'k'] as Kind[]) geos.set(k, new T.LatheGeometry([new T.Vector2(0, 0), ...LATHE[k].map(([x, y]) => new T.Vector2(x * s, y * s))], 56));
  const base = new T.LatheGeometry([new T.Vector2(0, 0), ...LATHE.p.slice(0, 6).map(([x, y]) => new T.Vector2(x * s, y * s)), new T.Vector2(0, 14 * s)], 56);
  const knight = knightGeometry(s);
  const mats = { w: materials(style, 'w'), b: materials(style, 'b') };
  return (kind: Kind, side: Side) => {
    const g = new T.Group(), inner = new T.Group();
    if (kind === 'n') {
      inner.add(new T.Mesh(base, mats[side]));
      const head = new T.Mesh(knight, mats[side]); head.rotation.y = side === 'w' ? Math.PI / 2 : -Math.PI / 2; inner.add(head);
    } else inner.add(new T.Mesh(geos.get(kind)!, mats[side]));
    inner.traverse(o => { if ((o as T.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(inner); g.userData.kind = kind; g.userData.side = side;
    return g;
  };
}

// ── tables ─────────────────────────────────────────────────────────────────
function canvas(size: number, draw: (g: CanvasRenderingContext2D, n: number) => void, repeat: number) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d')!, size);
  const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat, repeat); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const grain = (base: string, line: (i: number) => string, waves = 6) => (g: CanvasRenderingContext2D, n: number) => {
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 260; i++) { g.strokeStyle = line(i); g.lineWidth = 1 + Math.random() * 3; g.beginPath(); const y = Math.random() * n; g.moveTo(0, y); for (let x = 0; x <= n; x += 64) g.lineTo(x, y + Math.sin(x / 140 + i) * waves); g.stroke(); }
};
const veins = (base: string, vein: string) => (g: CanvasRenderingContext2D, n: number) => {
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 46; i++) {
    g.strokeStyle = vein; g.globalAlpha = .05 + Math.random() * .2; g.lineWidth = .6 + Math.random() * 2.4; g.beginPath();
    let x = Math.random() * n, y = Math.random() * n; g.moveTo(x, y);
    for (let k = 0; k < 30; k++) { x += (Math.random() - .3) * 40; y += (Math.random() - .5) * 40; g.lineTo(x, y); }
    g.stroke();
  }
  g.globalAlpha = 1;
};
export function tableMaterial(style: TableStyle): T.MeshStandardMaterial {
  if (style === 'felt') return new T.MeshStandardMaterial({
    color: 0xffffff, roughness: .95, map: canvas(512, (g, n) => { g.fillStyle = '#1f4a33'; g.fillRect(0, 0, n, n); const d = g.getImageData(0, 0, n, n); for (let i = 0; i < d.data.length; i += 4) { const v = (Math.random() - .5) * 22; d.data[i] += v; d.data[i + 1] += v; d.data[i + 2] += v; } g.putImageData(d, 0, 0); }, 8),
  });
  if (style === 'marble') return new T.MeshStandardMaterial({ map: canvas(1024, veins('#141417', '#c8c6c0'), 3), roughness: .18, metalness: .05 });
  if (style === 'maple') return new T.MeshStandardMaterial({ map: canvas(1024, grain('#b98d5c', i => `rgba(${120 + (i % 30)},${80 + (i % 20)},45,${.06 + Math.random() * .1})`), 3), roughness: .5 });
  return new T.MeshStandardMaterial({ map: canvas(1024, grain('#20150f', () => `rgba(${60 + Math.random() * 30},${38 + Math.random() * 18},24,${.08 + Math.random() * .12})`), 3), roughness: .55, metalness: .05 });
}

// ── board themes (on the 64 tiles; the frame is tinted) ───────────────────
export function boardTheme(style: BoardStyle): { light: T.Material; dark: T.Material; frameTint: number } | null {
  if (style === 'marble') return null;
  if (style === 'observatory') { // lapis and night-blue tiles: gold-flecked light squares, star charts on the dark ones
    // that glow faintly (an emissive map drawn from the same stars), so the sky reads from the player's chair
    // a 4 x 4 atlas spread over four squares each way (userData.tiles), so no two neighbouring squares show the same sky
    const chart = (base: string, lines: boolean) => {
      const cells = Array.from({ length: 16 }, () => ({
        stars: Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() < .12 ? 3.2 : 1.3, a: .35 + Math.random() * .65 })),
        path: lines ? Array.from({ length: 4 + Math.floor(Math.random() * 4) }, () => ({ x: .12 + Math.random() * .76, y: .12 + Math.random() * .76 })) : [],
      }))
      const draw = (bg: string | null) => (g: CanvasRenderingContext2D, N: number) => {
        g.fillStyle = bg ?? '#000'; g.fillRect(0, 0, N, N); const n = N / 4
        cells.forEach((c, k) => {
          g.save(); g.translate((k % 4) * n, Math.floor(k / 4) * n)
          for (const st of c.stars) { g.fillStyle = `rgba(255,214,140,${st.a})`; g.beginPath(); g.arc(st.x * n, st.y * n, st.r, 0, 7); g.fill() }
          if (c.path.length) {
            g.strokeStyle = 'rgba(224,189,120,.75)'; g.lineWidth = 1.6; g.beginPath(); c.path.forEach((q, i) => i ? g.lineTo(q.x * n, q.y * n) : g.moveTo(q.x * n, q.y * n)); g.stroke()
            g.fillStyle = '#ffe2a8'; for (const q of c.path) { g.beginPath(); g.arc(q.x * n, q.y * n, 4.5, 0, 7); g.fill() }
            g.strokeStyle = 'rgba(224,189,120,.25)'; g.lineWidth = 1; g.beginPath(); g.arc(n / 2, n / 2, n * .46, 0, 7); g.stroke() // the chart's rim
          }
          g.restore()
        })
      }
      const glow = canvas(1024, draw(null), 1), map = canvas(1024, draw(base), 1)
      glow.userData.tiles = map.userData.tiles = 4
      return { map, glow }
    }
    const L = chart('#2b4a9a', false), D = chart('#0b1433', true)
    return {
      light: new T.MeshPhysicalMaterial({ map: L.map, emissiveMap: L.glow, emissive: 0xffd9a0, emissiveIntensity: .35, roughness: .22, clearcoat: .9 }),
      dark: new T.MeshPhysicalMaterial({ map: D.map, emissiveMap: D.glow, emissive: 0xffd9a0, emissiveIntensity: .9, roughness: .18, clearcoat: 1 }),
      frameTint: 0xb08a4a,
    }
  }
  if (style === 'glacier') return {
    light: new T.MeshPhysicalMaterial({ color: 0xe6f6fb, roughness: .08, transmission: .35, thickness: .4, ior: 1.31, clearcoat: 1 }),
    dark: new T.MeshPhysicalMaterial({ map: canvas(256, veins('#3f86a3', '#d6f2ff'), 1), roughness: .1, clearcoat: 1, ior: 1.31 }),
    frameTint: 0x9fc0cf,
  }
  if (style === 'clockwork') { // a watch movement: steel plates with perlage (overlapping polished circles), brass squares
    // with a raised gear and screw heads; relief from bump maps so the light runs over the finishes as the camera turns
    const perlage = (g: CanvasRenderingContext2D, n: number, base: string, lite: string, dark: string) => {
      g.fillStyle = base; g.fillRect(0, 0, n, n); const r = n / 4.5
      for (let y = 0; y < n + r; y += r * .8) for (let x = 0; x < n + r; x += r * .8) {
        const gr = g.createRadialGradient(x - r * .25, y - r * .25, r * .05, x, y, r)
        gr.addColorStop(0, lite); gr.addColorStop(.55, base); gr.addColorStop(1, dark); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill()
      }
    }
    const gearPath = (g: CanvasRenderingContext2D, n: number) => {
      const R = n * .36, r = n * .29, teeth = 14; g.beginPath()
      for (let i = 0; i < teeth * 4; i++) { const a = i / (teeth * 4) * Math.PI * 2, rr = i % 4 < 2 ? R : r; g.lineTo(n / 2 + Math.cos(a) * rr, n / 2 + Math.sin(a) * rr) }
      g.closePath(); g.moveTo(n / 2 + n * .2, n / 2); g.arc(n / 2, n / 2, n * .2, 0, Math.PI * 2, true)
    }
    const screws = (g: CanvasRenderingContext2D, n: number, fill: string, slot: string) => { for (const [x, y] of [[.1, .1], [.9, .9]]) { g.fillStyle = fill; g.beginPath(); g.arc(x * n, y * n, n * .045, 0, 7); g.fill(); g.strokeStyle = slot; g.lineWidth = n * .012; g.beginPath(); g.moveTo(x * n - n * .035, y * n - n * .01); g.lineTo(x * n + n * .035, y * n + n * .01); g.stroke() } }
    const brass = canvas(512, (g, n) => {
      g.fillStyle = '#6f5023'; g.fillRect(0, 0, n, n)
      for (let i = 0; i < 300; i++) { g.strokeStyle = `rgba(${Math.random() < .5 ? '255,220,150' : '0,0,0'},${Math.random() * .06})`; g.beginPath(); const y = Math.random() * n; g.moveTo(0, y); g.lineTo(n, y + (Math.random() - .5) * 8); g.stroke() }
      g.fillStyle = '#b08a42'; gearPath(g, n); g.fill('evenodd')
      g.strokeStyle = 'rgba(255,230,170,.35)'; g.lineWidth = 2; gearPath(g, n); g.stroke()
      g.save(); g.translate(n / 2, n / 2); g.strokeStyle = '#b08a42'; g.lineWidth = n * .035; for (let k = 0; k < 5; k++) { g.rotate(Math.PI * 2 / 5); g.beginPath(); g.moveTo(n * .07, 0); g.lineTo(n * .21, 0); g.stroke() } g.restore()
      g.fillStyle = '#8b1f2a'; g.beginPath(); g.arc(n / 2, n / 2, n * .055, 0, 7); g.fill(); g.fillStyle = 'rgba(255,180,190,.6)'; g.beginPath(); g.arc(n / 2 - n * .015, n / 2 - n * .015, n * .018, 0, 7); g.fill() // a jewel bearing
      screws(g, n, '#3c4a6a', '#11151f') // blued screws
    }, 1)
    const brassH = canvas(512, (g, n) => { g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.fillStyle = '#fff'; gearPath(g, n); g.fill('evenodd'); g.save(); g.translate(n / 2, n / 2); g.strokeStyle = '#fff'; g.lineWidth = n * .035; for (let k = 0; k < 5; k++) { g.rotate(Math.PI * 2 / 5); g.beginPath(); g.moveTo(n * .07, 0); g.lineTo(n * .21, 0); g.stroke() } g.restore(); g.fillStyle = '#ccc'; g.beginPath(); g.arc(n / 2, n / 2, n * .055, 0, 7); g.fill(); screws(g, n, '#999', '#000') }, 1)
    brassH.colorSpace = T.NoColorSpace
    const steel = canvas(512, (g, n) => perlage(g, n, '#8a8f95', '#bfc4c9', '#73787e'), 1)
    const steelH = canvas(512, (g, n) => perlage(g, n, '#808080', '#d0d0d0', '#404040'), 1); steelH.colorSpace = T.NoColorSpace
    return {
      light: new T.MeshPhysicalMaterial({ map: steel, bumpMap: steelH, bumpScale: 1.2, metalness: .75, roughness: .34, clearcoat: .4, clearcoatRoughness: .2 }),
      dark: new T.MeshPhysicalMaterial({ map: brass, bumpMap: brassH, bumpScale: 3, metalness: .85, roughness: .36, clearcoat: .3 }),
      frameTint: 0x4a3c26,
    }
  }
  if (style === 'wood') return {
    light: new T.MeshStandardMaterial({ map: canvas(256, grain('#d9b27c', () => `rgba(150,100,55,${.05 + Math.random() * .1})`, 3), 1), roughness: .45 }),
    dark: new T.MeshStandardMaterial({ map: canvas(256, grain('#5a3520', () => `rgba(30,15,8,${.08 + Math.random() * .12})`, 3), 1), roughness: .45 }),
    frameTint: 0x8a5a36,
  };
  if (style === 'obsidian') return {
    light: new T.MeshStandardMaterial({ color: 0xc9a35a, metalness: .95, roughness: .3 }),
    dark: new T.MeshPhysicalMaterial({ color: 0x08080b, roughness: .06, clearcoat: 1, metalness: .1 }),
    frameTint: 0x3a3836,
  };
  return {
    light: new T.MeshPhysicalMaterial({ color: 0xe6dcc4, roughness: .26, clearcoat: .7, sheen: .2 }),
    dark: new T.MeshPhysicalMaterial({ map: canvas(256, veins('#2f5c4e', '#9ccbb6'), 1), roughness: .2, clearcoat: 1 }),
    frameTint: 0x6f8f80,
  };
}

// 꾸미기: what the player wears. v1.8: four slots of products (pieces, tiles, frame, effects) plus the table and the
// free editor. The products themselves live in sets.ts, tiles.ts, frames.ts and effects.ts; this file keeps the look's
// shape, the table finishes and the editor's material maths.
import * as T from 'three';
import type { PieceStyle } from './sets';
import type { TileStyle } from './tiles';
import type { FrameStyle } from './frames';
import type { Enter, Hit, Fall } from './effects';

export type { PieceStyle, TileStyle, FrameStyle, Enter, Hit, Fall };
export type TableStyle = 'walnut' | 'felt' | 'marble' | 'maple';
/** (v1.7 name) the board's squares are now the tile slot */
export type BoardStyle = TileStyle;
/** Parts the detail editor can retune: colour (multiplies any texture or pattern), opacity and the PBR knobs. */
export type Part = 'wp' | 'bp' | 'light' | 'dark' | 'frame' | 'table';
export interface MatSpec { color: string; alpha: number; rough: number; metal: number; glass: number; coat: number }
export interface Look {
  pieces: PieceStyle; table: TableStyle; board: TileStyle
  /** v1.8 slots (absent in looks saved before: the original frame and effects) */
  frame?: FrameStyle; enter?: Enter; hit?: Hit; fall?: Fall
  custom?: Partial<Record<Part, MatSpec>>
}
export const PART_NAMES: Record<Part, string> = { wp: '백 기물', bp: '흑 기물', light: '밝은 칸', dark: '어두운 칸', frame: '프레임', table: '테이블' };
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
  table: { walnut: '호두나무', felt: '초록 펠트', marble: '흑대리석', maple: '단풍나무' },
} as const;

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


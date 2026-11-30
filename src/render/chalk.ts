import * as T from 'three';

// Chalk drawn directly onto the board surface (a diegetic canvas decal).
// Strokes are revealed in drawing order, jitter slightly, and are erased by rubbing.
type P = [number, number]; // world (x, z)
interface Stroke {
  kind: 'path' | 'text' | 'dot'
  pts: P[]; text?: string; size?: number
  color: string; width: number; dash?: number; alpha: number
  t0: number; dur: number; seed: number
  tag: string
}
const EXTENT = 12; // canvas covers a 12×12 world square centred on the board

export class Chalk {
  readonly mesh: T.Mesh;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: T.CanvasTexture;
  private strokes: Stroke[] = [];
  private eraseStart = -1;
  private dirty = true;
  private get clock() { return performance.now(); }
  /** Drawing speed multiplier (the aiming sketch draws fast so it is finished before the eye moves on). */
  tempo = 1;
  /** Strokes made now belong to this layer; a layer can be wiped alone (selection, hover ring, preview). */
  layer = '';
  /**
   * The seat the board is read from. Canvas angles turn with it: `up` is 12 o'clock as the player sees it (the far
   * side of the board), and writing faces the player (White sits at −z, so for White the canvas is read upside down).
   */
  seat: 'w' | 'b' = 'w';
  get up() { return this.seat === 'w' ? Math.PI / 2 : -Math.PI / 2; }
  /** Piece centres (world x, z): free text is placed where no piece stands on it. */
  avoid: P[] = [];
  remove(tag: string) { const n = this.strokes.length; this.strokes = this.strokes.filter(s => s.tag !== tag); if (this.strokes.length !== n) this.dirty = true; }

  constructor(y: number) {
    this.canvas.width = this.canvas.height = 2048;
    this.ctx = this.canvas.getContext('2d')!;
    this.tex = new T.CanvasTexture(this.canvas);
    this.tex.colorSpace = T.SRGBColorSpace; this.tex.anisotropy = 8;
    // chalk grain: a static, tiled alpha texture (no per-redraw erosion pass)
    const gc = document.createElement('canvas'); gc.width = gc.height = 256; const gx = gc.getContext('2d')!;
    const img = gx.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random(); const a = v > .72 ? 70 : v > .5 ? 185 : 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = a; img.data[i + 3] = 255; }
    gx.putImageData(img, 0, 0);
    const grain = new T.CanvasTexture(gc); grain.wrapS = grain.wrapT = T.RepeatWrapping; grain.repeat.set(16, 16);
    // the chalk lies a hair above the marble and is pulled towards the camera in depth as well: at a low, grazing angle
    // the board's own tiles (which are not perfectly flat) used to win the depth test and swallow strokes
    const mat = new T.MeshBasicMaterial({ map: this.tex, alphaMap: grain, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 });
    this.mesh = new T.Mesh(new T.PlaneGeometry(EXTENT, EXTENT), mat);
    this.mesh.rotation.x = -Math.PI / 2; this.mesh.position.y = y + 0.014; this.mesh.renderOrder = 4;
  }
  private px([x, z]: P): P { return [(x + EXTENT / 2) / EXTENT * 2048, (z + EXTENT / 2) / EXTENT * 2048]; }
  get busy() { return this.dirty || this.strokes.some(s => this.clock < s.t0 + s.dur) || this.eraseStart >= 0; }

  /** Rub everything out over `ms`. */
  erase(ms = 260) { if (this.strokes.length) { this.eraseStart = this.clock; this.eraseDur = ms; } }
  private eraseDur = 260;
  clearNow() { this.strokes = []; this.eraseStart = -1; this.dirty = true; }

  path(pts: P[], o: { color?: string; width?: number; dash?: number; delay?: number; dur?: number; alpha?: number } = {}) {
    this.strokes.push({ kind: 'path', pts, color: o.color ?? '#f3efe2', width: o.width ?? 0.07, dash: o.dash, alpha: o.alpha ?? 0.92,
      t0: this.clock + (o.delay ?? 0) / this.tempo, dur: (o.dur ?? 220) / this.tempo, seed: Math.random() * 1000, tag: this.layer });
    this.dirty = true;
  }
  arrow(a: P, b: P, o: Parameters<Chalk['path']>[1] & { head?: number } = {}) {
    this.path([a, b], o);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), h = o.head ?? 0.28;
    const l: P = [b[0] - h * Math.cos(ang - 0.45), b[1] - h * Math.sin(ang - 0.45)];
    const r: P = [b[0] - h * Math.cos(ang + 0.45), b[1] - h * Math.sin(ang + 0.45)];
    this.path([l, b, r], { ...o, dash: undefined, delay: (o.delay ?? 0) + (o.dur ?? 220) * 0.9, dur: o.dur === 0 ? 0 : 90 });
  }
  /** An arrow along a bent route (a bishop's cushion shot): trimmed at both ends, a small rebound mark at each bend. */
  route(pts: P[], o: Parameters<Chalk['path']>[1] & { trimStart?: number; trimEnd?: number; head?: number } = {}) {
    const q = pts.map(p => [p[0], p[1]] as P), cut = (a: P, b: P, r: number): P => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) / d * r, a[1] + (b[1] - a[1]) / d * r]; };
    if (q.length < 2) return;
    q[0] = cut(q[0], q[1], o.trimStart ?? .46);
    q[q.length - 1] = cut(q[q.length - 1], q[q.length - 2], o.trimEnd ?? .46);
    if (q.length === 2) return this.arrow(q[0], q[1], o);
    // the bent part as one stroke, then the head on the last leg
    this.path(q.slice(0, -1), o);
    this.arrow(q[q.length - 2], q[q.length - 1], { ...o, delay: (o.delay ?? 0) + (o.dur ?? 220) * .8 });
    for (const b of q.slice(1, -1)) this.circle(b, .13, { ...o, dash: undefined, width: (o.width ?? .07) * .8, delay: (o.delay ?? 0) + (o.dur ?? 220) * .7, dur: 80 });
  }
  /** `sweep` < 1 draws only that fraction of the ring (used to show impulse). */
  circle(c: P, r: number, o: Parameters<Chalk['path']>[1] & { sweep?: number; start?: number } = {}) {
    const pts: P[] = [], sw = o.sweep ?? 1.04, a0 = o.start ?? .3, n = Math.max(8, Math.round(48 * sw));
    for (let i = 0; i <= n; i++) { const a = a0 + i / n * Math.PI * 2 * sw; pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
    this.path(pts, o);
  }
  /** A filled dot (a quiet square: where a piece may simply go). */
  dot(c: P, r: number, o: { color?: string; delay?: number; dur?: number; alpha?: number } = {}) {
    this.strokes.push({ kind: 'dot', pts: [c], color: o.color ?? '#f3efe2', width: r, alpha: o.alpha ?? 0.8,
      t0: this.clock + (o.delay ?? 0) / this.tempo, dur: (o.dur ?? 60) / this.tempo, seed: 0, tag: this.layer });
    this.dirty = true;
  }
  /** Short radial strokes on a ring, centred on 12 o'clock: outward (`out` > 0) or inward. One per counted thing. */
  spikes(c: P, r: number, n: number, out: number, o: Parameters<Chalk['path']>[1] & { at?: number } = {}) {
    for (let i = 0; i < n; i++) {
      const a = (o.at ?? this.up) + (i - (n - 1) / 2) * .36, r0 = r + Math.sign(out) * .04, r1 = r + out;
      this.path([[c[0] + Math.cos(a) * r0, c[1] + Math.sin(a) * r0], [c[0] + Math.cos(a) * r1, c[1] + Math.sin(a) * r1]], { width: .045, ...o, dash: undefined });
    }
  }
  cross(c: P, s: number, o: Parameters<Chalk['path']>[1] = {}) {
    this.path([[c[0] - s, c[1] - s], [c[0] + s, c[1] + s]], o);
    this.path([[c[0] + s, c[1] - s], [c[0] - s, c[1] + s]], { ...o, delay: (o.delay ?? 0) + 90 });
  }
  /** world width of a line of chalk writing */
  private textWidth(text: string, size: number) {
    const k = 2048 / EXTENT; this.ctx.font = `${Math.round(size * k)}px 'Nanum Pen Script', 'Gaegu', cursive`;
    return this.ctx.measureText(text).width / k;
  }
  /**
   * Where a note is written: at the anchor if it is clear, otherwise at the nearest spot round it where no piece stands
   * under the words and no other note is already written (the words were often hidden behind the very pieces they name).
   */
  private place(text: string, at: P, size: number): P {
    const w = this.textWidth(text, size) + .12, h = size * 1.05, lim = EXTENT / 2 - .2;
    const boxes = this.strokes.filter(s => s.kind === 'text').map(s => ({ c: s.pts[0], w: this.textWidth(s.text!, s.size!) + .12, h: s.size! * 1.05 }));
    const cost = (c: P) => {
      if (Math.abs(c[0]) + w / 2 > lim || Math.abs(c[1]) + h / 2 > lim) return Infinity;
      let v = 0;
      for (const q of this.avoid) { // a piece's base is a disc of about .36 round its square's centre
        const dx = Math.max(0, Math.abs(q[0] - c[0]) - w / 2), dz = Math.max(0, Math.abs(q[1] - c[1]) - h / 2);
        const d = Math.hypot(dx, dz); if (d < .4) v += (.4 - d) * 6;
      }
      for (const b of boxes) {
        const ox = Math.max(0, Math.min(c[0] + w / 2, b.c[0] + b.w / 2) - Math.max(c[0] - w / 2, b.c[0] - b.w / 2));
        const oz = Math.max(0, Math.min(c[1] + h / 2, b.c[1] + b.h / 2) - Math.max(c[1] - h / 2, b.c[1] - b.h / 2));
        v += ox * oz * 12;
      }
      return v + Math.hypot(c[0] - at[0], c[1] - at[1]) * .35;
    };
    let best = at, bv = cost(at);
    if (bv < .05) return at;
    for (const r of [.35, .6, .9, 1.25, 1.65, 2.1]) for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, c: P = [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r * .8], v = cost(c);
      if (v < bv) { bv = v; best = c; }
    }
    return best;
  }
  /** Chalk writing. `fixed` keeps it exactly at `at`; otherwise it moves to the nearest clear spot (see place). */
  text(text: string, at: P, o: { size?: number; color?: string; delay?: number; dur?: number; alpha?: number; fixed?: boolean } = {}) {
    const size = o.size ?? 0.42;
    if (!o.fixed) at = this.place(text, at, size);
    this.strokes.push({ kind: 'text', pts: [at], text, size, color: o.color ?? '#f3efe2', width: 0, alpha: o.alpha ?? 0.95,
      t0: this.clock + (o.delay ?? 0) / this.tempo, dur: (o.dur ?? 32 * text.length + 120) / this.tempo, seed: 0, tag: this.layer });
    this.dirty = true;
  }

  private lastDraw = 0;
  update(_dtMs: number) {
    if (!this.dirty && this.clock - this.lastDraw < 22) return;
    this.lastDraw = this.clock;
    if (!this.busy) return;
    const c = this.ctx;
    c.clearRect(0, 0, 2048, 2048);
    let fade = 1;
    if (this.eraseStart >= 0) {
      fade = 1 - (this.clock - this.eraseStart) / this.eraseDur;
      if (fade <= 0) { this.strokes = []; this.eraseStart = -1; fade = 0; }
    }
    const k = 2048 / EXTENT;
    for (const s of this.strokes) {
      const prog = this.clock < s.t0 ? 0 : s.dur <= 0 ? 1 : Math.min(1, (this.clock - s.t0) / s.dur);
      if (!(prog > 0)) continue;
      c.globalAlpha = s.alpha * fade;
      c.strokeStyle = c.fillStyle = s.color;
      if (s.kind === 'text') {
        const [x, y] = this.px(s.pts[0]);
        c.save(); c.translate(x, y); c.rotate(this.seat === 'w' ? Math.PI : 0); // readable from the player's seat
        c.font = `${Math.round(s.size! * k)}px 'Nanum Pen Script', 'Gaegu', cursive`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        const w = c.measureText(s.text!).width;
        c.beginPath(); c.rect(-w / 2 - 4, -s.size! * k, (w + 8) * prog, s.size! * k * 2); c.clip();
        // dark halo keeps chalk legible on pale marble
        c.save(); c.globalAlpha = .55 * fade; c.strokeStyle = 'rgba(8,10,14,1)'; c.lineWidth = s.size! * k * .16; c.lineJoin = 'round'; c.strokeText(s.text!, 0, 0); c.restore();
        c.fillText(s.text!, 0, 0); c.restore();
        continue;
      }
      if (s.kind === 'dot') {
        const [x, y] = this.px(s.pts[0]), r = s.width * k * Math.min(1, .4 + prog * .6);
        c.globalAlpha = .4 * s.alpha * fade; c.fillStyle = 'rgba(8,10,14,1)'; c.beginPath(); c.arc(x, y, r + .035 * k, 0, Math.PI * 2); c.fill();
        c.globalAlpha = s.alpha * fade; c.fillStyle = s.color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
        continue;
      }
      // total length → partial reveal
      const pts = s.pts.map(p => this.px(p));
      let total = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      let left = total * prog;
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (const pass of [-1, 0, 1, 2]) {
        const j = pass <= 0 ? 0 : (pass === 1 ? 1 : -1) * s.width * k * 0.22;
        c.lineWidth = s.width * k * (pass === -1 ? 2.6 : pass === 0 ? 1 : 0.45);
        c.globalAlpha = s.alpha * fade * (pass === -1 ? 0.45 : pass === 0 ? 0.9 : 0.4);
        c.strokeStyle = pass === -1 ? 'rgba(8,10,14,1)' : s.color;
        c.setLineDash(s.dash ? [s.dash * k, s.dash * k * 0.8] : []);
        c.beginPath(); c.moveTo(pts[0][0] + j, pts[0][1] - j);
        let rem = left;
        for (let i = 1; i < pts.length && rem > 0; i++) {
          const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], L = Math.hypot(dx, dy);
          const f = Math.min(1, rem / (L || 1)); rem -= L;
          const wob = Math.sin((i + s.seed) * 2.3) * s.width * k * 0.08;
          c.lineTo(pts[i - 1][0] + dx * f + j + wob, pts[i - 1][1] + dy * f - j);
        }
        c.stroke();
      }
      left = 0;
    }
    c.setLineDash([]);
    c.globalAlpha = 1;
    this.tex.needsUpdate = true;
    this.dirty = false;
  }
}

import * as T from 'three';

// Chalk drawn directly onto the board surface (a diegetic canvas decal).
// Strokes are revealed in drawing order, jitter slightly, and are rubbed out.
//
// v1.7, the lifecycle (spec §8-b). Three faults made chalk "never quite finish" or vanish under the player's hand:
//  1. The last frame was skipped: `busy` turned false as soon as the clock passed every stroke's end, and update()
//     stopped drawing when not busy, so a stroke last drawn at 95% stayed at 95%. Now `busy` stays true until a frame
//     has been painted in which every stroke is complete and nothing is fading (`pending`).
//  2. Erasing was global and delayed: erase() faded the whole canvas and then emptied the stroke list, taking with it
//     strokes drawn after the erase began (a new selection). Now an erase marks the strokes that exist when it is
//     called, and only those fade.
//  3. Timers from finished animations (a knight's landing erased the board 900 ms later) reached into later
//     interactions. Now chalk has owners: `own(tag)` opens a new generation of a tag (the previous one is rubbed out),
//     strokes belong to that generation, and `later(owner, ms, f)` runs only if that owner is still the current one.
//     Nothing an old owner schedules can touch a newer owner's strokes.
type P = [number, number]; // world (x, z)
export interface Owner { readonly tag: string; readonly gen: number }
interface Stroke {
  kind: 'path' | 'text' | 'dot'
  pts: P[]; text?: string; size?: number
  color: string; width: number; dash?: number; alpha: number
  /** the end of a path: an arrowhead (filled, part of the same stroke), a fall (a cross beyond the end), nothing */
  end?: 'tri' | 'x'
  /** small ticks across the path at its bends (a cushion shot's rebound), drawn with the path */
  bends?: boolean
  t0: number; dur: number; seed: number
  tag: string; gen: number
  /** when this stroke began to be rubbed out (−1: not), and how long it takes */
  fade0: number; fadeDur: number
  /** drawing order: higher is drawn later (on top, its dark halo cutting the lines under it) */
  z: number
}
const EXTENT = 12; // canvas covers a 12×12 world square centred on the board
export interface Look { color?: string; width?: number; dash?: number; delay?: number; dur?: number; alpha?: number; z?: number }

export class Chalk {
  readonly mesh: T.Mesh;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: T.CanvasTexture;
  private strokes: Stroke[] = [];
  private dirty = true;
  /** the last painted frame was not final (a stroke still drawing or fading): keep painting */
  private pending = false;
  private gens = new Map<string, number>();
  private get clock() { return performance.now(); }
  /** Drawing speed multiplier (the aiming sketch draws fast so it is finished before the eye moves on). */
  tempo = 1;
  /** Strokes made now belong to this tag; a tag can be wiped alone (selection, hover ring, preview). */
  layer = '';
  /**
   * The seat the board is read from. Canvas angles turn with it: `up` is 12 o'clock as the player sees it (the far
   * side of the board), and writing faces the player (White sits at −z, so for White the canvas is read upside down).
   */
  seat: 'w' | 'b' = 'w';
  get up() { return this.seat === 'w' ? Math.PI / 2 : -Math.PI / 2; }
  /** Piece centres (world x, z): free text is placed where no piece stands on it. */
  avoid: P[] = [];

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
  /** Something is still to be painted: a change, or a frame that was not yet the final one. */
  get busy() { return this.dirty || this.pending; }

  // ── ownership ──
  private gen(tag: string) { return this.gens.get(tag) ?? 0; }
  /** Open a new generation of `tag`: what the previous generation drew is rubbed out, and its pending work is void. */
  own(tag: string, rub = 140): Owner {
    this.fade(s => s.tag === tag, rub);
    const g = this.gen(tag) + 1; this.gens.set(tag, g);
    return { tag, gen: g };
  }
  alive(o: Owner) { return this.gen(o.tag) === o.gen; }
  /** Draw as `o` (if it is still current). */
  as(o: Owner, draw: () => void) {
    if (!this.alive(o)) return;
    const was = this.layer; this.layer = o.tag;
    try { draw(); } finally { this.layer = was; }
  }
  /** Run `f` after `ms` only if `o` is still the current owner of its tag. Returns a cancel function. */
  later(o: Owner, ms: number, f: () => void) { const id = setTimeout(() => { if (this.alive(o)) f(); }, ms); return () => clearTimeout(id); }
  /** Rub out what `o` drew (only that). */
  eraseOwn(o: Owner, ms = 260) { this.fade(s => s.tag === o.tag && s.gen === o.gen, ms); }

  // ── rubbing out ──
  private fade(which: (s: Stroke) => boolean, ms: number) {
    const now = this.clock;
    for (const s of this.strokes) if (which(s) && s.fade0 < 0) { s.fade0 = now; s.fadeDur = Math.max(1, ms); }
    this.dirty = true;
  }
  /** Rub out everything on the board now (strokes made after this call are not touched). */
  erase(ms = 260) { this.fade(() => true, ms); }
  /** Rub out one tag now. */
  eraseTag(tag: string, ms = 200) { this.fade(s => s.tag === tag, ms); }
  /** Remove a tag at once. */
  remove(tag: string) { const n = this.strokes.length; this.strokes = this.strokes.filter(s => s.tag !== tag); if (this.strokes.length !== n) this.dirty = true; }
  clearNow() { this.strokes = []; this.dirty = true; }

  private push(s: Omit<Stroke, 't0' | 'dur' | 'tag' | 'gen' | 'fade0' | 'fadeDur' | 'z' | 'seed'> & { delay?: number; dur: number; z?: number; seed?: number }) {
    const { delay, ...rest } = s;
    this.strokes.push({ ...rest, seed: s.seed ?? Math.random() * 1000, t0: this.clock + (delay ?? 0) / this.tempo, dur: s.dur / this.tempo, tag: this.layer, gen: this.gen(this.layer), fade0: -1, fadeDur: 1, z: s.z ?? 0 });
    this.dirty = true;
  }

  // ── strokes ──
  path(pts: P[], o: Look & { end?: 'tri' | 'x'; bends?: boolean } = {}) {
    this.push({ kind: 'path', pts, color: o.color ?? '#f3efe2', width: o.width ?? 0.07, dash: o.dash, alpha: o.alpha ?? 0.92, end: o.end, bends: o.bends, delay: o.delay, dur: o.dur ?? 220, z: o.z });
  }
  /** An arrow: body and head are one stroke, so the head is always the same shape, sits exactly on the end, and is
   *  revealed by the same pen. `end: 'x'` ends it in a fall mark instead (beyond the end, never under a head). */
  arrow(a: P, b: P, o: Look & { end?: 'tri' | 'x' | 'none' } = {}) {
    this.path([a, b], { ...o, end: o.end === 'none' ? undefined : o.end ?? 'tri' });
  }
  /** An arrow along a bent route (a bishop's cushion shot): trimmed at both ends, a rebound tick at each bend. */
  route(pts: P[], o: Look & { trimStart?: number; trimEnd?: number; end?: 'tri' | 'x' | 'none' } = {}) {
    const q = pts.map(p => [p[0], p[1]] as P), cut = (a: P, b: P, r: number): P => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) / d * r, a[1] + (b[1] - a[1]) / d * r]; };
    if (q.length < 2) return;
    q[0] = cut(q[0], q[1], o.trimStart ?? .46);
    q[q.length - 1] = cut(q[q.length - 1], q[q.length - 2], o.trimEnd ?? .46);
    this.path(q, { ...o, end: o.end === 'none' ? undefined : o.end ?? 'tri', bends: q.length > 2 });
  }
  /** `sweep` < 1 draws only that fraction of the ring (used to show impulse). */
  circle(c: P, r: number, o: Look & { sweep?: number; start?: number } = {}) {
    const pts: P[] = [], sw = o.sweep ?? 1.04, a0 = o.start ?? .3, n = Math.max(8, Math.round(48 * sw));
    for (let i = 0; i <= n; i++) { const a = a0 + i / n * Math.PI * 2 * sw; pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
    this.path(pts, o);
  }
  /** A filled dot (a quiet square: where a piece may simply go). */
  dot(c: P, r: number, o: { color?: string; delay?: number; dur?: number; alpha?: number; z?: number } = {}) {
    this.push({ kind: 'dot', pts: [c], color: o.color ?? '#f3efe2', width: r, alpha: o.alpha ?? 0.8, delay: o.delay, dur: o.dur ?? 60, seed: 0, z: o.z });
  }
  /** Short radial strokes on a ring, centred on 12 o'clock: outward (`out` > 0) or inward. One per counted thing. */
  spikes(c: P, r: number, n: number, out: number, o: Look & { at?: number } = {}) {
    for (let i = 0; i < n; i++) {
      const a = (o.at ?? this.up) + (i - (n - 1) / 2) * .36, r0 = r + Math.sign(out) * .04, r1 = r + out;
      this.path([[c[0] + Math.cos(a) * r0, c[1] + Math.sin(a) * r0], [c[0] + Math.cos(a) * r1, c[1] + Math.sin(a) * r1]], { width: .045, ...o, dash: undefined });
    }
  }
  /** A cushion's mark on a ring: a short radial tick on the side the shot comes from (the rim it bounced off). */
  tick(c: P, r: number, toward: P, o: Look = {}) {
    const a = Math.atan2(toward[1] - c[1], toward[0] - c[0]);
    this.path([[c[0] + Math.cos(a) * (r + .03), c[1] + Math.sin(a) * (r + .03)], [c[0] + Math.cos(a) * (r + .17), c[1] + Math.sin(a) * (r + .17)]], { width: .05, ...o, dash: undefined });
  }
  /** A cushion's bend in miniature (v1.8): a chevron whose two arms run along the real incoming and outgoing directions
   *  of the rebound, so its point faces the rim the piece bounces off. Centred on c; s is the arm length. */
  chevron(c: P, s: number, inDir: P, outDir: P, o: Look = {}) {
    const n = (v: P): P => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l] }, a = n(inDir), b = n(outDir)
    // the apex where the two directions meet; the shape is shifted so its centroid sits on c
    const p0: P = [-a[0] * s, -a[1] * s], p2: P = [b[0] * s, b[1] * s], cx = (p0[0] + p2[0]) / 3, cy = (p0[1] + p2[1]) / 3
    this.path([[c[0] + p0[0] - cx, c[1] + p0[1] - cy], [c[0] - cx, c[1] - cy], [c[0] + p2[0] - cx, c[1] + p2[1] - cy]], { width: .055, ...o, dash: undefined })
  }
  cross(c: P, s: number, o: Look = {}) {
    this.path([[c[0] - s, c[1] - s], [c[0] + s, c[1] + s]], o);
    this.path([[c[0] + s, c[1] - s], [c[0] - s, c[1] + s]], { ...o, delay: (o.delay ?? 0) + 90 });
  }
  /** world width of a line of chalk writing */
  private textWidth(text: string, size: number) {
    const k = 2048 / EXTENT; this.ctx.font = `${Math.round(size * k)}px 'Nanum Pen Script', 'Gaegu', cursive`;
    return this.ctx.measureText(text).width / k;
  }
  /** Where a mark is written: at the anchor if it is clear, otherwise at the nearest spot round it where no piece and
   *  no other writing stands. */
  private place(text: string, at: P, size: number): P {
    const w = this.textWidth(text, size) + .12, h = size * 1.05, lim = EXTENT / 2 - .2;
    const boxes = this.strokes.filter(s => s.kind === 'text').map(s => ({ c: s.pts[0], w: this.textWidth(s.text!, s.size!) + .12, h: s.size! * 1.05 }));
    const cost = (c: P) => {
      if (Math.abs(c[0]) + w / 2 > lim || Math.abs(c[1]) + h / 2 > lim) return Infinity;
      let v = 0;
      for (const q of this.avoid) {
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
  /** A written mark (numerals and symbols only: words are never chalked on the board, spec §8). */
  text(text: string, at: P, o: { size?: number; color?: string; delay?: number; dur?: number; alpha?: number; fixed?: boolean; z?: number } = {}) {
    const size = o.size ?? 0.42;
    if (!o.fixed) at = this.place(text, at, size);
    this.push({ kind: 'text', pts: [at], text, size, color: o.color ?? '#f3efe2', width: 0, alpha: o.alpha ?? 0.95, delay: o.delay, dur: o.dur ?? 32 * text.length + 120, seed: 0, z: o.z });
  }

  private lastDraw = 0;
  update(_dtMs: number) {
    if (!this.dirty && !this.pending) return;
    if (!this.dirty && this.clock - this.lastDraw < 22) return; // a 45 fps pen is enough; `pending` keeps us coming
    const now = this.clock;
    this.lastDraw = now;
    // finished fades leave
    const n0 = this.strokes.length;
    this.strokes = this.strokes.filter(s => s.fade0 < 0 || now - s.fade0 < s.fadeDur);
    const c = this.ctx;
    c.clearRect(0, 0, 2048, 2048);
    const k = 2048 / EXTENT;
    let unfinished = false;
    const order = this.strokes.map((s, i) => ({ s, i })).sort((a, b) => a.s.z - b.s.z || a.i - b.i);
    for (const { s } of order) {
      const prog = now < s.t0 ? 0 : s.dur <= 0 ? 1 : Math.min(1, (now - s.t0) / s.dur);
      const fade = s.fade0 < 0 ? 1 : Math.max(0, 1 - (now - s.fade0) / s.fadeDur);
      if (prog < 1 || s.fade0 >= 0) unfinished = true;
      if (!(prog > 0) || fade <= 0) continue;
      c.globalAlpha = s.alpha * fade;
      c.strokeStyle = c.fillStyle = s.color;
      if (s.kind === 'text') { this.drawText(s, prog, fade, k); continue; }
      if (s.kind === 'dot') {
        const [x, y] = this.px(s.pts[0]), r = s.width * k * Math.min(1, .4 + prog * .6);
        c.globalAlpha = .4 * s.alpha * fade; c.fillStyle = 'rgba(8,10,14,1)'; c.beginPath(); c.arc(x, y, r + .035 * k, 0, Math.PI * 2); c.fill();
        c.globalAlpha = s.alpha * fade; c.fillStyle = s.color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
        continue;
      }
      this.drawPath(s, prog, fade, k);
    }
    c.setLineDash([]);
    c.globalAlpha = 1;
    this.tex.needsUpdate = true;
    this.dirty = false; void n0;
    // the frame just painted was the final one only if nothing in it was still drawing or fading
    this.pending = unfinished;
  }
  private drawText(s: Stroke, prog: number, fade: number, k: number) {
    const c = this.ctx, [x, y] = this.px(s.pts[0]);
    c.save(); c.translate(x, y); c.rotate(this.seat === 'w' ? Math.PI : 0); // readable from the player's seat
    c.font = `${Math.round(s.size! * k)}px 'Nanum Pen Script', 'Gaegu', cursive`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(s.text!).width;
    c.beginPath(); c.rect(-w / 2 - 4, -s.size! * k, (w + 8) * prog, s.size! * k * 2); c.clip();
    c.save(); c.globalAlpha = .55 * fade; c.strokeStyle = 'rgba(8,10,14,1)'; c.lineWidth = s.size! * k * .16; c.lineJoin = 'round'; c.strokeText(s.text!, 0, 0); c.restore();
    c.fillText(s.text!, 0, 0); c.restore();
  }
  /**
   * A path and its end as one glyph. The body is trimmed so that it stops where the head begins (an arrowhead never
   * sits on a line) or at the rim of the fall cross; the pen reveals body then head; every pass (dark halo, colour,
   * grain) draws body and head together, so a halo of a later stroke cuts cleanly across an earlier one.
   */
  private drawPath(s: Stroke, prog: number, fade: number, k: number) {
    const c = this.ctx, raw = s.pts.map(p => this.px(p));
    const W = s.width * k, H = s.end === 'tri' ? Math.max(.2 * k, W * 3.4) : s.end === 'x' ? .17 * k : 0;
    const seg = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    let total = 0; for (let i = 1; i < raw.length; i++) total += seg(raw[i - 1], raw[i]);
    // trim the body at the end by the head's length (arrow) or the cross's half-size (fall: the cross sits beyond)
    const pts = raw.map(p => [p[0], p[1]] as P);
    const last = pts.length - 1, dirEnd: P = (() => { const a = raw[last - 1] ?? raw[last], b = raw[last], d = seg(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; })();
    const tip: P = [raw[last][0], raw[last][1]];
    if (s.end === 'tri') { pts[last] = [tip[0] - dirEnd[0] * H * .82, tip[1] - dirEnd[1] * H * .82]; }
    const bodyLen = Math.max(0, total - (s.end === 'tri' ? H * .82 : 0));
    const reveal = (bodyLen + (s.end ? H : 0)) * prog;
    const bodyShown = Math.min(bodyLen, reveal), headProg = s.end ? Math.max(0, Math.min(1, (reveal - bodyLen) / H)) : 0;
    const xc: P = s.end === 'x' ? [tip[0] + dirEnd[0] * H * 1.25, tip[1] + dirEnd[1] * H * 1.25] : tip;
    const body = (j: number) => {
      c.beginPath(); c.moveTo(pts[0][0] + j, pts[0][1] - j);
      let rem = bodyShown;
      for (let i = 1; i < pts.length && rem > 0; i++) {
        const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], L = Math.hypot(dx, dy);
        const f = Math.min(1, rem / (L || 1)); rem -= L;
        const wob = Math.sin((i + s.seed) * 2.3) * W * 0.08;
        c.lineTo(pts[i - 1][0] + dx * f + j + wob, pts[i - 1][1] + dy * f - j);
      }
      c.stroke();
    };
    const head = (grow: number, fill: boolean) => {
      if (!s.end || headProg <= 0) return;
      const g = headProg * grow;
      if (s.end === 'tri') {
        const nx = -dirEnd[1], ny = dirEnd[0], L = H * g, Wd = H * .52 * g;
        c.beginPath(); c.moveTo(tip[0], tip[1]);
        c.lineTo(tip[0] - dirEnd[0] * L + nx * Wd, tip[1] - dirEnd[1] * L + ny * Wd);
        c.lineTo(tip[0] - dirEnd[0] * L * .78, tip[1] - dirEnd[1] * L * .78); // a slight notch: a drawn head, not a flag
        c.lineTo(tip[0] - dirEnd[0] * L - nx * Wd, tip[1] - dirEnd[1] * L - ny * Wd);
        c.closePath(); if (fill) c.fill(); c.stroke();
      } else {
        const r = H * g; c.beginPath();
        c.moveTo(xc[0] - r, xc[1] - r); c.lineTo(xc[0] + r, xc[1] + r); c.moveTo(xc[0] + r, xc[1] - r); c.lineTo(xc[0] - r, xc[1] + r); c.stroke();
      }
    };
    const bends = () => {
      if (!s.bends) return;
      let run = 0;
      for (let i = 1; i < raw.length - 1; i++) {
        run += seg(raw[i - 1], raw[i]); if (run > bodyShown) break;
        // a short tick across the bend, along the bisector: where the shot rebounds off the rim
        const a = raw[i - 1], b = raw[i], d = raw[i + 1], u1 = [(b[0] - a[0]) / (seg(a, b) || 1), (b[1] - a[1]) / (seg(a, b) || 1)], u2 = [(d[0] - b[0]) / (seg(b, d) || 1), (d[1] - b[1]) / (seg(b, d) || 1)];
        let bx = u2[0] - u1[0], by = u2[1] - u1[1]; const bl = Math.hypot(bx, by) || 1; bx /= bl; by /= bl;
        const r = .13 * k; c.beginPath(); c.moveTo(b[0] - bx * r * .2, b[1] - by * r * .2); c.lineTo(b[0] - bx * r, b[1] - by * r); c.stroke();
      }
    };
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const pass of [-1, 0, 1, 2]) {
      const j = pass <= 0 ? 0 : (pass === 1 ? 1 : -1) * W * 0.22;
      c.lineWidth = W * (pass === -1 ? 2.6 : pass === 0 ? 1 : 0.45);
      c.globalAlpha = s.alpha * fade * (pass === -1 ? 0.45 : pass === 0 ? 0.9 : 0.4);
      c.strokeStyle = c.fillStyle = pass === -1 ? 'rgba(8,10,14,1)' : s.color;
      c.setLineDash(s.dash ? [s.dash * k, s.dash * k * 0.8] : []);
      body(j);
      c.setLineDash([]);
      if (pass <= 0) { head(1, true); bends(); }
    }
  }
}

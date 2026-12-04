// The aiming chalk-work: before a collision is committed, the engine's own result is sketched on the board in stroke
// order (run-up, contact, outcome). v1.7 grammar (spec §8): hue says only what happens to a body (falls: coral for
// theirs, blue for mine; moved without falling: amber; plain motion: ivory), the shape says only how it moves (a bend
// with a rebound tick is a cushion shot, an arc is a knight's flight, a dashed line a move that touches nothing), the
// end says where it stops (head: comes to rest; cross beyond the rim: falls). No words are chalked.
// Arrows that share a line are laid out in lanes so a recoil never lies on its own run-up; marks are drawn in order of
// importance so the most important line's dark halo cuts the others where they cross.
import { MASS, make, type Mode, type Move, type Pos } from '../engine/rules';
import { X, Z } from './stage';
import type { Chalk } from './chalk';
import { INK } from './ink';

type P = [number, number];

/**
 * o.half: 半 seal, only the run-up and the first contact are sketched.
 * o.classical: 速 seal, the whole sketch is computed with Newtonian mechanics.
 */
export function sketch(chalk: Chalk, pos: Pos, m: Move, mode: Mode, o: { newton?: boolean; half?: boolean; classical?: boolean } = {}) {
  // the preview is its own owner: a new preview rubs out the old one and voids anything it had scheduled
  const owner = chalk.own('pre', 0);
  chalk.tempo = 2.4;
  try { chalk.as(owner, () => draw(chalk, pos, m, mode, o)); } finally { chalk.tempo = 1; }
}

/** One arrow of the sketch along the collision line, before layout: from s0 to s1 (line parameter), what it means. */
interface Mark { s0: number; s1: number; color: string; end: 'tri' | 'x'; z: number; delay: number; lane?: number; prefer?: number }

function draw(chalk: Chalk, pos: Pos, m: Move, mode: Mode, o: { newton?: boolean; half?: boolean; classical?: boolean }) {
  const w = (s: number): P => [X(s), Z(s)];
  const r = make(pos, m, mode, { newton: o.classical });
  if (!r.out.clash && !r.out.stomp) { // a move that touches nothing: a quiet dashed path (a bend if it rebounds)
    chalk.route(m.via !== undefined ? [w(m.from), w(m.via), w(m.to)] : [w(m.from), w(m.to)], { dash: .12, alpha: .75, dur: 160, color: INK.plain })
    for (const x of r.out.shock ?? []) shockMark(chalk, pos, m, x, 200)
    return
  }
  if (r.out.stomp) { // the knight's flight is an arc; it lands, the piece under it is gone
    const a = w(m.from), t = w(m.to), mid: P = [(a[0] + t[0]) / 2, (a[1] + t[1]) / 2], d = Math.hypot(t[0] - a[0], t[1] - a[1]) || 1
    const nrm: P = [-(t[1] - a[1]) / d, (t[0] - a[0]) / d], arc: P[] = []
    for (let i = 0; i <= 12; i++) { const u = i / 12, h = Math.sin(u * Math.PI) * .32; arc.push([a[0] + (t[0] - a[0]) * u + nrm[0] * h, a[1] + (t[1] - a[1]) * u + nrm[1] * h]) }
    const q = arc.slice(2, -2) // off the two bases
    chalk.path(q, { dash: .1, alpha: .7, dur: 160, end: 'tri', z: 1 }); void mid
    chalk.circle(t, .42, { delay: 150, dur: 160, color: INK.gain, z: 2 }); chalk.cross(t, .2, { delay: 300, dur: 90, color: INK.gain, z: 2 })
    for (const x of r.out.shock ?? []) shockMark(chalk, pos, m, x, 360)
    return
  }
  const cl = r.out.clash!, line = cl.line
  const A = w(line[0]), B = w(line[1] ?? line[0]), dir: P = [B[0] - A[0], B[1] - A[1]], dl = Math.hypot(dir[0], dir[1]) || 1
  const nrm: P = [-dir[1] / dl, dir[0] / dl], LANE = .19
  const at = (s: number, lane = 0): P => [A[0] + dir[0] * s + nrm[0] * lane * LANE, A[1] + dir[1] * s + nrm[1] * lane * LANE]
  const att = cl.sim.tracks.find(t => t.id === cl.attacker)!
  const touch = att.keys[0].s
  // ① run-up: from the mover's square to the contact, solid (momentum carried); a cushion shot bends at the rim
  const ring = (a: P, b: P, rr: number): P => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) / d * rr, a[1] + (b[1] - a[1]) / d * rr] }
  const contact = cl.sim.contacts[0], hitS = contact ? contact.s : touch
  const runEnd = at(hitS - Math.sign(hitS - touch || 1) * .05)
  if (m.via !== undefined) chalk.route([w(m.from), w(m.via), runEnd], { dur: 200, alpha: .85, trimEnd: 0, color: INK.plain, z: 1 })
  else chalk.arrow(ring(w(m.from), runEnd, .46), runEnd, { dur: 200, alpha: .85, color: INK.plain, z: 1 })
  if (o.half) {
    if (contact) { chalk.circle(at(contact.s), .3, { delay: 260, dur: 140, z: 2 }); chalk.text('?', [at(contact.s)[0], at(contact.s)[1] + .62], { size: .5, delay: 380, z: 2 }) }
    return
  }
  // ② every body that ends somewhere else: one arrow each, laid out in lanes along the line
  const marks: Mark[] = []
  let delay = 300
  const runSpan = { lo: Math.min(touch, hitS), hi: Math.max(touch, hitS) }
  for (const tr of cl.sim.tracks) {
    const s0 = tr.keys[0].s, piece = r.out.removed.find(x => x.id === tr.id) ?? pos.board.find(x => x?.id === tr.id) ?? pos.board[m.from]!
    if (tr.exit) {
      const edge = tr.exit.side > 0 ? line.length - .5 : -.5
      marks.push({ s0: tr.id === cl.attacker ? hitS : s0, s1: edge, color: piece.side === pos.turn ? INK.loss : INK.gain, end: 'x', z: 3, delay, prefer: tr.id === cl.attacker ? 1 : undefined })
    } else {
      // where the engine really puts it (the position after the move), as a place on the line; the attacker's own
      // start on the line is where its run-up ended (s0), so a queen that stops where it struck draws nothing more
      const sq = r.pos.board.findIndex(x => x?.id === tr.id), s1 = line.indexOf(sq)
      if (sq < 0 || s1 < 0 || s1 === Math.round(s0)) continue
      marks.push({ s0, s1, color: INK.push, end: 'tri', z: 2, delay, prefer: tr.id === cl.attacker ? 1 : undefined })
    }
    delay += 160
  }
  layout(marks, runSpan) // the run-up occupies lane 0 over its span: nothing else may lie on it
  for (const mk of marks) {
    const a = at(mk.s0, mk.lane), b = at(mk.s1, mk.lane)
    // a lane other than 0 starts with a short hook from the body's square, so it is clear whose arrow it is
    const pts: P[] = mk.lane ? [at(mk.s0, 0), a, b] : [a, b]
    chalk.path(trimStart(pts, mk.lane ? .3 : .34), { dur: 180, delay: mk.delay, color: mk.color, end: mk.end, z: mk.z, alpha: .95 })
  }
  // ③ the classical (wrong) answer, faint: a grey cross where Newton would have had a piece fall
  if (o.newton) {
    const n = make(pos, m, mode, { newton: true }).out.clash!
    for (const tr of n.sim.tracks) {
      if (!tr.exit || cl.sim.tracks.find(x => x.id === tr.id)?.exit) continue
      const beyond = at((tr.exit.side > 0 ? line.length - .5 : -.5) + tr.exit.side * .55, -2)
      chalk.cross(beyond, .16, { delay: delay + 200, alpha: .5, color: INK.newton, dash: .05, z: 0 })
    }
  }
  void MASS
}
/** Lanes with the run-up taken into account (lane 0 is busy over the run-up span). */
function layout(marks: Mark[], run: { lo: number; hi: number }) {
  const used: { lane: number; lo: number; hi: number }[] = [{ lane: 0, lo: run.lo - .2, hi: run.hi + .2 }]
  for (const m of [...marks].sort((a, b) => b.z - a.z || a.delay - b.delay)) {
    const lo = Math.min(m.s0, m.s1) - .12, hi = Math.max(m.s0, m.s1) + .12
    const pref = m.prefer ?? 0, cands = [pref, 0, 1, -1, 2, -2, 3]
    m.lane = cands.find(L => !used.some(u => u.lane === L && u.lo < hi && lo < u.hi)) ?? 3
    used.push({ lane: m.lane, lo, hi })
  }
}
function trimStart(pts: P[], r: number): P[] {
  const q = pts.map(p => [p[0], p[1]] as P), a = q[0], b = q[1], d = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (d <= r * 1.2) return q.length > 2 ? q.slice(1) : q
  q[0] = [a[0] + (b[0] - a[0]) / d * r, a[1] + (b[1] - a[1]) / d * r]
  return q
}
/** A knight's landing shock: neighbours slide one square away (amber) or over the rim (a cross). */
function shockMark(chalk: Chalk, pos: Pos, m: Move, x: { id: string; from: number; to: number | null }, delay: number) {
  const w = (s: number): P => [X(s), Z(s)], piece = pos.board[x.from]
  const a = w(x.from), land = w(m.to), d: P = [a[0] - land[0], a[1] - land[1]], dl = Math.hypot(d[0], d[1]) || 1
  const u: P = [d[0] / dl, d[1] / dl]
  if (x.to === null) {
    const b: P = [a[0] + u[0] * .62, a[1] + u[1] * .62]
    chalk.path([[a[0] + u[0] * .3, a[1] + u[1] * .3], b], { dur: 120, delay, color: piece?.side === pos.turn ? INK.loss : INK.gain, end: 'x', z: 3 })
  } else {
    const b = w(x.to)
    chalk.path([[a[0] + u[0] * .3, a[1] + u[1] * .3], [b[0] - u[0] * .2, b[1] - u[1] * .2]], { dur: 120, delay, color: INK.push, end: 'tri', z: 2 })
  }
}

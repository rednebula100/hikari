// Alpha-beta opponent for classic chess and 衝. Internally it searches
// pseudo-legal moves and treats "own King removed" as a loss (king-capture search),
// which is equivalent to legality for search purposes and much cheaper.
import { MASS, file, kingSq, legal, make, other, pseudo, rank, ringOf, pliesToCollapse, toFen, type Mode, type Move, type Pos, type Side } from './rules.ts'

export type Level = 1 | 2 | 3 | 4
export const LEVEL_NAME: Record<Level, string> = { 1: '쉬움', 2: '보통', 3: '어려움', 4: '매우 어려움' }
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 }
export const WIN = 10000

export function rng(seed: number) {
  let s = seed >>> 0
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const centre = (s: number) => 3.5 - Math.max(Math.abs(file(s) - 3.5), Math.abs(rank(s) - 3.5)) // 0 edge … 3 centre
export function evaluate(p: Pos, side: Side, mode: Mode): number {
  let v = 0
  const soon = mode === 'clash' ? pliesToCollapse(p) : Infinity, doomed = p.fallen ?? 0
  const dread = soon < 14 ? 1 - soon / 14 : 0
  for (let s = 0; s < 64; s++) {
    const x = p.board[s]; if (!x) continue
    let w = VALUE[x.kind]
    if (x.kind === 'n' || x.kind === 'b') w += 0.07 * centre(s)
    if (x.kind === 'p') w += 0.05 * (x.side === 'w' ? rank(s) - 1 : 6 - rank(s))
    if (x.kind === 'k') w += mode === 'clash' ? 0.25 * centre(s) - (centre(s) === 0 ? 0.6 : 0) : -0.04 * centre(s)
    if (mode === 'clash' && x.kind !== 'k' && centre(s) === 0) w -= 0.04 * MASS[x.kind] // edges are cliffs
    if (dread && ringOf(s) === doomed) w -= (x.kind === 'k' ? 30 : VALUE[x.kind]) * dread // the ring that is about to fall
    v += x.side === side ? w : -w
  }
  // home walls: a king on its own back rank behind whole wall is safe there; a broken segment behind it is not
  if (p.walls && !(p.fallen ?? 0)) for (const sd of ['w', 'b'] as Side[]) {
    const k = kingSq(p, sd); if (k < 0 || rank(k) !== (sd === 'w' ? 0 : 7)) continue
    let hp = 0; for (const f of [file(k) - 1, file(k), file(k) + 1]) if (f >= 0 && f < 8) hp += p.walls[(sd === 'w' ? 0 : 8) + f]
    v += (sd === side ? 1 : -1) * (hp - 4) * .12
  }
  return v
}

export function orderMoves(p: Pos, ms: Move[]) { return order(p, ms) }
function order(p: Pos, ms: Move[]) {
  const score = (m: Move) => (m.flag === 'c' ? 10 + VALUE[p.board[m.to]?.kind ?? 'p'] - VALUE[m.kind] / 10 : 0) + (m.promo === 'q' ? 8 : 0)
  return ms.sort((a, b) => score(b) - score(a))
}

function search(p: Pos, depth: number, alpha: number, beta: number, mode: Mode): number {
  const me = p.turn
  if (depth === 0) return evaluate(p, me, mode)
  const ms = order(p, pseudo(p, mode).filter(m => !(mode === 'clash' && m.flag === 'c' && m.promo && m.promo !== 'q')))
  let best = -Infinity, any = false
  for (const m of ms) {
    const r = make(p, m, mode)
    if (kingSq(r.pos, me) < 0) continue // illegal (or suicidal chain)
    any = true
    const v = kingSq(r.pos, other(me)) < 0 ? WIN + depth : -search(r.pos, depth - 1, -beta, -alpha, mode)
    if (v > best) best = v
    if (v > alpha) alpha = v
    if (alpha >= beta) break
  }
  if (!any) return -WIN / 2 // no move keeps the king: treat as lost
  return best
}

/** Quiescence: keep resolving collisions until the position is quiet (stand pat on the static value). For the move
 *  marks (grade.ts); the full machine has its own copy inside deep() with its node counting. */
export function quiesce(q: Pos, alpha: number, beta: number, qd: number, mode: Mode): number {
  const me = q.turn, stand = evaluate(q, me, mode)
  if (stand >= beta) return stand
  if (stand > alpha) alpha = stand
  if (qd === 0) return stand
  for (const m of order(q, pseudo(q, mode).filter(m => m.flag === 'c' && !(m.promo && m.promo !== 'q')))) {
    const r = make(q, m, mode)
    if (kingSq(r.pos, me) < 0) continue
    const v = kingSq(r.pos, other(me)) < 0 ? WIN : -quiesce(r.pos, -beta, -alpha, qd - 1, mode)
    if (v >= beta) return v
    if (v > alpha) alpha = v
  }
  return alpha
}
/** How a player of the machine plays: search depth, noise on its judgement, and how often it slips. */
export interface Skill { depth: number; noise: number; blunder: number }
export const LEVEL_SKILL: Record<Level, Skill> = { 1: { depth: 1, noise: 1.2, blunder: 0 }, 2: { depth: 2, noise: .15, blunder: 0 }, 3: { depth: 3, noise: .04, blunder: 0 }, 4: { depth: 3, noise: 0, blunder: 0 } }
/**
 * The ranked automaton's strength for a rating, continuous in every term: it searches deeper (one ply at 1000 and
 * below, two up to 1500, three above), its judgement is less noisy (1.5 pawns of noise at 600, falling by e every
 * 330 points to a floor of 0.02), and it slips less often (a wild move 22% of the time at 600, none from 1170 on).
 */
export function skillFor(rating: number): Skill {
  const r = Math.max(600, Math.min(2400, rating))
  return { depth: r < 1000 ? 1 : r < 1500 ? 2 : 3, noise: Math.max(.02, 1.5 * Math.exp(-(r - 600) / 330)), blunder: Math.max(0, .22 - (r - 600) / 2600) }
}

export function choose(p: Pos, mode: Mode, level: Level, random: () => number, history: readonly string[] = []): Move | null {
  if (level === 4) return deep(p, mode, history)
  return chooseWith(p, mode, LEVEL_SKILL[level] ?? LEVEL_SKILL[2], random, history)
}

// ── 매우 어려움: the full machine. Iterative deepening under a time budget, a transposition table keyed by position,
// principal-variation and killer move ordering, and a quiescence search that keeps resolving collisions until the
// position is quiet (a line cut off in the middle of a capture sequence is the classic horizon blunder). No noise. ──
const EXACT = 0, LOWER = 1, UPPER = 2
interface TT { d: number; v: number; f: number; m?: string }
const key = (m: Move) => m.from + ',' + m.to + (m.promo ?? '')
/** Seconds the full machine may think per move. */
export let DEEP_BUDGET = 3.2
/** what the last deep search reached (for probes) */
export const deepStats = { depth: 0, nodes: 0 }
export function setDeepBudget(s: number) { DEEP_BUDGET = s }
export function deep(p: Pos, mode: Mode, history: readonly string[] = [], budget = DEEP_BUDGET, maxDepth = 12): Move | null {
  const root = legal(p, mode)
  if (!root.length) return null
  if (root.length === 1) return root[0]
  const tt = new Map<string, TT>(), killers: string[][] = [], t0 = Date.now(), stop = () => Date.now() - t0 > budget * 1000
  let aborted = false, nodes = 0
  const fen = (q: Pos) => toFen(q, false)
  const sorted = (q: Pos, ms: Move[], ply: number, pv?: string) => {
    const k = killers[ply] ?? []
    const sc = (m: Move) => { const id = key(m); return id === pv ? 1e6 : (m.flag === 'c' ? 1000 + 10 * VALUE[q.board[m.to]?.kind ?? 'p'] - VALUE[m.kind] : 0) + (m.promo === 'q' ? 900 : 0) + (k.includes(id) ? 500 : 0) }
    return ms.map(m => [sc(m), m] as const).sort((a, b) => b[0] - a[0]).map(x => x[1])
  }
  const quiet = (q: Pos, alpha: number, beta: number, qd: number): number => {
    const me = q.turn, stand = evaluate(q, me, mode)
    if (stand >= beta) return stand
    if (stand > alpha) alpha = stand
    if (qd === 0) return stand
    const caps = sorted(q, pseudo(q, mode).filter(m => m.flag === 'c' && !(m.promo && m.promo !== 'q')), 0)
    for (const m of caps) {
      const r = make(q, m, mode); nodes++
      if (kingSq(r.pos, me) < 0) continue
      const v = kingSq(r.pos, other(me)) < 0 ? WIN : -quiet(r.pos, -beta, -alpha, qd - 1)
      if (v >= beta) return v
      if (v > alpha) alpha = v
    }
    return alpha
  }
  const search2 = (q: Pos, depth: number, alpha: number, beta: number, ply: number): number => {
    if ((++nodes & 63) === 0 && stop()) { aborted = true; return 0 }
    if (depth <= 0) return quiet(q, alpha, beta, 4)
    const h = fen(q), e = tt.get(h), a0 = alpha
    if (e && e.d >= depth) {
      if (e.f === EXACT) return e.v
      if (e.f === LOWER && e.v >= beta) return e.v
      if (e.f === UPPER && e.v <= alpha) return e.v
    }
    const me = q.turn
    const ms = sorted(q, pseudo(q, mode).filter(m => !(mode === 'clash' && m.flag === 'c' && m.promo && m.promo !== 'q')), ply, e?.m)
    let best = -Infinity, bestM: string | undefined, any = false
    for (const m of ms) {
      const r = make(q, m, mode)
      if (kingSq(r.pos, me) < 0) continue
      any = true
      const v = kingSq(r.pos, other(me)) < 0 ? WIN + depth : -search2(r.pos, depth - 1, -beta, -alpha, ply + 1)
      if (aborted) return 0
      if (v > best) { best = v; bestM = key(m) }
      if (v > alpha) alpha = v
      if (alpha >= beta) {
        if (m.flag !== 'c') { const k = killers[ply] ??= []; if (!k.includes(key(m))) { k.unshift(key(m)); k.length = Math.min(k.length, 2) } }
        break
      }
    }
    if (!any) best = -WIN / 2
    tt.set(h, { d: depth, v: best, f: best <= a0 ? UPPER : best >= beta ? LOWER : EXACT, m: bestM })
    return best
  }
  let best = sorted(p, root, 0)[0], pv: string | undefined
  for (let d = 1; d <= maxDepth; d++) {
    let bestV = -Infinity, cand: Move | null = null, alpha = -Infinity
    for (const m of sorted(p, root, 0, pv)) {
      const r = make(p, m, mode)
      let v = kingSq(r.pos, other(p.turn)) < 0 ? WIN + 50 : -search2(r.pos, d - 1, -Infinity, -alpha, 1)
      if (aborted) break
      const seen = history.filter(x => x === fen(r.pos)).length
      if (seen && v > -0.5) v -= 0.6 * seen
      if (r.pos.half > 60 && v > 1) v -= (r.pos.half - 60) * 0.02
      if (v > bestV) { bestV = v; cand = m }
      if (v > alpha) alpha = v
    }
    if (cand && (!aborted || d === 1 || bestV > -Infinity)) { best = cand; pv = key(cand); deepStats.depth = d }
    if (aborted || bestV >= WIN) break
  }
  deepStats.nodes = nodes
  return best
}
export function chooseWith(p: Pos, mode: Mode, skill: Skill, random: () => number, history: readonly string[] = []): Move | null {
  const ms = legal(p, mode)
  if (!ms.length) return null
  const depth = skill.depth, noise = skill.blunder > 0 && random() < skill.blunder ? skill.noise * 6 + 1 : skill.noise // a slip: this move is judged badly
  let best: Move | null = null, bestV = -Infinity
  for (const m of order(p, ms)) {
    const r = make(p, m, mode)
    let v = (kingSq(r.pos, other(p.turn)) < 0 ? WIN : -search(r.pos, depth - 1, -Infinity, Infinity, mode)) + (random() - 0.5) * noise
    // when not losing, steer away from repeating positions (and from the 50-move wall)
    const seen = history.filter(h => h === toFen(r.pos, false)).length
    if (seen && v > -0.5) v -= 0.6 * seen
    if (r.pos.half > 60 && v > 1) v -= (r.pos.half - 60) * 0.02
    if (v > bestV) { bestV = v; best = m }
  }
  return best
}

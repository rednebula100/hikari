// Alpha-beta opponent for classic chess and 衝. Internally it searches
// pseudo-legal moves and treats "own King removed" as a loss (king-capture search),
// which is equivalent to legality for search purposes and much cheaper.
import { MASS, file, kingSq, legal, make, other, pseudo, rank, ringOf, pliesToCollapse, toFen, type Mode, type Move, type Pos, type Side } from './rules.ts'

export type Level = 1 | 2 | 3
export const LEVEL_NAME: Record<Level, string> = { 1: '쉬움', 2: '보통', 3: '어려움' }
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 }
const WIN = 10000

export function rng(seed: number) {
  let s = seed >>> 0
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const centre = (s: number) => 3.5 - Math.max(Math.abs(file(s) - 3.5), Math.abs(rank(s) - 3.5)) // 0 edge … 3 centre
function evaluate(p: Pos, side: Side, mode: Mode): number {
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

/** How a player of the machine plays: search depth, noise on its judgement, and how often it slips. */
export interface Skill { depth: number; noise: number; blunder: number }
export const LEVEL_SKILL: Record<Level, Skill> = { 1: { depth: 1, noise: 1.2, blunder: 0 }, 2: { depth: 2, noise: .15, blunder: 0 }, 3: { depth: 3, noise: .04, blunder: 0 } }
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
  return chooseWith(p, mode, LEVEL_SKILL[level], random, history)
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

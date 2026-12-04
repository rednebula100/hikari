// 당구 문제 — the problem book. Shared by the game, the generator and the tests.
//
// Two families:
//  • target problems: no kings, Black's pieces are frozen targets, White moves `depth` times in a row (billiards).
//  • mate problems:   real 衝 rules with kings; Black answers with the best defence.
import { fromFen, kingSq, kingThreatened, legal, make, name, parse, pseudo, file, rank, sq, type Kind, type Mode, type Move, type Outcome, type Pos } from '../engine/rules.ts'

export type Seal = '半' | '速' | '盲' | '二' | '宣' | '敵' | '三' | '一'
export type Goal =
  | { type: 'drop'; n: number; keep?: boolean }
  | { type: 'target'; squares: number[]; keep?: boolean }
  | { type: 'mate' }

export interface Puzzle {
  id: number          // 1..100, book order
  tier: number        // 1..10 stars
  fen: string
  depth: number       // White moves (target) or mate-in-N
  goal: Goal
  solution: string[]  // one solution, UCI-ish "e2e4" (+ promo letter); mate: White's moves only
  total: number       // number of move sequences an exhaustive search had to consider
  solutions: number   // how many of them solve it (mate: forcing first moves)
  score: number       // difficulty score used for ordering
  newton?: boolean    // the classical prediction gets this one wrong (★4)
  chain?: number      // contacts in the stored solution
  seals: Seal[]
  /** The problem's name (hints at the idea, never the answer) */
  name?: string
  /** The idea it is built on (generator theme) */
  theme?: string
  /** Plausible first moves that fail (tries) */
  tries?: number
  /** v1.7: the key idea in words, shown once it is solved (every problem has its own; compose.ts) */
  key?: string
}

/** Seals in force at each tier (cumulative where they can combine). */
export function sealsFor(tier: number, depth: number, mate: boolean): Seal[] {
  const s: Seal[] = []
  if (tier === 3) s.push('半')
  if (tier === 4) s.push('速')
  if (tier >= 5) s.push('盲')
  if (depth >= 2 && !mate) s.push(depth >= 3 ? '三' : '二')
  if (tier >= 7 && !mate && depth >= 2) s.push('宣')
  if (mate) s.push('敵')
  if (mate && depth >= 2) s.push('三')
  if (tier >= 10) s.push('一')
  return [...new Set(s)]
}

export const uci = (m: Move) => name(m.from) + name(m.to) + (m.promo ?? '')
/** A move exactly: a bishop's cushion shot names the rim square it bends at (e1b4@a5), as declarations do. */
export const ukey = (m: Move) => uci(m) + (m.via !== undefined ? '@' + name(m.via) : '')

// ── target problems ──────────────────────────────────────────────────────
/** White's moves in a target problem (no legality beyond movement: there are no kings). */
export function targetMoves(p: Pos, mode: Mode = 'clash'): Move[] {
  return pseudo(p, mode).filter(m => !m.promo || m.promo === 'q')
}
/** One White move; Black never moves, so the turn returns to White. */
export function targetStep(p: Pos, m: Move, newton = false, mode: Mode = 'clash'): { pos: Pos; out: Outcome } {
  const r = make(p, m, mode, { newton })
  r.pos.turn = 'w'; r.pos.ep = -1
  return r
}
export interface Tally { blackLost: number; whiteLost: number; gone: Set<string> }
export const emptyTally = (): Tally => ({ blackLost: 0, whiteLost: 0, gone: new Set() })
export function addTally(t: Tally, out: Outcome): Tally {
  const n: Tally = { blackLost: t.blackLost, whiteLost: t.whiteLost, gone: new Set(t.gone) }
  for (const x of out.removed) { if (x.side === 'b') n.blackLost++; else n.whiteLost++; n.gone.add(x.id) }
  return n
}
/** Ids of the pieces a target goal names (they keep their FEN ids: side+kind+square). */
export function targetIds(start: Pos, g: Goal): string[] {
  return g.type === 'target' ? g.squares.map(s => start.board[s]!.id) : []
}
/** Does a target goal need a mark on the board? Only when the kind does not already say which piece: some black
 *  piece that is not a target has the same kind as a target. (A lone black knight is "the black knight"; one of two
 *  black rooks needs pointing at.) v1.7: marks that say nothing new are noise, and noise teaches players to ignore marks. */
export function targetsNeedMark(start: Pos, g: Goal): boolean {
  if (g.type !== 'target') return false
  const kinds = new Set(g.squares.map(s => start.board[s]!.kind))
  return start.board.some((p, s) => !!p && p.side === 'b' && !g.squares.includes(s) && kinds.has(p.kind))
}
export function achieved(start: Pos, g: Goal, t: Tally): boolean {
  if (g.type === 'mate') return false
  if (g.keep && t.whiteLost) return false
  if (g.type === 'drop') return t.blackLost >= g.n
  return targetIds(start, g).every(id => t.gone.has(id))
}

/** Exhaustive search of a target problem: every sequence of `depth` White moves. */
export function solveTarget(fen: string, depth: number, g: Goal, newton = false, mode: Mode = 'clash', budget = Infinity) {
  const t0 = Date.now(); let aborted = false
  const start = fromFen(fen)
  let total = 0, solutions = 0, first: string[] | null = null, shorter = false
  const walk = (p: Pos, d: number, t: Tally, path: string[]) => {
    for (const m of targetMoves(p, mode)) {
      if (aborted || (budget < Infinity && Date.now() - t0 > budget)) { aborted = true; return }
      const r = targetStep(p, m, newton, mode), t2 = addTally(t, r.out), path2 = [...path, uci(m)]
      if (d === 1) { total++; if (achieved(start, g, t2)) { solutions++; first ??= path2 } }
      else {
        if (achieved(start, g, t2)) shorter = true
        walk(r.pos, d - 1, t2, path2)
      }
    }
  }
  walk(start, depth, emptyTally(), [])
  return { total, solutions, solution: first, shorter, aborted }
}

/** Play a list of UCI moves in a target problem and judge it. */
export function playTarget(fen: string, g: Goal, moves: string[], mode: Mode = 'clash'): { ok: boolean; legal: boolean; outs: Outcome[] } {
  const start = fromFen(fen)
  let p = start, t = emptyTally(); const outs: Outcome[] = []
  for (const u of moves) {
    const m = findMove(targetMoves(p, mode), u)
    if (!m) return { ok: false, legal: false, outs }
    const r = targetStep(p, m, false, mode); p = r.pos; t = addTally(t, r.out); outs.push(r.out)
  }
  return { ok: achieved(start, g, t), legal: true, outs }
}
/** A declared move: from, to and (for a bishop's cushion shot) the rim square where it bends. */
export type Decl = { from: number; to: number; via?: number }
/** The routes a piece of this kind has from one square to another on an empty board (a bishop: straight, and one bend at a rim). */
export function declRoutes(from: number, to: number, k: Kind): Decl[] {
  const f0 = file(from), r0 = rank(from), f1 = file(to), r1 = rank(to), df = f1 - f0, dr = r1 - r0, out: Decl[] = []
  const diag = Math.abs(df) === Math.abs(dr) && df !== 0, line = (df === 0) !== (dr === 0)
  if (k === 'n') return (Math.abs(df) * Math.abs(dr) === 2) ? [{ from, to }] : []
  if (k === 'k') return Math.max(Math.abs(df), Math.abs(dr)) === 1 ? [{ from, to }] : []
  if (k === 'p') return df === 0 && dr > 0 && dr <= (r0 === 1 ? 2 : 1) ? [{ from, to }] : Math.abs(df) === 1 && dr === 1 ? [{ from, to }] : []
  if (k === 'r') return line ? [{ from, to }] : []
  if (k === 'q') return line || diag ? [{ from, to }] : []
  if (diag) out.push({ from, to })
  // cushion: mirror the target in a rim; the straight diagonal to the mirror crosses the rim at the bend
  for (const [axis, edge] of [['f', 0], ['f', 7], ['r', 0], ['r', 7]] as const) {
    const mf = axis === 'f' ? 2 * edge - f1 : f1, mr = axis === 'r' ? 2 * edge - r1 : r1
    const a = mf - f0, c = mr - r0
    if (Math.abs(a) !== Math.abs(c) || a === 0) continue
    const t = Math.abs(axis === 'f' ? edge - f0 : edge - r0); // steps to the rim
    if (t === 0 || t >= Math.abs(a)) continue; // no bend at the start, and the bend lies before the target
    const vf = f0 + Math.sign(a) * t, vr = r0 + Math.sign(c) * t
    if (vf < 0 || vf > 7 || vr < 0 || vr > 7) continue
    if ((vf === 0 || vf === 7) && (vr === 0 || vr === 7)) continue; // never in a corner
    out.push({ from, to, via: sq(vf, vr) })
  }
  return out
}

export function findMove(ms: Move[], u: string): Move | undefined {
  const [head, bend] = u.split('@'), from = parse(head.slice(0, 2)), to = parse(head.slice(2, 4)), promo = head[4]
  const via = bend ? parse(bend) : undefined
  // with a bend named, exactly that route; without, the straight move first (old records name no bend)
  const ok = ms.filter(m => m.from === from && m.to === to && (!m.promo || m.promo === (promo ?? 'q')))
  return bend ? ok.find(m => m.via === via) : ok.find(m => m.via === undefined) ?? ok[0]
}

// ── mate problems ────────────────────────────────────────────────────────
/** Black has just been mated (or lost its king). */
export function mated(p: Pos, mode: Mode = 'clash'): boolean {
  if (kingSq(p, 'b') < 0) return true
  // 衝: a side with no legal move loses, in check (mate) or not (궁지, the cornered king); in classic only in check
  return p.turn === 'b' && legal(p, mode).length === 0 && (mode === 'clash' || kingThreatened(p, 'b', mode))
}
export function mateIn1(p: Pos, mode: Mode = 'clash'): Move[] {
  return legal(p, mode).filter(m => mated(make(p, m, mode).pos, mode))
}
/** Black's reply in a mate-in-2: refute if possible, else make White's last move as rare as possible. */
export function defend(p: Pos, mode: Mode = 'clash'): Move | null {
  const ms = legal(p, mode)
  if (!ms.length) return null
  let best: Move | null = null, bestN = Infinity
  for (const m of ms) {
    const n = mateIn1(make(p, m, mode).pos, mode).length
    if (n < bestN) { bestN = n; best = m }
    if (n === 0) break
  }
  return best
}
/** First moves that force mate in 2 against every defence. */
export function mateIn2Keys(p: Pos, limit = Infinity, mode: Mode = 'clash'): { keys: Move[]; total: number } {
  const keys: Move[] = []; let total = 0
  for (const m of legal(p, mode)) {
    const q = make(p, m, mode).pos
    if (mated(q, mode)) continue // a mate in 1 is not a key to a mate in 2
    const replies = legal(q, mode)
    if (!replies.length) continue // stalemate
    let forced = true
    for (const b of replies) {
      const r = make(q, b, mode).pos
      const wm = legal(r, mode); total += wm.length
      if (!wm.some(w => mated(make(r, w, mode).pos, mode))) { forced = false; break }
    }
    if (forced) { keys.push(m); if (keys.length >= limit) break }
  }
  return { keys, total }
}

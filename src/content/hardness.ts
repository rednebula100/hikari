// How hard is a 당구 problem, really? Measures used by the generator (tools/puzzlelab) and by the tests.
//
// Lessons taken from the research (docs/DESIGN-v1.6.md §2):
//  - Pelánek and Jarušek (FLAIRS 2011): difficulty comes from the structure of the state space as a person meets it, not
//    from static size or solution length. So difficulty here is the effort of a model of a person searching.
//  - Bento, Pereira, Lelis (IJCAI 2019): interactions between pieces ("conflicts") drive difficulty; novelty keeps a
//    generator from collapsing onto one kind of position.
//  - Kartal, Sohre, Guy (AIIDE 2016): generate by search, keep only what a solver proves, prefer cheap features that
//    predict perceived difficulty.
//  - Gamage et al. (2021): deceptiveness as the share of a portfolio of strategies that fails.
//
// Everything here is exact and deterministic given a seed: the engine is the ground truth.
import { fromFen, make, name, toFen, legal, kingThreatened, type Mode, type Move, type Outcome, type Pos } from '../engine/rules.ts'
import { addTally, achieved, emptyTally, targetMoves, targetStep, ukey as uci, mated, defend, type Goal, type Tally } from './puzzle.ts'
import { rng } from '../engine/ai.ts'

export type Rng = () => number
const isTargetId = (start: Pos, g: Goal) => {
  const ids = g.type === 'target' ? new Set(g.squares.map(q => start.board[q]!.id)) : null
  return (id: string) => (ids ? ids.has(id) : id.startsWith('b'))
}

// ── the exact solver ────────────────────────────────────────────────────────────────────────────────────────────
export interface Tree {
  start: Pos
  /** every solving line (White's moves, `depth` long) */
  solutions: string[][]
  /** a goal reached in fewer moves than the problem allows */
  shorter: boolean
  /** complete lines considered (the size of the problem) */
  lines: number
  /** for each first move: how many continuations solve from there */
  first: Map<string, { m: Move; out: Outcome; wins: number }>
}
/**
 * Every line of `depth` White moves (Black never moves in a target problem). The last move can only matter if it
 * strikes something, so there only capture moves and knight landings are played out (the others are counted).
 * Positions met twice are solved once.
 */
export function solve(fen: string, depth: number, g: Goal, mode: Mode = 'clash', limit = Infinity): Tree {
  const start = fromFen(fen), solutions: string[][] = [], first = new Map<string, { m: Move; out: Outcome; wins: number }>()
  let lines = 0, shorter = false
  const memo = new Map<string, string[][]>()
  const key = (p: Pos, t: Tally) => toFen(p, false) + '|' + [...t.gone].sort().join(',') + '|' + t.whiteLost
  const walk = (p: Pos, d: number, t: Tally): string[][] => {
    const k = d + ':' + key(p, t), hit = memo.get(k); if (hit) { lines += hit.length ? 0 : 0; return hit }
    const out: string[][] = []
    const ms = targetMoves(p, mode)
    for (const m of ms) {
      if (d === 1 && m.flag !== 'c' && m.kind !== 'n') { lines++; continue } // a quiet last move strikes nothing
      const r = targetStep(p, m, false, mode), t2 = addTally(t, r.out)
      if (d === 1) { lines++; if (achieved(start, g, t2)) out.push([uci(m)]); continue }
      if (achieved(start, g, t2)) { shorter = true; lines++; continue }
      for (const rest of walk(r.pos, d - 1, t2)) out.push([uci(m), ...rest])
      if (lines > limit) break
    }
    memo.set(k, out)
    return out
  }
  // the first ply by hand, to keep each first move's outcome
  for (const m of targetMoves(start, mode)) {
    const r = targetStep(start, m, false, mode), t = addTally(emptyTally(), r.out), u = uci(m)
    let wins = 0
    if (depth === 1) { lines++; if (achieved(start, g, t)) { solutions.push([u]); wins = 1 } }
    else if (achieved(start, g, t)) { shorter = true; lines++ }
    else for (const rest of walk(r.pos, depth - 1, t)) { solutions.push([u, ...rest]); wins++ }
    if (!first.has(u)) first.set(u, { m, out: r.out, wins })
    if (lines > limit) break
  }
  return { start, solutions, shorter, lines, first }
}

// ── what a person sees: how natural a move looks before and after its preview ───────────────────────────────────
/**
 * How likely a person is to try this move: the cues a solver reads off the board. The aiming chalk shows the outcome
 * of a move before it is played (unless the problem is sealed 盲), so the outcome is part of the cue.
 * Counter-intuitive moves (Pelánek): quiet moves, moving away from the targets, giving up a piece.
 */
export function natural(p: Pos, m: Move, out: Outcome, start: Pos, g: Goal, preview: boolean): number {
  const isT = isTargetId(start, g)
  const victim = p.board[m.to]
  let v = 0
  if (victim && victim.side === 'b') v += isT(victim.id) ? 2.5 : 1.2       // aims straight at a target / at something
  if (m.kind === 'n' && neighbours(m.to).some(s => p.board[s]?.side === 'b' && isT(p.board[s]!.id))) v += .6
  if (!victim) v += linesUp(p, m, isT) ? 1 : -.8                          // a quiet move that lines up a shot, or not
  if (m.via !== undefined) v -= .5                                        // the rim bounce is not the first idea
  if (m.kind === 'p') v -= .3
  if (preview) {
    v += 1.6 * out.removed.filter(x => x.side === 'b' && isT(x.id)).length // visible progress pulls the hand
    v += .5 * out.removed.filter(x => x.side === 'b' && !isT(x.id)).length
    v -= 1.2 * out.removed.filter(x => x.side === 'w').length               // a loss pushes it away (a sacrifice)
  }
  return v
}
const neighbours = (s: number) => { const f = s & 7, r = s >> 3, o: number[] = []; for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = f + df, b = r + dr; if (a >= 0 && a < 8 && b >= 0 && b < 8) o.push(b * 8 + a) } return o }
/** After this quiet move, can the moved piece strike a target directly? (the "reposition, then hit" idea) */
function linesUp(p: Pos, m: Move, isT: (id: string) => boolean): boolean {
  const q = targetStep(p, m).pos
  return targetMoves(q).some(x => x.from === m.to && x.flag === 'c' && !!q.board[x.to] && isT(q.board[x.to]!.id))
}

// ── a person searching ────────────────────────────────────────────────────────────────────────────────────────
export interface Seen { preview: boolean; declare: boolean }
/**
 * Expected effort of a person solving the problem, as bounded rationality (Pelánek's human-model idea, made concrete):
 * one attempt is a depth-first search that only follows the `beam` most natural-looking moves at each step, in an
 * order drawn by naturalness (Plackett and Luce sampling: Gumbel noise, temperature 1). Playing a move for real costs
 * one (a try: the problem resets on failure); looking at a last move through the preview costs .15. Without the
 * preview (盲) the last move is a try too; declared problems (宣) are planned blind as whole lines (one try a line).
 * A failed attempt is followed by a fresh one with new noise, so the effort is the expected cost until success:
 * the mean cost of an attempt over the share of attempts that succeed.
 */
/** The person's parameters: model A (used to generate) is the default; model B (held out, to check robustness) is a
 *  noisier person who looks further and pays more for each preview. */
export interface Person { temp: number; beam: number; look: number }
export const PERSON_A: Person = { temp: 1, beam: 6, look: .15 }, PERSON_B: Person = { temp: 1.6, beam: 9, look: .3 }
export function effort(fen: string, depth: number, g: Goal, seen: Seen, runs = 48, seed = 1, mode: Mode = 'clash', who: Person = PERSON_A): { mean: number; pSolve: number; firstTry: number; attempt: number } {
  const beam = who.beam
  const start = fromFen(fen), R = rng(seed)
  const kids = new Map<string, { m: Move; pos: Pos; t: Tally; nat: number; out: Outcome }[]>()
  const children = (p: Pos, t: Tally) => {
    const k = toFen(p, false) + '|' + [...t.gone].sort().join(','); let c = kids.get(k)
    if (!c) {
      c = targetMoves(p, mode).map(m => { const r = targetStep(p, m, false, mode); return { m, pos: r.pos, t: addTally(t, r.out), out: r.out, nat: natural(p, m, r.out, start, g, seen.preview && !seen.declare) } })
      kids.set(k, c)
    }
    return c
  }
  const order = (xs: { nat: number }[], n: number) => // Plackett-Luce: Gumbel noise on the log-weights, the first n
    xs.map((x, i) => ({ i, k: x.nat / who.temp - Math.log(-Math.log(Math.max(1e-12, R()))) })).sort((a, b) => b.k - a.k).slice(0, n).map(x => x.i)
  let total = 0, solved = 0, first = 0
  for (let run = 0; run < runs; run++) {
    let cost = 0, firstIdea = true
    const dfs = (p: Pos, t: Tally, d: number): boolean => {
      const cs = children(p, t), last = d === 1, look = last && seen.preview && !seen.declare
      for (const i of order(cs, look ? beam * 2 : beam)) {
        const c = cs[i]
        cost += look ? who.look : last ? 1 : seen.declare ? 0 : 1
        if (last) { if (achieved(start, g, c.t)) return true; firstIdea = false; continue }
        if (achieved(start, g, c.t)) { firstIdea = false; continue } // reached too early: not the problem's line
        if (dfs(c.pos, c.t, d - 1)) return true
        firstIdea = false
      }
      return false
    }
    const ok = dfs(start, emptyTally(), depth)
    total += cost; if (ok) { solved++; if (firstIdea) first++ }
  }
  const attempt = total / runs, p = solved / runs
  return { mean: attempt / Math.max(p, .5 / runs), pSolve: p, firstTry: first / runs, attempt }
}

/**
 * A mate problem as a person meets it (real rules, Black defends): first moves are tried in natural order (moves that
 * check or strike first, quiet moves last); the mate itself is not shown by the preview, so every move is a try.
 */
export function mateEffort(fen: string, depth: number, runs = 48, seed = 1, who: Person = PERSON_A): { mean: number; pSolve: number } {
  const start = fromFen(fen), R = rng(seed)
  const ms = legal(start, 'clash'), nat = (p: Pos, m: Move) => { const r = make(p, m, 'clash'); return (kingThreatened(r.pos, 'b', 'clash') ? 2 : 0) + (p.board[m.to] ? 1.2 : -.6) + (r.out.removed.length ? 1 : 0) }
  const keyOk = (m: Move) => { const q = make(start, m, 'clash').pos; if (mated(q)) return depth === 1; if (depth === 1) return false; const b = defend(q); if (!b) return false; const r = make(q, b, 'clash').pos; return legal(r, 'clash').some(w => mated(make(r, w, 'clash').pos)) }
  const nats = ms.map(m => nat(start, m)), wins = ms.map(keyOk)
  let total = 0, solved = 0
  for (let run = 0; run < runs; run++) {
    const order = ms.map((_, i) => ({ i, k: nats[i] / who.temp - Math.log(-Math.log(Math.max(1e-12, R()))) })).sort((a, b) => b.k - a.k).slice(0, who.beam * 2)
    let cost = 0, ok = false
    for (const { i } of order) { cost += depth; if (wins[i]) { ok = true; break } }
    total += cost; if (ok) solved++
  }
  const p = solved / runs
  return { mean: total / runs / Math.max(p, .5 / runs), pSolve: p }
}

// ── a portfolio of other solvers (never used to generate: they judge the result) ───────────────────────────────
/**
 * Simple strategies a player might follow, each with random tie-breaks. Deceptiveness (Gamage et al.): the share of
 * the portfolio that fails. Agents: greedy (take the most targets now), lineup (hit if you can, else line a piece up
 * on a target), contact (any move that strikes something), and a two-ply planner that only looks at captures.
 */
export function portfolio(fen: string, depth: number, g: Goal, tries = 24, seed = 7, mode: Mode = 'clash'): { deceptive: number; byAgent: Record<string, number> } {
  const start = fromFen(fen), isT = isTargetId(start, g), R = rng(seed)
  const score = (out: Outcome) => out.removed.filter(x => x.side === 'b' && isT(x.id)).length * 2 + out.removed.filter(x => x.side === 'b').length - out.removed.filter(x => x.side === 'w').length * 1.5
  type Agent = (p: Pos, t: Tally, d: number) => Move | null
  const best = (ms: Move[], f: (m: Move) => number) => { let b: Move[] = [], v = -Infinity; for (const m of ms) { const s = f(m); if (s > v + 1e-9) { v = s; b = [m] } else if (Math.abs(s - v) < 1e-9) b.push(m) } return b.length ? b[Math.floor(R() * b.length)] : null }
  const agents: Record<string, Agent> = {
    greedy: p => best(targetMoves(p, mode), m => score(targetStep(p, m, false, mode).out)),
    lineup: p => best(targetMoves(p, mode), m => { const o = targetStep(p, m, false, mode).out, s = score(o); return s > 0 ? 10 + s : (!p.board[m.to] && linesUp(p, m, isT) ? 1 : 0) }),
    contact: p => { const ms = targetMoves(p, mode).filter(m => m.flag === 'c' || m.kind === 'n'); return ms.length ? ms[Math.floor(R() * ms.length)] : null },
    planner: (p, _t, d) => {
      if (d === 1) return agents.greedy(p, _t, d)
      return best(targetMoves(p, mode), m => { const r = targetStep(p, m, false, mode); const s = score(r.out); let nb = 0; for (const n of targetMoves(r.pos, mode)) if (n.flag === 'c') nb = Math.max(nb, score(targetStep(r.pos, n, false, mode).out)); return s + .9 * nb })
    },
  }
  const byAgent: Record<string, number> = {}
  for (const [k, a] of Object.entries(agents)) {
    let ok = 0
    for (let i = 0; i < tries; i++) {
      let p = start, t = emptyTally(), win = false
      for (let d = depth; d >= 1; d--) { const m = a(p, t, d); if (!m) break; const r = targetStep(p, m, false, mode); p = r.pos; t = addTally(t, r.out); if (achieved(start, g, t)) { win = d === 1; break } }
      if (win) ok++
    }
    byAgent[k] = ok / tries
  }
  const vals = Object.values(byAgent)
  return { deceptive: 1 - vals.reduce((a, b) => a + b, 0) / vals.length, byAgent }
}

// ── the shape of a solution ─────────────────────────────────────────────────────────────────────────────────────
export interface Shape {
  depth: number
  /** distinct White pieces that move */
  pieces: number
  /** the same piece moves twice in a row */
  sameTwice: boolean
  /** a quiet move, then the same piece strikes (the commonest two-move idea) */
  repositionThenHit: boolean
  /** every move is needed: leaving any one out fails */
  allNeeded: boolean
  /** the order matters: no other order of the same moves solves it */
  ordered: boolean
  /** mechanics the solution uses */
  mech: string[]
  /** White pieces lost on the way */
  sacrifice: boolean
}
export function shape(fen: string, g: Goal, sol: string[], mode: Mode = 'clash'): Shape {
  const start = fromFen(fen)
  const play = (us: string[]) => { let p = start, t = emptyTally(); const steps: { m: Move; out: Outcome; pieceId: string }[] = []; for (const u of us) { const m = targetMoves(p, mode).find(x => uci(x) === u); if (!m) return null; const id = p.board[m.from]!.id; const r = targetStep(p, m, false, mode); steps.push({ m, out: r.out, pieceId: id }); p = r.pos; t = addTally(t, r.out) } return { t, steps } }
  const main = play(sol)!
  const ids = main.steps.map(s => s.pieceId)
  const mech = new Set<string>()
  for (const s of main.steps) {
    const c = s.out.clash
    if (s.out.stomp) mech.add('stomp')
    if (s.out.shock?.some(x => x.to === null)) mech.add('shock')
    if (s.m.via !== undefined && c) mech.add('cushion')
    if (c && c.sim.contacts.length >= 2) mech.add('chain')
    if (c && c.phalanx.length) mech.add('phalanx')
    if (c && c.sim.tracks.find(x => x.id === c.attacker)?.keys.some(k => k.v < -1e-9)) mech.add('bounce')
    if (!c && !s.out.stomp && !s.out.shock?.length) mech.add('quiet')
    if (c && c.sim.contacts.length === 1 && s.out.removed.length) mech.add('direct')
  }
  const perms = (xs: string[]): string[][] => xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map(r => [x, ...r]))
  const solvedBy = (us: string[]) => { const r = play(us); return !!r && achieved(start, g, r.t) }
  const ordered = sol.length < 2 || !perms(sol).some(q => q.join() !== sol.join() && solvedBy(q))
  const allNeeded = sol.length < 2 || sol.every((_, i) => !solvedBy(sol.filter((__, j) => j !== i)))
  let sameTwice = false
  // the same physical piece moving twice in a row: its id is kept from the start position
  for (let i = 1; i < ids.length; i++) if (ids[i] === ids[i - 1]) sameTwice = true
  const repositionThenHit = main.steps.length >= 2 && main.steps.some((s, i) => i < main.steps.length - 1 && !s.out.clash && !s.out.stomp && !s.out.shock?.length && ids[i + 1] === ids[i])
  return { depth: sol.length, pieces: new Set(ids).size, sameTwice, repositionThenHit, allNeeded, ordered, mech: [...mech].sort(), sacrifice: main.t.whiteLost > 0 }
}
export const squareName = name
export { make }

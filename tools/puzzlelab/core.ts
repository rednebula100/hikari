// The generator's pieces: genomes (a position and a goal), mutation, and evaluation by the exact solver and the model
// of a person (src/content/hardness.ts). Shared by generate.ts (the archive) and its worker threads.
import { fromFen, toFen, file, rank, sq, name, type Kind, type Piece } from '../../src/engine/rules.ts'
import { rng } from '../../src/engine/ai.ts'
import { solve, shape, effort, type Shape } from '../../src/content/hardness.ts'
import type { Goal } from '../../src/content/puzzle.ts'

export interface Genome { fen: string; goal: Goal; depth: number }
export interface Scored extends Genome {
  sol: string[]
  solutions: number
  shape: Shape
  /** effort of the model person on the bare position (no seals) */
  effort: number
  firstTry: number
  /** the descriptor cell (MAP-Elites): depth / distinct pieces / mechanic */
  cell: string
  quality: number
  pieces: number
}
type Board = (Piece | null)[]
const place = (b: Board, s: number, side: 'w' | 'b', kind: Kind) => { b[s] = { id: side + kind + name(s), side, kind } }
const pawnOk = (s: number) => rank(s) >= 1 && rank(s) <= 6
export const fenOf = (b: Board) => toFen({ board: b, turn: 'w', castling: { K: false, Q: false, k: false, q: false }, ep: -1, half: 0, full: 1 })
const W: Kind[] = ['r', 'r', 'q', 'b', 'b', 'n', 'n', 'p'], B: Kind[] = ['p', 'p', 'p', 'n', 'b', 'r', 'q']

/** A fresh layout: black pieces strung along lines (so collisions chain), white pieces around them. */
export function randomGenome(R: () => number): Genome | null {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(R() * xs.length)]
  const b: Board = Array(64).fill(null)
  const nB = 2 + Math.floor(R() * 4), nW = 2 + Math.floor(R() * 2)
  let placed = 0, n = 0
  while (placed < nB && n++ < 60) {
    const [df, dr] = pick([[1, 0], [0, 1], [1, 1], [1, -1]])
    let f = Math.floor(R() * 8), r = Math.floor(R() * 8)
    for (let i = 0, run = 1 + Math.floor(R() * 3); i < run && placed < nB; i++) {
      if (f < 0 || f > 7 || r < 0 || r > 7) break
      const s = sq(f, r), k = pick(B)
      if (!b[s] && (k !== 'p' || pawnOk(s))) { place(b, s, 'b', k); placed++ }
      f += df * (R() < .75 ? 1 : 2); r += dr * (R() < .75 ? 1 : 2)
    }
  }
  for (let i = 0; i < nW; i++) for (let k = 0; k < 40; k++) { const s = Math.floor(R() * 64), kind = pick(W); if (!b[s] && (kind !== 'p' || pawnOk(s))) { place(b, s, 'w', kind); break } }
  if (!natural(b) || !b.some(x => x?.side === 'w') || placed < 2) return null
  return { fen: fenOf(b), goal: randomGoal(b, R), depth: R() < .15 ? 1 : R() < .5 ? 3 : 2 }
}
function randomGoal(b: Board, R: () => number): Goal {
  const blacks = b.map((x, s) => (x?.side === 'b' ? s : -1)).filter(s => s >= 0)
  const keep = R() < .3
  if (R() < .3 && blacks.length >= 2) return { type: 'drop', n: Math.min(blacks.length, 2 + Math.floor(R() * 2)), ...(keep ? { keep } : {}) }
  const shuffled = blacks.sort(() => R() - .5)
  return { type: 'target', squares: shuffled.slice(0, R() < .55 ? 1 : 2), ...(keep ? { keep } : {}) }
}
/** One queen a side at most, two of anything else, no two white bishops on one colour, no more than nine pieces. */
export function natural(b: Board): boolean {
  const n: Record<string, number> = {}; let all = 0
  b.forEach((x, s) => { if (!x) return; all++; const k = x.side + x.kind; n[k] = (n[k] ?? 0) + 1; if (x.side === 'w' && x.kind === 'b') n['wb' + ((file(s) + rank(s)) % 2)] = (n['wb' + ((file(s) + rank(s)) % 2)] ?? 0) + 1; if (x.kind === 'k') n.k = 9 })
  return all <= 9 && !n.k && (n.wq ?? 0) <= 1 && (n.bq ?? 0) <= 1 && ['r', 'b', 'n'].every(k => (n['w' + k] ?? 0) <= 2 && (n['b' + k] ?? 0) <= 2) && (n.wb0 ?? 0) <= 1 && (n.wb1 ?? 0) <= 1
}

/** Small changes: move a piece (far or to a neighbour), change its kind, add or remove one, change the goal or depth. */
export function mutate(g: Genome, R: () => number): Genome | null {
  const b = fromFen(g.fen).board.slice() as Board
  let goal: Goal = JSON.parse(JSON.stringify(g.goal)), depth = g.depth
  const occ = b.map((x, s) => (x ? s : -1)).filter(s => s >= 0), empty = b.map((x, s) => (x ? -1 : s)).filter(s => s >= 0)
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(R() * xs.length)]
  const relabel = (from: number, to: number) => { if (goal.type === 'target') goal.squares = goal.squares.map(s => (s === from ? to : s)) }
  const ops = 1 + (R() < .35 ? 1 : 0)
  for (let o = 0; o < ops; o++) {
    const op = R()
    if (op < .32) { const s = pick(occ), t = pick(empty); if (b[s] && t !== undefined && (b[s]!.kind !== 'p' || pawnOk(t))) { b[t] = { ...b[s]!, id: b[s]!.side + b[s]!.kind + name(t) }; b[s] = null; relabel(s, t) } }
    else if (op < .55) { const s = pick(occ); if (b[s]) { const f = file(s) + Math.round(R() * 2 - 1), r = rank(s) + Math.round(R() * 2 - 1); if (f >= 0 && f < 8 && r >= 0 && r < 8) { const t = sq(f, r); if (!b[t] && (b[s]!.kind !== 'p' || pawnOk(t))) { b[t] = { ...b[s]!, id: b[s]!.side + b[s]!.kind + name(t) }; b[s] = null; relabel(s, t) } } } }
    else if (op < .68) { const s = pick(occ); if (b[s]) { const k = pick(b[s]!.side === 'w' ? W : B); if (k !== 'p' || pawnOk(s)) b[s] = { ...b[s]!, kind: k, id: b[s]!.side + k + name(s) } } }
    else if (op < .78) { const t = pick(empty), side: 'w' | 'b' = R() < .5 ? 'w' : 'b', k = pick(side === 'w' ? W : B); if (t !== undefined && (k !== 'p' || pawnOk(t))) place(b, t, side, k) }
    else if (op < .88) { const s = pick(occ); if (b[s] && !(goal.type === 'target' && goal.squares.includes(s))) b[s] = null }
    else if (op < .96) goal = randomGoal(b, R)
    else depth = 1 + Math.floor(R() * 3)
  }
  if (!natural(b) || !b.some(x => x?.side === 'w')) return null
  if (goal.type === 'target') { goal.squares = goal.squares.filter(s => b[s]?.side === 'b'); if (!goal.squares.length) goal = randomGoal(b, R) }
  if (goal.type === 'drop') goal.n = Math.min(goal.n, b.filter(x => x?.side === 'b').length)
  return { fen: fenOf(b), goal, depth }
}

/** Effort bands, doubling: 0 (< .5 try) ... 10 (≥ 256). */
export const band = (e: number) => Math.max(0, Math.min(10, Math.floor(Math.log2(Math.max(.5, e) * 2))))
const MECH = ['chain', 'cushion', 'knight', 'sacrifice', 'bounce', 'direct'] as const
/** The main mechanic of a solution (first match in order of rarity). */
export function mechanic(sh: Shape): typeof MECH[number] {
  if (sh.sacrifice) return 'sacrifice'
  if (sh.mech.includes('cushion')) return 'cushion'
  if (sh.mech.includes('stomp') || sh.mech.includes('shock')) return 'knight'
  if (sh.mech.includes('bounce') || sh.mech.includes('phalanx')) return 'bounce'
  if (sh.mech.includes('chain')) return 'chain'
  return 'direct'
}
/**
 * Evaluate a genome. Eligible only if: exactly one solving line, none shorter, every move needed, the order matters.
 * Quality: log effort of the model person on the bare position, a little credit for economy (fewer pieces).
 */
export function evaluate(g: Genome, seed = 1): Scored | null {
  const tree = solve(g.fen, g.depth, g.goal, 'clash', 400_000)
  if (tree.solutions.length !== 1 || tree.shorter) return null
  const sol = tree.solutions[0], sh = shape(g.fen, g.goal, sol)
  if (g.depth > 1 && (!sh.allNeeded || !sh.ordered)) return null
  const e = effort(g.fen, g.depth, g.goal, { preview: true, declare: false }, 40, seed)
  const pieces = g.fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length
  // difficulty is a dimension of the archive (bands doubling in effort), so every level of difficulty is kept;
  // quality within a cell is elegance: few pieces, more than one piece at work, a rich mix of mechanics, no piece
  // doing everything alone, and a first idea that does not already work
  const quality = -.12 * pieces + (sh.pieces >= 2 ? .6 : 0) + .25 * sh.mech.filter(m => m !== 'quiet').length - (sh.sameTwice ? .4 : 0) + .3 * (1 - e.firstTry)
  const cell = g.depth + '/' + Math.min(3, sh.pieces) + '/' + mechanic(sh) + '/' + band(e.mean)
  return { ...g, sol, solutions: 1, shape: sh, effort: e.mean, firstTry: e.firstTry, cell, quality, pieces }
}
export { rng }

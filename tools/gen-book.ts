// The problem book, v1.4: composed by theme, proven by exhaustive search, ranked by measured difficulty.
//
// v1.4, after an audit of the v1.0 book (docs/DESIGN-v1.4.md): the stars were set by a fixed plan per tier, not by
// how hard a problem is; "tries" counted any first move that did something, and the economy rule kept pieces whose
// only job was to make such tries (70 of 75 target problems had a piece that could go without changing anything);
// in ★1 to ★5 the key always hit the marked piece directly. Now:
//   - a try is a *plausible* first move: it touches a target (its line runs through one, or it moves or takes one);
//   - economy is strict: a piece stays only if the solution needs it or it makes a plausible try;
//   - each problem is scored for what makes chess problems hard (an indirect or quiet key, plausible tries, moves that
//     only work together, a sacrifice, a long chain, a defender), and the stars follow the score's rank.
//   npx tsx tools/gen-book.ts [seed]  → src/content/puzzles.json
//
// What changed from the v0.5 miner (tools/gen-puzzles.ts), after studying chess problem composition (soundness,
// economy, tries, quiet keys): every problem here
//   1. is sound: exactly one solution (target) or one key (mate), and nothing shorter works;
//   2. is economical: every piece is needed. Any piece whose removal leaves the same unique solution, the same tries
//      and the same theme is removed, repeatedly, until none can be;
//   3. has tries: tempting first moves (collisions, landings) that fail, more of them higher in the book;
//   4. is about one idea of 衝 (its theme) that the solution must actually use, and the seals follow the idea.
import { writeFileSync } from 'node:fs'
import { fromFen, toFen, legal, make, kingSq, kingThreatened, name, file, rank, sq, ringOf, COLLAPSE, type Kind, type Pos, type Move, type Piece, type Outcome } from '../src/engine/rules.ts'
import { rng } from '../src/engine/ai.ts'
import { targetMoves, targetStep, emptyTally, addTally, achieved, uci, mateIn1, mateIn2Keys, mated, type Goal, type Puzzle, type Seal, type Tally } from '../src/content/puzzle.ts'

const R = rng(Number(process.argv[2] ?? 2026))
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(R() * xs.length)]
const t0 = Date.now()
const log = (...a: unknown[]) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + 's', ...a)

type Board = (Piece | null)[]
const place = (b: Board, s: number, side: 'w' | 'b', kind: Kind) => { b[s] = { id: side + kind + name(s), side, kind } }
const pawnOk = (s: number) => rank(s) >= 1 && rank(s) <= 6
const fenOf = (b: Board, full = 1, fallen = 0) => toFen({ board: b, turn: 'w', castling: { K: false, Q: false, k: false, q: false }, ep: -1, half: 0, full, ...(fallen ? { fallen } : {}) })
const boardOf = (fen: string) => fromFen(fen).board.slice()

// ── target problems ────────────────────────────────────────────────────────
interface Step { m: Move; out: Outcome }
interface Line { path: string[]; steps: Step[]; t: Tally }
function lines(fen: string, depth: number) {
  const start = fromFen(fen), byDepth: Line[][] = Array.from({ length: depth }, () => [])
  const walk = (p: Pos, line: Line) => {
    for (const m of targetMoves(p)) {
      const r = targetStep(p, m), l: Line = { path: [...line.path, uci(m)], steps: [...line.steps, { m, out: r.out }], t: addTally(line.t, r.out) }
      byDepth[l.path.length - 1].push(l)
      if (l.path.length < depth) walk(r.pos, l)
    }
  }
  walk(start, { path: [], steps: [], t: emptyTally() })
  return { start, byDepth }
}
const acts = (s: Step) => !!(s.out.clash || s.out.stomp || s.out.removed.length || s.out.shock?.length)

interface Verdict { ok: boolean; sol?: Line; total: number; tries: number; real: number }
/** Does a move touch the goal: its collision line runs through a target, or it moves or takes one (any black piece
 *  for a drop goal)? A person looks at these moves first. */
function touches(start: Pos, g: Goal, s: Step): boolean {
  const ids = g.type === 'target' ? new Set(g.squares.map(q => start.board[q]!.id)) : null
  const isT = (id: string) => (ids ? ids.has(id) : id.startsWith('b'))
  if (s.out.removed.some(x => isT(x.id))) return true
  if (s.out.stomp && isT(s.out.stomp.victim.id)) return true
  if (s.out.shock?.some(x => isT(x.id))) return true
  if (s.out.clash && [...s.out.clash.moved.keys()].some(isT)) return true
  return false
}
function judge(fen: string, depth: number, g: Goal): Verdict {
  const { start, byDepth } = lines(fen, depth), leaves = byDepth[depth - 1]
  const sols = leaves.filter(l => achieved(start, g, l.t))
  if (sols.length !== 1) return { ok: false, total: leaves.length, tries: 0, real: 0 }
  if (byDepth.slice(0, depth - 1).some(lv => lv.some(l => achieved(start, g, l.t)))) return { ok: false, total: leaves.length, tries: 0, real: 0 }
  const key = sols[0].path[0]
  // tries: first moves that do something but cannot lead to the goal; real tries: those that touch the goal
  const tries = new Set(byDepth[0].filter(l => l.path[0] !== key && acts(l.steps[0])).map(l => l.path[0])).size
  const real = new Set(byDepth[0].filter(l => l.path[0] !== key && touches(start, g, l.steps[0])).map(l => l.path[0])).size
  return { ok: true, sol: sols[0], total: leaves.length, tries, real }
}

// themes: what the one solution must actually use
type Theme = (l: Line, fen: string, g: Goal) => boolean
const contacts = (s: Step) => s.out.clash?.sim.contacts.length ?? 0
const THEME: Record<string, Theme> = {
  heavy: l => { const s = l.steps[0]; return !!s.out.clash && s.out.removed.length === 1 && contacts(s) === 1 },
  // the piece that was struck first stays; the speed travelled down the line and someone further on fell
  cradle: l => l.steps.some(s => { const c = s.out.clash; if (!c || contacts(s) < 2) return false; const first = c.sim.contacts[0].b; return s.out.removed.length > 0 && !s.out.removed.some(x => x.id === first) }),
  stomp: l => l.steps.some(s => !!s.out.stomp),
  shock: l => l.steps.some(s => !!s.out.shock?.some(x => x.to === null)),
  cushion: l => l.steps.some(s => s.m.via !== undefined && !!s.out.clash),
  chain: l => l.steps.some(s => contacts(s) >= 3) && l.t.blackLost >= 2,
  bounce: l => l.steps.some(s => { const c = s.out.clash; return !!c && !!c.sim.tracks.find(x => x.id === c.attacker)?.keys.some(k => k.v < -1e-9) }),
  newton: (l, fen, g) => {
    if (l.steps.length !== 1) return false
    const start = fromFen(fen)
    const real = new Set(targetMoves(start).filter(m => achieved(start, g, addTally(emptyTally(), targetStep(start, m).out))).map(uci))
    const nw = new Set(targetMoves(start).filter(m => achieved(start, g, addTally(emptyTally(), targetStep(start, m, true).out))).map(uci))
    return [...nw].some(u => !real.has(u)) // Newton would recommend a move that fails here
  },
  quiet: l => l.steps.length >= 2 && !acts(l.steps[0]),
  indirect: (l, fen, g) => !touches(fromFen(fen), g, l.steps[0]) && acts(l.steps[0]),
  combo: l => l.steps.some(s => !!s.out.stomp || !!s.out.shock?.length || s.m.via !== undefined) && l.steps.reduce((n, s) => n + contacts(s), 0) >= 2,
  setup: l => l.steps.length >= 2 && acts(l.steps[0]) && l.steps.slice(1).every(acts),
}

// layouts: black targets strung along lines (so collisions chain), white cues around them
function layout(nW: number, nB: number, kinds: { w: Kind[]; b: Kind[] }): string | null {
  const b: Board = Array(64).fill(null)
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]]
  let placed = 0, n = 0
  while (placed < nB && n++ < 60) {
    const [df, dr] = pick(DIRS)
    let f = Math.floor(R() * 8), r = Math.floor(R() * 8)
    const run = 1 + Math.floor(R() * 3)
    for (let i = 0; i < run && placed < nB; i++) {
      if (f < 0 || f > 7 || r < 0 || r > 7) break
      const s = sq(f, r), kind = pick(kinds.b)
      if (!b[s] && (kind !== 'p' || pawnOk(s))) { place(b, s, 'b', kind); placed++ }
      f += df * (R() < .75 ? 1 : 2); r += dr * (R() < .75 ? 1 : 2)
    }
  }
  if (placed < nB) return null
  for (let i = 0; i < nW; i++) for (let k = 0; k < 40; k++) {
    const s = Math.floor(R() * 64), kind = pick(kinds.w)
    if (!b[s] && (kind !== 'p' || pawnOk(s))) { place(b, s, 'w', kind); break }
  }
  return fenOf(b)
}
/** Looks like a position a person would set up: one queen a side at most, two of anything else, no two
 *  same-coloured white bishops. */
function natural(fen: string): boolean {
  const b = fromFen(fen).board, n: Record<string, number> = {}
  b.forEach((x, s) => { if (!x) return; const k = x.side + x.kind; n[k] = (n[k] ?? 0) + 1; if (x.side === 'w' && x.kind === 'b') n['wb' + ((file(s) + rank(s)) % 2)] = (n['wb' + ((file(s) + rank(s)) % 2)] ?? 0) + 1 })
  return (n.wq ?? 0) <= 1 && (n.bq ?? 0) <= 1 && ['r', 'b', 'n'].every(k => (n['w' + k] ?? 0) <= 2 && (n['b' + k] ?? 0) <= 2) && (n.wb0 ?? 0) <= 1 && (n.wb1 ?? 0) <= 1
}
function goalsOf(fen: string, keep: boolean): Goal[] {
  const st = fromFen(fen), blacks = st.board.map((x, s) => (x?.side === 'b' ? s : -1)).filter(s => s >= 0)
  const gs: Goal[] = []
  for (const s of blacks) gs.push({ type: 'target', squares: [s], ...(keep ? { keep: true } : {}) })
  for (let i = 0; i < blacks.length; i++) for (let j = i + 1; j < blacks.length; j++) gs.push({ type: 'target', squares: [blacks[i], blacks[j]], ...(keep ? { keep: true } : {}) })
  for (let n = 2; n <= Math.min(5, blacks.length); n++) gs.push({ type: 'drop', n, ...(keep ? { keep: true } : {}) })
  return gs
}

/** Economy: strip every piece the idea does not need (the solution, its tries floor and the theme must survive). */
function prune(fen: string, depth: number, g: Goal, theme: string, minReal: number, sol: string[]): string {
  let cur = fen, changed = true, realNow = judge(fen, depth, g).real
  const keepSq = new Set(g.type === 'target' ? g.squares : [])
  while (changed) {
    changed = false
    const b = boardOf(cur)
    for (let s = 0; s < 64; s++) {
      if (!b[s] || keepSq.has(s)) continue
      const nb = b.slice(); nb[s] = null
      if (!nb.some(x => x?.side === 'w') || !nb.some(x => x?.side === 'b')) continue
      const f2 = fenOf(nb), v = judge(f2, depth, g)
      // strict: the piece goes unless the solution needs it or it makes a plausible try (decoys that only make
      // moves happen are removed); the target squares keep their indices on the board
      if (v.ok && v.sol!.path.join() === sol.join() && v.real >= Math.max(minReal, realNow) && THEME[theme](v.sol!, f2, g)) { cur = f2; changed = true; realNow = v.real; break }
    }
  }
  return cur
}

interface Spec { tier: number; depth: number; keep: boolean; minTries: number; pieces: [number, number][]; themes: string[]; kinds: { w: Kind[]; b: Kind[] } }
const K = { w: ['r', 'r', 'q', 'b', 'b', 'n', 'n', 'p'] as Kind[], b: ['p', 'p', 'p', 'n', 'b', 'r', 'q'] as Kind[] }
const SPECS: Spec[] = [
  { tier: 1, depth: 1, keep: false, minTries: 1, pieces: [[1, 2], [2, 2], [1, 3]], themes: ['heavy', 'cradle', 'stomp', 'shock', 'cushion', 'heavy', 'stomp', 'cradle', 'shock', 'cushion'], kinds: K },
  { tier: 2, depth: 1, keep: true, minTries: 2, pieces: [[2, 3], [2, 4], [3, 3]], themes: ['cradle', 'bounce', 'stomp', 'shock', 'cushion', 'cradle', 'bounce', 'shock', 'stomp', 'cushion'], kinds: K },
  { tier: 3, depth: 1, keep: false, minTries: 3, pieces: [[2, 4], [3, 4], [2, 5]], themes: ['chain'], kinds: K },
  { tier: 4, depth: 1, keep: false, minTries: 3, pieces: [[2, 3], [3, 3], [2, 4]], themes: ['newton'], kinds: { w: ['r', 'q', 'q', 'b', 'r'], b: ['p', 'p', 'n', 'b', 'r'] } },
  { tier: 5, depth: 1, keep: true, minTries: 4, pieces: [[3, 4], [3, 5], [4, 4]], themes: ['combo'], kinds: K },
  { tier: 6, depth: 2, keep: false, minTries: 3, pieces: [[2, 3], [2, 4], [3, 3]], themes: ['quiet'], kinds: K },
  { tier: 7, depth: 2, keep: true, minTries: 4, pieces: [[2, 4], [3, 4], [3, 5]], themes: ['setup'], kinds: K },
]

interface Made extends Puzzle { theme: string; tries: number; difficulty: number }
/**
 * How hard a target problem is, from what makes chess problems hard to see (Boder and Bielczyk on quiet moves; the
 * study of hard puzzles where the key leaves the area of action; composers' tries and quiet keys):
 * an indirect key (it touches no target) +3, a quiet key +1.5, each plausible try +0.7 (up to 7), two moves that only
 * work together +1.5 (−1 if the first already takes a target: the progress shows), a sacrifice +1.2, a chain of three
 * or more contacts +0.8, Newton's wrong answer +1, a cushion shot +0.6, a stomp or shock before the last move +0.5.
 */
function difficulty(fen: string, v: Verdict, g: Goal, theme: string): number {
  const start = fromFen(fen), l = v.sol!, k = l.steps[0]
  let d = 0
  if (!touches(start, g, k)) d += 3
  if (!acts(k)) d += 1.5
  d += Math.min(7, v.real) * .7
  if (l.steps.length >= 2) {
    d += 1.5
    const ids = g.type === 'target' ? new Set(g.squares.map(q => start.board[q]!.id)) : null
    if (k.out.removed.some(x => (ids ? ids.has(x.id) : x.side === 'b'))) d -= 1
  }
  if (g.type !== 'mate' && !g.keep && l.t.whiteLost > 0) d += 1.2
  if (l.steps.reduce((n, s) => n + contacts(s), 0) >= 3) d += .8
  if (theme === 'newton') d += 1
  if (l.steps.some(s => s.m.via !== undefined)) d += .6
  if (l.steps.slice(0, -1).some(s => !!s.out.stomp || !!s.out.shock?.length)) d += .5
  return +d.toFixed(2)
}
const moverKinds = new Map<number, string[]>() // per tier: which piece kind did the work (variety)
function makeTarget(spec: Spec, theme: string, seen: Set<string>): Made | null {
  // several sound candidates, keep the best: most tries, most sequences to search, fewest pieces
  const pool: { m: Made; q: number }[] = [], spare: { m: Made; q: number }[] = []
  for (let attempt = 0; attempt < 40 && pool.length < 6; attempt++) {
    const m = makeTargetOnce(spec, theme, seen)
    if (!m) continue
    const movers = m.solution.map(u => fromFen(m.fen).board[sq(u.charCodeAt(0) - 97, +u[1] - 1)]?.kind ?? '?').join('')
    const used = moverKinds.get(spec.tier) ?? []
    // variety: one piece kind may not do all the work in more than three problems of a tier (knight abilities excepted)
    const pieces0 = fromFen(m.fen).board.filter(Boolean).length
    if (spec.tier >= 3 && used.filter(x => x === movers).length >= 3) { spare.push({ m, q: m.tries + Math.log10(Math.max(1, m.total)) * .8 - pieces0 * .15 - 2 }); continue }
    const pieces = fromFen(m.fen).board.filter(Boolean).length
    pool.push({ m, q: m.tries * 1.0 + Math.log10(Math.max(1, m.total)) * .8 - pieces * (spec.tier <= 2 ? .5 : .15) })
  }
  if (!pool.length) pool.push(...spare) // variety is a preference, not a reason to leave a hole in the book
  for (const o of spare) if (!pool.includes(o)) seen.delete(o.m.fen.split(' ')[0])
  if (!pool.length) return null
  pool.sort((a, b) => b.q - a.q)
  const best = pool[0].m
  for (const o of pool.slice(1)) seen.delete(o.m.fen.split(' ')[0])
  const movers = best.solution.map(u => fromFen(best.fen).board[sq(u.charCodeAt(0) - 97, +u[1] - 1)]?.kind ?? '?').join('')
  moverKinds.set(spec.tier, [...(moverKinds.get(spec.tier) ?? []), movers])
  return best
}
function makeTargetOnce(spec: Spec, theme: string, seen: Set<string>): Made | null {
  for (let attempt = 0; attempt < 6000; attempt++) {
    const [nW, nB] = pick(spec.pieces), fen = layout(nW, nB, spec.kinds)
    if (!fen || !natural(fen)) continue
    for (const g of goalsOf(fen, spec.keep)) {
      const v = judge(fen, spec.depth, g)
      if (!v.ok || v.real < spec.minTries || !THEME[theme](v.sol!, fen, g)) continue
      const lean = prune(fen, spec.depth, g, theme, spec.minTries, v.sol!.path)
      const key = lean.split(' ')[0]
      if (seen.has(key)) continue
      const f = judge(lean, spec.depth, g)
      if (!f.ok) continue
      seen.add(key)
      return { id: 0, tier: spec.tier, fen: lean, depth: spec.depth, goal: g, solution: f.sol!.path, total: f.total, solutions: 1, score: 0, seals: [], theme, tries: f.real, difficulty: difficulty(lean, f, g, theme),
        chain: f.sol!.steps.reduce((n, s) => n + contacts(s), 0), ...(theme === 'newton' ? { newton: true } : {}) }
    }
  }
  return null
}

// ── mate problems (real 衝 rules, kings, Black defends) ──────────────────────
function endgame(nW: number, nB: number, full: number): string | null {
  const b: Board = Array(64).fill(null)
  // late positions are consistent with the collapse clock: the rings already due are gone, nothing stands on them
  const fallen = COLLAPSE.filter(n => full >= n).length, alive = (s: number) => ringOf(s) >= fallen
  const edge = () => { const s = Math.floor(R() * 64); return alive(s) && Math.min(file(s), 7 - file(s), rank(s), 7 - rank(s)) <= 1 + fallen ? s : -1 }
  let bk = -1; for (let i = 0; i < 50 && bk < 0; i++) bk = edge()
  if (bk < 0) return null
  place(b, bk, 'b', 'k')
  const put = (side: 'w' | 'b', kinds: Kind[]) => { for (let k = 0; k < 60; k++) { const s = Math.floor(R() * 64), kind = pick(kinds); if (!b[s] && alive(s) && (kind !== 'p' || pawnOk(s))) { place(b, s, side, kind); return } } }
  put('w', ['k'])
  for (let i = 0; i < nW; i++) put('w', ['q', 'r', 'r', 'b', 'n', 'n', 'p'])
  for (let i = 0; i < nB; i++) put('b', ['p', 'p', 'n', 'b', 'r'])
  const fen = fenOf(b, full, fallen), p = fromFen(fen)
  if (kingSq(p, 'w') < 0 || kingThreatened(p, 'b', 'clash') || kingThreatened(p, 'w', 'clash')) return null
  return fen
}
const checks = (p: Pos, m: Move) => kingThreatened(make(p, m, 'clash').pos, 'b', 'clash')
function judgeMate(fen: string, depth: 1 | 2): { ok: boolean; key?: Move; total: number; tries: number } {
  const p = fromFen(fen), ms = legal(p, 'clash')
  if (ms.length < 6) return { ok: false, total: 0, tries: 0 }
  if (depth === 1) {
    const keys = mateIn1(p)
    if (keys.length !== 1) return { ok: false, total: ms.length, tries: 0 }
    const tries = ms.filter(m => m !== keys[0] && checks(p, m)).length // a check that fails: the move a person tries first
    return { ok: true, key: keys[0], total: ms.length, tries }
  }
  if (mateIn1(p).length) return { ok: false, total: 0, tries: 0 }
  const { keys, total } = mateIn2Keys(p, 2)
  if (keys.length !== 1) return { ok: false, total, tries: 0 }
  const tries = ms.filter(m => m !== keys[0] && checks(p, m)).length
  return { ok: true, key: keys[0], total: total + ms.length, tries }
}
const MATE_THEME: Record<string, (p: Pos, k: Move) => boolean> = {
  mate: () => true,
  cornered: (p, k) => { const q = make(p, k, 'clash').pos; return kingSq(q, 'b') >= 0 && !kingThreatened(q, 'b', 'clash') && legal(q, 'clash').length === 0 },
  knight: (p, k) => k.kind === 'n',
  quietkey: (p, k) => k.flag !== 'c' && !checks(p, k),
}
function pruneMate(fen: string, depth: 1 | 2, key: string, minTries: number, theme: string): string {
  let cur = fen, changed = true
  while (changed) {
    changed = false
    const b = boardOf(cur)
    for (let s = 0; s < 64; s++) {
      if (!b[s] || b[s]!.kind === 'k') continue
      const nb = b.slice(); nb[s] = null
      const f2 = fenOf(nb, fromFen(cur).full, fromFen(cur).fallen ?? 0), v = judgeMate(f2, depth)
      if (v.ok && uci(v.key!) === key && v.tries >= Math.max(minTries, judgeMate(cur, depth).tries) && MATE_THEME[theme](fromFen(f2), v.key!)) { cur = f2; changed = true; break }
    }
  }
  return cur
}
function makeMate(tier: number, depth: 1 | 2, theme: string, minTries: number, seen: Set<string>, full = 1): Made | null {
  for (let attempt = 0; attempt < 20000; attempt++) {
    const fen = endgame(1 + Math.floor(R() * 3), Math.floor(R() * 3), full)
    if (!fen || !natural(fen)) continue
    const v = judgeMate(fen, depth)
    if (!v.ok || v.tries < minTries || !MATE_THEME[theme](fromFen(fen), v.key!)) continue
    const lean = pruneMate(fen, depth, uci(v.key!), minTries, theme), k = lean.split(' ')[0]
    if (seen.has(k)) continue
    const f = judgeMate(lean, depth)
    if (!f.ok) continue
    seen.add(k)
    const key = fromFen(lean), km = f.key!
    const d = 2 + (depth === 2 ? 3.2 : 0) + (MATE_THEME.quietkey(key, km) ? 2 : 0) + Math.min(6, f.tries) * .5 + (theme === 'cornered' ? .8 : 0) + (km.kind === 'n' ? .5 : 0) + (full >= 29 ? .6 : 0)
    return { id: 0, tier, fen: lean, depth, goal: { type: 'mate' }, solution: [uci(f.key!)], total: f.total, solutions: 1, score: 0, seals: [], theme, tries: f.tries, difficulty: +d.toFixed(2) }
  }
  return null
}

// ── seals follow the idea ────────────────────────────────────────────────────
function sealsOf(p: Made): Seal[] {
  const s: Seal[] = []
  if (p.goal.type === 'mate') { s.push('敵'); if (p.depth >= 2) s.push('三') }
  else if (p.depth === 2) s.push('二')
  else if (p.depth >= 3) s.push('三')
  if (p.theme === 'chain') s.push('半')            // the chalk stops at the first contact: the chain must be computed
  if (p.theme === 'newton') s.push('速')           // the chalk computes like Newton, and is wrong
  if (p.tier >= 5) s.push('盲')                    // from ★5 on, no chalk at all, for every kind of problem
  if (p.tier >= 7 && p.goal.type !== 'mate' && p.depth >= 2) s.push('宣') // plan every move before playing any
  if (p.tier === 10) s.push('一')
  return [...new Set(s)]
}

// ── names: they hint at the idea, never the answer ─────────────────────────
const NAMES: Record<string, string[]> = {
  heavy: ['무게의 차이', '첫 충돌', '곧은 길', '정면'],
  cradle: ['요람', '건네받은 속도', '도화선', '맨 끝의 한 알', '멈춰 선 공격자'],
  stomp: ['수직 낙하', '위에서', '말발굽', '내려앉기'],
  shock: ['착지의 파문', '옆으로 번지는 힘', '파동의 끝', '발밑의 진동'],
  cushion: ['쿠션', '벽을 맞고', '돌아가는 길', '반사각'],
  bounce: ['되튐', '가벼운 쪽', '튕겨 나온 것', '물러섬'],
  chain: ['연쇄', '줄 세우기', '도미노', '세 번의 접촉', '이어지는 충격', '긴 사슬', '한 줄', '연결', '전달의 길', '끝까지'],
  newton: ['뉴턴의 착각', '빛의 벽', 'γ', '속도의 한계', '고전의 오답', '로렌츠 인자', '더는 빨라지지 않는다', '운동량만 커진다', '느린 빛', '상대성'],
  combo: ['두 개의 규칙', '겹친 힘', '합주', '이중 장치', '교차', '맞물림', '두 번째 힘', '복합', '협동', '설계'],
  quiet: ['조용한 수', '준비', '한 걸음 물러서', '빈 칸으로', '기다림', '자리 잡기', '숨 고르기', '포석', '정적', '침묵'],
  setup: ['계획', '두 번의 충격', '밀어 놓기', '선언', '길 만들기', '순서', '각도 맞추기', '배치 바꾸기', '두 단계', '설계도'],
  mate: ['낭떠러지', '마지막 한 수', '가장자리', '끝', '추락', '벼랑 끝', '하강', '마지막 계단', '기울어진 판', '균형의 끝', '바람 부는 가장자리', '떨어지는 별', '심연', '밀려난 왕', '마지막 걸음'],
  cornered: ['궁지', '갈 곳 없음', '사방이 절벽', '막다른 곳'],
  knight: ['기수', '말의 착지', '도약'],
  indirect: ['우회', '먼 곳의 일', '엉뚱한 과녁', '옆문', '간접 사격', '돌아서 가기', '숨은 경로', '다른 쪽을 친다', '먼저 저쪽', '빗나간 듯한 수', '멀리서', '틈'],
  quietkey: ['고요한 열쇠', '침착', '한 박자', '여유', '조용한 시작', '서두르지 않는 수', '숨은 열쇠', '빈 칸의 힘', '여백', '먼저 막기', '물러섬'],
}
const usedNames = new Set<string>()
function nameFor(theme: string) {
  const pool = NAMES[theme] ?? ['문제']
  for (const n of pool) if (!usedNames.has(n)) { usedNames.add(n); return n }
  for (let i = 2; ; i++) { const n = pool[0] + ' ' + i; if (!usedNames.has(n)) { usedNames.add(n); return n } }
}

// ── the book: a pool of candidates, ranked by measured difficulty ─────────────
const pool: Made[] = []
const seen = new Set<string>()
const want = (spec: Spec, theme: string, n: number) => {
  for (let i = 0; i < n; i++) {
    const p = makeTargetOnce(spec, theme, seen)
    if (!p) { log('no more', theme, spec.depth); return }
    pool.push(p); log('cand', theme, 'd' + spec.depth, 'diff', p.difficulty, p.fen, p.solution.join(' '), 'real tries', p.tries)
  }
}
const mates = (depth: 1 | 2, theme: string, n: number, full = 1) => {
  for (let i = 0; i < n; i++) {
    const p = makeMate(0, depth, theme, depth === 1 ? 2 : 3, seen, full)
    if (!p) { log('no more mate', theme); return }
    pool.push(p); log('cand mate', theme, 'd' + depth, 'diff', p.difficulty, p.fen, p.solution[0], 'checks tried', p.tries)
  }
}
const S = (depth: number, keep: boolean, minTries: number, pieces: [number, number][]): Spec => ({ tier: 0, depth, keep, minTries, pieces, themes: [], kinds: K })
// ★1: the ideas, one each, played directly (an introduction, not a test)
const intro: Made[] = []
for (const th of ['heavy', 'cradle', 'stomp', 'shock', 'cushion', 'bounce', 'heavy', 'cradle', 'stomp', 'shock']) {
  const p = makeTargetOnce(S(1, th === 'bounce', 0, [[1, 2], [2, 2], [1, 3]]), th, seen); if (!p) { log('FAILED intro', th); process.exit(1) }
  intro.push(p); log('intro', th, p.fen, p.solution.join(' '))
}
// the rest of the book is drawn from here
for (const th of ['cradle', 'bounce', 'shock', 'cushion', 'stomp']) want(S(1, true, 1, [[2, 3], [2, 4], [3, 3]]), th, 3)
want(S(1, false, 2, [[2, 4], [3, 4], [2, 5]]), 'chain', 8)
want({ ...S(1, false, 1, [[2, 3], [3, 3], [2, 4]]), kinds: { w: ['r', 'q', 'q', 'b', 'r'], b: ['p', 'p', 'n', 'b', 'r'] } }, 'newton', 8)
want(S(1, false, 1, [[2, 4], [3, 4], [3, 5]]), 'indirect', 14)
want(S(1, true, 2, [[3, 4], [3, 5], [4, 4]]), 'combo', 8)
want(S(2, false, 3, [[2, 3], [2, 4], [3, 3]]), 'quiet', 16)
want(S(2, true, 4, [[2, 4], [3, 4], [3, 5]]), 'setup', 12)
want(S(2, true, 2, [[3, 5], [4, 5], [3, 6]]), 'indirect', 10)
mates(1, 'mate', 4); mates(1, 'cornered', 3); mates(1, 'quietkey', 4)
mates(2, 'quietkey', 6); mates(2, 'mate', 3); mates(2, 'quietkey', 2, 29); mates(2, 'mate', 1, 29)
log('pool', pool.length)
if (pool.length < 90) { log('FAILED: pool too small'); process.exit(1) }
// ninety by rank: the easiest go to ★2 and so on; within the rank a little variety (no tier of one kind only)
pool.sort((a, b) => a.difficulty - b.difficulty)
const chosen = pool.length > 90 ? pool.filter((_, i) => i % (pool.length / 90) < 1).slice(0, 90) : pool
while (chosen.length < 90) chosen.push(pool[chosen.length])
const book: Made[] = [...intro.map(p => ({ ...p, tier: 1 }))]
chosen.forEach((p, i) => book.push({ ...p, tier: 2 + Math.floor(i / 10) }))
book.forEach((p, i) => { p.id = i + 1; p.seals = sealsOf(p); p.name = nameFor(p.theme); p.score = +(p.tier + p.difficulty / 30).toFixed(2) })
writeFileSync('src/content/puzzles.json', '[\n' + book.map(p => JSON.stringify(p)).join(',\n') + '\n]\n')
for (let t = 1; t <= 10; t++) { const ps = book.filter(p => p.tier === t); log('★' + t, 'difficulty', Math.min(...ps.map(p => p.difficulty)).toFixed(1), '..', Math.max(...ps.map(p => p.difficulty)).toFixed(1), ps.map(p => p.theme + (p.goal.type === 'mate' ? 'M' : '') + p.depth).join(' ')) }
log('wrote', book.length, 'problems')

// The meaning of a problem, not its position. Two problems are the same work when a player who has solved one has
// nothing new to think in the other: the same kind of piece plays the same part in the same mechanism, for the same
// reason, with the same trap in front of it. Positions, files, colours of squares and which rook it is do not matter.
//
// For each move of the solution:
//   actor     the kind of mover by how it travels: K knight (lands), S slider on a straight line, D slider on a
//             diagonal, C a cushion shot (bends at the rim), P pawn, G king
//   mech      what the move does physically: quiet, stomp (a knight lands on a piece), shock (its landing pushes
//             neighbours), push (a line collision; nothing falls), drop (the struck body itself goes over), chain
//             (momentum passes through one or more bodies to a farther one), recoil (the mover itself comes back or
//             goes over), wall
//   effect    what falls: t (a target / a black piece the goal counts), b (another black piece), w (one of mine)
//   role      what this move does for the moves after it, found by counterfactual replay: strike (it scores directly),
//             clear (it removes a body a later move would otherwise hit), anvil (its mover becomes a body a later
//             collision runs into), relay (the same piece moves again), lane (it vacates a square a later move passes
//             or lands on), set (it moves another body into the place a later move needs)
// The trap: the most tempting first move that does not lead to a solution (the one a person reaches for first:
// it scores the most at once), with what it achieves. A constraint (keep: lose nothing of mine) earns its place only
// if dropping it lets a different, shorter or more obvious solution in.
import { fromFen, name, file, rank, type Pos, type Move, type Outcome, type Kind } from '../../src/engine/rules.ts'
import { targetMoves, targetStep, emptyTally, addTally, achieved, findMove, targetIds, ukey, type Goal } from '../../src/content/puzzle.ts'
import { solve } from '../../src/content/hardness.ts'

export interface Step { actor: string; mech: string[]; effect: string; role: string[] }
export interface Meaning {
  steps: Step[]
  /** the signature: steps in order, no geometry */
  sig: string
  /** a coarser signature for "the same idea": actors and mechanisms only */
  idea: string
  trap: string
  /** does the constraint matter: what solving without it would allow */
  constraint: 'none' | 'needed' | 'idle'
  /** first moves that score at least as much as the key at once, and how many of them still lead nowhere */
  lure: { better: number; dead: number }
  pieces: { white: string; black: string }
}

const isSlider = (k: Kind) => k === 'b' || k === 'r' || k === 'q'
function actor(p: Pos, m: Move): string {
  const k = p.board[m.from]!.kind
  if (k === 'n') return 'K'
  if (k === 'p') return 'P'
  if (k === 'k') return 'G'
  if (m.via !== undefined) return 'C'
  return file(m.from) !== file(m.to) && rank(m.from) !== rank(m.to) ? 'D' : 'S'
}
function mechOf(p: Pos, m: Move, out: Outcome): string[] {
  const r: string[] = []
  if (out.stomp) r.push('stomp')
  if (out.shock?.length) r.push(out.shock.some(s => s.to === null) ? 'shock-off' : 'shock')
  const cl = out.clash
  if (cl) {
    const att = cl.attacker, exits = cl.sim.tracks.filter(t => t.exit).map(t => t.id)
    const firstHit = cl.sim.contacts[0]?.b
    if (!exits.length) r.push('push')
    for (const id of exits) {
      if (id === att) r.push('recoil-off')
      else if (id === firstHit) r.push('drop')
      else r.push('chain')
    }
    const back = cl.sim.tracks.find(t => t.id === att)
    if (back && back.keys.some(k => k.v * (back.keys[0].v || 1) < 0)) r.push('recoil')
    if (cl.sim.walls.length) r.push('wall')
    if (cl.sim.contacts.length >= 3) r.push('cascade')
  }
  if (!r.length) r.push('quiet')
  return [...new Set(r)].sort()
}
function effectOf(start: Pos, g: Goal, out: Outcome): string {
  const tg = new Set(targetIds(start, g)), e: string[] = []
  for (const x of out.removed) e.push(x.side === 'w' ? 'w' : tg.size ? (tg.has(x.id) ? 't' : 'b') : 't')
  return e.sort().join('') || '-'
}
/** squares a move passes through or lands on (for the lane role) */
function swept(m: Move): number[] {
  const pts = m.via !== undefined ? [m.from, m.via, m.to] : [m.from, m.to], r: number[] = []
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], df = Math.sign(file(b) - file(a)), dr = Math.sign(rank(b) - rank(a))
    if (Math.abs(file(b) - file(a)) !== Math.abs(rank(b) - rank(a)) && df && dr) { r.push(b); continue } // knight
    for (let s = a + df + 8 * dr; ; s += df + 8 * dr) { r.push(s); if (s === b) break }
  }
  return r
}

export function meaning(fen: string, g: Goal, sol: string[], solved?: { solutions: string[][] }): Meaning {
  const start = fromFen(fen)
  const posBefore: Pos[] = [], outs: Outcome[] = [], moves: Move[] = []
  let p = start
  for (const u of sol) { const m = findMove(targetMoves(p), u)!; posBefore.push(p); moves.push(m); const r = targetStep(p, m); outs.push(r.out); p = r.pos }
  const steps: Step[] = moves.map((m, i) => ({ actor: actor(posBefore[i], m), mech: mechOf(posBefore[i], m, outs[i]), effect: effectOf(start, g, outs[i]), role: [] }))
  // roles, by what later moves need of this one
  for (let i = 0; i < moves.length; i++) {
    const roles = new Set<string>(), mover = posBefore[i].board[moves[i].from]!.id
    if (outs[i].removed.some(x => x.side === 'b')) roles.add('strike')
    for (let j = i + 1; j < moves.length; j++) {
      const later = posBefore[j].board[moves[j].from]!.id
      if (later === mover) roles.add('relay')
      const bodies = outs[j].clash?.sim.tracks.map(t => t.id) ?? []
      if (bodies.includes(mover) && later !== mover) roles.add('anvil')
      for (const x of outs[i].removed) if (posBefore[i].board.findIndex(y => y?.id === x.id) >= 0 && swept(moves[j]).includes(posBefore[i].board.findIndex(y => y?.id === x.id))) roles.add('clear')
      if (swept(moves[j]).includes(moves[i].from) && later !== mover) roles.add('lane')
      // moved bodies other than the mover that a later move uses
      const shifted = (outs[i].clash?.sim.tracks ?? []).map(t => t.id).filter(id => id !== mover && !outs[i].removed.some(x => x.id === id))
      if (shifted.some(id => bodies.includes(id) || later === id)) roles.add('set')
    }
    steps[i].role = [...roles].sort()
  }
  const sig = steps.map(s => `${s.actor}:${s.mech.join('+')}>${s.effect}[${s.role.join(',')}]`).join(' | ')
  const idea = steps.map(s => `${s.actor}:${s.mech.filter(x => x !== 'cascade' && x !== 'wall').join('+')}[${s.role.filter(r => r !== 'lane').join(',')}]`).join(' | ')
  // the trap and the lure
  const first = targetMoves(start), score = (m: Move) => { const o = targetStep(start, m).out; return o.removed.filter(x => x.side === 'b').length * 2 - o.removed.filter(x => x.side === 'w').length }
  const keyScore = score(moves[0])
  const tree = solved ?? solve(fen, sol.length, g)
  const goodFirst = new Set(tree.solutions.map(s => s[0]))
  let better = 0, dead = 0, best: Move | null = null, bestScore = -Infinity
  for (const m of first) {
    const k = ukey(m); if (goodFirst.has(k)) continue
    const s = score(m); if (s >= keyScore && s > 0) { better++; dead++ }
    if (s > bestScore) { bestScore = s; best = m }
  }
  let trap = '-'
  if (best && bestScore > 0) {
    const o = targetStep(start, best).out
    trap = `${actor(start, best)}:${mechOf(start, best, o).join('+')}>${effectOf(start, g, o)}`
  }
  // the constraint, by counterfactual
  let constraint: Meaning['constraint'] = 'none'
  if (g.type !== 'mate' && g.keep) {
    const loose = solve(fen, sol.length, { ...g, keep: false } as Goal)
    constraint = loose.solutions.length > 1 || loose.shorter ? 'needed' : 'idle'
  }
  const pieces = { white: start.board.filter(x => x?.side === 'w').map(x => x!.kind).sort().join(''), black: start.board.filter(x => x?.side === 'b').map(x => x!.kind).sort().join('') }
  return { steps, sig, idea, trap, constraint, lure: { better, dead }, pieces }
}

// ── geometry: the same position up to the board's symmetries ──
// Physics on the 8x8 board is the same under the left-right mirror always, and under the full square group when no
// pawn (the only piece with a direction) stands on it.
export function canon(fen: string): string {
  const p = fromFen(fen), hasPawn = p.board.some(x => x?.kind === 'p')
  const maps: ((f: number, r: number) => [number, number])[] = [(f, r) => [f, r], (f, r) => [7 - f, r]]
  if (!hasPawn) maps.push((f, r) => [f, 7 - r], (f, r) => [7 - f, 7 - r], (f, r) => [r, f], (f, r) => [7 - r, f], (f, r) => [r, 7 - f], (f, r) => [7 - r, 7 - f])
  const keys = maps.map(mp => p.board.map((x, s) => x ? (() => { const [f, r] = mp(file(s), rank(s)); return (x.side === 'w' ? x.kind.toUpperCase() : x.kind) + (r * 8 + f) })() : '').filter(Boolean).sort().join(','))
  return keys.sort()[0]
}
/** How many pieces must move (or change kind) to turn one position into the other, under the best symmetry. */
export function distance(a: string, b: string): number {
  const pa = fromFen(a), pb = fromFen(b), hasPawn = [pa, pb].some(p => p.board.some(x => x?.kind === 'p'))
  const maps: ((s: number) => number)[] = [s => s, s => rank(s) * 8 + 7 - file(s)]
  if (!hasPawn) maps.push(s => (7 - rank(s)) * 8 + file(s), s => (7 - rank(s)) * 8 + 7 - file(s), s => file(s) * 8 + rank(s), s => file(s) * 8 + 7 - rank(s), s => (7 - file(s)) * 8 + rank(s), s => (7 - file(s)) * 8 + 7 - rank(s))
  let best = Infinity
  for (const mp of maps) {
    const A = new Map<number, string>(), B = new Map<number, string>()
    pa.board.forEach((x, s) => { if (x) A.set(mp(s), x.side + x.kind) }); pb.board.forEach((x, s) => { if (x) B.set(s, x.side + x.kind) })
    let same = 0; for (const [s, k] of A) if (B.get(s) === k) same++
    best = Math.min(best, Math.max(A.size, B.size) - same)
  }
  return best
}
export const sqName = name

// ── what makes a multi-move problem a composition rather than shots in a row ──
/** Every move but the last must do something for a later one (clear, anvil, set, lane, relay): two independent shots
 *  that merely must not be swapped are not one problem. */
export function interlocked(steps: Step[]): boolean {
  return steps.slice(0, -1).every(s => s.role.some(r => r === 'clear' || r === 'anvil' || r === 'set' || r === 'lane' || r === 'relay'))
}

/**
 * A difficulty measure that shares nothing with the model person's cue weights (counter-intuitiveness as a search gap,
 * after Feng et al., NeurIPS 2025): a shallow, cue-free judge looks one move ahead and one more for the best follow-up
 * gain (material only), and ranks every first move. Returned: the key's rank (1 = the obvious move), the number of
 * first moves ranked above it, and the share of the problem's lines (log2) — the state space.
 */
export function shallowGap(fen: string, g: Goal, sol: string[], lines: number): { rank: number; above: number; space: number } {
  const start = fromFen(fen), tg = new Set(targetIds(start, g))
  const val = (o: Outcome) => o.removed.reduce((a, x) => a + (x.side === 'w' ? -1.5 : tg.size === 0 || tg.has(x.id) ? 2 : .6), 0)
  const judge = (m: Move) => {
    const r = targetStep(start, m), now = val(r.out)
    let next = 0
    if (sol.length > 1) for (const n of targetMoves(r.pos)) if (n.flag === 'c' || r.pos.board[n.from]?.kind === 'n') { const v = val(targetStep(r.pos, n).out); if (v > next) next = v }
    return now + .8 * next
  }
  const ms = targetMoves(start), key = sol[0]
  const scored = ms.map(m => ({ k: ukey(m), v: judge(m) })), kv = scored.find(x => x.k === key)?.v ?? 0
  const above = scored.filter(x => x.k !== key && x.v > kv + 1e-9).length, ties = scored.filter(x => x.k !== key && Math.abs(x.v - kv) <= 1e-9).length
  return { rank: above + 1 + ties / 2, above, space: Math.log2(Math.max(2, lines)) }
}

// npx tsx tools/puzzlelab/lessonsearch.ts <lesson> [samples]
// Finds small positions for the experiment notebook with the property each lesson needs: the idea works, and the
// obvious move without the idea does not. Prints the best few (fewest pieces, then most failing tries).
import { fromFen, toFen, name, sq, type Kind, type Piece } from '../../src/engine/rules.ts'
import { targetMoves, targetStep, ukey, type Goal } from '../../src/content/puzzle.ts'
import { solve } from '../../src/content/hardness.ts'
import { rng } from '../../src/engine/ai.ts'

type Spec = { w: Kind[]; b: Kind[]; depth: number; goal: 'drop1' | 'all' | 'target0'; ok: (sols: string[][], fen: string) => boolean; walls?: string }
const hits = (fen: string) => { const p = fromFen(fen); return targetMoves(p).filter(m => m.flag === 'c' || m.kind === 'n').map(m => ({ u: ukey(m), m, out: targetStep(p, m).out })) }
const S: Record<string, Spec> = {
  // the heavier piece sends it off, the light one only bumps it
  heavy: { w: ['p', 'r'], b: ['n'], depth: 1, goal: 'drop1', ok: (s, f) => s.length === 1 && hits(f).filter(h => h.out.clash && !h.out.removed.length).length >= 1 && s[0][0][0] !== s[0][0][2] },
  // equal masses: the struck piece stays, the one behind it flies (Newton's cradle): the target is the far one
  cradle: { w: ['r'], b: ['r', 'r'], depth: 1, goal: 'target0', ok: (s, f) => s.length >= 1 && hits(f).some(h => (h.out.clash?.sim.contacts.length ?? 0) >= 2) },
  // a run-up: from close it only pushes; from far it knocks off
  runup: { w: ['r'], b: ['b'], depth: 2, goal: 'drop1', ok: (s, f) => s.length >= 1 && hits(f).some(h => h.out.clash && !h.out.removed.length) && s.every(x => !hits(f).some(h => h.u === x[0])) },
  // the knight lands on top and crushes, or lands beside and its shock pushes neighbours off
  knight: { w: ['n'], b: ['p', 'r'], depth: 1, goal: 'all', ok: s => s.length >= 1 },
  // a bishop's cushion: the target is only reachable off the rim
  cushion: { w: ['b'], b: ['p'], depth: 1, goal: 'drop1', ok: s => s.length >= 1 && s.every(x => x[0].includes('@')) },
  // pawns side by side hold: strike the one that stands alone
  phalanx: { w: ['r', 'r'], b: ['p', 'p', 'p'], depth: 1, goal: 'drop1', ok: (s, f) => s.length >= 1 && hits(f).some(h => h.out.clash?.phalanx.length && !h.out.removed.length) },
  // two moves that need each other: the first move puts a piece where the second strike needs it
  together: { w: ['r', 'n'], b: ['p', 'b'], depth: 2, goal: 'all', ok: s => s.length === 1 && s[0][1].slice(0, 2) !== s[0][0].slice(2, 4) }, // the second move is made by another piece
}
const lesson = process.argv[2] ?? 'heavy', N = Number(process.argv[3] ?? 4000), spec = S[lesson], R = rng(lesson.length * 77 + N)
const found: { fen: string; goal: Goal; sols: string[][]; fails: number }[] = []
for (let i = 0; i < N; i++) {
  const b: (Piece | null)[] = Array(64).fill(null)
  const put = (side: 'w' | 'b', k: Kind) => { for (let t = 0; t < 30; t++) { const s = Math.floor(R() * 64), r = s >> 3; if (b[s] || (k === 'p' && (r === 0 || r === 7))) continue; b[s] = { id: side + k + name(s), side, kind: k }; return s } return -1 }
  const bl = spec.b.map(k => put('b', k)); spec.w.forEach(k => put('w', k))
  if (bl.some(s => s < 0)) continue
  const fen = toFen({ board: b, turn: 'w', castling: { K: false, Q: false, k: false, q: false }, ep: -1, half: 0, full: 1 }) + (spec.walls ?? '')
  const goal: Goal = spec.goal === 'drop1' ? { type: 'drop', n: 1 } : spec.goal === 'all' ? { type: 'drop', n: spec.b.length } : { type: 'target', squares: [bl[1] ?? bl[0]] }
  const t = solve(fen, spec.depth, goal)
  if (t.shorter || !t.solutions.length || !spec.ok(t.solutions, fen)) continue
  const fails = hits(fen).filter(h => !t.solutions.some(x => x[0] === h.u)).length
  found.push({ fen, goal, sols: t.solutions, fails })
}
found.sort((a, b) => b.fails - a.fails)
for (const f of found.slice(0, 6)) console.log(JSON.stringify(f.goal), f.fen, 'sols', f.sols.length, f.sols.slice(0, 3).map(x => x.join(' ')).join(' | '), 'failing hits', f.fails)
console.log(lesson, 'found', found.length, 'of', N)

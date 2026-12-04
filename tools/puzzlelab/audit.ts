// npx tsx tools/puzzlelab/audit.ts [book.json] [out.json]
// Measures a problem book with the instruments of src/content/hardness.ts: the exact solver, the shape of each
// solution, a model of a person searching (effort), and a portfolio of simple solvers (deceptiveness).
// Prints a summary by tier and writes every number to out.json, so two books can be compared (compare.ts).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { solve, shape, effort, portfolio, mateEffort, PERSON_B } from '../../src/content/hardness.ts'
import type { Puzzle } from '../../src/content/puzzle.ts'

const src = process.argv[2] ?? 'src/content/puzzles.json', out = process.argv[3] ?? 'docs/research/audit-current.json'
const book = JSON.parse(readFileSync(src, 'utf8')) as Puzzle[]
const rows: Record<string, unknown>[] = []
const t0 = Date.now()
for (const p of book) {
  if (p.goal.type === 'mate') { const m = mateEffort(p.fen, p.depth, 96, p.id), mb = mateEffort(p.fen, p.depth, 96, p.id + 7, PERSON_B); rows.push({ id: p.id, tier: p.tier, mate: true, depth: p.depth, effort: +m.mean.toFixed(2), effortB: +mb.mean.toFixed(2) }); continue }
  const tree = solve(p.fen, p.depth, p.goal)
  const sol = tree.solutions[0] ?? p.solution
  const sh = shape(p.fen, p.goal, sol)
  const seen = { preview: !p.seals.includes('盲'), declare: p.seals.includes('宣') }
  const e = effort(p.fen, p.depth, p.goal, seen, 48, p.id)
  const bare = effort(p.fen, p.depth, p.goal, { preview: true, declare: false }, 48, p.id + 1000) // the position alone, no seals
  const pf = portfolio(p.fen, p.depth, p.goal, 24, p.id)
  const eB = effort(p.fen, p.depth, p.goal, seen, 96, p.id + 2000, 'clash', PERSON_B)
  const pieces = p.fen.split(' ')[0].replace(/[^a-zA-Z]/g, '').length
  rows.push({ id: p.id, tier: p.tier, depth: p.depth, seals: p.seals.join(''), solutions: tree.solutions.length, shorter: tree.shorter, lines: tree.lines,
    pieces, ...sh, effort: +e.mean.toFixed(2), pSolve: +e.pSolve.toFixed(2), firstTry: +e.firstTry.toFixed(2), bareEffort: +bare.mean.toFixed(2), effortB: +eB.mean.toFixed(2), deceptive: +pf.deceptive.toFixed(2), agents: pf.byAgent, score: p.score })
  process.stdout.write('.')
}
console.log(' ' + ((Date.now() - t0) / 1000).toFixed(0) + 's')
mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, JSON.stringify(rows, null, 1))
// summary
type R = { tier: number; mate?: boolean; depth: number; pieces: number; sameTwice: boolean; repositionThenHit: boolean; ordered: boolean; allNeeded: boolean; effort: number; bareEffort: number; deceptive: number; firstTry: number; solutions: number; mech: string[] }
const T = rows as unknown as R[], tgt = T.filter(r => !r.mate)
const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN
const pct = (xs: boolean[]) => xs.length ? Math.round(100 * xs.filter(Boolean).length / xs.length) + '%' : '-'
console.log('target problems', tgt.length, 'mate', T.length - tgt.length)
console.log('depth:', JSON.stringify(Object.fromEntries([1, 2, 3].map(d => [d, tgt.filter(r => r.depth === d).length]))))
const two = tgt.filter(r => r.depth >= 2)
console.log('multi-move:', two.length, 'same piece twice', pct(two.map(r => r.sameTwice)), 'reposition-then-hit', pct(two.map(r => r.repositionThenHit)), 'order matters', pct(two.map(r => r.ordered)), 'all moves needed', pct(two.map(r => r.allNeeded)), 'distinct pieces', mean(two.map(r => r.pieces)).toFixed(2))
console.log('tier  n  effort  bare  deceptive  firstTry  depth')
for (let t = 1; t <= 10; t++) {
  const xs = tgt.filter(r => r.tier === t); if (!xs.length) continue
  console.log(String(t).padStart(4), String(xs.length).padStart(2), mean(xs.map(r => r.effort)).toFixed(2).padStart(7), mean(xs.map(r => r.bareEffort)).toFixed(2).padStart(5), mean(xs.map(r => r.deceptive)).toFixed(2).padStart(10), mean(xs.map(r => r.firstTry)).toFixed(2).padStart(9), mean(xs.map(r => r.depth)).toFixed(1).padStart(6))
}
const mech = new Map<string, number>(); for (const r of tgt) mech.set(r.mech.join('+'), (mech.get(r.mech.join('+')) ?? 0) + 1)
console.log('distinct mechanic signatures', mech.size, JSON.stringify([...mech].sort((a, b) => b[1] - a[1]).slice(0, 8)))
console.log('unique solution', pct(tgt.map(r => r.solutions === 1)))

// rank agreement between the stars and each measure (Spearman's rho, ties averaged): do the stars mean what they say?
const rank = (xs: number[]) => { const o = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]), r = Array(xs.length).fill(0); for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1 } return r }
const rho = (a: number[], b: number[]) => { const ra = rank(a), rb = rank(b), ma = mean(ra), mb = mean(rb); let n = 0, da = 0, db = 0; for (let i = 0; i < ra.length; i++) { n += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2 } return n / Math.sqrt(da * db) }
const all = T.filter(r => Number.isFinite((r as unknown as { effort: number }).effort)) as unknown as (R & { effortB: number })[]
console.log('spearman(stars, effort A)', rho(all.map(r => r.tier), all.map(r => r.effort)).toFixed(2), ' (stars, effort B held out)', rho(all.map(r => r.tier), all.map(r => r.effortB)).toFixed(2), ' (stars, deceptive held out, targets)', rho(tgt.map(r => r.tier), tgt.map(r => r.deceptive)).toFixed(2))
console.log('mechanic entropy (bits)', (() => { const n = tgt.length; let h = 0; for (const [, c] of mech) { const q = c / n; h -= q * Math.log2(q) } return h.toFixed(2) })(), ' multi-piece solutions', pct(two.map(r => r.pieces >= 2)), ' three-move', tgt.filter(r => r.depth === 3).length)

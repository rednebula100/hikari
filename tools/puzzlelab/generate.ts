// npx tsx tools/puzzlelab/generate.ts <seed> <minutes> [out.json]
// Quality-diversity search for 당구 problems (MAP-Elites, Mouret and Clune 2015), on islands (one per CPU core).
// A cell is depth / distinct White pieces that move / main mechanic / effort band (doubling), so every level of
// difficulty is kept; within a cell the elites are ranked by elegance (core.ts). Only positions whose single solution
// needs every move in its order enter. The search runs for a wall-clock time, so a run is not repeatable move for move:
// the archive it writes (docs/research/archive-*.json) is the reproducible artefact, and select.ts and audit.ts are
// deterministic given it.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { writeFileSync, mkdirSync } from 'node:fs'
import { cpus } from 'node:os'
import { randomGenome, mutate, evaluate, rng, type Scored } from './core.ts'

const KEEP = 5 // elites per cell (cells: depth / pieces / mechanic / effort band)
type Archive = Map<string, Scored[]>
/** Insert if it is better than the cell's worst and not a near-copy of an elite already there (same pieces ± 2 squares). */
function insert(a: Archive, s: Scored): boolean {
  const xs = a.get(s.cell) ?? []
  if (xs.some(x => x.fen === s.fen && JSON.stringify(x.goal) === JSON.stringify(s.goal))) return false
  const sig = (f: string) => f.split(' ')[0]
  const similar = xs.findIndex(x => sig(x.fen) === sig(s.fen) || (x.sol.join() === s.sol.join() && JSON.stringify(x.goal) === JSON.stringify(s.goal)))
  if (similar >= 0) { if (xs[similar].quality >= s.quality) return false; xs[similar] = s }
  else if (xs.length < KEEP) xs.push(s)
  else { const worst = xs.reduce((w, x, i) => (x.quality < xs[w].quality ? i : w), 0); if (xs[worst].quality >= s.quality) return false; xs[worst] = s }
  a.set(s.cell, xs); return true
}

if (isMainThread) {
  const seed = Number(process.argv[2] ?? 1), minutes = Number(process.argv[3] ?? 10), out = process.argv[4] ?? 'docs/research/archive.json'
  const n = Math.max(1, cpus().length - 1)
  console.log(`MAP-Elites: ${n} islands, ${minutes} min, seed ${seed}`)
  const results = await Promise.all(Array.from({ length: n }, (_, i) => new Promise<{ archive: [string, Scored[]][]; evals: number; eligible: number }>((res, rej) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { seed: seed * 1000 + i, ms: minutes * 60_000 }, execArgv: ['--import', 'tsx'] })
    w.on('message', m => res(m)); w.on('error', rej)
  })))
  const a: Archive = new Map(); let evals = 0, eligible = 0
  for (const r of results) { evals += r.evals; eligible += r.eligible; for (const [, xs] of r.archive) for (const s of xs) insert(a, s) }
  const all = [...a.values()].flat()
  mkdirSync('docs/research', { recursive: true }); writeFileSync(out, JSON.stringify(all))
  console.log(`evals ${evals}, eligible ${eligible}, cells ${a.size}, elites ${all.length}`)
  for (const [c, xs] of [...a].sort()) console.log(c.padEnd(16), xs.length, 'best effort', Math.max(...xs.map(x => x.effort)).toFixed(1))
} else {
  const { seed, ms } = workerData as { seed: number; ms: number }
  const R = rng(seed), a: Archive = new Map(), t0 = Date.now()
  let evals = 0, eligible = 0
  while (Date.now() - t0 < ms) {
    const elites = [...a.values()].flat()
    // mostly mutate an elite (curiosity for thin cells: pick a cell first, then an elite in it); sometimes start afresh
    let g = null
    if (elites.length < 20 || R() < .12) g = randomGenome(R)
    else { const cells = [...a.values()], cell = cells[Math.floor(R() * cells.length)], p = cell[Math.floor(R() * cell.length)]; g = mutate(p, R) }
    if (!g) continue
    evals++
    const s = evaluate(g, evals)
    if (s) { eligible++; insert(a, s) }
  }
  parentPort!.postMessage({ archive: [...a], evals, eligible })
}

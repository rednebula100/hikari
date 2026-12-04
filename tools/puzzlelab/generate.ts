// npx tsx tools/puzzlelab/generate.ts <seed> <minutes> [out.json]
// Quality-diversity search for 당구 problems (MAP-Elites, Mouret and Clune 2015), on islands (one per CPU core).
// A cell is depth | the solution's idea | its trap | effort band (doubling): the archive keeps distinct ideas, not
// distinct descriptors (v1.7; v1.6 used depth / pieces / one mechanic and filled cells with the same idea moved about).
// Within a cell the elites are ranked by elegance (core.ts). Only positions whose single solution
// needs every move in its order enter. The search runs for a wall-clock time, so a run is not repeatable move for move:
// the archive it writes (docs/research/archive-*.json) is the reproducible artefact, and select.ts and audit.ts are
// deterministic given it.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { writeFileSync, mkdirSync } from 'node:fs'
import { cpus } from 'node:os'
import { randomGenome, mutate, evaluate, rng, type Scored } from './core.ts'
import { fromFen } from '../../src/engine/rules.ts'
import { targetMoves, targetStep, findMove } from '../../src/content/puzzle.ts'

const EASY = process.env.EASY === '1'
// MID=1: the middle tiers (effort 8 to 32) ran short of solutions that use more than one piece (the composer's
// one-piece cap left ★4 and ★5 mostly one-piece); this search keeps only those
const MID = process.env.MID === '1'
const movers = (s: Scored) => { let p = fromFen(s.fen); const ids = new Set<number>(); for (const u of s.sol) { const m = findMove(targetMoves(p), u); if (!m) return 0; ids.add(p.board[m.from]!.id); p = targetStep(p, m).pos } return ids.size }
const KEEP = 3 // elites per cell (cells: depth | idea | trap | effort band)
type Archive = Map<string, Scored[]>
/** The pieces of a position by square, for the near-copy test. */
const layout = (fen: string) => { const m = new Map<number, string>(); let r = 7, f = 0; for (const c of fen.split(' ')[0]) { if (c === '/') { r--; f = 0 } else if (/\d/.test(c)) f += +c; else { m.set(r * 8 + f, c); f++ } } return m }
const mirror = (s: number) => (s & ~7) | (7 - (s & 7))
/** Pieces that differ between two positions (left-right mirror allowed). */
export function near(a: string, b: string): number {
  const A = layout(a), B = layout(b); let best = Infinity
  for (const mp of [(s: number) => s, mirror]) { let same = 0; for (const [s, k] of A) if (B.get(mp(s)) === k) same++; best = Math.min(best, Math.max(A.size, B.size) - same) }
  return best
}
const ideaOf = (s: Scored) => s.cell.split('§').slice(0, 2).join('|')
/**
 * Insert if better than the cell's worst. A near-copy anywhere in the archive (the same idea within two pieces, or the
 * same solution and goal) is the same work: the two compete for one place, whatever their effort band.
 */
function insert(a: Archive, s: Scored): boolean {
  for (const [c, ys] of a) {
    const j = ys.findIndex(x => (ideaOf(x) === ideaOf(s) && near(x.fen, s.fen) <= 2) || (x.sol.join() === s.sol.join() && JSON.stringify(x.goal) === JSON.stringify(s.goal)))
    if (j < 0) continue
    const x = ys[j]
    if (x.quality + .02 * x.effort ** .5 >= s.quality + .02 * s.effort ** .5) return false
    ys.splice(j, 1); if (!ys.length) a.delete(c)
    break
  }
  const xs = a.get(s.cell) ?? []
  if (xs.length < KEEP) xs.push(s)
  else { const worst = xs.reduce((w, x, i) => (x.quality < xs[w].quality ? i : w), 0); if (xs[worst].quality >= s.quality) return false; xs[worst] = s }
  a.set(s.cell, xs); return true
}

if (isMainThread) {
  const seed = Number(process.argv[2] ?? 1), minutes = Number(process.argv[3] ?? 10), out = process.argv[4] ?? 'docs/research/archive.json'
  const n = Math.max(1, cpus().length - 1)
  console.log(`MAP-Elites: ${n} islands, ${minutes} min, seed ${seed}`)
  // every island reports its archive every five minutes and at the end; the merged archive is written each time, so an
  // interrupted run still leaves its work (v1.6's run kept everything in the workers until the end)
  const latest: { archive: [string, Scored[]][]; evals: number; eligible: number }[] = Array(n).fill(null).map(() => ({ archive: [], evals: 0, eligible: 0 }))
  const flush = (final: boolean) => {
    const a: Archive = new Map(); let evals = 0, eligible = 0
    for (const r of latest) { evals += r.evals; eligible += r.eligible; for (const [, xs] of r.archive) for (const s of xs) insert(a, s) }
    const all = [...a.values()].flat()
    mkdirSync('docs/research', { recursive: true }); writeFileSync(out, JSON.stringify(all))
    console.log(`${final ? 'final' : 'checkpoint'}: evals ${evals}, eligible ${eligible}, cells ${a.size}, elites ${all.length}`)
    return all
  }
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise<void>((res, rej) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { seed: seed * 1000 + i, ms: minutes * 60_000 }, execArgv: ['--import', 'tsx'] })
    w.on('message', m => { latest[i] = m; if (m.done) res(); else if (i === 0) flush(false) }); w.on('error', rej)
  })))
  const all = flush(true)
  const byBand = new Map<string, number>(); for (const x of all) { const k = x.depth + '/' + x.cell.split('§')[3]; byBand.set(k, (byBand.get(k) ?? 0) + 1) }
  console.log('elites by depth/band', JSON.stringify([...byBand].sort())); console.log('distinct ideas', new Set(all.map(x => x.cell.split('§').slice(0, 2).join('|'))).size)
} else {
  const { seed, ms } = workerData as { seed: number; ms: number }
  const R = rng(seed), a: Archive = new Map(), t0 = Date.now()
  let evals = 0, eligible = 0, lastPost = t0
  while (Date.now() - t0 < ms) {
    if (Date.now() - lastPost > 300_000) { lastPost = Date.now(); parentPort!.postMessage({ archive: [...a], evals, eligible, done: false }) }
    const elites = [...a.values()].flat()
    // mostly mutate an elite (curiosity for thin cells: pick a cell first, then an elite in it); sometimes start afresh
    let g = null
    if (elites.length < 20 || R() < .12) g = randomGenome(R)
    else {
      // curiosity with a lean to the hard end: a cell is drawn with weight 1 + its effort band (the book needs far more
      // hard problems than easy ones), then an elite in it
      const cells = [...a.entries()], w = cells.map(([c]) => EASY || MID ? 1 : 1 + Number(c.split('§')[3])), tot = w.reduce((x, y) => x + y, 0)
      let r = R() * tot, k = 0; while (k < cells.length - 1 && (r -= w[k]) > 0) k++
      const cell = cells[k][1], p = cell[Math.floor(R() * cell.length)]; g = mutate(p, R)
    }
    if (!g) continue
    // EASY=1: a search for the first tier only (one and two moves, effort .6 to 4, a real trap): the main run leans hard
    if (EASY && g.depth === 3) g = { ...g, depth: R() < .5 ? 1 : 2 }
    if (MID && g.depth === 1) g = { ...g, depth: R() < .6 ? 2 : 3 }
    evals++
    const s = evaluate(g, evals)
    if (s && EASY && (s.effort < .6 || s.effort >= 4 || s.meaning.lure.dead < 1)) continue
    if (s && MID && (s.goal.type === 'mate' || s.effort < 8 || s.effort >= 32 || s.meaning.lure.dead < 1 || movers(s) < 2)) continue
    if (s) { eligible++; insert(a, s) }
  }
  parentPort!.postMessage({ archive: [...a], evals, eligible, done: true })
}

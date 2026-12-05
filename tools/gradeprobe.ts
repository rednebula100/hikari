import { fromFen, legal, make, START, START_CLASH, name } from '../src/engine/rules'
import { gradeMove } from '../src/engine/grade'
import { chooseWith, rng, LEVEL_SKILL } from '../src/engine/ai'
// self-play at mixed skill; grade every move; report time and the distribution of marks
const r = rng(7)
let p = fromFen(START_CLASH), t = 0, n = 0
const tally: Record<string, number> = {}
for (let ply = 0; ply < 40; ply++) {
  const ms = legal(p, 'clash'); if (!ms.length) break
  const sk = ply % 2 ? LEVEL_SKILL[1] : LEVEL_SKILL[2]
  const m = chooseWith(p, 'clash', sk, r)!
  const t0 = Date.now(); const g = gradeMove(p, m, 'clash', Number(process.argv[2] ?? 3)); const dt = Date.now() - t0
  t += dt; n++; tally[g.grade || '-'] = (tally[g.grade || '-'] ?? 0) + 1
  console.log(ply, name(m.from) + name(m.to), g.grade || '-', g.loss.toFixed(3), g.best.toFixed(2), dt + 'ms')
  p = make(p, m, 'clash').pos
  if (!p.board.some(x => x?.kind === 'k' && x.side === 'w') || !p.board.some(x => x?.kind === 'k' && x.side === 'b')) break
}
console.log('avg ms', Math.round(t / n), tally)

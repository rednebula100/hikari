// what every striking move does in a position (Black frozen): npx tsx tools/puzzlelab/hits.ts "<fen>" ...
import { fromFen, name } from '../../src/engine/rules.ts'
import { targetMoves, targetStep, ukey } from '../../src/content/puzzle.ts'
for (const fen of process.argv.slice(2)) {
  const p = fromFen(fen); console.log(fen)
  for (const m of targetMoves(p)) { if (m.flag !== 'c' && m.kind !== 'n') continue; const r = targetStep(p, m); if (!r.out.clash && !r.out.stomp && !r.out.shock?.length) continue; console.log('  ', ukey(m).padEnd(10), 'removed', r.out.removed.map(x => x.id).join(',') || '-', r.out.shock?.length ? 'shock ' + r.out.shock.map(x => x.id + '>' + (x.to === null ? 'off' : name(x.to))).join(',') : '') }
}

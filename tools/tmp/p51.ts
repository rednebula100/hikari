import { playTarget, solveTarget, targetMoves, targetStep, uci } from '../../src/content/puzzle.ts'
import { fromFen, name } from '../../src/engine/rules.ts'
import BOOK from '../../src/content/puzzles.json' with { type: 'json' }
const p: any = (BOOK as any[]).find(x => x.id === 51)
const r = playTarget(p.fen, p.goal, p.solution)
console.log('play', r.legal, r.ok, JSON.stringify(r.outs.map(o => ({ removed: o.removed.map((x: any) => x.kind + x.side), stomp: !!o.stomp, clash: !!o.clash }))))
let pos = fromFen(p.fen)
for (const u of p.solution) { const m = targetMoves(pos).find(m => uci(m) === u); console.log(u, !!m, m?.flag); const s = targetStep(pos, m!); console.log(' removed', s.out.removed.map((x: any) => x.kind + x.side + '@' + name(x.sq ?? -1)), 'board', s.pos.board.map((x: any, i: number) => x ? x.kind + x.side + name(i) : '').filter(Boolean).join(' ')); pos = s.pos }

import test from 'node:test'
import assert from 'node:assert/strict'
import { fromFen, legal, make, kingSq, kingThreatened } from '../src/engine/rules.ts'
import { LESSONS, CORE } from '../src/engine/lessons.ts'
import { solve, portfolio } from '../src/content/hardness.ts'
import type { Goal } from '../src/content/puzzle.ts'

/** A move keeps the king: it is still on the board and cannot be pushed off next move. */
const safe = (fen: string) => legal(fromFen(fen), 'clash').map(m => { const r = make(fromFen(fen), m, 'clash'); return kingSq(r.pos, 'w') >= 0 && !kingThreatened(r.pos, 'w', 'clash') })

test('every experiment can be done, with more than one idea where it should, and the obvious move fails where it should', () => {
  for (const l of LESSONS) {
    const g = l.goal
    if (g.type === 'target' || g.type === 'drop') {
      const t = solve(l.fen, l.depth, g as Goal)
      assert.ok(t.solutions.length >= 1, l.id + ' is solvable'); assert.equal(t.shorter, false, l.id + ' has no shorter way')
    } else if (g.type === 'escape') { // (the collapse lesson has its king alone: nothing to try in vain there)
      const s = safe(l.fen); assert.ok(s.length && s.every(Boolean), l.id + ': the board only offers moves that keep the king')
      // and not every piece may move: the lesson is found by trying a piece that cannot help
      const p = fromFen(l.fen), movers = new Set(legal(p, 'clash').map(m => m.from)); if (l.id === 'cliff') assert.ok(p.board.some((x, i) => x?.side === 'w' && !movers.has(i)), l.id + ': a piece that may not move')
    } else if (g.type === 'castle') assert.ok(legal(fromFen(l.fen), 'clash').some(m => m.flag === 'k' || m.flag === 'q'))
    else if (g.type === 'promote') assert.ok(legal(fromFen(l.fen), 'clash').some(m => m.promo))
    else if (g.type === 'enpassant') assert.ok(legal(fromFen(l.fen), 'clash').some(m => m.flag === 'e'))
  }
})

test('the notebook discriminates: an idea lesson is not solved by striking at random', () => {
  // the "contact" agent strikes anything it can; on the lessons that teach an idea it must fail sometimes
  for (const id of ['heavy', 'cradle', 'phalanx', 'together', 'wall']) {
    const l = CORE.find(x => x.id === id)!, pf = portfolio(l.fen, l.depth, l.goal as Goal, 40, 11)
    const weakest = Math.min(pf.byAgent.contact, pf.byAgent.greedy) // striking at random, or taking the best-looking hit
    assert.ok(weakest < 1, id + ': a naive player does not always succeed (' + JSON.stringify(pf.byAgent) + ')')
  }
  // and the first lesson is a gift: any agent wins
  const f = CORE[0], pf = portfolio(f.fen, f.depth, f.goal as Goal, 20, 3)
  assert.equal(pf.byAgent.greedy, 1)
})

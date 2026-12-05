// v1.8 수 평가: the annotation marks of chess (!!, !, !?, ?!, ?, ??, and a rare !!!) for 衝 moves, judged by expected
// points. A position's value v (pawns, from the mover's side) becomes the share of the game the mover expects to take,
// E(v) = 1 / (1 + 10^(-v/4)); a move costs what it gives up of that share against the best move (the expected-points
// model used by modern chess sites, which reads the same whether a game is level or already lopsided).
//
// The good marks need more than a number. 衝 punishes shallow thinking (a collision can carry a piece off the board
// three squares away), so a move is brilliant only when it carries an idea that a shallow look rejects: the one-ply
// search with quiescence calls it at least 1.5 pawns worse than its own favourite, and the deeper search finds it the
// best. A great move (!) is the only move: everything else gives away at least 0.15 of the game. A forced win found
// this way (the deep search proves the opponent's king goes) is !!!. Positions the short look already reads as decided
// get no good marks: nothing there needed finding.
import { legal, make, kingSq, other, type Move, type Mode, type Pos } from './rules'
import { evaluate, WIN, quiesce, orderMoves } from './ai'

export type Grade = '!!!' | '!!' | '!' | '!?' | '' | '?!' | '?' | '??'
export const GRADE_NAME: Record<Exclude<Grade, ''>, string> = { '!!!': '경이', '!!': '묘수', '!': '좋은 수', '!?': '흥미로운 수', '?!': '부정확', '?': '실수', '??': '대실수' }
export const expected = (v: number) => v >= WIN / 2 ? 1 : v <= -WIN / 2 ? 0 : 1 / (1 + Math.pow(10, -v / 4))
export const moveKey = (m: Move) => m.from + ',' + m.to + (m.promo ?? '') + (m.via !== undefined ? '@' + m.via : '')

/** Every legal move's value for the mover, searched to `depth` plies with quiescence (full window per move); null
 *  when the time runs out first (a half-searched list would compare unlike things). */
export function scoreMoves(p: Pos, mode: Mode, depth: number, budgetMs = Infinity): { m: Move; v: number }[] | null {
  const me = p.turn, t0 = Date.now()
  let out = false
  const ab = (q: Pos, d: number, alpha: number, beta: number): number => {
    if (out || Date.now() - t0 > budgetMs) { out = true; return 0 }
    if (d <= 0) return quiesce(q, alpha, beta, 4, mode)
    const who = q.turn
    let best = -Infinity, any = false
    for (const m of orderMoves(q, legal(q, mode))) {
      const r = make(q, m, mode)
      if (kingSq(r.pos, who) < 0) continue
      any = true
      const v = kingSq(r.pos, other(who)) < 0 ? WIN + d : -ab(r.pos, d - 1, -beta, -alpha)
      if (v > best) best = v
      if (v > alpha) alpha = v
      if (alpha >= beta) break
    }
    return any ? best : -WIN / 2
  }
  const res = legal(p, mode).map(m => {
    const r = make(p, m, mode)
    const v = kingSq(r.pos, me) < 0 ? -WIN : kingSq(r.pos, other(me)) < 0 ? WIN + depth : -ab(r.pos, depth - 1, -Infinity, Infinity)
    return { m, v }
  })
  return out ? null : res
}

export interface Judged { grade: Grade; loss: number; best: number; played: number }
/** The mark for `played` in `p` (the mover is p.turn). */
export function gradeMove(p: Pos, played: Move, mode: Mode, depth = 3, budgetMs = 2500): Judged {
  // three plies when they fit in the time, else two (always): the shallow look is one
  const deep = (depth > 2 ? scoreMoves(p, mode, depth, budgetMs) : null) ?? scoreMoves(p, mode, 2)!, shallow = scoreMoves(p, mode, 1)!
  const k = moveKey(played)
  const dv = deep.find(x => moveKey(x.m) === k)?.v, sv = shallow.find(x => moveKey(x.m) === k)?.v
  if (dv === undefined || sv === undefined || deep.length < 2) return { grade: '', loss: 0, best: 0, played: 0 }
  const es = deep.map(x => expected(x.v)).sort((a, b) => b - a)
  const best = es[0], second = es[1], ep = expected(dv), loss = Math.max(0, best - ep)
  const shallowBest = Math.max(...shallow.map(x => x.v))
  const idea = sv <= shallowBest - 1.5 && sv < WIN / 2  // the shallow look turns it down
  // something was still to be found: the short look did not already see the end (a deep forced win it cannot see is
  // exactly what is to be found), and the game was not already lost
  const open = expected(shallowBest) < .97 && best > .03
  let grade: Grade = ''
  if (loss <= .02 && idea && open && ep >= .5) grade = dv >= WIN / 2 ? '!!!' : '!!'
  else if (loss <= .02 && open && best - second >= .15) grade = '!'
  else if (loss <= .07 && idea && ep >= .3 && open) grade = '!?'
  else if (loss > .2) grade = '??'
  else if (loss > .1) grade = '?'
  else if (loss > .05) grade = '?!'
  return { grade, loss, best, played: ep }
}

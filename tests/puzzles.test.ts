import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fromFen, make, toFen } from '../src/engine/rules.ts'
import { playTarget, solveTarget, mated, defend, findMove, mateIn1, mateIn2Keys, targetMoves, targetStep, achieved, addTally, emptyTally, uci, type Puzzle, type Goal } from '../src/content/puzzle.ts'
import BOOK from '../src/content/puzzles.json' with { type: 'json' }
import { legal } from '../src/engine/rules.ts'

const book = BOOK as Puzzle[]

test('the book has 100 problems, ten per tier, in order, each with its own name', () => {
  assert.equal(book.length, 100)
  for (let t = 1; t <= 10; t++) assert.equal(book.filter(p => p.tier === t).length, 10)
  book.forEach((p, i) => assert.equal(p.id, i + 1))
  const names = book.map(p => p.name)
  assert.ok(names.every(n => typeof n === 'string' && n.length > 0), 'every problem is named')
  assert.equal(new Set(names).size, names.length, 'names are unique')
})

test('sound: every target problem has exactly one solution and nothing shorter works', () => {
  for (const p of book.filter(p => p.goal.type !== 'mate')) {
    const r = playTarget(p.fen, p.goal, p.solution)
    assert.ok(r.legal && r.ok, `No. ${p.id} stored solution fails`)
    const s = solveTarget(p.fen, p.depth, p.goal)
    assert.equal(s.solutions, 1, `No. ${p.id} has ${s.solutions} solutions (a cook)`)
    assert.equal(s.total, p.total, `No. ${p.id} total`)
    assert.ok(!s.shorter, `No. ${p.id} has a shorter solution`)
  }
})

/** Tries: first moves that do something (hit, land, push) but are not the key. */
function tries(fen: string, depth: number, g: Goal): number {
  const start = fromFen(fen)
  const s = solveTarget(fen, depth, g)
  if (s.solutions !== 1) return -1
  const key = s.solution![0]
  return new Set(targetMoves(start).filter(m => { const o = targetStep(start, m).out; return uci(m) !== key && !!(o.clash || o.stomp || o.removed.length || o.shock?.length) }).map(uci)).size
}

/** What the solution does: contacts in its collisions and pieces it removes (the idea a piece can be needed for). */
function signature(fen: string, g: Goal, sol: string[]) {
  const r = playTarget(fen, g, sol)
  return r.outs.map(o => (o.clash?.sim.contacts.length ?? 0) + ':' + o.removed.length + ':' + (o.shock?.length ?? 0) + ':' + (o.stomp ? 1 : 0)).join('|')
}

test('economy: no target problem carries a piece it does not need (removing any changes the solution, its idea, or a try)', () => {
  for (const p of book.filter(p => p.goal.type !== 'mate')) {
    const start = fromFen(p.fen), base = tries(p.fen, p.depth, p.goal)
    const keep = new Set(p.goal.type === 'target' ? p.goal.squares : [])
    start.board.forEach((x, sq) => {
      if (!x || keep.has(sq)) return
      const b = start.board.slice(); b[sq] = null
      if (!b.some(y => y?.side === 'b') || !b.some(y => y?.side === 'w')) return
      const fen = toFen({ ...start, board: b })
      const s = solveTarget(fen, p.depth, p.goal)
      const same = s.solutions === 1 && !s.shorter && s.solution!.join() === p.solution.join()
      assert.ok(!same || tries(fen, p.depth, p.goal) < base || signature(fen, p.goal, p.solution) !== signature(p.fen, p.goal, p.solution), `No. ${p.id}: the piece on ${sq} is not needed`)
    })
  }
})

test('mate problems: one key, and it mates against the engine defence', () => {
  for (const p of book.filter(p => p.goal.type === 'mate')) {
    let pos = fromFen(p.fen)
    const key = findMove(legal(pos, 'clash'), p.solution[0])!
    assert.ok(key, `No. ${p.id} key illegal`)
    if (p.depth === 1) { assert.equal(mateIn1(pos).length, 1, `No. ${p.id} mate-in-1 keys`); assert.ok(mated(make(pos, key, 'clash').pos)); continue }
    assert.equal(mateIn2Keys(fromFen(p.fen), 2).keys.length, 1, `No. ${p.id} mate-in-2 keys`)
    pos = make(pos, key, 'clash').pos
    assert.ok(!mated(pos), `No. ${p.id} mates in 1`)
    const b = defend(pos)!
    pos = make(pos, b, 'clash').pos
    assert.ok(mateIn1(pos).length > 0, `No. ${p.id} defence escapes`)
  }
})

test('★4 problems really are Newton traps', () => {
  for (const p of book.filter(p => p.tier === 4)) assert.ok(p.newton, `No. ${p.id}`)
})

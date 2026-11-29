import test from 'node:test'
import assert from 'node:assert/strict'
import { skillFor, chooseWith, choose, rng, LEVEL_SKILL } from '../src/engine/ai.ts'
import { fromFen, legal, START } from '../src/engine/rules.ts'

test('the automaton grows stronger with rating in every term, never weaker', () => {
  let prev = skillFor(600)
  for (let r = 610; r <= 2400; r += 10) {
    const s = skillFor(r)
    assert.ok(s.depth >= prev.depth, 'depth at ' + r)
    assert.ok(s.noise <= prev.noise, 'noise at ' + r)
    assert.ok(s.blunder <= prev.blunder, 'slips at ' + r)
    prev = s
  }
  assert.equal(skillFor(800).depth, 1); assert.equal(skillFor(1200).depth, 2); assert.equal(skillFor(1800).depth, 3)
  assert.ok(skillFor(600).blunder > .2 && skillFor(2000).blunder === 0)
})

test('the levels of the lab opponent play as before (same moves for the same seed)', () => {
  const p = fromFen(START)
  for (const lvl of [1, 2] as const) assert.deepEqual(choose(p, 'clash', lvl, rng(7)), chooseWith(p, 'clash', LEVEL_SKILL[lvl], rng(7)))
})

test('the automaton always answers with a legal move', () => {
  const p = fromFen(START), ms = legal(p, 'clash')
  for (const r of [650, 1100, 1600]) {
    const m = chooseWith(p, 'clash', skillFor(r), rng(r))!
    assert.ok(ms.some(x => x.from === m.from && x.to === m.to), 'rating ' + r)
  }
})

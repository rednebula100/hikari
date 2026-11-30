import test from 'node:test'
import assert from 'node:assert/strict'
import { verify, solves, problems } from '../src/content/works.ts'
import BOOK from '../src/content/puzzles.json' with { type: 'json' }

test('the workshop verifier agrees with the problem book, and drafts are checked', () => {
  const ps = (BOOK as { fen: string; goal: never; depth: number; solution: string[]; solutions: number }[]).filter((_, i) => i % 5 === 0).slice(0, 16)
  for (const p of ps) {
    const d = { fen: p.fen, goal: p.goal, depth: p.depth, rule: 'clash' as const }
    assert.ok(solves(d, p.solution), 'the stored solution solves it')
    assert.equal(verify(d, 30_000).solutions, p.solutions)
  }
  assert.ok(problems({ name: '가', fen: '8/8/8/8/8/8/8/8 w - - 0 1', goal: { type: 'drop', n: 1 }, depth: 1, stars: 3, rule: 'clash' }).length >= 3)
  // classic rules: a back-rank mate in one is found and is unique
  const m = { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', goal: { type: 'mate' } as const, depth: 1, rule: 'classic' as const }
  assert.deepEqual(verify(m).first, ['a1a8']); assert.ok(verify(m).cplus); assert.ok(solves(m, ['a1a8']))
})

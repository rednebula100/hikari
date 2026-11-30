// The workshop's routes against the memory store (no Firebase): publish with the clear check, C+, the three-work
// limit, a solve that is checked again, likes once per player, taking a work down.
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { workshop } from '../src/workshop.ts'
import BOOK from '../../src/content/puzzles.json' with { type: 'json' }

test('the workshop publishes checked works, three per author, and counts checked solves', async () => {
  const app = express(); workshop(app)
  const srv = app.listen(0); const port = (srv.address() as { port: number }).port, base = 'http://127.0.0.1:' + port
  const call = async (path: string, body?: unknown, user = 'ana', method = body === undefined ? 'GET' : 'POST') =>
    (await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Dev ' + encodeURIComponent(user) }, body: body === undefined ? undefined : JSON.stringify(body) })).json()
  try {
    const p = (BOOK as { fen: string; goal: unknown; depth: number; solution: string[]; solutions: number }[]).find(x => x.solutions === 1)!
    const draft = { name: '첫 작품', desc: '', stars: 2, rule: 'clash', fen: p.fen, goal: p.goal, depth: p.depth, solution: p.solution }
    const bad = await call('/works', { ...draft, solution: ['a1a2'] })
    assert.equal(bad.ok, false, 'a wrong clear check is refused')
    const one = await call('/works', draft)
    assert.equal(one.ok, true, one.why); assert.deepEqual(one.work.marks, ['C+'])
    for (const n of ['둘', '셋']) assert.equal((await call('/works', { ...draft, name: n + '째 작품' })).ok, true)
    const four = await call('/works', { ...draft, name: '넷째 작품' })
    assert.equal(four.ok, false); assert.match(four.why, /세 편/)
    const list = await call('/works')
    assert.equal(list.works.length, 3); assert.equal(list.works[0].solution, undefined, 'solutions are never listed')
    const id = one.work.id
    assert.equal((await call('/works/' + id + '/solve', { moves: ['a1a2'] }, 'bo')).ok, false)
    const s1 = await call('/works/' + id + '/solve', { moves: p.solution }, 'bo'), s2 = await call('/works/' + id + '/solve', { moves: p.solution }, 'bo')
    assert.equal(s1.stats.solves, 1); assert.equal(s2.stats.solves, 1, 'one solve per player')
    await call('/works/' + id + '/like', {}, 'bo'); const l = await call('/works/' + id + '/like', {}, 'bo')
    assert.equal(l.stats.likes, 1)
    assert.equal((await call('/works/' + id, undefined, 'bo', 'DELETE')).ok, false, 'only the author takes it down')
    assert.equal((await call('/works/' + id, undefined, 'ana', 'DELETE')).ok, true)
    assert.equal((await call('/works')).works.length, 2)
  } finally { srv.close() }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fromFen, make, legal } from '../src/engine/rules.ts'
import { mated, defend, findMove, mateIn1, mateIn2Keys, type Puzzle } from '../src/content/puzzle.ts'
import { solve, shape, effort } from '../src/content/hardness.ts'
import BOOK from '../src/content/puzzles.json' with { type: 'json' }

type P = Puzzle & { effort: number; effortB: number; cell: string }
const book = BOOK as P[]
/** select.ts: each star doubles the expected effort of the model person */
const BANDS = [.6, 1.2, 2.5, 5, 10, 20, 40, 80, 160, Infinity]

test('the book: numbered in order, ten tiers, every problem named, names unique', () => {
  book.forEach((p, i) => assert.equal(p.id, i + 1))
  for (let t = 1; t <= 10; t++) assert.ok(book.filter(p => p.tier === t).length >= 1, '★' + t + ' has problems')
  assert.ok(book.length >= 90, 'about a hundred problems')
  const names = book.map(p => p.name)
  assert.ok(names.every(n => typeof n === 'string' && n.length > 0)); assert.equal(new Set(names).size, names.length)
})

test('sound: every target problem has exactly one solution, nothing shorter, and every move of it is needed in its order', () => {
  for (const p of book.filter(p => p.goal.type !== 'mate')) {
    const t = solve(p.fen, p.depth, p.goal)
    assert.equal(t.solutions.length, 1, `No. ${p.id} solutions`); assert.equal(t.shorter, false, `No. ${p.id} shorter`)
    assert.equal(t.solutions[0].join(' '), p.solution.join(' '), `No. ${p.id} stored solution`)
    if (p.depth > 1) { const sh = shape(p.fen, p.goal, p.solution); assert.ok(sh.allNeeded && sh.ordered, `No. ${p.id} interlocked`) }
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
    pos = make(pos, defend(pos)!, 'clash').pos
    assert.ok(mateIn1(pos).length > 0, `No. ${p.id} defence escapes`)
  }
})

test('the stars are absolute: each problem sits in the effort band of its tier, and the measurement reproduces', () => {
  for (const p of book) assert.ok(p.effort < BANDS[p.tier - 1] && (p.tier === 1 || p.effort >= BANDS[p.tier - 2]), `No. ${p.id} effort ${p.effort} outside ★${p.tier}`)
  // re-measure a sample exactly as select.ts did (two crowds of 96 model people, seeds 11 and 29, the seals in force)
  for (const p of book.filter(p => p.goal.type !== 'mate').filter((_, i) => i % 9 === 0)) {
    const seen = { preview: !p.seals.includes('盲'), declare: p.seals.includes('宣') }
    const e = (effort(p.fen, p.depth, p.goal, seen, 96, 11).mean + effort(p.fen, p.depth, p.goal, seen, 96, 29).mean) / 2
    assert.ok(Math.abs(e - p.effort) < .02 + p.effort * .001, `No. ${p.id} re-measured ${e} vs ${p.effort}`)
  }
})

test('variety: deeper problems use more than one piece, and no tier above ★3 is all one mechanic', () => {
  const deep = book.filter(p => p.goal.type !== 'mate' && p.depth >= 2)
  assert.ok(deep.filter(p => shape(p.fen, p.goal, p.solution).pieces >= 2).length >= deep.length * .3, 'two or more pieces at work in at least 30% of multi-move problems')
  assert.ok(book.some(p => p.depth === 3), 'three-move problems exist')
  for (let t = 4; t <= 10; t++) { const ps = book.filter(p => p.tier === t); if (ps.length >= 4) assert.ok(new Set(ps.map(p => p.cell.split('/').slice(0, 3).join('/'))).size >= 3, '★' + t + ' varied') }
})

test('declared bishop routes match the engine: every straight and cushion route of a lone bishop on an empty board', async () => {
  const { declRoutes } = await import('../src/content/puzzle.ts')
  const { pseudo, fromFen, name } = await import('../src/engine/rules.ts')
  for (let from = 0; from < 64; from++) {
    const b = Array(64).fill(null); b[from] = { id: 'wb', side: 'w', kind: 'b' }
    const p = { ...fromFen('8/8/8/8/8/8/8/8 w - - 0 1'), board: b }
    const engine = new Set(pseudo(p, 'clash').map(m => m.to + '@' + (m.via ?? '-')))
    const mine = new Set<string>()
    for (let to = 0; to < 64; to++) if (to !== from) for (const d of declRoutes(from, to, 'b')) mine.add(d.to + '@' + (d.via ?? '-'))
    for (const k of engine) assert.ok(mine.has(k), name(from) + ' engine route ' + k + ' missing')
    for (const k of mine) if (!engine.has(k)) { const to = Number(k.split('@')[0]); assert.ok(engine.has(to + '@-'), name(from) + ' extra route ' + k) }
  }
})

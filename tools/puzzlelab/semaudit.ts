// npx tsx tools/puzzlelab/semaudit.ts <book.json> [out.json]
// Audits a book by meaning: duplicate signatures and ideas, near-identical positions, idle constraints, first movers.
import { readFileSync, writeFileSync } from 'node:fs'
import { meaning, distance, canon } from './semantics.ts'
import type { Puzzle } from '../../src/content/puzzle.ts'
const [src = 'src/content/puzzles.json', out] = process.argv.slice(2)
const book = (JSON.parse(readFileSync(src, 'utf8')) as Puzzle[]).filter(p => p.goal.type !== 'mate')
const rows = book.map(p => ({ id: p.id, tier: p.tier, fen: p.fen.split(' ')[0], goal: p.goal, sol: p.solution.join(' '), ...meaning(p.fen, p.goal, p.solution) }))
for (const r of rows) console.log(String(r.id).padStart(3), '★' + r.tier, r.sol.padEnd(22), r.idea, ' trap', r.trap, r.constraint !== 'none' ? 'keep:' + r.constraint : '')
const group = (k: (r: typeof rows[number]) => string) => { const m = new Map<string, number[]>(); for (const r of rows) m.set(k(r), [...(m.get(k(r)) ?? []), r.id]); return [...m.values()].filter(v => v.length > 1) }
const sameSig = group(r => r.sig), sameIdea = group(r => r.idea + ' trap ' + r.trap), sameSol = group(r => r.sol), sameCanon = group(r => canon(r.fen))
const near: [number, number, number][] = []
for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) { const d = distance(rows[i].fen, rows[j].fen); if (d <= 2) near.push([rows[i].id, rows[j].id, d]) }
console.log('\nsame solution text', sameSol.length, JSON.stringify(sameSol))
console.log('same position (symmetry)', sameCanon.length, JSON.stringify(sameCanon))
console.log('positions within 2 pieces', near.length, JSON.stringify(near))
console.log('same full signature', sameSig.length, 'groups,', sameSig.flat().length, 'problems', JSON.stringify(sameSig))
console.log('same idea and trap', sameIdea.length, 'groups,', sameIdea.flat().length, 'problems')
console.log('distinct ideas', new Set(rows.map(r => r.idea)).size, '/', rows.length)
const firstK = rows.filter(r => r.steps[0].actor === 'K').length
console.log('first move by a knight', firstK, '/', rows.length, ' per tier', JSON.stringify([...Array(10)].map((_, t) => rows.filter(r => r.tier === t + 1 && r.steps[0].actor === 'K').length + '/' + rows.filter(r => r.tier === t + 1).length)))
console.log('constraints idle', rows.filter(r => r.constraint === 'idle').map(r => r.id).join(' '), ' needed', rows.filter(r => r.constraint === 'needed').map(r => r.id).join(' '))
if (out) writeFileSync(out, JSON.stringify({ rows, sameSol, sameCanon, near, sameSig, sameIdea }, null, 1))

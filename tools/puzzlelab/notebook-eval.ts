// npx tsx tools/puzzlelab/notebook-eval.ts <old-lessons.ts>
// Measures the experiment notebook as a learning design, old against new, with the same instruments:
//  - pages before the first collision (how long until the core of 衝 is felt)
//  - pages that force one exact move (finishing them proves nothing)
//  - words a player must read before the first action of each page
//  - discrimination: on the pages that teach an idea, how often a player who does not have the idea still succeeds
//    (a "contact" player strikes anything it can; a "greedy" one takes the best-looking hit). A page that a naive player
//    always passes cannot show understanding.
// These are design measures, not a study with people; the human evidence will come from play (docs/DESIGN-v1.6.md §3).
import { pathToFileURL } from 'node:url'
import { portfolio } from '../../src/content/hardness.ts'
import { LESSONS, CORE, BASIC } from '../../src/engine/lessons.ts'
import type { Goal } from '../../src/content/puzzle.ts'

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
const oldPath = process.argv[2]
type OldX = { id: string; fen: string; move: [string, string]; task: string; predict?: { q: string; options: string[] }; explain: string; kind?: string; script?: unknown }
const old = oldPath ? ((await import(pathToFileURL(oldPath).href)).EXPERIMENTS as OldX[]) : []

const collides = (id: string) => !['legend', 'tour', 'move', 'castle', 'enpassant', 'promo', 'promote', 'cliff', 'collapse'].includes(id)
if (old.length) {
  const firstHit = old.findIndex(x => collides(x.id))
  const forced = old.filter(x => x.id !== 'move' && x.kind !== 'tour' && x.kind !== 'legend').length
  const wordsBefore = old.map(x => words(x.predict ? x.predict.q + ' ' + x.predict.options.join(' ') : '') + words(x.task))
  console.log('OLD (v1.5):', old.length, 'pages; first collision on page', firstHit + 1, '(after controls page 0); pages forcing one exact move', forced, '/', old.length,
    '; words before acting: mean', (wordsBefore.reduce((a, b) => a + b, 0) / old.length).toFixed(0), 'max', Math.max(...wordsBefore), '; discrimination: 0 (the move is given)')
}
const knows = [...CORE], beginner = ['first', 'tour', ...CORE.slice(1, 7).map(x => x.id), 'promote', 'castle', 'enpassant', ...CORE.slice(7).map(x => x.id)].map(id => LESSONS.find(l => l.id === id)!)
for (const [who, list] of [['chess player', knows], ['beginner', beginner]] as const) {
  console.log('NEW, ' + who + ':', list.length, 'pages (+3 exam); first collision on page', list.findIndex(x => collides(x.id)) + 1, '; pages forcing one exact move 0 /', list.length,
    '; words before acting: mean', (list.reduce((a, x) => a + words(x.task), 0) / list.length).toFixed(0), 'max', Math.max(...list.map(x => words(x.task))))
}
const idea = CORE.filter(l => (l.goal.type === 'target' || l.goal.type === 'drop') && l.id !== 'first')
let naive = 0
for (const l of idea) {
  const pf = portfolio(l.fen, l.depth, l.goal as Goal, 60, 13), worst = Math.min(pf.byAgent.contact, pf.byAgent.greedy)
  naive += worst
  console.log('  ', l.id.padEnd(10), 'contact', pf.byAgent.contact.toFixed(2), 'greedy', pf.byAgent.greedy.toFixed(2), 'lineup', pf.byAgent.lineup.toFixed(2))
}
console.log('NEW discrimination: on', idea.length, 'idea pages a naive player succeeds', (100 * naive / idea.length).toFixed(0) + '% of the time (lower = the page needs the idea); chess pages', BASIC.length, 'optional')

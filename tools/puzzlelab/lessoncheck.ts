// prints, for candidate tutorial positions: number of solving lines, and the success of naive agents
import { solve, portfolio } from '../../src/content/hardness.ts'
import { fromFen, name } from '../../src/engine/rules.ts'
const C: [string, string, number, any][] = JSON.parse(process.argv[2])
for (const [id, fen, depth, goal] of C) {
  const t = solve(fen, depth, goal), pf = portfolio(fen, depth, goal, 16, 3)
  console.log(id.padEnd(10), 'solutions', t.solutions.length, t.shorter ? '(shorter!)' : '', 'agents', JSON.stringify(pf.byAgent), t.solutions.slice(0, 4).map(s => s.join(' ')).join(' | '))
}

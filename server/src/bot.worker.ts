// The automaton thinks here, off the event loop.
import { parentPort } from 'node:worker_threads'
import { chooseWith, rng, type Skill } from '../../src/engine/ai.ts'
import type { Pos } from '../../src/engine/rules.ts'

parentPort!.on('message', (m: { id: number; pos: Pos; skill: Skill; seed: number; history: string[] }) => {
  let move = null
  try { move = chooseWith(m.pos, 'clash', m.skill, rng(m.seed), m.history) } catch (e) { console.error('bot think failed', e) }
  parentPort!.postMessage({ id: m.id, move })
})

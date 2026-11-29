// The automaton (피아놀라): when nobody else is waiting, a wound-up player takes the other chair. It is always shown as
// a machine (bot: true, a name that says so); its strength follows the rating it is given (skillFor in the engine), it
// thinks on a worker thread (the event loop keeps serving every other room) and spends its clock like a person would.
import { Worker } from 'node:worker_threads'
import { randomBytes } from 'node:crypto'
import { skillFor } from '../../src/engine/ai.ts'
import type { Move, Pos } from '../../src/engine/rules.ts'
import type { Player } from './firebase.ts'

/** Wait this long for a person before the automaton sits down (ms). */
export const BOT_AFTER_MS = Number(process.env.BOT_AFTER_MS ?? 20_000)
/** The automaton's rating stays put; this rd tells Glicko-2 its number is an estimate. */
export const BOT_RD = 150

export function makeBot(near: number): Player {
  // a little either side of the player's own rating, so the pairing is fair but not a mirror
  const rating = Math.round(Math.max(600, Math.min(2400, near + (Math.random() - .5) * 80)))
  const no = 2 + Math.floor(Math.random() * 97)
  return { uid: 'bot-' + randomBytes(6).toString('hex'), name: '피아놀라 ' + no + '호', guest: false, bot: true, rating, rd: BOT_RD, vol: .06, games: 0 }
}

let worker: Worker | null = null, seq = 0
const waiting = new Map<number, (m: Move | null) => void>()
function pool() {
  if (worker) return worker
  worker = new Worker(new URL('./bot.worker.ts', import.meta.url), { execArgv: ['--import', 'tsx'] })
  worker.on('message', (m: { id: number; move: Move | null }) => { waiting.get(m.id)?.(m.move); waiting.delete(m.id) })
  worker.on('error', e => { console.error('bot worker failed', e); for (const f of waiting.values()) f(null); waiting.clear(); worker = null })
  worker.unref()
  return worker
}
/** The automaton's move for a rating (null: no move, or the worker failed). */
export function think(pos: Pos, rating: number, history: string[]): Promise<Move | null> {
  const id = ++seq
  return new Promise(res => {
    waiting.set(id, res)
    pool().postMessage({ id, pos, skill: skillFor(rating), seed: (Math.random() * 2 ** 31) | 0, history })
  })
}

/**
 * How long a person would take: a short look at the opening, longer in the middlegame, never more than a twentieth
 * of what is left, and a little faster when the move is forced or the clock is low. Milliseconds.
 */
export function humanDelay(leftMs: number, ply: number, choices: number, rating: number) {
  if (choices <= 1) return 600 + Math.random() * 500
  const phase = ply < 8 ? .45 : ply < 40 ? 1 : .75
  const calm = 1 + Math.max(0, (rating - 1200) / 1600) // stronger players take a little longer
  const want = (1500 + Math.random() * 4500) * phase * calm
  return Math.max(500, Math.min(want, leftMs / 20))
}

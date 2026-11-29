// End-to-end: a guest with no account queues alone, the automaton sits down, both play, the guest resigns.
//   PORT=2598 BOT_AFTER_MS=3000 npm start   then   npx tsx test/guest-bot.ts http://127.0.0.1:2598
import { Client } from '../../node_modules/@colyseus/sdk/build/index.mjs'
import { START_CLASH as START, fromFen, legal, make, type Side } from '../../src/engine/rules.ts'

const url = process.argv[2] ?? 'http://127.0.0.1:2598'
const fail = (why: string) => { console.error('FAIL', why); process.exit(1) }
const client = new Client(url)
const lobby = await client.joinOrCreate('lobby', { guest: 'testguest' + Math.random().toString(36).slice(2, 10) })
const welcome: any = await new Promise(res => lobby.onMessage('welcome', res))
for (const t of ['presence', 'pong']) lobby.onMessage(t, () => {})
console.log('welcome', welcome.you)
if (!welcome.you.uid?.startsWith('g-')) fail('guest has no id')
let botAt = 0
lobby.onMessage('queue', (q: any) => { if (q.state === 'error') fail('queue ' + q.reason); if (q.botAt) botAt = q.botAt })
const t0 = Date.now()
lobby.send('queue', { tc: '5+3' })
const m: any = await new Promise(res => lobby.onMessage('matched', res))
console.log('matched after', Date.now() - t0, 'ms, as', m.color, 'vs', m.opponent, 'botAt was', botAt - t0)
if (!m.opponent.bot) fail('opponent is not the automaton')
const room = await client.consumeSeatReservation(m.reservation)
const me: Side = m.color
let pos = fromFen(START), plies = 0, botMoves = 0
const done = new Promise<any>(res => room.onMessage('end', res))
room.onMessage('sync', () => {}); room.onMessage('start', () => {}); room.onMessage('pong', () => {}); room.onMessage('draw', () => {})
const play = () => {
  if (pos.turn !== me) return
  const ms = legal(pos, 'clash'); const mv = ms[Math.floor(Math.random() * ms.length)]
  setTimeout(() => room.send('move', { from: mv.from, to: mv.to, promo: mv.promo, via: mv.via }), 300)
}
room.onMessage('moved', (x: any) => {
  const mv = legal(pos, 'clash').find(q => q.from === x.move.from && q.to === x.move.to && (q.promo ?? undefined) === (x.move.promo ?? undefined) && (q.via ?? undefined) === (x.move.via ?? undefined))
  if (!mv) fail('unknown move')
  pos = make(pos, mv!, 'clash').pos; plies++
  if (x.by !== me) { botMoves++; console.log('automaton moved', x.move.from, '->', x.move.to, 'clock', Math.round(x.clock[x.by] / 1000) + 's') }
  if (botMoves >= 4) { room.send('resign'); return }
  play()
})
room.send('hello'); play()
const end = await Promise.race([done, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 90_000))]) as any
console.log('end', end.result, end.reason, JSON.stringify(end.ratings))
if (!end.ratings) fail('no ratings')
const mine = me === 'w' ? end.ratings.w : end.ratings.b, its = me === 'w' ? end.ratings.b : end.ratings.w
if (mine.delta >= 0) fail('resigning should cost rating')
if (its.delta !== 0) fail('the automaton\'s rating should not move')
console.log('PASS', plies, 'plies')
process.exit(0)

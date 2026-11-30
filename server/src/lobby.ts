// The lobby: presence, latency and the ranked matchmaking queue.
// Players present a Firebase ID token; the server verifies it and reads the rating itself.
import { Room, matchMaker, type Client } from '@colyseus/core'
import { randomBytes } from 'node:crypto'
import { TIME_CONTROLS } from './clock.ts'
import { DEV_RANKED, playerFrom, type Player } from './firebase.ts'
import { BOT_AFTER_MS, makeBot } from './bot.ts'

export const VERSION = '1.5.0'

/** Allowed rating gap after waiting `ms` (both players must be inside each other's window). */
export const window_ = (ms: number) => (ms >= 45_000 ? Infinity : 150 + 75 * Math.floor(ms / 5_000))

interface Ticket { client: Client; player: Player; tc: string; since: number }

/** Pure pairing step (tested): returns pairs to start, oldest tickets first. */
export function pairUp<T extends { player: { uid: string | null; rating: number }; tc: string; since: number }>(queue: T[], now: number): [T, T][] {
  const left = [...queue].sort((a, b) => a.since - b.since), out: [T, T][] = []
  while (left.length) {
    const a = left.shift()!
    let best = -1, gap = Infinity
    left.forEach((b, i) => {
      if (b.tc !== a.tc || (a.player.uid && b.player.uid === a.player.uid)) return
      const d = Math.abs(a.player.rating - b.player.rating)
      if (d <= window_(now - a.since) && d <= window_(now - b.since) && d < gap) { best = i; gap = d }
    })
    if (best >= 0) out.push([a, left.splice(best, 1)[0]])
  }
  return out
}

export class LobbyRoom extends Room {
  maxClients = 1000
  autoDispose = false
  private players = new Map<string, Player>()
  private queue = new Map<string, Ticket>() // by sessionId

  async onAuth(_client: Client, options: { token?: string; dev?: string; guest?: string }) {
    return playerFrom(options?.token, options?.dev, options?.guest)
  }

  onCreate() {
    this.onMessage('ping', (client: Client, t: number) => client.send('pong', { t, server: Date.now() }))
    this.onMessage('queue', (client: Client, msg: { tc?: string }) => this.enqueue(client, String(msg?.tc ?? '')))
    this.onMessage('unqueue', (client: Client) => { this.queue.delete(client.sessionId); client.send('queue', { state: 'idle' }); this.announce() })
    this.setSimulationInterval(() => void this.matchmake(), 1000)
  }

  onJoin(client: Client, _options?: unknown, player?: Player) {
    const p = player ?? (client.auth as Player)
    this.players.set(client.sessionId, p)
    client.send('welcome', { version: VERSION, server: Date.now(), ranked: true, you: this.publicOf(p), dev: DEV_RANKED, authError: (p as Player & { authError?: string }).authError })
    this.announce()
  }

  onLeave(client: Client) {
    this.players.delete(client.sessionId); this.queue.delete(client.sessionId)
    this.announce()
  }

  private publicOf(p: Player) { return { uid: p.uid, name: p.name, guest: p.guest, bot: !!p.bot, rating: Math.round(p.rating), provisional: !p.bot && p.rd > 110, games: p.games } }

  private enqueue(client: Client, tc: string) {
    const p = this.players.get(client.sessionId)
    if (!p?.uid) return client.send('queue', { state: 'error', reason: 'login' })
    if (!TIME_CONTROLS.some(t => t.id === tc)) return client.send('queue', { state: 'error', reason: 'tc' })
    for (const [sid, t] of this.queue) if (t.player.uid === p.uid && sid !== client.sessionId) return client.send('queue', { state: 'error', reason: 'twice' })
    this.queue.set(client.sessionId, { client, player: p, tc, since: Date.now() })
    client.send('queue', { state: 'searching', tc, since: Date.now(), botAt: Date.now() + BOT_AFTER_MS })
    this.announce()
  }

  private async matchmake() {
    if (this.queue.size < 1) return
    const now = Date.now()
    // tell each waiting player how wide the search is now
    // the automaton waits longer when someone else is searching too (a person may still turn up for them)
    const others = this.queue.size - 1
    for (const t of this.queue.values()) t.client.send('queue', { state: 'searching', tc: t.tc, since: t.since, range: window_(now - t.since) === Infinity ? null : window_(now - t.since), botAt: t.since + BOT_AFTER_MS * (others > 0 ? 2 : 1), searching: others })
    for (const [a, b] of pairUp([...this.queue.values()], now)) {
      this.queue.delete(a.client.sessionId); this.queue.delete(b.client.sessionId)
      await this.openMatch(a, b)
    }
    // nobody came: the automaton takes the other chair
    for (const t of [...this.queue.values()]) {
      if (now - t.since < BOT_AFTER_MS * (others > 0 ? 2 : 1)) continue
      this.queue.delete(t.client.sessionId)
      await this.openMatch(t, null)
    }
    this.announce()
  }

  /** Opens a match for two tickets, or for one and the automaton. */
  private async openMatch(a: Ticket, b: Ticket | null) {
    const bot = b ? null : makeBot(a.player.rating)
    const aWhite = Math.random() < .5
    const white = aWhite ? a.player : (b?.player ?? bot!), black = aWhite ? (b?.player ?? bot!) : a.player
    const seats = { w: randomBytes(12).toString('hex'), b: randomBytes(12).toString('hex') }
    try {
      const room = await matchMaker.createRoom('match', { tc: a.tc, white, black, seats, bot: bot ? (aWhite ? 'b' : 'w') : undefined })
      const card = (p: Player) => this.publicOf(p)
      const send = async (t: Ticket, color: 'w' | 'b') => {
        const r = await matchMaker.reserveSeatFor(room, { seat: seats[color] }, t.player)
        t.client.send('matched', { reservation: r, seat: seats[color], color, tc: a.tc, opponent: card(color === 'w' ? black : white) })
      }
      await Promise.all([send(a, aWhite ? 'w' : 'b'), ...(b ? [send(b, aWhite ? 'b' : 'w')] : [])])
    } catch (e) {
      console.error('match creation failed', e)
      for (const t of b ? [a, b] : [a]) t.client.send('queue', { state: 'error', reason: 'server' })
    }
  }

  private announce() {
    const signed = [...this.players.values()].filter(p => p.uid && !p.guest).length
    const searching = Object.fromEntries(TIME_CONTROLS.map(t => [t.id, [...this.queue.values()].filter(q => q.tc === t.id).length]))
    this.broadcast('presence', { online: this.clients.length, signed, searching })
  }
}

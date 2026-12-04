// 운동량 (p): the currency. Earned by playing (problems solved for the first time, games won, feats, discoveries) and
// spent in the shop on boards, piece sets and their effects. Kept on this device, with a short ledger of where it came
// from. Nothing is bought with money: the only way to p is to play.
import { store } from './store'

type Listener = (p: number, delta: number, why: string) => void
const listeners = new Set<Listener>()
const read = () => Math.max(0, Math.floor(Number(store.get('v1:p') ?? 0) || 0))
export const wallet = {
  get balance() { return read() },
  add(n: number, why: string) {
    if (!(n > 0)) return
    const p = read() + Math.round(n); store.set('v1:p', String(p))
    try { const log = JSON.parse(store.get('v1:p-log') || '[]') as [number, number, string][]; log.unshift([Date.now(), Math.round(n), why]); store.set('v1:p-log', JSON.stringify(log.slice(0, 60))) } catch { /* */ }
    listeners.forEach(f => f(p, n, why))
  },
  spend(n: number, why: string) {
    const p = read(); if (n > p) return false
    store.set('v1:p', String(p - n))
    try { const log = JSON.parse(store.get('v1:p-log') || '[]') as [number, number, string][]; log.unshift([Date.now(), -n, why]); store.set('v1:p-log', JSON.stringify(log.slice(0, 60))) } catch { /* */ }
    listeners.forEach(f => f(p - n, -n, why)); return true
  },
  log(): [number, number, string][] { try { return JSON.parse(store.get('v1:p-log') || '[]') } catch { return [] } },
  on(f: Listener) { listeners.add(f); return () => { listeners.delete(f) } },
}
/** What a first solve, a win or a discovery is worth. */
export const PAY = {
  problem: (tier: number) => 10 * tier,
  work: 15,
  codex: 5,
  win: [0, 15, 30, 50, 90] as const, // by AI level
  ranked: 40,
}

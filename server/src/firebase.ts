// Firebase Admin: verifies players' ID tokens and writes ratings/matches to Firestore, bypassing client rules.
// Configure with FIREBASE_SERVICE_ACCOUNT = the service-account JSON (Render secret env var, one line).
// Without it the server still runs: tokens are not checked (everyone is a guest) and ratings live in memory
// (RANKED_DEV=1 additionally lets such guests play ranked, for local testing).
import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { NEW_PLAYER, PROVISIONAL_RD, update, type Rating } from './glicko2.ts'

function boot() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) return null
  try {
    const sa = JSON.parse(raw)
    const app = getApps()[0] ?? initializeApp({ credential: cert(sa), projectId: sa.project_id })
    return { auth: getAuth(app), db: getFirestore(app), projectId: sa.project_id as string }
  } catch (e) {
    console.error('FIREBASE_SERVICE_ACCOUNT is set but unusable:', e instanceof Error ? e.message : e)
    return null
  }
}
export const firebase = boot()
export const DEV_RANKED = !firebase && process.env.RANKED_DEV === '1'

export interface Player extends Rating { uid: string | null; name: string; guest: boolean; games: number; bot?: boolean }
/** Ratings kept in this server's memory: guests without an account (uid g-…), and everyone when Firestore is off. */
const memory = new Map<string, Rating & { games: number }>()
/** Lives only in memory (a device's guest id or the automaton), never in Firestore. */
export const ephemeral = (uid: string | null) => !uid || uid.startsWith('g-') || uid.startsWith('bot-')
/** A guest without any account: the page keeps a random id on the device, so the rating lasts while the server runs. */
const guestPlayer = (id?: unknown): Player => {
  const gid = typeof id === 'string' ? id.replace(/[^\w-]/g, '').slice(0, 32) : ''
  if (gid.length < 10) return { uid: null, name: '손님', guest: true, games: 0, ...NEW_PLAYER }
  const uid = 'g-' + gid, r = memory.get(uid) ?? { ...NEW_PLAYER, games: 0 }
  return { uid, name: '손님 ' + gid.slice(-4).toUpperCase(), guest: true, ...r }
}

/** Why the last token was not accepted, or a Firestore failure (shown on /healthz and sent to that client). */
export const diag = { firestore: 'unchecked' as string, lastAuthError: '' as string, at: 0 }
/** One read at start-up: a broken service-account key fails here (token checks alone would still pass). */
export async function selfCheck() {
  if (!firebase) { diag.firestore = 'off'; return }
  try { await firebase.db.collection('users').limit(1).get(); diag.firestore = 'ok' }
  catch (e) { diag.firestore = 'error: ' + errText(e); console.error('Firestore self-check failed:', e) }
}
const errText = (e: unknown) => { const x = e as { code?: string; message?: string }; return (x.code ? x.code + ' ' : '') + String(x.message ?? e).slice(0, 160) }

/** Turns a client's ID token into a player. Missing/invalid token → anonymous guest (never throws).
 *  A verified token whose profile cannot be read still plays (with a new rating) instead of silently becoming a guest. */
export async function playerFrom(token: unknown, devName?: string, guestId?: unknown): Promise<Player & { authError?: string }> {
  if (!firebase) {
    if (!DEV_RANKED || typeof devName !== 'string' || !devName) return guestPlayer(guestId)
    const uid = 'dev-' + devName.replace(/[^\w가-힣]/g, '').slice(0, 12), r = memory.get(uid) ?? { ...NEW_PLAYER, games: 0 }
    return { uid, name: devName.slice(0, 16), guest: false, ...r }
  }
  if (typeof token !== 'string' || !token) return guestPlayer(guestId)
  let t: Awaited<ReturnType<typeof firebase.auth.verifyIdToken>>
  try { t = await firebase.auth.verifyIdToken(token) }
  catch (e) {
    const why = 'token: ' + errText(e); diag.lastAuthError = why; diag.at = Date.now(); console.error('verifyIdToken failed:', e)
    return { ...guestPlayer(guestId), authError: why }
  }
  const base = { uid: t.uid, guest: t.firebase.sign_in_provider === 'anonymous' }
  try {
    const d = (await firebase.db.doc('users/' + t.uid).get()).data() ?? {}
    return { ...base, name: (d.name as string | undefined) ?? '이름 없음', rating: d.rating ?? NEW_PLAYER.rating, rd: d.rd ?? NEW_PLAYER.rd, vol: d.vol ?? NEW_PLAYER.vol, games: d.games ?? 0 }
  } catch (e) {
    const why = 'profile: ' + errText(e); diag.lastAuthError = why; diag.at = Date.now(); console.error('profile read failed for', t.uid, e)
    return { ...base, name: '이름 없음', ...NEW_PLAYER, games: 0, authError: why }
  }
}

export type Result = '1-0' | '0-1' | '1/2-1/2'
export interface MatchRecord {
  id: string; tc: string; result: Result; reason: string; moves: string[]; startedAt: number; endedAt: number
  white: Player; black: Player
}
export interface RatingChange { before: number; after: number; delta: number; provisional: boolean }

/** Applies a finished game: Glicko-2 for both, the match record, per-player tallies. Atomic in Firestore. */
export async function recordGame(m: MatchRecord): Promise<{ w: RatingChange; b: RatingChange }> {
  const sw = m.result === '1-0' ? 1 : m.result === '0-1' ? 0 : .5
  const compute = (me: Rating, opp: Rating, score: number) => update(me, [{ opp, score }])
  const change = (a: Rating, b: Rating): RatingChange => ({ before: Math.round(a.rating), after: Math.round(b.rating), delta: Math.round(b.rating) - Math.round(a.rating), provisional: b.rd > PROVISIONAL_RD })
  const tally = (score: number) => ({ wins: score === 1 ? 1 : 0, losses: score === 0 ? 1 : 0, draws: score === .5 ? 1 : 0 })

  // where each side's rating lives: Firestore for accounts, this server's memory for guests without one, nowhere for
  // the automaton (its rating is the strength it was wound to)
  const kept = (p: Player) => !!firebase && !ephemeral(p.uid)
  const fromMemory = (p: Player): Rating => (p.bot ? p : memory.get(p.uid ?? '') ?? p)
  const remember = (p: Player, n: Rating) => { if (!p.bot && p.uid && !kept(p)) memory.set(p.uid, { rating: n.rating, rd: n.rd, vol: n.vol, games: (memory.get(p.uid)?.games ?? p.games ?? 0) + 1 }) }
  const settle = (rw: Rating, rb: Rating) => {
    const nw = m.white.bot ? rw : compute(rw, rb, sw), nb = m.black.bot ? rb : compute(rb, rw, 1 - sw)
    const res = { w: change(rw, nw), b: change(rb, nb) }
    if (m.white.bot) res.w.provisional = false
    if (m.black.bot) res.b.provisional = false
    return { nw, nb, res }
  }

  if (!kept(m.white) && !kept(m.black)) {
    const { nw, nb, res } = settle(fromMemory(m.white), fromMemory(m.black))
    remember(m.white, nw); remember(m.black, nb)
    return res
  }

  const db = firebase!.db, refOf = (p: Player) => (kept(p) ? db.doc('users/' + p.uid) : null)
  const wRef = refOf(m.white), bRef = refOf(m.black)
  return db.runTransaction(async tx => {
    const [ws, bs] = await Promise.all([wRef ? tx.get(wRef) : null, bRef ? tx.get(bRef) : null])
    const cur = (d: FirebaseFirestore.DocumentData | undefined): Rating => ({ rating: d?.rating ?? NEW_PLAYER.rating, rd: d?.rd ?? NEW_PLAYER.rd, vol: d?.vol ?? NEW_PLAYER.vol })
    const rw = ws ? cur(ws.data()) : fromMemory(m.white), rb = bs ? cur(bs.data()) : fromMemory(m.black)
    const { nw, nb, res } = settle(rw, rb)
    const write = (ref: FirebaseFirestore.DocumentReference | null, p: Player, n: Rating, score: number) => {
      if (!ref) { remember(p, n); return }
      const t = tally(score)
      tx.set(ref, {
        rating: n.rating, rd: n.rd, vol: n.vol, guest: p.guest, games: FieldValue.increment(1),
        wins: FieldValue.increment(t.wins), losses: FieldValue.increment(t.losses), draws: FieldValue.increment(t.draws),
        lastGame: FieldValue.serverTimestamp(),
      }, { merge: true })
    }
    write(wRef, m.white, nw, sw); write(bRef, m.black, nb, 1 - sw)
    const side = (p: Player, c: RatingChange) => ({ uid: p.uid, name: p.name, guest: p.guest, bot: !!p.bot, before: c.before, after: c.after })
    tx.set(db.doc('matches/' + m.id), {
      tc: m.tc, result: m.result, reason: m.reason, moves: m.moves, plies: m.moves.length,
      white: side(m.white, res.w), black: side(m.black, res.b), players: [m.white.uid, m.black.uid].filter(u => u && !ephemeral(u)),
      startedAt: new Date(m.startedAt), endedAt: new Date(m.endedAt),
    })
    return res
  })
}

/** Aborted games leave a short record (no rating change) so abuse can be spotted later. */
export async function recordAbort(m: Omit<MatchRecord, 'result'>) {
  if (!firebase || (ephemeral(m.white.uid) && ephemeral(m.black.uid))) return
  await firebase.db.doc('matches/' + m.id).set({
    tc: m.tc, result: 'aborted', reason: m.reason, moves: m.moves, plies: m.moves.length,
    white: { uid: m.white.uid, name: m.white.name }, black: { uid: m.black.uid, name: m.black.name }, players: [m.white.uid, m.black.uid],
    startedAt: new Date(m.startedAt), endedAt: new Date(m.endedAt),
  }).catch(() => {})
}

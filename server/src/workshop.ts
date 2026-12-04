// 문제 공방 (the workshop): players' problems. The server is the only writer: it checks the author, the three-work
// limit and the work itself (the same solver as the book, src/content/works.ts), grants C+, and keeps the statistics.
// Firestore when configured (collection `works`, solutions in `works/{id}/private/solution`), memory otherwise (local).
//   GET    /works                 the published works (no solutions), newest first, at most 500
//   GET    /works/me              (auth) my works, and whether I may mark works (ADMIN_UIDS)
//   POST   /works                 (auth, Google) publish a draft that passed its clear check
//   DELETE /works/:id             (auth, author) take it down
//   POST   /works/:id/solve       {moves, guest?} a solve is checked again before it counts; once per player
//   POST   /works/:id/try         a failed attempt (counts towards the measured difficulty)
//   POST   /works/:id/like        (auth) once per player
//   POST   /works/:id/report      (auth) three reports hide a work until the developer looks
//   POST   /works/:id/mark        (admin) {mark: 'prize' | 'commend' | null}
import express from 'express'
import type { Application, Request, Response } from 'express'
import { firebase } from './firebase.ts'
import { LIMITS, problems, solves, verify, type Mark, type Work, type WorkDraft } from '../../src/content/works.ts'

const ADMIN = (process.env.ADMIN_UIDS ?? '').split(',').map(s => s.trim()).filter(Boolean)
interface Stored extends Work { solution: string[]; reports: string[]; solvers: string[]; likers: string[]; hidden?: boolean }
const memory = new Map<string, Stored>()

async function who(req: Request): Promise<{ uid: string; name: string; google: boolean } | null> {
  const h = req.headers.authorization ?? '', token = h.startsWith('Bearer ') ? h.slice(7) : ''
  if (!firebase) { // local development: "Authorization: Dev <name>" names you (never accepted when Firebase is configured)
    const dev = h.startsWith('Dev ') ? decodeURIComponent(h.slice(4)) : ''; return dev ? { uid: 'dev-' + dev.slice(0, 16), name: dev.slice(0, 16), google: true } : null
  }
  if (!token) return null
  try {
    const t = await firebase.auth.verifyIdToken(token)
    const d = (await firebase.db.doc('users/' + t.uid).get()).data() ?? {}
    return { uid: t.uid, name: (d.name as string | undefined) ?? '이름 없음', google: t.firebase.sign_in_provider !== 'anonymous' }
  } catch { return null }
}
const pub = (w: Stored): Work => { const { solution: _s, reports: _r, solvers: _v, likers: _l, hidden: _h, ...rest } = w; return rest }

// ── storage ──
const store = {
  async all(): Promise<Stored[]> {
    if (!firebase) return [...memory.values()]
    const q = await firebase.db.collection('works').orderBy('createdAt', 'desc').limit(500).get()
    return q.docs.map(d => ({ ...(d.data() as Stored), id: d.id }))
  },
  async get(id: string): Promise<Stored | null> {
    if (!firebase) return memory.get(id) ?? null
    const d = await firebase.db.doc('works/' + id).get(); if (!d.exists) return null
    const sol = await firebase.db.doc('works/' + id + '/private/solution').get()
    return { ...(d.data() as Stored), id, solution: (sol.data()?.moves as string[] | undefined) ?? [] }
  },
  async put(w: Stored) {
    if (!firebase) { memory.set(w.id, w); return }
    const { solution, ...rest } = w
    await firebase.db.doc('works/' + w.id).set(rest)
    await firebase.db.doc('works/' + w.id + '/private/solution').set({ moves: solution })
  },
  async patch(id: string, f: (w: Stored) => void) {
    if (!firebase) { const w = memory.get(id); if (w) f(w); return w ?? null }
    const ref = firebase.db.doc('works/' + id)
    return firebase.db.runTransaction(async tx => {
      const d = await tx.get(ref); if (!d.exists) return null
      const w = { ...(d.data() as Stored), id, solution: [] }; f(w)
      const { solution: _s, ...rest } = w; tx.set(ref, rest); return w
    })
  },
  async remove(id: string) {
    if (!firebase) { memory.delete(id); return }
    await firebase.db.doc('works/' + id + '/private/solution').delete().catch(() => {})
    await firebase.db.doc('works/' + id).delete()
  },
}
const clean = (s: unknown, n: number) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n) : '')

export function workshop(app: Application) {
  app.use('/works', express.json({ limit: '160kb' }))
  const fail = (res: Response, code: number, why: string) => res.status(code).json({ ok: false, why })

  app.get('/works', async (_req, res) => {
    try { res.setHeader('Cache-Control', 'no-store'); res.json({ ok: true, works: (await store.all()).filter(w => !w.hidden).map(pub) }) }
    catch (e) { fail(res, 500, '목록을 읽지 못했습니다: ' + String((e as Error).message ?? e).slice(0, 120)) }
  })
  app.get('/works/me', async (req, res) => {
    const u = await who(req); if (!u) return fail(res, 401, '로그인이 필요합니다')
    res.json({ ok: true, admin: ADMIN.includes(u.uid), works: (await store.all()).filter(w => w.author === u.uid).map(pub) })
  })
  app.post('/works', async (req, res) => {
    const u = await who(req)
    if (!u || !u.google) return fail(res, 401, 'Google 계정으로 로그인해야 올릴 수 있습니다')
    const b = req.body as Partial<WorkDraft>
    const d: WorkDraft = { name: clean(b.name, LIMITS.name[1]), desc: clean(b.desc, LIMITS.desc), stars: Math.round(Number(b.stars)), rule: b.rule === 'classic' ? 'classic' : 'clash',
      fen: clean(b.fen, 120), goal: b.goal as WorkDraft['goal'], depth: Math.round(Number(b.depth)), solution: Array.isArray(b.solution) ? b.solution.map(x => clean(x, 8)).slice(0, 3) : [],
      thumb: typeof b.thumb === 'string' && b.thumb.startsWith('data:image/') && b.thumb.length < LIMITS.thumb * 1.4 ? b.thumb : undefined }
    const bad = problems(d); if (bad.length) return fail(res, 400, bad[0])
    if (!solves(d, d.solution)) return fail(res, 400, '만든 사람의 해답이 문제를 풀지 못합니다. 시험 풀이를 다시 하세요')
    const mine = (await store.all()).filter(w => w.author === u.uid)
    if (mine.length >= LIMITS.works) return fail(res, 409, '게시 중인 작품은 세 편까지입니다. 하나를 내리면 자리가 납니다')
    const v = verify(d, 10_000)
    const w: Stored = { ...d, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), author: u.uid, authorName: u.name, createdAt: Date.now(),
      marks: v.cplus ? ['C+'] : [], solutions: v.unknown ? 0 : v.solutions, stats: { plays: 0, solves: 0, tries: 0, likes: 0 }, reports: [], solvers: [], likers: [] }
    await store.put(w)
    res.json({ ok: true, work: pub(w), verdict: v.unknown ? '검사 시간이 모자라 C+는 보류했습니다' : v.cplus ? '해답이 하나뿐입니다. C+' : '해답이 ' + v.solutions + '가지입니다' + (v.shorter ? ' (더 짧은 해답도 있습니다)' : '') })
  })
  app.delete('/works/:id', async (req, res) => {
    const u = await who(req); if (!u) return fail(res, 401, '로그인이 필요합니다')
    const w = await store.get(String(req.params.id)); if (!w) return fail(res, 404, '없는 작품입니다')
    if (w.author !== u.uid && !ADMIN.includes(u.uid)) return fail(res, 403, '내 작품만 내릴 수 있습니다')
    await store.remove(w.id); res.json({ ok: true })
  })
  app.post('/works/:id/solve', async (req, res) => {
    const w = await store.get(String(req.params.id)); if (!w) return fail(res, 404, '없는 작품입니다')
    const moves = Array.isArray(req.body?.moves) ? (req.body.moves as unknown[]).map(x => clean(x, 8)) : []
    if (!solves(w, moves)) return fail(res, 400, '이 수순은 풀이가 아닙니다')
    const u = await who(req), id = u?.uid ?? 'g-' + clean(req.body?.guest, 32)
    const after = await store.patch(w.id, x => { x.stats.tries++; if (!x.solvers.includes(id)) { x.solvers.push(id); x.stats.solves++ } })
    res.json({ ok: true, stats: after?.stats })
  })
  app.post('/works/:id/try', async (req, res) => {
    const after = await store.patch(String(req.params.id), x => { x.stats.tries++; if (req.body?.first) x.stats.plays++ })
    if (!after) return fail(res, 404, '없는 작품입니다')
    res.json({ ok: true, stats: after.stats })
  })
  app.post('/works/:id/like', async (req, res) => {
    const u = await who(req); if (!u) return fail(res, 401, '로그인이 필요합니다')
    const after = await store.patch(String(req.params.id), x => { if (!x.likers.includes(u.uid)) { x.likers.push(u.uid); x.stats.likes++ } })
    if (!after) return fail(res, 404, '없는 작품입니다')
    res.json({ ok: true, stats: after.stats })
  })
  app.post('/works/:id/report', async (req, res) => {
    const u = await who(req); if (!u) return fail(res, 401, '로그인이 필요합니다')
    const after = await store.patch(String(req.params.id), x => { if (!x.reports.includes(u.uid)) x.reports.push(u.uid); if (x.reports.length >= 3) x.hidden = true })
    if (!after) return fail(res, 404, '없는 작품입니다')
    console.warn('work reported', after.id, after.reports.length)
    res.json({ ok: true })
  })
  app.post('/works/:id/mark', async (req, res) => {
    const u = await who(req); if (!u || !ADMIN.includes(u.uid)) return fail(res, 403, '개발자만 마크를 줄 수 있습니다')
    const m = req.body?.mark as Mark | null
    if (m !== null && m !== 'prize' && m !== 'commend') return fail(res, 400, '마크가 맞지 않습니다')
    const after = await store.patch(String(req.params.id), x => { x.marks = [...x.marks.filter(k => k === 'C+'), ...(m ? [m] : [])]; x.hidden = false; x.reports = [] })
    if (!after) return fail(res, 404, '없는 작품입니다')
    res.json({ ok: true, work: pub(after) })
  })
}

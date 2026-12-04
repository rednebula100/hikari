// Anonymous problem-book statistics, so that the difficulty model (src/content/hardness.ts) can be checked against
// real players: per problem, how many attempts ended in a solve and how many in a failure. No account, no device id:
// two counters a problem. Firestore `bookStats/{book}-{id}` when configured, memory otherwise.
//   POST /book/:book/:id   body "1" (solved) or "0" (failed), sent as text/plain (no preflight)
//   GET  /book/:book       every problem's counters
import express from 'express'
import type { Application } from 'express'
import { FieldValue } from 'firebase-admin/firestore'
import { firebase } from './firebase.ts'

const memory = new Map<string, { solved: number; failed: number }>()
export function bookStats(app: Application) {
  app.post('/book/:book/:id', express.text({ limit: '1kb' }), async (req, res) => {
    const book = String(req.params.book).replace(/[^\w.]/g, '').slice(0, 8), id = Math.floor(Number(req.params.id))
    if (!book || !(id >= 1 && id <= 200)) { res.status(400).end(); return }
    const solved = String(req.body).trim() === '1', key = book + '-' + id
    try {
      if (firebase) await firebase.db.doc('bookStats/' + key).set({ book, id, [solved ? 'solved' : 'failed']: FieldValue.increment(1) }, { merge: true })
      else { const r = memory.get(key) ?? { solved: 0, failed: 0 }; r[solved ? 'solved' : 'failed']++; memory.set(key, r) }
      res.status(204).end()
    } catch { res.status(500).end() }
  })
  app.get('/book/:book', async (req, res) => {
    const book = String(req.params.book).replace(/[^\w.]/g, '').slice(0, 8)
    try {
      const rows = firebase ? (await firebase.db.collection('bookStats').where('book', '==', book).get()).docs.map(d => d.data())
        : [...memory].filter(([k]) => k.startsWith(book + '-')).map(([k, v]) => ({ id: Number(k.split('-')[1]), ...v }))
      res.setHeader('Cache-Control', 'no-store'); res.json({ ok: true, rows })
    } catch (e) { res.status(500).json({ ok: false, why: String((e as Error).message ?? e).slice(0, 120) }) }
  })
}

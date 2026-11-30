// The workshop's client: the server's /works routes (server/src/workshop.ts). Reads are open; writes carry the
// player's ID token. Without a server (a local build with no VITE_SERVER_URL) every call says so plainly.
import { SERVER_URL, configured, guestId } from './net'
import { idToken } from './account'
import type { Mark, Work, WorkDraft } from '../content/works'

export interface Reply<T> { ok: boolean; why?: string; data?: T }
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<Reply<T>> {
  if (!configured()) return { ok: false, why: '서버가 설정되지 않았습니다' }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const t = await idToken().catch(() => null); if (t) headers.Authorization = 'Bearer ' + t
  if (import.meta.env.DEV && !t) { const d = sessionStorage.getItem('devname') ?? '개발'; headers.Authorization = 'Dev ' + encodeURIComponent(d) } // a local server without Firebase
  try {
    const r = await fetch(SERVER_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' })
    const j = await r.json().catch(() => ({ ok: false, why: '서버 응답을 읽지 못했습니다 (' + r.status + ')' }))
    return j.ok ? { ok: true, data: j as T } : { ok: false, why: j.why ?? '실패했습니다 (' + r.status + ')' }
  } catch { return { ok: false, why: '서버에 닿지 못했습니다. 무료 서버가 잠들어 있으면 깨우는 데 1분쯤 걸립니다' } }
}
export const worksApi = {
  list: () => call<{ works: Work[] }>('/works'),
  mine: () => call<{ works: Work[]; admin: boolean }>('/works/me'),
  publish: (d: WorkDraft) => call<{ work: Work; verdict: string }>('/works', 'POST', d),
  remove: (id: string) => call<object>('/works/' + id, 'DELETE'),
  solve: (id: string, moves: string[]) => call<{ stats: Work['stats'] }>('/works/' + id + '/solve', 'POST', { moves, guest: guestId() }),
  tried: (id: string, first: boolean) => call<{ stats: Work['stats'] }>('/works/' + id + '/try', 'POST', { first }),
  like: (id: string) => call<{ stats: Work['stats'] }>('/works/' + id + '/like', 'POST', {}),
  report: (id: string) => call<object>('/works/' + id + '/report', 'POST', {}),
  mark: (id: string, mark: Mark | null) => call<{ work: Work }>('/works/' + id + '/mark', 'POST', { mark }),
}

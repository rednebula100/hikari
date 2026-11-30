// Feats (업적): small things found by playing with the game rather than in it. Kept on this device.
import { store } from './store'

export const FEATS = [
  { id: 'alchemist', name: '크레딧 연금술사', desc: '크레딧의 모든 줄을 열 바퀴씩 돌려 불태웠다' },
  { id: 'ten', name: '열 바퀴', desc: '타이틀의 衝을 열 바퀴 돌렸다' },
  { id: 'ending', name: '마지막 수 이후', desc: '엔딩을 끝까지 보았다' },
] as const
export type FeatId = typeof FEATS[number]['id']

const read = (): Record<string, number> => { try { return JSON.parse(store.get('v1:feats') || '{}') } catch { return {} } }
export const feats = {
  has(id: FeatId) { return !!read()[id] },
  list() { const r = read(); return FEATS.filter(f => r[f.id]) },
  /** Record a feat; true the first time. */
  earn(id: FeatId) { const r = read(); if (r[id]) return false; r[id] = Date.now(); store.set('v1:feats', JSON.stringify(r)); return true },
}

// 업적 (feats): moments worth remembering, each one a thing the player did with the rules, not a counter that fills
// by itself. Every feat pays 운동량 (p, the currency of the shop, see wallet.ts). Secret ones show as ??? until found.
import { store } from './store'
import { wallet } from './wallet'

export interface Feat { id: string; group: '대국' | '물리' | '문제' | '공방' | '노트' | '수집' | '비밀'; name: string; desc: string; reward: number; secret?: boolean }
export const FEATS: Feat[] = [
  // 대국: winning, and how
  { id: 'win1', group: '대국', name: '첫 승리', desc: '쉬움 이상의 AI를 처음 이겼다', reward: 30 },
  { id: 'win2', group: '대국', name: '보통의 벽', desc: '보통 AI를 이겼다', reward: 60 },
  { id: 'win3', group: '대국', name: '어려움을 넘어', desc: '어려움 AI를 이겼다', reward: 120 },
  { id: 'win4', group: '대국', name: '기계를 이긴 손', desc: '매우 어려움 AI를 이겼다', reward: 400 },
  { id: 'flawless', group: '대국', name: '무결', desc: '기물을 하나도 잃지 않고 AI를 이겼다', reward: 150 },
  { id: 'cornered', group: '대국', name: '궁지', desc: '상대의 모든 수가 킹을 떨어뜨리게 만들어 이겼다', reward: 80 },
  { id: 'lastring', group: '대국', name: '마지막 고리', desc: '58수 붕괴 뒤에 이겼다', reward: 100 },
  { id: 'light', group: '대국', name: '지연된 빛', desc: '光 모드에서 이겼다', reward: 80 },
  { id: 'flick', group: '대국', name: '손끝', desc: '彈 알까기에서 이겼다', reward: 50 },
  { id: 'ranked', group: '대국', name: '무대 위에서', desc: '랭킹전에서 이겼다', reward: 80 },
  // 물리: the rules of 衝 used on purpose
  { id: 'cradle', group: '물리', name: '뉴턴의 요람', desc: '세 번 이상 이어진 충돌 끝에 상대 기물을 떨어뜨렸다', reward: 40 },
  { id: 'cushion', group: '물리', name: '쿠션 샷', desc: '비숍의 쿠션으로 상대 기물을 떨어뜨렸다', reward: 40 },
  { id: 'stompshock', group: '물리', name: '한 번의 착지', desc: '나이트가 한 번 내려앉아 두 기물을 떨어뜨렸다', reward: 60 },
  { id: 'breach', group: '물리', name: '성벽 파괴자', desc: '한 방에 성벽을 무너뜨렸다', reward: 40 },
  { id: 'saved', group: '물리', name: '성벽이 지켰다', desc: '떨어질 뻔한 내 킹을 성벽이 받아 냈다', reward: 40 },
  { id: 'gamma', group: '물리', name: '빛에 가까이', desc: '로렌츠 인자 γ가 2를 넘는 충돌을 일으켰다', reward: 50 },
  // 문제
  { id: 'star5', group: '문제', name: '공방의 열쇠', desc: '★5 단계를 마쳤다. 문제 공방이 열린다', reward: 150 },
  { id: 'star10', group: '문제', name: '마지막 별', desc: '★10 문제를 풀었다', reward: 300 },
  { id: 'oneshot', group: '문제', name: '一發', desc: '★7 이상의 문제를 첫 시도에 풀었다', reward: 100 },
  { id: 'blind3', group: '문제', name: '눈 감고 세 수', desc: '세 수짜리 문제를 풀었다', reward: 80 },
  // 공방
  { id: 'composer', group: '공방', name: '작곡가', desc: '문제 공방에 첫 작품을 올렸다', reward: 80 },
  { id: 'cplus', group: '공방', name: 'C+', desc: '해답이 하나뿐인 작품을 올렸다', reward: 120 },
  { id: 'reader', group: '공방', name: '열람실의 단골', desc: '다른 사람의 작품 열 편을 풀었다', reward: 100 },
  // 노트
  { id: 'notebook', group: '노트', name: '실험 노트', desc: '衝의 실험을 모두 해냈다', reward: 60 },
  { id: 'foresight', group: '노트', name: '예언', desc: '분필 없이 예측한 첫 시도가 맞았다', reward: 30 },
  { id: 'graduate', group: '노트', name: '졸업', desc: '실험 노트의 마지막 장을 넘겼다', reward: 50 },
  // 수집
  { id: 'records', group: '수집', name: '청음실의 주인', desc: '음반 열네 장을 모두 모았다', reward: 150 },
  { id: 'codex', group: '수집', name: '도감 완성', desc: '현상 도감을 모두 채웠다', reward: 250 },
  { id: 'collector', group: '수집', name: '진열장', desc: '상점의 물건 다섯 가지를 가졌다', reward: 100 },
  // 비밀
  { id: 'ten', group: '비밀', name: '열 바퀴', desc: '타이틀의 衝을 열 바퀴 돌렸다', reward: 20, secret: true },
  { id: 'ending', group: '비밀', name: '마지막 수 이후', desc: '엔딩을 끝까지 보았다', reward: 200, secret: true },
  { id: 'alchemist', group: '비밀', name: '크레딧 연금술사', desc: '엔딩 크레딧의 모든 줄을 불태웠다', reward: 300, secret: true },
  { id: 'dark', group: '비밀', name: '어둠 속의 수', desc: '전등을 끈 채로 대국을 이겼다', reward: 60, secret: true },
  { id: 'scratch', group: '비밀', name: '손으로 듣는 음악', desc: '돌아가는 음반을 손으로 붙잡아 긁었다', reward: 30, secret: true },
  { id: 'legacy', group: '비밀', name: '옛 문제집', desc: '바뀌기 전의 문제집을 풀던 사람', reward: 0, secret: true },
]
export type FeatId = string

const read = (): Record<string, number> => { try { return JSON.parse(store.get('v1:feats') || '{}') } catch { return {} } }
export const feats = {
  has(id: FeatId) { return !!read()[id] },
  list() { const r = read(); return FEATS.filter(f => r[f.id]) },
  when(id: FeatId) { return read()[id] },
  /** Record a feat and pay its reward; true the first time. */
  earn(id: FeatId) {
    const r = read(); if (r[id]) return false
    const f = FEATS.find(x => x.id === id); if (!f) return false
    r[id] = Date.now(); store.set('v1:feats', JSON.stringify(r))
    if (f.reward) wallet.add(f.reward, '업적 ' + f.name)
    return true
  },
}

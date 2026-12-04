// The shop's catalogue. The everyday sets and boards are free, as they always were; the shop sells rarer things that
// do more than look different: each legendary item has its own entrance, its own way of falling apart and, for boards,
// its own walls (src/render/skins.ts). Prices are in 운동량 (p), earned only by playing (src/ui/wallet.ts).
export type Tier = '일반' | '희귀' | '전설'
export interface Item { id: string; kind: 'pieces' | 'board'; style: string; name: string; tier: Tier; price: number; desc: string; effect?: string }
export const CATALOG: Item[] = [
  { id: 'p-abg', kind: 'pieces', style: 'abg', name: 'A Beautiful Game', tier: '일반', price: 0, desc: '처음부터 함께한 세트.' },
  { id: 'p-glass', kind: 'pieces', style: 'glass', name: '유리', tier: '일반', price: 0, desc: '빛이 지나가는 기물.' },
  { id: 'p-brass', kind: 'pieces', style: 'brass', name: '황동과 흑단', tier: '일반', price: 0, desc: '실험실의 황동 자와 같은 금속.' },
  { id: 'p-porcelain', kind: 'pieces', style: 'porcelain', name: '백자와 흑유', tier: '일반', price: 0, desc: '유약을 두 번 입힌 도자기.' },
  { id: 'p-nacre', kind: 'pieces', style: 'nacre', name: '자개', tier: '희귀', price: 800, desc: '보는 각도마다 무지개가 흐르는 진주층.', effect: '등장: 진주빛 고리가 퍼지며 떠오름. 낙하: 진주 가루' },
  { id: 'p-ember', kind: 'pieces', style: 'ember', name: '불씨', tier: '희귀', price: 1000, desc: '갈라진 틈으로 불이 숨 쉬는 흑요석.', effect: '등장: 내려앉으며 불티. 낙하: 위로 오르는 불씨' },
  { id: 'p-mercury', kind: 'pieces', style: 'mercury', name: '수은', tier: '전설', price: 1800, desc: '형태를 기억하는 액체 금속.', effect: '등장: 은빛 웅덩이에서 솟아오름. 낙하: 무거운 방울로 흘러내림' },
  { id: 'p-nebula', kind: 'pieces', style: 'nebula', name: '성운', tier: '전설', price: 2400, desc: '유리 속에서 은하가 천천히 돈다.', effect: '등장: 별가루가 모여 기물이 됨. 낙하: 나선으로 흩어지는 별가루, 보랏빛 충돌' },
  { id: 'b-marble', kind: 'board', style: 'marble', name: '대리석', tier: '일반', price: 0, desc: '원본 보드.' },
  { id: 'b-wood', kind: 'board', style: 'wood', name: '원목', tier: '일반', price: 0, desc: '나뭇결이 보이는 보드.' },
  { id: 'b-obsidian', kind: 'board', style: 'obsidian', name: '흑요석과 금', tier: '일반', price: 0, desc: '거울 같은 검정과 금.' },
  { id: 'b-jade', kind: 'board', style: 'jade', name: '비취와 상아', tier: '일반', price: 0, desc: '옥과 상아.' },
  { id: 'b-glacier', kind: 'board', style: 'glacier', name: '빙하', tier: '희귀', price: 900, desc: '빛이 스미는 얼음 칸.', effect: '성벽: 얼음 벽이 솟는다' },
  { id: 'b-clockwork', kind: 'board', style: 'clockwork', name: '태엽', tier: '전설', price: 1600, desc: '어두운 칸마다 톱니가 새겨진 황동과 강철.', effect: '성벽: 돌아가는 톱니바퀴가 감겨 올라온다' },
  { id: 'b-observatory', kind: 'board', style: 'observatory', name: '천문대', tier: '전설', price: 2200, desc: '청금석 위의 별자리 지도.', effect: '성벽: 금빛 빛의 장막이 솟는다' },
]

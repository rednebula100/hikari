// The shop's catalogue (v1.8). Five kinds of things: 기물 (pieces), 타일 (the squares), 프레임 (the border, its walls
// and coordinates), 이펙트 (how pieces arrive, what a collision throws off, how a fallen piece goes: three slots, sold
// apart) and 컬렉션 (sets of the above that belong together, cheaper together). The everyday things are free; the
// rest is bought with 운동량 (p), earned only by playing (src/ui/wallet.ts).
//
// Tiers, after Identity V's accessory tiers (B: looks only, A: looks with life, S: the most): 일반 is free, 희귀 has a
// look of its own, 전설 has a look that lives (an interior, an aura, walls of its own).
export type Tier = '일반' | '희귀' | '전설'
export type Slot = 'pieces' | 'board' | 'frame' | 'enter' | 'hit' | 'fall'
export interface Item { id: string; slot: Slot; style: string; name: string; tier: Tier; price: number; line: string; set?: string }
export interface Bundle { id: string; name: string; items: string[]; line: string }
export const SLOT_NAME: Record<Slot, string> = { pieces: '기물', board: '타일', frame: '프레임', enter: '등장', hit: '충돌', fall: '낙하' }

export const CATALOG: Item[] = [
  // ── 기물 ──
  { id: 'p-abg', slot: 'pieces', style: 'abg', name: 'A Beautiful Game', tier: '일반', price: 0, line: '처음부터 함께한 세트' },
  { id: 'p-glass', slot: 'pieces', style: 'glass', name: '유리', tier: '일반', price: 0, line: '빛이 지나가는 기물' },
  { id: 'p-brass', slot: 'pieces', style: 'brass', name: '황동과 흑단', tier: '일반', price: 0, line: '실험실의 황동 자와 같은 금속' },
  { id: 'p-porcelain', slot: 'pieces', style: 'porcelain', name: '백자와 천목', tier: '일반', price: 0, line: '얇은 곳에서 녹빛으로 터지는 검은 유약' },
  { id: 'p-royal', slot: 'pieces', style: 'royal', name: '왕립학회', tier: '희귀', price: 700, line: '회양목과 자단에 눈금 새긴 황동 띠', set: 'c-clockwork' },
  { id: 'p-fossil', slot: 'pieces', style: 'fossil', name: '화석', tier: '희귀', price: 800, line: '돌 속에 잠든 암모나이트, 흑은 황철석', },
  { id: 'p-classic', slot: 'pieces', style: 'classic', name: '고전 대리석', tier: '희귀', price: 900, line: '오래 쓴 대리석 세트, 다른 모양' },
  { id: 'p-mercury', slot: 'pieces', style: 'mercury', name: '수은', tier: '희귀', price: 900, line: '표면을 타고 오르는 잔물결', set: 'c-alchemy' },
  { id: 'p-ornament', slot: 'pieces', style: 'ornament', name: '성탄 장식', tier: '전설', price: 1200, line: '얼룩진 은 유리와 금띠, 내리는 눈', set: 'c-noel' },
  { id: 'p-kintsugi', slot: 'pieces', style: 'kintsugi', name: '금계', tier: '전설', price: 1400, line: '깨진 자리를 금으로 이은 도자기' },
  { id: 'p-moon', slot: 'pieces', style: 'moon', name: '월광', tier: '전설', price: 1500, line: '월장석의 떠다니는 푸른빛, 흑은 래브라도라이트', set: 'c-glacier' },
  { id: 'p-ember', slot: 'pieces', style: 'ember', name: '불씨', tier: '전설', price: 1600, line: '현무암 틈으로 흐르는 용암, 오르는 불티' },
  { id: 'p-prism', slot: 'pieces', style: 'prism', name: '분광', tier: '전설', price: 1800, line: '빛을 무지개로 가르는 수정' },
  { id: 'p-ferro', slot: 'pieces', style: 'ferro', name: '자성유체', tier: '전설', price: 2000, line: '자기장에 솟았다 가라앉는 가시' },
  { id: 'p-eclipse', slot: 'pieces', style: 'eclipse', name: '일식', tier: '전설', price: 2200, line: '가장자리가 코로나로 타는 검은 유리, 도는 위성', set: 'c-deepspace' },
  { id: 'p-nebula', slot: 'pieces', style: 'nebula', name: '성운', tier: '전설', price: 2400, line: '유리 속을 천천히 흐르는 은하', set: 'c-observatory' },
  // ── 타일 ──
  { id: 'b-marble', slot: 'board', style: 'marble', name: '대리석', tier: '일반', price: 0, line: '원본 보드' },
  { id: 'b-wood', slot: 'board', style: 'wood', name: '원목', tier: '일반', price: 0, line: '단풍나무와 자단 쪽매' },
  { id: 'b-obsidian', slot: 'board', style: 'obsidian', name: '흑요석과 금', tier: '일반', price: 0, line: '연기 품은 흑요석과 금' },
  { id: 'b-jade', slot: 'board', style: 'jade', name: '비취와 상아', tier: '일반', price: 0, line: '빛이 스미는 옥' },
  { id: 'b-noel', slot: 'board', style: 'noel', name: '성탄 전야', tier: '전설', price: 1300, line: '금박 위 칠보, 보는 각도마다 반짝임', set: 'c-noel' },
  { id: 'b-glacier', slot: 'board', style: 'glacier', name: '빙하', tier: '전설', price: 1400, line: '얼음층, 갇힌 기포, 금, 가장자리의 서리', set: 'c-glacier' },
  { id: 'b-terrarium', slot: 'board', style: 'terrarium', name: '정원', tier: '전설', price: 1500, line: '유리 아래 이끼와 잎, 반딧불' },
  { id: 'b-ink', slot: 'board', style: 'ink', name: '유체', tier: '전설', price: 1600, line: '물에 번지는 먹과 금, 충돌마다 물결', set: 'c-alchemy' },
  { id: 'b-abyss', slot: 'board', style: 'abyss', name: '심해', tier: '전설', price: 1800, line: '산호 바닥의 물빛, 해구의 생물발광' },
  { id: 'b-aurora', slot: 'board', style: 'aurora', name: '오로라', tier: '전설', price: 1800, line: '검은 얼음에 비친 극광' },
  { id: 'b-clockwork', slot: 'board', style: 'clockwork', name: '태엽', tier: '전설', price: 2200, line: '맞물려 도는 톱니와 숨 쉬는 평형바퀴', set: 'c-clockwork' },
  { id: 'b-observatory', slot: 'board', style: 'observatory', name: '천문대', tier: '전설', price: 2400, line: '판 아래 깊이 펼쳐진 하늘', set: 'c-observatory' },
  { id: 'b-deepspace', slot: 'board', style: 'deepspace', name: '심우주', tier: '전설', price: 2600, line: '불을 끈 하늘, 먼 은하와 먼지의 띠', set: 'c-deepspace' },
  { id: 'b-horizon', slot: 'board', style: 'horizon', name: '사건의 지평선', tier: '전설', price: 2600, line: '판 한가운데 아래의 블랙홀과 휘어진 빛' },
  // ── 프레임 ──
  { id: 'fr-abg', slot: 'frame', style: 'abg', name: '원본', tier: '일반', price: 0, line: '원본 보드의 테두리' },
  { id: 'fr-ebony', slot: 'frame', style: 'ebony', name: '흑단', tier: '희귀', price: 600, line: '광택 낸 흑단, 황동 상감과 자개' },
  { id: 'fr-slab', slot: 'frame', style: 'slab', name: '고대 석판', tier: '희귀', price: 800, line: '룬을 새긴 돌, 홈에 스민 빛', set: 'c-alchemy' },
  { id: 'fr-crystal', slot: 'frame', style: 'crystal', name: '수정', tier: '전설', price: 1000, line: '깎은 수정, 수정 성벽', set: 'c-glacier' },
  { id: 'fr-watch', slot: 'frame', style: 'watch', name: '시계공', tier: '전설', price: 1100, line: '제네바 줄무늬 강철, 톱니 성벽', set: 'c-clockwork' },
  { id: 'fr-armillary', slot: 'frame', style: 'armillary', name: '천구의', tier: '전설', price: 1200, line: '눈금 새긴 황동 고리, 빛의 장막 성벽', set: 'c-observatory' },
  { id: 'fr-stained', slot: 'frame', style: 'stained', name: '스테인드글라스', tier: '전설', price: 1200, line: '안에서 비치는 색유리, 유리 성벽' },
  { id: 'fr-dome', slot: 'frame', style: 'dome', name: '관측창', tier: '전설', price: 1200, line: '검은 양극산화 금속, 시간각 눈금과 숨 쉬는 표지등', set: 'c-deepspace' },
  { id: 'fr-candle', slot: 'frame', style: 'candle', name: '성탄 촛대', tier: '전설', price: 1400, line: '초록 칠기와 금박 호랑가시, 황동 촛대', set: 'c-noel' },
  // ── 이펙트: 등장 ──
  { id: 'e-drop', slot: 'enter', style: 'drop', name: '낙하', tier: '일반', price: 0, line: '우박처럼 쏟아지는 기물' },
  { id: 'e-shimmer', slot: 'enter', style: 'shimmer', name: '진주', tier: '희귀', price: 500, line: '진줏빛 고리가 퍼지며 떠오름' },
  { id: 'e-ignite', slot: 'enter', style: 'ignite', name: '불티', tier: '희귀', price: 600, line: '내려앉는 자리에서 튀는 불티' },
  { id: 'e-rise', slot: 'enter', style: 'rise', name: '수은', tier: '희귀', price: 700, line: '은빛 웅덩이에서 솟아오름', set: 'c-alchemy' },
  { id: 'e-snow', slot: 'enter', style: 'snow', name: '눈꽃', tier: '전설', price: 700, line: '눈송이가 모여 기물이 되고 종이 울림', set: 'c-noel' },
  { id: 'e-crystal', slot: 'enter', style: 'crystal', name: '결정화', tier: '전설', price: 800, line: '얼음 껍질이 깨지며 드러남', set: 'c-glacier' },
  { id: 'e-assemble', slot: 'enter', style: 'assemble', name: '조립', tier: '전설', price: 900, line: '바닥부터 한 층씩 깎아 올림', set: 'c-clockwork' },
  { id: 'e-warp', slot: 'enter', style: 'warp', name: '워프', tier: '전설', price: 900, line: '빛줄기로 늘어나 내려와 제 모양이 됨', set: 'c-deepspace' },
  { id: 'e-condense', slot: 'enter', style: 'condense', name: '응집', tier: '전설', price: 900, line: '별가루가 모여 기물이 됨', set: 'c-observatory' },
  // ── 이펙트: 충돌 ──
  { id: 'h-spark', slot: 'hit', style: 'spark', name: '섬광', tier: '일반', price: 0, line: '닿는 순간의 짧은 빛' },
  { id: 'h-bell', slot: 'hit', style: 'bell', name: '종소리', tier: '희귀', price: 600, line: '부딪칠 때마다 작은 종과 빛의 고리', set: 'c-noel' },
  { id: 'h-gold', slot: 'hit', style: 'gold', name: '금박', tier: '희귀', price: 700, line: '흩날려 떨어지는 금박', set: 'c-alchemy' },
  { id: 'h-prism', slot: 'hit', style: 'prism', name: '분광 충돌', tier: '전설', price: 800, line: '충돌 옆으로 갈라지는 무지개', set: 'c-glacier' },
  { id: 'h-pulsar', slot: 'hit', style: 'pulsar', name: '펄서', tier: '전설', price: 1000, line: '충돌에서 돌아가는 두 줄기 빛', set: 'c-deepspace' },
  { id: 'h-wave', slot: 'hit', style: 'wave', name: '중력파', tier: '전설', price: 1000, line: '판을 늘이고 조이며 퍼지는 파동', set: 'c-observatory' },
  // ── 이펙트: 낙하 ──
  { id: 'd-dust', slot: 'fall', style: 'dust', name: '모래', tier: '일반', price: 0, line: '위에서부터 부서져 바람에 날림' },
  { id: 'd-petals', slot: 'fall', style: 'petals', name: '꽃잎', tier: '희귀', price: 500, line: '꽃잎으로 흩어짐' },
  { id: 'd-snow', slot: 'fall', style: 'snow', name: '눈송이', tier: '희귀', price: 500, line: '눈송이로 내려앉음', set: 'c-noel' },
  { id: 'd-ash', slot: 'fall', style: 'ash', name: '재', tier: '희귀', price: 600, line: '불씨가 되어 위로 오름' },
  { id: 'd-drip', slot: 'fall', style: 'drip', name: '수은 방울', tier: '희귀', price: 600, line: '무거운 방울로 흘러내림', set: 'c-alchemy' },
  { id: 'd-freeze', slot: 'fall', style: 'freeze', name: '동결', tier: '전설', price: 800, line: '얼음 조각으로 깨져 떨어짐', set: 'c-glacier' },
  { id: 'd-singularity', slot: 'fall', style: 'singularity', name: '특이점', tier: '전설', price: 900, line: '소용돌이치며 한 점으로 빨려 듦', set: 'c-deepspace' },
  { id: 'd-stardust', slot: 'fall', style: 'stardust', name: '성간 소멸', tier: '전설', price: 900, line: '나선으로 흩어지는 별가루', set: 'c-observatory' },
]
export const BUNDLES: Bundle[] = [
  { id: 'c-observatory', name: '천문대', line: '별 아래의 대국', items: ['b-observatory', 'fr-armillary', 'p-nebula', 'e-condense', 'h-wave', 'd-stardust'] },
  { id: 'c-deepspace', name: '심우주', line: '불을 끈 천문대', items: ['b-deepspace', 'fr-dome', 'p-eclipse', 'e-warp', 'h-pulsar', 'd-singularity'] },
  { id: 'c-clockwork', name: '태엽', line: '시계공의 작업대', items: ['b-clockwork', 'fr-watch', 'p-royal', 'e-assemble'] },
  { id: 'c-glacier', name: '빙하', line: '얼음 속의 빛', items: ['b-glacier', 'fr-crystal', 'p-moon', 'e-crystal', 'h-prism', 'd-freeze'] },
  { id: 'c-noel', name: '성탄 전야', line: '눈 내리는 밤, 촛불과 금', items: ['b-noel', 'fr-candle', 'p-ornament', 'e-snow', 'h-bell', 'd-snow'] },
  { id: 'c-alchemy', name: '연금술', line: '수은과 금과 먹', items: ['b-ink', 'fr-slab', 'p-mercury', 'e-rise', 'h-gold', 'd-drip'] },
]
/** A collection costs four fifths of what is still missing from it (what you own is not charged twice). */
export function bundlePrice(b: Bundle, owned: Set<string>): number {
  const rest = b.items.filter(id => !owned.has(id)).map(id => CATALOG.find(i => i.id === id)!.price).reduce((a, c) => a + c, 0)
  return Math.round(rest * .8 / 10) * 10
}
export const itemById = (id: string) => CATALOG.find(i => i.id === id)
export const itemFor = (slot: Slot, style: string) => CATALOG.find(i => i.slot === slot && i.style === style)

// ── what was bought before v1.8 keeps its worth ──
// v1.7 sold four sets and three boards, and each legendary set came with its own entrance and dust. Those become the
// v1.8 products they turned into (자개 became 월광), plus the effects and frames they carried (a 천문대 board raised a
// curtain of light: its owner gets the 천구의 frame, whose walls are that curtain).
const GRANTS: Record<string, string[]> = {
  'p-nacre': ['p-moon', 'e-shimmer'], 'p-ember': ['p-ember', 'e-ignite', 'd-ash'], 'p-mercury': ['p-mercury', 'e-rise', 'd-drip'], 'p-nebula': ['p-nebula', 'e-condense', 'd-stardust'],
  'b-observatory': ['b-observatory', 'fr-armillary'], 'b-glacier': ['b-glacier', 'fr-crystal'], 'b-clockwork': ['b-clockwork', 'fr-watch'],
}
export function migrateOwned(ids: string[]): string[] {
  const out = new Set<string>()
  for (const id of ids) for (const g of GRANTS[id] ?? [id]) out.add(g)
  return [...out].filter(id => CATALOG.some(i => i.id === id && i.price > 0))
}
/** A look saved by v1.7 wears what it wore then: the set's own effects, the board's own walls. */
export function migrateLook<L extends { pieces: string; board: string; frame?: string; enter?: string; hit?: string; fall?: string }>(l: L): L {
  const v17 = l.frame === undefined && l.enter === undefined
  const out = { ...l }
  if ((out.pieces as string) === 'nacre') out.pieces = 'moon'
  if (!itemFor('pieces', out.pieces)) out.pieces = 'abg'
  if (!itemFor('board', out.board)) out.board = 'marble'
  if (v17) {
    const fx: Record<string, [string, string]> = { nebula: ['condense', 'stardust'], mercury: ['rise', 'drip'], moon: ['shimmer', 'dust'], ember: ['ignite', 'ash'] }
    const f = fx[out.pieces]; if (f) { out.enter = f[0]; out.fall = f[1] }
    const fr: Record<string, string> = { observatory: 'armillary', glacier: 'crystal', clockwork: 'watch' }
    if (fr[out.board]) out.frame = fr[out.board]
  }
  return out
}

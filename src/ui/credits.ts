// Credits that roll like a film's: the credits window (a small panel that scrolls by itself) and the ending (a tall
// column on the left of the screen, rising for the length of the last theme). Every line can be clicked: it turns over
// like the 衝 on the title; ten turns and it takes the colours of the burning logo, and it never goes back. Turn every
// line of a roll into that gradient and it is written down as a feat.
import { gsap } from './fx'

type Line = { role?: string; name: string; note?: boolean }
interface Section { head?: string; lines: Line[]; big?: boolean }
const L = (role: string, name: string): Line => ({ role, name })
const N = (name: string): Line => ({ name })
const Q = (name: string): Line => ({ name, note: true })

/** What every roll owes: the people and the licences. */
const LICENCES: Section[] = [
  { head: '체스 세트', lines: [N('「A Beautiful Game」 © 2020 ASWF (MaterialX Project)'), N('glTF 변환 © 2022 Ed Mackey, CC BY 4.0'), N('Khronos glTF Sample Assets')] },
  { head: '모형과 질감', lines: [N('Poly Haven 「Ship Pinnace」 「Theater 01」 「Theater 02」 (CC0)'), N('Poly Haven 「Black Painted Planks」 「Metal Plate」 「Rusty Metal 04」 (CC0)'), N('「Record Player」 CGTrader (라이선스 구매)'), N('「Stewart’s Antique Record Player」 「Victorian Phone」'), N('증기 기관 모형 (라이선스는 docs/ASSET-LICENSES.md)')] },
  { head: '바다와 하늘', lines: [N('FFT 바다: dli/waves, © David Li (MIT)'), N('볼류메트릭 구름과 대기: takram three-geospatial (MIT)'), N('postprocessing (Zlib)')] },
  { head: '라이브러리', lines: [N('three.js (MIT)'), N('Rapier 물리 (Apache-2.0)'), N('GSAP (GreenSock 표준 라이선스)'), N('Draco, Basis Universal 디코더 (Apache-2.0)'), N('Colyseus (MIT), Firebase (Apache-2.0)'), N('@rulecad/gears (MIT), chess.js (BSD-2)')] },
  { head: '서체', lines: [N('Hahmlet, Nanum Pen Script, Archivo, Cormorant Garamond (SIL OFL 1.1)')] },
]

const CAST: Section = { head: '출연', lines: [
  L('백 킹', '한 칸씩만 움직이는 조건으로 계약'), L('흑 킹', '같은 조건, 다른 색'), L('퀸', '출연료가 나머지 전원의 합보다 높았고, 그럴 만했다'),
  L('룩', '캐슬링 장면을 대역 없이 직접'), L('비숍', '단 한 번도 색을 바꾸지 않은, 우리가 아는 가장 한결같은 배우'), L('나이트', '모든 동선이 법무 검토를 거쳤으나 아무도 이해하지 못함'),
  L('폰 여덟', '그중 한 명은 끝내 퀸이 되었다'), L('성벽 열여섯', '평소엔 보이지 않는 곳에서 대기'),
] }

const HUMOUR: Section = { lines: [
  Q('이 작품을 만드는 동안 어떠한 폰도 본인의 뜻에 반해 프로모션되지 않았습니다.'),
  Q('모든 충돌은 운동량 보존 법칙을 지켰습니다. 뉴턴 경의 이의는 정중히 기각되었습니다.'),
  Q('앙파상은 실제로 있는 규칙입니다. 저희도 처음엔 의심했습니다.'),
  Q('50수 규칙에 따라, 이 크레딧이 끝날 때까지 아무것도 잡히지 않으면 무승부입니다.'),
  Q('스테일메이트는 무승부입니다. 이 판 밖에서는.'),
] }

const YOU: Section = { big: true, lines: [N('그리고'), N('끝까지 둔 당신')] }

/** The credits window: who made it and whose work it stands on, with a little humour. */
export const WINDOW_ROLL: Section[] = [
  { big: true, lines: [N('衝'), Q('collision chess')] },
  { head: '기획, 개발, 음악', lines: [N('Red Nebula')] },
  CAST,
  { head: 'Original Soundtrack', lines: [N('14곡, 작곡 Red Nebula'), Q('효과음은 전부 실시간 합성')] },
  ...LICENCES,
  HUMOUR,
  YOU,
]

/** The ending: the same debts, at the length (and with the gravity) of a feature film's closing credits. */
export const ENDING_ROLL: Section[] = [
  { big: true, lines: [N('衝'), Q('Collision Chess')] },
  { head: '각본, 감독, 음악', lines: [N('Red Nebula')] },
  CAST,
  { head: '물리 부문', lines: [
    L('상대론적 운동학 총괄', 'Red Nebula'), L('로렌츠 인자 감수', 'Red Nebula'), L('사건 구동 1차원 탄성 충돌 적분기', 'Red Nebula'),
    L('운동량 보존 회계 감사', 'Red Nebula'), L('고유 시간 및 동시성 상대성 자문', '光 연구반'), L('나이트 착지 충격파 전파 해석', 'Red Nebula'),
    L('쿠션 반사각 기하 검증', 'Red Nebula'), L('강체 동역학 (Rapier) 접촉 다양체 조율', 'Red Nebula'),
  ] },
  { head: '기계 부문', lines: [
    L('인벌류트 치형 설계 및 치간 간섭 검사', 'Red Nebula'), L('리드 스크루와 내접 링기어 감속비 산정', 'Red Nebula'), L('베벨 기어 1:1 축각 정렬', 'Red Nebula'),
    L('성벽 래칫 및 폴 기구', 'Red Nebula'), L('해치 판 미끄럼 공차', '0.02 단위'), L('증기 기관 플라이휠 관성 모멘트 추정', 'Red Nebula'),
  ] },
  { head: '렌더링 부문', lines: [
    L('물리 기반 재질 계측 (PBR)', 'Red Nebula'), L('이방성 반사 홈 텍스처 (비닐)', 'Red Nebula'), L('셰이더 프로그램 사전 컴파일 공정', 'Red Nebula'),
    L('고속 푸리에 변환 해양 스펙트럼 이식', 'Red Nebula'), L('전방 산란 대기 모델 연동', 'Red Nebula'), L('스트로브 다중 노출 합성', 'Red Nebula'),
    L('분필 입자 분포와 지우개 마찰 계수', 'Red Nebula'), L('표적 조준선 회전 속도 심의', '위원회 만장일치'),
  ] },
  { head: '인공지능 부문', lines: [
    L('알파베타 가지치기', 'Red Nebula'), L('반복 심화와 전치표 관리 (매우 어려움)', 'Red Nebula'), L('정지 탐색과 수평선 효과 억제', 'Red Nebula'),
    L('킬러 무브 휴리스틱', 'Red Nebula'), L('레이팅 연동 실수 확률 모델', '피아놀라'), L('Glicko-2 변동성 보정', 'Red Nebula'),
  ] },
  { head: '문제집 편찬', lines: [
    L('그럴듯한 오답 계측', 'Red Nebula'), L('엄격한 경제성 심사', 'Red Nebula'), L('난이도 순위 산정과 단조성 증명', 'Red Nebula'), L('인장 (盲 半 宣 速 三 一) 봉인', 'Red Nebula'),
  ] },
  { head: '음향 부문', lines: [
    L('오리지널 스코어 작곡', 'Red Nebula'), L('효과음 실시간 합성 (전 곡목)', 'Red Nebula'), L('축음기 태엽 감쇠 곡선', 'Red Nebula'), L('비닐 표면 잡음 대역 통과 설계', 'Red Nebula'),
  ] },
  { head: '네트워크 부문', lines: [
    L('서버 권위 대국 동기화', 'Red Nebula'), L('피셔 시계 계시', 'Red Nebula'), L('매칭 요람 설계', 'Red Nebula'), L('자동인형 피아놀라', '스스로 출연'),
  ] },
  { head: '보안', lines: [L('제3자 모형 AES-GCM 봉인', 'Red Nebula')] },
  { head: 'Original Soundtrack', lines: [
    N('衝'), N('The First Law'), N('Drift'), N('Nocturne'), N('Absolute Zero'), N('Inertia'), N('Beyond Causality'),
    N('Lights Out'), N('Gambit'), N('Sudden Death'), N('Checkmate'), N('Rematch'), N('Paradox'), N('After the Last Move'),
  ] },
  ...LICENCES,
  { head: '촬영 협조', lines: [N('실험실의 백열등 (2700 K)'), N('달빛 구름 위의 대리석 단'), N('해 질 녘의 바다'), N('오로라 아래의 얼음'), N('지하 기계실의 모든 톱니')] },
  HUMOUR,
  { lines: [Q('이 작품은 실제 체스와 관련이 있으며, 등장하는 기물은 모두 실존합니다.'), Q('촬영 중 판 밖으로 떨어진 기물은 모두 다음 판에 복귀했습니다.')] },
  YOU,
]

export interface Roll { el: HTMLElement; stop(): void; done: Promise<void> }
const turned = new WeakMap<HTMLElement, { n: number; to: number }>()
/** Lines already burned in this session (by text): reopening the window keeps them. */
const burned = new Set<string>()

/**
 * Build a roll into `host` and start it rising. `seconds`: the time for the whole roll to pass (ending), or a speed in
 * pixels per second for the window (where it loops). `onFeat` is called once when every line of this roll has burned.
 */
export function roll(host: HTMLElement, sections: Section[], o: { kind: 'window' | 'ending'; seconds?: number; pxPerSec?: number; onSpin?: () => void; onBurn?: () => void; onFeat?: () => void }): Roll {
  const el = document.createElement('div'); el.className = 'croll ' + o.kind
  const track = document.createElement('div'); track.className = 'ctrack'
  track.innerHTML = sections.map(s => '<section class="' + (s.big ? 'big' : '') + '">' + (s.head ? '<h4><span class="ct">' + s.head + '</span></h4>' : '')
    + s.lines.map(l => '<p class="' + (l.note ? 'note' : '') + '">' + (l.role ? '<span class="ct role">' + l.role + '</span>' : '') + '<span class="ct">' + l.name + '</span></p>').join('') + '</section>').join('')
  el.append(track); host.append(el)
  const lines = [...track.querySelectorAll<HTMLElement>('.ct')]
  for (const t of lines) if (burned.has(t.textContent ?? '')) t.classList.add('grad')
  let featDone = lines.every(t => t.classList.contains('grad'))
  // ── the easter egg ──
  track.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('.ct'); if (!t) return
    const st = turned.get(t) ?? { n: 0, to: 0 }; st.n++; st.to += 360; turned.set(t, st)
    gsap.to(t, { rotationY: st.to, duration: .75, ease: 'power3.out', transformPerspective: 500, overwrite: true })
    o.onSpin?.()
    if (st.n % 10 === 0 && !t.classList.contains('grad')) { // ten turns: it burns, and stays burned
      t.classList.add('grad'); burned.add(t.textContent ?? ''); o.onBurn?.()
      if (!featDone && lines.every(x => x.classList.contains('grad'))) { featDone = true; o.onFeat?.() }
    }
  })
  // ── the rise ──
  let y = 0, raf = 0, last = performance.now(), hold = false, stopped = false, resolve!: () => void
  const done = new Promise<void>(r => { resolve = r })
  const start = () => el.clientHeight, H = () => track.scrollHeight
  y = o.kind === 'ending' ? start() : start() * .6
  const total = () => H() + start()
  const speed = () => o.pxPerSec ?? total() / Math.max(1, o.seconds ?? 120)
  const frame = (now: number) => {
    if (stopped) return
    const dt = Math.min(.1, (now - last) / 1000); last = now
    if (!hold) y -= speed() * dt
    if (y < -H()) { if (o.kind === 'window') y = start(); else { track.style.transform = `translateY(${-H()}px)`; resolve(); return } }
    track.style.transform = `translateY(${y.toFixed(1)}px)`
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  // the window can be read at your own pace: hovering holds it, the wheel scrolls it
  if (o.kind === 'window') {
    el.addEventListener('pointerenter', () => { hold = true }); el.addEventListener('pointerleave', () => { hold = false })
    el.addEventListener('wheel', e => { e.preventDefault(); y = Math.max(-H(), Math.min(start(), y - e.deltaY * .6)) }, { passive: false })
  }
  return { el, done, stop() { stopped = true; cancelAnimationFrame(raf); resolve() } }
}

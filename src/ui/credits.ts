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

/**
 * The name, as the credits of a large production would carry it: the studio's own spelling, and the name written by
 * the hands of many countries. (The plain "Red Nebula" stays where a film would put its director.)
 */
const RN = ['Red Nebula', '레드 네뷸라', '赤い星雲', '红色星云', 'Красная Туманность', 'Nébuleuse Rouge', 'Roter Nebel', 'Nebulosa Roja', 'Nebulosa Rossa',
  'Nebulosa Vermelha', 'Kızıl Bulutsu', 'Czerwona Mgławica', 'Rode Nevel', 'Röd Nebulosa', 'Κόκκινο Νεφέλωμα', 'سديم أحمر', 'लाल नीहारिका', 'Tinh vân Đỏ',
  'Nebula Merah', 'Nebula Rubra', 'Punainen Sumu', 'Červená Mlhovina', 'Vörös Köd', 'Rød Tåge', 'Червона Туманність', 'R. Nebula']
let rni = 0
const rn = () => RN[rni++ % RN.length]
const team = (...roles: string[]) => roles.map(r => L(r, rn()))

/** The ending: a feature film's closing credits, in earnest. */
export const ENDING_ROLL: Section[] = [
  { big: true, lines: [N('衝'), Q('Collision Chess')] },
  { head: 'Directed by', lines: [N('Red Nebula')] },
  { head: 'Written and Designed by', lines: [N('Red Nebula')] },
  { head: 'Original Score Composed by', lines: [N('Red Nebula')] },
  { head: 'Executive Producers', lines: [N('Red Nebula'), N('레드 네뷸라')] },
  { head: 'Lead Game Designer', lines: [N('Red Nebula')] },
  { head: 'Rules and Balance', lines: team('Rules Architect', 'Balance Analyst', 'Bot Self-Play Measurement', 'Endgame Collapse Design', 'Home Wall Design') },
  { head: 'Physics', lines: team('Relativistic Kinematics', 'Event-Driven Collision Integrator', 'Lorentz Factor Verification', 'Momentum Conservation Audit', 'Knight Landing Shockwave Model', 'Cushion Reflection Geometry', 'Rigid Body Dynamics') },
  { head: 'Problem Book', lines: team('Search-Based Problem Generation', 'Quality-Diversity Archive', 'Human Solver Model', 'Deceptiveness Measurement', 'Difficulty Calibration') },
  { head: 'Artificial Intelligence', lines: team('Alpha-Beta Search', 'Transposition Tables', 'Quiescence Search', 'Automaton Pianola') },
  { head: 'Rendering', lines: team('Lighting and Look Development', 'Physically Based Materials', 'Shader Engineering', 'Volumetric Clouds Integration', 'Ocean Spectrum Port', 'Strobe Photography', 'Chalk and Lettering') },
  { head: 'Machinery', lines: team('Involute Gear Design', 'Lift and Machine Hall', 'Wall Ratchet Mechanism', 'Mill Engine Rigging') },
  { head: 'Sound', lines: team('Sound Design', 'Real-Time Synthesis', 'Gramophone and Vinyl Simulation', 'Mix and Mastering') },
  { head: 'Interface', lines: team('User Interface Design', 'Typography', 'Experiment Notebook', 'Workshop') },
  { head: 'Network', lines: team('Server Architecture', 'Ranked Matchmaking', 'Rating Systems') },
  { head: 'Quality Assurance', lines: team('Test Engineering', 'Engine Oracle Verification', 'Problem Proofs', 'Performance') },
  { head: 'Cast', lines: [L('The White King', 'as himself'), L('The Black King', 'as himself'), L('The Queens', 'as themselves'), L('The Rooks, Bishops, Knights', 'as themselves'), L('Sixteen Pawns', 'as themselves'), L('Sixteen Walls', 'in hiding')] },
  { head: 'Original Soundtrack', lines: [
    N('衝'), N('The First Law'), N('Drift'), N('Nocturne'), N('Absolute Zero'), N('Inertia'), N('Beyond Causality'),
    N('Lights Out'), N('Gambit'), N('Sudden Death'), N('Checkmate'), N('Rematch'), N('Paradox'), N('After the Last Move'),
    Q('Written, performed and produced by Red Nebula'),
  ] },
  ...LICENCES,
  { head: 'Filmed on Location', lines: [N('The Night Laboratory'), N('Above the Clouds by Moonlight'), N('The Sea at Dusk'), N('The Aurora Ice Field'), N('In Orbit'), N('WR 104'), N('The Machine Hall')] },
  { head: 'Special Thanks', lines: [N('Isaac Newton'), N('Hendrik Lorentz'), N('Albert Einstein'), N('Harold Edgerton'), N('every player who reached this line')] },
  { lines: [Q('No pieces were harmed in the making of this game. All of them returned for the next one.')] },
  { lines: [Q('© 2026 Red Nebula. All rights reserved.')] },
  YOU,
]

// ── studio cards before the roll: invented houses (none of them a real company), drawn as their own marks ──
const STUDIOS: { name: string; sub: string; svg: string }[] = [
  { name: 'RED NEBULA', sub: 'presents', svg: '<svg viewBox="-60 -60 120 120" width="120" height="120"><defs><radialGradient id="rn" cx="0" cy="0" r="1"><stop offset="0" stop-color="#ffb0a0"/><stop offset=".45" stop-color="#d23a2a"/><stop offset="1" stop-color="#2a0808" stop-opacity="0"/></radialGradient></defs><circle r="56" fill="url(#rn)"/><circle r="30" fill="none" stroke="#f3d6b0" stroke-width="1.2"/><path d="M-44 0 A44 18 -20 0 0 44 0" fill="none" stroke="#f3d6b0" stroke-width=".8" opacity=".7"/></svg>' },
  { name: 'MOMENTUM HOUSE', sub: 'in association with', svg: '<svg viewBox="-60 -60 120 120" width="110" height="110"><circle r="50" fill="none" stroke="#c9a35a" stroke-width="3"/><circle r="40" fill="none" stroke="#c9a35a" stroke-width="1"/><path d="M-28 10 L22 10 M10 -2 L24 10 L10 22" stroke="#e8d3a8" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text y="-18" text-anchor="middle" font-family="Georgia,serif" font-size="16" fill="#e8d3a8">p = γmv</text></svg>' },
  { name: 'THE NIGHT LABORATORY', sub: 'a production of', svg: '<svg viewBox="-60 -60 120 120" width="110" height="110"><path d="M-20 -48 L20 -48 L12 -36 L12 -6 L40 40 Q42 48 34 48 L-34 48 Q-42 48 -40 40 L-12 -6 L-12 -36 Z" fill="none" stroke="#9fd8ff" stroke-width="2.4"/><path d="M-30 30 L30 30" stroke="#9fd8ff" stroke-width="1"/><circle cx="-6" cy="18" r="3" fill="#9fd8ff"/><circle cx="8" cy="8" r="2" fill="#9fd8ff"/><circle cx="2" cy="26" r="2.4" fill="#9fd8ff"/></svg>' },
  { name: 'SEVENTH RANK PICTURES', sub: '', svg: '<svg viewBox="-60 -60 120 120" width="110" height="110"><rect x="-48" y="-48" width="96" height="96" fill="none" stroke="#e0bd78" stroke-width="2"/>' + Array.from({ length: 8 }, (_, i) => '<rect x="' + (-48 + i * 12) + '" y="' + (i % 2 ? -12 : 0) + '" width="12" height="12" fill="#e0bd78" opacity="' + (i % 2 ? .9 : .35) + '"/>').join('') + '<text y="36" text-anchor="middle" font-family="Georgia,serif" font-size="22" fill="#e0bd78">VII</text></svg>' },
]
/** The studio cards, one after another on black, as a film opens its closing reel. Resolves when they are done. */
export function studioCards(host: HTMLElement, alive: () => boolean): Promise<void> {
  const el = document.createElement('div'); el.className = 'studio'; host.append(el)
  return (async () => {
    for (const st of STUDIOS) {
      if (!alive()) break
      el.innerHTML = '<div class="st-card">' + (st.sub ? '<small>' + st.sub + '</small>' : '') + st.svg + '<b>' + st.name + '</b></div>'
      const c = el.firstElementChild as HTMLElement
      await gsap.fromTo(c, { opacity: 0, scale: .97, filter: 'blur(6px)' }, { opacity: 1, scale: 1, filter: 'blur(0px)', duration: 1.6, ease: 'power2.out' })
      await new Promise(r => setTimeout(r, 1700))
      await gsap.to(c, { opacity: 0, duration: 1.1, ease: 'power2.in' })
    }
    el.remove()
  })()
}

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
  // ── the easter egg (the ending's roll only; the credits window is for reading) ──
  if (o.kind === 'ending') track.addEventListener('click', e => {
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
    y -= speed() * dt * (hold ? .3 : 1) // under the hand it slows to a reading pace (it never stops)
    if (y < -H()) { if (o.kind === 'window') y = start(); else { track.style.transform = `translateY(${-H()}px)`; resolve(); return } }
    track.style.transform = `translateY(${y.toFixed(1)}px)`
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  // the window can be read at your own pace: hovering slows it, the wheel scrolls it
  if (o.kind === 'window') {
    el.addEventListener('pointerenter', () => { hold = true }); el.addEventListener('pointerleave', () => { hold = false })
    el.addEventListener('wheel', e => { e.preventDefault(); y = Math.max(-H(), Math.min(start(), y - e.deltaY * .6)) }, { passive: false })
  }
  return { el, done, stop() { stopped = true; cancelAnimationFrame(raf); resolve() } }
}

// Developer mode. The telephone on the lab table is the way in: pick it up, dial the number (3757), and the developer's
// panel opens at the right of the screen. It stays on this device until switched off from the panel itself.
// The panel only calls what the game hands it (no reach into the game's state from here).
import { gsap } from './fx'
import { store } from './store'

export interface DevHooks {
  sound: { tick(): void; miss(): void; stamp(): void }
  toast(text: string, ms?: number): void
  // progress
  openAllTiers(): void
  solveCurrent(): string | null
  solveAll(): void
  resetBook(): void
  unlockAllRecords(): void
  discoverAll(): void
  finishTutorial(): void
  // problems
  showAnswer(): string | null
  openPuzzle(id: number): boolean
  setAutoAnswer(on: boolean): void
  // play
  loadFen(fen: string): string | null
  currentFen(): string
  // staging
  worlds: { id: string; name: string }[]
  goWorld(id: string): void
  playEnding(): void
  toggleFps(): boolean
  freeCamera(): boolean
  liftTest(): void
  health(): Promise<string>
}

const KEY = 'v1:dev', CODE = '3757'
export const devOn = () => store.get(KEY) === '1'

/** The rotary dial: four digits, a little patience, the right number opens the line. */
export function dial(h: DevHooks, onOpen: () => void) {
  if (devOn()) { onOpen(); return }
  if (document.getElementById('dial')) return
  const el = document.createElement('div'); el.id = 'dial'
  el.innerHTML = '<div class="dl-card"><span class="lbl">교환원</span><b>번호를 돌려 주세요</b>'
    + '<div class="dl-num" id="dl-num"><i></i><i></i><i></i><i></i></div>'
    + '<div class="dl-pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => '<button data-n="' + n + '">' + n + '</button>').join('') + '</div>'
    + '<button class="btn sm" id="dl-x">수화기 내려놓기 <span class="k">Esc</span></button></div>'
  document.body.append(el)
  gsap.fromTo(el.firstElementChild, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: .4, ease: 'power3.out' })
  let got = ''
  const cells = [...el.querySelectorAll<HTMLElement>('#dl-num i')]
  const close = () => { document.removeEventListener('keydown', key, true); gsap.to(el, { opacity: 0, duration: .25, onComplete: () => el.remove() }) }
  const press = (d: string) => {
    if (got.length >= 4) return
    got += d; cells[got.length - 1].textContent = d; cells[got.length - 1].classList.add('on'); h.sound.tick()
    if (got.length < 4) return
    if (got === CODE) { store.set(KEY, '1'); h.sound.stamp(); h.toast('개발자 회선에 연결했습니다'); close(); onOpen() }
    else { h.sound.miss(); gsap.fromTo(el.querySelector('.dl-num'), { x: -8 }, { x: 0, duration: .5, ease: 'elastic.out(1,.3)' }); setTimeout(() => { got = ''; cells.forEach(c => { c.textContent = ''; c.classList.remove('on') }) }, 450) }
  }
  const key = (e: KeyboardEvent) => {
    e.stopImmediatePropagation()
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); press(e.key) }
    else if (e.key === 'Backspace' && got.length) { e.preventDefault(); cells[got.length - 1].textContent = ''; cells[got.length - 1].classList.remove('on'); got = got.slice(0, -1) }
    else if (e.key === 'Escape') { e.preventDefault(); close() }
  }
  document.addEventListener('keydown', key, true)
  el.querySelectorAll<HTMLButtonElement>('[data-n]').forEach(b => b.onclick = () => press(b.dataset.n!))
  el.querySelector<HTMLButtonElement>('#dl-x')!.onclick = close
  el.onclick = e => { if (e.target === el) close() }
}

/** The developer's panel (toggle: the telephone again, or F2). */
export function devPanel(h: DevHooks) {
  const old = document.getElementById('devp'); if (old) { old.remove(); return }
  const el = document.createElement('aside'); el.id = 'devp'
  const btn = (id: string, label: string) => '<button class="btn sm" data-d="' + id + '">' + label + '</button>'
  el.innerHTML = '<header><span class="lbl">DEVELOPER</span><b>개발자 패널</b><button class="x" data-d="close" aria-label="닫기">×</button></header>'
    + '<section><h4>문제</h4><div class="row2">' + btn('answer', '답 보기') + '<label class="chk"><input type="checkbox" id="dv-auto"' + (store.get('v1:dev:auto') === '1' ? ' checked' : '') + '> 문제를 열면 답 표시</label></div>'
    + '<div class="row2"><input id="dv-pz" type="number" min="1" max="100" placeholder="번호">' + btn('open', '바로 열기') + btn('solve', '이 문제 해결 처리') + '</div>'
    + '<div class="row2">' + btn('tiers', '모든 단계 열기') + btn('solveall', '모두 해결') + btn('resetbook', '문제 기록 지우기') + '</div></section>'
    + '<section><h4>수집</h4><div class="row2">' + btn('records', '음반 모두 해금') + btn('codex', '도감 모두 발견') + btn('tut', '실험 노트 완료') + '</div></section>'
    + '<section><h4>판</h4><div class="row2"><input id="dv-fen" placeholder="FEN">' + btn('fen', '불러오기') + btn('copyfen', '현재 FEN 복사') + '</div></section>'
    + '<section><h4>연출</h4><div class="row2"><select id="dv-world">' + h.worlds.map(w => '<option value="' + w.id + '">' + w.name + '</option>').join('') + '</select>' + btn('world', '이동') + btn('lift', '승강기 시험') + btn('ending', '엔딩 보기') + '</div>'
    + '<div class="row2">' + btn('fps', 'FPS 표시') + btn('cam', '자유 시점') + '</div></section>'
    + '<section><h4>서버</h4><div class="row2">' + btn('health', '상태 확인') + '</div><pre id="dv-out"></pre></section>'
    + '<footer>' + btn('off', '개발자 모드 끄기') + '</footer>'
  document.body.append(el)
  gsap.fromTo(el, { x: 30, opacity: 0 }, { x: 0, opacity: 1, duration: .35, ease: 'power3.out' })
  const out = el.querySelector<HTMLElement>('#dv-out')!
  const say = (t: string | null | undefined, fail = '지금은 할 수 없습니다') => { h.toast(t ?? fail, 3600); if (t) h.sound.tick(); else h.sound.miss() }
  el.querySelector<HTMLInputElement>('#dv-auto')!.onchange = e => { const on = (e.target as HTMLInputElement).checked; store.set('v1:dev:auto', on ? '1' : '0'); h.setAutoAnswer(on) }
  for (const input of el.querySelectorAll('input, select')) input.addEventListener('keydown', e => e.stopPropagation())
  el.querySelectorAll<HTMLButtonElement>('[data-d]').forEach(b => b.onclick = async () => {
    switch (b.dataset.d) {
      case 'close': el.remove(); break
      case 'answer': say(h.showAnswer(), '문제 화면에서 쓰세요'); break
      case 'open': { const n = Number(el.querySelector<HTMLInputElement>('#dv-pz')!.value); say(h.openPuzzle(n) ? n + '번 문제를 엽니다' : null, '1부터 100 사이의 번호를 넣으세요'); break }
      case 'solve': say(h.solveCurrent(), '문제 화면에서 쓰세요'); break
      case 'tiers': h.openAllTiers(); say('모든 단계를 열었습니다'); break
      case 'solveall': h.solveAll(); say('100문제를 모두 해결로 표시했습니다'); break
      case 'resetbook': h.resetBook(); say('문제 기록을 지웠습니다'); break
      case 'records': h.unlockAllRecords(); say('음반 14장을 모두 해금했습니다'); break
      case 'codex': h.discoverAll(); say('도감을 모두 열었습니다'); break
      case 'tut': h.finishTutorial(); say('실험 노트를 완료로 표시했습니다'); break
      case 'fen': say(h.loadFen(el.querySelector<HTMLInputElement>('#dv-fen')!.value.trim()), 'FEN을 읽지 못했습니다'); break
      case 'copyfen': { const f = h.currentFen(); try { await navigator.clipboard.writeText(f); say('복사했습니다. ' + f) } catch { out.textContent = f; say('아래에 적었습니다') } break }
      case 'world': h.goWorld(el.querySelector<HTMLSelectElement>('#dv-world')!.value); break
      case 'lift': h.liftTest(); break
      case 'ending': el.remove(); h.playEnding(); break
      case 'fps': say(h.toggleFps() ? 'FPS를 표시합니다' : 'FPS를 숨깁니다'); break
      case 'cam': say(h.freeCamera() ? '자유 시점입니다' : '시점을 고정했습니다'); break
      case 'health': out.textContent = '확인 중입니다'; out.textContent = await h.health(); break
      case 'off': store.del(KEY); el.remove(); say('개발자 모드를 껐습니다'); break
    }
  })
}

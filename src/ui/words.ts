// Words on screen: quotations for loading screens, and the typewriter that writes text out like RPG dialogue.

/** Chess and physics, quoted with their authors (translated). Shown at the bottom of every loading screen. */
export const QUOTES: { q: string; who: string }[] = [
  { q: '이기는 사람은 마지막에서 두 번째 실수를 한 사람이다.', who: '사비엘리 타르타코워' },
  { q: '폰은 체스의 영혼이다.', who: '프랑수아앙드레 필리도르' },
  { q: '체스판 위에서 거짓과 위선은 오래 살아남지 못한다.', who: '에마누엘 라스커' },
  { q: '좋은 수를 찾았다면, 더 좋은 수를 찾아라.', who: '에마누엘 라스커' },
  { q: '위협은 실행보다 강하다.', who: '아론 님초비치' },
  { q: '전술은 할 일이 있을 때 무엇을 할지 아는 것이고, 전략은 할 일이 없을 때 무엇을 할지 아는 것이다.', who: '사비엘리 타르타코워' },
  { q: '체스는 인생과 같다.', who: '보리스 스파스키' },
  { q: '나는 심리를 믿지 않는다. 나는 좋은 수를 믿는다.', who: '바비 피셔' },
  { q: '모든 작용에는 크기가 같고 방향이 반대인 반작용이 있다.', who: '아이작 뉴턴, 『프린키피아』' },
  { q: '자연은 단순함을 기뻐한다.', who: '아이작 뉴턴' },
  { q: '어떤 신호도 빛보다 빠를 수 없다.', who: '알베르트 아인슈타인, 특수 상대성 이론' },
  { q: '체스는 지성의 시금석이다.', who: '요한 볼프강 폰 괴테' },
]
let lastQuote = -1
export function quote() {
  let i = Math.floor(Math.random() * QUOTES.length)
  if (i === lastQuote) i = (i + 1) % QUOTES.length
  lastQuote = i
  return QUOTES[i]
}

/**
 * Writes `text` into `el` a few characters at a time (punctuation pauses a little). A click on the element, or
 * `skip()` on the returned handle, shows the rest at once. `tick` is called every few characters (a soft key sound).
 */
export function typewrite(el: HTMLElement, text: string, o: { cps?: number; delay?: number; tick?: () => void } = {}) {
  const cps = o.cps ?? 38, chars = [...text]
  let i = 0, timer = 0, done = false
  el.textContent = ''
  el.classList.add('typing')
  const finish = () => { if (done) return; done = true; clearTimeout(timer); el.textContent = text; el.classList.remove('typing'); el.removeEventListener('click', finish) }
  const step = () => {
    if (done) return
    if (!el.isConnected) { done = true; return }
    i++
    el.textContent = chars.slice(0, i).join('')
    if (o.tick && i % 3 === 0 && chars[i - 1] !== ' ') o.tick()
    if (i >= chars.length) return finish()
    const c = chars[i - 1]
    const pause = /[.!?。]/.test(c) ? 260 : /[,、]/.test(c) ? 120 : 1000 / cps
    timer = window.setTimeout(step, pause)
  }
  el.addEventListener('click', finish)
  timer = window.setTimeout(step, o.delay ?? 0)
  return { skip: finish, get done() { return done } }
}

/** Line icons for each world, shown above its name on the loading screen (24×24, stroke = currentColor). */
export const WORLD_ICON: Record<string, string> = {
  lab: '<path d="M12 2v5"/><path d="M7.5 11a4.5 4.5 0 0 1 9 0z"/><path d="M10 14.5a2 2 0 0 0 4 0"/><path d="M5 20h14"/><path d="M8 17l-1 3M16 17l1 3"/>',
  sea: '<path d="M4 15h16l-2.5 4h-11z"/><path d="M12 15V4"/><path d="M12 5l6 8h-6"/><path d="M12 6l-5 7h5"/><path d="M2 21c2-1 3-1 5 0s3 1 5 0 3-1 5 0 3 1 5 0"/>',
  clouds: '<path d="M16 6a4 4 0 1 0 3 6.5A5 5 0 0 1 16 6z"/><path d="M5 18a3.5 3.5 0 0 1 .5-7A5 5 0 0 1 15 12.5a3 3 0 0 1 1 5.5z"/>',
  aurora: '<path d="M3 8c3-3 5 2 9-1s5-4 9-1"/><path d="M3 12c3-2 6 2 9-1s6-3 9 0"/><path d="M2 20l5-6 3 3 4-5 7 8z"/>',
  orbit: '<circle cx="12" cy="12" r="4.5"/><ellipse cx="12" cy="12" rx="10" ry="3.6" transform="rotate(-18 12 12)"/><circle cx="20" cy="8.5" r="1"/>',
  wr104: '<path d="M12 12c0-3 2.5-5 5-5"/><path d="M12 12c3 0 5 2.5 5 5"/><path d="M12 12c0 3-2.5 5-5 5"/><path d="M12 12c-3 0-5-2.5-5-5"/><path d="M12 12c0-5 4-9 9-9M12 12c5 0 9 4 9 9M12 12c0 5-4 9-9 9M12 12c-5 0-9-4-9-9" opacity=".45"/>',
  club: '<path d="M7 3h10v4a5 5 0 0 1-10 0z"/><path d="M12 12v6"/><path d="M8 21h8"/><path d="M4 3h3M17 3h3"/>',
}
export const iconSvg = (id: string, size = 40) =>
  '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">' + (WORLD_ICON[id] ?? '') + '</svg>'

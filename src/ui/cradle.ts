// Waiting for an opponent: a Newton's cradle of Staunton pieces (衝 is the game of momentum handed on). Your king
// hangs at one end, an unknown dark piece at the other, pawns between: one lit for each other player searching right
// now. The swing widens as the rating window widens; every contact clicks. Under it a wind-up key turns: if nobody
// comes, the automaton (피아놀라) is wound and takes the chair. On a match the far piece lights up (or shows its gear)
// and is pulled off its thread toward you.
import { gsap } from './fx'
import { LATHE, KNIGHT } from '../render/profiles'

function silhouette(k: string) {
  if (k === 'n') return KNIGHT
  const pts = LATHE[k], right = pts.map(([x, y]) => `${x} ${90 - y}`), left = [...pts].reverse().map(([x, y]) => `${-x} ${90 - y}`)
  return 'M' + right.join('L') + 'L' + left.join('L') + 'Z'
}
/** a clockwork wheel for the automaton's mark (12 teeth, drawn as a polygon) */
function gearPath(r: number, teeth = 12) {
  const pts: string[] = []
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2, rr = i % 4 < 2 ? r : r * .78
    pts.push((rr * Math.cos(a)).toFixed(2) + ' ' + (rr * Math.sin(a)).toFixed(2))
  }
  return 'M' + pts.join('L') + 'Z'
}

const SPACING = 46, BASE = 236, SCALE = 1.25
/** the top of a silhouette in its own units (the profiles stand on y = 90) */
const topOf = (k: string) => (k === 'n' ? 19 : 90 - Math.max(...LATHE[k].map(([, y]) => y)))

export class Cradle {
  readonly el = document.createElement('div')
  private bobs: SVGGElement[]
  private raf = 0
  private t0 = performance.now()
  private amp = .34
  private lastSide = 0
  private key: SVGGElement
  private wind: HTMLElement
  private lit = 0
  private stopped = false
  constructor(private clack: (v: number) => void) {
    this.el.className = 'cradle'
    const xs = [-2, -1, 0, 1, 2].map(i => i * SPACING)
    const kinds = ['k', 'p', 'p', 'p', 'n']
    this.el.innerHTML = '<svg viewBox="-200 -14 400 262" aria-hidden="true"><defs>'
      + '<linearGradient id="cr-ivo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3d8"/><stop offset=".45" stop-color="#d9c49c"/><stop offset="1" stop-color="#6e5a3e"/></linearGradient>'
      + '<linearGradient id="cr-ebo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a3c30"/><stop offset=".5" stop-color="#1a1410"/><stop offset="1" stop-color="#050403"/></linearGradient>'
      + '<linearGradient id="cr-brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d79a"/><stop offset=".5" stop-color="#b8904a"/><stop offset="1" stop-color="#5e4520"/></linearGradient></defs>'
      + '<rect x="-150" y="-6" width="300" height="5" rx="2" fill="url(#cr-brass)"/>'
      + '<rect x="-150" y="-6" width="5" height="250" fill="url(#cr-brass)" opacity=".55"/><rect x="145" y="-6" width="5" height="250" fill="url(#cr-brass)" opacity=".55"/><rect x="146" y="66" width="30" height="8" fill="url(#cr-brass)" opacity=".8"/>'
      + xs.map((x, i) => '<g class="bob" transform="translate(' + x + ' 0)"><g class="sw">'
        + '<line x1="0" y1="0" x2="0" y2="' + (BASE - (90 - topOf(kinds[i])) * SCALE + 2).toFixed(1) + '" stroke="rgba(230,205,150,.55)" stroke-width=".8"/>'
        + '<g transform="translate(0 ' + (BASE - 90 * SCALE) + ') scale(' + SCALE + ')"><path d="' + silhouette(kinds[i]) + '" fill="url(#' + (i === 4 ? 'cr-ebo' : 'cr-ivo') + ')" stroke="rgba(255,236,200,.35)" stroke-width=".6"/>'
        + (i === 4 ? '<text class="q" x="0" y="58" text-anchor="middle">?</text><path class="gear" d="' + gearPath(11) + '" transform="translate(0 52)" fill="url(#cr-brass)" opacity="0"/>' : '')
        + '</g></g></g>').join('')
      + '<g class="key" transform="translate(176 70)"><circle r="6" fill="url(#cr-brass)"/><path d="M-4 -2 L-22 -9 A7 7 0 1 0 -22 9 L-4 2 Z M4 -2 L22 -9 A7 7 0 1 1 22 9 L4 2 Z" fill="url(#cr-brass)"/></g>'
      + '</svg><p class="cr-wind"></p>'
    this.bobs = [...this.el.querySelectorAll<SVGGElement>('.bob .sw')]
    this.key = this.el.querySelector('.key')!
    this.wind = this.el.querySelector('.cr-wind')!
    this.loop()
  }
  /** The search widened (range in rating points, null = no limit), others searching, and when the automaton comes. */
  update(range: number | null | undefined, others: number, since: number, botAt: number | undefined, now: number) {
    this.amp = range == null ? .62 : Math.min(.62, .3 + (range - 150) / 900)
    const lit = Math.max(0, Math.min(3, others))
    if (lit !== this.lit) { this.lit = lit; this.bobs.slice(1, 4).forEach((b, i) => b.style.opacity = i < lit ? '1' : '.32') }
    if (botAt) {
      const f = Math.max(0, Math.min(1, (now - since) / (botAt - since))), left = Math.max(0, Math.ceil((botAt - now) / 1000))
      this.key.setAttribute('transform', 'translate(176 70) rotate(' + (f * 720).toFixed(1) + ')')
      this.wind.textContent = left > 0 ? '사람이 오지 않으면 ' + left + '초 뒤 태엽을 다 감은 피아놀라가 앉습니다' : '피아놀라가 자리에 앉습니다'
    } else this.wind.textContent = ''
  }
  private loop() {
    if (this.stopped) return
    this.raf = requestAnimationFrame(() => this.loop())
    const t = (performance.now() - this.t0) / 1000, s = Math.sin(t * Math.PI / .8) // a beat every 0.8 s
    const side = s > 0 ? 1 : -1
    // the end pieces swing out and in; the middle ones only shiver at each contact
    this.bobs[0].setAttribute('transform', 'rotate(' + (s > 0 ? s * this.amp * 57.3 : 0).toFixed(2) + ')')
    this.bobs[4].setAttribute('transform', 'rotate(' + (s < 0 ? s * this.amp * 57.3 : 0).toFixed(2) + ')')
    if (side !== this.lastSide && this.lastSide !== 0) {
      this.clack(.25 + this.amp * .6)
      this.bobs.slice(1, 4).forEach(b => gsap.fromTo(b, { rotation: side * .6 }, { rotation: 0, duration: .25, ease: 'power2.out', svgOrigin: '0 0' }))
    }
    this.lastSide = side
  }
  /** The other chair is taken: the far piece lights (or turns out to be clockwork) and leaves its thread. */
  async matched(bot: boolean) {
    this.stopped = true; cancelAnimationFrame(this.raf)
    const far = this.bobs[4], body = far.querySelector('path') as SVGPathElement, q = far.querySelector('.q') as SVGTextElement, gear = far.querySelector('.gear') as SVGPathElement
    this.wind.textContent = bot ? '피아놀라가 앉았습니다' : '상대가 나타났습니다'
    const tl = gsap.timeline()
    tl.to(this.bobs[0], { rotation: 40, duration: .5, ease: 'power2.out', svgOrigin: '0 0' })
      .to(this.bobs[0], { rotation: 0, duration: .32, ease: 'power2.in', svgOrigin: '0 0', onComplete: () => this.clack(1) })
      .to(far, { rotation: -62, duration: .5, ease: 'power3.out', svgOrigin: '0 0' })
      .to(q, { opacity: 0, duration: .2 }, '<')
    if (bot) tl.to(gear, { opacity: 1, rotation: 180, transformOrigin: '50% 50%', duration: .8, ease: 'power2.out' }, '<').set(body, { attr: { fill: 'url(#cr-brass)' } }, '<.2')
    else tl.set(body, { attr: { fill: 'url(#cr-ivo)' } }, '<.2')
    tl.to(far.querySelector('line'), { opacity: 0, duration: .1 }) // the thread lets go
      .to(far, { y: -40, scale: 1.4, opacity: 0, duration: .55, ease: 'power2.in', svgOrigin: '0 0' })
    await tl.then()
  }
  destroy() { this.stopped = true; cancelAnimationFrame(this.raf); this.el.remove() }
}

// The purse (v1.7, v1.8): one display for 운동량 p and one way rewards are shown, for problems, feats, wins,
// discoveries and the shop alike. It listens to the wallet (wallet.on), so no caller has to remember to show anything:
// paying (wallet.ts) and showing (here) never share code.
//
// v1.8: money is on screen only where it is used. In the shop and 꾸미기 (body.gallery) the purse stands in the corner
// and rewards fly into it as coins. Everywhere else there is no purse: a reward is struck into the result it belongs
// to (the solved problem's card, the game's record, a feat's line), as a coin and a counted "+n", with the sound of
// struck metal. A result says where with a [data-reward] slot; without one the reward is struck beside the last toast.
//
// A reward is a handful of coins: they burst out where the reward was earned, hang for a breath, then fly in a
// curve into the purse, one after another. Each arrival bumps the purse, ticks a rising note and counts the number
// up by its share; rewards that arrive while coins are still flying join the same run (the "+" label adds up and the
// count keeps climbing) instead of starting a second show. Spending counts down without coins.
// The coin is the game's own: a milled rim, two arcs meeting head on (a collision), and an italic p with its
// vector arrow (momentum is a vector).
import { wallet } from './wallet'

// v1.8: a struck coin. A reeded edge, a raised rim lit from the upper left, a satin field inside a ring of beads, and the
// device in relief (each line drawn three times: a shadow below right, a highlight above left, the face between):
// an italic p under its vector arrow.
const RELIEF = (d: string, w: number) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="${w}"><path d="${d}" stroke="#5b3d0f" transform="translate(.7 .9)"/><path d="${d}" stroke="#fff3cf" transform="translate(-.5 -.6)" stroke-opacity=".85"/><path d="${d}" stroke="#c99743"/></g>`
const P_GLYPH = 'M-3.5 -6 L-8.5 15 M-3.2 -5.6 C1 -8.6 9.6 -8.2 8.4 -1.6 C7.4 3.8 0.6 5 -5.4 2.6'
export const COIN_SVG = (size: number) => `<svg viewBox="-32 -32 64 64" width="${size}" height="${size}" aria-hidden="true">
<defs><linearGradient id="c8r" x1="-20" y1="-30" x2="20" y2="30" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff2c4"/><stop offset=".45" stop-color="#d9ab55"/><stop offset="1" stop-color="#7a5519"/></linearGradient>
<radialGradient id="c8f" cx="-6" cy="-8" r="34" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#f3d38c"/><stop offset=".6" stop-color="#d2a14c"/><stop offset="1" stop-color="#a9782c"/></radialGradient></defs>
<circle r="31.5" fill="#4d330b"/><circle r="30.5" fill="url(#c8r)"/>
<circle r="30" fill="none" stroke="#5b3d0f" stroke-opacity=".5" stroke-width="2" stroke-dasharray=".9 1.2"/>
<circle r="25.5" fill="#6b4a14"/><circle r="24.6" fill="url(#c8f)"/>
<circle r="24.6" fill="none" stroke="#fff0c4" stroke-opacity=".35" stroke-width=".8" transform="translate(.6 .8)"/>
<g fill="#b8873a" stroke="#fff0c4" stroke-opacity=".45" stroke-width=".35"><circle cx="21.20" cy="0.00" r=".85"/><circle cx="20.67" cy="4.72" r=".85"/><circle cx="19.10" cy="9.20" r=".85"/><circle cx="16.57" cy="13.22" r=".85"/><circle cx="13.22" cy="16.57" r=".85"/><circle cx="9.20" cy="19.10" r=".85"/><circle cx="4.72" cy="20.67" r=".85"/><circle cx="0.00" cy="21.20" r=".85"/><circle cx="-4.72" cy="20.67" r=".85"/><circle cx="-9.20" cy="19.10" r=".85"/><circle cx="-13.22" cy="16.57" r=".85"/><circle cx="-16.57" cy="13.22" r=".85"/><circle cx="-19.10" cy="9.20" r=".85"/><circle cx="-20.67" cy="4.72" r=".85"/><circle cx="-21.20" cy="0.00" r=".85"/><circle cx="-20.67" cy="-4.72" r=".85"/><circle cx="-19.10" cy="-9.20" r=".85"/><circle cx="-16.57" cy="-13.22" r=".85"/><circle cx="-13.22" cy="-16.57" r=".85"/><circle cx="-9.20" cy="-19.10" r=".85"/><circle cx="-4.72" cy="-20.67" r=".85"/><circle cx="-0.00" cy="-21.20" r=".85"/><circle cx="4.72" cy="-20.67" r=".85"/><circle cx="9.20" cy="-19.10" r=".85"/><circle cx="13.22" cy="-16.57" r=".85"/><circle cx="16.57" cy="-13.22" r=".85"/><circle cx="19.10" cy="-9.20" r=".85"/><circle cx="20.67" cy="-4.72" r=".85"/></g>
${RELIEF('M-7 -13.5 H7 M3.2 -16.8 L7.4 -13.5 L3.2 -10.2', 2.1)}
${RELIEF(P_GLYPH, 3.2)}
</svg>`

interface Sound { coin(i: number): void; tick(): void; mint(n?: number): void }
const ease = (u: number) => u * u * (3 - 2 * u)

export class Purse {
  readonly el: HTMLDivElement
  private num: HTMLSpanElement
  private plus: HTMLSpanElement
  private shown: number
  private target: number
  private flying = 0
  private run = 0
  private plusT = 0
  private raf = 0
  private quiet = false
  /** rewards waiting to be struck into the result they belong to (outside the shop) */
  private due = 0
  private dueT = 0
  private struck: { el: HTMLElement; n: number; shown: number; raf: number } | null = null
  /** where the next reward comes from (screen px); used once, then the default (the middle of the screen) */
  private source: { x: number; y: number } | null = null

  constructor(private sound: Sound) {
    this.shown = this.target = wallet.balance
    this.el = document.createElement('div'); this.el.id = 'purse'
    this.el.innerHTML = `<i class="coin">${COIN_SVG(22)}</i><span class="n"></span><span class="plus"></span>`
    this.num = this.el.querySelector('.n')!; this.plus = this.el.querySelector('.plus')!
    document.body.appendChild(this.el)
    this.paint()
    wallet.on((p, delta) => this.onChange(p, delta))
  }
  /** The next reward bursts out of this point (e.g. the solved board, the feat's line). */
  from(x: number, y: number) { this.source = { x, y } }
  /** Hidden (the ending, the title's quiet moments): rewards still count, silently. */
  hide(h: boolean) { this.el.classList.toggle('off', h); this.quiet = h }

  private paint() { this.num.textContent = Math.round(this.shown).toLocaleString() }
  private onChange(p: number, delta: number) {
    if (delta < 0) { this.target = p; this.el.classList.remove('spend'); void this.el.offsetWidth; this.el.classList.add('spend'); this.count(); return }
    this.target = p
    if (!document.body.classList.contains('gallery')) { this.shown = p; this.paint(); this.source = null; if (!this.quiet) this.strike(delta); return }
    if (this.quiet || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.shown = p; this.paint(); return }
    // the "+" label adds up while a run is going
    this.run = (this.flying > 0 || performance.now() - this.plusT < 1400 ? this.run : 0) + delta
    this.plusT = performance.now()
    this.plus.textContent = '+' + this.run.toLocaleString(); this.el.classList.add('earn')
    const n = Math.max(3, Math.min(14, Math.round(Math.sqrt(delta) * 1.2) + 2)), share = delta / n
    const src = this.source ?? { x: innerWidth / 2, y: innerHeight * .46 }; this.source = null
    for (let i = 0; i < n; i++) this.coin(src, i, n, share)
  }
  private coin(src: { x: number; y: number }, i: number, n: number, share: number) {
    this.flying++
    const c = document.createElement('i'); c.className = 'flycoin'; c.innerHTML = COIN_SVG(24)
    document.body.appendChild(c)
    const a = Math.random() * Math.PI * 2, burst = 40 + Math.random() * 70
    const p1 = { x: src.x + Math.cos(a) * burst, y: src.y + Math.sin(a) * burst * .7 - 20 }
    const t0 = performance.now(), hang = 260 + i * 55, fly = 520 + Math.random() * 120, spin = 2 + Math.random() * 3
    const step = (now: number) => {
      const r = this.el.querySelector('.coin')!.getBoundingClientRect(), goal = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      const t = now - t0
      let x: number, y: number, s = 1
      if (t < 200) { const u = 1 - (1 - t / 200) ** 3; x = src.x + (p1.x - src.x) * u; y = src.y + (p1.y - src.y) * u; s = .4 + .6 * u }
      else if (t < hang) { x = p1.x; y = p1.y + Math.sin((t - 200) / 90) * 2 }
      else {
        // a curve into the purse: out and up first, then accelerating in (ease-in on the last stretch)
        const u = Math.min(1, (t - hang) / fly), k = u * u * (1.6 - .6 * u)
        const cx = (p1.x + goal.x) / 2 + (p1.x < goal.x ? -60 : 60), cy = Math.min(p1.y, goal.y) - 120
        x = (1 - k) * (1 - k) * p1.x + 2 * (1 - k) * k * cx + k * k * goal.x
        y = (1 - k) * (1 - k) * p1.y + 2 * (1 - k) * k * cy + k * k * goal.y
        s = 1 - .45 * ease(u)
        if (u >= 1) { c.remove(); this.arrive(i, share); return }
      }
      c.style.transform = `translate(${x - 12}px,${y - 12}px) scale(${s}) scaleX(${Math.cos(t / 1000 * spin * Math.PI)})`
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  private arrive(i: number, share: number) {
    this.flying--
    this.shown = Math.min(this.target, this.shown + share)
    if (this.flying === 0) this.shown = this.target
    this.paint()
    this.sound.coin(i)
    this.el.classList.remove('bump'); void this.el.offsetWidth; this.el.classList.add('bump')
    if (this.flying === 0) window.setTimeout(() => { if (this.flying === 0 && performance.now() - this.plusT > 1300) this.el.classList.remove('earn') }, 1500)
  }
  /** A reward outside the shop: gathered for a moment (a solve pays the problem, a feat and a discovery together),
   *  then struck into the result on screen. */
  private strike(delta: number) {
    this.due += delta
    clearTimeout(this.dueT)
    this.dueT = window.setTimeout(() => this.place(), 380)
  }
  private place(tries = 0) {
    const slots = [...document.querySelectorAll<HTMLElement>('[data-reward]')].filter(e => (e.parentElement ?? e).offsetParent !== null)
    let slot = slots[slots.length - 1]
    // a result that is still being drawn gets a moment; then the last toast, then a mark of its own
    if (!slot && tries < 6) { this.dueT = window.setTimeout(() => this.place(tries + 1), 250); return }
    if (!slot) { const t = document.getElementById('toast'); if (t && t.offsetParent !== null) { slot = document.createElement('span'); slot.dataset.reward = ''; t.appendChild(slot) } }
    if (!slot) { slot = document.createElement('div'); slot.className = 'reward-float'; slot.dataset.reward = ''; document.body.appendChild(slot); window.setTimeout(() => slot!.remove(), 3200) }
    const n = this.due; this.due = 0
    if (this.struck && this.struck.el.isConnected && slot.contains(this.struck.el)) { this.struck.n += n; this.count2(); this.sound.mint(2); return }
    const el = document.createElement('span'); el.className = 'reward'; el.innerHTML = `<i class="coin">${COIN_SVG(26)}</i><b>+0</b><small>p</small>`
    slot.appendChild(el)
    this.struck = { el, n, shown: 0, raf: 0 }
    window.setTimeout(() => { this.sound.mint(Math.min(5, 1 + Math.round(Math.sqrt(n) / 3))); this.count2() }, 160)
  }
  /** the struck "+n" counts up to the reward */
  private count2() {
    const st = this.struck; if (!st) return
    cancelAnimationFrame(st.raf)
    const from = st.shown, to = st.n, t0 = performance.now(), dur = 650, b = st.el.querySelector('b')!
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / dur); st.shown = Math.round(from + (to - from) * ease(u)); b.textContent = '+' + st.shown.toLocaleString()
      if (u < 1) st.raf = requestAnimationFrame(step)
    }
    st.raf = requestAnimationFrame(step)
  }
  /** count toward the target without coins (spending) */
  private count() {
    cancelAnimationFrame(this.raf)
    const from = this.shown, to = this.target, t0 = performance.now(), dur = 520
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / dur); this.shown = from + (to - from) * ease(u); this.paint()
      if (u < 1) this.raf = requestAnimationFrame(step)
    }
    this.sound.tick(); this.raf = requestAnimationFrame(step)
  }
}

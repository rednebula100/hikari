// The purse (v1.7): one display for 운동량 p and one way rewards reach it, for problems, feats, wins, discoveries
// and the shop alike. It listens to the wallet (wallet.on), so no caller has to remember to show anything.
//
// A reward is a handful of coins: they burst out where the reward was earned, hang for a breath, then fly in a
// curve into the purse, one after another. Each arrival bumps the purse, ticks a rising note and counts the number
// up by its share; rewards that arrive while coins are still flying join the same run (the "+" label adds up and the
// count keeps climbing) instead of starting a second show. Spending counts down without coins.
// The coin is the game's own: a milled rim, two arcs meeting head on (a collision), and an italic p with its
// vector arrow (momentum is a vector).
import { wallet } from './wallet'

export const COIN_SVG = (size: number) => `<svg viewBox="-32 -32 64 64" width="${size}" height="${size}" aria-hidden="true">
<defs><radialGradient id="cg" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff1c9"/><stop offset=".45" stop-color="#e3bd6c"/><stop offset="1" stop-color="#8a6326"/></radialGradient></defs>
<circle r="30" fill="url(#cg)"/><circle r="30" fill="none" stroke="#6d4c1a" stroke-width="2" stroke-dasharray="2.2 2.4"/>
<circle r="24.5" fill="none" stroke="#7a5620" stroke-width="1.4" opacity=".8"/>
<path d="M-19 -6 A20 20 0 0 1 -6 -19" fill="none" stroke="#5b3e12" stroke-width="2.6" stroke-linecap="round"/>
<path d="M19 6 A20 20 0 0 1 6 19" fill="none" stroke="#5b3e12" stroke-width="2.6" stroke-linecap="round"/>
<text x="0" y="10" text-anchor="middle" font-family="'Cambria Math','Times New Roman',serif" font-style="italic" font-weight="700" font-size="30" fill="#4a3210">p</text>
<path d="M-6 -15 H6 M2.5 -18 L6.5 -15 L2.5 -12" fill="none" stroke="#4a3210" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`

interface Sound { coin(i: number): void; tick(): void }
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

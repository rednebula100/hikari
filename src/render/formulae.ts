// Formulas in the air (v1.7). The board's chalk carries only what the player needs to decide (where pieces go, which
// fall); the physics behind it is shown here, apart, as an effect: equations that condense out of the air beside an
// event, compute (their numerals run through digits before settling on the engine's value), drift, and come apart
// into motes that rise and go out. They are never words, never on the board surface, never over the line of play
// (placement avoids the run-up and the other formulas), and never more than a few at once.
//
// Every formula is real and uses the engine's numbers (c = 4 squares per turn, masses p1 n3 b3 r5 q9 k10):
//   β = v/c, γ = 1/√(1−β²), p = γmv          the run-up of a blow (collide.ts runSpeed: hyperbolic motion)
//   Σp = Σp′                                 momentum is conserved at every contact
//   u ⊕ v = (u+v)/(1+uv/c²)                  relativistic velocity addition (why nothing reaches c)
//   E = γmc², Δp = J                         a knight's landing, a wall's blow
import * as T from 'three'

type V3 = T.Vector3
interface Formula {
  sprite: T.Sprite; tex: T.CanvasTexture; g: CanvasRenderingContext2D; canvas: HTMLCanvasElement
  text: string; settle: number[]; born: number; life: number; vel: V3; anchor: V3; w: number; h: number
  lastDraw: number; dissolved: boolean; hue: string; tag: string
}
const POOL = '0123456789βγπΣΔ√∞±'
const MOTES = 900

export class Formulae {
  readonly group = new T.Group()
  private list: Formula[] = []
  private motes: T.Points
  private mPos = new Float32Array(MOTES * 3); private mCol = new Float32Array(MOTES * 4); private mVel = new Float32Array(MOTES * 3); private mLife = new Float32Array(MOTES)
  private mNext = 0
  on = true
  reduced = false
  /** the line of play to keep clear (world x,z segment), set while a move is previewed or played */
  avoid: [number, number, number, number] | null = null
  /** where the pieces stand (world x, z): a formula never hangs in front of one */
  pieces: [number, number][] = []

  constructor(private camera: T.Camera, private surface: number) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(this.mPos, 3).setUsage(T.DynamicDrawUsage))
    geo.setAttribute('color', new T.BufferAttribute(this.mCol, 4).setUsage(T.DynamicDrawUsage))
    this.motes = new T.Points(geo, new T.PointsMaterial({ size: .045, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, sizeAttenuation: true }))
    this.motes.frustumCulled = false; this.motes.renderOrder = 8
    this.group.add(this.motes)
    // one permanent, invisible formula keeps the sprite program compiled (a first formula must not stall a frame)
    this.emit(new T.Vector3(0, surface - 1, 0), " ", { life: 1e9, quiet: true }) // under the table top: drawn, never seen
  }

  /**
   * A formula near `at` (world). `text` may hold numbers: they run through digits and settle left to right.
   * delay ms before it condenses; life ms before it dissolves.
   */
  emit(at: V3, text: string, o: { delay?: number; life?: number; hue?: string; size?: number; quiet?: boolean; tag?: string; lift?: number } = {}) {
    if (!o.quiet && (!this.on || !text.trim())) return
    const size = o.size ?? 1
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!
    const font = `italic ${Math.round(46 * size)}px "Cambria Math","STIX Two Math","Latin Modern Math","Times New Roman",serif`
    g.font = font
    const tw = Math.ceil(g.measureText(text).width) + 40
    canvas.width = Math.max(16, tw); canvas.height = Math.round(76 * size)
    const tex = new T.CanvasTexture(canvas); tex.colorSpace = T.SRGBColorSpace
    const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending, toneMapped: false, opacity: 0 })
    const sprite = new T.Sprite(mat); sprite.renderOrder = 9
    const k = .0062 // world units per canvas pixel
    const w = canvas.width * k, h = canvas.height * k
    sprite.scale.set(w, h, 1)
    const now = performance.now() + (o.delay ?? 0)
    const settle = [...text].map((ch, i) => /[0-9]/.test(ch) ? 220 + i * 16 + Math.random() * 90 : 80 + i * 18)
    const f: Formula = { sprite, tex, g, canvas, text, settle, born: now, life: o.life ?? 2600, vel: new T.Vector3((Math.random() - .5) * .05, .1, (Math.random() - .5) * .05), anchor: at.clone(), w, h, lastDraw: -1, dissolved: false, hue: o.hue ?? '#ffe6b8', tag: o.tag ?? '' }
    sprite.position.copy(o.quiet ? at : this.place(at, w, h, o.lift ?? 0))
    this.group.add(sprite); this.list.push(f)
    // at most five in the air: the oldest comes apart early
    const live = this.list.filter(x => !x.dissolved && x.text.trim())
    if (live.length > 5) live[0].life = Math.min(live[0].life, performance.now() - live[0].born + 1)
    this.draw(f, 0)
  }

  /** Let the formulas of one owner come apart now (a new preview replaces the old one's numbers). */
  release(tag: string) {
    const now = performance.now()
    for (const f of this.list) if (f.tag === tag && !f.dissolved) { if (f.born > now) f.born = now - 1e4; f.life = Math.min(f.life, now - f.born) }
  }
  /** Clear everything at once (a new board). */
  clear() {
    for (const f of this.list.slice(1)) this.drop(f)
    this.list = this.list.slice(0, 1)
    this.mLife.fill(0); this.mCol.fill(0)
    ;(this.motes.geometry.getAttribute('color') as T.BufferAttribute).needsUpdate = true
  }

  /** Where to put a formula of world size w×h near `at`: above the board, off the line of play, off the others. */
  private place(at: V3, w: number, h: number, lift: number): V3 {
    const cam = this.camera, right = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).setY(0).normalize()
    let best = at.clone(), score = Infinity
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2, r = .7 + (i % 3) * .35
      const p = at.clone().addScaledVector(right, Math.cos(a) * r).setY(this.surface + .9 + lift + Math.max(0, Math.sin(a)) * .55 + (i % 2) * .25)
      p.z += Math.sin(a) * r * .5
      let s = 0
      for (const f of this.list) {
        if (f.dissolved || !f.text.trim()) continue
        const d = f.sprite.position.distanceTo(p), need = (f.w + w) * .5
        if (d < need) s += (need - d) * 10
      }
      if (this.avoid) { // the line of play, seen from above
        const [x0, z0, x1, z1] = this.avoid, dx = x1 - x0, dz = z1 - z0, L = dx * dx + dz * dz || 1
        const u = Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.z - z0) * dz) / L)), qx = x0 + dx * u - p.x, qz = z0 + dz * u - p.z
        const dist = Math.hypot(qx, qz); if (dist < .6) s += (.6 - dist) * 6
      }
      // seen from the seat, a formula's span must not cover a piece standing below it
      for (const [px, pz] of this.pieces) {
        const along = Math.abs((p.x - px) * right.x + (p.z - pz) * right.z), depth = Math.abs((p.x - px) * right.z - (p.z - pz) * right.x)
        if (along < w * .5 + .25 && depth < .7 && p.y < this.surface + 1.7) s += 1.5
      }
      s += Math.abs(p.x) > 4.6 || Math.abs(p.z) > 4.6 ? 2 : 0 // keep near the board
      s += r * .2
      if (s < score) { score = s; best = p }
    }
    return best
  }

  private draw(f: Formula, age: number) {
    const g = f.g, c = f.canvas
    g.clearRect(0, 0, c.width, c.height)
    g.font = `italic ${Math.round(c.height * .6)}px "Cambria Math","STIX Two Math","Latin Modern Math","Times New Roman",serif`
    g.textBaseline = 'middle'
    let x = 20
    const chars = [...f.text]
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i], t = f.settle[i]
      const showAt = i * 22, a = Math.max(0, Math.min(1, (age - showAt) / 160))
      let glyph = ch
      if (/[0-9]/.test(ch) && age < t && !this.reduced) glyph = POOL[Math.floor(Math.random() * 10)]
      else if (age < t * .55 && ch !== ' ' && !/[0-9.]/.test(ch) && !this.reduced && Math.random() < .3) glyph = POOL[10 + Math.floor(Math.random() * (POOL.length - 10))]
      const wch = g.measureText(ch).width
      if (a > 0) {
        g.globalAlpha = a
        g.shadowColor = f.hue; g.shadowBlur = 14
        g.fillStyle = age < t ? '#fff6e0' : f.hue
        g.fillText(glyph, x, c.height / 2 + (1 - a) * 6)
        g.shadowBlur = 0
      }
      x += wch
    }
    g.globalAlpha = 1
    f.tex.needsUpdate = true
  }

  /** Come apart: sample the lit pixels into motes that rise, spread and go out. */
  private dissolve(f: Formula) {
    f.dissolved = true
    if (this.reduced) return
    const { canvas: c, g } = f, img = g.getImageData(0, 0, c.width, c.height).data
    const right = new T.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new T.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1)
    const col = new T.Color(f.hue)
    let n = 0
    for (let tries = 0; tries < 2400 && n < 70; tries++) {
      const px = Math.floor(Math.random() * c.width), py = Math.floor(Math.random() * c.height)
      if (img[(py * c.width + px) * 4 + 3] < 120) continue
      const i = this.mNext; this.mNext = (this.mNext + 1) % MOTES; n++
      const p = f.sprite.position.clone().addScaledVector(right, (px / c.width - .5) * f.w).addScaledVector(up, (.5 - py / c.height) * f.h)
      this.mPos.set([p.x, p.y, p.z], i * 3)
      this.mVel.set([(Math.random() - .5) * .25 + right.x * .15, .25 + Math.random() * .35, (Math.random() - .5) * .25], i * 3)
      this.mCol.set([col.r, col.g, col.b, .9], i * 4); this.mLife[i] = .9 + Math.random() * .8
    }
  }
  private drop(f: Formula) { this.group.remove(f.sprite); f.tex.dispose(); f.sprite.material.dispose() }

  /** One frame (dt seconds). Returns whether anything is still in the air. */
  update(dt: number) {
    const now = performance.now()
    let live = false
    for (const f of this.list) {
      if (!f.text.trim()) continue
      const age = now - f.born
      if (age < 0) continue
      live = true
      const mat = f.sprite.material
      if (!f.dissolved) {
        // condense, compute, hold; then dissolve
        const settled = age > Math.max(...f.settle) + 200
        if (!settled && now - f.lastDraw > 45) { this.draw(f, age); f.lastDraw = now }
        else if (settled && f.lastDraw >= 0 && f.lastDraw < f.born + Math.max(...f.settle) + 200) { this.draw(f, 1e9); f.lastDraw = now }
        mat.opacity = Math.min(1, age / 220) * .92
        f.sprite.position.addScaledVector(f.vel, dt)
        f.vel.multiplyScalar(Math.exp(-dt * .6))
        if (age > f.life) this.dissolve(f)
      } else {
        mat.opacity = Math.max(0, mat.opacity - dt * (this.reduced ? 3 : 5))
        f.sprite.position.y += dt * .15
      }
    }
    const gone = this.list.filter(f => f.dissolved && f.sprite.material.opacity <= 0)
    for (const f of gone) this.drop(f)
    if (gone.length) this.list = this.list.filter(f => !gone.includes(f))
    // motes: rise with a little drag, flicker, go out
    let motes = false
    for (let i = 0; i < MOTES; i++) {
      if (this.mLife[i] <= 0) continue
      motes = true
      this.mLife[i] -= dt
      const k = i * 3
      this.mVel[k] *= Math.exp(-dt * 1.4); this.mVel[k + 2] *= Math.exp(-dt * 1.4); this.mVel[k + 1] *= Math.exp(-dt * .8)
      this.mPos[k] += this.mVel[k] * dt; this.mPos[k + 1] += this.mVel[k + 1] * dt; this.mPos[k + 2] += this.mVel[k + 2] * dt
      this.mCol[i * 4 + 3] = Math.max(0, Math.min(.9, this.mLife[i])) * (.75 + .25 * Math.sin(now / 60 + i))
    }
    if (motes) {
      ;(this.motes.geometry.getAttribute('position') as T.BufferAttribute).needsUpdate = true
      ;(this.motes.geometry.getAttribute('color') as T.BufferAttribute).needsUpdate = true
    }
    return live || motes
  }
}

/** Numbers as the formulas print them: two significant decimals, no trailing zeros noise. */
export const fmt = (x: number, d = 2) => (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(d)).replace('-', '−')

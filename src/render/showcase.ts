// The display case of the shop and of 꾸미기: every item is shown as itself, in 3D, turning slowly on a little brass
// pedestal (a set: its white king and black pawn; a board: a two-by-two sample of its squares). Each item is drawn into
// the rectangle of its own cell in the HTML grid. It has its own transparent canvas laid over the panel (the panel's
// glass would dim anything drawn underneath it); the canvas exists only while a case is open.
import * as T from 'three'
import { latheSet, boardTheme, tableMaterial, type PieceStyle, type BoardStyle } from './looks'
import type { ChessSet } from './assets'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export interface ShowItem { id: string; kind: 'pieces' | 'board'; style: string; el: HTMLElement }
export class Showcase {
  private scene = new T.Scene()
  private cam = new T.PerspectiveCamera(30, 1, .1, 50)
  private items: { it: ShowItem; obj: T.Group; spin: number; hover: boolean }[] = []
  active = false
  private renderer: T.WebGLRenderer | null = null
  constructor(_main: T.WebGLRenderer, _env: T.Texture | null, private set: ChessSet) {
    this.scene.environmentIntensity = .7
    const key = new T.SpotLight(0xffe2b8, 60, 20, .6, .7, 1.4); key.position.set(2, 5, 3); this.scene.add(key, key.target)
    const rim = new T.DirectionalLight(0x8fb6ff, .8); rim.position.set(-3, 2, -3); this.scene.add(rim, new T.HemisphereLight(0x8090a0, 0x201810, .5))
    this.cam.position.set(0, 1.05, 2.35); this.cam.lookAt(0, .5, 0)
  }
  /** Show these items (each in its own cell element). */
  show(items: ShowItem[]) {
    this.clear()
    const kh = (() => { const b = new T.Box3().setFromObject(this.set.make('k', 'w')); return b.max.y - b.min.y })()
    for (const it of items) {
      const obj = new T.Group()
      const pedestal = new T.Mesh(new T.CylinderGeometry(.62, .7, .08, 48), new T.MeshStandardMaterial({ color: 0xb08a4a, metalness: .95, roughness: .3 }))
      pedestal.position.y = -.04; obj.add(pedestal)
      if (it.kind === 'pieces') {
        const make = it.style === 'abg' ? (k: 'k' | 'p', s: 'w' | 'b') => this.set.make(k, s) : latheSet(it.style as Exclude<PieceStyle, 'abg'>, kh)
        const k = make('k', 'w'), p = make('p', 'b'), s = 1 / kh * 1.15
        k.scale.multiplyScalar(s); k.position.x = -.22; p.scale.multiplyScalar(s); p.position.x = .3
        obj.add(k, p)
      } else {
        const th = boardTheme(it.style as BoardStyle), marble = tableMaterial('marble')
        const L = th?.light ?? new T.MeshStandardMaterial({ color: 0xe8e2d8, roughness: .3 }), D = th?.dark ?? marble
        for (const m of [th?.light, th?.dark]) for (const t of Object.values(m ?? {})) if (t instanceof T.Texture && t.userData.tiles) t.repeat.setScalar(1 / t.userData.tiles) // an atlas: one square's share
        for (let i = 0; i < 4; i++) { const m = new T.Mesh(new T.BoxGeometry(.46, .08, .46), (i === 0 || i === 3) ? L : D); m.position.set((i % 2 - .5) * .46, .04, (Math.floor(i / 2) - .5) * .46); obj.add(m) }
        const fr = new T.Mesh(new T.BoxGeometry(1.06, .06, 1.06), new T.MeshStandardMaterial({ color: th?.frameTint ?? 0x2a3330, roughness: .4 })); fr.position.y = .01; obj.add(fr)
        obj.rotation.x = .15
      }
      obj.traverse(o => { o.frustumCulled = false })
      this.scene.add(obj); obj.visible = false
      const rec = { it, obj, spin: Math.random() * Math.PI * 2, hover: false }
      it.el.addEventListener('pointerenter', () => { rec.hover = true }); it.el.addEventListener('pointerleave', () => { rec.hover = false })
      this.items.push(rec)
    }
    this.active = items.length > 0
  }
  clear() {
    for (const r of this.items) this.scene.remove(r.obj); this.items = []; this.active = false
    if (this.renderer) { this.renderer.domElement.remove(); this.renderer.dispose(); this.renderer = null }
  }
  private ensure() {
    if (this.renderer) return this.renderer
    const r = new T.WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
    r.toneMapping = T.ACESFilmicToneMapping; r.outputColorSpace = T.SRGBColorSpace; r.setClearColor(0x000000, 0)
    Object.assign(r.domElement.style, { position: 'fixed', inset: '0', zIndex: '7', pointerEvents: 'none' })
    document.body.append(r.domElement)
    const pm = new T.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose()
    return this.renderer = r
  }
  /** Draw every item into its cell (called after the main render). */
  render(dt: number) {
    if (!this.active) return
    const r = this.ensure(), W = innerWidth, H = innerHeight
    if (r.domElement.width !== Math.round(W * r.getPixelRatio()) || r.domElement.height !== Math.round(H * r.getPixelRatio())) r.setSize(W, H, false)
    Object.assign(r.domElement.style, { width: W + 'px', height: H + 'px' })
    const canvas = { left: 0, top: 0, bottom: H, width: W, height: H }
    r.setScissorTest(false); r.clear()
    const auto = r.autoClear; r.autoClear = false; r.setScissorTest(true)
    for (const x of this.items) {
      const b = x.it.el.querySelector('.sc-view')?.getBoundingClientRect() ?? x.it.el.getBoundingClientRect()
      if (b.width < 4 || b.bottom < canvas.top || b.top > canvas.bottom) continue
      x.spin += dt * (x.hover ? 1.6 : .35); x.obj.rotation.y = x.spin
      const left = b.left - canvas.left, bottom = canvas.bottom - b.bottom
      r.setViewport(left, bottom, b.width, b.height); r.setScissor(left, bottom, b.width, b.height)
      this.cam.aspect = b.width / b.height; this.cam.updateProjectionMatrix()
      for (const y of this.items) y.obj.visible = y === x
      r.clearDepth(); r.render(this.scene, this.cam)
    }
    r.setScissorTest(false); r.setViewport(0, 0, canvas.width, canvas.height); r.autoClear = auto
  }
}

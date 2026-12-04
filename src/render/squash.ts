// Squash and stretch at a collision (v1.7). Visual only: the engine has already decided where every body goes.
//
// Each piece model gets one extra group between itself and its meshes, whose matrix is set by hand to
//   M = Ry(θ) · diag(sa, sy, sp) · Ry(−θ)
// so the deformation is along any horizontal axis (a diagonal blow squashes along the diagonal, which a plain
// object.scale on x or z could never do) and pivots on the base (the piece stays standing on its square).
// The strain is a damped spring (about 5 Hz, ζ about .35: one clear rebound, a smaller second, then still), driven
// by impulses from the engine's contacts (Δv, scaled down by mass), so a pawn hit by a queen wobbles like set pudding
// and a queen nudged by a pawn barely moves. Volume is kept: what the axis loses comes out sideways and upward.
// The relativistic length contraction (1/γ along the motion) goes through the same matrix, eased so it never jumps.
import * as T from 'three'

interface State { ax: number; az: number; x: number; v: number; k: number; kGoal: number; vertical: boolean }
/** what a piece set feels like under a blow: softness scales the strain, hz its spring, zeta its damping */
export interface Give { soft: number; hz: number; zeta: number }

export class Squash {
  private states = new Map<T.Object3D, State>()
  private m = new T.Matrix4(); private r = new T.Matrix4(); private ri = new T.Matrix4(); private s = new T.Matrix4()
  private q = new T.Quaternion(); private d = new T.Vector3()
  give: Give = { soft: 1, hz: 5, zeta: .35 }
  /** time runs slower during a collision's slow motion */
  warp = 1

  /** Put the deform group into a fresh piece model (once). The first original child stays reachable as `inner`. */
  static wrap(o: T.Object3D) {
    if (o.userData.squash) return
    const g = new T.Group(); g.name = 'squash'; g.matrixAutoUpdate = false
    const kids = [...o.children]; o.userData.inner = kids[0]
    for (const k of kids) g.add(k)
    o.add(g); o.userData.squash = g
  }
  /** A blow along the horizontal direction `dir` (or vertical, for a landing): `dv` is the change of speed in
   *  squares per turn, `mass` the piece's mass. Several blows in a row add up (a chain shakes the middle body twice). */
  hit(o: T.Object3D, dir: T.Vector3 | null, dv: number, mass: number) {
    if (!o.userData.squash || !dv) return
    const st = this.state(o)
    if (dir) { const l = Math.hypot(dir.x, dir.z) || 1; st.ax = dir.x / l; st.az = dir.z / l; st.vertical = false } else st.vertical = true
    // saturating: a pawn struck by a queen gives visibly, but never flattens into a cartoon (measured in the browser:
    // a linear law with a hard clamp pinned pawns at 64% for a tenth of a second in a chain, which read as a glitch)
    const w = 2 * Math.PI * this.give.hz, peak = .15 * this.give.soft
    const amp = w * peak * Math.tanh(Math.abs(dv) * 3 / (mass + 2) / 3.2)
    st.v = Math.max(-w * peak * 1.2, st.v - amp) // a blow compresses first; a chain of blows adds, up to a ceiling
  }
  /** Length contraction along `dir` toward `k` (= 1/γ); k = 1 lets it relax. */
  contract(o: T.Object3D, dir: T.Vector3, k: number) {
    if (!o.userData.squash) return
    const st = this.state(o)
    if (st.x === 0 && st.v === 0) { const l = Math.hypot(dir.x, dir.z) || 1; st.ax = dir.x / l; st.az = dir.z / l; st.vertical = false }
    st.kGoal = k
  }
  /** Back to rest at once (a board replaced, a piece thrown into the physics world). */
  reset(o?: T.Object3D) {
    const list = o ? [o] : [...this.states.keys()]
    for (const x of list) { const g = x.userData.squash as T.Object3D | undefined; if (g) { g.matrix.identity(); g.matrixWorldNeedsUpdate = true } this.states.delete(x) }
  }
  private state(o: T.Object3D) {
    let st = this.states.get(o)
    if (!st) { st = { ax: 1, az: 0, x: 0, v: 0, k: 1, kGoal: 1, vertical: false }; this.states.set(o, st) }
    return st
  }
  /** One frame. Returns whether anything still moves. */
  update(dt: number) {
    if (!this.states.size) return false
    const h = Math.min(.05, dt) * this.warp, w = 2 * Math.PI * this.give.hz, z = this.give.zeta
    for (const [o, st] of this.states) {
      if (!o.parent) { this.states.delete(o); continue }
      // semi-implicit Euler in small steps: stable for a stiff spring at a low frame rate
      const n = Math.max(1, Math.ceil(h / .004)), dh = h / n
      for (let i = 0; i < n; i++) { st.v += (-w * w * st.x - 2 * z * w * st.v) * dh; st.x += st.v * dh }
      st.x = Math.max(-.6, Math.min(.6, st.x))
      st.k += (st.kGoal - st.k) * (1 - Math.exp(-h * 18)) // eased contraction: a speed change at a contact does not snap
      const still = Math.abs(st.x) < 1e-3 && Math.abs(st.v) < 1e-2 && Math.abs(st.k - 1) < 1e-3 && st.kGoal === 1
      const g = o.userData.squash as T.Object3D
      if (still) { g.matrix.identity(); g.matrixWorldNeedsUpdate = true; this.states.delete(o); continue }
      const e = 1 + .24 * Math.tanh(st.x / .24) // soft limit: the shape eases into its extreme instead of hitting a wall
      if (st.vertical) {
        this.m.makeScale(e ** -.5, e, e ** -.5)
      } else {
        // the axis in the piece's own frame (a knight model may be turned to face the opponent)
        this.q.copy(o.quaternion).invert()
        this.d.set(st.ax, 0, st.az).applyQuaternion(this.q)
        const th = Math.atan2(-this.d.z, this.d.x)
        this.r.makeRotationY(th); this.ri.makeRotationY(-th)
        this.s.makeScale(e * st.k, e ** -.6, e ** -.4)
        this.m.multiplyMatrices(this.r, this.s).multiply(this.ri)
      }
      g.matrix.copy(this.m); g.matrixWorldNeedsUpdate = true
    }
    return this.states.size > 0
  }
}

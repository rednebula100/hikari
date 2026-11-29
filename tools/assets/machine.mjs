// node tools/assets/machine.mjs  ->  src/render/lift-machine.json, public/lift/bevel.bin
// The machine hall under the lab table (청음실), drawn by @rulecad/gears (MIT): involute teeth, every mesh measured,
// every pair's phase solved, and the result checked here for teeth that cut into each other and for gears that collide
// (it throws rather than write a machine that would jam). All in mm; the stage scales by 0.06.
//
// The platform rides four lead screws (multi-start worms) at the corners of the opening. Their pinions all mesh one
// 168-tooth internal ring just under the floor, so the four turn as one and the platform stays level. Four 18-tooth
// pinions mesh the ring between them; the one on the far side is the motor's, and below the ring its shaft turns a
// pair of bevel gears whose horizontal shaft runs to the far wall of the hall. There a cascade of compound gears steps
// down the wall into the dark, each stage slower than the last.
//
// Kinematics. φ = the screws' turn (rad, counter-clockwise seen from above) = −2π h / lead for a platform height h.
// Every part turns by base + ratio × φ in its own frame (plan: seen from above; wall: seen from the hall; bevel A's axis
// points down, bevel B's towards the hall).
import { gearModel, internalModel, spurProfile, internalProfile, mesh, phase, wormModel, bevel, bevelModel } from '@rulecad/gears'
import jscad from '@jscad/modeling'
import { writeFileSync, mkdirSync } from 'node:fs'

const M = 2 // module of every spur and ring gear
const SCREW = wormModel({ module: 3, starts: 4 }) // lead 37.7 mm
const deg = 180 / Math.PI
const parts = []
const add = p => { parts.push(p); return p }
const model = z => gearModel({ module: M, teeth: z })

// ── plan: the ring, the four screw pinions, the four ring pinions ───────────────────────────────
const RING = 168, PS = 24, PM = 18
const ring = internalModel({ module: M, teeth: RING }), ps = model(PS), pm = model(PM)
const cS = mesh(ps, ring).centre, cM = mesh(pm, ring).centre // a pinion in a ring: ring pitch radius minus its own
const ringPart = add({ name: 'ring', kind: 'internal', frame: 'plan', teeth: RING, pos: [0, 0], base: 0, ratio: PS / RING, layer: 0, mat: 'brass' })
// screws on the diagonals; their pinions are φ itself
for (const [i, a] of [45, 135, 225, 315].entries()) {
  const dir = (a + 180) % 360 // from the pinion's centre to the ring's
  const ph = phase(ps, ring, dir), ratio = PS / RING
  // ring = ratio × pinion + ph and the ring's base is 0, so the pinion's base is −ph / ratio
  add({ name: 'screw' + i, kind: 'spur', frame: 'plan', teeth: PS, pos: [cS * Math.cos(a / deg), cS * Math.sin(a / deg)], base: -ph / ratio, ratio: 1, layer: 0, mat: 'steel', screw: true })
}
for (const [i, a] of [0, 90, 180, 270].entries()) {
  const dir = (a + 180) % 360, ph = phase(pm, ring, dir), r = PM / RING
  add({ name: 'pin' + i, kind: 'spur', frame: 'plan', teeth: PM, pos: [cM * Math.cos(a / deg), cM * Math.sin(a / deg)], base: -ph / r, ratio: ringPart.ratio / r, layer: 0, mat: a === 270 ? 'blued' : 'brass', motor: a === 270 })
}
// the motor's pinion is on the far side of the hall: plan y = −world z, so far (+z) is plan angle 270

// ── bevel pair under the ring, 1 : 1 at 90° ────────────────────────────────────────────────────
const BEV = { module: 3, teeth: 20, mate: 20, width: 12, bore: 10 }
const bm = bevelModel(BEV)
const motor = parts.find(p => p.motor)
// A (axis down, on the motor's shaft): a tooth on the contact line (towards the hall: its local +y), and it turns
// against the plan sense because its axis points down. B (axis towards the hall): a gap there (its local +y, up).
// Rolling at the contact point gives B = −A in their own frames.
add({ name: 'bevelA', kind: 'bevel', frame: 'bevelA', teeth: 20, base: 90, ratio: -motor.ratio, mat: 'brass' })
add({ name: 'bevelB', kind: 'bevel', frame: 'bevelB', teeth: 20, base: 90 + 180 / 20, ratio: motor.ratio, mat: 'brass' })

// ── the far wall: a cascade of compound gears ──────────────────────────────────────────────────
// wall frame: x to the viewer's right, y up, layers off the wall towards the viewer; the input gear sits on bevel B's
// shaft (the same turn, the same sense: both frames look along the shaft from the hall)
const wall = []
const A0 = { name: 'A0', kind: 'spur', frame: 'wall', teeth: 40, pos: [0, 0], base: 0, ratio: motor.ratio, layer: 1, mat: 'brass' }
add(A0); wall.push(A0)
const tipOf = p => (p.kind === 'internal' ? internalModel({ module: M, teeth: p.teeth }).rim : model(p.teeth).tip) / 2
/** does a new wall gear clear everything already there (other than the gear it meshes and its own shaft)? */
function clear(g, meshWith) {
  for (const q of wall) {
    if (q === meshWith || q.name === g.shaftOf || q.shaftOf === g.name || (g.shaftOf && q.shaftOf === g.shaftOf)) continue
    const dd = Math.hypot(g.pos[0] - q.pos[0], g.pos[1] - q.pos[1])
    if (g.layer === q.layer && dd < tipOf(g) + tipOf(q) + 4) return false
    if (g.layer > q.layer && dd < tipOf(q) + 4) return false // g's shaft would pass through q
    if (q.layer > g.layer && dd < tipOf(g) + 4) return false // q's shaft would pass through g
  }
  return g.pos[1] < 30 // nothing rises above the input into the floor
}
/** a gear meshing `from`, in from's layer, as near the wanted direction as it fits */
function next(name, from, teeth, want, mat = 'brass') {
  const a = model(from.teeth), b = model(teeth), mm = mesh(a, b)
  const bad = mm.findings.filter(f => f.level === 'fail'); if (bad.length) throw new Error(name + ': ' + bad.map(f => f.text).join('; '))
  for (let k = 0; k <= 160; k++) {
    const dir = want + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2
    const pos = [from.pos[0] + mm.centre * Math.cos(dir / deg), from.pos[1] + mm.centre * Math.sin(dir / deg)]
    const g = { name, kind: 'spur', frame: from.frame, teeth, pos, base: mm.ratio * from.base + phase(a, b, dir), ratio: mm.ratio * from.ratio, layer: from.layer, mat }
    if (clear(g, from)) { add(g); wall.push(g); return g }
  }
  throw new Error(name + ': no room')
}
function pinion(name, on, teeth, mat = 'steel') {
  for (const layer of [on.layer + 1, on.layer - 1, on.layer + 2, on.layer - 2].filter(l => l >= 0 && l <= 4)) {
    const g = { name, kind: 'spur', frame: on.frame, teeth, pos: on.pos.slice(), base: 0, ratio: on.ratio, layer, mat, shaftOf: on.name }
    if (clear(g, on)) { add(g); wall.push(g); return g }
  }
  throw new Error(name + ': no layer')
}
// main cascade, down and to the left then right, slower at every stage
const B = next('B', A0, 64, -128); const b = pinion('b', B, 20)
const C = next('C', b, 72, -52); const c = pinion('c', C, 18)
const D = next('D', c, 60, -134); const d = pinion('d', D, 22)
const E = next('E', d, 96, -58); const e = pinion('e', E, 24)
const F = next('F', e, 120, -128, 'iron')
// right branch from A0: an idler and a big wheel
const G = next('G', A0, 30, -8); const g = pinion('g', G, 17)
const H = next('H', g, 80, -62); const h = pinion('h', H, 20, 'brass')
const I = next('I', h, 110, -112, 'iron')
// left branch: a spoked wheel off B's pinion, the other way
const J = next('J', b, 54, -168); const j = pinion('j', J, 18)
const K = next('K', j, 90, -112, 'iron')

// ── checks ─────────────────────────────────────────────────────────────────────────────────────
const tipR = tipOf
// teeth: sample the outlines of every meshing pair at several screw turns; no point of one may lie inside the other
function outline(p) {
  if (p.kind === 'internal') return internalProfile({ module: M, teeth: p.teeth }).loops
  return spurProfile({ module: M, teeth: p.teeth }).loops
}
const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c } return c }
const place = (p, phi) => { const a = (p.base + p.ratio * phi * deg) / deg, c = Math.cos(a), s = Math.sin(a); return outline(p).map(l => l.map(([x, y]) => [p.pos[0] + x * c - y * s, p.pos[1] + x * s + y * c])) }
const solid = (pt, loops) => loops.length === 1 ? inside(pt, loops[0]) : inside(pt, loops[0]) && !inside(pt, loops[1])
let worst = 0
const pairs = []
for (const p of parts) for (const q of parts) if (p !== q && p.frame === q.frame && p.frame !== 'bevelA' && p.frame !== 'bevelB' && p.pos && q.pos && p.layer === q.layer && p.name < q.name) {
  const dd = Math.hypot(p.pos[0] - q.pos[0], p.pos[1] - q.pos[1])
  if (dd < tipR(p) + tipR(q)) pairs.push([p, q])
}
for (const phi of [0, .37, 1.9, 7.3, 31.4]) for (const [p, q] of pairs) {
  const lp = place(p, phi), lq = place(q, phi)
  const n = lp[0].filter(pt => solid(pt, lq)).length + lq[0].filter(pt => solid(pt, lp)).length + (lq[1] ? lq[1].filter(pt => solid(pt, lp)).length : 0)
  worst = Math.max(worst, n)
  if (n > 0) throw new Error('teeth cut into each other: ' + p.name + ' / ' + q.name + ' at φ ' + phi + ' (' + n + ' points)')
}
console.log('checked', pairs.length, 'pairs at 5 turns: no interference')

// ── bevel geometry, baked (the spur and ring outlines are extruded in the page) ───────────────────
const polys = jscad.geometries.geom3.toPolygons(bevel(BEV))
const key = v => v.map(x => Math.round(x * 100)).join(',')
const idx = new Map(), verts = [], tris = []
for (const p of polys) {
  const ids = p.vertices.map(v => { const k = key(v); if (!idx.has(k)) { idx.set(k, verts.length / 3); verts.push(...v.map(x => Math.round(x * 100))) } return idx.get(k) })
  for (let i = 1; i < ids.length - 1; i++) tris.push(ids[0], ids[i], ids[i + 1])
}
if (verts.length / 3 > 65535) throw new Error('bevel: too many vertices')
mkdirSync('public/lift', { recursive: true })
const head = new Uint32Array([verts.length / 3, tris.length])
writeFileSync('public/lift/bevel.bin', Buffer.concat([Buffer.from(head.buffer), Buffer.from(new Int16Array(verts).buffer), Buffer.from(new Uint16Array(tris).buffer)]))

// the outlines the page extrudes: one per tooth count (a bore for the shaft), and the ring's
// (points closer than 0.3 mm to the last one kept are dropped: under a fiftieth of a scene unit)
const r2 = l => { const out = []; for (const [x, y] of l) { const q = out[out.length - 1]; if (!q || Math.hypot(x - q[0], y - q[1]) > .3) out.push([+x.toFixed(2), +y.toFixed(2)]) } return out }
const profiles = { ring: internalProfile({ module: M, teeth: RING }).loops.map(r2), spur: {} }
for (const z of new Set(parts.filter(p => p.kind === 'spur').map(p => p.teeth))) profiles.spur[z] = spurProfile({ module: M, teeth: z, bore: Math.min(10, model(z).root - 4 * M - 1) }).loops.map(r2)
writeFileSync('public/lift/profiles.json', JSON.stringify(profiles))
const r3 = x => +x.toFixed(4)
writeFileSync('src/render/lift-machine.json', JSON.stringify({
  note: 'generated by tools/assets/machine.mjs (@rulecad/gears: involute, module 2 mm, 20° pressure angle; checked for interference)',
  module: M,
  screw: { lead: SCREW.lead, axialPitch: SCREW.axialPitch, starts: SCREW.starts, tip: SCREW.tip, root: SCREW.root, pitch: SCREW.pitch, pressureAngle: SCREW.pressureAngle, centre: cS },
  ring: { teeth: RING, rim: internalModel({ module: M, teeth: RING }).rim, tip: ring.tip, root: ring.root },
  bevel: { pitchRadius: bm.pitch / 2, apex: bm.pitch / 2 / Math.tan(bm.pitchAngle / deg), width: BEV.width, cone: bm.coneDistance },
  motor: { at: cM },
  parts: parts.map(p => ({ ...p, pos: p.pos?.map(r3), base: r3(p.base), ratio: +p.ratio.toFixed(8), tip: r3(tipR(p) * 2) })),
}))
console.log(parts.map(p => p.name + ' ' + p.teeth + (p.pos ? ' @' + p.pos.map(v => v.toFixed(0)) : '') + ' L' + (p.layer ?? '-') + ' ratio ' + p.ratio.toFixed(4)).join('\n'))
console.log('bevel', verts.length / 3, 'verts', tris.length / 3, 'tris')

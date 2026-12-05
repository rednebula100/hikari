// Dev only: the shop's thumbnails are photographed in the game itself, on the real board under the real lamp, and
// saved to public/shop/<id>.webp through the dev server (vite.config.ts, /__still?shop=1). Run from the console:
// `await shou.photograph()` (or with a list of ids). Every product is shown where it lives: a set as a small group of
// pieces, tiles from above at an angle, a frame by its corner, an effect in the middle of happening.
import * as T from 'three'
import type { Stage } from '../render/stage'
import { CATALOG, BUNDLES, itemById, type Item } from '../content/catalog'
import { fromFen } from '../engine/rules'
import { DEFAULT_LOOK, type Look } from '../render/looks'

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const frames = (n: number) => new Promise<void>(r => { let k = 0; const f = () => { if (++k >= n) r(); else requestAnimationFrame(f) }; requestAnimationFrame(f) })
async function save(id: string, url: string) {
  const bytes = await (await fetch(url)).arrayBuffer()  // the browser pane refuses Blob bodies
  await fetch('/__still?shop=1&name=' + id, { method: 'POST', body: bytes })
}
const GROUP = '8/8/8/3qk3/2NQKB2/8/8/8 w - - 0 1'
const LONE = '8/8/8/8/3Q4/8/8/8 w - - 0 1'
const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1'
const FULL = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export async function photograph(stage: Stage, worn: Look, only?: string[]) {
  const keepRebuilt = stage.onRebuilt
  stage.onRebuilt = () => {}
  const s = stage.surface
  // the white side of the board, seen from where the player sits
  const toWhite = (() => { const p = fromFen('8/8/8/4k3/4K3/8/8/8 w - - 0 1'); const w = p.board.findIndex(x => x?.side === 'w'), b = p.board.findIndex(x => x?.side === 'b'); return stage.squareAt(w).sub(stage.squareAt(b)).normalize() })()
  const side = new T.Vector3(-toWhite.z, 0, toWhite.x)
  const setUp = async (look: Look, fen: string, ms = 500) => {
    stage.setLook(look, false); stage.sync(fromFen(fen)); await wait(ms)
    stage.sync(fromFen(fen)); await frames(4)  // a set that loads late rebuilds its pieces empty
  }
  const groupShot = (w = 256, high = 0) => {
    const c = new T.Vector3(0, s + .7 - high * .12, 0).addScaledVector(toWhite, .35 + high * .1)
    const eye = c.clone().addScaledVector(toWhite, 10.5 - high * .5).addScaledVector(side, 2.6).add(new T.Vector3(0, 4.6 + high, 0))
    return stage.still(eye, c, w, w, 24)
  }
  const done: string[] = []
  const shoot = async (i: Item) => {
    const look: Look = { ...DEFAULT_LOOK, table: worn.table, [i.slot]: i.style } as Look
    let url = ''
    if (i.slot === 'pieces') { await setUp(look, GROUP, i.style === 'classic' ? 2500 : 600); url = groupShot() }
    else if (i.slot === 'board') {
      await setUp(look, EMPTY, 900)
      const c = new T.Vector3(0, s, 0), eye = c.clone().addScaledVector(toWhite, 3.6).add(new T.Vector3(0, 6.4, 0)).addScaledVector(side, .8)
      url = stage.still(eye, c, 256, 256, 34)
    } else if (i.slot === 'frame') {
      await setUp(look, EMPTY, 900)
      // the corner on the player's right, seen from outside and above
      const corner = new T.Vector3().addScaledVector(toWhite, 4.6).addScaledVector(side, -4.6).setY(s)
      const out = corner.clone().setY(0).normalize()
      const eye = corner.clone().addScaledVector(out, 3.4).add(new T.Vector3(0, 4.2, 0))
      url = stage.still(eye, corner.clone().addScaledVector(out, -.9), 256, 256, 40)
    } else if (i.slot === 'enter') {
      await setUp(look, GROUP, 400); void stage.dropIn(0); await wait(ENTER_AT[i.style] ?? 380); url = groupShot()
      await wait(1600)
    } else if (i.slot === 'hit') {
      await setUp(look, GROUP, 400)
      const at = stage.squareAt(fromFen(GROUP).board.findIndex(x => x?.kind === 'q' && x.side === 'w'))
      stage.demoHit(-1, at.clone().addScaledVector(toWhite, 1.25), false); await wait(HIT_AT[i.style] ?? 110); url = groupShot(256, 3.5); await wait(1500)
    } else {
      await setUp(look, LONE, 400); stage.demoFall(); await wait(FALL_AT[i.style] ?? 700)
      const c = new T.Vector3(0, s + .8, 0).add(stage.squareAt(fromFen(LONE).board.findIndex(x => !!x))).setY(s + .8)
      url = stage.still(c.clone().addScaledVector(toWhite, 6.5).add(new T.Vector3(0, 2.2, 0)), c, 256, 256, 28); await wait(2400)
    }
    if (url) { await save(i.id, url); done.push(i.id) }
  }
  for (const i of CATALOG) if (!only || only.includes(i.id)) await shoot(i)
  for (const b of BUNDLES) {
    if (only && !only.includes(b.id)) continue
    const look = { ...DEFAULT_LOOK, table: worn.table } as Look
    for (const id of b.items) { const i = itemById(id)!; (look as unknown as Record<string, string>)[i.slot] = i.style }
    await setUp(look, FULL, 1500)
    const c = new T.Vector3(0, s + .2, 0), eye = c.clone().addScaledVector(toWhite, 8.6).addScaledVector(side, 5).add(new T.Vector3(0, 6.2, 0))
    await save(b.id, stage.still(eye, c, 448, 252, 38)); done.push(b.id)
  }
  stage.setLook(worn, false); stage.onRebuilt = keepRebuilt; keepRebuilt()
  return done
}
// when each effect is at its most legible (ms after it starts)
const ENTER_AT: Record<string, number> = { drop: 950, condense: 520, assemble: 600, crystal: 520, rise: 520, ignite: 900, shimmer: 420, snow: 520, warp: 300 }
const HIT_AT: Record<string, number> = { spark: 40, prism: 200, wave: 750, gold: 420, bell: 260, pulsar: 300 }
const FALL_AT: Record<string, number> = { dust: 700, ash: 800, stardust: 800, drip: 700, freeze: 450, petals: 800, snow: 800, singularity: 650 }

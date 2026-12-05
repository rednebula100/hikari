// What a look does, beyond how it looks: how the pieces arrive (the 등장 effect), what a collision throws off (충돌),
// how a fallen piece goes (낙하), how the walls rise (the frame's), and how the pieces give under a blow (the set's
// material). v1.8: effects are their own products; before, each legendary set carried its own (skins by set).
import type { Look } from './looks'
import type { Give } from './squash'
import type { Enter, Hit, Fall } from './effects'
import { FALL_MODE, FALL_COL } from './effects'
import { FRAME_WALL, type WallKind } from './frames'

export type Entrance = Enter
export type WallSkin = WallKind
export interface Skin {
  entrance: Enter
  /** dust colours (white, black pieces), motion and sprite (effects.FALL_MODE), additive or not */
  dust: { w: number; b: number; mode: number; glow: boolean }
  fall: Fall
  hit: Hit
  /** the colour of the flash at a contact */
  spark: number
  wall: WallKind
  /** how the pieces give under a blow (squash.ts): wood is firm, liquid metal wobbles, stone is hard */
  give: Give
}
const SPARK: Record<Hit, number> = { spark: 0xfff4e0, prism: 0xe8f0ff, wave: 0xa8b8ff, gold: 0xffd890, bell: 0xffe2b0, pulsar: 0xcfe0ff }
const GIVE: Partial<Record<Look['pieces'], Give>> = {
  nebula: { soft: 1.15, hz: 4.2, zeta: .3 }, mercury: { soft: 1.45, hz: 3.6, zeta: .22 }, ferro: { soft: 1.6, hz: 3.2, zeta: .2 },
  moon: { soft: .7, hz: 6.5, zeta: .45 }, prism: { soft: .6, hz: 7, zeta: .5 }, fossil: { soft: .55, hz: 7.5, zeta: .5 }, kintsugi: { soft: .65, hz: 7, zeta: .45 },
  royal: { soft: .85, hz: 5.6, zeta: .4 }, eclipse: { soft: .6, hz: 7, zeta: .5 }, ornament: { soft: .8, hz: 6, zeta: .35 },
}
export function skinOf(look: Look): Skin {
  const fall: Fall = look.fall ?? 'dust', hit: Hit = look.hit ?? 'spark', [w, b, glow] = FALL_COL[fall]
  return {
    entrance: look.enter ?? 'drop',
    dust: { w, b, mode: FALL_MODE[fall], glow },
    fall, hit, spark: SPARK[hit],
    wall: FRAME_WALL[look.frame ?? 'abg'],
    give: GIVE[look.pieces] ?? { soft: 1, hz: 5, zeta: .35 },
  }
}

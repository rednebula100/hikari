// What a piece set or a board does, beyond how it looks (the shop's legendary and rare items): how the pieces arrive
// on the board, how a fallen piece crumbles, the colour of a strike, and how the walls rise. The everyday sets keep
// the original behaviour (pieces rain, sand-coloured dust, slate walls).
import type { Look } from './looks'
import type { Give } from './squash'

export type Entrance = 'drop' | 'condense' | 'rise' | 'shimmer' | 'ignite'
export type WallSkin = 'slate' | 'light' | 'ice' | 'gear'
export interface Skin {
  entrance: Entrance
  /** dust colours (white, black pieces), motion: 0 wind, 1 rising embers, 2 falling droplets, 3 spiralling stardust */
  dust: { w: number; b: number; mode: 0 | 1 | 2 | 3; glow: boolean }
  /** the colour of the flash at a contact */
  spark: number
  wall: WallSkin
  /** how the pieces give under a blow (squash.ts): wood is firm, liquid metal wobbles, nacre is a hard shell */
  give: Give
}
const BASE: Skin = { entrance: 'drop', dust: { w: 0xe4d9c2, b: 0x3a322c, mode: 0, glow: false }, spark: 0xfff4e0, wall: 'slate', give: { soft: 1, hz: 5, zeta: .35 } }
export function skinOf(look: Look): Skin {
  const s: Skin = { ...BASE, dust: { ...BASE.dust } }
  switch (look.pieces) {
    case 'nebula': Object.assign(s, { entrance: 'condense', dust: { w: 0x9fc8ff, b: 0xff6ad0, mode: 3, glow: true }, spark: 0xb48cff, give: { soft: 1.15, hz: 4.2, zeta: .3 } }); break
    case 'mercury': Object.assign(s, { entrance: 'rise', dust: { w: 0xdfe3e8, b: 0x6a7078, mode: 2, glow: false }, spark: 0xe8f2ff, give: { soft: 1.45, hz: 3.6, zeta: .22 } }); break
    case 'nacre': Object.assign(s, { entrance: 'shimmer', dust: { w: 0xf6eee4, b: 0x8a90b0, mode: 0, glow: true }, spark: 0xffe8f4, give: { soft: .7, hz: 6.5, zeta: .45 } }); break
    case 'ember': Object.assign(s, { entrance: 'ignite', dust: { w: 0xffc46a, b: 0xff5a1a, mode: 1, glow: true }, spark: 0xff8a3a }); break
  }
  if (look.board === 'observatory') s.wall = 'light'
  if (look.board === 'glacier') s.wall = 'ice'
  if (look.board === 'clockwork') s.wall = 'gear'
  return s
}

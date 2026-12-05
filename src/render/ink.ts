// The chalk grammar (SHOU-MASTER-SPEC §8, v1.7). Independent properties get independent channels, so they combine
// instead of competing for one colour:
//   hue      what happens to a body:      ivory moves, amber pushed but stays, coral theirs falls, blue mine falls
//   shape    how it moves:                straight line, bend with a rebound tick (cushion), arc (knight), dashed (touches nothing)
//   end      where it stops:              arrowhead (comes to rest), cross beyond the rim (falls), ring (lands)
//   weight   how sure / how close:        thin = hover, full = chosen and sketched
//   author   who drew it:                 gold is the player's own plan (宣) and the notebook's hints; grey is Newton's answer
// The problem's targets are not chalk at all: a 3D reticle bound to the piece (stage.setTargets).
// Words are never chalked on the board; numbers and formulas live in the air above it (formulae.ts).
export const INK = {
  /** 상아: a body that moves, your selection, a square you may simply go to */
  plain: '#f3efe2',
  /** 호박: a body pushed that stays on the board */
  push: '#ffc98a',
  /** 산호: an opponent's piece falls */
  gain: '#ff8f7a',
  /** 청: one of your own pieces falls */
  loss: '#8fb4ff',
  /** kept for old callers: a cushion is a shape now (a bend with a tick), drawn in the hue of what it does */
  cushion: '#f3efe2',
  /** 금: the player's own plan (宣) and the notebook's hints */
  plan: '#ffd59a',
  /** 회: the classical answer (what Newton would have said) */
  newton: '#b9b9c9',
} as const
/*
 * Shapes:
 *   selected piece          full ring, r .44, ivory
 *   quiet square            filled dot; for a sliding piece its size is the speed it would arrive with
 *   collision target        a whole ring (r .47, outside the piece's base) in the hue of what happens to it (v1.8)
 *   cushion target          the same ring with a chevron on the rim, on the side the shot comes in from
 *   knight's landing        ring and a cross
 *   hover                   a thin outer ring, drawn at once
 *   sketch (after a click)  run-up on the line itself; every other moving body in its own lane beside it; falls end in
 *                           a cross beyond the rim; drawn in order of importance (falls over pushes over the run-up)
 */

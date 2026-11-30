// The chalk grammar (SHOU-MASTER-SPEC §8): one meaning per colour, one per shape. Everything chalked on the board
// takes its colour from here, so a colour never means two things.
export const INK = {
  /** 상아: your piece, your path, a square you may simply go to */
  plain: '#f3efe2',
  /** 호박: a collision in which nothing falls (a push) */
  push: '#ffc98a',
  /** 산호: an opponent's piece falls */
  gain: '#ff8f7a',
  /** 청: one of your own pieces falls */
  loss: '#8fb4ff',
  /** 민트: a route that bends off the rim (a bishop's cushion shot) */
  cushion: '#8fe3c8',
  /** 금: a declared plan (宣) and the problem's own marks */
  plan: '#ffd59a',
  /** 회: the classical answer (what Newton would have said) */
  newton: '#b9b9c9',
} as const
/*
 * Shapes:
 *   selected piece          full ring, r .44, 상아
 *   quiet square            filled dot; for a sliding piece its size is the speed it would arrive with
 *   collision target        a gauge (r .47, outside the piece's base): a faint full track and a bright arc from 12 o'clock (as the player sees it),
 *                           clockwise; the arc's length is the blow's momentum (a full ring = a queen's seven-square charge)
 *   pieces that fall        spikes out of the gauge: at 12 o'clock one per opponent piece (산호), at 6 o'clock one per own (청)
 *   knight's landing        ring and a cross
 *   cushion route           dashed 민트 ring at the square and a 민트 path with a small ring where it bends
 *   hover                   a thin outer ring, drawn at once, with the momentum written beside it
 *   chosen (first click)    a solid outer ring; the outcome sketch grows out of it
 *   problem target          a turning reticle (a 3D mark above the chalk, see stage.setTargets)
 */

// Move marks are judged off the main thread (and off the opponent's worker, so grading never delays its reply).
import { gradeMove } from './grade'
import type { Mode, Move, Pos } from './rules'

self.onmessage = (e: MessageEvent<{ id: number; pos: Pos; move: Move; mode: Mode; depth?: number }>) => {
  const { id, pos, move, mode, depth } = e.data
  let r
  try { r = gradeMove(pos, move, mode, depth ?? 3) } catch { r = { grade: '', loss: 0, best: 0, played: 0 } }
  ;(self as unknown as Worker).postMessage({ id, ...r })
}

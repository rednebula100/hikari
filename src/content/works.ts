// 문제 공방 (the workshop): problems made by players. Shared by the page (the workbench's live check, the clear check)
// and the server (which checks every work again before it is published, and grants C+). See docs/DESIGN-v1.3.md §4.
import { fromFen, kingSq, legal, toFen, type Mode } from '../engine/rules.ts'
import { solveTarget, playTarget, mateIn1, mateIn2Keys, mated, findMove, defend, type Goal } from './puzzle.ts'
import { make } from '../engine/rules.ts'

export type WorkRule = 'clash' | 'classic'
/** Marks, after the customs of chess composition: C+ is proven by the server's solver; 입상 and 추천 are the developer's. */
export type Mark = 'C+' | 'prize' | 'commend'
export const MARK_NAME: Record<Mark, string> = { 'C+': 'C+', prize: '입상', commend: '추천' }
export interface WorkDraft {
  name: string
  desc: string
  /** the author's own difficulty, 1..5 */
  stars: number
  rule: WorkRule
  fen: string
  goal: Goal
  depth: number
  /** the author's own solution (the clear check), White's moves as e2e4 */
  solution: string[]
  /** 512×320 WebP (data URL), at most 80 kB */
  thumb?: string
}
export interface Work extends Omit<WorkDraft, 'solution'> {
  id: string
  author: string
  authorName: string
  createdAt: number
  marks: Mark[]
  /** how many solutions the server's solver found (1 = unique) */
  solutions: number
  stats: { plays: number; solves: number; tries: number; likes: number }
}
export const LIMITS = { name: [2, 24], desc: 120, works: 3, drafts: 10, thumb: 80_000, depth: [1, 3] } as const
const mode = (r: WorkRule): Mode => (r === 'classic' ? 'classic' : 'clash')

/** What is wrong with a draft before it can even be checked (empty: nothing). */
export function problems(d: Partial<WorkDraft>): string[] {
  const out: string[] = []
  const n = (d.name ?? '').trim()
  if (n.length < LIMITS.name[0] || n.length > LIMITS.name[1]) out.push('이름은 2자에서 24자입니다')
  if ((d.desc ?? '').length > LIMITS.desc) out.push('설명은 120자까지입니다')
  if (!d.stars || d.stars < 1 || d.stars > 5) out.push('난이도 별을 고르세요')
  if (d.rule !== 'clash' && d.rule !== 'classic') out.push('규칙을 고르세요')
  if (!d.depth || d.depth < LIMITS.depth[0] || d.depth > (d.goal?.type === 'mate' ? 2 : LIMITS.depth[1])) out.push('수 제한이 맞지 않습니다')
  if (d.thumb && d.thumb.length > LIMITS.thumb * 1.4) out.push('썸네일이 너무 큽니다')
  let p
  try { p = fromFen(d.fen ?? '') } catch { out.push('배치를 읽을 수 없습니다'); return out }
  const white = p.board.filter(x => x?.side === 'w').length, black = p.board.filter(x => x?.side === 'b').length
  if (!white) out.push('백 기물이 하나도 없습니다')
  if (!black) out.push('흑 기물이 하나도 없습니다')
  const g = d.goal
  if (!g) out.push('목표를 고르세요')
  else if (g.type === 'mate') {
    if (kingSq(p, 'w') < 0 || kingSq(p, 'b') < 0) out.push('메이트 문제에는 두 킹이 모두 있어야 합니다')
    else if (!legal(p, mode(d.rule ?? 'clash')).length) out.push('백이 둘 수 있는 수가 없습니다')
  } else {
    if (kingSq(p, 'w') >= 0 || kingSq(p, 'b') >= 0) out.push('잡기 문제에는 킹을 두지 않습니다 (흑은 움직이지 않는 표적입니다)')
    if (g.type === 'target' && (!g.squares.length || g.squares.some(s => p.board[s]?.side !== 'b'))) out.push('표적은 흑 기물에만 표시합니다')
    if (g.type === 'drop' && (g.n < 1 || g.n > black)) out.push('잡을 개수가 맞지 않습니다')
  }
  if (p.turn !== 'w') out.push('백 차례여야 합니다')
  return out
}

/** Does this line of White's moves solve the work? (The clear check, and the server's check of a reported solve.) */
export function solves(d: Pick<WorkDraft, 'fen' | 'goal' | 'depth' | 'rule'>, moves: string[]): boolean {
  if (!moves.length || moves.length > d.depth) return false
  const m = mode(d.rule)
  if (d.goal.type !== 'mate') return playTarget(d.fen, d.goal, moves, m).ok
  // a mate: White's moves against Black's best defence (as the page plays it)
  let p = fromFen(d.fen)
  for (let i = 0; i < moves.length; i++) {
    const w = findMove(legal(p, m), moves[i]); if (!w) return false
    p = make(p, w, m).pos
    if (mated(p, m)) return true
    if (i === moves.length - 1) return false
    const b = defend(p, m); if (!b) return false
    p = make(p, b, m).pos
  }
  return false
}

/**
 * The solver's verdict: how many solutions there are, whether a shorter one exists, and so whether the work earns C+
 * (exactly one solution, and none shorter). `budget` caps the search in milliseconds (unknown: not C+, but published).
 */
export function verify(d: Pick<WorkDraft, 'fen' | 'goal' | 'depth' | 'rule'>, budget = 10_000): { solutions: number; shorter: boolean; unknown: boolean; cplus: boolean; first: string[] | null } {
  const m = mode(d.rule)
  if (d.goal.type === 'mate') {
    const p = fromFen(d.fen)
    const one = mateIn1(p, m)
    if (d.depth === 1) return { solutions: one.length, shorter: false, unknown: false, cplus: one.length === 1, first: one[0] ? [toUci(one[0])] : null }
    const k = mateIn2Keys(p, Infinity, m)
    return { solutions: k.keys.length, shorter: one.length > 0, unknown: false, cplus: k.keys.length === 1 && !one.length, first: k.keys[0] ? [toUci(k.keys[0])] : null }
  }
  const r = solveTarget(d.fen, d.depth, d.goal, false, m, budget)
  return { solutions: r.solutions, shorter: r.shorter, unknown: r.aborted, cplus: !r.aborted && r.solutions === 1 && !r.shorter, first: r.solution }
}
const toUci = (mv: { from: number; to: number; promo?: string }) => { const f = (s: number) => 'abcdefgh'[s & 7] + ((s >> 3) + 1); return f(mv.from) + f(mv.to) + (mv.promo ?? '') }

/** The task sentence, in the book's own terms. */
export function workGoalText(d: Pick<WorkDraft, 'fen' | 'goal' | 'depth'>): string {
  const n = ['', '한 수로', '두 수로', '세 수로'][d.depth] ?? d.depth + '수로'
  if (d.goal.type === 'mate') return (d.depth === 1 ? '1수' : '2수') + ' 메이트. 흑 킹을 잡거나 체크메이트하세요'
  const keep = d.goal.keep ? ' 백 기물은 하나도 잃으면 안 됩니다.' : ''
  if (d.goal.type === 'drop') return n + ' 흑 기물 ' + d.goal.n + '개를 잡으세요.' + keep
  return n + ' 표시한 흑 기물 ' + d.goal.squares.length + '개를 잡으세요.' + keep
}
/** A position written back without counters (drafts compare by this). */
export const workFen = (fen: string) => toFen(fromFen(fen), false)

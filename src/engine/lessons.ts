// 「실험 노트」 v1.6: the tutorial as a sequence of small experiments with goals, not instructions.
//
// What the research and our own audit said (docs/DESIGN-v1.6.md §3):
//  - Teach through the board and the progression, not through text (Portal, Baba Is You, The Witness). Text is read
//    when a player is stuck, so it comes as hints after a failed try, never before.
//  - Problem solving before instruction (productive failure, Sinha and Kapur's meta-analysis of 53 studies): the law
//    of each experiment is written in the notebook only after it has been found on the board.
//  - Goals, not moves: any move that reaches the goal is right. The old notebook forced the exact move in 17 of 18
//    experiments, so finishing it proved nothing.
//  - Each idea is followed by a position where the obvious move fails without it (transfer, not recall).
//  - The core of 衝 comes first. The board dots every square a piece can reach, so a player who has never played
//    chess can still play; the chess chapter is there for those who want it and is skipped by those who know chess.
import type { Kind } from './rules'
import type { Goal } from '../content/puzzle'

export type LessonGoal =
  | Goal                                  // target and drop goals: Black stands still (as in the problem book)
  | { type: 'escape' }                    // real rules: after your move your king is safe (not in check, still on)
  | { type: 'castle' } | { type: 'promote' } | { type: 'enpassant' }
  | { type: 'tour'; kinds: Kind[] }       // select each of these pieces once
export interface Lesson {
  id: string
  part: 'basic' | 'core' | 'exam'
  title: string
  fen: string
  /** White moves allowed for the goal */
  depth: number
  goal: LessonGoal
  /** the goal, in one line (the only text before the first try) */
  task: string
  /** the law, written after success: one or two sentences */
  law: string
  /** hints, one more after each failed try (the last is followed by the move itself, chalked) */
  hints: string[]
  /** the first try is made without the aiming chalk: a prediction made with the hand */
  blind?: boolean
}

export const LESSONS: Lesson[] = [
  // ── the core: a collision within seconds ──
  {
    id: 'first', part: 'core', title: '첫 충돌', fen: '8/8/8/3p4/8/8/8/3Q4 w - - 0 1', depth: 1, goal: { type: 'drop', n: 1 },
    task: '흑 폰을 판 밖으로 떨어뜨리세요.',
    law: '衝에서는 잡지 않고 부딪칩니다. 판 밖으로 나간 기물이 잡힌 기물입니다. 달려온 거리만큼 빨라지고, 세기는 운동량 p = γmv.',
    hints: ['퀸을 누르면 갈 수 있는 칸이 점으로, 부딪칠 수 있는 칸이 고리로 보입니다.', '고리를 한 번 누르면 결과가 분필로 그려지고, 한 번 더 누르면 둡니다.'],
  },
  {
    id: 'heavy', part: 'core', title: '무게', fen: '8/1n4R1/2P5/8/8/8/8/8 w - - 0 1', depth: 1, goal: { type: 'drop', n: 1 }, blind: true,
    task: '흑 나이트를 떨어뜨리세요. 이번 첫 시도는 분필 없이, 손으로 예측해 보세요.',
    law: '무거운 것이 가벼운 것을 치면 가벼운 것이 멀리 날아갑니다. 폰(1)은 나이트(3)에 튕겨 나오고, 룩(5)은 나이트를 밀어냅니다.',
    hints: ['폰과 룩, 어느 쪽이 더 무거울까요?', '가장자리 쪽으로 밀어야 떨어집니다.'],
  },
  {
    id: 'cradle', part: 'core', title: '같은 무게', fen: '5B2/3r4/3r4/8/8/8/8/3R4 w - - 0 1', depth: 1, goal: { type: 'target', squares: [51] }, blind: true,
    task: '표적(d7의 룩)만 떨어뜨리세요. 첫 시도는 분필 없이.',
    law: '같은 무게끼리는 속도를 통째로 건네주고 멈춥니다. 뉴턴의 요람처럼, 맞은 것은 남고 맨 끝이 날아갑니다.',
    hints: ['비숍으로 비스듬히 치면 힘이 옆으로 갑니다. 표적과 같은 줄로 치려면?', '일렬로 선 기물은 벽이 아니라 도화선입니다.'],
  },
  {
    id: 'knight', part: 'core', title: '나이트의 낙하', fen: '8/8/8/8/8/8/p7/r1N5 w - - 0 1', depth: 1, goal: { type: 'drop', n: 2 },
    task: '한 수로 흑 기물 두 개를 모두 떨어뜨리세요.',
    law: '나이트는 위에서 내려앉습니다. 내려앉은 칸의 가벼운 기물(질량 3 이하)은 짓밟히고, 상하좌우의 이웃은 충격파에 한 칸 밀립니다. 그곳이 낭떠러지면 떨어집니다.',
    hints: ['나이트는 직접 부딪치지 않고 위에서 떨어집니다.', '폰 위에 내려앉으면 옆의 룩은 어디로 밀릴까요?'],
  },
  {
    id: 'cushion', part: 'core', title: '쿠션', fen: '8/8/8/8/8/1p3B2/8/8 w - - 0 1', depth: 1, goal: { type: 'drop', n: 1 },
    task: '비숍으로 흑 폰을 떨어뜨리세요.',
    law: '비숍은 판 가장자리에서 한 번 튕길 수 있습니다(모서리 제외). 꺾인 길도 모두 도움닫기라 돌아갈수록 빨라집니다.',
    hints: ['곧장 가는 대각선이 없다면?', '당구의 쿠션처럼 가장자리를 맞히세요. 길이 여럿이면 Tab이나 휠로 고릅니다.'],
  },
  {
    id: 'phalanx', part: 'core', title: '팔랑크스', fen: '8/3p4/3pR3/8/8/4p1R1/8/8 w - - 0 1', depth: 1, goal: { type: 'drop', n: 1 }, blind: true,
    task: '흑 폰 하나를 떨어뜨리세요. 첫 시도는 분필 없이.',
    law: '충돌선 옆에 붙어 선 아군 폰은 맞은 폰을 받쳐 줍니다(이웃 하나에 질량 +1, 최대 +2). 홀로 선 폰이 약합니다.',
    hints: ['나란히 선 폰은 서로를 받칩니다.', '혼자 서 있는 폰을 노리세요.'],
  },
  {
    id: 'together', part: 'core', title: '맞물린 두 수', fen: '4b3/8/3p4/8/3N4/4R3/8/8 w - - 0 1', depth: 2, goal: { type: 'drop', n: 2 },
    task: '두 수로 흑 기물 두 개를 모두 떨어뜨리세요.',
    law: '좋은 수는 다음 수를 위한 자리를 만듭니다. 첫 수가 바꿔 놓은 판이 두 번째 수의 길이 됩니다.',
    hints: ['한 수로는 둘 다 떨어뜨릴 수 없습니다. 첫 수로 무엇을 바꿀 수 있을까요?', '나이트의 충격파는 이웃을 밀어 줄을 세웁니다.'],
  },
  {
    id: 'cliff', part: 'core', title: '낭떠러지와 체크', fen: '7k/8/8/8/8/8/2R5/K6q w - - 0 1', depth: 1, goal: { type: 'escape' },
    task: '흑 퀸이 다음 수에 내 킹을 판 밖으로 날려 보낼 수 있습니다(체크). 킹을 지키세요.',
    law: '衝의 규칙은 하나입니다. 킹이 떨어지면 집니다. 체크는 떨어질 수 있는 상태, 메이트는 막을 수 없는 상태, 궁지(어디로 가도 떨어짐)도 패배입니다. 가장자리가 위험하고 중앙이 안전합니다.',
    hints: ['룩을 눌러 보세요. 체크를 받는 동안에는 킹을 지키지 못하는 수는 둘 수 없습니다.', '가장자리에서 한 칸만 안으로 들어가도 다릅니다.'],
  },
  {
    id: 'wall', part: 'core', title: '성벽', fen: '3k4/8/8/8/8/8/8/3Q4 w - - 0 1 #2222222222222222', depth: 2, goal: { type: 'target', squares: [59] },
    task: '두 수 안에 흑 킹을 판 밖으로 보내세요. 킹 뒤 테두리에는 성벽이 숨어 있습니다.',
    law: '첫 줄 뒤의 성벽은 밀려 나가는 기물을 받아 냅니다. 첫 줄 모서리의 숫자가 성벽의 상태입니다(2 온전, 1 금, 0 무너짐). 한 번 무너진 성벽은 다시 서지 않습니다.',
    hints: ['한 번에는 안 됩니다. 성벽이 먼저입니다.', '아주 센 한 방(먼 거리의 퀸)은 성벽을 한 번에 무너뜨립니다.'],
  },
  {
    id: 'collapse', part: 'core', title: '붕괴', fen: '8/7p/8/4k3/8/8/8/K7 w - - 0 30', depth: 1, goal: { type: 'escape' },
    task: '30수입니다. 이번 수가 끝나면 판의 가장 바깥 고리가 무너집니다. 킹을 살리세요.',
    law: '30수, 44수, 58수마다 바깥 고리가 하나씩 무너지고 그 위의 기물은 모두 떨어집니다. 판이 좁아질수록 킹은 숨을 곳이 없습니다.',
    hints: ['a1은 가장 바깥 고리입니다.', '한 칸 안쪽 고리로 들어가세요.'],
  },
  // ── chess, for those who want it (skipped by those who know chess) ──
  {
    id: 'tour', part: 'basic', title: '기물의 길', fen: '4k3/8/8/8/3Q4/1N3B2/4P3/R3K3 w - - 0 1', depth: 0, goal: { type: 'tour', kinds: ['k', 'q', 'r', 'b', 'n', 'p'] },
    task: '여섯 기물을 하나씩 눌러, 갈 수 있는 칸을 보세요.',
    law: '킹은 한 칸, 퀸은 가로 세로 대각선으로 멀리, 룩은 가로 세로, 비숍은 대각선, 나이트는 L자로 뛰어넘고, 폰은 앞으로 한 칸(처음엔 두 칸)이며 대각선 앞으로 부딪칩니다. 길은 체스 그대로이고, 다른 것은 잡는 방법 하나입니다.',
    hints: ['판 아래쪽의 흰 기물을 누르세요.'],
  },
  {
    id: 'promote', part: 'basic', title: '프로모션', fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', depth: 1, goal: { type: 'promote' },
    task: '폰을 마지막 줄까지 보내세요.',
    law: '마지막 줄에 닿은 폰은 퀸, 룩, 비숍, 나이트 가운데 하나가 됩니다. 衝에서는 질량도 함께 바뀝니다(폰 1 → 퀸 9).',
    hints: ['a7의 폰을 한 칸 앞으로.'],
  },
  {
    id: 'castle', part: 'basic', title: '캐슬링', fen: '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', depth: 1, goal: { type: 'castle' },
    task: '킹을 룩 쪽으로 두 칸 옮겨 캐슬링하세요.',
    law: '킹과 룩이 움직인 적 없고 사이가 비어 있으면, 킹이 두 칸 가고 룩이 킹을 넘어 붙습니다. 체크 중이거나 지나는 칸이 공격받으면 안 됩니다.',
    hints: ['킹을 누르면 두 칸 옆에 점이 보입니다.'],
  },
  {
    id: 'enpassant', part: 'basic', title: '앙파상', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', depth: 1, goal: { type: 'enpassant' },
    task: '흑 폰이 방금 두 칸 와서 내 폰 옆에 섰습니다. 지나간 자리(d6)로 가서 잡으세요.',
    law: '처음 두 칸을 온 폰은 바로 다음 수에 한해, 한 칸만 온 것처럼 대각선으로 잡을 수 있습니다(앙파상).',
    hints: ['e5의 폰을 d6으로.'],
  },
]
export const CORE = LESSONS.filter(l => l.part === 'core')
export const BASIC = LESSONS.filter(l => l.part === 'basic')
/** kept for older imports (the codex and tests used EXPERIMENTS) */
export const EXPERIMENTS = LESSONS

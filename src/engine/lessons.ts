// 「실험 노트」: the tutorial. Predict, observe, explain; each experiment is one real move on the real engine, in five
// chapters: how to read the board (a legend drawn by the game itself), chess, the physics of 衝, the fate of the board
// (check, 궁지, collapse, walls), and a short scripted game in which the walls are learnt by playing.
import type { Kind } from './rules'
export interface Experiment {
  id: string
  /** The chapter it belongs to (shown above the title). */
  part: string
  title: string
  fen: string
  /** What to do (shown after the prediction). */
  task: string
  /** The intended move (glows as a hint; other legal moves are allowed only in 'move'). */
  move: [string, string]
  /** Cushion shots bend at this square (hint arrow and move matching). */
  via?: string
  predict?: { q: string; options: string[]; answer: number }
  explain: string
  newton?: boolean
  /**
   * legend: nothing to play; the board shows every mark at once, each one labelled.
   * tour: select each of these pieces once (their moves are dotted on the board).
   * script: a short game. Black opens with `first`, then for each of your moves (`you`, matched exactly) Black answers
   *         with `them[i]`, and `say[i]` is what the notebook says after it.
   */
  kind?: 'legend' | 'tour' | 'script'
  tour?: Kind[]
  script?: { first?: string; you: string[]; them: string[]; say: string[] }
}
/** The legend's position: White's queen on d4 has a push (d5), a capture (b2) and a loss (f4) in reach; the walls show
 *  each of their three states on the first-rank tiles. */
export const LEGEND_FEN = '3k4/8/8/3n4/3Q1rP1/8/1p6/4K3 w - - 0 1 #0222212222221222'
export const EXPERIMENTS: Experiment[] = [
  {
    id: 'legend', part: '판 읽기', title: '판 위의 표시', kind: 'legend', fen: LEGEND_FEN, move: ['d4', 'd4'],
    task: '',
    explain: 'd4의 퀸을 골라 두었습니다. 판에 그려진 것이 전부 이 퀸이 할 수 있는 일입니다. 점은 그냥 갈 수 있는 칸, 고리는 부딪치는 칸이고, 고리가 그려진 길이가 충격량입니다. 고리의 색이 결과입니다. 산호색은 상대 기물이, 청색은 내 기물이 떨어지고, 호박색은 밀기만 합니다. 오른쪽 목록에 나머지 표시도 모아 두었습니다.',
  },
  {
    id: 'tour', part: '체스', title: '기물의 움직임', kind: 'tour', tour: ['k', 'q', 'r', 'b', 'n', 'p'],
    fen: '4k3/8/8/8/3Q4/1N3B2/4P3/R3K3 w - - 0 1', move: ['d4', 'd4'],
    task: '여섯 기물을 하나씩 눌러, 어디로 갈 수 있는지 보세요.',
    explain: '킹은 어느 쪽으로든 한 칸. 퀸은 가로, 세로, 대각선으로 원하는 만큼. 룩은 가로와 세로, 비숍은 대각선으로 원하는 만큼(그래서 비숍은 평생 한 가지 색의 칸만 밟습니다). 나이트는 L자로 뛰어, 사이의 기물을 넘습니다. 폰은 앞으로만 갑니다. 기물이 움직이는 길은 체스와 똑같습니다. 다른 것은 잡는 방법 하나입니다. 衝에서는 상대 기물을 지우지 않고, 부딪칩니다.',
  },
  {
    id: 'move', part: '체스', title: '폰의 첫걸음', fen: '7k/8/8/8/8/8/4P3/6K1 w - - 0 1', move: ['e2', 'e4'],
    task: '폰을 두 칸 앞으로 두세요.',
    explain: '폰은 앞으로 한 칸씩 갑니다. 처음 자리에서만 두 칸을 갈 수 있고, 뒤로는 가지 못합니다. 상대 기물은 대각선 앞으로 잡습니다(衝에서는 대각선 앞으로 부딪칩니다).',
  },
  {
    id: 'castle', part: '체스', title: '캐슬링', fen: '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', move: ['e1', 'g1'],
    task: '킹을 g1로 두 칸 옮겨 캐슬링하세요. 룩이 킹을 넘어 f1에 섭니다.',
    explain: '킹과 룩이 한 번도 움직이지 않았고 사이가 비어 있으면, 한 수에 킹을 룩 쪽으로 두 칸 옮기고 룩을 킹 너머로 붙입니다. 체크를 받는 중이거나 킹이 지나는 칸이 공격받으면 할 수 없습니다. 衝에서도 같습니다. 킹을 가장자리 구석으로 숨기는 수이니, 성벽이 서 있을 때 더 든든합니다.',
  },
  {
    id: 'enpassant', part: '체스', title: '앙파상', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', move: ['e5', 'd6'],
    task: '흑 폰이 방금 d7에서 두 칸 와서 e5 폰 옆에 섰습니다. e5 폰을 d6으로 보내 앙파상으로 잡으세요.',
    explain: '상대 폰이 처음 두 칸을 와서 내 폰 바로 옆에 서면, 바로 다음 수에 한해 한 칸만 온 것처럼 대각선으로 잡을 수 있습니다. 衝에서도 앙파상은 그대로입니다. 지나간 자리를 치는 수라 부딪침 없이 잡힙니다.',
  },
  {
    id: 'promo', part: '체스', title: '프로모션', fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', move: ['a7', 'a8'],
    task: 'a7의 폰을 마지막 줄 a8로 보내세요. 무엇이 될지 고릅니다.',
    explain: '폰이 마지막 줄에 닿으면 퀸, 룩, 비숍, 나이트 가운데 하나로 바뀝니다. 대개 퀸입니다. 衝에서는 질량도 바뀝니다. 질량 1의 폰이 질량 9의 퀸이 됩니다.',
  },
  {
    id: 'heavy', part: '衝의 물리', title: '무거운 것과 가벼운 것', fen: '7k/8/p7/8/8/8/8/R6K w - - 0 1', move: ['a1', 'a6'],
    predict: { q: '룩(질량 5)이 다섯 칸을 달려와 폰(질량 1)에 부딪치면, 폰은?', options: ['거의 안 움직인다', '한 칸 밀린다', '판 밖으로 날아간다'], answer: 2 },
    task: '룩으로 폰에 부딪쳐 보세요.',
    explain: '무거운 것이 가벼운 것을 치면, 가벼운 것은 더 빠르게 튕겨 나갑니다. 룩도 멈추지 않고 따라갑니다. 운동량은 그대로입니다.',
  },
  {
    id: 'cradle', part: '衝의 물리', title: '같은 질량', fen: '7k/8/8/8/8/8/7K/R4rr1 w - - 0 1', move: ['a1', 'f1'],
    predict: { q: '룩이 f1의 룩을 칩니다. 바로 뒤 g1에도 룩이 붙어 있습니다. 날아가는 것은?', options: ['맞은 f1 룩', '뒤의 g1 룩', '둘 다'], answer: 1 },
    task: 'a1의 룩으로 f1을 치세요.',
    explain: '같은 질량끼리는 속도를 통째로 넘겨주고 멈춥니다. 이것이 뉴턴의 요람입니다. 일렬로 선 기물은 벽이 아니라 도화선입니다.',
  },
  {
    id: 'bounce', part: '衝의 물리', title: '가벼운 것과 무거운 것', fen: '7k/8/8/8/8/2q5/1P6/7K w - - 0 1', move: ['b2', 'c3'],
    predict: { q: '폰(질량 1)이 퀸(질량 9)에 부딪치면?', options: ['퀸이 날아간다', '폰이 튕겨 나온다', '둘 다 그 자리에 멈춘다'], answer: 1 },
    task: '폰으로 퀸을 쳐 보세요.',
    explain: '가벼운 것은 무거운 것에 튕겨 나옵니다. 폰은 뒤로 밀려났고 퀸은 거의 움직이지 않았습니다.',
  },
  {
    id: 'stomp', part: '衝의 물리', title: '나이트의 낙하', fen: '7k/8/8/3b4/8/4N3/8/7K w - - 0 1', move: ['e3', 'd5'],
    predict: { q: '나이트가 비숍 위로 떨어집니다. 비숍은?', options: ['옆으로 밀려난다', '그 자리에서 짓밟힌다', '나이트를 튕겨 낸다'], answer: 1 },
    task: '나이트로 비숍 위에 내려앉아 짓밟으세요.',
    explain: '나이트는 위에서 수직으로 떨어져 짓밟습니다. 완전 비탄성 충돌이라 운동에너지는 열이 됩니다. 단, 질량 3 이하(폰, 나이트, 비숍)만. 룩, 퀸, 킹은 너무 커서 올라설 수 없습니다.',
  },
  {
    id: 'shock', part: '衝의 물리', title: '착지 충격파', fen: '7k/8/8/r7/8/2N5/8/7K w - - 0 1', move: ['c3', 'b5'],
    predict: { q: '나이트가 빈 칸 b5에 내려앉습니다. 바로 옆 a5의 룩은?', options: ['그대로 있다', '한 칸 밀려 판 밖으로 떨어진다', '나이트를 밀어낸다'], answer: 1 },
    task: '나이트를 b5에 내려앉히세요.',
    explain: '나이트가 내려앉는 곳마다 충격파가 퍼집니다. 상하좌우로 붙어 있는 적 기물(질량 5 이하)은 한 칸 밀려나고, 그곳이 낭떠러지면 떨어집니다. 퀸과 킹은 버팁니다.',
  },
  {
    id: 'cushion', part: '衝의 물리', title: '비숍의 쿠션', fen: '7k/2p5/8/8/8/8/8/4B2K w - - 0 1', move: ['e1', 'c7'], via: 'a5',
    predict: { q: '비숍이 a5에서 판 가장자리에 튕겨 c7의 폰을 칩니다. 여섯 칸을 달린 비숍에 맞은 폰은?', options: ['꿈쩍 않는다', '한 칸 밀린다', '판 밖으로 날아간다'], answer: 2 },
    task: '당구의 쿠션처럼, 비숍으로 벽을 맞고 c7을 치세요.',
    explain: '비숍은 가장자리에서 한 번 튕길 수 있습니다(모서리는 안 됩니다). 꺾인 길도 도움닫기 거리에 모두 들어가서, 돌아갈수록 빨라집니다.',
  },
  {
    id: 'phalanx', part: '衝의 물리', title: '팔랑크스', fen: '7k/8/8/2pp4/8/8/8/2R4K w - - 0 1', move: ['c1', 'c5'],
    predict: { q: '혼자 있는 폰이라면 룩에 맞아 판 밖으로 날아갑니다. 이번에는 c5 폰 옆(d5)에 폰이 하나 붙어 있습니다.', options: ['그래도 날아간다', '이웃이 받쳐 판 끝에서 멈춘다', '두 폰이 함께 날아간다'], answer: 1 },
    task: '룩으로 c5를 치세요.',
    explain: '충돌선에 나란히 붙은 아군 폰은 맞은 폰을 받쳐 줍니다. 이웃 하나당 질량이 1씩(최대 2) 늘어납니다. 폰은 사슬보다 벽으로 설 때 강합니다.',
  },
  {
    id: 'light', part: '衝의 물리', title: '빛보다 빠를 수 없다', fen: 'k7/8/8/8/8/8/K7/2Q1p3 w - - 0 1', move: ['c1', 'e1'],
    predict: { q: '뉴턴 역학으로 계산하면 이 폰은 판 밖으로 날아갑니다. 이 세계에서는?', options: ['역시 판 밖으로', '판 끝에 멈춘다'], answer: 1 },
    task: '퀸으로 폰을 치세요. 흐린 분필이 뉴턴의 답입니다.',
    explain: '이 세계에서 빛은 한 턴에 4칸을 갑니다. 속도는 빛을 넘지 못하고, 운동량 p = γmv만 커집니다. 뉴턴이 틀리는 순간입니다.',
    newton: true,
  },
  {
    id: 'cliff', part: '판의 운명', title: '낭떠러지', fen: '7k/8/8/8/8/8/8/K6q w - - 0 1', move: ['a1', 'b2'],
    predict: { q: '흑 퀸이 일곱 칸을 달려와 구석의 킹(질량 10)을 치면?', options: ['킹은 무거워서 버틴다', '킹이 판 밖으로 날아간다'], answer: 1 },
    task: '체크입니다. 킹이 떨어질 수 있습니다. 킹을 가장자리에서 빼내세요.',
    explain: '衝의 규칙은 하나입니다. 킹이 판 밖으로 떨어지면 집니다. 체크는 "다음 수에 내 킹이 떨어질 수 있는 상태", 메이트는 "어떻게 두어도 떨어짐을 막을 수 없는 상태"입니다. 그래서 판 한가운데에서는 퀸이 킹 바로 옆에 붙어도 체크가 아닙니다. 밀어도 떨어지지 않으니까요. 가장자리가 위험하고 중앙이 안전합니다.',
  },
  {
    id: 'collapse', part: '판의 운명', title: '붕괴', fen: '8/7p/8/4k3/8/8/8/K7 w - - 0 30', move: ['a1', 'b2'],
    predict: { q: '30수가 되면 판의 가장 바깥 고리가 무너집니다. a1의 킹이 그대로 있으면?', options: ['킹은 무거워서 버틴다', '킹도 함께 떨어진다'], answer: 1 },
    task: '킹을 안쪽 고리로 옮기세요. 바깥 고리에 남는 수는 둘 수 없습니다.',
    explain: '30수, 44수, 58수에 바깥부터 한 고리씩 무너집니다. 그 위에 있던 기물은 모두 떨어집니다(h7의 폰처럼). 판이 좁아질수록 킹은 숨을 곳이 없습니다. 마지막엔 스모입니다. 그리고 어느 수를 두어도 킹이 떨어지는 「궁지」에 몰리면, 둘 수밖에 없으니 집니다. 체스의 스테일메이트(무승부)와 다른 점입니다.',
  },
  {
    id: 'wall', part: '판의 운명', title: '성벽', fen: '4k3/8/8/8/8/8/8/K3Q3 w - - 0 1 #2222222222222222', move: ['e1', 'e8'],
    predict: { q: '퀸이 일곱 칸을 달려 e8의 킹을 칩니다. 킹 뒤 판 테두리 속에는 성벽이 숨어 있습니다.', options: ['킹이 판 밖으로 날아간다', '성벽이 솟아 킹을 받아 내고, 그 한 방에 무너진다', '퀸이 튕겨 나간다'], answer: 1 },
    task: '퀸으로 e8의 킹을 치세요.',
    explain: '대국은 양쪽 첫 줄 뒤 테두리 속에 성벽을 숨겨 두고 시작합니다. 기물이 그 끝으로 밀려 나가려 하면 바닥의 덮개가 열리고 성벽이 톱니를 물고 올라와 막습니다. 성벽은 움직이지 않으니 부딪친 기물은 같은 빠르기로 되돌아오고, 충격은 성벽이 떠안습니다. 첫 줄 칸 모서리의 숫자가 성벽의 상태입니다. 2는 온전, 1은 금 감, 0은 무너짐. 세게 맞으면 한 단계, 아주 세게(이번 퀸처럼 일곱 칸을 달려) 맞으면 한 번에 무너집니다. 무너진 칸은 다시 낭떠러지입니다. 양옆(a, h 줄)은 처음부터 낭떠러지이고, 붕괴로 바깥 고리가 무너지면 성벽도 함께 사라집니다.',
  },
  {
    id: 'game', part: '실전 연습', title: '성벽을 깨는 법', kind: 'script', fen: '2rkr3/2p1p3/8/8/4r3/8/8/3QK3 b - - 0 1 #2222222222222222', move: ['d1', 'd8'],
    script: {
      first: 'e4e1',
      you: ['d1d8', 'c4d5'],
      them: ['e4d4'],
      say: ['흑은 둘 수 있는 수가 하나뿐이었습니다. 룩으로 내 퀸을 쳐 d파일에서 밀어냈습니다(c4). 그러나 흑 킹 뒤의 성벽은 0. 퀸을 다시 d파일로 보내세요. d5로.'],
    },
    task: '흑 룩이 e1의 내 킹을 쳤습니다. 테두리 속 성벽이 솟아 킹을 받아 냈고, e1 모서리의 숫자가 1로 줄었습니다(금 감). 이제 내 차례. 흑 킹은 d8에 갇혀 있습니다. 퀸으로 d8을 끝까지 달려 치세요.',
    explain: '일곱 칸을 달린 퀸은 성벽을 한 번에 무너뜨립니다. 무너진 성벽은 다시 서지 않으니, 그 줄의 킹은 이제 판 끝에 서 있는 셈입니다. 흑은 어떻게 두어도 다음 수에 떨어지는 것을 막을 수 없습니다. 메이트입니다. 내 성벽은 지키고(킹을 금 간 성벽 앞에 오래 두지 말 것), 상대의 성벽은 한 곳에 모아 깨세요.',
  },
]

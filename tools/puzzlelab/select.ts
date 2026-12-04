// npx tsx tools/puzzlelab/select.ts <archive.json> [old-book.json] [out.json]
// From the quality-diversity archive to a book of 100: economy (pieces the idea does not use go, unless they make the
// problem genuinely harder for the model person), final measurements (model A with more people; held out: model B and
// the strategy portfolio), seals as variations, and tiers by ABSOLUTE effort (each star doubles the expected effort),
// never by rank: if no candidate is hard enough for ★10, ★10 stays short and the log says so.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fromFen } from '../../src/engine/rules.ts'
import { solve, shape, effort, mateEffort, portfolio, PERSON_B } from '../../src/content/hardness.ts'
import type { Puzzle, Seal, Goal } from '../../src/content/puzzle.ts'
import { fenOf, mechanic, type Scored } from './core.ts'

const [src = 'docs/research/archive-v1.6.json', oldSrc = 'src/content/puzzles.json', out = 'src/content/puzzles.json'] = process.argv.slice(2)
const archive = JSON.parse(readFileSync(src, 'utf8')) as Scored[]
const old = JSON.parse(readFileSync(oldSrc, 'utf8')) as Puzzle[]
const t0 = Date.now(), log = (...a: unknown[]) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + 's', ...a)

/** Each star doubles the expected effort of the model person (in tries). */
export const BANDS = [.6, 1.2, 2.5, 5, 10, 20, 40, 80, 160, Infinity]
const tierOf = (e: number) => BANDS.findIndex(b => e < b) + 1

// ── economy ──
function economise(s: Scored): Scored {
  let cur = s
  for (let changed = true; changed;) {
    changed = false
    const b = fromFen(cur.fen).board
    const movers = new Set(cur.sol.map(u => u.slice(0, 2)))
    for (let q = 0; q < 64; q++) {
      const x = b[q]; if (!x) continue
      if (cur.goal.type === 'target' && cur.goal.squares.includes(q)) continue
      const nb = b.slice(); nb[q] = null
      if (!nb.some(y => y?.side === 'w') || !nb.some(y => y?.side === 'b')) continue
      const fen = fenOf(nb), goal: Goal = cur.goal.type === 'drop' ? { ...cur.goal, n: Math.min(cur.goal.n, nb.filter(y => y?.side === 'b').length) } : cur.goal
      const t = solve(fen, cur.depth, goal); if (t.solutions.length !== 1 || t.shorter || t.solutions[0].join() !== cur.sol.join()) continue
      const sh = shape(fen, goal, t.solutions[0]); if (cur.depth > 1 && (!sh.allNeeded || !sh.ordered)) continue
      const e = effort(fen, cur.depth, goal, { preview: true, declare: false }, 40, 3).mean
      // a piece stays only if it makes the problem at least a fifth harder (a real try, not decoration)
      if (e >= cur.effort / 1.2) { cur = { ...cur, fen, goal, effort: e, shape: sh, pieces: cur.pieces - 1 }; changed = true; void movers; break }
    }
  }
  return cur
}

// ── measure ──
interface Cand { s: Scored; seals: Seal[]; e: number; eB: number; pSolve: number; dec: number; tier: number }
const seen = (seals: Seal[]) => ({ preview: !seals.includes('盲'), declare: seals.includes('宣') })
function measure(s: Scored, seals: Seal[]): Cand {
  const a1 = effort(s.fen, s.depth, s.goal, seen(seals), 96, 11), a2 = effort(s.fen, s.depth, s.goal, seen(seals), 96, 29)
  const e = (a1.mean + a2.mean) / 2, eB = effort(s.fen, s.depth, s.goal, seen(seals), 96, 47, 'clash', PERSON_B).mean
  const dec = portfolio(s.fen, s.depth, s.goal, 32, 5).deceptive
  return { s, seals, e, eB, pSolve: (a1.pSolve + a2.pSolve) / 2, dec, tier: tierOf(e) }
}

// candidates: the archive's elites, economised, with seal variations for the deeper ones
const cache = src.replace(/\.json$/, '') + '-pool.json'
const pool: Cand[] = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : []
const byCell = new Map<string, Scored[]>(); for (const s of archive) byCell.set(s.cell, [...(byCell.get(s.cell) ?? []), s])
log('archive', archive.length, 'cells', byCell.size)
let n = 0
for (const s0 of pool.length ? [] : archive) {
  const s = economise(s0)
  const base = measure(s, [])
  if (base.pSolve < .03) continue // the model person almost never finds it: obscure, not hard
  pool.push(base)
  if (s.depth >= 2 && base.tier >= 5) { const c = measure(s, ['盲']); if (c.pSolve >= .03) pool.push(c) }
  if (s.depth >= 2 && base.tier >= 6) { const c = measure(s, ['宣']); if (c.pSolve >= .03) pool.push(c) }
  if (++n % 50 === 0) log('measured', n, 'pool', pool.length)
}
log('pool', pool.length); if (!existsSync(cache)) writeFileSync(cache, JSON.stringify(pool))

// mate problems from the old book, measured by the same kind of person
const mates: Cand[] = old.filter(p => p.goal.type === 'mate').map(p => {
  const e = mateEffort(p.fen, p.depth, 96, p.id), eB = mateEffort(p.fen, p.depth, 96, p.id + 7, PERSON_B)
  const s = { fen: p.fen, goal: p.goal, depth: p.depth, sol: p.solution, solutions: p.solutions, shape: { depth: p.depth, pieces: 1, sameTwice: false, repositionThenHit: false, allNeeded: true, ordered: true, mech: ['mate'], sacrifice: false }, effort: e.mean, firstTry: 0, cell: 'mate', quality: 0, pieces: 0 } as Scored
  return { s, seals: ['敵'] as Seal[], e: e.mean, eB: eB.mean, pSolve: e.pSolve, dec: NaN, tier: tierOf(e.mean) }
})

// ── the book: ten a tier, as varied as possible (cells first), unsealed preferred at low tiers ──
const book: (Puzzle & { effort: number; effortB: number; deceptive: number; cell: string })[] = []
const used = new Set<string>()
for (let t = 1; t <= 10; t++) {
  const cands = [...pool, ...mates].filter(c => c.tier === t && !used.has(c.s.fen + JSON.stringify(c.s.goal)))
  const picked: Cand[] = [], cells = new Map<string, number>()
  const score = (c: Cand) => c.s.quality + (c.seals.length && c.seals[0] !== '敵' ? (t >= 8 ? .3 : -1) : 0) - 1.2 * (cells.get(c.s.cell.split('/').slice(0, 3).join('/')) ?? 0) + (c.s.shape.pieces >= 2 ? .8 : 0) + (c.s.cell === 'mate' ? (picked.filter(x => x.s.cell === 'mate').length >= 2 ? -3 : 2) : 0)
  while (picked.length < 10) {
    const rest = cands.filter(c => !picked.includes(c) && !picked.some(p => p.s.fen === c.s.fen))
    if (!rest.length) break
    rest.sort((a, b) => score(b) - score(a))
    const c = rest[0]; picked.push(c); used.add(c.s.fen + JSON.stringify(c.s.goal))
    const k = c.s.cell.split('/').slice(0, 3).join('/'); cells.set(k, (cells.get(k) ?? 0) + 1)
  }
  if (picked.length < 10) log('★' + t, 'only', picked.length, 'problems reach this band')
  for (const c of picked.sort((a, b) => a.e - b.e)) {
    const s = c.s, mate = s.goal.type === 'mate'
    const tree = mate ? null : solve(s.fen, s.depth, s.goal)
    const seals: Seal[] = mate ? (s.depth >= 2 ? ['敵', '三'] : ['敵']) : [...c.seals, ...(s.depth === 2 ? ['二'] : s.depth === 3 ? ['三'] : []) as Seal[], ...(t === 10 ? ['一'] as Seal[] : [])]
    book.push({ id: 0, tier: t, fen: s.fen, depth: s.depth, goal: s.goal, solution: s.sol, total: tree?.lines ?? 0, solutions: 1, score: +c.e.toFixed(2), seals: [...new Set(seals)], theme: mate ? 'mate' : mechanic(s.shape), tries: 0, effort: +c.e.toFixed(2), effortB: +c.eB.toFixed(2), deceptive: +(c.dec || 0).toFixed(2), cell: s.cell })
  }
}
book.forEach((p, i) => { p.id = i + 1 })
// names: they hint at the idea, never the answer
const NAMES: Record<string, string[]> = {
  direct: ['정면', '곧은 길', '첫 충돌', '무게의 차이', '한 줄기', '똑바로', '맞부딪침', '직선', '정직한 수', '마주 선 둘'],
  chain: ['요람', '건네받은 속도', '도화선', '맨 끝의 한 알', '연쇄', '도미노', '이어지는 충격', '긴 사슬', '전달의 길', '끝까지', '한 줄', '연결', '릴레이', '줄 끝의 손님'],
  cushion: ['쿠션', '벽을 맞고', '돌아가는 길', '반사각', '가장자리의 각', '꺾인 빛', '모서리 손님', '당구대', '되돌아온 길', '비스듬히', '입사각', '두 번 꺾기', '거울', '틀을 빌려', '모서리의 약속', '굽은 화살', '숨은 각도', '테두리 산책', '각의 노래', '먼 길로', '꺾이는 순간', '빛의 길'],
  knight: ['수직 낙하', '위에서', '말발굽', '내려앉기', '착지의 파문', '발밑의 진동', '기수', '도약', '하늘에서', '착지점', '울리는 판', '발자국', '둥지', '구름 위', '낙하산', '뛰어넘기', '발굽 소리', '공중의 길', '떨어지는 별', '여덟 갈래', '진원지', '여진', '파문', '포탄'],
  bounce: ['되튐', '가벼운 쪽', '튕겨 나온 것', '물러섬', '나란히', '버팀목', '반동', '튕겨 돌아오기', '맞받아치기', '용수철', '물러서는 힘', '가벼움의 무게', '되돌림', '튀는 공', '탄성', '뒷걸음', '반작용', '되울림', '맞닿음'],
  sacrifice: ['희생', '내주는 수', '대가', '버리는 돌', '값비싼 길', '빈자리', '남는 것', '마지막 선물', '자리를 비우다', '대신 떨어지다', '건너는 다리', '맡겨 둔 것', '홀로 남은 길', '빌린 무게', '작별', '징검돌', '밀어 주는 손', '비운 손'],
  mate: ['낭떠러지', '마지막 한 수', '가장자리', '벼랑 끝', '밀려난 왕', '마지막 걸음', '기울어진 판', '심연', '균형의 끝', '바람 부는 가장자리'],
}
const usedNames = new Set<string>()
for (const p of book) {
  const pool2 = [...(p.depth >= 2 && p.theme !== 'mate' ? ['두 번의 충격', '자리 만들기', '순서', '맞물림', '길 만들기', '설계도', '협동', '두 손', '먼저 저쪽', '숨은 경로', '세 박자', '준비된 길', '톱니', '박자', '손발', '이인삼각', '징검다리', '준비 운동', '앞서 놓인 돌', '열쇠와 자물쇠', '두 겹', '서곡', '공모', '포석', '맞춘 시계', '계단', '이음매', '합주', '틈', '돌쩌귀'] : []), ...(NAMES[p.theme] ?? ['문제'])]
  p.name = pool2.find(x => !usedNames.has(x)) ?? pool2[0] + ' ' + p.id; usedNames.add(p.name)
}
writeFileSync(out, '[\n' + book.map(p => JSON.stringify(p)).join(',\n') + '\n]\n')
for (let t = 1; t <= 10; t++) { const ps = book.filter(p => p.tier === t); if (ps.length) log('★' + t, ps.length, 'effort', Math.min(...ps.map(p => p.effort)).toFixed(1), '..', Math.max(...ps.map(p => p.effort)).toFixed(1), ps.map(p => p.cell).join(' ')) }
log('wrote', book.length, 'problems to', out)

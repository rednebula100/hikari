// npx tsx tools/puzzlelab/compose.ts <archive.json> <old-book.json> <out.json> [report.json]
// v1.7: the book is composed as a whole, not filled tier by tier from a pile.
//
// Why (spec §16-c, root causes): v1.6 measured diversity on descriptors (piece count, mechanic label), never on the
// idea, so the same idea moved two squares, mirrored, or with a constraint added came back as a "new" problem; seal
// variants of one position were sold as separate problems; constraints were added at random; and the stars came from
// one model person whose second opinion (model B) shared its notion of a natural move.
//
// What this does:
//  1. Candidates: the archive's elites and every v1.6 problem (so each old problem is judged by the same rules and gets
//     a written verdict). Constraints are stripped and only come back if the counterfactual says they matter.
//  2. Economy: a piece the idea does not need goes, unless it makes the problem a fifth harder (a real try).
//  3. Measures: model A (two crowds of 96), model B, the strategy portfolio, and an independent judge that has no
//     model of "natural" at all (shallowGap: how many first moves look at least as good as the key to a one-ply
//     greedy reading). Stars come from A in absolute bands that double; a problem whose measures disagree by more
//     than two bands is not trusted and stays out; a key that the greedy judge ranks first cannot sit above ★3.
//  4. Admission: a problem needs its own reason to exist. Within the whole book: no repeated idea (the semantic
//     signature: actors, mechanisms and roles in order), no position within 3 pieces of another under the board's
//     symmetries, no repeated solution, no seal variants. Every multi-move problem is interlocked (each move before
//     the last prepares a later one) and has a trap (a tempting first move that fails).
//  5. Composition: knight-first problems at most a quarter of the book and three a tier; at least three different
//     first mechanisms a tier; order inside a tier by effort, then no two neighbours with the same first move idea.
//  6. Every problem gets its key idea in words (shown after it is solved) and a name that hints without telling.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { cpus } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { fromFen, type Kind } from '../../src/engine/rules.ts'
import { targetMoves, targetStep, findMove } from '../../src/content/puzzle.ts'
import { solve, shape, effort, mateEffort, portfolio, PERSON_B } from '../../src/content/hardness.ts'
import type { Puzzle, Seal, Goal } from '../../src/content/puzzle.ts'
import { fenOf, mechanic, type Scored } from './core.ts'
import { meaning, canon, distance, interlocked, shallowGap, type Meaning, type Step } from './semantics.ts'

/** ★t holds efforts in [BANDS[t-2], BANDS[t-1]): each star doubles. ★2 starts where the old ★3 averaged (1.97). */
export const BANDS = [2, 4, 8, 16, 32, 64, 128, 256, 512, Infinity]
const tierOf = (e: number) => BANDS.findIndex(b => e < b) + 1

interface Cand {
  fen: string; goal: Goal; depth: number; sol: string[]; origin: string
  e: number; eB: number; pSolve: number; dec: number; tier: number; tierB: number
  gap: { rank: number; above: number; space: number }; m: Meaning; pieces: number; quality: number; canon: string
}

// ── work done in workers: economy and measurement of one candidate ──
function economise(s: { fen: string; goal: Goal; depth: number; sol: string[]; effort: number }) {
  let cur = { ...s }
  for (let changed = true; changed;) {
    changed = false
    const b = fromFen(cur.fen).board
    for (let q = 0; q < 64; q++) {
      const x = b[q]; if (!x) continue
      if (cur.goal.type === 'target' && cur.goal.squares.includes(q)) continue
      const nb = b.slice(); nb[q] = null
      if (!nb.some(y => y?.side === 'w') || !nb.some(y => y?.side === 'b')) continue
      const fen = fenOf(nb), goal: Goal = cur.goal.type === 'drop' ? { ...cur.goal, n: Math.min(cur.goal.n, nb.filter(y => y?.side === 'b').length) } : cur.goal
      const t = solve(fen, cur.depth, goal); if (t.solutions.length !== 1 || t.shorter || t.solutions[0].join() !== cur.sol.join()) continue
      const sh = shape(fen, goal, t.solutions[0]); if (cur.depth > 1 && (!sh.allNeeded || !sh.ordered)) continue
      const e = effort(fen, cur.depth, goal, { preview: true, declare: false }, 40, 3).mean
      if (e >= cur.effort / 1.2) { cur = { ...cur, fen, goal, effort: e }; changed = true; break }
    }
  }
  return cur
}
/** A constraint stays only if, without it, the problem has more than one answer or a shorter one. */
function loosen(fen: string, goal: Goal, depth: number, sol: string[]): Goal | null {
  if (goal.type === 'mate' || !goal.keep) return goal
  const loose = { ...goal, keep: false } as Goal, t = solve(fen, depth, loose)
  if (t.solutions.length === 1 && !t.shorter && t.solutions[0].join() === sol.join()) return { ...goal, keep: undefined } as Goal
  return goal
}
function work(job: { fen: string; goal: Goal; depth: number; sol: string[]; effort: number; origin: string }): Cand | { reject: string; origin: string } {
  const { origin } = job
  if (job.goal.type === 'mate') {
    const a = mateEffort(job.fen, job.depth, 96, 11), a2 = mateEffort(job.fen, job.depth, 96, 29), b = mateEffort(job.fen, job.depth, 96, 47, PERSON_B)
    const e = (a.mean + a2.mean) / 2
    const m: Meaning = { steps: [{ actor: 'mate', mech: ['mate'], effect: 't', role: ['strike'] }], sig: 'mate' + job.depth + ':' + canon(job.fen), idea: 'mate' + job.depth + ':' + job.sol[0], trap: '-', constraint: 'none', lure: { better: 0, dead: 0 }, pieces: { white: '', black: '' } }
    return { fen: job.fen, goal: job.goal, depth: job.depth, sol: job.sol, origin, e, eB: b.mean, pSolve: a.pSolve, dec: NaN, tier: tierOf(e), tierB: tierOf(b.mean), gap: { rank: NaN, above: NaN, space: NaN }, m, pieces: 1, quality: 0, canon: canon(job.fen) }
  }
  const goal0 = loosen(job.fen, job.goal, job.depth, job.sol)
  if (!goal0) return { reject: 'unsound', origin }
  const t0 = solve(job.fen, job.depth, goal0)
  if (t0.solutions.length !== 1 || t0.shorter) return { reject: 'not unique (' + t0.solutions.length + ' answers' + (t0.shorter ? ', a shorter one' : '') + ')', origin }
  const s = economise({ ...job, goal: goal0 })
  const tree = solve(s.fen, s.depth, s.goal)
  const sh = shape(s.fen, s.goal, s.sol)
  if (s.depth > 1 && (!sh.allNeeded || !sh.ordered)) return { reject: 'not every move needed in order', origin }
  const m = meaning(s.fen, s.goal, s.sol, tree)
  if (s.depth > 1 && !interlocked(m.steps)) return { reject: 'independent shots (no move prepares a later one)', origin }
  if (m.constraint === 'idle') return { reject: 'the constraint does nothing', origin }
  if (s.depth > 1 && m.lure.dead < 1) return { reject: 'no trap (no tempting first move fails)', origin }
  const seen = { preview: true, declare: false }
  const a1 = effort(s.fen, s.depth, s.goal, seen, 96, 11), a2 = effort(s.fen, s.depth, s.goal, seen, 96, 29)
  const e = (a1.mean + a2.mean) / 2, eB = effort(s.fen, s.depth, s.goal, seen, 96, 47, 'clash', PERSON_B).mean
  const dec = portfolio(s.fen, s.depth, s.goal, 32, 5).deceptive
  const gap = shallowGap(s.fen, s.goal, s.sol, tree.lines)
  const roles = new Set(m.steps.flatMap(x => x.role)).size
  const quality = .5 * (sh.pieces >= 2 ? 1 : 0) + .3 * roles + .25 * Math.min(4, m.lure.dead) + .15 * Math.min(6, gap.above) - .3 * (sh.sameTwice ? 1 : 0) + .4 * Math.min(1, dec)
  return { fen: s.fen, goal: s.goal, depth: s.depth, sol: s.sol, origin, e, eB, pSolve: (a1.pSolve + a2.pSolve) / 2, dec, tier: tierOf(e), tierB: tierOf(eB), gap, m, pieces: sh.pieces, quality, canon: canon(s.fen) }
}
if (!isMainThread) {
  for (const job of workerData.jobs as Parameters<typeof work>[0][]) {
    let r: ReturnType<typeof work>
    try { r = work(job) } catch (err) { r = { reject: 'error ' + String(err).slice(0, 80), origin: job.origin } }
    parentPort!.postMessage({ k: job.origin + '|' + job.fen + '|' + JSON.stringify(job.goal) + '|' + job.sol.join(' '), r })
  }
  parentPort!.postMessage('done')
}

// ── the main thread: candidates, measurement in parallel, composition ──
if (isMainThread) {
  const [src = 'docs/research/archive-v1.7.json', oldSrc = 'src/content/puzzles.json', out = 'src/content/puzzles.json', reportOut = 'docs/research/compose-v1.7.json'] = process.argv.slice(2)
  const t0 = Date.now(), log = (...a: unknown[]) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + 's', ...a)
  // several archives may be given, comma separated (the main search and the first-tier search)
  const archive = src.split(',').flatMap(f => JSON.parse(readFileSync(f, 'utf8')) as (Scored & { meaning: Meaning })[])
  const old = JSON.parse(readFileSync(oldSrc, 'utf8')) as (Puzzle & { effort: number })[]
  // pre-selection: per idea and trap, the best few by quality (the archive keeps many geometric variants of one idea)
  const byIdea = new Map<string, (Scored & { meaning: Meaning })[]>()
  for (const s of archive) { if (s.depth > 1 && s.meaning.lure.dead < 1) continue; const k = s.meaning.idea + '#' + s.meaning.trap; byIdea.set(k, [...(byIdea.get(k) ?? []), s]) }
  const jobs: Parameters<typeof work>[0][] = []
  for (const list of byIdea.values()) for (const s of list.sort((a, b) => b.quality - a.quality || b.effort - a.effort).slice(0, 2)) jobs.push({ fen: s.fen, goal: s.goal, depth: s.depth, sol: s.sol, effort: s.effort, origin: 'archive' })
  for (const p of old) jobs.push({ fen: p.fen, goal: p.goal, depth: p.depth, sol: p.solution, effort: p.effort, origin: 'v1.6#' + p.id })
  if (process.env.LIMIT) jobs.splice(Number(process.env.LIMIT), jobs.length - Number(process.env.LIMIT) - old.length) // a dry run: few archive jobs, all old ones
  log('archive', archive.length, 'ideas', byIdea.size, 'jobs', jobs.length)
  const cache = reportOut.replace(/\.json$/, '-pool.json')
  // measurements are cached per candidate (its position, goal and answer as given), so a new archive measures only what is new
  const jobKey = (j: { fen: string; goal: Goal; sol: string[]; origin: string }) => j.origin + '|' + j.fen + '|' + JSON.stringify(j.goal) + '|' + j.sol.join(' ')
  const cached: Record<string, Cand | { reject: string; origin: string }> = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : {}
  const keyed = Array.isArray(cached) ? {} : cached // (an old list-shaped cache is measured again)
  const todo = jobs.filter(j => !(jobKey(j) in keyed))
  let results: (Cand | { reject: string; origin: string })[] = jobs.filter(j => jobKey(j) in keyed).map(j => keyed[jobKey(j)])
  log('cached', results.length, 'to measure', todo.length)
  if (todo.length) {
    const n = Math.max(1, cpus().length - 1), shards: typeof jobs[] = Array.from({ length: n }, () => [])
    todo.forEach((j, i) => shards[i % n].push(j))
    await Promise.all(shards.map(sh => new Promise<void>(res => {
      const w = new Worker(new URL(import.meta.url), { workerData: { jobs: sh }, execArgv: ['--import', 'tsx'] })
      w.on('message', m => { if (m === 'done') { void w.terminate(); res(); return } results.push(m.r); keyed[m.k] = m.r; if (results.length % 50 === 0) log('measured', results.length, '/', jobs.length) })
      w.on('error', e => { log('worker error', String(e)); res() })
    })))
    writeFileSync(cache, JSON.stringify(keyed))
  }
  const verdict = new Map<string, string>() // v1.6#id → what happened
  for (const r of results) if ('reject' in r && r.origin.startsWith('v1.6')) verdict.set(r.origin, 'dropped: ' + r.reject)
  let pool = results.filter((r): r is Cand => !('reject' in r))
  log('measured', results.length, 'sound', pool.length)
  // trust: the two model people must roughly agree, and a key the greedy judge reads first is not hard
  const trusted = (c: Cand) => c.goal.type === 'mate' || (Math.abs(c.tier - c.tierB) <= 2 && !(c.gap.rank <= 1 && c.tier > 3))
  for (const c of pool) if (!trusted(c) && c.origin.startsWith('v1.6')) verdict.set(c.origin, `dropped: the measures disagree (A ★${c.tier}, B ★${c.tierB}, greedy rank ${c.gap.rank})`)
  pool = pool.filter(c => trusted(c) && c.pSolve >= .03 && c.e >= .6)
  for (const c of results) if (!('reject' in c) && c.origin.startsWith('v1.6') && !verdict.has(c.origin) && (c.pSolve < .03 || c.e < .6)) verdict.set(c.origin, c.e < .6 ? `dropped: too easy for the new ★1 (effort ${c.e.toFixed(2)})` : 'dropped: almost nobody finds it (obscure, not hard)')

  // ── composition ──
  type Pick = Cand & { why?: string }
  const book: Pick[] = []
  const firstIdea = (c: Cand) => c.m.steps[0].actor + ':' + c.m.steps[0].mech.join('+')
  /** the first move's kind of act, whoever plays it (a quiet repositioning is one kind, by any piece) */
  const firstAct = (c: Cand) => c.goal.type === 'mate' ? 'mate' : c.m.steps[0].mech.filter(x => x !== 'recoil' && x !== 'cascade' && x !== 'wall').join('+')
  const quietFirst = (c: Cand) => firstAct(c) === 'quiet'
  const knightFirst = (c: Cand) => c.m.steps[0].actor === 'K'
  // one piece moved every time: v1.6 had brought this from 100% to 8%; the interlock rule (relay counts) let it
  // creep back to 78% in the first v1.7 draft, so it is capped by measure, not by hope
  const soloMemo = new Map<Cand, boolean>()
  const solo = (c: Cand): boolean => {
    if (c.depth < 2 || c.goal.type === 'mate') return false
    if (soloMemo.has(c)) return soloMemo.get(c)!
    let p = fromFen(c.fen); const ids = new Set<number>()
    for (const u of c.sol) { const m = findMove(targetMoves(p), u)!; ids.add(p.board[m.from]!.id); p = targetStep(p, m).pos }
    soloMemo.set(c, ids.size === 1); return ids.size === 1
  }
  const SOLO_CAP = 3
  // v1.8: from ★4 up at least six problems in ten move more than one piece (relay counted as interlock had let ★4 and
  // ★5 drift to 44% one-piece); the cap holds in both passes there, so a short band stays short rather than solo
  const soloCap = (t: number) => t >= 4 ? 4 : SOLO_CAP
  // one idea once, also for one-move problems: a different trap around the same shot reads as the same problem
  // (v1.7 first draft let idea+trap through at depth 1 and ★1 had the same bank shot three times)
  const ideaKey = (c: Cand) => c.m.idea
  const clash = (c: Cand): string | null => {
    for (const b of book) {
      if (ideaKey(b) === ideaKey(c) && c.goal.type !== 'mate') return 'same idea as ' + b.origin
      if (b.sol.join() === c.sol.join() && b.goal.type === c.goal.type) return 'same solution as ' + b.origin
      if (b.canon === c.canon || distance(b.fen, c.fen) <= 3) return 'nearly the same position as ' + b.origin
    }
    return null
  }
  // the hardest tiers are the scarcest: fill from ★10 down, each tier choosing for variety against what is chosen
  for (let t = 10; t >= 1; t--) {
    const here: Pick[] = []
    const cands = pool.filter(c => c.tier === t)
    // a mate is a different kind of experience (Black defends): one a tier where one reaches the band, ahead of
    // target problems that only score higher on target-problem qualities
    const score = (c: Cand) => c.quality
      + (c.goal.type === 'mate' ? (here.some(x => x.goal.type === 'mate') ? -9 : 6) : 0)
      - 1.5 * here.filter(x => firstIdea(x) === firstIdea(c)).length - .8 * here.filter(x => firstAct(x) === firstAct(c)).length
      - (knightFirst(c) ? .6 * here.filter(knightFirst).length : 0)
      + (c.depth === 3 && t >= 4 ? .4 : 0) + (c.depth === 1 && t >= 4 ? -.6 : 0)
      + (c.origin.startsWith('v1.6') ? .15 : 0) // a familiar problem that passes everything keeps its place over an equal stranger
    // two passes: with the one-piece cap, then (only if the band is short) without it
    for (const capped of [true, false]) while (here.length < 10) {
      const rest = cands.filter(c => !here.includes(c) && !book.includes(c)).sort((a, b) => score(b) - score(a))
      let took = false
      for (const c of rest) {
        if ((capped || t >= 4) && solo(c) && here.filter(solo).length >= soloCap(t)) continue
        const why = clash(c)
        if (why) { if (c.origin.startsWith('v1.6') && !verdict.has(c.origin)) verdict.set(c.origin, 'dropped: ' + why); continue }
        if (knightFirst(c) && (here.filter(knightFirst).length >= 2 || book.filter(knightFirst).length + 1 > 20)) continue
        if (quietFirst(c) && here.filter(quietFirst).length >= 3) continue // 「자리 잡고 친다」 must not become a tier's habit
        here.push(c); book.push(c); took = true; break
      }
      if (!took) break
    }
    if (process.env.WHY_TIER === String(t)) for (const c of cands.filter(c => !solo(c) && !here.includes(c))) log('  not taken', c.origin, c.m.idea, clash(c) ?? (knightFirst(c) ? 'knight cap' : quietFirst(c) ? 'quiet cap' : '?'))
    if (here.length < 10) log('★' + t, 'only', here.length, 'distinct problems reach this band')
    if (new Set(here.map(firstIdea)).size < Math.min(3, here.length)) log('★' + t, 'warning: first moves of one kind')
  }
  for (const c of pool) if (c.origin.startsWith('v1.6') && !verdict.has(c.origin) && !book.includes(c)) verdict.set(c.origin, `dropped: ★${c.tier} has ten problems with stronger reasons to exist`)
  // order: by tier, by effort, then break runs of the same first idea
  book.sort((a, b) => a.tier - b.tier || a.e - b.e)
  for (let i = 1; i < book.length; i++) {
    if (book[i].tier !== book[i - 1].tier || firstIdea(book[i]) !== firstIdea(book[i - 1])) continue
    const j = book.findIndex((x, k) => k > i && x.tier === book[i].tier && firstIdea(x) !== firstIdea(book[i]))
    if (j > i) [book[i], book[j]] = [book[j], book[i]]
  }
  // ── words: the key idea (after solving), a name (before) ──
  // the key idea, in plain Korean (합니다체), with the real piece names: what each move is for, then what it does
  const KO_KIND: Record<Kind, string> = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' }
  const ga = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c % 28 ? '이' : '가') }
  const kinds = (c: Cand): Kind[] => {
    let p = fromFen(c.fen); const out: Kind[] = []
    for (const u of c.sol) { const m = findMove(targetMoves(p), u)!; out.push(p.board[m.from]!.kind); p = targetStep(p, m).pos }
    return out
  }
  const PURPOSE: [string, string][] = [['anvil', '다음 충돌의 받침이 되도록'], ['set', '다음 수에 맞는 자리로 기물을 옮겨 놓도록'], ['clear', '다음 수의 길을 막던 기물을 치우도록'], ['lane', '다음 수가 지날 길을 비우도록']]
  const act = (s: Step, last: boolean, kind: Kind): string => {
    // a queen's line is the one thing its name does not say
    const m = new Set(s.mech), line = kind === 'q' && s.actor === 'D' ? '대각선으로 ' : kind === 'q' && s.actor === 'S' ? '곧은 줄로 ' : ''
    const bank = s.actor === 'C' ? '테두리에 한 번 튕겨 ' : m.has('quiet') ? '' : line
    if (m.has('stomp')) return '내려앉아 짓밟' + (m.has('shock-off') ? '고, 그 충격으로 옆 기물을 판 밖으로 밀어냅니다' : m.has('shock') ? '고, 그 충격으로 옆 기물을 밀어 둡니다' : '습니다')
    if (m.has('shock-off')) return '내려앉은 충격으로 옆 기물을 판 밖으로 밀어냅니다'
    if (m.has('shock')) return '내려앉은 충격으로 옆 기물을 밀어 둡니다'
    if (m.has('quiet')) return bank + (s.role.includes('relay') && !last ? '다음에 칠 자리로 조용히 옮깁니다' : '조용히 자리를 옮깁니다')
    const after = m.has('recoil-off') ? ' 자신도 함께 떨어집니다' : m.has('recoil') ? ' 친 기물은 되튀어 돌아옵니다' : ''
    if (m.has('chain')) return (line && s.actor !== 'C' ? line + '쳐서 그 충격을 ' : bank + '친 충격을 줄을 따라 ') + '맨 끝 기물까지 건네 ' + (m.has('drop') ? '둘을 함께 떨어뜨립니다.' : '떨어뜨립니다.') + after
    if (m.has('drop')) return (line && s.actor !== 'C' ? line + '달려가 ' : bank) + '정면으로 쳐서 떨어뜨립니다.' + after
    if (m.has('push')) return bank + '부딪쳐 기물을 밀어 둡니다.' + (m.has('recoil') ? ' 친 기물은 되튀어 돌아옵니다' : '')
    return bank + '움직입니다'
  }
  const keyIdea = (c: Cand): string => {
    if (c.goal.type === 'mate') return c.depth === 1 ? '체크하는 그 수가 킹이 밀려날 곳을 남기지 않습니다' : '첫 수는 조용히 킹의 퇴로를 막고, 흑이 무엇을 두든 다음 수가 킹을 밀어냅니다'
    const ks = kinds(c), n = c.m.steps.length
    const ord = n === 1 ? [''] : n === 2 ? ['먼저 ', '그다음 '] : ['먼저 ', '이어서 ', '마지막으로 ']
    return c.m.steps.map((s: Step, i) => {
      const last = i === n - 1, why = last ? '' : (PURPOSE.find(([r]) => s.role.includes(r))?.[1] ?? '')
      const again = i > 0 && ks[i] === ks[i - 1] && c.m.steps[i - 1].role.includes('relay')
      return ord[i] + (why ? why + ' ' : '') + (again ? '같은 ' + ga(KO_KIND[ks[i]]) + ' 다시' : ga(KO_KIND[ks[i]])) + ' ' + act(s, last, ks[i])
    }).map(x => x.replace(/\.$/, '')).join('. ') + '.'
  }
  // names hint at the idea and never at the answer; a name from another mechanism's imagery would mislead, so when a
  // theme runs out the name comes from a neutral pool (words of order and craft), not from the next theme
  const THEMES: Record<string, string[]> = {
    mate: ['낭떠러지', '마지막 한 수', '벼랑 끝', '밀려난 왕', '심연', '균형의 끝', '바람 부는 가장자리'],
    anvil: ['모루', '받침돌', '버팀목', '앞서 놓인 돌', '디딤돌', '빗장', '주춧돌', '말뚝'],
    clear: ['물꼬', '길 만들기', '자리를 비우다', '빈자리', '먼저 저쪽', '문 열기', '걷힌 안개', '비켜선 자리', '트인 길', '헛간 치우기'],
    set: ['자리 만들기', '포석', '설계도', '징검다리', '맞물림', '톱니', '짝 맞추기', '배치도', '나란히', '바둑판의 눈', '조율', '맞춘 시계'],
    reposition: ['서곡', '숨 고르기', '돌아서 가기', '한 걸음 물러서', '먼 길로', '준비 운동', '길잡이', '자리 잡기'],
    chain: ['도화선', '요람', '건네받은 속도', '도미노', '긴 사슬', '줄 끝의 손님', '이어지는 충격', '맨 끝의 한 알', '릴레이', '전갈'],
    sacrifice: ['희생', '대가', '버리는 돌', '마지막 선물', '대신 떨어지다', '내주는 수', '빌린 무게', '작별'],
    knight: ['착지의 파문', '진원지', '여진', '말발굽', '포탄', '울리는 판', '수직 낙하', '내려앉기', '하늘에서', '발밑의 진동', '도약', '착지점'],
    cushion: ['쿠션', '반사각', '입사각', '거울', '굽은 화살', '숨은 각도', '벽을 맞고', '가장자리의 각', '꺾인 빛', '당구대', '테두리 산책', '모서리 손님'],
    recoil: ['되튐', '반동', '용수철', '탄성', '반작용', '뒷걸음', '맞받아치기', '물러섬', '가벼운 쪽'],
    direct: ['정면', '곧은 길', '맞부딪침', '무게의 차이', '한 줄기', '마주 선 둘', '첫 충돌'],
  }
  const NEUTRAL = ['순서', '협동', '두 손', '세 박자', '박자', '계단', '이음매', '돌쩌귀', '열쇠와 자물쇠', '두 겹', '공모', '합주', '틈', '이인삼각', '두 번의 충격', '준비된 길', '숨은 경로', '앞뒤', '수순', '맞물린 수', '한 호흡', '손발', '엇박', '겹침', '매듭', '실타래', '문지방', '다리 놓기', '수수께끼', '밑그림', '바늘귀', '사이', '건널목', '돌림노래', '셈', '결', '갈림길', '나침반', '물레', '시계태엽', '외길', '뒷문', '징검돌', '한 끗', '숨바꼭질', '마중물', '고리', '쐐기', '깍지', '저울추', '물음표', '먼 곳의 수']
  const themeOf = (c: Cand): string => {
    if (c.goal.type === 'mate') return 'mate'
    const r = new Set(c.m.steps.slice(0, -1).flatMap(s => s.role)), mech = new Set(c.m.steps.flatMap(s => s.mech))
    if (r.has('anvil')) return 'anvil'
    if (r.has('clear')) return 'clear'
    if (r.has('set')) return 'set'
    if (c.m.steps.length > 1 && c.m.steps[0].mech.includes('quiet')) return 'reposition'
    if (mech.has('recoil-off')) return 'sacrifice'
    if (mech.has('chain')) return 'chain'
    if (c.m.steps.some(s => s.actor === 'K')) return 'knight'
    if (c.m.steps.some(s => s.actor === 'C')) return 'cushion'
    if (mech.has('recoil')) return 'recoil'
    return 'direct'
  }
  const pickName = (c: Cand, used: Set<string>) => [...THEMES[themeOf(c)], ...NEUTRAL].find(x => !used.has(x)) ?? '무제 ' + (used.size + 1)
  const used = new Set<string>()
  // ── constraints by counterfactual (v1.8): a seal is printed only where it changes what has to be thought. The
  // solution is replayed as it really runs and as the classical chalk would draw it:
  //   速 (Newton's chalk) where the classical drawing tells a different story of some move (who falls, where they stop);
  //   半 (chalk to the first contact) where the decisive event comes after the first contact (a chain, a recoil);
  //   宣 (declare every move first) where a later move is played by a piece that physics, not its own move, put there;
  //   盲 (no chalk) where plausible first moves fail (at least two dead lures) and the solver model is often deceived.
  // One seal at most, and only for a problem in the lower half of its band, so the star stays honest (no inflation
  // beyond the band it is in).
  const SEAL_FROM: [Seal, number][] = [['宣', 7], ['盲', 5], ['速', 4], ['半', 3]]
  const sig = (q: ReturnType<typeof fromFen>) => q.board.map(x => x?.id ?? '').join(',')
  const constraint = (c: Cand): Seal | null => {
    if (c.goal.type === 'mate' || c.tier < 3) return null
    const lo = c.tier >= 2 ? BANDS[c.tier - 2] : 0, hi = BANDS[c.tier - 1]
    if (Number.isFinite(hi) && c.e > Math.sqrt(Math.max(lo, 1) * hi)) return null
    let p = fromFen(c.fen), lies = false, late = false, carried = false
    const shoved = new Set<string>()
    c.sol.forEach((u, k) => {
      const m = findMove(targetMoves(p), u)!, actor = p.board[m.from]!.id
      if (k > 0 && shoved.has(actor)) carried = true
      const r = targetStep(p, m), rn = targetStep(p, m, true)
      if (sig(r.pos) !== sig(rn.pos)) lies = true
      if (c.m.steps[k]?.mech.some(x => x === 'chain' || x === 'recoil' || x === 'recoil-off' || x === 'cascade')) late = true
      p.board.forEach((x, sq) => { if (x && x.id !== actor && r.pos.board[sq]?.id !== x.id) shoved.add(x.id) })
      if (r.pos.board[m.to]?.id !== actor) shoved.add(actor)
      p = r.pos
    })
    const meant: Record<string, boolean> = { '宣': carried && c.depth >= 2, '盲': c.m.lure.dead >= 2 && (c.dec || 0) >= .9, '速': lies, '半': late }
    for (const [s, from] of SEAL_FROM) {
      if (c.tier < from || !meant[s]) continue
      if (s === '速' || s === '半') return s  // chalk seals: the model person never reads chalk, the measure stands
      // 盲 and 宣 change what the solver sees: measure again under the seal, and keep it only if the star holds
      const seen = { preview: s !== '盲', declare: s === '宣' }
      const e = (effort(c.fen, c.depth, c.goal, seen, 96, 11).mean + effort(c.fen, c.depth, c.goal, seen, 96, 29).mean) / 2
      if (tierOf(e) !== c.tier) { sealDropped++; continue }
      c.e = e; return s
    }
    return null
  }
  let sealDropped = 0
  const final: (Puzzle & { effort: number; effortB: number; deceptive: number; gap: number; cell: string; key: string })[] = book.map((c, i) => {
    const cs = constraint(c)
    const seals: Seal[] = c.goal.type === 'mate' ? (c.depth >= 2 ? ['敵', '三'] : ['敵']) : [...(cs ? [cs] : []), ...(c.depth === 2 ? ['二'] : c.depth === 3 ? ['三'] : []) as Seal[], ...(c.tier === 10 ? ['一'] as Seal[] : [])]
    const tree = c.goal.type === 'mate' ? null : solve(c.fen, c.depth, c.goal)
    const name = pickName(c, used); used.add(name)
    if (c.origin.startsWith('v1.6')) verdict.set(c.origin, `kept as No. ${i + 1} (★${c.tier})`)
    return { id: i + 1, tier: c.tier, fen: c.fen, depth: c.depth, goal: c.goal, solution: c.sol, total: tree?.lines ?? 0, solutions: 1, score: +c.e.toFixed(2), seals: [...new Set(seals)], theme: c.goal.type === 'mate' ? 'mate' : mechanic(shape(c.fen, c.goal, c.sol)), tries: 0, effort: +c.e.toFixed(2), effortB: +c.eB.toFixed(2), deceptive: +(c.dec || 0).toFixed(2), gap: c.gap.above, cell: c.m.idea, key: keyIdea(c), name }
  })
  writeFileSync(out, '[\n' + final.map(p => JSON.stringify(p)).join(',\n') + '\n]\n')
  const report = { bands: BANDS, tiers: [...Array(10)].map((_, i) => final.filter(p => p.tier === i + 1).map(p => ({ id: p.id, name: p.name, effort: p.effort, effortB: p.effortB, idea: p.cell, key: p.key }))), old: Object.fromEntries(old.map(p => ['v1.6#' + p.id, verdict.get('v1.6#' + p.id) ?? 'dropped: not measured'])) }
  writeFileSync(reportOut, JSON.stringify(report, null, 1))
  for (let t = 1; t <= 10; t++) { const ps = final.filter(p => p.tier === t); if (ps.length) log('★' + t, ps.length, 'effort', Math.min(...ps.map(p => p.effort)).toFixed(1), '..', Math.max(...ps.map(p => p.effort)).toFixed(1), 'knight-first', book.filter(c => c.tier === t && knightFirst(c)).length, 'one piece', book.filter(c => c.tier === t && solo(c)).length) }
  log('constraints (dropped where the sealed measure left the tier: ' + sealDropped + '):', ['宣', '盲', '速', '半'].map(x => x + ' ' + final.filter(p => p.seals.includes(x as Seal)).length).join(', '))
  log('wrote', final.length, 'problems to', out, '; kept from v1.6:', [...verdict.values()].filter(v => v.startsWith('kept')).length)
}

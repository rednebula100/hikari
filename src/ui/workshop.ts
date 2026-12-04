// 문제 공방 (the workshop), its three rooms (docs/DESIGN-v1.3.md §4):
//   열람실   the reading room: an old newspaper's problem column; search, filters, sorting; a card opens the problem
//   작업대   the workbench: the lab's own board is the canvas (palette on the left, the work's sheet on the right);
//            the solver checks every change off the main thread; a clear check (시험 풀이) unlocks publishing
//   내 작품  published works (three at most) and drafts kept on this device (ten at most)
import { fromFen, toFen, name as sqName, type Kind, type Side } from '../engine/rules'
import { LIMITS, MARK_NAME, problems, workGoalText, type Mark, type Work, type WorkDraft, type WorkRule } from '../content/works'
import type { Goal } from '../content/puzzle'
import { worksApi } from '../online/works'
import { store } from './store'
import type { Profile } from '../online/account'

export interface WorkshopHost {
  toast(t: string, ms?: number): void
  esc(s: string): string
  openPanel(el: Element): void
  tick(): void
  back(): void
  /** show a position (and the targets) on the 3D board, for the workbench */
  showBoard(fen: string, targets: number[]): void
  /** play a work on the board; done(moves) when solved, done(null) when given up. `test`: the author's clear check */
  play(w: { work: Work | null; draft: WorkDraft }, done: (moves: string[] | null) => void): void
  snapshot(): string
  account(): Profile | null
  signIn(): Promise<void>
  feat(id: string): void
  pay(n: number, why: string): void
}

const GLYPH: Record<Side, Record<Kind, string>> = { w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' }, b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' } }
const RULE_NAME: Record<WorkRule, string> = { clash: '衝 충돌', classic: '클래식' }
const solvedKey = 'v1:works-solved'
const solved = (): Set<string> => { try { return new Set(JSON.parse(store.get(solvedKey) || '[]')) } catch { return new Set() } }
export function markSolved(id: string) { const s = solved(); s.add(id); store.set(solvedKey, JSON.stringify([...s])) }

interface Draft extends WorkDraft { key: string; at: number }
const loadDrafts = (): Draft[] => { try { return JSON.parse(store.get('v1:drafts') || '[]') } catch { return [] } }
const saveDrafts = (d: Draft[]) => store.set('v1:drafts', JSON.stringify(d.slice(0, LIMITS.drafts)))
const blank = (): Draft => ({ key: Date.now().toString(36), at: Date.now(), name: '', desc: '', stars: 2, rule: 'clash', fen: '8/8/8/8/8/8/8/8 w - - 0 1', goal: { type: 'target', squares: [] }, depth: 1, solution: [] })

/** The badges of a work: C+ in brass type, 입상 a red rosette, 추천 a blue ribbon. */
export function markHtml(marks: Mark[]) {
  return marks.map(m => '<span class="wk-mark ' + (m === 'C+' ? 'cplus' : m) + '" data-tip="' + (m === 'C+' ? '해답이 하나뿐이고 더 짧은 해답이 없음을 서버의 해답기가 증명했습니다' : m === 'prize' ? '개발자가 직접 풀고 고른 입상작' : '개발자 추천작') + '">' + MARK_NAME[m] + '</span>').join('')
}
/** Measured difficulty: how rarely it is solved per attempt, once there are enough attempts. */
const measured = (w: Work) => (w.stats.tries >= 5 ? Math.round(100 * w.stats.solves / Math.max(1, w.stats.tries)) + '% 해결' : '측정 중')

export class Workshop {
  private works: Work[] = []
  private admin = false
  private view: 'read' | 'bench' | 'mine' = 'read'
  private q = { text: '', rule: 'all', goal: 'all', mark: 'all', fresh: false, sort: 'new' }
  private d: Draft = blank()
  private tool: { side: Side; kind: Kind } | 'mark' | 'erase' = { side: 'w', kind: 'q' }
  private check: { bad?: string[]; verdict?: { solutions: number; shorter: boolean; unknown: boolean; cplus: boolean } } | null = null
  private worker: Worker | null = null
  private job = 0
  private undo: string[] = []; private redo: string[] = []
  constructor(private host: WorkshopHost, private el: () => HTMLElement) {}

  // ── the hub ──
  open(view: Workshop['view'] = 'read') { this.view = view; if (view === 'bench') this.bench(); else void this.room() }
  private tabs() {
    return '<div class="seg wk-tabs">' + ([['read', '열람실'], ['bench', '작업대'], ['mine', '내 작품']] as const).map(([v, t]) => '<button data-wv="' + v + '" class="' + (this.view === v ? 'on' : '') + '">' + t + '</button>').join('') + '</div>'
  }
  private wireTabs(root: ParentNode) {
    root.querySelectorAll<HTMLButtonElement>('[data-wv]').forEach(b => b.onclick = () => { this.host.tick(); this.open(b.dataset.wv as Workshop['view']) })
    root.querySelector<HTMLButtonElement>('#wk-back')?.addEventListener('click', () => { this.stopWorker(); this.host.back() })
  }

  // ── 열람실 and 내 작품 ──
  private async room() {
    const s = this.el(); s.className = 'dim'
    s.innerHTML = '<div class="panel shell wk"><div class="ph"><span class="lbl">문제 공방</span>' + this.tabs() + '<button class="btn sm" id="wk-back">돌아가기 <span class="k">Esc</span></button></div><div class="pb" id="wk-body"><p class="wk-wait">신문을 펼치는 중입니다</p></div></div>'
    this.host.openPanel(s.firstElementChild!); this.wireTabs(s)
    const [list, mine] = await Promise.all([worksApi.list(), this.host.account() ? worksApi.mine() : Promise.resolve(null)])
    if (list.ok) this.works = list.data!.works
    if (mine?.ok) this.admin = mine.data!.admin
    if (!document.getElementById('wk-body')) return
    if (!list.ok) { $('wk-body').innerHTML = '<p class="wk-wait">' + this.host.esc(list.why ?? '') + '</p>'; return }
    if (this.view === 'mine') this.renderMine(mine?.ok ? mine.data!.works : []); else this.renderRead()
  }
  private renderRead() {
    const q = this.q, done = solved(), t = q.text.trim().toLowerCase()
    let ws = this.works.filter(w => (q.rule === 'all' || w.rule === q.rule) && (q.goal === 'all' || w.goal.type === q.goal) && (q.mark === 'all' || w.marks.includes(q.mark as Mark)) && (!q.fresh || !done.has(w.id))
      && (!t || (w.name + ' ' + w.authorName + ' ' + w.desc).toLowerCase().includes(t)))
    const rate = (w: Work) => (w.stats.tries >= 5 ? w.stats.solves / w.stats.tries : .5)
    const prize = (w: Work) => (w.marks.includes('prize') ? 2 : w.marks.includes('commend') ? 1 : 0)
    ws = ws.sort((a, b) => q.sort === 'popular' ? (b.stats.solves + 3 * b.stats.likes) - (a.stats.solves + 3 * a.stats.likes) : q.sort === 'hard' ? rate(a) - rate(b) : q.sort === 'prize' ? prize(b) - prize(a) || b.createdAt - a.createdAt : b.createdAt - a.createdAt)
    const seg = (k: keyof Workshop['q'], opts: [string, string][]) => '<div class="seg">' + opts.map(([v, l]) => '<button data-wq="' + k + '" data-v="' + v + '" class="' + (String(q[k]) === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>'
    const featured = this.works.filter(w => w.marks.includes('prize')).slice(0, 3)
    $('wk-body').innerHTML = '<div class="wk-head"><input id="wk-q" placeholder="제목, 지은이, 설명에서 찾기" value="' + this.host.esc(q.text) + '"><label class="wk-fresh"><input type="checkbox" id="wk-fresh"' + (q.fresh ? ' checked' : '') + '> 안 푼 것만</label></div>'
      + '<div class="wk-filters">' + seg('rule', [['all', '모든 규칙'], ['clash', '衝'], ['classic', '클래식']]) + seg('goal', [['all', '모든 목표'], ['target', '표적'], ['drop', '개수'], ['mate', '메이트']])
      + seg('mark', [['all', '모든 작품'], ['C+', 'C+'], ['prize', '입상'], ['commend', '추천']]) + seg('sort', [['new', '새 작품'], ['popular', '인기'], ['hard', '어려운 순'], ['prize', '입상작 먼저']]) + '</div>'
      + (featured.length && q.mark === 'all' && !t ? '<div class="wk-featured"><span class="lbl">입상작</span>' + featured.map(w => '<button class="wk-chip" data-w="' + w.id + '">' + this.host.esc(w.name) + '</button>').join('') + '</div>' : '')
      + '<div class="wk-grid">' + (ws.length ? ws.map(w => this.card(w, done.has(w.id))).join('') : '<p class="wk-wait">' + (this.works.length ? '찾는 작품이 없습니다' : '아직 올라온 작품이 없습니다. 작업대에서 첫 작품을 지어 보세요') + '</p>') + '</div>'
    const input = $('wk-q') as HTMLInputElement
    input.oninput = () => { q.text = input.value; const pos = input.selectionStart; this.renderRead(); const i = $('wk-q') as HTMLInputElement; i.focus(); i.setSelectionRange(pos, pos) }
    ;($('wk-fresh') as HTMLInputElement).onchange = e => { q.fresh = (e.target as HTMLInputElement).checked; this.renderRead() }
    document.querySelectorAll<HTMLButtonElement>('[data-wq]').forEach(b => b.onclick = () => { (q as unknown as Record<string, string>)[b.dataset.wq!] = b.dataset.v!; this.host.tick(); this.renderRead() })
    document.querySelectorAll<HTMLElement>('[data-w]').forEach(b => b.onclick = e => {
      const w = this.works.find(x => x.id === b.dataset.w)!, act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act
      if (act) { void this.admin_(w, act); return }
      this.playWork(w)
    })
  }
  private card(w: Work, done: boolean) {
    const adminBar = this.admin ? '<div class="wk-admin">' + (['prize', 'commend', 'none'] as const).map(m => '<button data-act="' + m + '">' + (m === 'none' ? '마크 없음' : MARK_NAME[m]) + '</button>').join('') + '</div>' : ''
    return '<article class="wk-card' + (done ? ' done' : '') + '" data-w="' + w.id + '">'
      + '<div class="wk-thumb">' + (w.thumb ? '<img src="' + w.thumb + '" alt="">' : this.diagram(w.fen, w.goal)) + '<div class="wk-marks">' + markHtml(w.marks) + '</div>' + (done ? '<span class="wk-solved">解</span>' : '') + '</div>'
      + '<h4>' + this.host.esc(w.name) + '</h4><p class="wk-goal">' + workGoalText(w) + '</p>'
      + (w.desc ? '<p class="wk-desc">' + this.host.esc(w.desc) + '</p>' : '')
      + '<div class="wk-meta"><span>' + this.host.esc(w.authorName) + '</span><span>' + RULE_NAME[w.rule] + '</span><span class="stars">' + '★'.repeat(w.stars) + '<i>' + '★'.repeat(5 - w.stars) + '</i></span></div>'
      + '<div class="wk-meta"><span>풀이 ' + w.stats.solves + '</span><span>' + measured(w) + '</span><span>좋아요 ' + w.stats.likes + '</span></div>' + adminBar + '</article>'
  }
  /** A diagram drawn from the position when there is no photograph. */
  private diagram(fen: string, goal: Goal) {
    const p = fromFen(fen), cells: string[] = []
    for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) {
      const s = r * 8 + f, x = p.board[s], tgt = goal.type === 'target' && goal.squares.includes(s)
      cells.push('<i class="' + ((r + f) % 2 ? 'l' : 'd') + (tgt ? ' t' : '') + '">' + (x ? GLYPH[x.side][x.kind] : '') + '</i>')
    }
    return '<div class="wk-diagram">' + cells.join('') + '</div>'
  }
  private async admin_(w: Work, act: string) {
    const r = await worksApi.mark(w.id, act === 'none' ? null : act as Mark)
    if (!r.ok) { this.host.toast(r.why ?? ''); return }
    Object.assign(w, r.data!.work); this.host.toast('마크를 바꿨습니다'); this.renderRead()
  }
  private renderMine(mine: Work[]) {
    const drafts = loadDrafts(), acc = this.host.account()
    $('wk-body').innerHTML = '<div class="wk-mine"><section><h4>게시 중 <small>' + mine.length + ' / ' + LIMITS.works + '</small></h4>'
      + (!acc || acc.guest ? '<p class="wk-wait">작품을 올리려면 Google 계정으로 로그인하세요. 손님은 풀기만 합니다. <button class="btn sm" id="wk-signin">Google로 로그인</button></p>' : '')
      + (mine.length ? '<div class="wk-grid">' + mine.map(w => this.card(w, solved().has(w.id)).replace('</article>', '<button class="btn sm wk-down" data-down="' + w.id + '">내리기</button></article>')).join('') + '</div>' : '<p class="wk-wait">아직 없습니다</p>')
      + '</section><section><h4>초안 <small>' + drafts.length + ' / ' + LIMITS.drafts + ' (이 기기)</small></h4><div class="wk-drafts">'
      + drafts.map(d => '<button class="wk-draft" data-draft="' + d.key + '">' + this.diagram(d.fen, d.goal) + '<b>' + this.host.esc(d.name || '이름 없음') + '</b><small>' + new Date(d.at).toLocaleString('ko-KR') + '</small></button>').join('')
      + '<button class="wk-draft new" id="wk-new"><span>＋</span><b>새 작품</b></button></div></section></div>'
    document.getElementById('wk-signin')?.addEventListener('click', () => void this.host.signIn().then(() => this.open('mine')))
    document.querySelectorAll<HTMLButtonElement>('[data-down]').forEach(b => b.onclick = async e => {
      e.stopPropagation(); if (!confirm('이 작품을 내릴까요? 풀이 기록도 함께 사라집니다.')) return
      const r = await worksApi.remove(b.dataset.down!); this.host.toast(r.ok ? '내렸습니다' : r.why ?? ''); this.open('mine')
    })
    document.querySelectorAll<HTMLElement>('#wk-body [data-w]').forEach(b => b.onclick = () => { const w = mine.find(x => x.id === b.dataset.w); if (w) this.playWork(w) })
    document.querySelectorAll<HTMLButtonElement>('[data-draft]').forEach(b => b.onclick = () => { this.d = loadDrafts().find(x => x.key === b.dataset.draft) ?? blank(); this.open('bench') })
    $('wk-new').onclick = () => { this.d = blank(); this.open('bench') }
  }
  private playWork(w: Work) {
    const first = !store.get('v1:wp:' + w.id); store.set('v1:wp:' + w.id, '1')
    this.host.play({ work: w, draft: { ...w, solution: [] } }, moves => {
      if (moves) {
        if (!solved().has(w.id)) this.host.pay(15, '공방 ' + w.name)
        markSolved(w.id); void worksApi.solve(w.id, moves)
        if (solved().size >= 10) this.host.feat('reader')
      } else void worksApi.tried(w.id, first)
    })
  }

  // ── 작업대 ──
  private bench() {
    const s = this.el(); s.className = 'bench'
    const d = this.d, g = d.goal
    const pal = (side: Side) => (['k', 'q', 'r', 'b', 'n', 'p'] as Kind[]).map((k, i) => '<button data-pc="' + side + k + '" class="' + (typeof this.tool === 'object' && this.tool.side === side && this.tool.kind === k ? 'on' : '') + '" data-tip="' + (side === 'w' ? '백 ' : '흑 ') + ['킹', '퀸', '룩', '비숍', '나이트', '폰'][i] + ' (' + (side === 'b' ? 'Shift+' : '') + (i + 1) + ')">' + GLYPH[side][k] + '</button>').join('')
    const seg = (k: string, opts: [string, string][], cur: string) => '<div class="seg">' + opts.map(([v, l]) => '<button data-wf="' + k + '" data-v="' + v + '" class="' + (cur === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>'
    s.innerHTML = '<div class="panel wk-pal"><div class="ph"><span class="lbl">작업대</span>' + this.tabs() + '</div><div class="pb">'
      + '<div class="wk-pieces">' + pal('w') + pal('b') + '</div>'
      + '<div class="wk-tools"><button data-tool="mark" class="' + (this.tool === 'mark' ? 'on' : '') + '">◎ 표적 표시</button><button data-tool="erase" class="' + (this.tool === 'erase' ? 'on' : '') + '">지우개</button><button id="wk-clear">판 비우기</button></div>'
      + '<p class="wk-help">고른 기물을 칸에 놓습니다. 오른쪽 클릭은 지우기. Ctrl+Z 되돌리기, Ctrl+Y 다시</p>'
      + '<div class="wk-fen"><input id="wk-fen" value="' + d.fen + '" spellcheck="false"><button class="btn sm" id="wk-fen-copy">복사</button></div>'
      + '<div class="acts"><button class="btn" id="wk-back">돌아가기 <span class="k">Esc</span></button></div></div></div>'
      + '<div class="panel wk-sheet"><div class="ph"><span class="lbl">작품</span><span class="lbl" id="wk-saved">초안 자동 저장</span></div><div class="pb">'
      + '<label class="wk-row"><span>이름</span><input id="wk-name" maxlength="24" value="' + this.host.esc(d.name) + '" placeholder="2자에서 24자"></label>'
      + '<div class="wk-row"><span>규칙</span>' + seg('rule', [['clash', '衝 충돌'], ['classic', '클래식']], d.rule) + '</div>'
      + '<div class="wk-row"><span>목표</span>' + seg('goal', [['target', '표적 잡기'], ['drop', '개수 잡기'], ['mate', '메이트']], g.type) + '</div>'
      + (g.type === 'drop' ? '<div class="wk-row"><span>잡을 개수</span>' + seg('n', [1, 2, 3, 4].map(n => [String(n), n + '개'] as [string, string]), String(g.n)) + '</div>' : '')
      + '<div class="wk-row"><span>수 제한</span>' + seg('depth', (g.type === 'mate' ? [1, 2] : [1, 2, 3]).map(n => [String(n), n + '수'] as [string, string]), String(d.depth)) + '</div>'
      + (g.type !== 'mate' ? '<label class="wk-row"><span>조건</span><span class="wk-check"><input type="checkbox" id="wk-keep"' + (g.keep ? ' checked' : '') + '> 백 기물을 하나도 잃지 않기</span></label>' : '')
      + '<div class="wk-row"><span>난이도</span><div class="wk-stars">' + [1, 2, 3, 4, 5].map(n => '<button data-star="' + n + '" class="' + (n <= d.stars ? 'on' : '') + '">★</button>').join('') + '</div></div>'
      + '<label class="wk-row col"><span>설명 <small>120자, 해답은 쓰지 마세요</small></span><textarea id="wk-desc" maxlength="120" rows="2">' + this.host.esc(d.desc) + '</textarea></label>'
      + '<div class="wk-row"><span>썸네일</span><div class="wk-shot">' + (d.thumb ? '<img src="' + d.thumb + '" alt="">' : '<small>찍지 않으면 도면이 쓰입니다</small>') + '<button class="btn sm" id="wk-photo">사진 찍기</button></div></div>'
      + '<div class="wk-verdict" id="wk-verdict"></div>'
      + '<div class="acts"><button class="btn" id="wk-test">시험 풀이</button><button class="btn main" id="wk-pub"' + (d.solution.length ? '' : ' disabled') + '>게재</button></div></div></div>'
    this.host.openPanel(s.querySelector('.wk-pal')!); this.host.openPanel(s.querySelector('.wk-sheet')!)
    this.wireTabs(s)
    this.host.showBoard(d.fen, g.type === 'target' ? g.squares : [])
    s.querySelectorAll<HTMLButtonElement>('[data-pc]').forEach(b => b.onclick = () => { this.tool = { side: b.dataset.pc![0] as Side, kind: b.dataset.pc![1] as Kind }; this.host.tick(); this.bench() })
    s.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(b => b.onclick = () => { this.tool = b.dataset.tool as 'mark' | 'erase'; this.host.tick(); this.bench() })
    $('wk-clear').onclick = () => this.edit(() => { d.fen = '8/8/8/8/8/8/8/8 w - - 0 1'; if (d.goal.type === 'target') d.goal.squares = [] })
    const fen = $('wk-fen') as HTMLInputElement
    fen.onchange = () => { try { const f = toFen(fromFen(fen.value.trim())); this.edit(() => { d.fen = f.replace(/ b /, ' w ') }) } catch { this.host.toast('FEN을 읽을 수 없습니다') } }
    $('wk-fen-copy').onclick = () => { void navigator.clipboard?.writeText(d.fen); this.host.toast('FEN을 복사했습니다') }
    const name = $('wk-name') as HTMLInputElement, desc = $('wk-desc') as HTMLTextAreaElement
    name.oninput = () => { d.name = name.value; this.save(false) }
    desc.oninput = () => { d.desc = desc.value; this.save(false) }
    s.querySelectorAll<HTMLButtonElement>('[data-wf]').forEach(b => b.onclick = () => this.edit(() => {
      const v = b.dataset.v!
      if (b.dataset.wf === 'rule') d.rule = v as WorkRule
      if (b.dataset.wf === 'goal') { d.goal = v === 'mate' ? { type: 'mate' } : v === 'drop' ? { type: 'drop', n: 1, keep: (d.goal as { keep?: boolean }).keep } : { type: 'target', squares: [], keep: (d.goal as { keep?: boolean }).keep }; if (v === 'mate') d.depth = Math.min(2, d.depth) }
      if (b.dataset.wf === 'n' && d.goal.type === 'drop') d.goal.n = Number(v)
      if (b.dataset.wf === 'depth') d.depth = Number(v)
    }))
    document.getElementById('wk-keep')?.addEventListener('change', e => this.edit(() => { if (d.goal.type !== 'mate') d.goal.keep = (e.target as HTMLInputElement).checked }))
    s.querySelectorAll<HTMLButtonElement>('[data-star]').forEach(b => b.onclick = () => { d.stars = Number(b.dataset.star); this.host.tick(); this.save(); this.bench() })
    $('wk-photo').onclick = () => { d.thumb = this.host.snapshot(); this.host.tick(); this.save(); this.bench() }
    $('wk-test').onclick = () => this.test()
    $('wk-pub').onclick = () => void this.publish()
    this.live()
  }
  /** A click on the board while the workbench is open. */
  click(sq: number, button: number) {
    if (sq < 0) return
    const d = this.d
    this.edit(() => {
      const p = fromFen(d.fen)
      const goal = d.goal
      if (button === 2 || this.tool === 'erase') { p.board[sq] = null; if (goal.type === 'target') goal.squares = goal.squares.filter(x => x !== sq) }
      else if (this.tool === 'mark') {
        if (goal.type !== 'target') { this.host.toast('표적은 「표적 잡기」 목표에서 씁니다'); return }
        if (p.board[sq]?.side !== 'b') { this.host.toast('표적은 흑 기물에 표시합니다'); return }
        goal.squares = goal.squares.includes(sq) ? goal.squares.filter(x => x !== sq) : [...goal.squares, sq]
      } else {
        const t = this.tool, same = p.board[sq]?.side === t.side && p.board[sq]?.kind === t.kind
        if (t.kind === 'p' && (sq >> 3 === 0 || sq >> 3 === 7)) { this.host.toast('폰은 첫 줄과 마지막 줄에 놓을 수 없습니다'); return }
        if (t.kind === 'k' && !same) for (let i = 0; i < 64; i++) if (p.board[i]?.side === t.side && p.board[i]?.kind === 'k') p.board[i] = null // one king a side
        p.board[sq] = same ? null : { side: t.side, kind: t.kind, id: t.side + t.kind + sqName(sq) }
        if (goal.type === 'target' && !same) goal.squares = goal.squares.filter(x => x !== sq || p.board[sq]?.side === 'b')
      }
      p.turn = 'w'; p.ep = -1; p.castling = { K: false, Q: false, k: false, q: false }
      d.fen = toFen(p)
    })
  }
  key(e: KeyboardEvent): boolean {
    if ((e.target as HTMLElement)?.closest?.('input, textarea')) return false
    if (e.ctrlKey && (e.key === 'z' || e.key === 'Z')) { this.step(this.undo, this.redo); return true }
    if (e.ctrlKey && (e.key === 'y' || e.key === 'Y')) { this.step(this.redo, this.undo); return true }
    const i = '123456'.indexOf(e.code.replace('Digit', '')); if (i >= 0 && e.code.startsWith('Digit')) { this.tool = { side: e.shiftKey ? 'b' : 'w', kind: (['k', 'q', 'r', 'b', 'n', 'p'] as Kind[])[i] }; this.host.tick(); this.bench(); return true }
    return false
  }
  private step(from: string[], to: string[]) { const x = from.pop(); if (!x) return; to.push(JSON.stringify(this.d)); this.d = JSON.parse(x); this.host.tick(); this.save(); this.bench() }
  /** Any change to the position or the task: undo point, the clear check is void, saved, checked again. */
  private edit(f: () => void) {
    const before = JSON.stringify(this.d)
    f()
    if (JSON.stringify(this.d) === before) return
    this.undo.push(before); this.redo = []; if (this.undo.length > 80) this.undo.shift()
    this.d.solution = []; this.host.tick(); this.save(); this.bench()
  }
  private save(stamp = true) {
    const all = loadDrafts().filter(x => x.key !== this.d.key); this.d.at = Date.now()
    saveDrafts([this.d, ...all])
    if (stamp) { const el = document.getElementById('wk-saved'); if (el) el.textContent = '초안 저장됨 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) }
  }
  /** The solver's live verdict (off the main thread). */
  private live() {
    const v = document.getElementById('wk-verdict'); if (!v) return
    const id = ++this.job, d = this.d
    v.innerHTML = '<span class="wait">해답기가 계산 중입니다</span>'
    try { this.worker ??= new Worker(new URL('../content/works.worker.ts', import.meta.url), { type: 'module' }) } catch { v.textContent = ''; return }
    this.worker.onmessage = (e: MessageEvent<{ id: number; bad?: string[]; verdict?: { solutions: number; shorter: boolean; unknown: boolean; cplus: boolean } }>) => {
      if (e.data.id !== this.job) return
      this.check = e.data
      const el = document.getElementById('wk-verdict'); if (!el) return
      const r = e.data
      el.innerHTML = r.bad ? '<span class="bad">' + r.bad.map(x => this.host.esc(x)).join('<br>') + '</span>'
        : r.verdict!.unknown ? '<span class="wait">해답기가 시간 안에 끝내지 못했습니다. 게재는 되지만 C+는 붙지 않습니다</span>'
        : r.verdict!.solutions === 0 ? '<span class="bad">해답이 없습니다</span>'
        : r.verdict!.cplus ? '<span class="ok">해답 1개. C+ 예상</span>'
        : '<span class="warn">해답 ' + r.verdict!.solutions + '개' + (r.verdict!.shorter ? ', 더 짧은 해답이 있습니다' : '') + '. 게재는 되지만 C+는 붙지 않습니다</span>'
      v.dataset.solutions = String(r.verdict?.solutions ?? 0)
      if (d.solution.length) el.innerHTML += '<span class="ok">시험 풀이 통과</span>'
    }
    window.setTimeout(() => { if (id === this.job) this.worker?.postMessage({ id, draft: JSON.parse(JSON.stringify(d)) }) }, 250)
  }
  private stopWorker() { this.worker?.terminate(); this.worker = null }
  private test() {
    const d = this.d, bad = problems({ ...d, name: d.name || '이름', stars: d.stars || 1 })
    if (bad.length) { this.host.toast(bad[0]); return }
    if (this.check?.verdict && this.check.verdict.solutions === 0) { this.host.toast('해답이 없는 문제는 풀 수 없습니다'); return }
    this.host.play({ work: null, draft: d }, moves => {
      if (moves) { d.solution = moves; this.save(); this.host.toast('시험 풀이 통과. 이제 게재할 수 있습니다', 3600) }
      this.open('bench')
    })
  }
  private async publish() {
    const d = this.d, bad = problems(d)
    if (bad.length) { this.host.toast(bad[0]); return }
    const acc = this.host.account()
    if ((!acc || acc.guest) && !import.meta.env.DEV) { this.host.toast('Google 계정으로 로그인해야 올릴 수 있습니다'); await this.host.signIn().catch(() => {}); return } // (a dev build publishes to a local server's memory)
    const btn = $('wk-pub') as HTMLButtonElement; btn.disabled = true; btn.textContent = '서버가 검사 중'
    const { key: _k, at: _a, ...draft } = d
    const r = await worksApi.publish(draft)
    if (!r.ok) { this.host.toast(r.why ?? '', 4200); btn.disabled = false; btn.textContent = '게재'; return }
    saveDrafts(loadDrafts().filter(x => x.key !== d.key))
    this.host.toast('게재했습니다. ' + r.data!.verdict, 4200); this.host.feat('composer'); if (r.data!.work.marks.includes('C+')) this.host.feat('cplus')
    this.d = blank(); this.open('mine')
  }
}
const $ = (id: string) => document.getElementById(id)!

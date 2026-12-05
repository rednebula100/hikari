import './style.css';
import { Stage, X, Z, type Quality } from '../render/stage';
import { sketch } from '../render/aim';
import { fromFen, toFen, legal, make, status, inCheck, kingSq, pseudo, other, name, parse, START, START_CLASH, file, rank, cheb, MASS, pliesToCollapse, ringOf, type Pos, type Move, type Mode, type Kind, type Side, type Outcome } from '../engine/rules';
import { choose, rng, LEVEL_NAME, type Level } from '../engine/ai';
import { CORE, BASIC, type Lesson } from '../engine/lessons';
import { solve as solveTree } from '../content/hardness';
import { sightings, belief, intentions, resolve, apply } from '../engine/fog';
import { gamma, momentum, runSpeed, C } from '../engine/collide';
import { Sound } from './audio';
import { store, loadSettings, saveSettings, loadBook, saveBook, loadCodex, saveCodex, today, type Progress, type CodexState } from './store';
import { gsap, toast, reveal, openPanel, stamp, discovery, scramble, riders } from './fx';
import { Loader } from './loader';
import { Cradle } from './cradle';
import { dial, devPanel, devOn, type DevHooks } from './dev';
import { WORLDS, TIER_WORLD, type WorldId } from '../render/worlds';
import { DEFAULT_LOOK, NAMES, PART_NAMES, FACTORY, type Look, type Part, type MatSpec } from '../render/looks';
import { colorPicker } from './picker';
import { Music } from './music';
import { OST, trackFor, fmtDur, COMPOSER, type Track } from '../content/ost';
import { Deck, preloadDeck, type DeckKind, type DeckEvents } from '../render/turntable';
import { sleeveHtml, backHtml, discHtml, labelArt } from './records';
import { quote, typewrite, iconSvg } from './words';
import { Ink } from './ink';
import { INK } from '../render/ink';
import { roll, WINDOW_ROLL, ENDING_ROLL, studioCards, type Roll } from './credits';
import { feats, FEATS, type FeatId } from './feats';
import { wallet, PAY } from './wallet';
import { Purse, COIN_SVG } from './coins';
import { GRADE_NAME, type Grade, type Judged } from '../engine/grade';
import { CATALOG, BUNDLES, SLOT_NAME, bundlePrice, itemById, itemFor, migrateOwned, migrateLook, type Item, type Bundle } from '../content/catalog';
import { Workshop } from './workshop';
import { markHtml } from './workshop';
import { worksApi } from '../online/works';
import type { Work, WorkDraft } from '../content/works';
let ink: Ink | null = null;
import { accountsConfigured, onAccount, account, signInGoogle, signOut as accountSignOut, rename as accountRename, leaderboard, refreshProfile, type Profile } from '../online/account';
import { SERVER_URL } from '../online/net';
import { configured as netConfigured, connect as netConnect, disconnect as netDisconnect, onNet, netState, onQueue, queueState, queue, unqueue, serverNow, onMatched, resumable, resume, type MatchEvents, type NetState, type Match, type MatchSync, type Moved, type MatchEnd, type ClockSnap } from '../online/net';
import { intro } from './intro';
import { ENTRIES, GROUPS, RARITY, byId, detect, newTally, type GameTally } from '../content/codex';
import { targetMoves, targetStep, emptyTally, addTally, achieved, targetIds, targetsNeedMark, findMove, declRoutes, type Decl, mated, defend, uci, type Puzzle, type Seal, type Tally, type Goal } from '../content/puzzle';
import BOOK from '../content/puzzles.json';

const PUZZLES = BOOK as Puzzle[];
const $ = (id: string) => document.getElementById(id)!;
const GLYPH: Record<Side, Record<Kind, string>> = { w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' }, b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' } };
const KO: Record<Kind, string> = { k: '킹', q: '퀸', r: '룩', b: '비숍', n: '나이트', p: '폰' };
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const pad = (n: number, w = 3) => String(n).padStart(w, '0');

// ── stars: each tier is a real star, hotter as the problems get harder ───
export const TIERS = [
  { star: '프록시마', cls: 'M', k: 3000, color: '#ff5a3c', lamp: 2700 },
  { star: '아크투루스', cls: 'K', k: 4300, color: '#ff7f3a', lamp: 3100 },
  { star: '태양', cls: 'G', k: 5800, color: '#ffa748', lamp: 3600 },
  { star: '프로키온', cls: 'F', k: 6500, color: '#ffcf6a', lamp: 4200 },
  { star: '베가', cls: 'A', k: 9600, color: '#fff0b8', lamp: 4900 },
  { star: '레굴루스', cls: 'B', k: 12000, color: '#f4f1ff', lamp: 5600 },
  { star: '스피카', cls: 'B', k: 25000, color: '#d4e2ff', lamp: 6400 },
  { star: '민타카', cls: 'O', k: 29000, color: '#acc4ff', lamp: 7300 },
  { star: '나오스', cls: 'O', k: 40000, color: '#8aa6ff', lamp: 8300 },
  { star: 'WR 104', cls: 'WR', k: 104000, color: '#c79bff', lamp: 9500 },
];
const SEAL_TEXT: Record<Seal, string> = {
  '半': '반판서. 조준 판서가 첫 충돌까지만 보입니다',
  '速': '뉴턴의 판서. 판서가 고전역학으로 계산됩니다. 빠른 충돌에서는 판서가 틀립니다',
  '盲': '무판서. 판서가 보이지 않습니다. 머릿속으로 계산하세요',
  '二': '두 수. 백이 연달아 두 번 둡니다',
  '宣': '선언. 모든 수를 미리 정해 두고 한 번에 실행합니다',
  '敵': '적. 흑이 최선의 수로 막습니다',
  '三': '세 수. 백이 연달아 세 번 두거나, 흑의 방어를 뚫고 두 수 안에 메이트합니다',
  '一': '단 한 번. 실패하면 문제지가 찢어져 내일 다시 열립니다',
};
/** How hard a problem reads: its tier and how rare the answer is among everything the engine searched (0..1). */
const heat = (p: { tier: number; total: number; solutions: number }) =>
  Math.min(1, .55 * (p.tier - 1) / 9 + .45 * Math.min(1, Math.log10(Math.max(1, p.total / Math.max(1, p.solutions))) / 4));
const HEAT = ['#d8c49a', '#e8b25a', '#f08a3c', '#e8503a', '#d42a5a', '#b04cff'];
/** Colour for a number: brass for easy, through amber and vermilion, to violet for the rarest answers. */
const heatColor = (h: number) => HEAT[Math.min(HEAT.length - 1, Math.floor(h * HEAT.length))];
const stars = (t: number) => '<span class="stars" style="--tc:' + TIERS[t - 1].color + '">' + Array.from({ length: 10 }, (_, i) => '<i class="' + (i < t ? 'on' : '') + '">★</i>').join('') + '</span>';

// ── the opponent thinks in a Web Worker (falls back to the main thread) ──
let worker: Worker | null = null, jobId = 0;
const jobs = new Map<number, (m: Move | null) => void>();
try {
  worker = new Worker(new URL('../engine/ai.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<{ id: number; move: Move | null }>) => { jobs.get(e.data.id)?.(e.data.move); jobs.delete(e.data.id); };
  // a worker that fails must never leave the game waiting: pending jobs fall back to the main thread
  worker.onerror = () => { worker = null; for (const [, j] of jobs) j(undefined as unknown as Move | null); jobs.clear(); };
} catch { worker = null; }
function think(p: Pos, m: Mode, lvl: Level, hist: string[]): Promise<Move | null> {
  const seed = Math.floor(random() * 2 ** 31);
  const local = () => choose(p, m, lvl, rng(seed), hist);
  if (!worker) return Promise.resolve(local());
  return new Promise(res => {
    const id = ++jobId;
    const done = (mv: Move | null | undefined) => { clearTimeout(timer); jobs.delete(id); res(mv === undefined ? local() : mv); };
    const timer = setTimeout(() => done(undefined), 12000);
    jobs.set(id, done as (m: Move | null) => void);
    try { worker!.postMessage({ id, pos: p, mode: m, level: lvl, seed, history: hist }); } catch { done(undefined); }
  });
}

// ── 수 평가 (engine/grade.ts): the marks of the player's moves, judged in a worker of their own ──
// Where they show (the mode policy): against the machine a mark appears over the moved piece a moment after the move
// (practice, and the machine's move is not delayed); in ranked play nothing during the game (no help, no spoilers),
// all marks in the record afterwards; in problems, lessons, 光 (hidden information) and 彈 never (a problem is judged
// by its goal, and a mark would give the answer away).
let gradeWorker: Worker | null = null, gradeId = 0;
const gradeJobs = new Map<number, (j: Judged) => void>();
try {
  gradeWorker = new Worker(new URL('../engine/grade.worker.ts', import.meta.url), { type: 'module' });
  gradeWorker.onmessage = (e: MessageEvent<Judged & { id: number }>) => { gradeJobs.get(e.data.id)?.(e.data); gradeJobs.delete(e.data.id); };
  gradeWorker.onerror = () => { gradeWorker = null; for (const [, j] of gradeJobs) j({ grade: '', loss: 0, best: 0, played: 0 }); gradeJobs.clear(); };
} catch { gradeWorker = null; }
function judge(p: Pos, m: Move, md: Mode, depth = 3): Promise<Judged> {
  if (!gradeWorker) return Promise.resolve({ grade: '', loss: 0, best: 0, played: 0 });
  return new Promise(res => { const id = ++gradeId; gradeJobs.set(id, res); gradeWorker!.postMessage({ id, pos: p, move: m, mode: md, depth }); });
}
const MARK_CLS: Record<Exclude<Grade, ''>, string> = { '!!!': 'm-bb', '!!': 'm-b', '!': 'm-g', '!?': 'm-i', '?!': 'm-n', '?': 'm-m', '??': 'm-x' };
const MARK_ORDER: Exclude<Grade, ''>[] = ['!!!', '!!', '!', '!?', '?!', '?', '??'];
/** every move of the game on screen (for the review after a ranked game), and the marks found so far */
let gameLog: { before: Pos; m: Move }[] = [], marks: Grade[] = [], marksEpoch = 0;
function resetMarks() { gameLog = []; marks = []; marksEpoch++; }
/** A mark over the piece that moved, rising and fading (its own channel: not chalk, not the formulas in the air). */
function showMark(g: Exclude<Grade, ''>, id: string | undefined, fallback: number) {
  const sq = id ? pos.board.findIndex(x => x?.id === id) : -1, at = stage.project(sq >= 0 ? sq : fallback);
  const el = document.createElement('div'); el.className = 'mvmark ' + MARK_CLS[g]; el.textContent = g; el.dataset.tip = GRADE_NAME[g];
  el.style.left = at.x + 'px'; el.style.top = at.y + 'px';
  document.body.appendChild(el); window.setTimeout(() => el.remove(), 2900);
  if (g === '!!!' || g === '!!') sound.chime(1.5, .05); else if (g === '!') sound.chime(1.2, .03);
}
function liveMark(before: Pos, m: Move) {
  const ep = marksEpoch, id = before.board[m.from]?.id;
  void judge(before, m, mode).then(j => {
    if (ep !== marksEpoch || !j.grade) return;
    marks.push(j.grade); renderMarks();
    if (screen === 'play') showMark(j.grade, id, m.to);
  });
}
/** After a ranked game: the player's moves are judged one after another and the record fills in. */
async function reviewMarks(mine: Side) {
  const ep = marksEpoch;
  for (const x of gameLog.filter(x => x.before.turn === mine)) {
    const j = await judge(x.before, x.m, 'clash', 2);
    if (ep !== marksEpoch) return;
    if (j.grade) { marks.push(j.grade); renderMarks(); }
  }
}
function marksLine() {
  const n = (g: Grade) => marks.filter(x => x === g).length;
  return '<p class="marks" id="marks">' + MARK_ORDER.filter(g => n(g)).map(g => '<span class="' + MARK_CLS[g] + '" data-tip="' + GRADE_NAME[g] + '"><b>' + g + '</b>' + n(g) + '</span>').join('') + '</p>';
}
function renderMarks() { const el = document.getElementById('marks'); if (el) el.outerHTML = marksLine(); }

// ── state ────────────────────────────────────────────────────────────────
const settings = loadSettings();
const sound = new Sound(); sound.setVolume(settings.volume); sound.setMuted(settings.muted);
/** 운동량 p on screen: every reward flies in as coins (coins.ts listens to the wallet) */
const purse = new Purse(sound);
// ── music: the scene decides the track; the player crossfades and never restarts the same track ──
const music = new Music(() => sound.context()); music.setVolume(settings.music); music.setMuted(settings.muted);
const heard = new Set<number>((() => { try { return JSON.parse(store.get('v1:ost') || '[1]') as number[]; } catch { return [1]; } })());
/** A record joins the shelf for good (a short notice the first time). */
function unlockTrack(no: number) {
  if (heard.has(no)) return;
  heard.add(no); store.set('v1:ost', JSON.stringify([...heard]));
  const t = OST.find(x => x.no === no); if (t) toast('새 음반을 얻었습니다. ' + String(no).padStart(2, '0') + '  ' + t.title, 3600);
  if (OST.every(x => heard.has(x.no))) earn('records');
}
let resultTrack = 0, crisis = false, ending = false, riding = false;
function desiredTrack(): number {
  if (riding) return 1; // the lift's long ride to and from the listening room goes to the main theme
  if (screen === 'shelf') return -1; // the turntable decides
  if (ending) return 14;
  if (resultTrack) return resultTrack;
  if (stage.world === 'lab' && stage.moody) return 8;
  if (crisis) return 10;
  if (match) return 9;
  if (screen === 'title' || screen === 'boot') return 1;
  return trackFor(stage.world);
}
setInterval(() => {
  const no = desiredTrack();
  if (screen !== 'boot' && no > 0) { music.play(no); if (no !== 1 && OST.find(t => t.no === no)?.unlock === 'world') unlockTrack(no); }
  // crisis: the clock is short, the ring under your king is about to fall, or your king is in check with almost nothing left
  if (!crisis && (screen === 'play') && !busy) {
    const mine = pos.board.filter(x => x?.side === me).length;
    const doomed = (() => { const k = kingSq(pos, me); return k >= 0 && pliesToCollapse(pos) <= 2 && ringOf(k) === (pos.fallen ?? 0); })();
    const lowClock = !!match && clock !== null && clockLeft(me) < 30_000;
    if (lowClock || doomed || (inCheck(pos, mode) && pos.turn === me && mine <= 3)) { crisis = true; unlockTrack(10); }
  }
}, 400);
const stage = new Stage($('stage'), sound);
stage.quality = settings.quality;
type Screen = 'boot' | 'title' | 'play' | 'lesson' | 'puzzle' | 'over' | 'shelf' | 'workshop';
let screen: Screen = 'boot';
type Variant = 'clash' | 'light' | 'classic' | 'flick';
let variant: Variant = (store.get('variant') as Variant) || 'clash';
let mode: Mode = variant === 'classic' ? 'classic' : 'clash';
const VARIANT_NAME: Record<Variant, string> = { clash: '衝 충돌', light: '光 지연 시야', classic: '클래식', flick: '彈 알까기' };
let truth: Pos = fromFen(START);
let hist: Pos[] = [];
let outs: (Outcome | null)[] = [];
let variantBeforeLesson: Variant | undefined;
let level: Level = ([1, 2, 3, 4].includes(Number(store.get('level'))) ? Number(store.get('level')) : 2) as Level;
let pos: Pos = fromFen(START);
let history: string[] = [];
let busy = false, selected = -1, aimOn = settings.aim, moveNo = 0;
let board: string[] = [];
let random = rng(1);
let exp = 0, expPhase: 'ask' | 'do' | 'explain' = 'do';
// A rewritten problem book: records keyed by problem number would point at other problems, so they start over. What a
// player earned in the old book is not lost: it is kept (v1:book-old), paid for in 운동량 (20 p a solved problem), and
// a player who had finished the old ★5 keeps the workshop open (feats are granted after the modules below load).
const BOOK_VERSION = '1.7';
const legacy = (() => {
  const was = store.get('v1:bookver'); if (was === BOOK_VERSION) return null;
  let old: Progress = {}; try { old = JSON.parse(store.get('v1:book') || '{}'); } catch { /* */ }
  store.set('v1:book-old', JSON.stringify(old)); store.del('v1:book'); store.set('v1:bookver', BOOK_VERSION);
  const solved = Object.values(old).filter(r => r?.solved).length
  // the old book's ★5: problems 39..48 in v1.6 (its ★2 had eight), 41..50 before (ten a tier)
  const [lo, hi] = was === '1.6' ? [39, 48] : [41, 50]
  const star5 = Object.entries(old).filter(([id, r]) => Number(id) >= lo && Number(id) <= hi && r?.solved).length >= 7
  return was ? { solved, star5 } : null
})();
let book: Progress = loadBook();
let codex: CodexState = loadCodex();
let tally: GameTally = newTally();
let lastOut: Outcome | null = null;
const tutorialDone = () => store.get('tutorial') === '1';

/** The collapse clock: cracks on the doomed ring and a countdown in the status label. */
function collapseNote(): string {
  if (mode !== 'clash' || screen !== 'play') { stage.warnCollapse(0, 0); return ''; }
  const n = pliesToCollapse(pos);
  if (!isFinite(n)) { stage.warnCollapse(0, 0); return ''; }
  const moves = Math.ceil(n / 2);
  stage.warnCollapse(pos.fallen ?? 0, n <= 8 ? 1 - (n - 1) / 8 : 0);
  return moves <= 8 ? ' / 붕괴까지 ' + moves + '수' : '';
}
function setStatus(text: string, danger = false, label = '') {
  label += collapseNote();
  $('status-t').textContent = text; $('status-l').textContent = label; $('status').classList.toggle('danger', danger);
}
function clearScreen() { $('screen').innerHTML = ''; $('screen').className = ''; }
function hudFor(s: Screen) {
  const p = s === 'puzzle';
  $('pcard').hidden = !p; $('btn-reset').hidden = !p; $('tape').hidden = true;
  $('case-me').hidden = $('case-them').hidden = p || s === 'lesson';
}

// ── codex: the engine witnesses, the camera photographs ─────────────────
function register(id: string, where = '') {
  const e = byId.get(id); if (!e) return;
  const rec = codex[id];
  if (rec) { rec.n++; saveCodex(codex); return; }
  codex[id] = { t: Date.now(), n: 1, img: stage.set ? stage.snapshot(320, 180) : '', where };
  saveCodex(codex);
  discovery(e.no, e.name, () => sound.found());
  wallet.add(PAY.codex, '발견 ' + e.name);
  // the bonus track: every phenomenon in the codex witnessed
  if (ENTRIES.every(x => codex[x.id])) { unlockTrack(13); earn('codex'); }
}
function witness(before: Pos, out: Outcome, mover: Side) {
  const where = screen === 'puzzle' && puz ? '문제 ' + pad(puz.id) : screen === 'lesson' ? '실험 노트' : (variant === 'light' ? '光 ' : '대국 ') + moveNo + '수';
  for (const id of detect(before, out, mover, tally)) register(id, where);
  physicsFeats(before, out, mover);
}
function physicsFeats(before: Pos, out: Outcome, mover: Side) {
  const theirs = out.removed.filter(x => x.side !== mover).length, c = out.clash
  if (mover === me) {
    if (c && c.sim.contacts.length >= 3 && theirs) earn('cradle');
    if (out.move.via !== undefined && c && theirs) earn('cushion');
    if (out.stomp && theirs >= 2) earn('stompshock');
    if (c && gamma(c.speed) > 2) earn('gamma');
    if (out.walls?.some(w => w.hp === 0 && w.p >= 30 && (mover === 'w' ? w.seg >= 8 : w.seg < 8))) earn('breach');
  } else if (out.walls?.some(w => (me === 'w' ? w.seg < 8 : w.seg >= 8)) && c && [...c.moved.keys()].some(id => before.board.find(x => x?.id === id)?.kind === 'k' && before.board.find(x => x?.id === id)?.side === me) && !out.removed.some(x => x.kind === 'k')) earn('saved');
}

// ── worlds: the lamp goes out, the board is somewhere else, the camera looks up and then down ──
let worldToken = 0;
/** The world whose establishing shot the player has just seen (cleared when leaving play). */
let vista: WorldId | '' = '';
async function goWorld(id: WorldId, establish = true, note = '') {
  if (!establish) { vista = ''; gsap.killTweensOf($('wname')); gsap.set($('wname'), { opacity: 0 }); }
  if (stage.world === id && (!establish || vista === id)) return;
  const token = ++worldToken, fade = $('fade');
  if (stage.world !== id) {
    await new Promise<void>(r => { gsap.to(fade, { opacity: 1, duration: .45, ease: 'power2.in', overwrite: true, onComplete: () => r() }); setTimeout(r, 700); });
    if (token !== worldToken) return;
    if (stage.needsPrepare(id)) {
      // world loading screen: the name of the place in the dark and a thin brass rail
      const W = WORLDS.find(w => w.id === id)!, el = $('wload');
      const q = quote();
      el.innerHTML = '<span class="ic">' + iconSvg(id) + '</span><span class="t">' + W.name + '</span><span class="s">' + W.sub + '</span><div class="bar"><i></i></div>'
        + '<figure class="quote"><blockquote></blockquote><figcaption>' + q.who + '</figcaption></figure>';
      typewrite(el.querySelector('blockquote')!, q.q, { delay: 450, cps: 30, tick: () => sound.key() });
      el.hidden = false; gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: .4 });
      const bar = el.querySelector('i') as HTMLElement;
      await stage.prepareWorld(id, f => { bar.style.width = Math.round(f * 100) + '%'; });
      await new Promise<void>(r => gsap.to(el, { opacity: 0, duration: .35, onComplete: () => { el.hidden = true; r(); } }));
      if (token !== worldToken) return;
    }
    stage.setWorld(id);
  }
  const flying = establish && id === 'sea' ? stage.flyIn() : null; // the sea opens on the whole ship, far out, then sweeps in
  if (establish && id !== 'lab' && !flying) stage.establish();
  if (establish) vista = id;
  gsap.to(fade, { opacity: 0, duration: flying ? 2 : 1.2, ease: 'power2.out', overwrite: true });
  if (establish && id !== 'lab') {
    const W = WORLDS.find(w => w.id === id)!, card = $('wname');
    (card.querySelector('.t') as HTMLElement).textContent = W.name;
    (card.querySelector('.s') as HTMLElement).textContent = note || W.sub;
    gsap.timeline().fromTo(card, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .8, ease: 'power3.out', delay: .4 }).to(card, { opacity: 0, y: -6, duration: .7, delay: 1.5 });
  }
  if (flying) await flying;
}
let lastRandom: WorldId = 'lab';
function randomWorld(): WorldId {
  // matches visit the lower worlds only; the high ones are earned in the problem book
  const pool = (['lab', 'sea', 'clouds'] as WorldId[]).filter(w => w !== lastRandom);
  return (lastRandom = pool[Math.floor(Math.random() * pool.length)]);
}

// ── boot ────────────────────────────────────────────────────────────────
async function boot() {
  clearScreen();
  const loader = new Loader();
  $('screen').className = 'boot'; $('screen').append(loader.el);
  stage.lampFlicker(false);
  stage.showPerf(settings.fps);
  const loading = stage.load(f => loader.set(f * .96), settings.quality === 'ultra');
  const first = !store.get('v1:seenIntro');
  if (settings.intro === 'always' || first) { await intro(); store.set('v1:seenIntro', '1'); }
  try { await loading; }
  catch (e) { $('screen').innerHTML = '<div class="loader"><div class="cap2">3D 체스 세트를 불러오지 못했다. 새로고침해 다시 시도하세요<br><small>' + String(e) + '</small></div></div>'; throw e; }
  stage.setLook(look); stage.showCoords(settings.coords);
  // everything heavy is made ready behind the loader: both record players and the machine hall (no stall later)
  loader.set(.97); await Promise.all([warmDeck('a'), warmDeck('b')]); loader.set(.99);
  await stage.warm(null, stage.lift.hall).catch(() => {});
  try { stage.prewarmEffects(); } catch { /* compiled on first use instead */ }
  await document.fonts?.ready;
  await loader.finish();
  await new Promise<void>(r => gsap.to(loader.el, { opacity: 0, duration: .35, ease: 'power2.in', onComplete: () => r() }));
  stage.sync(pos);
  title(false);
  tryResume();
  if (legacy && (legacy.solved || legacy.star5)) window.setTimeout(() => {
    if (legacy.solved) { wallet.add(legacy.solved * 20, '옛 문제집 ' + legacy.solved + '문제'); earn('legacy'); }
    if (legacy.star5) earn('star5');
    toast('문제집이 새로 쓰였습니다. 옛 문제집에서 푼 ' + legacy.solved + '문제는 ' + (legacy.solved * 20) + ' p로 바뀌었습니다' + (legacy.star5 ? '. 문제 공방은 그대로 열려 있습니다' : ''), 7000);
  }, 6000);
}

// ── title sequence: switch, flicker, Newton's cradle ────────────────────
let titleToken = 0;
const DEMO = '8/8/8/8/Q2qqqq1/8/8/8 w - - 0 1';
let flickTimer = 0;
stage.onLamp = on => { if (on) unlockTrack(8); };
stage.onFlick = () => {
  if (screen === 'play' && variant === 'flick') { void flickResolve('w'); return; }
  register('flick', '타이틀');
  clearTimeout(flickTimer);
  flickTimer = window.setTimeout(function check() {
    if (screen !== 'title' || !stage.flickMode) return;
    if (stage.boardEmpty()) {
      // the fallen crumble where they lie, then a new set rains onto the board as at the start of a game
      stage.crumbleAll();
      window.setTimeout(() => { if (screen !== 'title' || !stage.flickMode) return; stage.sync(fromFen(DEMO)); void stage.dropIn(150); }, 1500);
    }
    else flickTimer = window.setTimeout(check, 2500);
  }, 4000);
};
async function title(instant: boolean) {
  screen = 'title'; busy = false; selected = -1; resultTrack = 0; crisis = false;
  const token = ++titleToken;
  $('hud').hidden = true; $('note').hidden = true; stage.chalk.clearNow(); stage.clearStrobe();
  stage.writeBlackboard([]); board = []; stage.setLamp(2700); sound.setPitch(0);
  if (stage.world !== 'lab') void goWorld('lab', false);
  const demo = fromFen(DEMO);
  stage.sync(demo); stage.flickMode = true; stage.flickSide = null; stage.camLocked = true; stage.resetCamera(); stage.aimZ = -.6; stage.aimX = innerWidth > innerHeight * 1.1 ? 2.4 : 0;
  clearScreen();
  const skip = () => { if (token === titleToken) { titleToken++; showTitleMenu(true); stage.lampFlicker(true); } };
  $('screen').onclick = skip;
  if (instant || stage.reduced) { stage.lampFlicker(true); showTitleMenu(true); return; }
  stage.lampFlicker(false); await wait(400); if (token !== titleToken) return;
  sound.unlock(); sound.switchOn();
  for (const [on, ms] of [[true, 70], [false, 90], [true, 60], [false, 160], [true, 0]] as const) { stage.lampFlicker(on); await wait(ms); }
  if (token !== titleToken) return;
  sound.ambience(true);
  showTitleMenu(false);
  await wait(500); if (token !== titleToken) return;
  const m = pseudo(demo).find(x => name(x.from) === 'a4' && name(x.to) === 'd4')!; // demo has no kings: pseudo-legal
  const r = make(demo, m, 'clash');
  await stage.play(demo, r.out, r.pos);
}
function solvedCount() { return Object.values(book).filter(r => r.solved).length; }
function showTitleMenu(instant: boolean) {
  screen = 'title';
  $('screen').onclick = null;
  $('screen').className = '';
  const found = Object.keys(codex).length;
  $('screen').innerHTML = '<div class="title2">'
    + '<div class="mark' + (spins() >= 10 ? ' grad' : '') + '" id="t-mark">衝</div>'
    + '<div class="motto">모든 수에는 무게가 있다.</div><div class="idx" id="t-idx">'
    + row('t-start', '01', '대국', ({ clash: '衝', light: '光', classic: '클래식', flick: '彈 알까기' }[variant]) + ' / ' + LEVEL_NAME[level], 'main')
    + row('t-book', '02', '당구 문제', solvedCount() + ' / ' + PUZZLES.length + ' 풀이')
    + row('t-codex', '03', '현상 도감', found + ' / ' + ENTRIES.length + ' 발견')
    + row('t-tut', '04', '실험 노트', tutorialDone() ? '다시 보기' : '처음이라면')
    + row('t-look', '05', '꾸미기', itemFor('pieces', look.pieces)?.name ?? '')
    + row('t-shelf', '06', '청음실', heard.size + ' / ' + OST.length + ' 음반')
    + row('t-online', '07', '온라인', netConfigured() ? '랭킹전 / 순위표' : '서버 미설정')
    + row('t-set', '08', '설정', '')
    + row('t-shop', '09', '상점', '')
    + row('t-games', '10', '다른 게임', '강화대전')
    + '</div></div>'
    + '<div class="foot l"><span class="lbl">Red Nebula / v1.8</span></div><div class="foot r"><button id="t-sound" class="ico" aria-label="' + (sound.muted ? '소리 켜기' : '소리 끄기') + '" data-tip="' + (sound.muted ? '소리 켜기' : '소리 끄기') + '">' + speakerIcon(sound.muted) + '</button><button id="t-credits">크레딧</button></div>';
  $('t-start').onclick = () => { sound.unlock(); if (tutorialDone()) matchSetup(); else { toast('처음이시군요. 실험 노트부터 시작합니다'); controls(); } };
  $('t-book').onclick = () => { sound.unlock(); openBook(); };
  $('t-codex').onclick = () => { sound.unlock(); openCodex(); };
  $('t-tut').onclick = () => { sound.unlock(); controls(); };
  $('t-set').onclick = () => openSettings(() => showTitleMenu(true));
  $('t-games').onclick = () => otherGames();
  $('t-shop').onclick = () => { sound.tick(); openShop(); };
  $('t-look').onclick = openLook;
  $('t-online').onclick = () => { sound.unlock(); openOnline(); };
  $('t-shelf').onclick = () => { sound.unlock(); openShelf(); };
  $('t-sound').onclick = () => { settings.muted = !settings.muted; sound.setMuted(settings.muted); music.setMuted(settings.muted); saveSettings(settings); showTitleMenu(true); };
  $('t-credits').onclick = credits;
  $('t-mark').onclick = e => { e.stopPropagation(); spin($('t-mark'), $('t-mark')); };
  wireRows($('screen'));
  if (!instant) {
    // the one orchestrated entrance: the brass glyph is lit, then the ruler and its entries slide out of the dark
    gsap.timeline()
      .fromTo('#t-mark', { opacity: 0, y: 14, filter: 'brightness(.3) drop-shadow(0 6px 10px rgba(0,0,0,.7))' }, { opacity: 1, y: 0, filter: 'brightness(1) drop-shadow(0 6px 10px rgba(0,0,0,.7))', duration: .9, ease: 'power3.out' })
      .fromTo('.title2 .motto', { opacity: 0 }, { opacity: 1, duration: .5 }, '-=.4')
      .fromTo('.title2 .idx', { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: .5, ease: 'power3.out' }, '-=.25');
  }
}
// ── tooltips: one brass-lined card follows any element carrying data-tip (data-tip-h = optional heading) ──
const tip = document.createElement('div'); tip.id = 'tip'; document.body.append(tip);
let tipFor: HTMLElement | null = null;
document.addEventListener('pointerover', e => {
  const el = (e.target as HTMLElement).closest?.('[data-tip]') as HTMLElement | null;
  if (el === tipFor) return;
  tipFor = el;
  if (!el) { tip.classList.remove('on'); return; }
  const h = el.dataset.tipH;
  tip.innerHTML = (h ? '<b>' + h + '</b>' : '') + '<span>' + el.dataset.tip + '</span>';
  const r = el.getBoundingClientRect(), w = Math.min(280, innerWidth - 24);
  tip.style.maxWidth = w + 'px';
  tip.classList.add('on');
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  const below = r.top - th - 12 < 8;
  tip.style.left = Math.max(12, Math.min(innerWidth - tw - 12, r.left + r.width / 2 - tw / 2)) + 'px';
  tip.style.top = (below ? r.bottom + 10 : r.top - th - 10) + 'px';
  tip.classList.toggle('below', below);
});
/** A constraint seal with its explanation as a tooltip (heading = the name before the first sentence). */
function sealChip(s: Seal, cls = 'seal') {
  const [head, ...rest] = SEAL_TEXT[s].split('. ');
  return '<span class="' + cls + '" data-tip-h="' + s + ' ' + head + '" data-tip="' + (rest.join('. ') || head) + '">' + s + '</span>';
}
/** Speaker icon (Lucide "volume-2" / "volume-x", ISC licence), drawn in the brass line style. */
function speakerIcon(muted: boolean) {
  const body = '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/>';
  return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + body
    + (muted ? '<path d="M22 9l-6 6M16 9l6 6"/>' : '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>') + '</svg>';
}
function row(id: string, n: string, t: string, m: string, cls = '') {
  return '<button class="row ' + cls + '" id="' + id + '"><span class="n">' + n + '</span><span class="t">' + t + '</span><span class="m">' + m + '</span></button>';
}
/** Rows answer the mouse with a tick and the keyboard with ↑↓. */
function wireRows(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>('.row').forEach(b => b.addEventListener('pointerenter', () => sound.hover()));
}
/** A feat, once: a stamp and a line (held back while the ending runs; the toast is hidden then). */
function earn(id: FeatId) {
  purse.from(innerWidth / 2, 84); // a feat's coins come out of its line
  if (!feats.earn(id)) return;
  const f = FEATS.find(x => x.id === id)!;
  const tell = () => { sound.stamp(); toast('업적 달성. ' + f.name + ': ' + f.desc, 5200); }; // the reward itself flies into the purse (coins.ts)
  if (ending) { const t = window.setInterval(() => { if (!ending) { clearInterval(t); tell(); } }, 1000); } else tell();
}
let creditRoll: Roll | null = null;
/** Other games by the same hand: a card each, opened in a new tab. */
const OTHER_GAMES = [{ name: '강화대전', url: 'https://enhance-war.onrender.com', note: '같은 제작자의 다른 게임입니다. 새 탭에서 열립니다. 처음 열 때는 무료 서버가 깨어나느라 잠시 걸릴 수 있습니다.' }];
function otherGames() {
  $('screen').className = 'dim';
  $('screen').innerHTML = '<div class="panel dlg"><div class="ph"><span class="lbl">다른 게임</span></div><div class="pb"><div class="idx">'
    + OTHER_GAMES.map((g, i) => row('og-' + i, String(i + 1).padStart(2, '0'), g.name, new URL(g.url).host, i === 0 ? 'main' : '')).join('') + '</div>'
    + OTHER_GAMES.map(g => '<p class="sub" style="margin-top:12px">' + g.note + '</p>').join('')
    + '<div class="acts"><button class="btn" id="og-back">돌아가기 <span class="k">Esc</span></button></div></div></div>';
  openPanel($('screen').firstElementChild!); wireRows($('screen'));
  OTHER_GAMES.forEach((g, i) => { $('og-' + i).onclick = () => { sound.tick(); window.open(g.url, '_blank', 'noopener'); }; });
  $('og-back').onclick = () => showTitleMenu(true);
}
function credits() {
  const back = () => { creditRoll?.stop(); creditRoll = null; if (screen === 'title') showTitleMenu(true); else clearScreen(); };
  $('screen').className = 'dim';
  const got = feats.list();
  $('screen').innerHTML = '<div class="panel dlg credits-dlg"><div class="ph"><span class="lbl">크레딧</span><span class="lbl feat-count" data-tip="' + (got.map(f => f.name).join(', ') || '아직 없습니다') + '">업적 ' + got.length + ' / ' + FEATS.length + '</span></div><div class="pb"><div id="c-roll"></div>'
    + '<div class="acts">' + (store.get('v1:ending') === '1' ? '<button class="btn" id="c-end">엔딩 다시 보기</button>' : '') + '<button class="btn" id="c-back">돌아가기 <span class="k">Esc</span></button></div></div></div>';
  openPanel($('screen').firstElementChild!);
  creditRoll?.stop();
  creditRoll = roll($('c-roll'), WINDOW_ROLL, { kind: 'window', pxPerSec: 34 });
  $('c-back').onclick = back;
  document.getElementById('c-end')?.addEventListener('click', () => { creditRoll?.stop(); creditRoll = null; sound.unlock(); void playEnding(); });
}

// ── easter egg: 衝 turns over in 3D; ten turns and it burns ─────────────
// Not persisted: a refresh brings the plain 衝 back. Every ten turns toggles the gradient.
let spinCount = 0, gradOn = false;
const spins = () => (gradOn ? 10 : 0);
function buildLogo() {
  const s = $('logo-spin');
  s.innerHTML = Array.from({ length: 7 }, (_, i) => '<div class="face' + (i ? ' d' : '') + '" style="transform:translateZ(' + (-i) + 'px)">衝</div>').join('');
  $('logo').classList.toggle('grad', gradOn);
}
const spinTo = new WeakMap<HTMLElement, number>();
/** Each click adds a full turn to the target angle; the tween always restarts from where the glyph is now,
 *  so mashing piles up distance over the same short duration — it simply spins faster, never queues. */
function spin(target: HTMLElement, gradHost: HTMLElement) {
  sound.unlock(); sound.whoosh();
  const to = (spinTo.get(target) ?? 0) + 360; spinTo.set(target, to);
  gsap.to(target, { rotationY: to, duration: .75, ease: 'power3.out', transformPerspective: 500, overwrite: true });
  spinCount++;
  if (spinCount % 10 === 0) {
    gradOn = !gradOn; earn('ten');
    $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
    gradHost.classList.toggle('grad', gradOn); $('logo').classList.toggle('grad', gradOn); document.getElementById('t-mark')?.classList.toggle('grad', gradOn);
    sound.stamp();
    toast(gradOn ? '열 바퀴를 돌았습니다' : '다시 열 바퀴, 원래대로 돌아왔습니다');
  }
}
$('logo').onclick = () => spin($('logo-spin'), $('logo'));

// ── a game ───────────────────────────────────────────────────────────────
function resetBoard(fen: string) {
  titleToken++; stage.flickMode = false; stage.camLocked = false;
  pos = fromFen(fen); truth = pos; hist = [pos]; outs = []; tally = newTally(); me = 'w'; stage.homeYaw = 0; resultTrack = 0; crisis = false;
  stage.showStale(new Map()); history = []; moveNo = 0; selected = -1; busy = false; resetMarks();
  stage.chalk.clearNow(); stage.clearStrobe(); stage.sync(pos);
  $('case-me').innerHTML = ''; $('case-them').innerHTML = '';
  board = []; stage.writeBlackboard(board);
}
function matchSetup(anim = true) {
  $('screen').className = 'dim';
  const custom = variant !== 'clash' || level !== 2 || !wallsOn; // the defaults: 衝, 보통, walls
  $('screen').innerHTML = '<div class="panel dlg"><div class="ph"><span class="lbl">대국</span>' + (custom ? '<button class="ph-quiet" id="g-reset" data-tip="衝, 성벽, 보통">기본값으로</button>' : '') + '</div><div class="pb">'
    + '<h2>대국 조건</h2><p class="sub">백을 잡고 AI와 둡니다.</p>'
    + '<div class="set" style="width:auto;margin-top:12px"><div class="line"><span class="lbl">규칙</span>' + segVariant() + '</div>'
    + (variant === 'clash' || variant === 'light' ? '<div class="line"><span class="lbl">성벽</span>' + segWalls() + '</div>' : '')
    + '<div class="line"><span class="lbl">상대</span>' + segLevel() + '</div></div>'
    + '<div class="idx">' + row('g-go', '▶', '시작', 'ENTER', 'main') + row('g-back', '←', '돌아가기', 'ESC') + '</div></div></div>';
  if (anim) openPanel($('screen').firstElementChild!); wireRows($('screen'));
  wireSegs(() => matchSetup(false));
  $('g-go').onclick = newGame; $('g-back').onclick = () => showTitleMenu(true);
  document.getElementById('g-reset')?.addEventListener('click', () => { variant = 'clash'; mode = 'clash'; level = 2; wallsOn = true; store.set('variant', variant); store.set('level', '2'); store.set('walls', '1'); sound.tick(); matchSetup(false); });
  $('g-go').focus();
}
function segVariant() { return '<div class="seg">' + (['clash', 'light', 'classic', 'flick'] as Variant[]).map(x => '<button data-m="' + x + '" class="' + (x === variant ? 'on' : '') + '">' + VARIANT_NAME[x] + '</button>').join('') + '</div>'; }
/** 衝 and 光 are played with the home walls unless this is switched off (ranked play always has them). */
let wallsOn = store.get('walls') !== '0';
function segWalls() { return '<div class="seg">' + [[1, '세운다'], [0, '없앤다']].map(([v, t]) => '<button data-w="' + v + '" class="' + (Number(wallsOn) === v ? 'on' : '') + '">' + t + '</button>').join('') + '</div>'; }
function segLevel() { return '<div class="seg">' + ([1, 2, 3, 4] as Level[]).map(l => '<button data-l="' + l + '" class="' + (l === level ? 'on' : '') + '">' + LEVEL_NAME[l] + '</button>').join('') + '</div>'; }
function wireSegs(after: () => void) {
  document.querySelectorAll<HTMLButtonElement>('[data-m]').forEach(b => b.onclick = () => { variant = b.dataset.m as Variant; variantBeforeLesson = undefined; mode = variant === 'classic' ? 'classic' : 'clash'; store.set('variant', variant); sound.tick(); after(); });
  document.querySelectorAll<HTMLButtonElement>('.seg [data-l]').forEach(b => b.onclick = () => { level = Number(b.dataset.l) as Level; store.set('level', String(level)); sound.tick(); after(); });
  document.querySelectorAll<HTMLButtonElement>('.seg [data-w]').forEach(b => b.onclick = () => { wallsOn = b.dataset.w === '1'; store.set('walls', wallsOn ? '1' : '0'); sound.tick(); after(); });
  dragScroll();
}
/**
 * A row of options wider than its panel scrolls sideways: drag it (or use the wheel). A drag that moved is not a click,
 * and the row's ends fade where more options are hidden.
 */
function dragScroll(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('.seg').forEach(el => {
    if (el.dataset.drag) return; el.dataset.drag = '1';
    const edge = () => { const over = el.scrollWidth > el.clientWidth + 1; el.classList.toggle('scroll', over); el.classList.toggle('at-start', el.scrollLeft < 2); el.classList.toggle('at-end', el.scrollLeft > el.scrollWidth - el.clientWidth - 2); };
    let g: { x: number; l: number; moved: boolean } | null = null;
    el.addEventListener('pointerdown', e => { if (el.scrollWidth <= el.clientWidth + 1) return; g = { x: e.clientX, l: el.scrollLeft, moved: false }; });
    window.addEventListener('pointermove', e => { if (!g) return; const dx = e.clientX - g.x; if (Math.abs(dx) > 4) g.moved = true; if (g.moved) { el.scrollLeft = g.l - dx; edge(); } });
    window.addEventListener('pointerup', () => { if (g?.moved) { const stop = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; el.addEventListener('click', stop, { capture: true, once: true }); } g = null; });
    el.addEventListener('wheel', e => { if (el.scrollWidth <= el.clientWidth + 1) return; e.preventDefault(); el.scrollLeft += e.deltaY + e.deltaX; edge(); }, { passive: false });
    el.addEventListener('scroll', edge); requestAnimationFrame(() => { el.querySelector('.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); edge(); });
  });
}
let dropToken = 0;
/** 관람 시점 on/off (V, the eye button, Esc leaves). */
function toggleView(force?: boolean) {
  const on = force ?? !stage.spectate;
  if (on === stage.spectate) return;
  stage.setSpectate(on); sound.tick();
  if (!on && screen === 'title') stage.camLocked = true;
  $('btn-view').classList.toggle('on', on); $('spec-hint').hidden = !on;
  if (on) { selected = -1; pending = null; drawSelection(); }
}
function newGame() {
  if (variantBeforeLesson) { variant = variantBeforeLesson; variantBeforeLesson = undefined; }
  mode = variant === 'classic' ? 'classic' : 'clash';
  screen = 'play'; random = rng((Math.random() * 2 ** 31) >>> 0); puz = null;
  resetBoard(variant === 'classic' || !wallsOn ? START : START_CLASH); // 衝 and 光 start with their home walls whole (unless switched off)
  clearScreen(); $('note').hidden = true; $('hud').hidden = false; hudFor('play');
  stage.resetCamera(); stage.aimZ = -.7; stage.aimX = 0; stage.lampFlicker(true); stage.setLamp(2700); sound.setPitch(0); sound.ambience(true);
  pyramid = false; $('btn-pyr').hidden = variant !== 'light'; $('btn-pyr').classList.remove('on'); stage.setPyramid(false, 0, new Map());
  if (variant === 'light') refreshLight();
  stage.flickMode = false; stage.flickSide = null;
  if (variant === 'flick') { void flickGame(); return; }
  const arrived = goWorld(randomWorld());
  // the pieces rain onto the empty board in a random order; play starts when the last one lands
  busy = true; const token = ++dropToken;
  void stage.dropIn(500, arrived).then(() => { if (token === dropToken && screen === 'play') busy = false; });
  setStatus(variant === 'light' ? '멀리 있는 것일수록 과거의 모습입니다' : '백의 차례', false, variant === 'light' ? '光 / 백' : variant === 'clash' ? '衝 / ' + LEVEL_NAME[level] : '클래식');
}

function targetsOf(from: number): Move[] {
  if (screen === 'puzzle' && puz) return (puz.goal.type === 'mate' ? legal(pos, mode) : targetMoves(pos, mode)).filter(m => m.from === from);
  if (screen === 'lesson' && frozen()) return targetMoves(pos, 'clash').filter(m => m.from === from);
  return (variant === 'light' && screen === 'play' ? intentions(pos) : legal(pos, mode)).filter(m => m.from === from);
}
/** Persistent chalk marks: targets of a problem, declared moves. */
function drawMarks() {
  if (screen !== 'puzzle' || !puz) return;
  const c = stage.chalk;
  stage.setTargets(markIds(pz.start, puz.goal)); // bound to the pieces: they stay marked after the first move and let go when they fall
  pz.declared.forEach((u, i) => {
    const d = parseDecl(u), pts = declPts(d), mid = pts.length === 3 ? pts[1] : [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2] as [number, number];
    c.route(pts, { color: INK.plan, dur: 0, alpha: .9 });
    c.text('①②③'[i], [mid[0] + .3, mid[1]], { size: .42, color: INK.plan, dur: 0 });
    // where the declared piece will stand: the next declaration may start from here (a dashed ring, as a plan)
    if (i === pz.declared.length - 1 || !pz.declared.slice(i + 1).some(v => parseDecl(v).from === d.to)) c.circle([X(d.to), Z(d.to)], .45, { color: INK.plan, dash: .09, dur: 0, alpha: .85 });
  });
  if (pz.from >= 0) {
    c.circle([X(pz.from), Z(pz.from)], .44, { color: INK.plan, dur: 0 });
    // how this piece moves: every square it could reach on an empty board (later moves are planned blind, so blockers are not shown)
    const k = declBoard()[pz.from]?.kind;
    if (k && !declRoute) for (const t of declTargets(pz.from, k)) c.circle([X(t), Z(t)], .1, { color: INK.plan, dur: 0, alpha: .55 });
  }
  if (declRoute) {
    for (const r of declRoute.list) if (r !== declRoute.list[declRoute.i]) c.route(declPts(r), { dash: .1, alpha: .32, color: INK.plan, dur: 0, end: 'none' });
    c.route(declPts(declRoute.list[declRoute.i]), { color: INK.plan, dur: 0, alpha: .9, dash: .12 });
    c.circle([X(declRoute.list[declRoute.i].to), Z(declRoute.list[declRoute.i].to)], .42, { color: INK.plan, dur: 0 });
  }
}
/** A declared move: from, to and (for a bishop's cushion shot) the rim square where it bends. Written e1b4 or e1b4@a5. */
const parseDecl = (u: string): Decl => ({ from: parse(u.slice(0, 2)), to: parse(u.slice(2, 4)), ...(u.includes('@') ? { via: parse(u.split('@')[1]) } : {}) });
const declStr = (d: Decl) => name(d.from) + name(d.to) + (d.via !== undefined ? '@' + name(d.via) : '');
const declPts = (d: Decl): [number, number][] => d.via !== undefined ? [[X(d.from), Z(d.from)], [X(d.via), Z(d.via)], [X(d.to), Z(d.to)]] : [[X(d.from), Z(d.from)], [X(d.to), Z(d.to)]];
function declTargets(from: number, k: Kind) { const t: number[] = []; for (let s2 = 0; s2 < 64; s2++) if (s2 !== from && declRoutes(from, s2, k).length) t.push(s2); return t; }
/** A bishop with more than one way to its square: the routes on offer while the player chooses. */
let declRoute: { list: Decl[]; i: number } | null = null;
function drawSelection() {
  // rub out the interaction layers only: a move's own chalk ('play') lives and fades by its own owner (Chalk.own)
  const c = stage.chalk; for (const t of ['', 'hover', 'target', 'pre', 'alt']) c.remove(t); stage.air.release('pre');
  drawMarks(); pending = null; routes = []; hoverRing = -1; rings.clear();
  if (selected < 0) return;
  c.circle([X(selected), Z(selected)], .44, { dur: 140, alpha: .9, color: INK.plain });
  const physical = screen === 'puzzle' || mode === 'clash';
  // how much the marks may reveal: puzzle seals that blind the sketch also blind the outcome colours
  const seals = screen === 'puzzle' && puz ? puz.seals : [];
  const reveal = !seals.some(x => x === '盲' || x === '半' || x === '宣'), newton = seals.includes('速');
  // a cushion's chevron: the arms run along the real directions into and out of the rim
  const bend = (m: Move): [[number, number], [number, number]] => [[X(m.via!) - X(m.from), Z(m.via!) - Z(m.from)], [X(m.to) - X(m.via!), Z(m.to) - Z(m.via!)]];
  for (const m of targetsOf(selected)) {
    if (m.promo && m.promo !== 'q') continue;
    const at: [number, number] = [X(m.to), Z(m.to)], run = m.via !== undefined ? cheb(m.from, m.via) + cheb(m.via, m.to) : cheb(m.from, m.to);
    if (m.flag !== 'c' && m.flag !== 'e') {
      // quiet square: a dot that grows with the run-up speed you would arrive with
      const slider = m.kind === 'b' || m.kind === 'r' || m.kind === 'q';
      if (m.via !== undefined) { const [i, o] = bend(m); c.chevron(at, .13, i, o, { dur: 0, alpha: .8 }); }
      else c.dot(at, slider && physical ? .07 + .07 * runSpeed(run) / C : .09, { alpha: .75 });
      continue;
    }
    if (!physical) { c.circle(at, .47, { dur: 90, alpha: .8, color: INK.gain }); rings.set(m.to, { color: INK.gain }); continue; }
    let r: ReturnType<typeof make> | null = null;
    try { r = puz?.goal.type !== 'mate' && screen === 'puzzle' ? targetStep(pos, m, newton) : make(pos, m, 'clash', { newton }); } catch { r = null; }
    const foes = r ? r.out.removed.filter(x => x.side !== pos.turn).length : 0, mine = r ? r.out.removed.filter(x => x.side === pos.turn).length : 0;
    const color = !reveal ? INK.push : mine ? INK.loss : foes ? INK.gain : INK.push;
    if (m.kind === 'n' && !r?.out.clash) { // a knight lands: ring and cross
      c.circle(at, .47, { dur: 90, alpha: .9, color }); c.cross(at, .13, { dur: 70, alpha: .85, color });
      rings.set(m.to, { color }); continue;
    }
    // v1.8: a whole ring in the hue of what happens. The v1.7 gauge drew an arc as long as the attacker's momentum over
    // a queen's seven-square run: short runs looked unfinished, anything above the queen looked the same, and it measured
    // the blow rather than its result. Who falls is the hue; how far everything goes is the preview (one click), the
    // numbers are in the air. The fall-count spikes said the same as the hue and the preview, so they are gone too.
    const radius = .47; // outside the piece's base (about .4), or the base hides it
    c.circle(at, radius, { dur: 160, alpha: .95, color, start: c.up });
    if (m.via !== undefined) { // the chevron sits on the ring's rim, on the side the shot comes in from
      const [i, o] = bend(m), l = Math.hypot(o[0], o[1]) || 1;
      c.chevron([at[0] - o[0] / l * radius, at[1] - o[1] / l * radius], .1, i, o, { dur: 60, delay: 100, alpha: .95, color });
    }
    rings.set(m.to, { color });
  }
  if (!store.get('v1:legend') && screen !== 'title') { store.set('v1:legend', '1'); toast('점은 그냥 갈 수 있는 칸(클수록 빨리 도착), 꺾쇠는 쿠션으로 가는 칸, 고리는 충돌입니다. 산호색은 상대가, 청색은 내 기물이 떨어진다는 뜻이고, 한 번 누르면 결과가 판서됩니다', 6400); }
}
/** what each collision ring means, for the hover note */
const rings = new Map<number, { color: string }>();
/** Hover adds a thin outer ring and the blow's numbers beside it, drawn at once (an animated ring cut short by the
 *  moving pointer used to look like a random amount of circle). Nothing else is redrawn. */
let hoverRing = -1;
function onHover(sq: number) {
  stage.setHover(sq);
  const c = stage.chalk;
  const ok = !busy && selected >= 0 && (screen === 'play' || screen === 'lesson' || screen === 'puzzle') && !declaring()
    && targetsOf(selected).some(m => m.to === sq);
  const want = ok ? sq : -1;
  if (want === hoverRing) return;
  hoverRing = want; c.remove('hover');
  if (want < 0 || (pending && pending.to === want)) return;
  const info = rings.get(want), at: [number, number] = [X(want), Z(want)];
  c.layer = 'hover';
  c.circle(at, .6, { dur: 0, alpha: .75, color: info?.color ?? INK.plain, width: .035 });
  // a cushion shot shows where it bends before it is clicked
  for (const m of targetsOf(selected).filter(m => m.to === want && m.via !== undefined && (!m.promo || m.promo === 'q'))) c.route(routePts(m), { dash: .1, alpha: .5, color: INK.plain, dur: 0, end: 'none' });
  c.layer = '';
}
/** A move's path on the board: straight, or bent at the rim where a bishop's cushion shot rebounds. */
const routePts = (m: Move): [number, number][] => m.via !== undefined ? [[X(m.from), Z(m.from)], [X(m.via), Z(m.via)], [X(m.to), Z(m.to)]] : [[X(m.from), Z(m.from)], [X(m.to), Z(m.to)]];
/** When two cushion routes reach the same square: the routes on offer (the pending one is drawn bright, the others faint). */
let routes: Move[] = [], routesTaught = false;
function drawRoutes() {
  const c = stage.chalk; c.remove('alt');
  if (routes.length < 2 || !pending) return;
  c.layer = 'alt';
  for (const r of routes) {
    if (r === pending) continue;
    c.route(routePts(r), { dash: .1, alpha: .32, color: INK.plain, dur: 120, end: 'none' });
  }
  c.layer = '';
  if (!routesTaught) { routesTaught = true; toast('길이 두 갈래입니다. 흐린 길의 꺾이는 칸을 누르거나 Tab, 마우스 휠로 바꿀 수 있습니다', 4200); }
}
function pickRoute(r: Move) { pending = r; sound.chalk(90); preview(r); drawRoutes(); }
function cycleRoute(step = 1) { if (routes.length < 2 || !pending) return; const i = routes.indexOf(pending); pickRoute(routes[(i + step + routes.length) % routes.length]); }
/** Second-stage selection: a target was clicked once and its outcome is chalked; clicking it again plays it. */
let pending: Move | null = null, aimHinted = false;
function preview(m: Move) {
  const c = stage.chalk;
  c.remove('hover'); hoverRing = -1;
  // the clicked target keeps a ring; the preview grows out of the two rings
  c.remove('target'); c.layer = 'target'; c.circle([X(m.to), Z(m.to)], .6, { dur: 0, alpha: .9, color: rings.get(m.to)?.color ?? INK.plain, width: .05 }); c.layer = '';
  const quiet = () => { const o = c.own('pre', 0); c.tempo = 2.4; c.as(o, () => c.route(routePts(m), { dash: .12, alpha: .8, dur: 160 })); c.tempo = 1; };
  // the equations only appear with the aiming chalk on: if it was switched off (A), say so once instead of failing silently
  if (!aimOn) { if (!aimHinted) { aimHinted = true; toast('조준 판서가 꺼져 있어 공식이 보이지 않습니다. A 키로 켤 수 있습니다', 3600); } return quiet(); }
  if (screen === 'puzzle' && puz) {
    const s = puz.seals;
    if (s.includes('盲') || puz.goal.type === 'mate') return quiet();
    sketch(stage.chalk, pos, m, 'clash', { half: s.includes('半'), classical: s.includes('速') });
    if (!s.includes('半')) stage.airPreview(pos, m, 'clash', s.includes('速'));
  } else if (screen === 'lesson' && lessonBlind()) return quiet();
  else { sketch(stage.chalk, pos, m, mode); if (mode === 'clash') stage.airPreview(pos, m, mode); }
}
async function onSquare(sq: number, button: number) {
  if (variant === 'flick' && screen === 'play') return; // pieces are flicked, not moved
  sound.unlock();
  if (pyramid) { togglePyramid(false); return; }
  if (screen === 'workshop') { if (document.querySelector('#screen.bench')) workshop.click(sq, button); return; }
  if (screen === 'puzzle' && puz && declaring()) return declareClick(sq, button);
  if (busy || (screen !== 'play' && screen !== 'lesson' && screen !== 'puzzle') || pos.turn !== me) return;
  if (screen === 'lesson' && expPhase !== 'do') return;
  if (button === 2 || sq < 0) { selected = -1; pending = null; drawSelection(); if (screen === 'lesson') showHints(); return; }
  const own = pos.board[sq];
  if (own?.side === me && sq !== selected && !(pending && pending.to === sq)) { selected = sq; pending = null; sound.tick(); drawSelection(); if (screen === 'lesson') { tourSeen(own.kind); showHints(); } return; }
  if (selected < 0) return;
  // two routes on offer: a click on the other route's bend switches to it
  if (pending && routes.length > 1) { const alt = routes.find(r => r !== pending && r.via === sq); if (alt) { pickRoute(alt); return; } }
  const ms = targetsOf(selected).filter(m => m.to === sq);
  if (!ms.length) { selected = -1; pending = null; drawSelection(); if (screen === 'lesson') showHints(); return; }
  if (screen === 'lesson' && lesson().goal.type === 'tour') { toast('이번에는 기물을 하나씩 눌러 보기만 하세요'); return; }
  // first click on a target: show what will happen; second click: do it
  if (!pending || pending.to !== sq || pending.from !== selected) {
    const opts = ms.filter(m => !m.promo || m.promo === 'q');
    routes = opts.length > 1 ? opts : [];
    pending = opts[0] ?? ms[0];
    sound.chalk(120); preview(pending); drawRoutes();
    if (screen === 'lesson' && !hintedConfirm) { hintedConfirm = true; toast('한 번 더 누르면 둡니다', 2400); }
    return;
  }
  const chosen = pending; pending = null; routes = [];
  // only a promotion asks what to become (several moves to one square can also be two cushion routes)
  const m = chosen.promo ? await promotion(ms.filter(x => x.promo)) : chosen;
  if (!m) return;
  if (screen === 'puzzle') return puzzleMove(m);
  if (screen === 'lesson') return lessonMove(m);
  await commit(m);
}
let hintedConfirm = false;
let cancelPromotion: (() => void) | null = null;
function promotion(ms: Move[]): Promise<Move | null> {
  return new Promise(res => {
    cancelPromotion = () => { cancelPromotion = null; clearScreen(); res(null); };
    $('screen').className = 'dim';
    $('screen').innerHTML = '<div class="panel dlg"><div class="ph"><span class="lbl">프로모션</span></div><div class="pb"><h2>무엇이 될까</h2><div class="promo">' + (['q', 'r', 'b', 'n'] as Kind[]).map(k => '<button data-k="' + k + '">' + GLYPH[me][k] + '</button>').join('') + '</div></div></div>';
    document.querySelectorAll<HTMLButtonElement>('[data-k]').forEach(b => b.onclick = e => { e.stopPropagation(); cancelPromotion = null; clearScreen(); res(ms.find(m => m.promo === b.dataset.k) ?? ms[0]); });
  });
}

function specimen(side: Side, kind: Kind, label: string) {
  const el = document.createElement('div'); el.className = 'spec';
  el.innerHTML = '<b>' + GLYPH[side][kind] + '</b><small>' + label + '</small>';
  $(side !== me ? 'case-me' : 'case-them').append(el);
  gsap.from(el, { y: -18, opacity: 0, duration: .35, ease: 'expo.out' });
}
function record(before: Pos, out: Outcome) {
  const mover = before.board[out.move.from]!;
  const tag = (mover.side === 'w' ? moveNo + '. ' : moveNo + '… ') + KO[mover.kind] + ' ' + name(out.move.from) + '→' + name(out.move.to);
  if (out.clash) {
    const g = gamma(out.clash.speed);
    const fell = out.removed.map(p => KO[p.kind]).join(' / ');
    board.push(tag + '   v=' + out.clash.speed.toFixed(2) + (g > 1.1 ? ' (γ ' + g.toFixed(2) + ')' : '') + (fell ? '   ⇒ ' + fell + ' 낙하' : '   ⇒ 밀어냄'));
    for (const p of out.removed) {
      const tr = out.clash.sim.tracks.find(t => t.id === p.id);
      specimen(p.side, p.kind, (tr?.exit ? Math.abs(tr.exit.v).toFixed(2) + 'c/4 / ' : '') + moveNo);
    }
  } else if (out.removed.length) {
    board.push(tag + (out.stomp ? '   짓밟기 / 열' : '   잡음'));
    for (const p of out.removed) specimen(p.side, p.kind, (out.stomp ? '짓밟기 / ' : '') + moveNo);
  }
  stage.writeBlackboard(board);
}

async function commit(m: Move) {
  busy = true; selected = -1;
  stage.chalk.remove('hover'); stage.chalk.remove('target'); sound.chalk(180); // the preview stays until contact
  if (match && screen === 'play') return onlineCommit(m);
  if (variant === 'light' && screen === 'play') return lightTurn(m);
  const before = pos;
  await play(m);
  if (screen === 'play' && (variant === 'clash' || variant === 'classic')) liveMark(before, m);
  if (await finished()) return;
  await aiTurn();
}
async function play(m: Move) {
  const before = pos;
  if (before.turn === 'w') moveNo++;
  const r = make(before, m, mode);
  history.push(toFen(before, false)); gameLog.push({ before, m });
  await stage.play(before, r.out, r.pos);
  pos = r.pos;
  record(before, r.out); lastOut = r.out;
  if (mode === 'clash') witness(before, r.out, before.turn);
}
// ── 光: choose on what you see, resolve on what is ───────────────────────
function refreshLight() {
  const seen = sightings(hist, outs, 'w');
  pos = belief(truth, seen, 'w');
  stage.sync(pos, false);
  const shown = seen.filter(x => x.alive && pos.board[x.sq]?.id === x.piece.id);
  stage.showStale(new Map(shown.filter(x => x.age > 0).map(x => [x.piece.id, x.age])));
  lightDepth = new Map(shown.map(x => [x.piece.id, hist.length - 1 - x.seenAt]));
  stage.setPyramid(pyramid, kingSq(pos, 'w'), lightDepth);
}
let pyramid = false, lightDepth = new Map<string, number>(), pyramidTaught = false;
function togglePyramid(force?: boolean) {
  const can = variant === 'light' && screen === 'play';
  pyramid = can && (force ?? !pyramid);
  $('btn-pyr').classList.toggle('on', pyramid);
  if (can) stage.setPyramid(pyramid, kingSq(pos, 'w'), lightDepth); else stage.setPyramid(false, 0, new Map());
  if (pyramid) {
    sound.unfold(); stage.chalk.clearNow(); selected = -1; register('pyramid', '光');
    if (!pyramidTaught) { pyramidTaught = true; toast('맨 위가 현재입니다. 멀리 있는 칸일수록 더 오래된 과거, 빛이 그곳에서 오는 데 걸린 시간만큼입니다', 4600); }
  }
}
async function lightStep(intent: Move, side: Side) {
  const before = truth, res = resolve(before, intent), r = apply(before, res);
  if (side === 'w') moveNo++;
  hist.push(r.pos); outs.push(r.out);
  const mine = (id: string) => before.board.find(p => p?.id === id)?.side === 'w';
  const touched = !!r.out && (before.board[r.out.move.from]?.side === 'w' || (!!r.out.clash && [...r.out.clash.moved.keys()].some(mine)) || r.out.stomp?.victim.side === 'w');
  if (r.out && touched) {
    await stage.play(before, r.out, r.pos); record(before, r.out); witness(before, r.out, side);
    if (side === 'w' && r.out.removed.some(x => x.side === 'b' && (lightDepth.get(x.id) ?? 0) > 0)) register('unseen', '光');
  } else if (side === 'w') {
    if (res.kind === 'miss') { sound.miss(); toast('빗나갔습니다. 그 칸은 이미 비어 있었습니다'); register('miss', '光'); }
    else if (res.kind === 'blocked') { sound.miss(); toast('막혔습니다. 보이지 않던 기물이 길을 막고 있었습니다'); register('blocked', '光'); }
  }
  truth = r.pos;
  refreshLight();
}
async function lightTurn(m: Move) {
  togglePyramid(false);
  await lightStep(m, 'w');
  if (await lightOver()) return;
  setStatus('흑이 두는 중입니다. 아직 보이지 않습니다', false, '光 / 흑');
  await wait(420);
  const bel = belief(truth, sightings(hist, outs, 'b'), 'b');
  const am = await think(bel, 'clash', level, []);
  if (am) await lightStep(am, 'b');
  if (await lightOver()) return;
  busy = false;
  setStatus('멀리 있는 것일수록 과거의 모습입니다', false, '光 / 백');
}
function resultPanel(win: boolean, draw: boolean, sub: string) {
  resultTrack = win ? 11 : draw ? 0 : 12; if (resultTrack) unlockTrack(resultTrack);
  win ? sound.win() : draw ? sound.tick() : sound.lose();
  $('screen').className = 'dim';
  $('screen').innerHTML = '<div class="panel dlg result"><div class="ph"><span class="lbl">경기 기록</span><span class="lbl">' + moveNo + '수</span></div><div class="pb">'
    + '<div class="big ' + (win ? 'win' : draw ? '' : 'lose') + '">' + (win ? '승리' : draw ? '무승부' : '패배') + '</div><p class="sub">' + sub + '</p>' + marksLine() + '<p class="rw" data-reward></p>'
    + '<div class="idx">' + row('r-again', '01', '다시', '', 'main') + row('r-home', '02', '처음으로', '') + '</div></div></div>';
  openPanel($('screen').firstElementChild!); wireRows($('screen')); reveal($('screen'));
  $('r-again').onclick = newGame; $('r-home').onclick = () => title(true);
}
async function lightOver(): Promise<boolean> {
  const wk = kingSq(truth, 'w') >= 0, bk = kingSq(truth, 'b') >= 0;
  if (wk && bk && hist.length <= 200) return false;
  screen = 'over'; busy = true;
  stage.showStale(new Map()); stage.sync(truth); // the truth, at last
  await wait(900);
  const win = !bk, draw = wk && bk;
  if (win) register('lightwin', '光'); else if (!draw) register('pastloss', '光');
  resultPanel(win, draw, '光 / ' + (draw ? '200수' : win ? '흑 킹이 떨어졌습니다' : '백 킹이 떨어졌습니다. 보이지 않던 곳에서 온 충돌이었습니다'));
  return true;
}

// ── 彈 알까기: the title's flicking game as a rule. Each side in turn flicks one of its own pieces (drag back, let
// go); whatever leaves the board is out. The side whose king leaves the board loses (knocking out your own king loses
// even if theirs goes too); a side with no piece left on the board loses. Mass is the piece's own (a pawn barely moves
// a queen). Black is the lab's opponent: it aims at what is nearest an edge and most worth taking.
let flickTurnNo = 0;
const FLICK_RULE = '彈 알까기 / 킹이 판 밖으로 나가면 집니다';
async function flickGame() {
  screen = 'play'; busy = true; flickTurnNo = 0;
  const token = ++dropToken;
  await stage.dropIn(500, goWorld('lab', false));
  if (token !== dropToken || screen !== 'play') return;
  stage.flickStart();
  board = []; stage.writeBlackboard([FLICK_RULE]);
  flickHuman();
}
function flickHuman() {
  stage.flickMode = true; stage.flickSide = 'w'; busy = false;
  setStatus('백의 차례. 내 기물 하나를 끌어 당겼다가 놓으세요', false, '彈 / ' + LEVEL_NAME[level]);
}
const FLICK_VALUE: Record<Kind, number> = { k: 14, q: 9, r: 5, b: 3.2, n: 3, p: 1 };
async function flickResolve(shooter: Side) {
  stage.flickMode = false; stage.flickSide = null; busy = true;
  setStatus('기물이 멈추기를 기다립니다', false, '彈');
  await stage.flickSettle();
  if (screen !== 'play' || variant !== 'flick') return;
  const ps = stage.flickPieces(), on = ps.filter(p => p.on);
  flickTurnNo++;
  const out = ps.filter(p => !p.on && !p.obj.userData.out);
  out.forEach(p => { p.obj.userData.out = true; specimen(p.side, p.kind, '彈 ' + flickTurnNo); });
  board.push(flickTurnNo + '. ' + (shooter === 'w' ? '백' : '흑') + (out.length ? '   ⇒ ' + out.map(p => (p.side === 'w' ? '백 ' : '흑 ') + KO[p.kind]).join(' / ') + ' 낙하' : '   ⇒ 그대로'));
  stage.writeBlackboard([FLICK_RULE, ...board]);
  const king = (sd: Side) => on.some(p => p.side === sd && p.kind === 'k'), any = (sd: Side) => on.some(p => p.side === sd);
  const wGone = !king('w') || !any('w'), bGone = !king('b') || !any('b');
  if (wGone || bGone) {
    const loser: Side = wGone && bGone ? shooter : wGone ? 'w' : 'b';
    screen = 'over'; moveNo = Math.ceil(flickTurnNo / 2);
    setStatus(loser === 'b' ? '백이 이겼습니다' : '흑이 이겼습니다', false, '彈 / 대국 종료');
    if (loser === 'b') { earn('flick'); wallet.add(PAY.win[level] ?? 15, '彈 승리'); }
    resultPanel(loser === 'b', false, '彈 / ' + (loser === 'b' ? '흑 킹이 판 밖으로 나갔습니다' : '백 킹이 판 밖으로 나갔습니다') + (wGone && bGone ? '. 자기 킹까지 떨어뜨린 쪽이 집니다' : ''));
    return;
  }
  if (shooter === 'w') await flickAI(); else flickHuman();
}
/** Black's shot: for each of its pieces and each white piece with a clear line, how much the target is worth, how near
 *  the edge it would be pushed over and how heavy it is for the shooter; then a hand that shakes by the level. */
async function flickAI() {
  setStatus('흑이 겨누는 중입니다', false, '彈 / ' + LEVEL_NAME[level]);
  await wait(700);
  const on = stage.flickPieces().filter(p => p.on), mine = on.filter(p => p.side === 'b'), theirs = on.filter(p => p.side === 'w');
  type Shot = { a: typeof on[number]; ux: number; uz: number; power: number; score: number };
  let best: Shot | null = null;
  for (const a of mine) for (const t of theirs) {
    const dx = t.x - a.x, dz = t.z - a.z, d = Math.hypot(dx, dz); if (d < .4) continue;
    const blocked = on.some(o => {
      if (o === a || o === t) return false;
      const u = ((o.x - a.x) * dx + (o.z - a.z) * dz) / (d * d); if (u <= 0 || u >= 1) return false;
      return Math.hypot(a.x + u * dx - o.x, a.z + u * dz - o.z) < .55;
    });
    if (blocked) continue;
    const ux = dx / d, uz = dz / d;
    const run = Math.min(ux > 1e-6 ? (4 - t.x) / ux : ux < -1e-6 ? (-4 - t.x) / ux : 99, uz > 1e-6 ? (4 - t.z) / uz : uz < -1e-6 ? (-4 - t.z) / uz : 99);
    const heavy = MASS[t.kind] / MASS[a.kind];
    const score = FLICK_VALUE[t.kind] / (1 + run * .9) / (1 + d * .12) / (.6 + heavy * .4) - (a.kind === 'k' ? 6 : 0); // the king does not go hunting
    const power = Math.max(1.2, Math.min(4, 1.3 + d * .42 + run * .3 + heavy * .5));
    if (!best || score > best.score) best = { a, ux, uz, power, score };
  }
  if (!best) {
    const a = mine.find(p => p.kind !== 'k') ?? mine[0]; if (!a) { await flickResolve('b'); return; }
    const d = Math.hypot(a.x, a.z) || 1; best = { a, ux: -a.x / d, uz: -a.z / d, power: 1.4, score: 0 };
  }
  const spread = level === 1 ? .28 : level === 2 ? .11 : level === 3 ? .04 : .015;
  const ang = Math.atan2(best.uz, best.ux) + (random() - .5) * 2 * spread, pw = best.power * (1 + (random() - .5) * spread);
  const v = { x: Math.cos(ang) * pw, z: Math.sin(ang) * pw };
  const ax = best.a.obj.position.x, az = best.a.obj.position.z;
  stage.chalk.arrow([ax, az], [ax + v.x, az + v.z], { color: '#ffc98a', dur: 420, alpha: .9 });
  await wait(900); stage.chalk.erase(300);
  stage.flickShoot(best.a.obj, v);
  await flickResolve('b');
}

async function aiTurn() {
  setStatus('흑이 생각하는 중입니다', false, '衝 / ' + LEVEL_NAME[level]);
  await wait(380);
  const m = await think(pos, mode, level, history);
  if (!m) { busy = false; return; }
  await play(m);
  if (await finished()) return;
  busy = false;
  if (inCheck(pos, mode)) { sound.check(); setStatus('체크입니다. 킹이 떨어질 수 있습니다', true, '경고'); cracks(); }
  else setStatus('백의 차례', false, mode === 'clash' ? '衝 / ' + LEVEL_NAME[level] : '클래식');
}
/** Red chalk cracks between the threatened king and its nearest cliff edge. */
function cracks() {
  const k = kingSq(pos, pos.turn); if (k < 0) return;
  const f = file(k), r = rank(k), c = stage.chalk;
  const dx = f < 4 ? -1 : 1, dz = r < 4 ? -1 : 1;
  const ex = Math.min(f, 7 - f) < Math.min(r, 7 - r);
  const pts: [number, number][] = [[X(k), Z(k)]];
  for (let i = 1; i <= 5; i++) {
    const t = i / 5, base: [number, number] = ex ? [X(k) - dx * t * (Math.min(f, 7 - f) + .6), Z(k)] : [X(k), Z(k) + dz * t * (Math.min(r, 7 - r) + .6)];
    pts.push([base[0] + (ex ? 0 : (Math.random() - .5) * .35), base[1] + (ex ? (Math.random() - .5) * .35 : 0)]);
  }
  c.path(pts, { color: '#ff9f8f', width: .045, dur: 380 });
}
async function finished(): Promise<boolean> {
  const st = status(pos, mode, history);
  if (!st.over) return false;
  screen = 'over'; busy = true;
  if (mode === 'clash') {
    if (st.reason === 'checkmate') { register('cliffmate'); if (lastOut?.move.kind === 'n') register('knightmate'); }
    if (st.reason === 'stalemate') register('stalemate');
    if (st.reason === 'repetition') register('repetition');
  }
  if (st.reason === 'checkmate' && mode === 'clash') await finale();
  else await wait(600);
  const win = st.result === '1-0', draw = st.result === '1/2-1/2';
  if (win && screen === 'over') gameWon(st.reason);
  const why = { checkmate: '체크메이트', stalemate: mode === 'clash' ? '궁지 (둘 곳이 모두 낭떠러지)' : '스테일메이트', fifty: '50수 규칙', repetition: '3회 반복', material: '기물 부족', collapse: '붕괴 (킹이 무너진 고리와 함께 떨어짐)' }[st.reason];
  resultPanel(win, draw, why);
  return true;
}
/** A game against the AI is won: what it pays and what it proves. */
function gameWon(reason: string) {
  wallet.add(PAY.win[level] ?? 15, '승리 (' + LEVEL_NAME[level] + ')');
  for (let l = 1; l <= level; l++) earn('win' + l);
  if (variant === 'light') earn('light');
  if (reason === 'stalemate' && mode === 'clash') earn('cornered');
  if ((pos.fallen ?? 0) >= 3) earn('lastring');
  if (!outs.some(o => o?.removed.some(x => x.side === me))) earn('flawless');
  if (stage.world === 'lab' && stage.moody) earn('dark');
}
/** The mating blow is actually played: the king goes over the cliff, the lamp dies. */
async function finale() {
  const loser = pos.turn, q = { ...pos, board: pos.board.slice(), turn: other(loser), castling: { ...pos.castling } };
  const kill = pseudo(q, 'clash').find(m => m.flag === 'c' && kingSq(make(q, m, 'clash').pos, loser) < 0);
  if (kill) {
    stage.reduced = false;
    const r = make(q, kill, 'clash');
    await stage.play(q, r.out, r.pos);
    pos = r.pos; register('ringout');
  }
  await wait(900);
  for (const [on, ms] of [[false, 80], [true, 60], [false, 400]] as const) { stage.lampFlicker(on); await wait(ms); }
  sound.ambience(false);
}

// ── tutorial: 0. controls, then 실험 노트 (predict → observe → explain) ───
// ── 실험 노트 (v1.6): experiments with goals. Any move that reaches the goal is right; the law is written after it
// is found; hints come one by one after failed tries; some first tries are made without the aiming chalk. ──
let lessonTries = 0, lessonDone = false, lessonToken = 0, lessonTally = emptyTally() as Tally, lessonStart = fromFen(START), lessonMoves = 0;
const toured = new Set<Kind>();
const notesDone = (): Set<string> => { try { return new Set(JSON.parse(store.get('v1:notes') || '[]')); } catch { return new Set(); } };
/** who is reading: a beginner gets the chess chapter first; a chess player goes straight to 衝 */
const chessReader = () => store.get('v1:chess') as 'new' | 'knows' | null;
/** the notebook's order: (chess for beginners), the core, and three problems from the book as the last page */
function playlist(): Lesson[] {
  const exam = [2, 3, 4].map(t => PUZZLES.find(p => p.tier === t && p.goal.type !== 'mate' && !p.seals.length)).filter(Boolean).map((p, i) => ({
    id: 'exam' + i, part: 'exam' as const, title: '졸업 문제 ' + (i + 1), fen: p!.fen, depth: p!.depth, goal: p!.goal, task: goalText(p!), law: i === 2 ? '실험 노트를 마쳤습니다. 이제 실전에서, 그리고 당구 문제집에서 만나요.' : '맞았습니다.', hints: ['고리를 눌러 결과를 미리 보세요.', '한 수로 안 되면, 무엇이 길을 막는지 보세요.'],
  }));
  // everyone starts with a collision; a beginner meets the chess pages woven in after it, each just before it is needed
  if (chessReader() !== 'new') return [...CORE, ...exam];
  const by = (id: string) => [...CORE, ...BASIC].find(l => l.id === id)!;
  return [by('first'), by('tour'), ...CORE.slice(1, 7), by('promote'), by('castle'), by('enpassant'), ...CORE.slice(7), ...exam];
}
const lesson = () => playlist()[exp] ?? playlist()[0];
const frozen = () => { const g = lesson().goal.type; return g === 'target' || g === 'drop'; };
/** the first try of a blind experiment: no outcome is chalked, the hand predicts */
const lessonBlind = () => !!lesson().blind && lessonTries === 0;
function controls() {
  if (!chessReader()) { askChess(); return; }
  const list = playlist(), done = notesDone(), next = list.findIndex(l => !done.has(l.id));
  experiment(next < 0 ? 0 : next);
}
/** the first page: one question, so the notebook can skip what the reader already knows */
function askChess() {
  screen = 'lesson'; expPhase = 'ask'; clearScreen(); $('hud').hidden = false; hudFor('lesson');
  resetBoard('8/8/8/3p4/8/8/8/3Q4 w - - 0 1');
  if (stage.world !== 'lab') void goWorld('lab', false);
  const n = $('note'); n.hidden = false;
  n.innerHTML = '<div class="ph"><span class="lbl">실험 노트</span></div><div class="pb"><h3>체스를 둘 줄 아시나요?</h3><p>답에 따라 노트의 첫 장이 달라집니다. 나중에 목록에서 언제든 바꿀 수 있습니다.</p><div class="opts">'
    + '<button class="row" data-c="knows"><span class="n">A</span><span class="t">둘 줄 압니다. 衝만 보여 주세요</span><span class="m"></span></button>'
    + '<button class="row" data-c="new"><span class="n">B</span><span class="t">처음입니다. 기물의 길부터</span><span class="m"></span></button></div></div>';
  openPanel(n); wireRows(n); reveal(n);
  n.querySelectorAll<HTMLButtonElement>('[data-c]').forEach(b => b.onclick = () => { store.set('v1:chess', b.dataset.c!); sound.tick(); experiment(0); });
}
function experiment(i: number) {
  pyramid = false; $('btn-pyr').hidden = true; stage.setPyramid(false, 0, new Map());
  if (variantBeforeLesson === undefined) variantBeforeLesson = variant;
  variant = 'clash'; mode = 'clash'; puz = null;
  screen = 'lesson'; exp = Math.max(0, Math.min(i, playlist().length - 1)); lessonTries = 0; lessonDone = false; toured.clear(); lessonToken++;
  expPhase = 'do';
  const l = lesson();
  resetLesson();
  clearScreen(); $('hud').hidden = false; hudFor('lesson');
  stage.resetCamera(); stage.aimZ = -3.3; stage.aimX = 0; stage.lampFlicker(true); stage.setLamp(2700); sound.setPitch(0); sound.ambience(true);
  if (stage.world !== 'lab') void goWorld('lab', false);
  setStatus(l.title, false, '실험 노트 / ' + pad(exp + 1, 2));
  note(); openPanel($('note'));
}
/** back to the experiment's position (after a failed try) */
function resetLesson() {
  const l = lesson();
  resetBoard(l.fen); lessonStart = pos; lessonTally = emptyTally(); lessonMoves = 0; busy = false;
  stage.setTargets(l.goal.type === 'target' ? markIds(lessonStart, l.goal) : []);
  showHints();
}
function tourSeen(k: Kind) {
  const l = lesson();
  if (l.goal.type !== 'tour' || lessonDone || toured.has(k)) return;
  toured.add(k); note();
  if (l.goal.kinds.every(x => toured.has(x))) window.setTimeout(() => { if (lesson() === l) succeed(); }, 1200);
}
/** a move in the notebook: problem rules for target and drop goals, real rules for the rest; then the goal is judged */
async function lessonMove(m: Move) {
  const l = lesson(), token = lessonToken, g = l.goal;
  busy = true; selected = -1; stage.chalk.erase(200); sound.chalk(160);
  const before = pos;
  const r = frozen() ? targetStep(before, m, false, 'clash') : make(before, m, 'clash');
  await stage.play(before, r.out, r.pos);
  if (token !== lessonToken) return;
  pos = r.pos; lessonMoves++; lessonTally = addTally(lessonTally, r.out); witness(before, r.out, 'w');
  const won = g.type === 'target' || g.type === 'drop' ? achieved(lessonStart, g, lessonTally)
    : g.type === 'escape' ? kingSq(pos, 'w') >= 0
    : g.type === 'castle' ? m.flag === 'k' || m.flag === 'q'
    : g.type === 'promote' ? !!m.promo
    : g.type === 'enpassant' ? m.flag === 'e' : false;
  if (won) { succeed(); return; }
  if (lessonMoves < l.depth && frozen()) { busy = false; drawSelection(); setStatus('한 수 더', false, '실험 노트 / ' + pad(exp + 1, 2)); return; }
  // a failed try: the board resets, the next hint appears (after the last one the move itself is chalked)
  lessonTries++; sound.fail();
  setStatus('아직입니다. 다시 해 보세요', true, '실험 노트 / ' + pad(exp + 1, 2));
  await wait(1100);
  if (token !== lessonToken) return;
  resetLesson(); note();
  if (lessonTries === 1 && l.blind) toast('이제 분필이 결과를 미리 보여 줍니다', 2600);
}
function succeed() {
  const l = lesson(); lessonDone = true; expPhase = 'explain'; busy = false;
  const d = notesDone(); d.add(l.id); store.set('v1:notes', JSON.stringify([...d]));
  sound.found(); stage.setTargets([]);
  if (l.part === 'core' && CORE.every(x => d.has(x.id))) earn('notebook');
  if (lessonTries === 0 && l.blind) earn('foresight');
  note();
}
/** hints already earned stay on the board: a chalked circle round the piece that matters, then the move itself */
function showHints() {
  const l = lesson(); if (!frozen() || lessonTries < 2) return;
  const t = solveTree(l.fen, l.depth, l.goal as Goal), sol = t.solutions[0]; if (!sol) return;
  const step = sol[Math.min(lessonMoves, sol.length - 1)], a = parse(step.slice(0, 2)), b = parse(step.slice(2, 4));
  if (lessonTries >= 2) stage.chalk.circle([X(a), Z(a)], .52, { color: INK.plan, dash: .08, dur: 300, alpha: .9 });
  if (lessonTries > l.hints.length) stage.chalk.arrow([X(a), Z(a)], [X(b), Z(b)], { color: INK.plan, dash: .14, alpha: .75, dur: 300 });
}
function prog() { const done = notesDone(); return '<div class="prog">' + playlist().map((l, i) => '<i class="' + (done.has(l.id) ? 'on' : '') + (i === exp ? ' cur' : '') + '"></i>').join('') + '</div>'; }
function note() {
  if (expPhase === 'ask') return;
  const l = lesson(), n = $('note'), list = playlist(); n.hidden = false;
  const part = { core: '衝', basic: '체스', exam: '졸업' }[l.part];
  const head = '<div class="ph"><span class="lbl">실험 노트 / ' + pad(exp + 1, 2) + ' / ' + pad(list.length, 2) + '  ' + part + '</span>' + prog() + '</div><div class="pb">';
  const hints = l.hints.slice(0, lessonTries).map(h => '<p class="hint">' + h + '</p>').join('') + (lessonTries > l.hints.length ? '<p class="hint">금색 화살표가 한 가지 답입니다.</p>' : '');
  const tour = l.goal.type === 'tour' ? '<div class="check">' + l.goal.kinds.map(k => '<div class="' + (toured.has(k) ? 'ok' : '') + '"><b>' + (toured.has(k) ? '✓ ' : '') + KO[k] + '</b></div>').join('') + '</div>' : '';
  const foot = '<div class="acts">' + (lessonDone ? '<button class="btn main" id="n-next">' + (exp === list.length - 1 ? '노트 덮고 실전으로' : '다음') + ' <span class="k">ENTER</span></button><button class="btn" id="n-again">다시</button>' : '<button class="btn" id="n-skipone">건너뛰기</button>')
    + '<button class="btn" id="n-list">목록</button><button class="skip" id="n-skip">노트 덮기</button></div></div>';
  if (!lessonDone) n.innerHTML = head + '<h3>' + l.title + '</h3><p class="task">' + l.task + '</p>' + tour + (lessonTries ? '<p class="tries">시도 ' + lessonTries + '</p>' : '') + hints + foot;
  else n.innerHTML = head + '<h3>' + l.title + '</h3><p class="verdict">' + (lessonTries === 0 ? '한 번에 해냈습니다.' : '해냈습니다.') + '</p><p class="law"><span class="tw">' + l.law + '</span></p>' + foot;
  n.querySelectorAll<HTMLElement>('.tw').forEach(el => typewrite(el, el.textContent ?? '', { cps: 52, delay: 120, tick: () => sound.key() }));
  document.getElementById('n-next')?.addEventListener('click', () => { if (exp < list.length - 1) experiment(exp + 1); else graduate(); });
  document.getElementById('n-again')?.addEventListener('click', () => experiment(exp));
  document.getElementById('n-skipone')?.addEventListener('click', () => { sound.tick(); if (exp < list.length - 1) experiment(exp + 1); else graduate(); });
  $('n-list').onclick = () => notebookIndex();
  $('n-skip').onclick = () => { $('note').hidden = true; stage.setTargets([]); title(true); };
}
function graduate() {
  store.set('tutorial', '1'); $('note').hidden = true; stage.setTargets([]); earn('graduate');
  newGame(); toast('이제 실전입니다. 흑은 ' + LEVEL_NAME[level] + ' AI입니다');
}
/** the notebook's table of contents: jump anywhere, see what is done, change the chess answer, see the board's marks */
function notebookIndex() {
  const n = $('note'), list = playlist(), done = notesDone();
  n.innerHTML = '<div class="ph"><span class="lbl">실험 노트 / 목록</span></div><div class="pb"><div class="nb-list">'
    + list.map((l, i) => '<button class="nb-item' + (done.has(l.id) ? ' done' : '') + (i === exp ? ' cur' : '') + '" data-i="' + i + '"><span>' + pad(i + 1, 2) + '</span><b>' + l.title + '</b><small>' + { core: '衝', basic: '체스', exam: '졸업' }[l.part] + '</small></button>').join('') + '</div>'
    + '<div class="acts"><button class="btn sm" id="nb-chess">' + (chessReader() === 'new' ? '체스 장 빼기' : '체스 장 넣기') + '</button><button class="btn sm" id="nb-legend">판 위의 표시</button><button class="btn" id="nb-back">돌아가기</button></div></div>';
  n.querySelectorAll<HTMLButtonElement>('[data-i]').forEach(b => b.onclick = () => experiment(Number(b.dataset.i)));
  $('nb-chess').onclick = () => { store.set('v1:chess', chessReader() === 'new' ? 'knows' : 'new'); exp = 0; notebookIndex(); };
  $('nb-legend').onclick = () => { n.innerHTML = '<div class="ph"><span class="lbl">판 위의 표시</span></div><div class="pb"><ul class="legend">' + LEGEND.map(([k, t, d]) => '<li>' + legendIcon(k) + '<div><b>' + t + '</b><small>' + d + '</small></div></li>').join('') + '</ul><div class="acts"><button class="btn" id="nb-back2">돌아가기</button></div></div>'; $('nb-back2').onclick = () => notebookIndex(); };
  $('nb-back').onclick = () => note();
}
/** A small drawing of each mark for the legend's list (the same colours and shapes the board uses). */
function legendIcon(k: string) {
  const svg = (inner: string) => '<svg viewBox="-12 -12 24 24" width="26" height="26" aria-hidden="true">' + inner + '</svg>';
  const ring = (c: string, sweep = 1, w = 2) => { const a = sweep * Math.PI * 2 - .0001, x = 9 * Math.sin(a), y = -9 * Math.cos(a); return '<circle r="9" fill="none" stroke="' + c + '" stroke-opacity=".25" stroke-width="1.2"/><path d="M0 -9 A9 9 0 ' + (sweep > .5 ? 1 : 0) + ' 1 ' + x.toFixed(2) + ' ' + y.toFixed(2) + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round"/>'; };
  switch (k) {
    case 'sel': return svg('<circle r="9" fill="none" stroke="' + INK.plain + '" stroke-width="2"/>');
    case 'dot': return svg('<circle r="2" fill="' + INK.plain + '" cx="-5"/><circle r="4" fill="' + INK.plain + '" cx="5"/>');
    case 'gauge': return svg('<circle r="9" fill="none" stroke="' + INK.push + '" stroke-width="2"/>');
    case 'gain': return svg('<circle r="9" fill="none" stroke="' + INK.gain + '" stroke-width="2"/>');
    case 'loss': return svg('<circle r="9" fill="none" stroke="' + INK.loss + '" stroke-width="2"/>');
    case 'stomp': return svg('<circle r="9" fill="none" stroke="' + INK.gain + '" stroke-width="2"/><path d="M-4 -4 L4 4 M4 -4 L-4 4" stroke="' + INK.gain + '" stroke-width="2" stroke-linecap="round"/>');
    case 'cushion': return svg('<path d="M-6 -7 L3 0 L-6 7" fill="none" stroke="' + INK.plain + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>');
    case 'arrow': return svg('<path d="M-10 0 H4" stroke="' + INK.push + '" stroke-width="2" stroke-linecap="round"/><path d="M10 0 L3 -4 L4.6 0 L3 4 Z" fill="' + INK.push + '"/>');
    case 'fall': return svg('<path d="M-11 0 H3" stroke="' + INK.gain + '" stroke-width="2" stroke-linecap="round"/><path d="M5 -4 L11 4 M11 -4 L5 4" stroke="' + INK.gain + '" stroke-width="2" stroke-linecap="round"/>');
    case 'lane': return svg('<path d="M-11 -3 H6" stroke="' + INK.plain + '" stroke-width="2" stroke-linecap="round"/><path d="M11 -3 L5 -6.5 L5 .5 Z" fill="' + INK.plain + '"/><path d="M8 3.5 H-6" stroke="' + INK.push + '" stroke-width="2" stroke-linecap="round"/><path d="M-11 3.5 L-5 0 L-5 7 Z" fill="' + INK.push + '"/>');
    case 'hover': return svg('<circle r="10.5" fill="none" stroke="' + INK.push + '" stroke-width="1.1"/><circle r="7.5" fill="none" stroke="' + INK.push + '" stroke-width="1.6"/>');
    case 'target': return svg('<circle r="8" fill="none" stroke="#ff5b46" stroke-width="2" stroke-dasharray="10.5 2"/><path d="M0 -11 V-5 M0 11 V5 M-11 0 H-5 M11 0 H5" stroke="#ff5b46" stroke-width="1.6"/><circle r="1.4" fill="#ff5b46"/>');
    case 'wall': return svg('<text x="-7" y="5" font-size="13" font-weight="700" fill="#e0bd78" font-family="serif">2</text><text x="3" y="5" font-size="13" font-weight="700" fill="#d2483a" font-family="serif">0</text>');
    case 'plan': return svg('<path d="M-9 6 L8 -6" stroke="' + INK.plan + '" stroke-width="2" stroke-linecap="round"/><path d="M3 -7 L8 -6 L6 -1" fill="none" stroke="' + INK.plan + '" stroke-width="2" stroke-linecap="round"/>');
  }
  return '';
}
const LEGEND: [string, string, string][] = [
  ['sel', '고른 기물', '내가 고른 기물'],
  ['dot', '점', '그냥 갈 수 있는 칸. 미끄러지는 기물은 점이 클수록 빨리 도착합니다'],
  ['gauge', '고리', '부딪치는 칸. 호박색은 모두 판에 남는다는 뜻입니다. 얼마나 멀리 밀리는지는 한 번 눌러 판서로 봅니다'],
  ['gain', '산호색 고리', '상대 기물이 떨어집니다'],
  ['loss', '청색 고리', '내 기물도 떨어집니다'],
  ['stomp', '고리와 ×', '나이트가 내려앉아 짓밟는 칸'],
  ['cushion', '꺾쇠', '가장자리에 한 번 튕겨 가는 칸. 꺾쇠의 두 팔은 들어가는 방향과 튕겨 나오는 방향이고, 꼭짓점이 튕기는 가장자리 쪽을 향합니다. 부딪치는 칸이면 고리 위에 작게 붙습니다'],
  ['arrow', '화살표', '부딪친 뒤 그 기물이 멈추는 곳. 호박색은 밀려나도 판에 남는다는 뜻입니다'],
  ['fall', '끝의 ×', '그 기물이 판 밖으로 떨어집니다'],
  ['lane', '나란한 화살표', '한 줄에서 여러 기물이 움직이면 겹치지 않게 나란히 그립니다. 가운데가 돌진입니다'],
  ['hover', '마우스를 올리면', '바깥 고리. 한 번 누르면 결과가 판서되고, 한 번 더 누르면 둡니다'],
  ['target', '붉은 조준경', '같은 종류의 흑 기물이 여럿일 때 어느 것이 표적인지 가리킵니다. 기물을 따라다니고, 떨어지면 풀립니다'],
  ['wall', '첫 줄 모서리의 숫자', '성벽의 상태. 2 온전, 1 금 감, 0 무너짐'],
  ['plan', '금색 화살표', '실험 노트가 권하는 수, 선언(宣)한 계획'],
];
// ── 문제 공방 (players' problems: workshop.ts draws the rooms; a work is played here like a book problem) ──
/** A work being played: the author's clear check (`test`) or a published work; `done(moves)` when solved, null when left. */
let workPlay: { work: Work | null; draft: WorkDraft; test: boolean; tries: number; done: (moves: string[] | null) => void } | null = null;
const workshop = new Workshop({
  toast, esc: t => esc(t), openPanel, tick: () => sound.tick(),
  back: () => { screen = 'title'; stage.setTargets([]); openBook(); },
  showBoard: (fen, targets) => {
    screen = 'workshop'; puz = null; workPlay = null; selected = -1;
    $('hud').hidden = true; $('pcard').hidden = true; $('tape').hidden = true;
    if (stage.world !== 'lab') void goWorld('lab', false);
    pos = fromFen(fen); stage.chalk.clearNow(); stage.sync(pos); stage.setTargets(targets.flatMap(s => pos.board[s] ? [pos.board[s]!.id] : [])); // the editor always shows its marks
    stage.resetCamera(); stage.aimX = 0; stage.aimZ = -.4; stage.camLocked = false;
  },
  play: (w, done) => {
    const d = w.draft, p: Puzzle = { id: 0, tier: Math.max(1, Math.min(10, d.stars * 2)), fen: d.fen, depth: d.depth, goal: d.goal, solution: [], total: 0, solutions: w.work?.solutions ?? 0, score: 0, seals: [], name: d.name || '이름 없는 작품' };
    void openPuzzle(p, { work: w.work, draft: d, test: !w.work, tries: 0, done });
  },
  snapshot: () => stage.snapshot(512, 320, 'image/webp'),
  account: () => account(),
  signIn: () => signInGoogle(),
  feat: id => earn(id),
  pay: (n, why) => wallet.add(n, why),
}, () => $('screen'));
function renderWorkCard() {
  const wp = workPlay!, d = wp.draft, w = wp.work;
  $('pcard').innerHTML = '<div class="ph"><span class="lbl">' + (wp.test ? '시험 풀이' : '문제 공방') + '</span>' + (w ? '<span class="wk-marks-inline">' + markHtml(w.marks) + '</span>' : '') + '</div><div class="pb">'
    + '<div class="pname">' + esc(d.name || '이름 없는 작품') + '</div><div class="goal">' + goalText(puz!) + '</div>'
    + (d.desc ? '<p class="wk-desc">' + esc(d.desc) + '</p>' : '')
    + '<div class="meta"><span class="lbl">' + (w ? esc(w.authorName) + ' / ' : '') + '★'.repeat(d.stars) + '</span><span class="lbl">시도 ' + wp.tries + '</span></div>'
    + '<div class="acts"><button class="btn sm" id="wk-leave">' + (wp.test ? '작업대로' : '열람실로') + '</button></div></div>';
  $('wk-leave').onclick = () => leaveWork(null);
}
function leaveWork(moves: string[] | null) {
  const wp = workPlay; if (!wp) return;
  workPlay = null; puz = null; busy = false; $('pcard').hidden = true; $('tape').hidden = true; stage.setTargets([]);
  wp.done(moves);
  if (!wp.test) workshop.open('read');
}
async function workFail() {
  const wp = workPlay!; wp.tries++;
  sound.fail(); renderWorkCard();
  if (wp.work) void worksApi.tried(wp.work.id, wp.tries === 1);
  setStatus('실패했습니다. 다시 해 보세요', true, wp.test ? '시험 풀이' : '문제 공방');
  await wait(1100);
  if (workPlay === wp && screen === 'puzzle') { resetPuzzle(); busy = false; }
}
async function workSolved() {
  const wp = workPlay!, moves = [...pz.moves]; wp.tries++;
  await wait(500); if (workPlay !== wp) return;
  sound.win(); await stamp('解', '', () => sound.stamp());
  if (workPlay !== wp) return;
  if (wp.test) { leaveWork(moves); return; }
  const w = wp.work!;
  $('screen').className = 'dim';
  $('screen').innerHTML = '<div class="panel dlg result"><div class="ph"><span class="lbl">문제 공방 / 解</span>' + markHtml(w.marks) + '</div><div class="pb">'
    + '<div class="big win">풀었다</div><p class="sub">' + esc(w.name) + '. ' + esc(w.authorName) + ' 작</p>'
    + '<div class="detail" style="grid-template-columns:1fr;border:0;padding:0"><div class="facts"><div><span class="lbl">시도</span><b>' + wp.tries + '</b></div><div><span class="lbl">풀이한 사람</span><b id="wk-solves">' + (w.stats.solves + 1) + '</b></div><div><span class="lbl">해답 수</span><b>' + (w.solutions || '?') + '</b></div></div></div>'
    + '<div class="idx">' + row('wk-like', '01', '좋아요', '', 'main') + row('wk-report', '02', '신고', '부적절한 이름이나 설명') + row('wk-room', '03', '열람실로', '') + '</div></div></div>';
  openPanel($('screen').firstElementChild!); wireRows($('screen')); reveal($('screen'));
  workPlay = null; wp.done(moves);
  $('wk-like').onclick = async () => { const r = await worksApi.like(w.id); toast(r.ok ? '좋아요를 남겼습니다' : r.why ?? ''); };
  $('wk-report').onclick = async () => { if (!confirm('이 작품을 신고할까요?')) return; const r = await worksApi.report(w.id); toast(r.ok ? '신고했습니다. 개발자가 살펴봅니다' : r.why ?? ''); };
  $('wk-room').onclick = () => { puz = null; busy = false; $('pcard').hidden = true; stage.setTargets([]); workshop.open('read'); };
}

// ── 당구 문제 ────────────────────────────────────────────────────────────
let puz: Puzzle | null = null;
const pz = { start: fromFen(START), tally: emptyTally() as Tally, moves: [] as string[], declared: [] as string[], from: -1 };
const rec = (id: number) => (book[id] ??= { tries: 0 });
/** Anonymous counters for the difficulty model's check against real players (server/src/bookstats.ts): no account, no id. */
function report(id: number, solved: boolean) { if (!netConfigured()) return; try { void fetch(SERVER_URL + '/book/' + BOOK_VERSION + '/' + id, { method: 'POST', body: solved ? '1' : '0', keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {}); } catch { /* */ } }
/** The workshop is for those who know the problems from the inside: it opens with the ★5 tier (or in developer mode). */
const workshopOpen = () => feats.has('star5') || tierSolved(5) >= tierNeed(5) || devOn();
const isTorn = (id: number) => book[id]?.torn === today();
function tierSolved(t: number) { return PUZZLES.filter(p => p.tier === t && book[p.id]?.solved).length; }
/** Solving 7 of a tier opens the next (fewer if a tier holds fewer than ten: the stars are absolute, a band may be short). */
const tierNeed = (t: number) => Math.min(7, Math.max(1, PUZZLES.filter(p => p.tier === t).length - 3));
function tierOpen(t: number) { return t === 1 || tierSolved(t - 1) >= tierNeed(t - 1) || store.get('v1:allopen') === '1'; }
/** Korean particle after a word: 을/를, 과/와 (by whether the last syllable has a final consonant). */
const josa = (w: string, withF: string, without: string) => { const c = w.charCodeAt(w.length - 1); return w + ((c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28) ? withF : without); };
/** The pieces a target goal points at with a reticle: none when the kind alone names them (see targetsNeedMark). */
const markIds = (start: Pos, g: Goal) => g.type === 'target' && targetsNeedMark(start, g) ? targetIds(start, g) : [];
function goalText(p: Puzzle): string {
  const n = ['', '한 수로', '두 수로', '세 수로'][p.depth];
  if (p.goal.type === 'mate') return (p.depth === 1 ? '1수' : '2수') + ' 메이트. 흑 킹을 잡거나 체크메이트하세요';
  const keep = p.goal.keep ? ' 백 기물은 하나도 잃으면 안 됩니다.' : '';
  if (p.goal.type === 'drop') return n + ' 흑 기물 ' + p.goal.n + '개를 잡으세요.' + keep;
  const st = fromFen(p.fen), mark = targetsNeedMark(st, p.goal);
  // the reticle only when the kind does not say which piece; otherwise the words name them (흑 룩 둘, 흑 나이트)
  const count = new Map<Kind, number>(); for (const s of p.goal.squares) { const k = st.board[s]!.kind; count.set(k, (count.get(k) ?? 0) + 1); }
  const names = mark ? p.goal.squares.map(s => '흑 ' + KO[st.board[s]!.kind]) : [...count].map(([k, c]) => '흑 ' + KO[k] + (c > 1 ? ' ' + ['', '', '둘', '셋', '넷'][c] : ''));
  const list = names.length > 1 ? josa(names[0], '과', '와') + ' ' + names.slice(1).join(' ') : names[0];
  return (mark ? '조준경이 가리키는 ' : '') + josa(list, '을', '를') + ' ' + n + ' 잡으세요.' + keep;
}
function stepText() {
  if (!puz) return '';
  // the status bar shows the problem's name (the number stays in the label); steps follow in brackets
  const nm = puz.name ?? (puz.depth === 1 ? '한 수' : '');
  if (puz.seals.includes('宣')) return nm + '  (수 ' + puz.depth + '개를 선언하고 실행)';
  return puz.depth === 1 ? nm : nm + '  (수 ' + (pz.moves.length + 1) + ' / ' + puz.depth + ')';
}
const declaring = () => !!puz && puz.seals.includes('宣') && !busy;
let seenSeals: string[] = (() => { try { return JSON.parse(store.get('v1:seals') || '[]'); } catch { return []; } })();

async function openPuzzle(p: Puzzle, work: typeof workPlay = null) {
  workPlay = work;
  window.setTimeout(() => { if (devOn() && store.get('v1:dev:auto') === '1' && puz === p) showAnswer(); }, 2600);
  if (!work && isTorn(p.id)) { toast('찢어진 문제지입니다. 내일 다시 열립니다'); return; }
  puz = p; screen = 'puzzle'; variant = variantBeforeLesson ?? variant; variantBeforeLesson = undefined; mode = work?.draft.rule === 'classic' ? 'classic' : 'clash';
  clearScreen(); $('note').hidden = true; $('hud').hidden = false; hudFor('puzzle');
  pyramid = false; $('btn-pyr').hidden = true; stage.setPyramid(false, 0, new Map());
  stage.resetCamera(); stage.aimZ = -1.1; stage.aimX = innerWidth > innerHeight * 1.1 ? 1.3 : 0; stage.lampFlicker(true); stage.setLamp(TIERS[p.tier - 1].lamp); sound.setPitch(p.tier - 1); sound.ambience(true);
  resetPuzzle();
  void (work ? goWorld('lab', false) : goWorld(TIER_WORLD[p.tier - 1], true, '★' + p.tier + ' ' + TIERS[p.tier - 1].star));
  renderCard(); openPanel($('pcard'));
  const fresh = p.seals.filter(s => !seenSeals.includes(s));
  if (fresh.length) {
    busy = true;
    for (const s of fresh) {
      seenSeals.push(s); store.set('v1:seals', JSON.stringify(seenSeals));
      await stamp(s, SEAL_TEXT[s], () => sound.stamp());
      if (puz !== p) return;
    }
    busy = false;
  }
}
function resetPuzzle() {
  if (!puz) return;
  resetBoard(puz.fen);
  pz.start = pos; pz.tally = emptyTally(); pz.moves = []; pz.declared = []; pz.from = -1; declRoute = null;
  setStatus(stepText(), false, 'No. ' + pad(puz.id));
  renderTape(); drawSelection();
}
function renderCard() {
  if (!puz) return;
  if (workPlay) { renderWorkCard(); return; }
  const p = puz, r = book[p.id];
  $('pcard').innerHTML = '<div class="ph"><span class="lbl">No. ' + pad(p.id) + '</span>' + stars(p.tier) + '</div><div class="pb">'
    + (p.name ? '<div class="pname">' + p.name + '</div>' : '') + '<div class="goal">' + goalText(p) + '</div>'
    + '<div class="seals">' + (p.seals.length ? p.seals.map(s => sealChip(s)).join('') : '<span class="lbl">제약 없음</span>') + '</div>'
    + (r?.solved && p.key ? '<div class="key"><span class="lbl">핵심</span>' + esc(p.key) + '</div>' : '') // the idea, in words, only after it is found
    + (r?.solved ? '<div class="rw" data-reward></div>' : '')
    + '<div class="meta"><span class="lbl">' + TIERS[p.tier - 1].star + ' / ' + TIERS[p.tier - 1].cls + '</span><span class="lbl">시도 ' + (r?.tries ?? 0) + (r?.solved ? ' / 解' : '') + '</span></div></div>';
}
function renderTape() {
  const t = $('tape');
  if (!puz || !puz.seals.includes('宣')) { t.hidden = true; return; }
  t.hidden = false;
  t.innerHTML = '<button class="clr" id="tp-clr" title="지우기">⌫</button>' + Array.from({ length: puz.depth }, (_, i) => {
    const u = pz.declared[i];
    return '<div class="slot' + (i === pz.declared.length ? ' cur' : '') + '"><span class="lbl">선언 ' + (i + 1) + '</span><b>' + (u ? u.slice(0, 2) + '→' + u.slice(2, 4) + (u.includes('@') ? ' (' + u.split('@')[1] + ' 쿠션)' : '') : '-') + '</b></div>';
  }).join('') + '<button class="go" id="tp-go"' + (pz.declared.length < puz.depth ? ' disabled' : '') + '>실행 ▶</button>';
  $('tp-clr').onclick = () => { pz.declared.pop(); pz.from = -1; declRoute = null; renderTape(); drawSelection(); };
  $('tp-go').onclick = () => void runDeclared();
}
/**
 * The board the next declaration is made on: the real position with every move declared so far played out on paper
 * (the piece is taken to its declared square; what the collisions will do is not known while planning blind).
 */
/** The board a declaration is chosen on: each declared piece where the plan sends it, and also where it would really
 *  come to rest (a collision may stop it short or carry it on). The player may pick either; only the real one will
 *  be there when the plan runs, which is the point of declaring. Nothing of the real result is drawn. */
function declBoard() {
  const b = pos.board.slice();
  let real: Pos | null = pos;
  for (const u of pz.declared) {
    const d = parseDecl(u), pc = b[d.from] ?? real?.board[d.from] ?? null;
    if (pc) { b[d.from] = null; b[d.to] = pc; }
    const m: Move | null = real ? findMove(targetMoves(real, mode), u) ?? null : null;
    real = real && m ? targetStep(real, m, false, mode).pos : null;
  }
  if (real) real.board.forEach((x, q) => { if (x?.side === 'w' && !b[q]) b[q] = x; });
  return b;
}
function declareClick(sq: number, button: number) {
  if (!puz || busy) return;
  if (button === 2 || sq < 0) { if (declRoute) declRoute = null; else if (pz.from >= 0) pz.from = -1; else pz.declared.pop(); renderTape(); drawSelection(); return; }
  if (pz.declared.length >= puz.depth) return;
  if (declRoute) {
    const cur = declRoute.list[declRoute.i];
    const alt = declRoute.list.findIndex(r => r.via === sq); // a faint route's bend: take that route
    if (alt >= 0 && alt !== declRoute.i) { declRoute.i = alt; sound.chalk(90); drawSelection(); return; }
    if (sq === cur.to) { pz.declared.push(declStr(cur)); declRoute = null; pz.from = -1; sound.chalk(160); renderTape(); drawSelection(); return; }
    declRoute = null; drawSelection(); return;
  }
  const vb = declBoard(); // earlier declared pieces: where the plan sends them and where they would really stop
  if (pz.from < 0) { if (!vb[sq] || vb[sq]!.side !== 'w') { toast(pz.declared.length ? '백 기물을 고르세요. 앞서 선언한 기물은 그 수가 끝나고 멈출 칸에 있습니다' : '백 기물을 먼저 고르세요'); return; } pz.from = sq; sound.tick(); drawSelection(); return; }
  if (sq === pz.from) { pz.from = -1; drawSelection(); return; }
  if (vb[sq]?.side === 'w' && !declRoutes(pz.from, sq, vb[pz.from]!.kind).length) { pz.from = sq; sound.tick(); drawSelection(); return; } // another of my pieces: pick that one instead
  const list = declRoutes(pz.from, sq, vb[pz.from]!.kind);
  if (!list.length) { toast('이 기물은 그 칸으로 갈 수 없습니다'); return; }
  if (list.length > 1) { declRoute = { list, i: 0 }; sound.chalk(90); drawSelection(); if (!routesTaught) { routesTaught = true; toast('길이 여러 갈래입니다. 흐린 길의 꺾이는 칸을 누르거나 Tab, 휠로 고르고, 도착 칸을 한 번 더 누르면 선언합니다', 4600); } return; }
  pz.declared.push(declStr(list[0])); pz.from = -1; sound.chalk(160);
  renderTape(); drawSelection();
}
function cycleDecl(step: number) { if (!declRoute) return; declRoute.i = (declRoute.i + step + declRoute.list.length) % declRoute.list.length; sound.chalk(90); drawSelection(); }
async function runDeclared() {
  if (!puz || busy || pz.declared.length < puz.depth) return;
  busy = true; $('tape').hidden = true; stage.chalk.erase(220);
  for (let i = 0; i < pz.declared.length; i++) {
    const d = parseDecl(pz.declared[i]), ms = targetMoves(pos).filter(x => x.from === d.from && x.to === d.to && (!x.promo || x.promo === 'q'));
    // the declared route, exactly: a straight declaration never turns into a cushion shot, and a bend must be the declared one
    const m = ms.find(x => x.via === d.via);
    if (!m) { toast(['첫', '두', '세'][i] + ' 번째 수를 둘 수 없습니다. ' + pz.declared[i].slice(0, 2) + '에 움직일 수 있는 백 기물이 없거나 길이 막혔습니다', 3200); return failPuzzle(); }
    const done = await stepPuzzle(m);
    if (done) return;
  }
}
async function puzzleMove(m: Move) {
  busy = true; selected = -1; stage.chalk.erase(200); sound.chalk(180);
  const done = await stepPuzzle(m);
  if (!done) { busy = false; drawSelection(); }
}
/** Play one White move of the problem (and Black's defence). Returns true if the problem ended. */
async function stepPuzzle(m: Move): Promise<boolean> {
  const p = puz!, before = pos;
  moveNo++;
  const r = p.goal.type === 'mate' ? make(before, m, mode) : targetStep(before, m, false, mode);
  await stage.play(before, r.out, r.pos);
  pos = r.pos; pz.moves.push(uci(m)); pz.tally = addTally(pz.tally, r.out);
  record(before, r.out); witness(before, r.out, 'w');
  if (p.goal.type === 'mate') {
    if (mated(pos, mode)) { if (kingSq(pos, 'b') >= 0 && !workPlay) register('cliffmate', '문제'); await solvedPuzzle(); return true; }
    if (pz.moves.length >= p.depth) { await failPuzzle(); return true; }
    setStatus('흑이 막는 중입니다', false, 'No. ' + pad(p.id)); await wait(300);
    const b = defend(pos, mode);
    if (!b) { await failPuzzle(); return true; }
    const b0 = pos, rb = make(b0, b, mode);
    await stage.play(b0, rb.out, rb.pos); pos = rb.pos; record(b0, rb.out); witness(b0, rb.out, 'b');
    setStatus('마지막 수', true, 'No. ' + pad(p.id));
    return false;
  }
  if (achieved(pz.start, p.goal, pz.tally)) { await solvedPuzzle(); return true; }
  if (pz.moves.length >= p.depth) { await failPuzzle(); return true; }
  setStatus(stepText(), false, 'No. ' + pad(p.id));
  return false;
}
async function failPuzzle() {
  if (workPlay) return workFail();
  const p = puz!, r = rec(p.id); r.tries++; report(p.id, false);
  sound.fail();
  if (p.seals.includes('一')) {
    r.torn = today(); saveBook(book);
    sound.tear(); await stamp('破', '실패했습니다. 문제지가 찢어졌습니다. 내일 다시 열립니다', () => sound.stamp());
    if (puz === p) openBook(p.tier, p.id);
    return;
  }
  saveBook(book); renderCard();
  setStatus('실패했습니다. 다시 해 보세요', true, 'No. ' + pad(p.id));
  await wait(1100);
  if (puz === p && screen === 'puzzle') { resetPuzzle(); busy = false; }
}
async function solvedPuzzle() {
  if (workPlay) return workSolved();
  const p = puz!, r = rec(p.id); report(p.id, true);
  const firstTry = r.tries === 0 && !r.solved;
  r.tries++;
  await wait(500);
  if (puz !== p) return;
  if (!r.solved) {
    r.solved = Date.now(); r.first = firstTry; r.img = stage.snapshot(320, 200);
    purse.from(innerWidth / 2, innerHeight * .5); // out of the solved board
    wallet.add(PAY.problem(p.tier), '문제 ' + pad(p.id) + ' (★' + p.tier + ')');
    if (firstTry && p.tier >= 7) earn('oneshot');
    if (p.depth >= 3) earn('blind3');
    if (p.tier === 10) earn('star10');
  }
  saveBook(book); renderCard();
  if (tierSolved(5) >= tierNeed(5)) earn('star5');
  sound.win();
  register('solve1', '문제 ' + pad(p.id));
  if (p.tier >= 5) register('solve5', '문제 ' + pad(p.id));
  if (p.tier >= 10) register('solve10', '문제 ' + pad(p.id));
  await stamp('解', '', () => sound.stamp());
  if (puz !== p || screen !== 'puzzle') return;
  // the hundredth problem: the ending plays (once by itself; later from the credits)
  if (PUZZLES.every(q => book[q.id]?.solved) && store.get('v1:ending') !== '1') { await wait(1200); void playEnding(); return; }
  // the next problem only within this tier: a finished tier sends you back to the book to open the next one yourself
  const next = PUZZLES.find(q => q.id > p.id && q.tier === p.tier && !book[q.id]?.solved && !isTorn(q.id));
  const tierDone = PUZZLES.filter(q => q.tier === p.tier).every(q => book[q.id]?.solved);
  const mate = p.goal.type === 'mate';
  $('screen').className = 'dim';
  $('screen').innerHTML = '<div class="panel dlg result"><div class="ph"><span class="lbl">No. ' + pad(p.id) + ' / 解</span>' + stars(p.tier) + '</div><div class="pb">'
    + '<div class="big win">풀었다</div><p class="sub">' + goalText(p) + '</p>'
    + '<div class="detail" style="grid-template-columns:1fr;border:0;padding:0"><div class="facts">'
    + '<div><span class="lbl">' + (mate ? '첫 수 후보' : '탐색한 수순') + '</span><b id="sv-total" style="color:' + heatColor(heat(p)) + '">0</b></div>'
    + '<div><span class="lbl">' + (mate ? '강제 메이트' : '해답') + '</span><b id="sv-sol" style="color:' + heatColor(heat(p)) + '">0</b></div>'
    + '<div><span class="lbl">시도</span><b>' + r.tries + (firstTry ? ' / 一發' : '') + '</b></div></div>'
    + '<p class="sub" id="sv-rare" style="opacity:0">엔진이 ' + p.total.toLocaleString() + '가지 수순을 전부 계산했습니다. 그중 답은 ' + p.solutions + '가지입니다. ' + (p.total / p.solutions >= 100 ? '상위 ' + (100 * p.solutions / p.total).toFixed(p.total / p.solutions >= 10000 ? 3 : 2) + '%의 수를 찾았습니다.' : '맞는 수를 골라냈습니다.') + '</p></div>'
    + (tierDone ? '<p class="sub tierdone">' + TIERS[p.tier - 1].star + ' 단계를 모두 풀었습니다. 문제집에서 다음 단계를 열어 보세요.</p>' : '')
    + '<div class="idx">' + (next ? row('s-next', '01', '다음 문제', 'No. ' + pad(next.id), 'main') : '') + row('s-book', next ? '02' : '01', '문제집으로', '', next ? '' : 'main') + row('s-again', next ? '03' : '02', '다시 보기', '') + '</div></div></div>';
  openPanel($('screen').firstElementChild!); wireRows($('screen')); reveal($('screen'));
  scramble($('sv-total'), p.total.toLocaleString(), 1.1); scramble($('sv-sol'), String(p.solutions), .6);
  gsap.to('#sv-rare', { opacity: 1, delay: 1.2, duration: .4 });
  if (next) $('s-next').onclick = () => void openPuzzle(next);
  $('s-again').onclick = () => { clearScreen(); resetPuzzle(); busy = false; };
  $('s-book').onclick = () => openBook(p.tier, p.id);
}

let bookTier = 1, bookSel = 0;
function openBook(tier?: number, sel?: number) {
  stage.flickMode = false;
  screen = 'title'; puz = null; busy = false; titleToken++;
  $('hud').hidden = true; $('note').hidden = true; hudFor('title');
  stage.chalk.clearNow();
  if (tier) bookTier = tier; else { for (let t = 10; t >= 1; t--) if (tierOpen(t)) { bookTier = t; break; } }
  bookSel = sel ?? PUZZLES.find(p => p.tier === bookTier && !book[p.id]?.solved)?.id ?? PUZZLES.find(p => p.tier === bookTier)!.id;
  renderBook(true);
}
function renderBook(anim = false) {
  stage.setLamp(TIERS[bookTier - 1].lamp); sound.setPitch(bookTier - 1);
  const total = solvedCount();
  const tiers = TIERS.map((T, i) => {
    const t = i + 1, open = tierOpen(t);
    const n = tierSolved(t);
    if (!open) return '<button class="tier locked" data-t="' + t + '" style="--tc:#3a3128"><span class="sw"></span><span class="nm">???<small>잠긴 단계</small></span><span class="pr"></span></button>';
    return '<button class="tier' + (t === bookTier ? ' sel' : '') + '" data-t="' + t + '" style="--tc:' + T.color + '"><span class="sw"></span><span class="nm">★' + t + ' ' + T.star + '<small>' + T.cls + '형 ' + T.k.toLocaleString() + 'K</small></span>'
      + '<span class="pr" title="' + n + '/' + PUZZLES.filter(p => p.tier === t).length + '">' + Array.from({ length: PUZZLES.filter(p => p.tier === t).length }, (_, i) => '<i class="' + (i < n ? 'on' : '') + '"></i>').join('') + '</span></button>';
  }).join('');
  const ps = PUZZLES.filter(p => p.tier === bookTier), open = tierOpen(bookTier);
  const cells = !open ? ps.map(() => '<div class="cell lockedq">?</div>').join('') : ps.map(p => {
    const r = book[p.id], torn = isTorn(p.id);
    return '<button class="cell' + (r?.solved ? ' done' : '') + (torn ? ' torn' : '') + (p.id === bookSel ? ' sel' : '') + (open ? '' : ' locked') + '" data-p="' + p.id + '"' + (r?.img ? ' style="background-image:url(' + r.img + ')"' : '') + '><span class="no">No. ' + pad(p.id) + '</span>'
      + '<span class="st">' + (r?.solved ? '<span class="seal" data-tip="풀었습니다">解</span>' : torn ? '<span class="seal" data-tip="오늘은 찢어졌습니다. 내일 다시 열립니다">破</span>' : '') + '</span></button>';
  }).join('');
  const sp = PUZZLES.find(p => p.id === bookSel)!, r = book[sp.id];
  const seals = sp.seals.length ? sp.seals.map(s => sealChip(s)).join('') : '<span class="lbl">제약 없음</span>';
  const introSeals = [...new Set(ps.flatMap(p => p.seals))];
  $('screen').className = 'dim left';
  $('screen').innerHTML = '<div class="panel shell"><div class="ph"><span class="lbl">당구 문제</span><span class="ph-r"><button class="btn sm" id="b-works" data-tip="플레이어가 지은 문제를 풀고, 직접 지어 올립니다">문제 공방</button><span class="lbl">' + total + ' / ' + PUZZLES.length + ' 풀이</span></span></div><div class="pb">'
    + '<div class="tiers">' + tiers + '</div><div class="grid">'
    + (open ? '<div style="display:flex;justify-content:space-between;align-items:end;gap:20px"><div><h2>' + TIERS[bookTier - 1].star + '</h2><div style="margin-top:6px">' + stars(bookTier) + '</div></div>'
      + '<div class="sealkey">' + (introSeals.length ? introSeals.map(s => '<span class="seal">' + s + '</span><span>' + SEAL_TEXT[s] + '</span>').join('') : '<span></span><span>조준 판서가 결과를 전부 보여 준다</span>') + '</div></div>'
      : '<div><h2>잠긴 단계</h2><p class="sub">앞 단계에서 ' + tierNeed(bookTier - 1) + '문제를 풀면 열립니다.</p></div>')
    + '<div class="cells">' + cells + '</div>'
    + (!open ? '' : '<div class="detail"><div><span class="lbl">No. ' + pad(sp.id) + '' + '</span>' + (sp.name ? '<div class="pname top">' + sp.name + '</div>' : '') + '<div class="goal sub">' + goalText(sp) + '</div><div class="seals">' + seals + '</div>'
    + '<div class="facts"><div><span class="lbl">' + (sp.goal.type === 'mate' ? '첫 수 후보' : '가능한 수순') + '</span><b style="color:' + heatColor(heat(sp)) + '">' + sp.total.toLocaleString() + '</b></div><div><span class="lbl">' + (sp.goal.type === 'mate' ? '강제 메이트' : '해답') + '</span><b style="color:' + heatColor(heat(sp)) + '">' + (r?.solved ? sp.solutions : '?') + '</b></div><div><span class="lbl">시도</span><b>' + (r?.tries ?? 0) + '</b></div><div><span class="lbl">난도</span><b>' + sp.score.toFixed(1) + '</b></div></div></div>'
    + '<div class="go" style="display:flex;flex-direction:column;gap:8px"><button class="btn main" id="b-go"' + (open && !isTorn(sp.id) ? '' : ' disabled') + '>' + (isTorn(sp.id) ? '내일 다시' : r?.solved ? '다시 풀기' : '풀기') + ' <span class="k">ENTER</span></button><button class="btn" id="b-back">돌아가기 <span class="k">ESC</span></button></div></div>')
    + (open ? '' : '<div class="detail" style="grid-template-columns:1fr auto"><div></div><div class="go"><button class="btn" id="b-back">돌아가기 <span class="k">ESC</span></button></div></div>')
    + '</div></div></div>';
  // ★10: a living stain of ink in water behind its tab
  const t10 = document.querySelector<HTMLElement>('.tier[data-t="10"]');
  if (t10) { ink ??= new Ink(); ink.mount(t10); }
  if (anim) { openPanel($('screen').firstElementChild!); gsap.fromTo('.cell', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .25, stagger: .02, ease: 'expo.out', clearProps: 'transform' }); }
  document.querySelectorAll<HTMLButtonElement>('[data-t]').forEach(b => b.onclick = () => { bookTier = Number(b.dataset.t); bookSel = PUZZLES.find(p => p.tier === bookTier && !book[p.id]?.solved)?.id ?? PUZZLES.find(p => p.tier === bookTier)!.id; sound.tick(); renderBook(true); });
  document.querySelectorAll<HTMLButtonElement>('[data-p]').forEach(b => {
    b.onclick = () => { const id = Number(b.dataset.p); if (id === bookSel && tierOpen(bookTier)) void openPuzzle(PUZZLES.find(p => p.id === id)!); else { bookSel = id; sound.tick(); renderBook(); } };
    b.onpointerenter = () => sound.hover();
  });
  document.getElementById('b-go')?.addEventListener('click', () => void openPuzzle(sp));
  $('b-back').onclick = () => title(true);
  $('b-works').onclick = () => {
    if (!workshopOpen()) { sound.fail(); toast('문제 공방은 ★5 단계를 마치면 열립니다. 지금 ★5: ' + tierSolved(5) + ' / ' + tierNeed(5), 3600); return; }
    sound.tick(); workshop.open('read');
  };
}

// ── 현상 도감 ────────────────────────────────────────────────────────────
let codexGroup = -1, codexSel = '';
function openCodex() {
  stage.flickMode = false;
  screen = 'title'; titleToken++; $('hud').hidden = true; $('note').hidden = true;
  codexSel = codexSel || ENTRIES[0].id;
  renderCodex(true);
}
/** the codex's tabs: its groups, and the feats (업적) at the end */
function codexGroups() {
  return '<div class="groups"><button data-g="-1" class="' + (codexGroup === -1 ? 'on' : '') + '">전체</button>' + GROUPS.map((g, i) => '<button data-g="' + i + '" class="' + (i === codexGroup ? 'on' : '') + '">' + g + ' <span class="lbl">' + ENTRIES.filter(x => x.group === i && codex[x.id]).length + '/' + ENTRIES.filter(x => x.group === i).length + '</span></button>').join('')
    + '<button data-g="-2" class="feat-tab' + (codexGroup === -2 ? ' on' : '') + '">업적 <span class="lbl">' + feats.list().length + '/' + FEATS.length + '</span></button></div>';
}
/** 업적: every feat, its reward in 운동량, when it was earned; secret ones stay ??? until found. */
function renderFeats(anim: boolean) {
  const got = new Set(feats.list().map(f => f.id)), groups = [...new Set(FEATS.map(f => f.group))];
  $('screen').className = 'dim left';
  $('screen').innerHTML = '<div class="panel shell codex"><div class="ph"><span class="lbl">현상 도감 / 업적</span></div>' + codexGroups()
    + '<div class="pb feats-pb"><div class="feats">' + groups.map(g => '<section><h4>' + g + '</h4>' + FEATS.filter(f => f.group === g).map(f => {
      const has = got.has(f.id), hide = f.secret && !has, when = has ? new Date(feats.when(f.id)).toLocaleDateString('ko-KR') : ''
      return '<div class="feat' + (has ? ' got' : '') + '"><b>' + (hide ? '???' : f.name) + '</b><small>' + (hide ? '아직 아무도 모르는 일' : f.desc) + '</small><span class="rw">' + (f.reward ? '+' + f.reward + ' p' : '') + (when ? '<em>' + when + '</em>' : '') + '</span></div>'
    }).join('') + '</section>').join('') + '</div><div class="aside in-feats"><p>업적은 衝의 규칙으로 해낸 일들입니다. 저절로 채워지는 숫자는 없습니다. 하나마다 운동량이 따르고, 운동량으로 상점에서 기물과 보드를 삽니다.</p><button class="btn" id="cx-back">돌아가기 <span class="k">ESC</span></button></div></div></div>';
  if (anim) openPanel($('screen').firstElementChild!);
  document.querySelectorAll<HTMLButtonElement>('[data-g]').forEach(b => b.onclick = () => { codexGroup = Number(b.dataset.g); sound.tick(); renderCodex(true); });
  $('cx-back').onclick = () => title(true);
}
function renderCodex(anim = false) {
  if (codexGroup === -2) return renderFeats(anim);
  const found = Object.keys(codex).length;
  const list = ENTRIES.filter(e => codexGroup < 0 || e.group === codexGroup);
  const pips = (r: number) => '<span class="pips">' + [1, 2, 3, 4].map(i => '<i class="' + (i <= r ? 'on' : '') + '">◆</i>').join('') + '</span>';
  const plates = list.map(e => {
    const c = codex[e.id];
    return '<button class="plate' + (c ? '' : ' unk') + (e.id === codexSel ? ' sel' : '') + '" data-c="' + e.id + '"><div class="img"' + (c?.img ? ' style="background-image:url(' + c.img + ')"' : '') + '>' + (c ? '' : '?') + '</div>'
      + '<div class="cap2"><b>' + (c ? e.name : '미발견') + '</b><span class="lbl"><span>No. ' + pad(e.no) + '</span>' + pips(e.rarity) + '</span></div></button>';
  }).join('');
  const e = byId.get(codexSel)!, c = codex[e.id];
  const d = c ? new Date(c.t) : null, two = (n: number) => String(n).padStart(2, '0');
  const date = d ? d.getFullYear() + '.' + two(d.getMonth() + 1) + '.' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()) : '-';
  // picking an entry redraws the panel: keep the list where it was scrolled to (it used to jump back to the top)
  const scrolled = anim ? [] : [...document.querySelectorAll<HTMLElement>('#screen .plates, #screen .pb')].map(el => el.scrollTop);
  $('screen').className = 'dim left';
  $('screen').innerHTML = '<div class="panel shell"><div class="ph"><span class="lbl">현상 도감</span><span class="lbl">' + found + ' / ' + ENTRIES.length + ' 발견</span></div>'
    + codexGroups()
    + '<div class="pb"><div class="plates">' + plates + '</div><div class="aside"><div class="img"' + (c?.img ? ' style="background-image:url(' + c.img + ')"' : ' style="background:repeating-linear-gradient(45deg,rgba(236,230,214,.05) 0 1px,transparent 1px 8px),var(--ink2)"') + '></div><div class="in">'
    + '<span class="lbl">No. ' + pad(e.no) + ' / ' + GROUPS[e.group] + ' / ' + RARITY[e.rarity] + '</span><h3>' + (c ? e.name : '??? ') + '</h3>'
    + (c ? '<div class="f">' + e.formula + '</div><p>' + e.text + '</p>' : '<p>단서. ' + e.hint + '</p>')
    + '<div class="facts"><div><span class="lbl">첫 관측</span><b>' + date + '</b></div><div><span class="lbl">관측 횟수</span><b>' + (c?.n ?? 0) + '</b></div><div><span class="lbl">장소</span><b>' + (c?.where || '-') + '</b></div></div>'
    + '<div style="margin-top:16px"><span class="lbl">도감 완성도 ' + Math.round(100 * found / ENTRIES.length) + '%</span><div class="meter"><i style="width:' + (100 * found / ENTRIES.length) + '%"></i></div></div>'
    + '<div style="margin-top:16px"><button class="btn" id="cx-back">돌아가기 <span class="k">ESC</span></button></div></div></div></div></div>';
  document.querySelectorAll<HTMLElement>('#screen .plates, #screen .pb').forEach((el, i) => { if (scrolled[i]) el.scrollTop = scrolled[i]; });
  if (anim) { openPanel($('screen').firstElementChild!); gsap.fromTo('.plate', { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .25, stagger: .012, ease: 'expo.out', clearProps: 'transform' }); }
  document.querySelectorAll<HTMLButtonElement>('[data-g]').forEach(b => b.onclick = () => { codexGroup = Number(b.dataset.g); sound.tick(); renderCodex(true); });
  document.querySelectorAll<HTMLButtonElement>('[data-c]').forEach(b => { b.onclick = () => { codexSel = b.dataset.c!; sound.tick(); renderCodex(); }; b.onpointerenter = () => sound.hover(); });
  $('cx-back').onclick = () => title(true);
}

// ── 진열실: the shop and 꾸미기 are one room with two doors ─────────────────────
// The live board is the display stage: whatever is picked is tried on there at once (a set arrives with the trial
// look's entrance, tiles and frames play their own arrival, an effect is played on the spot). The panel is a drawer of
// specimens: a thumbnail well per product, framed by its tier, and one brass plate for the picked thing. The only
// money on screen is the purse (coins.ts), shown here and when a reward flies in.
const look: Look = (() => { try { return migrateLook({ ...DEFAULT_LOOK, ...JSON.parse(store.get('v1:look') || '{}') }) as Look; } catch { return { ...DEFAULT_LOOK }; } })();
let lookPart: Part = 'wp';
type Preset = { name: string; look: Look };
const presets = (): Preset[] => { try { return JSON.parse(store.get('v1:presets') || '[]'); } catch { return []; } };
const savePresets = (list: Preset[]) => store.set('v1:presets', JSON.stringify(list));
const esc = (t: string) => t.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
/** the white pieces' colour (the record player's case shares it): the custom one, else the set's ivory white */
const lookWhite = () => look.custom?.wp?.color ?? '#efe9dc';
/** the position on the board while the room is open (the full set), else the title's or the game's */
let galPos: Pos | null = null;
const shown = () => galPos ?? (screen === 'title' ? fromFen(DEMO) : pos);
stage.onRebuilt = () => { stage.sync(shown(), false); void stage.dropIn(60); };
function applyLook(next: Look) {
  const slots = { frame: look.frame, enter: look.enter, hit: look.hit, fall: look.fall };
  const copy = JSON.parse(JSON.stringify(next)) as Look;
  Object.assign(look, slots, copy); if (!copy.custom) look.custom = undefined;
  store.set('v1:look', JSON.stringify(look));
  stage.sync(shown()); stage.setLook(look, !!galPos); stage.flickMode = false;
  deck?.tint(lookWhite());
}
// what you own: the free things, and what was bought (v1.7 purchases read as the v1.8 products they became; the
// list as it was is kept once under v1:owned17)
const FREE = CATALOG.filter(i => !i.price).map(i => i.id);
const owned = (): Set<string> => { let ids: string[] = []; try { ids = JSON.parse(store.get('v1:owned') || '[]'); } catch { /* none */ } return new Set([...FREE, ...migrateOwned(ids)]); };
if (store.get('v1:owned') && !store.get('v1:owned17')) store.set('v1:owned17', store.get('v1:owned')!);
const saveOwned = (s: Set<string>) => store.set('v1:owned', JSON.stringify([...s].filter(id => itemById(id)?.price)));
const TIER_CLS: Record<Item['tier'], string> = { 일반: 'c', 희귀: 'a', 전설: 's' };
const THUMB = import.meta.env.BASE_URL + 'shop/';
const thumb = (id: string) => '<img src="' + THUMB + id + '.webp" alt="" loading="lazy" draggable="false" onerror="this.remove()">';
const coin = (n: number) => '<span class="gp">' + COIN_SVG(13) + n.toLocaleString() + '</span>';

type GalTab = 'bundle' | 'pieces' | 'board' | 'frame' | 'fx';
const TABS: [GalTab, string][] = [['pieces', '기물'], ['board', '타일'], ['frame', '프레임'], ['fx', '이펙트'], ['bundle', '컬렉션']];
let galTab: GalTab = 'pieces', fxSlot: 'enter' | 'hit' | 'fall' = 'enter', galPick = '', galMode: 'shop' | 'look' = 'shop';
/** the look on the board while browsing (what you wear is `look`; leaving puts it back) */
let trial: Look | null = null;
let demoT = 0;
const wearing = (i: Item) => (look as unknown as Record<string, string | undefined>)[i.slot] === i.style || (look[i.slot as keyof Look] === undefined && !i.price && i.tier === '일반');
const bundleOwned = (b: Bundle, mine: Set<string>) => b.items.every(id => mine.has(id));

function openShop() { openGallery('shop'); }
function openLook() { openGallery('look'); }
function openGallery(mode: 'shop' | 'look') {
  const first = !galPos;
  galMode = mode; galPick = '';
  if (first) {
    trial = JSON.parse(JSON.stringify(look)) as Look;
    galPos = fromFen(START);
    stage.flickMode = false; stage.aimX = innerWidth > innerHeight * 1.1 ? -2.6 : 0;
    stage.sync(galPos); stage.shopWalls(true); void stage.dropIn(60);
    document.body.classList.add('gallery');
  }
  renderGallery(first);
}
function closeGallery() {
  clearTimeout(demoT);
  if (stage.wallsUp) void stage.toggleWalls(false);
  stage.shopWalls(false);
  galPos = null; galPick = ''; trial = null;
  document.body.classList.remove('gallery');
  if (JSON.stringify(stage.lookNow) !== JSON.stringify(look)) stage.setLook(look, false);
  stage.aimX = innerWidth > innerHeight * 1.1 ? 2.4 : 0; showTitleMenu(true); stage.flickMode = true;
  stage.sync(fromFen(DEMO)); void stage.dropIn(120);
}
/** Try a product (or a whole collection) on the board and play what it does. */
function tryOn(ids: string[], replay = false) {
  if (!trial) return;
  const next = JSON.parse(JSON.stringify(trial)) as Look;
  for (const id of ids) { const i = itemById(id); if (i) (next as unknown as Record<string, string>)[i.slot] = i.style; }
  const changed = JSON.stringify(next) !== JSON.stringify(trial);
  trial = next;
  if (changed) stage.setLook(trial, true);
  const solo = ids.length === 1 ? itemById(ids[0]) : undefined;
  clearTimeout(demoT);
  // what the product does, shown where it happens
  const play = () => {
    const slot = solo?.slot;
    if (slot === 'hit') stage.demoHit(27 + (Math.random() < .5 ? 1 : 8));
    else if (slot === 'fall') { if (stage.demoFall()) demoT = window.setTimeout(() => { if (galPos) { stage.sync(galPos, false); void stage.dropIn(0); } }, 2600); }
    else if (slot === 'enter' || (!changed && slot === 'pieces') || (!solo && !changed)) stage.demoEnter();
    else if (!solo) demoT = window.setTimeout(() => stage.demoHit(28), 1400);
    else if (replay && (slot === 'board' || slot === 'frame')) { stage.setLook({ ...trial!, [slot]: slot === 'board' ? 'marble' : 'abg' } as Look, false); stage.setLook(trial!, true); }
  };
  if (replay || !changed || !solo || solo.slot === 'enter' || solo.slot === 'hit' || solo.slot === 'fall') play();
}
function wear(i: Item) {
  (look as unknown as Record<string, string>)[i.slot] = i.style;
  if (trial) (trial as unknown as Record<string, string>)[i.slot] = i.style;
  store.set('v1:look', JSON.stringify(look)); sound.tick();
}
function card(i: Item, mine: Set<string>) {
  const have = mine.has(i.id), on = wearing(i);
  return '<button class="gw t-' + TIER_CLS[i.tier] + (have ? '' : ' locked') + (on ? ' on' : '') + (galPick === i.id ? ' pick' : '') + '" data-item="' + i.id + '" aria-label="' + esc(i.name) + '">'
    + '<span class="well">' + thumb(i.id) + '</span><b>' + esc(i.name) + '</b>'
    + (have ? '' : '<small>' + coin(i.price) + '</small>') + '</button>';
}
function bundleCard(b: Bundle, mine: Set<string>) {
  const all = bundleOwned(b, mine), price = bundlePrice(b, mine);
  return '<button class="gb' + (galPick === b.id ? ' pick' : '') + (all ? ' owned' : '') + '" data-bundle="' + b.id + '">'
    + '<span class="well wide">' + thumb(b.id) + '</span>'
    + '<span class="gb-t"><b>' + esc(b.name) + '</b><span class="strip">' + b.items.map(id => '<i class="' + (mine.has(id) ? 'have' : '') + '">' + thumb(id) + '</i>').join('') + '</span>'
    + (all ? '' : '<small>' + coin(price) + '</small>') + '</span></button>';
}
function plate(mine: Set<string>) {
  const b = BUNDLES.find(x => x.id === galPick), i = itemById(galPick);
  if (b) {
    const all = bundleOwned(b, mine), price = bundlePrice(b, mine), full = b.items.reduce((a, id) => a + itemById(id)!.price, 0);
    return '<div class="plate t-s"><div class="pl-h"><b>' + esc(b.name) + '</b><span class="tier">컬렉션</span></div><p>' + esc(b.line) + '</p>'
      + '<p class="pl-list">' + b.items.map(id => { const x = itemById(id)!; return '<span class="' + (mine.has(id) ? 'have' : '') + '">' + SLOT_NAME[x.slot] + ' ' + esc(x.name) + '</span>'; }).join('') + '</p>'
      + '<div class="pl-a"><button class="btn sm" id="g-again">다시 보기</button>'
      + (all ? (galMode === 'shop' ? '<button class="btn sm" disabled>보유</button>' : '<button class="btn sm main" id="g-wear">모두 착용</button>') : '<button class="btn main buy" id="g-buy"' + (wallet.balance < price ? ' disabled' : '') + '>' + (price < full ? '<s>' + full.toLocaleString() + '</s>' : '') + coin(price) + ' 사기</button>') + '</div></div>';
  }
  if (!i) return '<div class="plate empty"><p>' + (galMode === 'shop' ? '고른 물건은 판 위에 바로 놓입니다.' : '가진 물건을 누르면 바로 착용합니다.') + '</p></div>';
  const sell = galMode === 'shop';
  const have = mine.has(i.id), on = wearing(i);
  return '<div class="plate t-' + TIER_CLS[i.tier] + '"><div class="pl-h"><b>' + esc(i.name) + '</b><span class="tier">' + i.tier + '</span></div><p>' + esc(i.line) + '</p>'
    + (i.set ? '<p class="pl-set">' + esc(BUNDLES.find(x => x.id === i.set)!.name) + ' 컬렉션</p>' : '')
    + '<div class="pl-a"><button class="btn sm" id="g-again">다시 보기</button>'
    + (have ? (on ? '<button class="btn sm" disabled>착용 중</button>' : sell ? '<button class="btn sm" disabled>보유</button>' : '<button class="btn sm main" id="g-wear">착용</button>')
      : '<button class="btn main buy" id="g-buy"' + (wallet.balance < i.price ? ' disabled' : '') + '>' + coin(i.price) + ' 사기</button>') + '</div></div>';
}
function renderGallery(first = false) {
  const mine = owned();
  const shopMode = galMode === 'shop';
  // the shop sells everything (what you have shows as yours); 꾸미기 is your own wardrobe, nothing else in it
  let items = galTab === 'bundle' ? [] : CATALOG.filter(i => (galTab === 'fx' ? i.slot === fxSlot : i.slot === galTab));
  if (!shopMode) items = items.filter(i => mine.has(i.id));
  const bundles = shopMode ? BUNDLES : BUNDLES.filter(b => bundleOwned(b, mine));
  const none = '<div class="g-none"><p>' + (galTab === 'bundle' ? '모두 갖춘 컬렉션이 아직 없습니다.' : '아직 가진 물건이 없습니다.') + '</p><button class="btn sm" id="g-toshop">상점으로</button></div>';
  const grid = galTab === 'bundle' ? (bundles.length ? '<div class="g-bundles">' + bundles.map(b => bundleCard(b, mine)).join('') + '</div>' : none)
    : items.length ? '<div class="g-grid">' + items.map(i => card(i, mine)).join('') + '</div>' : none;
  const sc = $('screen').querySelector('.g-body')?.scrollTop ?? 0;
  $('screen').className = 'side';
  $('screen').innerHTML = '<div class="lookwrap gal' + (shopMode ? ' g-shop' : ' g-look') + '"><div class="panel set galp"><div class="ph g-doors">'
    + '<h2 class="g-name">' + (shopMode ? '상점' : '꾸미기') + '</h2>'
    + '<button class="g-walls' + (stage.wallsUp ? ' up' : '') + '" id="g-walls" data-tip="성벽 ' + (stage.wallsUp ? '내리기' : '올리기') + '" aria-label="성벽 ' + (stage.wallsUp ? '내리기' : '올리기') + '"><svg viewBox="0 0 20 20" width="18" height="18"><path d="M3 17V8h3v2h2V8h4v2h2V8h3v9z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg></button></div>'
    + '<div class="g-tabs">' + TABS.map(([t, n]) => '<button data-tab="' + t + '" class="' + (t === galTab ? 'on' : '') + '">' + n + '</button>').join('') + '</div>'
    + (galTab === 'fx' ? '<div class="g-sub">' + (['enter', 'hit', 'fall'] as const).map(s => '<button data-fx="' + s + '" class="' + (s === fxSlot ? 'on' : '') + '">' + SLOT_NAME[s] + '</button>').join('') + '</div>' : '')
    + '<div class="g-body">' + grid + '</div>' + plate(mine)
    + '<div class="acts"><button class="btn" id="g-out">돌아가기 <span class="k">Esc</span></button></div></div>'
    + (shopMode ? '' : detailDrawer()) + '</div>';
  if (first) openPanel($('screen').firstElementChild!);
  const body = $('screen').querySelector('.g-body'); if (body) body.scrollTop = sc;
  document.getElementById('g-toshop')?.addEventListener('click', () => { galMode = 'shop'; galPick = ''; sound.tick(); renderGallery(); });
  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b => b.onclick = () => { galTab = b.dataset.tab as GalTab; sound.tick(); renderGallery(); });
  document.querySelectorAll<HTMLButtonElement>('[data-fx]').forEach(b => b.onclick = () => { fxSlot = b.dataset.fx as 'enter' | 'hit' | 'fall'; sound.tick(); renderGallery(); });
  document.querySelectorAll<HTMLButtonElement>('.gw').forEach(el => { el.onpointerenter = () => sound.hover(); el.onclick = () => {
    const i = itemById(el.dataset.item!)!; galPick = i.id; sound.tick();
    tryOn([i.id]); if (!shopMode && mine.has(i.id) && !wearing(i)) wear(i);
    renderGallery();
  }; });
  document.querySelectorAll<HTMLButtonElement>('.gb').forEach(el => { el.onpointerenter = () => sound.hover(); el.onclick = () => { const b = BUNDLES.find(x => x.id === el.dataset.bundle)!; galPick = b.id; sound.tick(); tryOn(b.items); renderGallery(); }; });
  $('g-walls').onclick = async () => { const up = !stage.wallsUp; sound.tick(); const p = stage.toggleWalls(up); renderGallery(); await p; renderGallery(); };
  document.getElementById('g-again')?.addEventListener('click', () => { const b = BUNDLES.find(x => x.id === galPick); tryOn(b ? b.items : [galPick], true); });
  document.getElementById('g-wear')?.addEventListener('click', () => {
    const b = BUNDLES.find(x => x.id === galPick); for (const id of b ? b.items : [galPick]) wear(itemById(id)!);
    toast('착용했습니다'); renderGallery();
  });
  document.getElementById('g-buy')?.addEventListener('click', () => {
    const b = BUNDLES.find(x => x.id === galPick), i = itemById(galPick);
    const price = b ? bundlePrice(b, mine) : i!.price, name = b ? b.name + ' 컬렉션' : i!.name;
    if (!wallet.spend(price, '상점 ' + name)) { sound.fail(); toast('운동량이 모자랍니다'); return; }
    for (const id of b ? b.items : [galPick]) { mine.add(id); wear(itemById(id)!); }
    saveOwned(mine); sound.mint(3); toast(name + '을(를) 샀습니다', 2600);
    if ([...mine].filter(id => itemById(id)?.price).length >= 5) earn('collector');
    renderGallery();
  });
  $('g-out').onclick = () => closeGallery();
  if (!shopMode) wireDrawer();
}
/** 꾸미기's second layer: the table, coordinates, the free editor per part and presets (folded by default). */
function detailDrawer() {
  const open = store.get('v1:lookdetail') === '1';
  const spec = stage.partSpec(lookPart), edited = !!look.custom?.[lookPart];
  const knob = (k: 'rough' | 'metal' | 'glass' | 'coat', label: string) => '<div class="cp-row mk" data-k="' + k + '"><span class="cp-l">' + label + '</span><button class="cp-step" data-d="-1" aria-label="' + label + ' 줄이기">−</button><input type="range" min="0" max="100" value="' + Math.round(spec[k] * 100) + '"><button class="cp-step" data-d="1" aria-label="' + label + ' 늘리기">+</button><output>' + Math.round(spec[k] * 100) + '</output></div>';
  const mine = presets();
  return '<div class="panel set lookd' + (open ? ' open' : '') + '"><button class="ph lk-toggle" id="lk-toggle" aria-expanded="' + open + '"><span class="lbl">테이블, 세부 조정, 프리셋</span><i class="chev"></i></button>'
    + (open ? '<div class="pb">'
    + '<div class="lk-sec first"><div class="line"><span class="lbl">테이블</span><div class="seg">' + Object.entries(NAMES.table).map(([v, t]) => '<button data-table="' + v + '" class="' + (look.table === v ? 'on' : '') + '">' + t + '</button>').join('') + '</div></div>'
    + '<div class="line"><span class="lbl">좌표</span><div class="seg">' + [[1, '보이기'], [0, '숨기기']].map(([v, t]) => '<button data-coords="' + v + '" class="' + (Number(settings.coords) === v ? 'on' : '') + '">' + t + '</button>').join('') + '</div></div></div>'
    + '<div class="lk-sec"><span class="lbl">부위</span><div class="seg parts">' + (Object.keys(PART_NAMES) as Part[]).map(p => '<button data-part="' + p + '" class="' + (p === lookPart ? 'on' : '') + (look.custom?.[p] ? ' ed' : '') + '">' + PART_NAMES[p] + '</button>').join('') + '</div>'
    + '<div id="lk-picker"></div>'
    + '<div class="mats">' + knob('rough', '거칠기') + knob('metal', '금속') + knob('glass', '유리') + knob('coat', '코팅') + '</div>'
    + '<div class="lk-acts"><button class="btn sm" id="lk-reset"' + (edited ? '' : ' disabled') + '>이 부분 원래대로</button><button class="btn sm" id="lk-resetall"' + (look.custom && Object.keys(look.custom).length ? '' : ' disabled') + '>세부 조정 모두 지우기</button></div></div>'
    + '<div class="lk-sec"><span class="lbl">프리셋</span><div class="presets">'
    + FACTORY.map((p, i) => '<button class="chip" data-fac="' + i + '">' + esc(p.name) + '</button>').join('')
    + mine.map((p, i) => '<span class="chip mine"><button data-pre="' + i + '">' + esc(p.name) + '</button><button class="x" data-del="' + i + '" aria-label="' + esc(p.name) + ' 지우기">×</button></span>').join('')
    + '</div><div class="psave"><input id="lk-name" maxlength="16" placeholder="지금 모습에 이름 붙이기"><button class="btn sm" id="lk-save">저장</button></div></div>'
    + '</div>' : '') + '</div>';
}
function wireDrawer() {
  const open = store.get('v1:lookdetail') === '1';
  const rerender = () => { const sc = $('screen').querySelector('.lookd .pb')?.scrollTop ?? 0; renderGallery(); const pb = $('screen').querySelector('.lookd .pb'); if (pb) pb.scrollTop = sc; };
  // a preset or the editor works on what you wear: the trial look follows it
  const worn = () => { trial = JSON.parse(JSON.stringify(look)) as Look; };
  $('lk-toggle').onclick = () => { store.set('v1:lookdetail', open ? '0' : '1'); sound.tick(); rerender(); };
  if (!open) return;
  document.querySelectorAll<HTMLButtonElement>('[data-coords]').forEach(b => b.onclick = () => { settings.coords = b.dataset.coords === '1'; saveSettings(settings); stage.showCoords(settings.coords); sound.tick(); rerender(); });
  document.querySelectorAll<HTMLButtonElement>('[data-table]').forEach(b => b.onclick = () => { look.table = b.dataset.table as Look['table']; applyLook(look); worn(); sound.tick(); rerender(); });
  document.querySelectorAll<HTMLButtonElement>('[data-part]').forEach(b => b.onclick = () => { lookPart = b.dataset.part as Part; sound.tick(); rerender(); });
  // every edit writes the part's spec and retunes the live materials (no rebuild while dragging)
  const cur: MatSpec = { ...stage.partSpec(lookPart) };
  let saveT = 0;
  const commit = () => {
    look.custom = { ...(look.custom ?? {}), [lookPart]: { ...cur } }; worn();
    if (stage.tune(lookPart, { ...cur }, look)) stage.sync(shown(), false);
    clearTimeout(saveT); saveT = window.setTimeout(() => store.set('v1:look', JSON.stringify(look)), 250);
    document.querySelector('[data-part="' + lookPart + '"]')?.classList.add('ed');
    ($('lk-reset') as HTMLButtonElement).disabled = false; ($('lk-resetall') as HTMLButtonElement).disabled = false;
  };
  colorPicker($('lk-picker'), cur.color, cur.alpha, (hex, alpha) => { cur.color = hex; cur.alpha = alpha; commit(); });
  document.querySelectorAll<HTMLElement>('.mats .mk').forEach(row => {
    const k = row.dataset.k as 'rough' | 'metal' | 'glass' | 'coat', range = row.querySelector('input')!, out = row.querySelector('output')!;
    const set = (v: number) => { v = Math.max(0, Math.min(100, Math.round(v))); range.value = String(v); out.textContent = String(v); cur[k] = v / 100; commit(); };
    range.oninput = () => set(+range.value);
    row.querySelectorAll<HTMLButtonElement>('.cp-step').forEach(b => b.onclick = () => set(+range.value + +b.dataset.d! * 5));
  });
  $('lk-reset').onclick = () => { if (look.custom) delete look.custom[lookPart]; applyLook(look); worn(); sound.tick(); rerender(); };
  $('lk-resetall').onclick = () => { look.custom = undefined; applyLook(look); worn(); sound.tick(); rerender(); };
  const usable = (l: Look) => { const mine = owned(); return (['pieces', 'board', 'frame', 'enter', 'hit', 'fall'] as const).every(s => { const v = (l as unknown as Record<string, string | undefined>)[s]; const it = v ? itemFor(s, v) : undefined; return !it || mine.has(it.id); }); };
  const usePreset = (l: Look) => { if (!usable(l)) { sound.fail(); toast('이 프리셋에는 아직 가지지 않은 물건이 있습니다'); return; } applyLook(l); worn(); sound.tick(); rerender(); };
  document.querySelectorAll<HTMLButtonElement>('[data-fac]').forEach(b => b.onclick = () => usePreset(FACTORY[+b.dataset.fac!].look));
  document.querySelectorAll<HTMLButtonElement>('[data-pre]').forEach(b => b.onclick = () => usePreset(presets()[+b.dataset.pre!].look));
  document.querySelectorAll<HTMLButtonElement>('[data-del]').forEach(b => b.onclick = () => { const l = presets(); l.splice(+b.dataset.del!, 1); savePresets(l); sound.tick(); rerender(); });
  const save = () => {
    const name = ($('lk-name') as HTMLInputElement).value.trim() || '프리셋 ' + (presets().length + 1);
    const l = presets().filter(p => p.name !== name); l.push({ name, look: JSON.parse(JSON.stringify(look)) }); savePresets(l.slice(-12));
    toast('「' + name + '」을 저장했습니다'); sound.stamp(); rerender();
  };
  $('lk-save').onclick = save;
  ($('lk-name') as HTMLInputElement).onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') save(); };
}

/// ── online: not one window but the way to the stage. The jazz club seen from the tables; your card, one big
// button and the leaderboard; while the queue runs the camera looks round the room and the set is laid out piece by piece.
let netOff: (() => void) | null = null;
// one time control for everyone: 衝 moves are animated, so very short clocks don't fit, and one queue pairs faster
const rankedTc = '5+3';
const QUEUE_WHY: Record<string, string> = { login: '랭킹전은 로그인(Google 또는 손님) 후에 할 수 있습니다', tc: '알 수 없는 시간 규정입니다', twice: '같은 계정이 이미 다른 창에서 찾는 중입니다', server: '서버가 대국을 만들지 못했습니다. 다시 시도해 주세요' };
const fmtWait = (ms: number) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
/** Ranks are named after the club's own ladder: from backstage to the headline act. */
const RANKS: [number, string][] = [[0, '무대 뒤'], [1200, '첫 무대'], [1400, '단골 연주자'], [1600, '세션 리더'], [1800, '헤드라이너']];
const rankOf = (r: number) => { let i = 0; RANKS.forEach(([min], k) => { if (r >= min) i = k; }); return i; };
const rankName = (r: number) => RANKS[rankOf(r)][1];
/** Where a rating sits inside its rank (0..1), for the result bar. */
const rankFrac = (r: number) => { const i = rankOf(r), lo = RANKS[i][0] || 1000, hi = RANKS[i + 1]?.[0] ?? 2000; return Math.max(0, Math.min(1, (r - lo) / (hi - lo))); };
/** The last five ranked results on this device (w / l / d), newest last. */
const recent = (): string[] => { try { return JSON.parse(store.get('v1:recent') || '[]'); } catch { return []; } };
const pushRecent = (r: string) => store.set('v1:recent', JSON.stringify([...recent(), r].slice(-5)));
const dots = () => { const r = recent(); return '<span class="recent">' + Array.from({ length: 5 }, (_, i) => { const x = r[r.length - 5 + i]; return '<i class="' + (x ?? '') + '" data-tip="' + (x === 'w' ? '승' : x === 'l' ? '패' : x === 'd' ? '무' : '아직 없음') + '"></i>'; }).join('') + '</span>'; };
let lobbyToken = 0;
function openOnline() {
  screen = 'title';
  const token = ++lobbyToken, alive = () => token === lobbyToken && !!document.getElementById('lobby');
  stage.flickMode = false; stage.camLocked = true; stage.clearStrobe(); stage.chalk.clearNow();
  $('hud').hidden = true; $('note').hidden = true;
  // the stage: the club, an empty board, the camera among the tables
  const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';
  void goWorld('club', false).then(() => {
    if (!alive()) return;
    stage.worldVariant('club', 0); // the curtain is down while we wait
    stage.homeYaw = 0; stage.sync(fromFen(EMPTY)); stage.aimX = 0; stage.aimZ = -1.2;
    gsap.to(stage, { pitch: .2, dist: 30, yaw: 0, duration: 2.4, ease: 'power2.inOut' });
  });
  $('screen').className = 'lobby';
  $('screen').innerHTML = '<div id="lobby">'
    + '<div class="lb-me" id="lb-me"></div>'
    + '<button class="btn lb-back" id="n-back">돌아가기 <span class="k">Esc</span></button>'
    + '<div class="lb-top" id="lb-top"><button class="lb-th" id="lb-th"><b>순위표</b><span id="lb-mine"></span><i class="chev">▾</i></button><ol id="lb" hidden><li class="muted">불러오는 중입니다</li></ol></div>'
    + '<div class="lb-go" id="lb-go"></div>'
    + '<div class="lb-net" id="lb-net"></div>'
    + '</div>';
  gsap.fromTo('#lobby > *', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .7, stagger: .08, delay: .5, ease: 'power3.out' });
  // my card: name, a big rating, the rank's name, the last five results
  const meView = (p: Profile | null) => {
    const el = document.getElementById('lb-me'); if (!el) return;
    if (!p) {
      const st = netState(), you = st.s === 'online' && st.you.uid ? st.you : null;
      el.innerHTML = '<span class="lbl">손님 / 이 기기에만 남습니다</span><b class="lb-name">' + esc(you?.name ?? '손님') + '</b>'
        + (you ? '<div class="lb-rating"><b>' + you.rating + '</b>' + (you.provisional ? '<i data-tip="열 판 남짓 두면 레이팅이 자리를 잡습니다">잠정</i>' : '') + '</div><div class="lb-rank">' + rankName(you.rating) + '<span>' + you.games + '판</span>' + dots() + '</div>' : '')
        + (accountsConfigured() ? '<p class="lb-small">로그인 없이 바로 둘 수 있습니다. 기록을 계정에 남기려면 Google로 로그인하세요.</p><div class="acts2"><button class="btn sm" id="a-google2">Google로 로그인</button></div>' : '<p class="lb-small">로그인 없이 바로 둘 수 있습니다.</p>');
      document.getElementById('a-google2')?.addEventListener('click', () => { sound.tick(); signInGoogle().then(rejoin, e => toast('로그인하지 못했습니다. ' + ((e as { code?: string }).code ?? String(e)))); });
      return;
    }
    el.innerHTML = '<span class="lbl">' + (p.guest ? '손님 계정 / 이 기기에만 남습니다' : 'Google 계정') + '</span>'
      + '<b class="lb-name">' + esc(p.name) + '</b>'
      + '<div class="lb-rating"><b>' + p.rating + '</b>' + (p.provisional ? '<i data-tip="열 판 남짓 두면 레이팅이 자리를 잡습니다">잠정</i>' : '') + '</div>'
      + '<div class="lb-rank">' + rankName(p.rating) + '<span>' + p.games + '판</span>' + dots() + '</div>'
      + '<details class="lb-acct"><summary>계정 관리</summary><div class="acts2"><input id="a-name" maxlength="16" placeholder="새 이름"><button class="btn sm" id="a-ren">이름 바꾸기</button>'
      + (p.guest ? '<button class="btn sm" id="a-google">Google로 저장</button>' : '') + '<button class="btn sm" id="a-out">로그아웃</button></div></details>';
    const fail = (e: unknown) => toast('처리하지 못했습니다. ' + ((e as { code?: string }).code ?? String(e)));
    document.getElementById('a-google')?.addEventListener('click', () => { sound.tick(); signInGoogle().then(rejoin, fail); });
    document.getElementById('a-out')?.addEventListener('click', () => { sound.tick(); accountSignOut().then(rejoin, fail); });
    const nameIn = document.getElementById('a-name') as HTMLInputElement | null;
    const doRename = () => { if (nameIn?.value.trim()) accountRename(nameIn.value).then(() => { toast('이름을 바꿨습니다. 다음 대국부터 보입니다'); void rejoin(); }, fail); };
    document.getElementById('a-ren')?.addEventListener('click', doRename);
    nameIn?.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') doRename(); });
  };
  const rejoin = async () => { await netDisconnect(); void netConnect(); };
  // the one big button: sign in, or go on stage; while searching it shrinks to a bar at the bottom
  const goView = () => {
    const el = document.getElementById('lb-go'); if (!el) return;
    const st = netState(), q = queueState(), p = account();
    const ready = st.s === 'online' && !!st.you.uid;
    const key = q.state + '|' + (q.state === 'searching' ? q.range : q.state === 'error' ? q.reason : '') + '|' + ready + '|' + st.s + '|' + !!p + '|' + (st.s === 'online' ? st.authError ?? '' : '');
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    el.classList.toggle('bar', q.state === 'searching');
    if (q.state === 'searching') {
      el.innerHTML = '<i class="dot wait"></i><b>상대를 찾는 중 <span id="rk-wait">' + fmtWait(serverNow() - q.since) + '</span></b><small>' + (q.range ? '레이팅 ±' + q.range + ' 안에서' : '레이팅 제한 없이') + (q.searching ? ' / 함께 찾는 사람 ' + q.searching + '명' : '') + '</small><button class="btn sm" id="rk-cancel">취소</button>';
      $('rk-cancel').onclick = () => { sound.tick(); unqueue(); };
      laySet(true); cradleOn(true);
    } else {
      cradleOn(false);
      el.innerHTML = (q.state === 'error' ? '<small class="err">' + (QUEUE_WHY[q.reason] ?? q.reason) + '</small>' : '')
        + (st.s === 'online' && p && !st.you.uid ? '<small class="err">서버가 로그인을 확인하지 못했습니다' + (st.authError ? ' (' + esc(st.authError.slice(0, 80)) + ')' : '') + '. 잠시 뒤 다시 연결합니다</small>' : '')
        + '<button class="btn main big" id="rk-go"' + (ready ? '' : ' disabled') + '>무대에 오르기</button><small>衝 규칙 / ' + rankedTc + ' 피셔 시계 / 첫 수는 25초 안에</small>';
      document.getElementById('rk-go')?.addEventListener('click', () => { sound.stamp(); queue(rankedTc); });
      laySet(false);
    }
  };
  // while waiting: the camera strolls among the tables and the set is laid out on the stage, one piece at a time
  let laying = 0;
  const laySet = (on: boolean) => {
    if (on && laying) return; // already laying out (the search window only widened)
    clearInterval(laying); laying = 0;
    if (!on) { gsap.to(stage, { yaw: 0, pitch: .2, dist: 30, duration: 2, ease: 'power2.inOut', overwrite: true }); return; }
    const full = fromFen(START), order = full.board.map((x, i) => (x ? i : -1)).filter(i => i >= 0).sort(() => Math.random() - .5);
    let p = fromFen(EMPTY), n = 0;
    laying = window.setInterval(() => {
      if (!alive() || queueState().state !== 'searching') { clearInterval(laying); return; }
      if (n >= order.length) { n = 0; p = fromFen(EMPTY); stage.sync(p); return; }
      const sq = order[n++], b = p.board.slice(); b[sq] = full.board[sq]; p = { ...p, board: b };
      stage.sync(p); sound.clack(.5, .2);
    }, 1400);
    const t0 = performance.now();
    const stroll = () => {
      if (!alive() || queueState().state !== 'searching') return;
      const t = (performance.now() - t0) / 1000;
      stage.yaw = Math.sin(t * .07) * .7; stage.pitch = .24 + Math.sin(t * .05) * .08; stage.dist = 30 + Math.sin(t * .04) * 4;
      requestAnimationFrame(stroll);
    };
    gsap.killTweensOf(stage); requestAnimationFrame(stroll);
  };
  // connection: one small dot; words only when something is wrong
  const netView = (st: NetState) => {
    const el = document.getElementById('lb-net'); if (!el) return;
    const dot = (c: string) => '<i class="dot ' + c + '"></i>';
    if (st.s === 'off') el.innerHTML = dot('off') + '<span>서버가 설정되지 않은 빌드입니다</span>';
    else if (st.s === 'waking') el.innerHTML = dot('wait') + '<span>서버를 깨우는 중입니다 ' + Math.round((performance.now() - st.since) / 1000) + '초. 처음에는 1분쯤 걸릴 수 있습니다</span>';
    else if (st.s === 'joining') el.innerHTML = dot('wait') + '<span>들어가는 중입니다</span>';
    else if (st.s === 'online') { el.innerHTML = '<span data-tip="서버에 연결되어 있습니다">' + dot('on') + '</span>'; if (!account()) meView(null); }
    else { el.innerHTML = dot('err') + '<span>연결하지 못했습니다</span><button class="btn sm" id="n-retry">다시 연결</button>'; $('n-retry').onclick = () => { sound.tick(); void rejoin(); }; }
    goView();
  };
  // leaderboard: a folded card that shows my place; opened, the top 30 with my row lit
  let rows: Awaited<ReturnType<typeof leaderboard>> = [];
  const markMine = (p: Profile | null) => {
    const m = document.getElementById('lb-mine'); if (!m) return;
    const i = p ? rows.findIndex(r => r.uid === p.uid) : -1;
    m.textContent = i >= 0 ? '내 순위 ' + (i + 1) + '위' : rows.length ? '상위 ' + rows.length + '명' : '';
    document.querySelectorAll('#lb li[data-uid]').forEach(li => li.classList.toggle('me', !!p && (li as HTMLElement).dataset.uid === p.uid));
  };
  // signed in here but the server sees a guest (the sign-in finished after the lobby was joined, or the server could
  // not read the token): join again with the token, quickly the first time, then at a calmer pace
  let lastRejoin = 0, rejoins = 0;
  const heal = (st: NetState) => {
    const p = account();
    if (st.s !== 'online' || !p || st.you.uid === p.uid || !alive()) return;
    const gap = rejoins === 0 ? 0 : st.authError ? 20_000 : 6_000;
    if (performance.now() - lastRejoin < gap) return;
    lastRejoin = performance.now(); rejoins++; void rejoin();
  };
  const netHeal = onNet(heal);
  netOff?.(); netOff = onNet(netView);
  const qOff = onQueue(goView);
  const acctOff = onAccount(p => {
    // a remembered sign-in can resolve after the lobby was joined as a guest: rejoin with the token
    const ns = netState(); if (p && ns.s === 'online' && ns.you.uid !== p.uid) void rejoin();
    meView(p); goView(); markMine(p);
  });
  void refreshProfile().catch(() => {});
  void leaderboard().then(r => {
    rows = r; const ol = document.getElementById('lb'); if (!ol) return;
    ol.innerHTML = rows.length ? rows.map((x, i) => '<li data-uid="' + esc(x.uid) + '"><span class="rk">' + (i + 1) + '</span><span class="nm">' + esc(x.name) + '<small>' + rankName(x.rating) + '</small></span><span class="rt">' + x.rating + (x.provisional ? '?' : '') + '</span><span class="wl">' + x.wins + '승 ' + x.losses + '패 ' + x.draws + '무</span></li>').join('') : '<li class="muted">아직 기록이 없습니다. 첫 이름을 올려 보세요.</li>';
    markMine(account());
  }, () => { const ol = document.getElementById('lb'); if (ol) ol.innerHTML = '<li class="muted">순위표를 불러오지 못했습니다.</li>'; });
  $('lb-th').onclick = () => { sound.tick(); const ol = $('lb'); ol.hidden = !ol.hidden; $('lb-top').classList.toggle('open', !ol.hidden); };
  const tick = window.setInterval(() => {
    if (!alive()) { clearInterval(tick); return; }
    if (netState().s === 'waking') netView(netState());
    heal(netState());
    const q = queueState(), w = document.getElementById('rk-wait'); if (q.state === 'searching' && w) w.textContent = fmtWait(serverNow() - q.since);
    if (q.state === 'searching') cradle?.update(q.range, q.searching ?? 0, q.since, q.botAt, serverNow());
  }, 500);
  void netConnect();
  const close = () => { acctOff(); qOff(); netHeal(); netOff?.(); netOff = null; clearInterval(laying); clearInterval(tick); lobbyToken++; if (!matchingNow) cradleOn(false); };
  onlineClose = close;
  $('n-back').onclick = () => { close(); unqueue(); void netDisconnect(); gsap.killTweensOf(stage); stage.resetCamera(); title(true); };
}
let onlineClose: (() => void) | null = null;
/** the waiting cradle (kept across the lobby closing so the match can play its last swing) */
let cradle: Cradle | null = null, matchingNow = false;
function cradleOn(on: boolean) {
  if (!on) { cradle?.destroy(); cradle = null; return; }
  if (cradle) return;
  cradle = new Cradle(v => sound.clack(v, .25));
  document.body.append(cradle.el);
  gsap.fromTo(cradle.el, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: .8, ease: 'power3.out' });
}

/** Face to face: the light gathers on the stage and the two names meet from either side (about 1.5 s). */
function faceOff(mine: { name: string; rating: number; provisional?: boolean; bot?: boolean }, theirs: { name: string; rating: number; provisional?: boolean; bot?: boolean }) {
  const el = document.createElement('div'); el.id = 'faceoff';
  const plate = (p: typeof mine, side: string) => '<div class="fo ' + side + (p.bot ? ' bot' : '') + '"><span>' + (p.bot ? '태엽 자동인형 / 사람이 아닙니다' : rankName(p.rating)) + '</span><b>' + esc(p.name) + '</b><em>' + p.rating + (p.provisional ? '?' : '') + '</em></div>';
  el.innerHTML = plate(mine, 'l') + '<i class="vs">衝</i>' + plate(theirs, 'r');
  document.body.append(el);
  gsap.timeline({ onComplete: () => el.remove() })
    .fromTo(el, { opacity: 0 }, { opacity: 1, duration: .25 })
    .fromTo(el.querySelector('.l'), { x: -140, opacity: 0 }, { x: 0, opacity: 1, duration: .55, ease: 'power3.out' }, 0)
    .fromTo(el.querySelector('.r'), { x: 140, opacity: 0 }, { x: 0, opacity: 1, duration: .55, ease: 'power3.out' }, 0)
    .fromTo(el.querySelector('.vs'), { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1, duration: .4, ease: 'back.out(2)' }, .35)
    .to(el, { opacity: 0, duration: .5, delay: 1.1 });
}

// ── ranked game: the server owns the position and the clocks; we propose moves and replay what it confirms ──
let match: Match | null = null;
let me: Side = 'w';
let onlineInfo: { white: { name: string; rating: number; provisional: boolean }; black: { name: string; rating: number; provisional: boolean }; tc: string } | null = null;
let clock: { snap: ClockSnap; at: number; grace: number } | null = null;
let netChain: Promise<void> = Promise.resolve();
let plies = 0, drawOffer: Side | null = null, awayUntil = 0, clockTimer = 0;
const REASON_KO: Record<string, string> = {
  checkmate: '체크메이트', stalemate: '궁지 (둘 곳이 모두 낭떠러지)', collapse: '붕괴 (킹이 무너진 고리와 함께 떨어짐)', fifty: '50수 규칙', repetition: '3회 반복',
  resign: '기권', time: '시간 초과', agreement: '합의 무승부', abandon: '상대가 돌아오지 않음', left: '대국을 떠남', material: '기물 부족',
  abort: '중단', firstmove: '첫 수를 두지 않아 중단', noshow: '상대가 들어오지 않아 중단',
};
type Seat = { color: Side; tc: string; opponent: { name: string; rating: number; provisional: boolean; bot?: boolean }; open(ev: MatchEvents): Promise<Match | null> };
onMatched(m => void startOnline(m));
async function startOnline(m: Seat) {
  unlockTrack(9);
  matchingNow = true; onlineClose?.(); onlineClose = null; gsap.killTweensOf(stage); matchingNow = false;
  sound.stamp();
  if (cradle) { const c = cradle; await c.matched(!!m.opponent.bot); c.destroy(); if (cradle === c) cradle = null; }
  const st = netState(), mine = account() ?? (st.s === 'online' ? st.you : null);
  faceOff({ name: mine?.name ?? '나', rating: mine?.rating ?? 1500, provisional: mine?.provisional }, m.opponent);
  plies = 0; drawOffer = null; awayUntil = 0; clock = null; netChain = Promise.resolve();
  variant = 'clash'; mode = 'clash'; screen = 'play'; puz = null;
  resetBoard(START_CLASH); me = m.color;
  clearScreen(); $('note').hidden = true; $('hud').hidden = false; hudFor('play');
  stage.homeYaw = me === 'w' ? 0 : Math.PI; stage.resetCamera(); stage.aimZ = me === 'w' ? -.7 : .7; stage.aimX = 0;
  stage.lampFlicker(true); stage.setLamp(2700); sound.setPitch(0); sound.ambience(true);
  pyramid = false; $('btn-pyr').hidden = true; stage.setPyramid(false, 0, new Map());
  busy = true; // until the server says we may move
  // ranked games are played on their own stage (built instantly, no loading screen while the clock is live)
  const dropping = stage.dropIn(350, goWorld('club', false).then(() => stage.worldVariant('club', 1))); // the curtain is up for the game
  setStatus('상대를 기다리는 중입니다', false, '衝 랭킹 / ' + m.tc);
  try {
    match = await m.open({
      sync: s => { netChain = netChain.then(() => applySync(s)); },
      start: s => { void dropping.then(() => { if (plies === 0) setStatus(me === 'w' ? Math.round(s.firstMoveMs / 1000) + '초 안에 첫 수를 두세요' : '상대의 첫 수를 기다립니다', false, '衝 랭킹'); if (me === 'w' && pos.turn === 'w' && plies === 0) busy = false; renderOnlineBar(); }); },
      moved: mv => { netChain = netChain.then(() => onMoved(mv)); },
      reject: r => { toast('서버가 수를 받아들이지 않았습니다 (' + r.reason + '). 판을 다시 맞춥니다'); netChain = netChain.then(() => applySync(r.sync, true)); },
      draw: d => { drawOffer = d.offer; if (d.offer && d.offer !== me) { sound.check(); toast('상대가 무승부를 제안했습니다', 3000); } if (d.declined && d.declined !== me) toast('상대가 무승부를 거절했습니다'); renderOnlineBar(); },
      away: a => { awayUntil = a.until; toast('상대의 연결이 끊어졌습니다. ' + a.seconds + '초 동안 기다립니다', 3000); },
      back: () => { awayUntil = 0; toast('상대가 돌아왔습니다'); },
      end: e => { netChain = netChain.then(() => onlineEnd(e)); },
      lost: () => { if (match) toast('서버와 연결이 끊어졌습니다'); },
    });
    if (!match) throw new Error('자리가 없어졌습니다');
  } catch (e) { toast('대국에 들어가지 못했습니다. ' + (e instanceof Error ? e.message : e)); title(true); }
}
/** After a refresh: if this tab was in a ranked game a moment ago, sit back down. */
function tryResume() {
  const r = resumable(); if (!r) return;
  toast('진행 중이던 랭킹전으로 돌아갑니다');
  void startOnline({ color: r.color, tc: r.tc, opponent: r.opponent, open: ev => resume(ev) });
}
function nameplate(side: Side) {
  const p = side === 'w' ? onlineInfo?.white : onlineInfo?.black;
  return p ? esc(p.name) + ' <i>' + p.rating + (p.provisional ? '?' : '') + '</i>' : '';
}
function fmtClock(ms: number) {
  if (ms < 10_000) return (ms / 1000).toFixed(1);
  const s = Math.ceil(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function clockLeft(side: Side) {
  if (!clock) return 0;
  const run = clock.snap.running && clock.snap.turn === side ? Math.max(0, serverNow() - (clock.at + clock.grace)) : 0;
  return Math.max(0, clock.snap[side] - run);
}
function renderClocks() {
  let el = document.getElementById('clocks');
  if (!match || screen === 'title') { el?.remove(); clearInterval(clockTimer); return; }
  if (!el) { el = document.createElement('div'); el.id = 'clocks'; $('hud').append(el); }
  const them = me === 'w' ? 'b' : 'w', live = (s: Side) => !!clock?.snap.running && clock.snap.turn === s;
  const plate = (s: Side, cls: string) => {
    const left = clockLeft(s);
    return '<div class="clk ' + cls + (live(s) ? ' live' : '') + (left < 20_000 && clock ? ' low' : '') + '"><span class="who">' + nameplate(s) + (s === them && awayUntil > serverNow() ? ' <em>연결 끊김 ' + Math.ceil((awayUntil - serverNow()) / 1000) + '초</em>' : '') + '</span><b>' + (clock ? fmtClock(left) : onlineInfo?.tc ?? '') + '</b></div>';
  };
  el.innerHTML = plate(them, 'top') + plate(me, 'bot');
}
function renderOnlineBar() {
  let el = document.getElementById('olbar');
  if (!match) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'olbar'; $('hud').append(el); }
  const early = plies < 2;
  el.innerHTML = (early ? '<button class="btn sm" id="o-abort">중단</button>' : '')
    + (drawOffer && drawOffer !== me ? '<button class="btn sm hot" id="o-accept">무승부 수락</button><button class="btn sm" id="o-decline">거절</button>'
      : '<button class="btn sm" id="o-draw"' + (early || drawOffer === me ? ' disabled' : '') + '>' + (drawOffer === me ? '무승부 제안함' : '무승부 제안') + '</button>')
    + '<button class="btn sm" id="o-resign"' + (early ? ' disabled' : '') + '>기권</button>';
  document.getElementById('o-abort')?.addEventListener('click', () => { sound.tick(); match?.abort(); });
  document.getElementById('o-draw')?.addEventListener('click', () => { sound.tick(); match?.draw(false); });
  document.getElementById('o-accept')?.addEventListener('click', () => { sound.tick(); match?.draw(true); });
  document.getElementById('o-decline')?.addEventListener('click', () => { sound.tick(); match?.draw(false); });
  document.getElementById('o-resign')?.addEventListener('click', () => confirmResign());
}
function confirmResign() {
  const b = document.getElementById('o-resign'); if (!b || !match) return;
  if (b.dataset.armed) { match.resign(); return; }
  b.dataset.armed = '1'; b.textContent = '정말 기권?'; b.classList.add('hot'); sound.check();
  setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = '기권'; b.classList.remove('hot'); } }, 2500);
}
/** Brings the local board to the server's list of moves (first join, reconnect or a rejected move). */
async function applySync(s: MatchSync, force = false) {
  onlineInfo = { white: s.white, black: s.black, tc: s.tc };
  me = s.you; drawOffer = s.drawOffer; awayUntil = s.away[me === 'w' ? 'b' : 'w'] ?? 0;
  clock = { snap: s.clock, at: s.server, grace: 0 };
  if (force || s.moves.length !== plies) {
    let p = fromFen(START_CLASH); const hs: string[] = [];
    for (const u of s.moves) { const m = wireMove(p, u); if (!m) break; hs.push(toFen(p, false)); p = make(p, m, 'clash').pos; }
    pos = p; history = hs; plies = s.moves.length; moveNo = Math.ceil(plies / 2);
    resetMarks(); { let q = fromFen(START_CLASH); for (const u of s.moves) { const m = wireMove(q, u); if (!m) break; gameLog.push({ before: q, m }); q = make(q, m, 'clash').pos; } }
    stage.chalk.clearNow(); stage.sync(pos);
  }
  busy = pos.turn !== me || s.over;
  clearInterval(clockTimer); clockTimer = window.setInterval(renderClocks, 100);
  renderClocks(); renderOnlineBar();
  setStatus(s.over ? '대국 종료' : pos.turn === me ? '당신의 차례' : '상대의 차례', false, '衝 랭킹 / ' + s.tc);
}
function wireMove(p: Pos, u: string) {
  const mm = /^(\d+)-(\d+)([qrbn])?(?:@(\d+))?$/.exec(u); if (!mm) return null;
  const from = +mm[1], to = +mm[2], promo = mm[3], via = mm[4] !== undefined ? +mm[4] : undefined;
  return legal(p, 'clash').find(x => x.from === from && x.to === to && (x.promo ?? undefined) === (promo ?? undefined) && (x.via ?? undefined) === via) ?? null;
}
async function onMoved(mv: Moved) {
  clock = { snap: mv.clock, at: mv.server, grace: mv.grace }; drawOffer = mv.drawOffer;
  if (mv.ply <= plies) { renderOnlineBar(); return; } // our own move, already played locally
  const m = legal(pos, 'clash').find(x => x.from === mv.move.from && x.to === mv.move.to && (x.promo ?? undefined) === (mv.move.promo ?? undefined) && (x.via ?? undefined) === (mv.move.via ?? undefined));
  if (!m) { toast('판이 어긋나 다시 맞춥니다'); return; }
  plies = mv.ply;
  await play(m);
  renderOnlineBar();
  if (status(pos, 'clash', history).over) return; // the server will announce the end
  busy = false; sound.tick();
  if (inCheck(pos, 'clash')) { sound.check(); setStatus('체크입니다. 킹이 떨어질 수 있습니다', true, '경고'); cracks(); }
  else setStatus('내 차례입니다', false, '衝 랭킹 / ' + onlineInfo?.tc);
}
async function onlineCommit(m: Move) {
  if (!match) return;
  match.move({ from: m.from, to: m.to, promo: m.promo, via: m.via });
  plies++;
  netChain = netChain.then(async () => {
    await play(m);
    renderOnlineBar();
    if (!status(pos, 'clash', history).over) setStatus('상대의 차례입니다', false, '衝 랭킹 / ' + onlineInfo?.tc);
  });
  await netChain;
}
async function onlineEnd(e: MatchEnd) {
  const m = match; match = null; clearInterval(clockTimer);
  screen = 'over'; busy = true;
  document.getElementById('olbar')?.remove();
  const ab = e.result === 'aborted';
  const win = !ab && (e.result === '1-0') === (me === 'w') && e.result !== '1/2-1/2', draw = e.result === '1/2-1/2';
  if (win) { earn('ranked'); wallet.add(PAY.ranked, '랭킹전 승리'); }
  setStatus(e.result === 'aborted' ? '중단' : '대국 종료. ' + (REASON_KO[e.reason] ?? e.reason), false, '衝 랭킹 / ' + (onlineInfo?.tc ?? ''));
  if (e.reason === 'checkmate') await finale(); else await wait(500);
  ab ? sound.tick() : win ? sound.win() : draw ? sound.tick() : sound.lose();
  resultTrack = ab || draw ? 0 : win ? 11 : 12; if (resultTrack) unlockTrack(resultTrack);
  const rc = e.ratings?.[me];
  if (!ab) pushRecent(win ? 'w' : draw ? 'd' : 'l');
  // the rating bar runs from the old value to the new one; a new rank gets its own moment
  const ratingLine = rc ? '<div class="rbar ' + (rc.delta > 0 ? 'up' : rc.delta < 0 ? 'down' : '') + '"><div class="rb-h"><span id="rb-rank">' + rankName(rc.before) + '</span><b id="rb-num">' + rc.before + '</b><em>' + (rc.delta > 0 ? '+' : '') + rc.delta + '</em></div><div class="rb-track"><i id="rb-fill" style="width:' + Math.round(rankFrac(rc.before) * 100) + '%"></i></div><p class="rb-new" id="rb-new" hidden></p></div>' : ab ? '<p class="sub">레이팅 변화가 없습니다</p>' : '';
  $('screen').className = 'dim';
  $('screen').innerHTML = '<div class="panel dlg result"><div class="ph"><span class="lbl">랭킹전 / ' + (onlineInfo?.tc ?? '') + '</span><span class="lbl">' + plies + '수</span></div><div class="pb">'
    + '<div class="big ' + (ab ? '' : win ? 'win' : draw ? '' : 'lose') + '">' + (ab ? '중단' : win ? '승리' : draw ? '무승부' : '패배') + '</div><p class="sub">' + (REASON_KO[e.reason] ?? e.reason) + '</p>' + marksLine() + '<p class="rw" data-reward></p>' + ratingLine
    + '<div class="idx">' + row('r-again', '01', '다시 무대로', '', 'main') + row('r-home', '02', '나가기', '') + '</div></div></div>';
  openPanel($('screen').firstElementChild!); wireRows($('screen')); if (!ab) void reviewMarks(me);
  if (rc) {
    const num = { v: rc.before }, fill = $('rb-fill'), crossed = rankOf(rc.after) !== rankOf(rc.before);
    gsap.to(num, { v: rc.after, duration: 1.6, delay: .6, ease: 'power2.out', onUpdate: () => {
      const v = Math.round(num.v); const n = document.getElementById('rb-num'); if (!n) return;
      n.textContent = String(v) + (rc.provisional && v === rc.after ? '?' : ''); fill.style.width = Math.round(rankFrac(v) * 100) + '%'; $('rb-rank').textContent = rankName(v);
    }, onComplete: () => {
      if (!crossed || !document.getElementById('rb-new')) return;
      const el = $('rb-new'); el.hidden = false; el.textContent = (rc.after > rc.before ? '새 등급에 올랐습니다. ' : '등급이 내려갔습니다. ') + rankName(rc.before) + ' → ' + rankName(rc.after);
      sound.stamp(); gsap.fromTo(el, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .5 });
    } });
  }
  renderClocks();
  void refreshProfile().catch(() => {});
  $('r-again').onclick = () => { void m?.leave(); resultTrack = 0; openOnline(); setTimeout(() => queue(rankedTc), 900); };
  $('r-home').onclick = () => { void m?.leave(); resultTrack = 0; unqueue(); void netDisconnect(); title(true); };
}

// ── 청음실 (the listening room): a crate of fourteen records, the one in your hands, and the turntable ──
const UNLOCK_HINT: Record<string, string> = {
  start: '처음부터 있던 음반입니다', lamp: '실험실의 전등을 낮췄을 때 얻습니다', ranked: '랭킹전에 나가면 얻습니다', crisis: '위기의 순간에 들립니다',
  win: '대국에서 이기면 얻습니다', loss: '대국에서 지면 얻습니다', codex: '현상 도감을 모두 채우면 얻습니다', ending: '당구 문제 100개를 모두 풀면 얻습니다',
};
const hintFor = (t: Track) => t.unlock === 'world' ? '「' + (WORLDS.find(w => w.id === t.world)?.name ?? '실험실') + '」에 가면 얻습니다' : UNLOCK_HINT[t.unlock];
const HOW: Record<string, string> = {
  start: '처음부터 이 방에 있던 음반입니다.', lamp: '실험실의 전등을 낮춘 밤에 얻은 음반입니다.', ranked: '처음 랭킹전 무대에 오른 날 얻은 음반입니다.',
  crisis: '판이 무너지기 직전에 들려온 음반입니다.', win: '이긴 날 얻은 음반입니다.', loss: '진 날 얻은 음반입니다.',
  codex: '현상 도감을 모두 채우고 얻은 음반입니다.', ending: '마지막 문제를 풀고 얻은 음반입니다.',
};
const howFor = (t: Track) => t.unlock === 'world' ? '「' + (WORLDS.find(w => w.id === t.world)?.name ?? '실험실') + '」에서 얻은 음반입니다.' : HOW[t.unlock];
let deck: Deck | null = null;
let crackleOn = store.get('v1:crackle') !== '0';
let shelfKeys: ((e: KeyboardEvent) => void) | null = null;
let deckKind: DeckKind = store.get('v1:deck') === 'b' ? 'b' : 'a';
const DECK_NAME: Record<DeckKind, string> = { a: '레코드 플레이어', b: '축음기' };
/** The clockwork lift's round trip: unbolt, sink into the shaft with the drive turning, change what stands on the
 *  platform down in the dark, rise, bolt home. */
async function liftSwap(swap: () => Promise<void>) {
  const L = stage.lift, glow = { u: 0 };
  L.onTooth = sp => sound.gearTick(sp);
  sound.unlock(); sound.bolts();
  gsap.to(glow, { u: 1, duration: .8, onUpdate: () => L.glow(glow.u) });
  await wait(450);
  sound.motor(true);
  await stage.liftTo(-L.travel, stage.reduced ? 10 : 5600);
  await swap();
  await wait(stage.reduced ? 0 : 500);
  await stage.liftTo(0, stage.reduced ? 10 : 5600);
  sound.motor(false); sound.brake(); await wait(260); sound.bolts();
  gsap.to(glow, { u: 0, duration: 1.4, delay: .3, onUpdate: () => L.glow(glow.u) });
}
const deckEvents: DeckEvents = {
  play: f => { const t = OST.find(x => x.no === deck?.loaded); if (!t) return; sound.unlock(); music.playAt(t.no, f * (t.dur || 0)); if (crackleOn || deckKind === 'b') sound.vinyl(true); },
  stop: () => { music.stop(.5); sound.vinyl(false); },
  position: () => { if (!deck || music.playing !== deck.loaded) return null; const p = music.position(); return p ? p.t / p.d : null; },
  rate: r => music.setRate(r),
  sound: k => { k === 'needle' ? sound.needle() : k === 'lift' ? sound.lift() : k === 'crank' ? sound.crank() : k === 'switch' ? sound.switch() : sound.tick(); },
  motor: on => { if (deckKind === 'a') sound.motor(on); },
  level: v => music.setDeckLevel(v),
  scratch: v => { sound.scratch(v); if (v > .3) earn('scratch'); },
  // the camera leans towards the part in the hand, and back when it is let go
  focus: at => {
    if (!deckView) return;
    const v = deckView;
    gsap.to(stage, at ? { aimX: v.aimX * .4 + at.x * .6, aimY: v.aimY * .4 + at.y * .6, aimZ: v.aimZ * .4 + at.z * .6, dist: v.dist * .82, duration: .7, ease: 'power3.out', overwrite: true }
      : { aimX: v.aimX, aimY: v.aimY, aimZ: v.aimZ, dist: v.dist, duration: 1.1, ease: 'power2.inOut', overwrite: true });
  },
  changed: () => deckPanel?.(),
};
/** the camera's rest for the player on the platform (the lean returns here) */
let deckView: { aimX: number; aimY: number; aimZ: number; dist: number; pitch: number } | null = null;
let deckPanel: (() => void) | null = null;
const deckTicker = (dt: number) => deck?.update(dt) ?? false;
/** players built and uploaded ahead of time (one of each kind), so the platform never waits for a model */
const readyDeck: Partial<Record<DeckKind, Deck>> = {};
async function warmDeck(kind: DeckKind) {
  if (readyDeck[kind]) return;
  const d = await Deck.create(kind, deckEvents).catch(() => null); if (!d) return;
  await stage.warm(d.object).catch(() => {}); readyDeck[kind] ??= d;
}
async function placeDeck(kind: DeckKind) {
  deck?.dispose(); deck = null;
  const ready = readyDeck[kind]; delete readyDeck[kind];
  const d = ready ?? await Deck.create(kind, deckEvents).catch(e => { toast('턴테이블을 불러오지 못했습니다. ' + (e instanceof Error ? e.message : e)); return null; });
  window.setTimeout(() => void warmDeck(kind), 3000); // the next visit gets a fresh one, also ready
  if (!d) return;
  deck = d; stage.lift.carrier.add(d.object);
  // the gramophone's horn stands tall: look at it from further and lower
  deckView = kind === 'b' ? { aimX: .9, pitch: .42, dist: 21, aimZ: .3, aimY: 2.3 } : { aimX: .9, pitch: .8, dist: 22, aimZ: -.2, aimY: .3 };
  gsap.to(stage, { ...deckView, duration: 1.4, ease: 'power2.inOut' });
  d.tint(lookWhite());
  music.setTone(kind === 'b' ? 'antique' : 'clean');
}
async function openShelf() {
  if (screen === 'shelf') return;
  screen = 'shelf'; busy = true; titleToken++; // a title sequence still running must not take the screen back
  riding = true; sound.ambience(false); // the theme carries the ride down; only the record is heard below
  $('hud').hidden = true; $('note').hidden = true; clearScreen();
  if (stage.world !== 'lab') await goWorld('lab', false);
  stage.flickMode = false; stage.camLocked = true; stage.chalk.clearNow(); stage.setMood(false, true);
  gsap.to(stage, { aimX: .9, aimZ: -.2, yaw: stage.homeYaw, pitch: .82, dist: 24, duration: 1.6, ease: 'power2.inOut' });
  preloadDeck(deckKind);
  stage.tickers.add(deckTicker);
  stage.pointerHook = (t, ray, e) => deck?.pointer(t, ray, stage.renderer.domElement, e) ?? false;
  // the set crumbles to dust before the floor opens: only the bare board goes down
  stage.crumbleAll(); await wait(stage.reduced ? 0 : 1300);
  stage.ride(true);
  await liftSwap(async () => { stage.riders(false); await placeDeck(deckKind); });
  riding = false; music.stop(1.6); music.held = true;
  if (screen !== 'shelf') return;
  stage.camLocked = false; // the room is yours to look around: drag to orbit, wheel to come closer
  listenUI();
}
function listenUI() {
  const back = () => void closeShelf();
  $('screen').className = 'shelf';
  const items = OST.map((t, i) => '<button class="item' + (heard.has(t.no) ? '' : ' locked') + '" data-i="' + i + '" aria-label="' + (heard.has(t.no) ? esc(t.title) : '잠긴 음반') + '">' + sleeveHtml(t, heard.has(t.no)) + '</button>').join('');
  $('screen').innerHTML = '<div id="listen">'
    + '<header class="ls-h"><span class="ls-k">聽音室</span><b>청음실</b><span class="ls-sub">衝 Original Soundtrack, ' + COMPOSER + '</span><span class="ls-count">' + heard.size + ' / ' + OST.length + '</span><button class="btn" id="sh-back">돌아가기 <span class="k">Esc</span></button></header>'
    + '<section class="crate-wrap" id="crate-wrap"><div class="crate" id="crate">' + items + '</div><div class="crate-front" style="--planks:url(' + new URL(import.meta.env.BASE_URL + 'stage/planks_diff.jpg', location.href).href + ')"><span>衝</span><small>' + OST.length + ' RECORDS</small></div><p class="ls-hint">끌거나 휠, ↑ ↓로 넘기고 맨 앞의 음반을 누르면 꺼냅니다</p></section>'
    + '<aside class="ls-side"><section class="hold" id="hold"><p class="ls-empty">상자에서 음반을 하나 꺼내 보세요</p></section>'
    + '<div class="sh-now" id="sh-now"></div>'
    + '<div class="sh-ctl"><div class="seg" id="sh-kind">' + (['a', 'b'] as DeckKind[]).map(k => '<button data-k="' + k + '" class="' + (k === deckKind ? 'on' : '') + '">' + DECK_NAME[k] + '</button>').join('') + '</div>'
    + '<button class="btn sm' + (crackleOn ? ' on' : '') + '" id="sh-crackle">지글 소리</button></div>'
    + '<div class="sh-gauges" id="sh-gauges"></div>'
    + '<p class="ls-tip">' + (deckKind === 'a'
      ? '음반을 끌어 플래터 위에 놓으세요. 앞의 손잡이는 왼쪽부터 전원, 음량, 피치이고 끌어서 돌립니다. 위의 다이얼은 33과 45. 음반을 잡고 있으면 멈추고, 돌리면 그 속도로 들립니다. 톤암은 끌어서 원하는 홈에 내려놓습니다'
      : '음반을 끌어 플래터 위에 놓으세요. 옆의 손잡이를 끌어 돌리면 태엽이 감깁니다. 태엽이 풀릴수록 음반이 느려지고 소리가 낮아집니다. 음반을 잡고 있으면 멈추고, 돌리면 그 속도로 들립니다') + '</p></aside></div>';
  // ── the crate: the record in front stands up, the ones already flipped lie forward, the rest wait behind
  const els = [...document.querySelectorAll<HTMLButtonElement>('#crate .item')];
  let focus = 0;
  const layout = (instant = false) => {
    els.forEach((el, i) => {
      const d = i - focus;
      const v = d < 0
        ? { z: 40 + d * 6, y: 96, rx: 74, b: .55, o: d < -3 ? 0 : 1 }
        : { z: -d * 40, y: -d * 11, rx: -7, b: Math.max(.35, 1 - d * .11), o: d > 7 ? 0 : 1 };
      el.style.zIndex = String(d < 0 ? 200 + d : 100 - d);
      el.classList.toggle('front', d === 0);
      gsap.to(el, { z: v.z, y: v.y, rotationX: v.rx, opacity: v.o, filter: 'brightness(' + v.b + ')', duration: instant ? 0 : .45, ease: 'power3.out', overwrite: true });
    });
  };
  const flip = (to: number) => { const f = Math.max(0, Math.min(els.length - 1, to)); if (f === focus) return; focus = f; sound.key(); layout(); };
  const wrap = $('crate-wrap');
  let wheelT = 0;
  wrap.addEventListener('wheel', e => { e.preventDefault(); if (performance.now() - wheelT < 110) return; wheelT = performance.now(); flip(focus + Math.sign(e.deltaY)); }, { passive: false });
  // a hand through the crate: drag down (or up) to flip records forward (or back)
  let grab: { y: number; f: number; moved: boolean } | null = null, dragged = false;
  wrap.addEventListener('pointerdown', e => { grab = { y: e.clientY, f: focus, moved: false }; dragged = false; });
  window.addEventListener('pointermove', e => { if (!grab) return; const dy = e.clientY - grab.y; if (Math.abs(dy) > 6) grab.moved = dragged = true; if (grab.moved) flip(grab.f + Math.round(dy / 46)); });
  window.addEventListener('pointerup', () => { grab = null; });
  els.forEach((el, i) => el.onclick = () => { if (dragged) { dragged = false; return; } if (i !== focus) { flip(i); return; } take(i); });
  shelfKeys = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); flip(focus + 1); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); flip(focus - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); take(focus); }
  };
  document.addEventListener('keydown', shelfKeys, true);
  // ── in your hands: the sleeve (turn it over for the notes) and the disc half out of it
  let held = -1;
  const take = (i: number) => {
    const t = OST[i];
    if (!heard.has(t.no)) { sound.miss(); gsap.fromTo(els[i], { x: -6 }, { x: 0, duration: .4, ease: 'elastic.out(1,.3)' }); toast(hintFor(t)); return; }
    if (held === i) return;
    held = i; sound.tick();
    $('hold').innerHTML = '<div class="held"><div class="discwrap">' + discHtml(t) + '</div><div class="flip" id="flip"><div class="face f">' + sleeveHtml(t, true) + '</div><div class="face b">' + backHtml(t, howFor(t)) + '</div></div></div>'
      + '<div class="hold-acts"><button class="btn" id="h-turn">뒤집어 보기</button><span class="h-drag">음반을 끌어 플레이어에 놓으세요</span></div>';
    const from = els[i].getBoundingClientRect(), to = $('flip').getBoundingClientRect();
    gsap.fromTo('#hold .held', { x: from.left - to.left, y: from.top - to.top, scale: from.width / to.width }, { x: 0, y: 0, scale: 1, duration: .7, ease: 'power3.inOut' });
    gsap.fromTo('#hold .discwrap', { xPercent: 0 }, { xPercent: -38, duration: .9, delay: .55, ease: 'power2.out' });
    gsap.fromTo('#hold .hold-acts', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .4, delay: .8 });
    let turned = false;
    $('h-turn').onclick = () => { turned = !turned; sound.lid(); gsap.to('#flip', { rotationY: turned ? 180 : 0, duration: .8, ease: 'power3.inOut' }); $('h-turn').textContent = turned ? '앞면 보기' : '뒤집어 보기'; };
    // the disc is taken by hand: drag it out of the sleeve and drop it on the player
    const disc = document.querySelector<HTMLElement>('#hold .disc')!;
    disc.style.cursor = 'grab'; disc.style.touchAction = 'none';
    disc.onpointerdown = e => {
      e.preventDefault(); if (!deck || dragging) return;
      dragging = true; disc.setPointerCapture(e.pointerId); disc.style.cursor = 'grabbing'; sound.tick();
      const a = disc.getBoundingClientRect(), ghost = disc.cloneNode(true) as HTMLElement;
      ghost.classList.add('ghost'); Object.assign(ghost.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
      document.body.append(ghost); disc.style.visibility = 'hidden';
      const ox = e.clientX - a.left, oy = e.clientY - a.top;
      const over = (x: number, y: number) => { const r = stage.renderer.domElement.getBoundingClientRect(), el = deck!.discScreen(stage.camera, r.width, r.height); return Math.hypot((x - r.left - el.x) / el.rx, (y - r.top - el.y) / el.rz) < 1.35; };
      const move = (ev: PointerEvent) => { gsap.set(ghost, { left: ev.clientX - ox, top: ev.clientY - oy, rotation: (ev.clientX - e.clientX) * .05 }); ghost.classList.toggle('hot', over(ev.clientX, ev.clientY)); };
      const up = (ev: PointerEvent) => {
        disc.removeEventListener('pointermove', move); disc.removeEventListener('pointerup', up); dragging = false; disc.style.cursor = 'grab';
        if (over(ev.clientX, ev.clientY)) void put(t, ghost, disc);
        else { const b = disc.getBoundingClientRect(); gsap.to(ghost, { left: b.left, top: b.top, rotation: 0, duration: .45, ease: 'power3.out', onComplete: () => { ghost.remove(); disc.style.visibility = ''; } }); }
      };
      disc.addEventListener('pointermove', move); disc.addEventListener('pointerup', up);
    };
  };
  let dragging = false;
  // dropped over the player: the paper-thin picture of the disc spins and shrinks away into the platter, and the real
  // record (3D) drops onto the spindle and settles; nothing pretends to be the other
  const put = async (t: Track, ghost: HTMLElement, disc: HTMLElement) => {
    if (!deck) { ghost.remove(); disc.style.visibility = ''; return; }
    const label = labelArt(t);
    sound.whoosh();
    const r = stage.renderer.domElement.getBoundingClientRect(), el = deck.discScreen(stage.camera, r.width, r.height);
    gsap.to(ghost, { left: r.left + el.x - ghost.offsetWidth / 2, top: r.top + el.y - ghost.offsetHeight / 2, rotation: '+=540', scale: .05, opacity: 0, duration: .55, ease: 'power3.in', onComplete: () => ghost.remove() });
    await wait(260);
    await deck.load(t.no, await label);
  };
  // ── the player
  deckPanel = () => {
    const el = document.getElementById('sh-gauges'); if (!el || !deck) return;
    const bar = (lbl: string, v: number, txt: string) => '<div class="gg"><span class="lbl">' + lbl + '</span><i><b style="width:' + (Math.max(0, Math.min(1, v)) * 100).toFixed(1) + '%"></b></i><span>' + txt + '</span></div>';
    el.innerHTML = deckKind === 'a'
      ? bar('전원', deck.power ? 1 : 0, deck.power ? '켜짐' : '꺼짐') + bar('음량', deck.volume, Math.round(deck.volume * 100) + '') + bar('피치', (deck.pitch + .08) / .16, (deck.pitch >= 0 ? '+' : '') + (deck.pitch * 100).toFixed(1) + '%') + bar('속도', deck.rpm === 45 ? 1 : 0, deck.rpm === 45 ? '45' : '33⅓')
      : bar('태엽', deck.wound, Math.round(deck.wound * 100) + '%') + bar('음량', deck.volume, Math.round(deck.volume * 100) + '');
  };
  deckPanel();
  const now = () => {
    const el = document.getElementById('sh-now'); if (!el) return;
    const t = OST.find(x => x.no === deck?.loaded);
    if (!t) { el.innerHTML = '<span class="lbl">' + DECK_NAME[deckKind] + ' / 플래터가 비어 있습니다</span>'; return; }
    const p = music.playing === t.no ? music.position() : null;
    el.innerHTML = '<span class="lbl">SHOU-' + String(t.no).padStart(2, '0') + '  ' + esc(t.role) + '</span><b class="sh-title">' + esc(t.title) + '</b>'
      + '<div class="sh-time"><span>' + (p ? fmtDur(p.t) : deck?.state === 'lifted' ? '들림' : '0:00') + '</span><i><b style="width:' + (p ? Math.min(100, p.t / p.d * 100) : 0).toFixed(1) + '%"></b></i><span>' + fmtDur(t.dur) + '</span></div>';
  };
  music.onEnd = () => { sound.vinyl(false); deck?.ended(); };
  const ticker = window.setInterval(() => { if (!document.getElementById('listen')) { clearInterval(ticker); return; } now(); }, 250);
  now();
  document.querySelectorAll<HTMLButtonElement>('#sh-kind button').forEach(b => b.onclick = async () => {
    const k = b.dataset.k as DeckKind; if (k === deckKind || stage.lift.h < 0) return;
    deckKind = k; store.set('v1:deck', k); sound.tick();
    await deck?.stop(); music.stop(.4); sound.vinyl(false);
    $('screen').classList.add('busy');
    await liftSwap(() => placeDeck(k));
    $('screen').classList.remove('busy');
    listenUI();
  });
  $('sh-crackle').onclick = () => {
    crackleOn = !crackleOn; store.set('v1:crackle', crackleOn ? '1' : '0'); $('sh-crackle').classList.toggle('on', crackleOn);
    sound.vinyl((crackleOn || deckKind === 'b') && deck?.state === 'playing');
  };
  $('sh-back').onclick = back;
  layout(true);
  gsap.fromTo('#listen .ls-h, #listen .ls-side, #listen .crate-wrap', { opacity: 0 }, { opacity: 1, duration: .6, stagger: .08 });
}
async function closeShelf() {
  if (screen !== 'shelf' || stage.lift.h < 0) return;
  if (shelfKeys) { document.removeEventListener('keydown', shelfKeys, true); shelfKeys = null; }
  music.onEnd = () => {}; music.setRate(1); music.stop(.6); sound.vinyl(false); sound.motor(false);
  await deck?.stop();
  music.setTone('clean'); music.setDeckLevel(1); music.held = false; riding = true;
  gsap.to('#listen', { opacity: 0, duration: .4, onComplete: clearScreen });
  stage.pointerHook = null;
  await liftSwap(async () => { deck?.dispose(); deck = null; stage.riders(true); });
  stage.tickers.delete(deckTicker);
  stage.ride(false); riding = false; stage.camLocked = true;
  sound.ambience(true);
  busy = false;
  void title(true); void stage.dropIn(200);
}

// ── ending: after the hundredth problem, back to where it began ──────────
// The nebula slows and stops, the music fades, the lab returns in the dark. Two engines play one slow game while the
// camera drifts away and the credits pass; the lamp goes out; only 衝 remains; then the title. Plays once by itself,
// and can be watched again from the credits.
let endingToken = 0;
async function playEnding() {
  const token = ++endingToken, alive = () => token === endingToken;
  store.set('v1:ending', '1');
  busy = true; screen = 'over'; selected = -1;
  clearScreen(); $('note').hidden = true;
  // 1. the nebula's turning slows to a stop while the music fades and the room goes dark
  const fade = $('fade');
  await new Promise<void>(r => gsap.to(stage, { worldSpeed: 0, duration: 4.5, ease: 'power2.out', onComplete: () => r() }));
  music.stop(3.5);
  await new Promise<void>(r => { gsap.to(fade, { opacity: 1, duration: 3.2, ease: 'power2.in', onComplete: () => r() }); });
  if (!alive()) return;
  // the studios' cards on black, as a film's last reel opens
  await studioCards(document.body, alive);
  if (!alive()) return;
  // 2. the lab, no HUD; the last theme begins
  document.body.classList.add('ending');
  $('hud').hidden = true;
  ending = true; resultTrack = 0; crisis = false;
  await goWorld('lab', false);
  stage.worldSpeed = 1; stage.setMood(false, true); stage.lampFlicker(true); stage.setLamp(2700);
  resetBoard(START); stage.resetCamera(); stage.aimX = 2.6; stage.aimZ = -.4; stage.calm = true; // no close-ups on collisions
  await wait(600);
  gsap.to(fade, { opacity: 0, duration: 3.5, ease: 'power1.out' });
  const t0 = performance.now(), D = 200_000; // the theme's running time
  // 3. the camera drifts away from the board for the whole song
  const p0 = stage.pitch, d0 = stage.dist;
  gsap.to(stage, { pitch: .62, duration: 175, ease: 'sine.inOut' });
  gsap.to(stage, { dist: 62, duration: 175, ease: 'sine.inOut' });
  // 4. the credits rise on the left like a film's, for the length of the song (every line can be turned, see credits.ts)
  const cr = document.createElement('div'); cr.id = 'credits-roll'; document.body.append(cr);
  const rolling = roll(cr, ENDING_ROLL, { kind: 'ending', seconds: 168, onSpin: () => sound.whoosh(), onBurn: () => sound.stamp(), onFeat: () => earn('alchemist') });
  gsap.fromTo(cr, { opacity: 0 }, { opacity: 1, duration: 3, delay: 2 });
  // 5. two engines play one slow game (real rules, real animation and sound)
  while (alive() && performance.now() - t0 < 168_000 && !status(pos, 'clash', history).over) {
    const m = await think(pos, 'clash', 2, history);
    if (!m || !alive()) break;
    await play(m);
    const left = 168_000 - (performance.now() - t0);
    await wait(Math.min(5200, Math.max(1800, left / 30)));
  }
  while (alive() && performance.now() - t0 < 176_000) await wait(500);
  if (!alive()) return;
  // 6. the lamp goes out; only 衝 is left in the dark
  stage.lampFlicker(false); sound.unlock();
  await wait(900);
  gsap.to(fade, { opacity: 1, duration: 2.5 });
  const glyph = document.createElement('div'); glyph.id = 'end-glyph'; glyph.textContent = '衝'; document.body.append(glyph);
  gsap.fromTo(glyph, { opacity: 0 }, { opacity: 1, duration: 4, delay: 1.5, ease: 'power1.inOut' });
  // 7. let the music ring out, then the title
  while (alive() && performance.now() - t0 < D + 3000 && music.playing === 14) await wait(500);
  if (!alive()) return;
  await new Promise<void>(r => gsap.to(glyph, { opacity: 0, duration: 3, onComplete: () => r() }));
  glyph.remove(); rolling.stop(); cr.remove(); stage.calm = false;
  ending = false; unlockTrack(14); earn('ending');
  document.body.classList.remove('ending');
  gsap.killTweensOf(stage); stage.pitch = p0; stage.dist = d0; stage.lampFlicker(true);
  gsap.to(fade, { opacity: 0, duration: 2 });
  title(true);
}

// ── settings ─────────────────────────────────────────────────────────────
const Q_NAME: Record<Quality, string> = { auto: '자동', ultra: '최고', high: '높음', mid: '중간', low: '낮음' };
const Q_HINT: Record<Quality, string> = {
  auto: '기본 화질입니다. 30fps 아래로 떨어질 때만 단계적으로 낮춥니다.',
  ultra: '원본 고해상도 체스 세트, 고정 화질입니다. 새로고침하면 적용됩니다.',
  high: '기본 화질로 고정합니다. 자동으로 낮추지 않습니다.',
  mid: '해상도 1.25배 / 유리 ¼ / 그림자 1024.',
  low: '해상도 1배 / 유리 ¼ / 그림자 1024 / 필름 그레인 끔.',
};
function openSettings(back: () => void, anim = true) {
  const seg = (key: string, opts: [string, string][], cur: string) => '<div class="seg">' + opts.map(([v, t]) => '<button data-s="' + key + '" data-v="' + v + '" class="' + (v === cur ? 'on' : '') + '">' + t + '</button>').join('') + '</div>';
  $('screen').className = 'dim';
  $('screen').innerHTML = '<div class="panel set"><div class="ph"><span class="lbl">설정</span></div><div class="pb">'
    + '<div class="line"><span class="lbl">화질</span>' + seg('quality', (Object.keys(Q_NAME) as Quality[]).map(q => [q, Q_NAME[q]]), settings.quality) + '<span class="hint">' + Q_HINT[settings.quality] + '</span></div>'
    + '<div class="line"><span class="lbl">FPS 표시</span>' + seg('fps', [['0', '끔'], ['1', '켬']], settings.fps ? '1' : '0') + '</div>'
    + '<div class="line"><span class="lbl">소리</span>' + seg('muted', [['0', '켬'], ['1', '끔']], settings.muted ? '1' : '0') + '</div>'
    + '<div class="line"><span class="lbl">효과음</span><input type="range" id="s-vol" min="0" max="100" value="' + Math.round(settings.volume * 100) + '"></div>'
    + '<div class="line"><span class="lbl">음악</span><input type="range" id="s-mus" min="0" max="100" value="' + Math.round(settings.music * 100) + '"></div>'
    + '<div class="line"><span class="lbl">조준 판서</span>' + seg('aim', [['1', '켬'], ['0', '끔']], settings.aim ? '1' : '0') + '</div>'
    + '<div class="line"><span class="lbl">인트로</span>' + seg('intro', [['always', '매번'], ['first', '첫 실행만']], settings.intro) + '</div>'
    + '<div class="line"><span class="lbl">기록</span><div><button class="btn" id="s-wipe" title="문제집, 도감, 튜토리얼 기록을 모두 지운다. 되돌릴 수 없다.">진행 기록 지우기</button></div><span class="hint">문제집 / 도감 / 튜토리얼 기록을 모두 지운다. 되돌릴 수 없다.</span></div>'
    + '<div class="acts"><button class="btn" id="s-back">돌아가기 <span class="k">Esc</span></button></div></div></div>';
  if (anim) openPanel($('screen').firstElementChild!);
  document.querySelectorAll<HTMLButtonElement>('[data-s]').forEach(b => b.onclick = () => {
    const k = b.dataset.s!, v = b.dataset.v!;
    sound.tick();
    if (k === 'quality') { const was = settings.quality; settings.quality = v as Quality; stage.setQuality(settings.quality); if ((was === 'ultra') !== (v === 'ultra')) toast('최고 화질 체스 세트는 새로고침하면 적용됩니다', 3000); }
    if (k === 'fps') { settings.fps = v === '1'; stage.showPerf(settings.fps); }
    if (k === 'muted') { settings.muted = v === '1'; sound.setMuted(settings.muted); }
    if (k === 'aim') { aimOn = settings.aim = v === '1'; stage.airOn = aimOn; $('btn-aim').classList.toggle('on', aimOn); }
    if (k === 'intro') settings.intro = v as 'always' | 'first';
    saveSettings(settings); openSettings(back, false);
  });
  ($('s-vol') as HTMLInputElement).oninput = e => { settings.volume = Number((e.target as HTMLInputElement).value) / 100; sound.setVolume(settings.volume); saveSettings(settings); };
  ($('s-vol') as HTMLInputElement).onchange = () => sound.tick();
  ($('s-mus') as HTMLInputElement).oninput = e => { settings.music = Number((e.target as HTMLInputElement).value) / 100; music.setVolume(settings.music); saveSettings(settings); };
  $('s-wipe').onclick = () => {
    if (!confirm('문제집 / 도감 / 튜토리얼 기록을 모두 지울까요? 되돌릴 수 없습니다.')) return;
    for (const k of ['v1:book', 'v1:codex', 'v1:seals', 'tutorial']) store.del(k);
    book = {}; codex = {}; seenSeals = []; buildLogo(); toast('기록을 지웠습니다');
  };
  $('s-back').onclick = back;
  settingsBack = back;
}
let settingsBack: (() => void) | null = null;

// ── menu & keys ──────────────────────────────────────────────────────────
function menu() {
  if (screen === 'title' || screen === 'boot') return;
  if (match && screen === 'play') {
    $('screen').className = 'dim';
    $('screen').innerHTML = '<div class="panel dlg"><div class="ph"><span class="lbl">랭킹전</span></div><div class="pb"><h2>대국 중</h2><p class="sub">시계는 멈추지 않습니다.</p>'
      + '<div class="idx">' + row('m-back', '01', '계속', '', 'main') + row('m-set', '02', '설정', '') + row('m-resign', '03', plies < 2 ? '중단' : '기권', '') + '</div></div></div>';
    openPanel($('screen').firstElementChild!); wireRows($('screen'));
    $('m-back').onclick = clearScreen; $('m-set').onclick = () => openSettings(menu);
    $('m-resign').onclick = () => { clearScreen(); if (plies < 2) match?.abort(); else match?.resign(); };
    return;
  }
  if (screen === 'lesson') return lessonMenu();
  $('screen').className = 'dim';
  const inPuzzle = screen === 'puzzle';
  $('screen').innerHTML = '<div class="panel dlg"><div class="ph"><span class="lbl">일시 정지</span></div><div class="pb">'
    + (inPuzzle ? '<h2>No. ' + pad(puz!.id) + '</h2>' : '<h2>쉬는 시간</h2>')
    + (inPuzzle ? '' : '<div class="set" style="width:auto;margin-top:10px"><div class="line"><span class="lbl">규칙</span>' + segVariant() + '</div><div class="line"><span class="lbl">상대</span>' + segLevel() + '</div></div>')
    + '<div class="idx">' + row('m-back', '01', '계속', '', 'main')
    + (inPuzzle ? row('m-reset', '02', '처음 배치로', '⌫') + row('m-book', '03', '문제집', '') : row('m-new', '02', '새 판', '') + row('m-tut', '03', '실험 노트', ''))
    + row('m-set', '04', '설정', '') + row('m-home', '05', '처음으로', '') + '</div></div></div>';
  openPanel($('screen').firstElementChild!); wireRows($('screen'));
  $('m-back').onclick = clearScreen;
  if (inPuzzle) { $('m-reset').onclick = () => { clearScreen(); if (!busy) resetPuzzle(); }; $('m-book').onclick = () => openBook(puz!.tier, puz!.id); }
  else { $('m-new').onclick = newGame; $('m-tut').onclick = controls; wireSegs(newGame); }
  $('m-set').onclick = () => openSettings(menu);
  $('m-home').onclick = () => title(true);
}
/** During the tutorial the menu cannot lead anywhere else (only once the notebook has been finished before). */
function lessonMenu() {
  $('screen').className = 'dim';
  $('screen').innerHTML = '<div class="panel dlg"><div class="ph"><span class="lbl">실험 노트</span></div><div class="pb"><h2>잠시 멈춤</h2>'
    + '<div class="idx">' + row('m-back', '', '계속', '', 'main') + row('m-again', '', '이 실험 다시', '') + row('m-set', '', '설정', '')
    + (tutorialDone() ? row('m-home', '', '노트 덮기', '') : '') + '</div></div></div>';
  openPanel($('screen').firstElementChild!); wireRows($('screen'));
  $('m-back').onclick = clearScreen;
  $('m-again').onclick = () => { clearScreen(); expPhase === 'ask' ? controls() : experiment(exp); };
  $('m-set').onclick = () => openSettings(lessonMenu);
  if (tutorialDone()) $('m-home').onclick = () => title(true);
}
$('btn-menu').onclick = menu;
for (const id of ['screen', 'note']) new MutationObserver(() => riders($(id))).observe($(id), { childList: true });
$('btn-pyr').onclick = () => togglePyramid();
$('btn-reset').onclick = () => { if (!busy && screen === 'puzzle') resetPuzzle(); };
$('btn-aim').onclick = () => { aimOn = !aimOn; stage.airOn = aimOn; settings.aim = aimOn; saveSettings(settings); $('btn-aim').classList.toggle('on', aimOn); drawSelection(); };
$('btn-aim').classList.toggle('on', aimOn); stage.airOn = aimOn;
$('btn-view').onclick = () => toggleView();
// a game, not a page: no browser context menu, no dragging images or text out, no Tab walking through the buttons
const inField = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, [contenteditable]');
document.addEventListener('contextmenu', e => { if (!inField(e.target)) e.preventDefault(); });
document.addEventListener('dragstart', e => { if (!inField(e.target)) e.preventDefault(); });
document.addEventListener('selectstart', e => { if (!inField(e.target)) e.preventDefault(); });
document.addEventListener('keydown', e => { if (e.key === 'Tab' && !inField(e.target)) e.preventDefault(); }, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Alt' && screen === 'title' && !$('screen').classList.contains('dim')) { e.preventDefault(); stage.camLocked = !stage.camLocked; if (stage.camLocked) stage.resetCamera(); toast(stage.camLocked ? '시점을 고정했습니다' : '자유 시점입니다. 드래그해서 돌려 보세요'); return; }
  if (document.getElementById('intro')) return;
  // the listening room is entered and left by the lift: no key does anything while it moves (Esc used to open the pause menu)
  if (screen === 'shelf' && !document.getElementById('sh-back')) { e.preventDefault(); return; }
  if (e.key === 'Tab' && declRoute) { e.preventDefault(); cycleDecl(e.shiftKey ? -1 : 1); return; }
  if (e.key === 'Tab' && pending && routes.length > 1) { e.preventDefault(); cycleRoute(e.shiftKey ? -1 : 1); return; }
  const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea');
  if (typing && e.key !== 'Escape') return;
  if ((e.key === 'v' || e.key === 'V') && !e.ctrlKey && !e.metaKey && screen !== 'boot' && screen !== 'shelf') { toggleView(); return; }
  if (e.key === 'Escape' && stage.spectate) { toggleView(false); return; }
  if ((e.key === 'l' || e.key === 'L') && !e.ctrlKey && !e.metaKey && stage.world === 'lab' && screen !== 'shelf') { stage.setMood(!stage.moody); return; }
  const overlay = !!$('screen').innerHTML;
  if (screen === 'workshop' && document.querySelector('#screen.bench') && workshop.key(e)) { e.preventDefault(); return; }
  if (e.key === 'Escape') {
    if (cancelPromotion) { cancelPromotion(); return; }
    if (document.getElementById('wk-back')) { $('wk-back').click(); return; }
    if (workPlay && document.getElementById('wk-leave')) { $('wk-leave').click(); return; }
    if (document.querySelector('.shell') || (overlay && document.getElementById('s-back') && settingsBack)) {
      const back = document.getElementById('b-back') ?? document.getElementById('cx-back') ?? document.getElementById('s-back');
      back?.click(); return;
    }
    if (document.getElementById('g-back')) { $('g-back').click(); return; }
    if (document.getElementById('l-back')) { $('l-back').click(); return; }
    if (document.getElementById('c-back')) { $('c-back').click(); return; }
    if (document.getElementById('og-back')) { $('og-back').click(); return; }
    if (document.getElementById('g-out')) { $('g-out').click(); return; }
    if (document.getElementById('n-back')) { $('n-back').click(); return; }
    if (document.getElementById('sh-back')) { $('sh-back').click(); return; }
    if (overlay && screen !== 'title' && screen !== 'over') { clearScreen(); return; }
    if (screen === 'puzzle' && pz.from >= 0) { pz.from = -1; drawSelection(); return; }
    if (selected >= 0) { selected = -1; drawSelection(); } else menu();
  } else if (e.key === 'Enter') {
    const b = document.getElementById('b-go') ?? document.getElementById('g-go') ?? document.getElementById('n-next') ?? document.getElementById('s-next');
    if (b && !(b as HTMLButtonElement).disabled && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); b.click(); }
    else if (screen === 'puzzle' && puz?.seals.includes('宣') && !overlay) void runDeclared();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const rows = [...document.querySelectorAll<HTMLButtonElement>('#screen .row, #note .row')];
    if (!rows.length) return;
    e.preventDefault();
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length].focus(); sound.hover();
  } else if (overlay) return;
  else if (e.key === ' ') { e.preventDefault(); togglePyramid(); }
  else if (e.key === 'Backspace') { e.preventDefault(); if (screen === 'puzzle' && !busy) { if (puz?.seals.includes('宣') && pz.declared.length) { pz.declared.pop(); renderTape(); drawSelection(); } else resetPuzzle(); } }
  else if (e.key.toLowerCase() === 'a') $('btn-aim').click();
  else if (e.key.toLowerCase() === 'r') stage.resetCamera();
});
stage.onSquare = (s, b) => { void onSquare(s, b); };
// the wheel picks between two cushion routes while they are on offer (otherwise it zooms)
let wheelAt = 0;
window.addEventListener('wheel', e => { if (declRoute) { e.preventDefault(); e.stopPropagation(); if (performance.now() - wheelAt > 280) { wheelAt = performance.now(); cycleDecl(e.deltaY > 0 ? 1 : -1); } return; } if (pending && routes.length > 1) { e.preventDefault(); e.stopPropagation(); if (performance.now() - wheelAt > 280) { wheelAt = performance.now(); cycleRoute(e.deltaY > 0 ? 1 : -1); } } }, { capture: true, passive: false });
stage.onHover = onHover;
buildLogo();
void boot();

if (import.meta.env.DEV) Object.assign(window, { shou: {
  stage, music, playEnding, goWorld, resetBoard, get deck() { return deck; }, openShelf, openOnline, faceOff, get pos() { return pos; }, newGame, experiment, controls, title, commit, onSquare, openBook, openCodex, openPuzzle, PUZZLES, register,
  click: (s: string) => onSquare(parse(s), 0), hover: (s: string) => onHover(parse(s)),
  pick: (o: number) => (document.querySelector('[data-o="' + o + '"]') as HTMLButtonElement)?.click(),
  setMode: (m: Mode) => { mode = m; }, setVariant: (v: Variant) => { variant = v; }, legal: () => legal(pos, mode), unlockAll: () => store.set('v1:allopen', '1'),
  get book() { return book; }, get codex() { return codex; },
  load: (fen: string) => { newGame(); resetBoard(fen); }, wallet, purse,
  /** dev: photograph the shop's thumbnails (thumbs.ts) */
  photograph: async (only?: string[]) => (await import('./thumbs')).photograph(stage, look, only),
} });

// ── developer mode (the telephone, 3757) ─────────────────────────────────
/** The problem's solution drawn in chalk, step by step (straight or bent at the rim), with its numbers. */
function showAnswer(): string | null {
  if (screen !== 'puzzle' || !puz) return null;
  const c = stage.chalk; c.remove('dev'); c.layer = 'dev';
  let p = puz.goal.type === 'mate' ? pos : fromFen(puz.fen);
  const ms: string[] = [];
  for (const [i, u] of (puz.goal.type === 'mate' ? puz.solution.slice(0, 1) : puz.solution).entries()) {
    const m = findMove(puz.goal.type === 'mate' ? legal(p, 'clash') : targetMoves(p), u); if (!m) break;
    const pts: [number, number][] = m.via !== undefined ? [[X(m.from), Z(m.from)], [X(m.via), Z(m.via)], [X(m.to), Z(m.to)]] : [[X(m.from), Z(m.from)], [X(m.to), Z(m.to)]];
    c.route(pts, { color: '#7fe0b0', dur: 300, delay: i * 400, alpha: .95 });
    c.text('①②③'[i], [pts[pts.length - 1][0] + .32, pts[pts.length - 1][1] - .3], { size: .4, color: '#7fe0b0', dur: 0, delay: i * 400 });
    ms.push(name(m.from) + '→' + name(m.to) + (m.via !== undefined ? '(' + name(m.via) + ' 쿠션)' : ''));
    if (puz.goal.type !== 'mate') p = targetStep(p, m).pos;
  }
  c.layer = '';
  return '답: ' + ms.join(', ');
}
const devHooks: DevHooks = {
  sound, toast,
  openAllTiers: () => store.set('v1:allopen', '1'),
  solveCurrent: () => { if (!puz) return null; const r = rec(puz.id); r.solved ??= Date.now(); saveBook(book); return puz.id + '번을 해결로 표시했습니다'; },
  solveAll: () => { for (const p of PUZZLES) { const r = rec(p.id); r.solved ??= Date.now(); } saveBook(book); },
  resetBook: () => { book = {}; saveBook(book); },
  unlockAllRecords: () => { for (const t of OST) heard.add(t.no); store.set('v1:ost', JSON.stringify([...heard])); },
  discoverAll: () => { for (const e of ENTRIES) codex[e.id] ??= { t: Date.now(), n: 1, where: '개발자' }; saveCodex(codex); },
  finishTutorial: () => store.set('tutorial', '1'),
  showAnswer,
  openPuzzle: id => { const p = PUZZLES.find(x => x.id === id); if (!p) return false; void openPuzzle(p); return true; },
  setAutoAnswer: on => { if (on) showAnswer(); else stage.chalk.remove('dev'); },
  loadFen: fen => { try { const p = fromFen(fen); if (p.board.filter(Boolean).length < 2) return null; newGame(); resetBoard(fen); return '판을 불러왔습니다'; } catch { return null; } },
  currentFen: () => toFen(pos),
  worlds: WORLDS.map(w => ({ id: w.id, name: w.name })),
  goWorld: id => void goWorld(id as WorldId, true),
  playEnding: () => void playEnding(),
  toggleFps: () => { settings.fps = !settings.fps; saveSettings(settings); stage.showPerf(settings.fps); return settings.fps; },
  freeCamera: () => { stage.camLocked = !stage.camLocked; if (stage.camLocked) stage.resetCamera(); return !stage.camLocked; },
  liftTest: () => { if (stage.lift.h < 0 || screen === 'shelf') return; void (async () => { stage.lift.glow(1); await stage.liftTo(-stage.lift.travel, 5600); await wait(800); await stage.liftTo(0, 5600); stage.lift.glow(0); })(); },
  health: async () => { if (!SERVER_URL) return '이 빌드에는 서버 주소가 없습니다'; try { const r = await fetch(SERVER_URL + '/healthz', { cache: 'no-store' }); return JSON.stringify(await r.json(), null, 1); } catch (e) { return '응답 없음: ' + (e instanceof Error ? e.message : String(e)); } },
};
stage.onPhone = () => { sound.tick(); dial(devHooks, () => devPanel(devHooks)); };
document.addEventListener('keydown', e => { if (e.key === 'F2' && devOn()) { e.preventDefault(); devPanel(devHooks); } });

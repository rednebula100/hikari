// Sleeves and labels for the 14 records, drawn in code. One collection: the same square format, the number in the
// same corner, the same 「衝 Original Soundtrack」 band; each record gets its own colours and its own motif.
import { type Track, COMPOSER, fmtDur } from '../content/ost';

interface Art { bg: [string, string]; ink: string; accent: string; motif: (g: CanvasRenderingContext2D, s: number, r: () => number) => void }
const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const TAU = Math.PI * 2;

const ART: Record<number, Art> = {
  // 衝: the glyph itself in brass on near-black, a red frame (the game's mark)
  1: { bg: ['#0b0c0e', '#17110c'], ink: '#ece6d6', accent: '#e0301e', motif: (g, s) => {
    g.strokeStyle = '#e0301e'; g.lineWidth = s * .012; g.strokeRect(s * .2, s * .2, s * .6, s * .6);
    g.fillStyle = '#c9a35a'; g.font = '500 ' + s * .42 + 'px Hahmlet, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('衝', s * .5, s * .53);
  } },
  // the night lab: a lamp's cone over a grid
  2: { bg: ['#0a0a0c', '#1c140c'], ink: '#ece3cf', accent: '#ffc98a', motif: (g, s) => {
    g.strokeStyle = 'rgba(236,227,207,.08)'; g.lineWidth = 1; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(s * i / 8, s * .55); g.lineTo(s * i / 8, s); g.stroke(); g.beginPath(); g.moveTo(0, s * .55 + s * .45 * i / 8); g.lineTo(s, s * .55 + s * .45 * i / 8); g.stroke(); }
    const cone = g.createLinearGradient(0, s * .15, 0, s * .8); cone.addColorStop(0, 'rgba(255,201,138,.55)'); cone.addColorStop(1, 'rgba(255,201,138,0)');
    g.fillStyle = cone; g.beginPath(); g.moveTo(s * .47, s * .2); g.lineTo(s * .53, s * .2); g.lineTo(s * .78, s * .8); g.lineTo(s * .22, s * .8); g.fill();
    g.fillStyle = '#ffe2b8'; g.beginPath(); g.arc(s * .5, s * .2, s * .025, 0, TAU); g.fill();
  } },
  // drift: horizontal swells under a low sun
  3: { bg: ['#1a1016', '#e07a4a'], ink: '#fff1e0', accent: '#ffd18a', motif: (g, s) => {
    g.fillStyle = '#ffd18a'; g.beginPath(); g.arc(s * .5, s * .5, s * .14, 0, TAU); g.fill();
    for (let i = 0; i < 9; i++) { const y = s * (.55 + i * .05); g.strokeStyle = 'rgba(20,10,20,' + (.35 + i * .06) + ')'; g.lineWidth = s * .018; g.beginPath(); for (let x = 0; x <= s; x += 4) g.lineTo(x, y + Math.sin(x / s * TAU * (2 + i * .3) + i) * s * .01); g.stroke(); }
  } },
  // nocturne: soft cloud banks under a moon
  4: { bg: ['#060a18', '#22304e'], ink: '#e6ecff', accent: '#c3dcff', motif: (g, s, r) => {
    g.fillStyle = '#eef2ff'; g.beginPath(); g.arc(s * .7, s * .3, s * .07, 0, TAU); g.fill();
    for (let i = 0; i < 26; i++) { const x = r() * s, y = s * (.55 + r() * .3), rr = s * (.06 + r() * .1); const c = g.createRadialGradient(x, y, 0, x, y, rr); c.addColorStop(0, 'rgba(200,215,255,.22)'); c.addColorStop(1, 'rgba(200,215,255,0)'); g.fillStyle = c; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill(); }
  } },
  // absolute zero: vertical aurora ribbons over ice
  5: { bg: ['#020810', '#0d2a2e'], ink: '#e4fff6', accent: '#7affc8', motif: (g, s) => {
    for (let i = 0; i < 5; i++) { const x0 = s * (.18 + i * .16); const c = g.createLinearGradient(0, s * .15, 0, s * .7); c.addColorStop(0, 'rgba(122,255,200,0)'); c.addColorStop(.5, 'rgba(122,255,200,' + (.25 + i % 2 * .15) + ')'); c.addColorStop(1, 'rgba(122,180,255,0)');
      g.fillStyle = c; g.beginPath(); g.moveTo(x0, s * .15); for (let y = s * .15; y < s * .7; y += 6) g.lineTo(x0 + Math.sin(y / s * 9 + i) * s * .04, y); for (let y = s * .7; y > s * .15; y -= 6) g.lineTo(x0 + s * .05 + Math.sin(y / s * 9 + i + .6) * s * .04, y); g.fill(); }
    g.fillStyle = 'rgba(220,240,255,.12)'; g.fillRect(0, s * .78, s, s * .22);
  } },
  // inertia: an ellipse family round a small star
  6: { bg: ['#05050a', '#151530'], ink: '#eae6ff', accent: '#ffb35c', motif: (g, s) => {
    g.save(); g.translate(s * .5, s * .48); g.rotate(-.35);
    for (let i = 1; i <= 6; i++) { g.strokeStyle = 'rgba(234,230,255,' + (.42 - i * .05) + ')'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, 0, s * .06 * i, s * .025 * i, 0, 0, TAU); g.stroke(); }
    g.fillStyle = '#ffb35c'; g.beginPath(); g.arc(s * .06 * 4, 0, s * .018, 0, TAU); g.fill(); g.restore();
    g.fillStyle = '#fff5d8'; g.beginPath(); g.arc(s * .5, s * .48, s * .03, 0, TAU); g.fill();
  } },
  // beyond causality: the pinwheel spiral of WR 104
  7: { bg: ['#050208', '#2a0c24'], ink: '#ffe9f4', accent: '#ff6ab0', motif: (g, s) => {
    g.save(); g.translate(s * .5, s * .48);
    for (let arm = 0; arm < 2; arm++) { g.strokeStyle = arm ? 'rgba(255,170,90,.6)' : 'rgba(255,106,176,.7)'; g.lineWidth = s * .014; g.beginPath(); for (let t = 0; t < 14; t += .05) { const rr = s * .012 * t * 2.2, a = t + arm * Math.PI; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.stroke(); }
    g.restore();
  } },
  // lights out: one small circle of light, everything else dark
  8: { bg: ['#020202', '#090605'], ink: '#d8cdb8', accent: '#ffc98a', motif: (g, s) => {
    const c = g.createRadialGradient(s * .5, s * .52, 0, s * .5, s * .52, s * .22); c.addColorStop(0, 'rgba(255,201,138,.5)'); c.addColorStop(1, 'rgba(255,201,138,0)');
    g.fillStyle = c; g.beginPath(); g.arc(s * .5, s * .52, s * .22, 0, TAU); g.fill();
  } },
  // gambit: a chessboard slab in perspective under a stage light
  9: { bg: ['#0a0503', '#3a0f0c'], ink: '#ffe9d0', accent: '#d8362a', motif: (g, s) => {
    g.save(); g.translate(s * .5, s * .6); g.transform(1, 0, -.5, .45, 0, 0);
    for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) { g.fillStyle = (x + y) % 2 ? 'rgba(236,227,207,.85)' : 'rgba(20,10,6,.9)'; g.fillRect((x - 3) * s * .06, (y - 3) * s * .06, s * .06, s * .06); }
    g.restore();
    const c = g.createLinearGradient(0, 0, 0, s * .6); c.addColorStop(0, 'rgba(255,220,170,.0)'); c.addColorStop(1, 'rgba(255,220,170,.18)'); g.fillStyle = c; g.beginPath(); g.moveTo(s * .45, 0); g.lineTo(s * .55, 0); g.lineTo(s * .75, s * .6); g.lineTo(s * .25, s * .6); g.fill();
  } },
  // sudden death: rings cracking apart
  10: { bg: ['#080202', '#2c0606'], ink: '#ffe0d8', accent: '#ff4a2a', motif: (g, s, r) => {
    for (let i = 1; i <= 4; i++) { g.strokeStyle = i === 4 ? '#ff4a2a' : 'rgba(255,224,216,.35)'; g.lineWidth = s * .012; for (let k = 0; k < 10; k++) { const a = k / 10 * TAU + r() * .2; g.beginPath(); g.arc(s * .5, s * .5, s * .07 * i, a, a + TAU / 10 - .08 - r() * .1); g.stroke(); } }
  } },
  // checkmate: a big-band sunburst
  11: { bg: ['#1a0e02', '#6a3a08'], ink: '#fff4d8', accent: '#ffcc4a', motif: (g, s) => {
    g.save(); g.translate(s * .5, s * .62);
    for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? 'rgba(255,204,74,.55)' : 'rgba(255,204,74,.12)'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, s * .6, Math.PI + i / 24 * Math.PI, Math.PI + (i + 1) / 24 * Math.PI); g.fill(); }
    g.restore(); g.fillStyle = '#fff4d8'; g.beginPath(); g.arc(s * .5, s * .62, s * .06, Math.PI, 0); g.fill();
  } },
  // rematch: slanted rain on a dark window
  12: { bg: ['#05070c', '#1a2230'], ink: '#dfe6f2', accent: '#8fb6ff', motif: (g, s, r) => {
    g.strokeStyle = 'rgba(143,182,255,.35)'; g.lineWidth = 1.2;
    for (let i = 0; i < 90; i++) { const x = r() * s * 1.2, y = r() * s, l = s * (.03 + r() * .06); g.beginPath(); g.moveTo(x, y); g.lineTo(x - l * .35, y + l); g.stroke(); }
  } },
  // paradox: an impossible triangle
  13: { bg: ['#0a0a0a', '#262018'], ink: '#f2ece0', accent: '#c8a464', motif: (g, s) => {
    g.save(); g.translate(s * .5, s * .52); g.lineWidth = s * .02; g.lineJoin = 'miter';
    const R = s * .22, P = [0, 1, 2].map(k => [Math.cos(-Math.PI / 2 + k * TAU / 3) * R, Math.sin(-Math.PI / 2 + k * TAU / 3) * R]);
    const Q = [0, 1, 2].map(k => [Math.cos(-Math.PI / 2 + k * TAU / 3) * R * .55, Math.sin(-Math.PI / 2 + k * TAU / 3) * R * .55]);
    ['#c8a464', '#8a6e3e', '#f2ece0'].forEach((c, k) => { g.fillStyle = c; g.beginPath(); g.moveTo(P[k][0], P[k][1]); g.lineTo(P[(k + 1) % 3][0], P[(k + 1) % 3][1]); g.lineTo(Q[(k + 1) % 3][0], Q[(k + 1) % 3][1]); g.lineTo(Q[k][0] * .7 + P[k][0] * .3, Q[k][1] * .7 + P[k][1] * .3); g.closePath(); g.globalAlpha = .9; g.fill(); });
    g.restore(); g.globalAlpha = 1;
  } },
  // after the last move: a single small 衝 far down in a lot of dark
  14: { bg: ['#030303', '#0c0a08'], ink: '#cbbfa6', accent: '#c9a35a', motif: (g, s) => {
    g.fillStyle = 'rgba(201,163,90,.8)'; g.font = '500 ' + s * .08 + 'px Hahmlet, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('衝', s * .5, s * .66);
    g.strokeStyle = 'rgba(203,191,166,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(s * .3, s * .74); g.lineTo(s * .7, s * .74); g.stroke();
  } },
};
const no2 = (n: number) => String(n).padStart(2, '0');

/** The front of a sleeve (square). A locked record is a plain black sleeve with only its number. */
export function sleeveArt(t: Track, size = 360, locked = false): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!, s = size;
  if (locked) {
    g.fillStyle = '#070707'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 1; g.strokeRect(s * .04, s * .04, s * .92, s * .92);
    g.fillStyle = 'rgba(236,227,207,.22)'; g.font = '600 ' + s * .09 + 'px Hahmlet, serif'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(no2(t.no), s * .08, s * .07);
    return c;
  }
  const a = ART[t.no], bg = g.createLinearGradient(0, 0, 0, s); bg.addColorStop(0, a.bg[0]); bg.addColorStop(1, a.bg[1]);
  g.fillStyle = bg; g.fillRect(0, 0, s, s);
  a.motif(g, s, rnd(t.no * 7919));
  // paper grain
  const r = rnd(t.no * 31);
  for (let i = 0; i < s * 6; i++) { g.fillStyle = r() < .5 ? 'rgba(255,255,255,.025)' : 'rgba(0,0,0,.05)'; g.fillRect(r() * s, r() * s, 1, 1); }
  // the shared frame: number top left, collection band top right, title and genre at the bottom
  g.textBaseline = 'top'; g.textAlign = 'left';
  g.fillStyle = a.ink; g.font = '600 ' + s * .09 + 'px Hahmlet, serif'; g.fillText(no2(t.no), s * .08, s * .07);
  g.textAlign = 'right'; g.font = '500 ' + s * .032 + 'px Hahmlet, serif'; g.fillStyle = a.accent; g.fillText('衝  ORIGINAL SOUNDTRACK', s * .92, s * .085);
  g.fillStyle = a.ink; g.globalAlpha = .5; g.fillRect(s * .08, s * .19, s * .84, 1); g.globalAlpha = 1;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillStyle = a.ink; g.font = '600 ' + (t.title.length > 14 ? s * .062 : s * .078) + 'px Hahmlet, serif'; g.fillText(t.title, s * .08, s * .86);
  g.globalAlpha = .7; g.font = '400 ' + s * .034 + 'px Hahmlet, serif'; g.fillText(t.genre + '   ' + fmtDur(t.dur), s * .08, s * .92); g.globalAlpha = 1;
  return c;
}

/** The record's paper label (drawn square, mapped onto the round centre): number, title, genre, running time. */
export function labelArt(t: Track, size = 512): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!, s = size, m = s / 2;
  const a = ART[t.no];
  const bg = g.createRadialGradient(m, m, 0, m, m, m); bg.addColorStop(0, a.bg[1]); bg.addColorStop(1, a.bg[0]);
  g.fillStyle = bg; g.fillRect(0, 0, s, s);
  g.strokeStyle = a.accent; g.globalAlpha = .6; g.lineWidth = s * .006; g.beginPath(); g.arc(m, m, m * .93, 0, TAU); g.stroke(); g.globalAlpha = 1;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = a.ink;
  g.font = '500 ' + s * .05 + 'px Hahmlet, serif'; g.fillStyle = a.accent; g.fillText('衝  ORIGINAL SOUNDTRACK', m, s * .2);
  g.fillStyle = a.ink; g.font = '600 ' + s * .1 + 'px Hahmlet, serif'; g.fillText(no2(t.no), m, s * .32);
  g.font = '600 ' + (t.title.length > 14 ? s * .065 : s * .085) + 'px Hahmlet, serif'; g.fillText(t.title, m, s * .68);
  g.globalAlpha = .75; g.font = '400 ' + s * .042 + 'px Hahmlet, serif'; g.fillText(t.genre, m, s * .77);
  g.fillText(fmtDur(t.dur) + '   33⅓', m, s * .84); g.globalAlpha = .5; g.font = '400 ' + s * .036 + 'px Hahmlet, serif'; g.fillText(COMPOSER, m, s * .9);
  g.globalAlpha = 1;
  // spindle hole
  g.fillStyle = '#000'; g.beginPath(); g.arc(m, m, s * .035, 0, TAU); g.fill();
  return c;
}

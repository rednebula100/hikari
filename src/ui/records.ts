// The fourteen records as objects you can hold: a sleeve, its back with the liner notes, the disc and its label.
// One collection in the manner of the 1950s jazz sleeves (a two-colour photograph, a slab of colour, big condensed
// type, a catalogue number); the photographs were taken inside the game (tools/stills → tools/bake-covers.py).
import { type Track, COMPOSER, fmtDur } from '../content/ost';

/** layout, slab colour, slab ink; three layouts keep the shelf from looking stamped out */
const LOOK: Record<number, { lay: 'a' | 'b' | 'c'; slab: string; ink: string }> = {
  1: { lay: 'c', slab: '#0b0806', ink: '#e9c98a' }, 2: { lay: 'a', slab: '#e0301e', ink: '#140c07' },
  3: { lay: 'b', slab: '#ffb27a', ink: '#071426' }, 4: { lay: 'a', slab: '#c9dcff', ink: '#050b1f' },
  5: { lay: 'c', slab: '#020a0a', ink: '#9dffd8' }, 6: { lay: 'b', slab: '#9cc8ff', ink: '#02040c' },
  7: { lay: 'a', slab: '#ff9ad0', ink: '#12041a' }, 8: { lay: 'c', slab: '#050302', ink: '#ffb35c' },
  9: { lay: 'b', slab: '#d8362a', ink: '#fff0cf' }, 10: { lay: 'a', slab: '#ff6a4a', ink: '#0a0101' },
  11: { lay: 'b', slab: '#ffd38a', ink: '#120904' }, 12: { lay: 'c', slab: '#05080e', ink: '#b8c8de' },
  13: { lay: 'a', slab: '#f4f1ea', ink: '#000000' }, 14: { lay: 'c', slab: '#030302', ink: '#e8dcc2' },
};
const no2 = (n: number) => String(n).padStart(2, '0');
export const coverUrl = (no: number) => import.meta.env.BASE_URL + 'covers/' + no2(no) + '.jpg';
const esc = (t: string) => t.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

/** The front of a sleeve (HTML: crisp type at any size). A record not yet found is a black sleeve under cellophane. */
export function sleeveHtml(t: Track, open: boolean): string {
  if (!open) return '<div class="sv locked"><span class="cat">SHOU-' + no2(t.no) + '</span><i class="cello"></i></div>';
  const L = LOOK[t.no], big = t.no === 1;
  const title = '<b class="ti' + (big ? ' glyph' : '') + (t.title.length > 12 ? ' long' : '') + '">' + esc(t.title) + '</b>';
  const slab = '<div class="slab"><span class="cat">SHOU-' + no2(t.no) + '</span>' + title + '<span class="ge">' + esc(t.genre) + '</span></div>';
  return '<div class="sv lay-' + L.lay + '" style="--slab:' + L.slab + ';--sink:' + L.ink + '">'
    + '<img class="ph" alt="" draggable="false" src="' + coverUrl(t.no) + '">' + slab
    + '<span class="ost">衝  ORIGINAL SOUNDTRACK</span><i class="sheen"></i></div>';
}

/** The back: liner notes in the house style. */
export function backHtml(t: Track, how: string): string {
  const L = LOOK[t.no];
  return '<div class="sv back" style="--slab:' + L.slab + ';--sink:' + L.ink + '">'
    + '<div class="bk-h"><span>SHOU-' + no2(t.no) + '</span><span>33⅓ RPM</span></div>'
    + '<b class="bk-t">' + esc(t.title) + '</b>'
    + '<dl><dt>장르</dt><dd>' + esc(t.genre) + '</dd><dt>쓰이는 곳</dt><dd>' + esc(t.role) + '</dd><dt>재생 시간</dt><dd>' + fmtDur(t.dur) + '</dd><dt>작곡, 연주</dt><dd>' + COMPOSER + '</dd></dl>'
    + '<p class="bk-n">' + esc(how) + '</p>'
    + '<div class="bk-f"><span>衝  ORIGINAL SOUNDTRACK</span><span>' + no2(t.no) + ' / 14</span></div></div>';
}

/** The disc as a flat object (the sleeve hands it to the turntable). */
export function discHtml(t: Track): string {
  return '<div class="disc"><i class="grooves"></i><i class="shine"></i><span class="lab" style="--slab:' + LOOK[t.no].slab + '"><img alt="" draggable="false" src="' + coverUrl(t.no) + '"><b>' + esc(t.title) + '</b></span></div>';
}

/** The paper label of the 3D record: the cover photograph in a circle with the number, title, genre and time. */
export async function labelArt(t: Track, size = 1024): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!, m = size / 2, L = LOOK[t.no];
  const img = new Image(); img.src = coverUrl(t.no); await img.decode().catch(() => {});
  g.save(); g.beginPath(); g.arc(m, m, m, 0, Math.PI * 2); g.clip();
  if (img.naturalWidth) g.drawImage(img, 0, 0, size, size); else { g.fillStyle = L.slab; g.fillRect(0, 0, size, size); }
  // a slab across the lower half carries the text, like the sleeve
  g.fillStyle = L.slab; g.globalAlpha = .92; g.fillRect(0, size * .6, size, size * .4); g.globalAlpha = 1;
  g.restore();
  g.textAlign = 'center'; g.fillStyle = L.ink;
  g.font = '700 ' + size * .05 + 'px Archivo, sans-serif'; g.fillText('SHOU-' + no2(t.no) + '   33⅓', m, size * .68);
  g.font = '800 ' + (t.title.length > 12 ? size * .062 : size * .085) + 'px Archivo, Hahmlet, sans-serif'; g.fillText(t.title.toUpperCase(), m, size * .77);
  g.font = '500 ' + size * .04 + 'px Archivo, sans-serif'; g.fillText(t.genre + '   ' + fmtDur(t.dur), m, size * .84);
  g.font = '500 ' + size * .034 + 'px Archivo, sans-serif'; g.globalAlpha = .7; g.fillText(COMPOSER, m, size * .9); g.globalAlpha = 1;
  g.fillStyle = '#000'; g.beginPath(); g.arc(m, m, size * .032, 0, Math.PI * 2); g.fill();
  return c;
}

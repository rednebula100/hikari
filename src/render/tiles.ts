// v1.8 타일: each tile is a window. What lies under the board (a sky, a watch movement, glacier ice, the sea, a black
// hole, ink in water, a frozen lake, a terrarium, enamel over gold foil) is drawn in the tile's own shader by looking
// along the camera ray into the space below the surface: layers at real depths move against each other as the camera
// moves (interior mapping and parallax, after Joost van Dongen 2008 and the parallax-layer technique of games), so the
// depth is seen, not painted. The tile surface stays a physical material (glass, enamel, stone) with real reflections
// and the lamp's shadows (the interior light is darkened by the same shadow map).
//
// One material per style serves all 64 tiles: light and dark squares are told apart in the shader by the square's
// parity, so the editor's light and dark tints are uniforms, and a style costs one program.
import * as T from 'three'
import { patch, tex } from './fxlib'

export type TileStyle = 'marble' | 'wood' | 'obsidian' | 'jade' | 'observatory' | 'clockwork' | 'glacier' | 'abyss' | 'horizon' | 'ink' | 'aurora' | 'terrarium' | 'noel' | 'deepspace'
/** How a style arrives (spec §15-c): tiles that turn over, a reveal with its own edge, or a mechanism reassembled. */
export type Arrival = 'flip' | 'shuffle' | 'assemble' | 'iris' | 'frost' | 'tide' | 'swallow' | 'bleed' | 'curtain' | 'grow' | 'spiral'
export const ARRIVAL: Record<TileStyle, Arrival> = {
  marble: 'flip', wood: 'flip', obsidian: 'flip', jade: 'flip', observatory: 'iris', clockwork: 'assemble', glacier: 'frost',
  abyss: 'tide', horizon: 'swallow', ink: 'bleed', aurora: 'curtain', terrarium: 'grow', noel: 'shuffle', deepspace: 'spiral',
}
/** The colour of a reveal's edge, per style. */
const EDGE: Partial<Record<TileStyle, number>> = { observatory: 0xffd9a0, glacier: 0xdff6ff, abyss: 0x9ff0ff, horizon: 0xffb070, ink: 0xe0c070, aurora: 0x8affc8, terrarium: 0xc8ff9a, deepspace: 0xcfe2ff }
const REVEAL_MODE: Partial<Record<Arrival, number>> = { iris: 1, frost: 2, tide: 3, swallow: 4, bleed: 5, curtain: 6, grow: 7, spiral: 8 }

// shared GLSL: the square under a fragment and the camera ray into the space below it
const FRAME = /* glsl */`
  vec2 B = vWp.xz + 4.; vec2 cell = floor(B), tu = fract(B);
  float lit = mod(cell.x + cell.y, 2.) < .5 ? 1. : 0.;
  float edge = min(min(tu.x, 1. - tu.x), min(tu.y, 1. - tu.y));
  float seed = h21(cell + 17.);
  vec3 V = normalize(vWp - cameraPosition);
  float ty = max(-V.y, .07);
  #define AT(d) (vWp.xz + V.xz * ((d) / ty))
  vec3 alb = vec3(.5); float rgh = .3, mtl = 0.; vec3 glow = vec3(0.);
`
// every style ends here: tints, the reveal mask of an arrival, then the material's own inputs
const OUT = /* glsl */`
  vec3 tint = mix(uTintD, uTintL, lit); alb *= tint; glow *= tint;
  float shouRev = 1.;
  if (uRev.x < 1.5) {
    float m = 0., pr = uRev.x; vec2 c = B - 4.; float r = length(c);
    int md = int(uRev.y + .5);
    if (md == 1) m = pr * 6.4 - r - .25 * fbm2(B * 2.);
    else if (md == 2) m = pr * 6.6 - r - .55 * voro2(B * 3.1).y * 2. - .2 * fbm2(B * 9.);
    else if (md == 3) m = pr * 10.5 - (B.x + .35 * sin(B.y * 1.7 + uTime * 2.)) - .3 * fbm2(B * 4. + uTime);
    else if (md == 4) { float a = atan(c.y, c.x); m = r + .5 * sin(a * 2. - r * 1.5) + .6 - (1. - pr) * 7.2; }
    else if (md == 5) { float n = fbm2(B * .9) ; m = pr * 1.9 - (n + .35 * fbm2(B * 5.)) ; m *= 6.; }
    else if (md == 6) m = pr * 11. - (B.y + 1.2 * sin(B.x * .9 + 1.3) + .4 * fbm2(B * 2.5)) - .5;
    else if (md == 7) { float d = min(min(B.x, 8. - B.x), min(B.y, 8. - B.y)); m = pr * 5.2 - d - .45 * fbm2(B * 3.); }
    else if (md == 8) { float a = atan(c.y, c.x); float arm = fract(a / 6.2832 * 2. - log(r + .3) * .9); m = pr * 7.6 - r - arm * 1.8 - .2 * fbm2(B * 3.); }
    if (m < 0.) discard;
    float rim = 1. - smoothstep(0., .22, m);
    glow += uRevEdge * rim * rim * 2.6;
    shouRev = rim;
  }
`

// the night sky's moving parts, shared by the skies under the board (천문대, 심우주)
const SKY = /* glsl */`
// A constellation per cell: five stars, each on its own slow orbit (they never move as one sheet), joined one line
// after another as if drawn by hand: the pen runs from star to star, each star lights as the line reaches it, the
// figure holds, the lines fade, and later the cell draws again. The stars stay when the lines are gone.
vec3 constel(vec2 q, float t, vec3 lineC, vec3 starC, float share){
  vec2 id = floor(q), f = fract(q);
  if (h21(id + 21.) > share) return vec3(0.);
  float P = 11. + 7. * h21(id + 2.), u = fract(t / P + h21(id + 8.)), g = u * 9.;
  float hold = smoothstep(0., .03, u) * (1. - smoothstep(.72, .9, u));
  vec2 N0, N1, N2, N3, N4;
  for (int k = 0; k < 5; k++) { float fk = float(k); vec2 b = h22(id + fk * 1.73) * .7 + .15, w = .35 + h22(id + fk * 3.1 + 9.) * .5;
    vec2 n = b + .05 * vec2(sin(t * w.x + fk * 2.1 + id.x), cos(t * w.y + fk * 1.3 + id.y));
    if (k == 0) N0 = n; else if (k == 1) N1 = n; else if (k == 2) N2 = n; else if (k == 3) N3 = n; else N4 = n; }
  float line = 0., tip = 0., star = 0.;
  for (int k = 0; k < 4; k++) {
    vec2 p0 = k == 0 ? N0 : k == 1 ? N1 : k == 2 ? N2 : N3, p1 = k == 0 ? N1 : k == 1 ? N2 : k == 2 ? N3 : N4;
    vec2 pa = f - p0, ba = p1 - p0; float hh = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.), dr = clamp(g - float(k), 0., 1.);
    float dl = length(pa - ba * hh), aa = max(.0035, fwidth(dl) * 1.2);
    line = max(line, smoothstep(aa, 0., dl) * step(hh, dr) * step(.001, dr));
    tip = max(tip, smoothstep(.035, 0., length(f - p0 - ba * dr)) * step(.001, dr) * step(dr, .999)); }
  for (int k = 0; k < 5; k++) {
    vec2 n = k == 0 ? N0 : k == 1 ? N1 : k == 2 ? N2 : k == 3 ? N3 : N4;
    float lit = clamp(g - float(k) + 1., 0., 1.) * hold, r = length(f - n), tw = .75 + .25 * sin(t * (1.7 + float(k) * .6) + id.x * 3.);
    star = max(star, (smoothstep(.026, 0., r) * (.45 + .55 * lit) + smoothstep(.1, 0., r) * .22 * lit) * tw); }
  return lineC * line * hold * .55 + starC * (star * 2.2 + tip * hold * 2.6);
}
// meteors: a rare bright streak per cell, across and gone
vec3 meteors(vec2 q, float t){
  vec2 id = floor(q), f = fract(q);
  float P = 6. + 7. * h21(id + 4.), u = fract(t / P + h21(id + 1.));
  if (u > .09) return vec3(0.);
  float k = u / .09; vec2 dir = normalize(h22(id + 6.) - .5 + 1e-3);
  vec2 head = vec2(.5) - dir * .42 + (h22(id + 2.) - .5) * .25 + dir * .84 * k, pa = f - head;
  float along = dot(pa, -dir), across = abs(dot(pa, vec2(-dir.y, dir.x)));
  float tail = step(0., along) * (1. - smoothstep(0., .3, along)) * smoothstep(.006 + along * .01, 0., across);
  return vec3(.85, .92, 1.) * (tail * 1.6 + smoothstep(.018, 0., length(pa)) * 3.) * sin(k * 3.1416);
}
// a star field at one depth: every star keeps its own slow orbit, a few big ones carry diffraction spikes
vec3 stars(vec2 q, float t, float lay, float spikes){
  vec2 id = floor(q), f = fract(q) - .5; float s = h21(id + lay * 13.);
  vec2 o = (h22(id + 5.) - .5) * .6 + .07 * vec2(sin(t * (.15 + s * .5) + s * 40.), cos(t * (.13 + s * .4) + s * 31.));
  vec2 fo = f - o; float r = length(fo), big = step(.975, s);
  float core = smoothstep(.06 + big * .05, 0., r) * step(.5, s);
  float sp = 0.;
  if (big > .5 && spikes > .5) for (int k = 0; k < 3; k++) { float an = float(k) * 1.0472 + .26; vec2 dv = vec2(cos(an), sin(an));
    sp += smoothstep(.012, 0., abs(dot(fo, vec2(-dv.y, dv.x)))) * exp(-abs(dot(fo, dv)) * 6.); }
  float tw = .6 + .4 * sin(t * (1.1 + s * 4.) + s * 50.);
  return (core * tw + sp * .5 * (.8 + .2 * tw)) * mix(vec3(1., .84, .64), vec3(.66, .78, 1.), h21(id + 9.));
}
`
interface Spec { mat: T.MeshPhysicalMaterialParameters; body: string; maps?: Record<string, T.Texture> }
function specOf(style: TileStyle): Spec | null {
  switch (style) {
    case 'marble': return null
    // ── free: real textures, laid like a parquet (alternate squares turn the grain a quarter) ──
    case 'wood': return {
      mat: { clearcoat: .55, clearcoatRoughness: .18 },
      maps: { tL: tex('maple', 'c'), tD: tex('rosewood', 'c'), nL: tex('maple', 'n'), nD: tex('rosewood', 'n') },
      body: /* glsl */`
        vec2 g = (lit > .5 ? tu : tu.yx) * .5 + vec2(seed, h21(cell + 3.)) ;
        vec3 cL = texture2D(tL, g).rgb, cD = texture2D(tD, g * vec2(1., .7)).rgb;
        alb = mix(cD * vec3(.82, .72, .66), cL * vec3(1.05, .98, .9), lit); rgh = .42;
        alb *= .94 + .06 * smoothstep(.0, .02, edge);`,
    }
    case 'obsidian': return {
      mat: { clearcoat: 1, clearcoatRoughness: .03 },
      maps: { tB: tex('brass', 'c'), tM: tex('marble', 'c') },
      body: /* glsl */`
        vec3 gold = texture2D(tB, tu * .7 + seed).rgb * vec3(1.02, .86, .55);
        // obsidian: black glass with a smoke of grey inside and conchoidal ripples catching the light
        float smoke = fbm2(AT(.25) * 1.3 + seed * 9.);
        vec3 obs = vec3(.012, .012, .016) + vec3(.05, .045, .06) * smoothstep(.45, .8, smoke);
        alb = mix(obs, gold, lit); rgh = mix(.04, .28, lit); mtl = lit;
        glow = (1. - lit) * vec3(.08, .07, .1) * pow(texture2D(tM, AT(.4) * .3).r, 3.) * 1.4;`,
    }
    case 'jade': return {
      mat: { clearcoat: .8, clearcoatRoughness: .06, sheen: .25, sheenColor: new T.Color(0xfff6e6) },
      maps: { tJ: tex('jade', 'c'), tM: tex('marble', 'c') },
      body: /* glsl */`
        // jade is translucent: its colour comes from inside (two depths of the stone), ivory is dense and warm
        vec3 j1 = texture2D(tJ, AT(.05) * .45 + seed).rgb, j2 = texture2D(tJ, AT(.3) * .35 + seed * 2.).rgb;
        vec3 jade = (j1 * .55 + j2 * .45) * vec3(.55, .95, .7);
        float grain = fbm2(tu * vec2(3., 18.) + seed * 7.);
        vec3 ivory = vec3(.93, .88, .78) * (.92 + .08 * grain);
        alb = mix(jade * .55, ivory, lit); rgh = mix(.12, .32, lit);
        glow = (1. - lit) * jade * jade * .55;`,
    }
    // ── 천문대: a sky under the board, turning slowly about its centre ──
    case 'observatory': return {
      mat: { clearcoat: 1, clearcoatRoughness: .03 },
      body: /* glsl */`
        vec3 sky = vec3(0.);
        float spin = uTime * .012;
        // nebulae, far down, two veils
        for (int i = 0; i < 2; i++) {
          float d = i == 0 ? 2.4 : 5.;
          vec2 q = rot2(spin * (1.4 - float(i) * .5)) * AT(d);
          float n = fbm2(q * .21 + float(i) * 7.3), w = fbm2(q * .55 + n * 2.2 + float(i));
          vec3 c = mix(vec3(.16, .05, .3), vec3(.04, .22, .42), w);
          c = mix(c, vec3(.75, .32, .42), smoothstep(.62, .9, n * 1.35 * w + .1));
          sky += c * smoothstep(.36, .82, n) * (i == 0 ? .7 : .45);
        }
        // three layers of stars at different depths: they slide over one another as the camera moves
        for (int i = 0; i < 3; i++) {
          float d = .3 + float(i) * 1.1, sc = 7. - float(i) * 2.;
          vec2 q = rot2(spin) * AT(d) * sc;
          vec2 id = floor(q), f = fract(q) - .5; float s = h21(id + float(i) * 13.);
          vec2 o = (h22(id + 5.) - .5) * .7;
          float r = length(f - o), big = step(.965, s);
          float star = smoothstep(.07 + big * .09, 0., r) * step(.5, s) + big * .25 * smoothstep(.35, 0., r) * smoothstep(.06, 0., min(abs(f.x - o.x), abs(f.y - o.y)));
          float tw = .65 + .35 * sin(uTime * (1.3 + s * 4.) + s * 50.);
          sky += star * tw * mix(vec3(1., .84, .62), vec3(.62, .76, 1.), h21(id + 9.)) * (2.2 - float(i) * .55);
        }
        // constellations at a middle depth, drawn star to star in gold; meteors now and then
        sky += constel(rot2(spin) * AT(1.25) * .42, uTime, vec3(1., .8, .45), vec3(1., .9, .72), .55);
        sky += meteors(rot2(spin) * AT(.9) * .22, uTime);
        // the surface: dark squares are clear windows; light squares are lapis with gold flecks
        float fleck = step(.985, h21(floor(B * 90.))) * (.6 + .4 * sin(dot(V, vec3(40., 0., 33.)) + h21(floor(B * 90.)) * 9.));
        vec3 lapis = mix(vec3(.08, .14, .42), vec3(.16, .26, .62), fbm2(B * 3. + seed));
        alb = mix(vec3(.01, .012, .02), lapis * .7 + vec3(1., .8, .4) * fleck * .8, lit);
        rgh = mix(.04, .3, lit);
        glow = sky * mix(1., .22, lit) + lit * vec3(1., .78, .4) * fleck * .5;
        // gold seams between squares
        float seam = smoothstep(.016, .008, edge);
        alb = mix(alb, vec3(1., .76, .38), seam); mtl = seam; rgh = mix(rgh, .25, seam); glow *= 1. - seam;`,
    }
    // ── 심우주: the sky with the lamp off. Near black glass over a long way down: a faint galactic band cut by a
    // lane of dark dust, a far spiral galaxy here and there, stars that drift each on its own orbit (the bright ones with
    // the six spikes of a segmented mirror), constellations drawn in cold silver, meteors. The light squares are smoked
    // graphite engraved with a star chart's graticule; the seams are gunmetal. Little light, much depth. ──
    case 'deepspace': return {
      mat: { clearcoat: 1, clearcoatRoughness: .02 },
      body: /* glsl */`
        float t = uTime; vec3 sky = vec3(0.);
        // the galactic band, deepest, with its dust lane
        { vec2 q = AT(5.) + vec2(t * .012, t * .004);
          float across = q.y * .82 + q.x * .45 + 1.1 * fbm2(q * .12);
          float band = exp(-across * across * .09);
          float dust = smoothstep(.42, .72, fbm2(q * .5 + 1.4 * fbm2(q * .23 + 3.)));
          float cloud = fbm2(q * 1.1 + 7.);
          vec3 c = mix(vec3(.04, .05, .09), vec3(.2, .16, .13), cloud) * band;
          c += band * band * vec3(.5, .4, .3) * smoothstep(.55, .8, cloud) * .25;
          sky += c * (1. - dust * .92) * .6;
          sky += band * (1. - dust) * step(.92, h21(floor(q * 36.))) * .35 * vec3(.9, .93, 1.); }
        // a far spiral galaxy in some large cells, turning very slowly
        { vec2 q = AT(3.4) * .16; vec2 id = floor(q), f = fract(q) - .5;
          if (h21(id + 41.) > .5) { vec2 p = f - (h22(id) - .5) * .35; p = rot2(h21(id + 7.) * 6.28 + t * .03) * p; p.y /= .35 + .45 * h21(id + 3.);
            float r = length(p) * 10., a = atan(p.y, p.x);
            float arms = pow(.5 + .5 * cos(2. * a - 3.2 * log(r + .06)), 2.);
            float g = exp(-r * 1.1) * (.2 + .8 * arms) * .6 + exp(-r * 5.) * 1.6;
            sky += g * mix(vec3(.62, .72, 1.), vec3(1., .82, .6), exp(-r * 1.8)) * .28; } }
        // three depths of stars, each drifting on its own
        for (int i = 0; i < 3; i++) { float d = .45 + float(i) * 1.35, sc = 6.2 - float(i) * 1.7;
          sky += stars(AT(d) * sc + vec2(t * .01 * float(i + 1), 0.), t, float(i), i == 0 ? 1. : 0.) * (1.7 - float(i) * .45); }
        // constellations in cold silver, and meteors
        sky += constel(AT(1.6) * .34 + vec2(t * .006, 0.), t, vec3(.55, .72, 1.), vec3(.86, .93, 1.), .6);
        sky += meteors(AT(1.1) * .2, t * 1.1);
        // the surface: black glass windows; smoked graphite with a star chart's graticule
        vec2 cb = B - 4.; float rr = length(cb), an = atan(cb.y, cb.x);
        float circ = abs(fract(rr * .5) - .5) * 2., rad = abs(fract(an / .5236) - .5) * .5236 * rr;
        float aa = max(fwidth(rr) * 1.1, .0015);
        float grat = smoothstep(aa, 0., circ) + smoothstep(aa * 1.2, 0., rad) * step(.5, rr);
        grat += smoothstep(aa, 0., abs(cb.x)) + smoothstep(aa, 0., abs(cb.y));
        grat = clamp(grat, 0., 1.) * lit * .45;
        alb = mix(vec3(.003, .004, .007), vec3(.028, .03, .036), lit) + grat * vec3(.16, .17, .2);
        rgh = mix(.025, .1, lit); mtl = grat * .8;
        glow = sky * mix(1., .3, lit) + grat * vec3(.35, .45, .6) * .12;
        float seam = smoothstep(.011, .005, edge);
        alb = mix(alb, vec3(.3, .32, .35), seam); mtl = max(mtl, seam); rgh = mix(rgh, .3, seam); glow *= 1. - seam;`,
    }
    // ── 태엽: a watch movement under sapphire; equal wheels on a lattice really mesh (neighbours turn opposite ways,
    // half a tooth apart), the train ticks with the escapement, a balance wheel breathes under the centre ──
    case 'clockwork': return {
      mat: { clearcoat: 1, clearcoatRoughness: .02 },
      maps: { tS: tex('steel', 'c'), tB: tex('brass', 'c') },
      body: /* glsl */`
        float tick = floor(uTime * 3.) + smoothstep(0., .22, fract(uTime * 3.));
        vec3 L = normalize(vec3(.3, 1., .45));
        vec3 col = vec3(0.); float hit = 0.;
        // the base plate, deepest: perlage (overlapping polished circles) and jewels
        { vec2 q = AT(.46); vec2 g = q * 5.; vec2 id = floor(g), f = fract(g) - .5;
          float sw = .5 + .5 * sin(atan(f.y, f.x) * 2. + length(f) * 9. + h21(id) * 6.);
          col = texture2D(tS, q * .3).rgb * (.28 + .22 * sw) * vec3(.85, .9, .95); }
        // two wheel trains at two depths (deeper first), and the balance
        for (int layer = 0; layer < 2; layer++) {
          float d = layer == 0 ? .3 : .13, S = layer == 0 ? .86 : .5, N = layer == 0 ? 16. : 11.;
          vec2 q = AT(d) + (layer == 0 ? vec2(.21, .37) : vec2(.0, .0));
          vec2 g = floor(q / S), p = q - (g + .5) * S; float par = mod(g.x + g.y, 2.);
          float dir = par > .5 ? -1. : 1.;
          float ang = tick * (6.2831 / (N * 4.)) * (layer == 0 ? .5 : 1.);
          float a = atan(p.y, p.x) - dir * ang + par * 3.14159 / N, r = length(p), R = S * .5;
          float tooth = smoothstep(-.25, .25, cos(a * N));
          float outer = R * (.9 + .12 * tooth);
          float body = step(r, outer);
          // spokes and rim
          float rim = step(R * .7, r), spokes = smoothstep(.12, .09, abs(sin((a) * 2.5))) * step(r, R * .7);
          float hub = step(r, R * .2);
          float solid = body * max(max(rim, spokes), hub) * step(.32, h21(g + float(layer) * 7.));
          // the wheel above casts a soft shadow on what is under it (ambient occlusion by offset)
          if (solid > .5) {
            vec3 metal = layer == 0 ? texture2D(tS, q * .6).rgb * vec3(.8, .85, .92) : texture2D(tB, q * .6).rgb * vec3(1.08, .86, .5);
            float sun = .55 + .45 * sin(a * 40. + r * 30.);                     // a sunburst finish
            float bev = smoothstep(.022, 0., abs(r - outer)) + smoothstep(.02, 0., abs(r - R * .7)) * rim;
            vec2 nrm = normalize(p + 1e-4);
            float lam = .55 + .45 * dot(nrm, normalize(vec2(.3, .45)));
            col = metal * (.45 + .35 * sun) * (.8 + .4 * lam * bev) + bev * vec3(1., .9, .7) * .25;
            if (hub > .5) col = r < R * .07 ? vec3(.55, .04, .08) + vec3(.6, .2, .25) * smoothstep(.04, 0., length(p - vec2(-.01, .01))) : metal * .9; // a ruby jewel in the arbor
            col *= layer == 0 ? .7 : 1.;
          }
        }
        // the balance wheel: one big wheel under the board's centre, swinging; a hairspring coils in its middle
        { vec2 q = AT(.2); float r = length(q); float sw = sin(uTime * 3.1416 * 1.5) * 2.4;
          float a = atan(q.y, q.x) + sw;
          if (r < 1.3) {
            float ring = step(1.12, r) * step(r, 1.24), arms = smoothstep(.05, .02, abs(sin(a * 1.5))) * step(r, 1.13) * step(.2, r);
            float screws = step(length(vec2(mod(a, .5236) - .2618, 0.) * r + vec2(0., r - 1.18)), .05);
            float spring = smoothstep(.016, 0., abs(fract((r - a * .07 - .18) / .09) - .5) * .09) * step(.2, r) * step(r, .75);
            if (ring + arms > .5) col = texture2D(tB, q).rgb * vec3(1.1, .9, .55) * (.6 + .4 * sin(a * 30.));
            if (screws > .5 && ring > .5) col = vec3(.85, .75, .45);
            col = mix(col, vec3(.3, .38, .62), spring * .9);                    // a blued steel hairspring
            if (r < .09) col = vec3(.5, .04, .07);
          }
        }
        // light squares: a steel bridge over the movement with a round opening; dark squares: sapphire windows
        vec2 hc = vec2(.5) + (vec2(h21(cell + 2.), h21(cell + 4.)) - .5) * .2;
        float hole = length(tu - hc) - .29;
        vec3 plate = texture2D(tS, B * .5).rgb * vec3(.95, .97, 1.);
        float cot = .5 + .5 * sin((B.x + B.y) * 34.);                           // Côtes de Genève stripes
        plate *= .78 + .22 * cot;
        float screw = smoothstep(.05, .04, length(tu - vec2(.12, .88))) + smoothstep(.05, .04, length(tu - vec2(.88, .12)));
        vec3 screwC = vec3(.18, .25, .55) * (1. - smoothstep(.006, 0., abs(dot(tu - vec2(.12, .88), vec2(.7, .7))) ) * .6);
        float onPlate = lit * step(0., hole);
        alb = mix(vec3(.01), plate, onPlate);
        alb = mix(alb, screwC, screw * lit);
        // the bevelled lip of the opening catches light
        alb += lit * smoothstep(.02, 0., abs(hole)) * .35;
        rgh = mix(.03, .32, onPlate); mtl = onPlate;
        glow = col * (1. - onPlate) * mix(1., .75, lit);
        float seam = smoothstep(.012, .006, edge);
        alb = mix(alb, vec3(.62, .48, .26), seam); mtl = max(mtl, seam); glow *= 1. - seam;`,
    }
    // ── 빙하: strata of ice, bubbles caught at their depths, fracture planes, frost at the edges, blue with depth ──
    case 'glacier': return {
      mat: { clearcoat: 1, clearcoatRoughness: .05 },
      body: /* glsl */`
        vec3 acc = vec3(0.); float tr = 1.;
        for (int i = 0; i < 7; i++) {
          float fi = float(i), d = .03 + fi * fi * .028;
          vec2 q = AT(d);
          float strata = smoothstep(.5, .9, .5 + .5 * sin(d * 21. + fbm2(q * .6) * 5.));
          float dens = .06 + .12 * strata * fbm2(q * 1.4 + fi * 3.);
          vec3 sc = mix(vec3(.85, .96, 1.), vec3(.35, .7, .9), fi / 6.);
          // bubbles: tiny spheres, a bright rim and a dark core
          vec2 bg = q * (9. + fi * 1.5) + fi * 7.; vec2 bid = floor(bg); vec2 bf = fract(bg) - .5 - (h22(bid) - .5) * .5;
          float bs = h21(bid + fi), br = .07 + .12 * h21(bid + 3.);
          float bub = step(.78, bs) * (smoothstep(br, br * .7, length(bf)) - smoothstep(br * .6, br * .2, length(bf)) * .6);
          // a fracture plane at two depths: thin bright lines where light catches the crack
          float crack = 0.;
          if (i == 2 || i == 4) { vec3 v = voro2(q * (1.3 + fi * .2) + fi); crack = smoothstep(.035, 0., v.y) * step(.4, fbm2(q * .7 + fi)); }
          acc += tr * (sc * dens + vec3(.9, .97, 1.) * (bub * .7 + crack * .9));
          tr *= exp(-dens * 1.6);
        }
        vec3 deep = vec3(.01, .12, .24);
        vec3 ice = acc + tr * deep;
        // frost creeps in from the square's rim (feathered crystals)
        vec3 fv = voro2(B * 26.); float fern = smoothstep(.06, 0., fv.y) * .7 + fbm2(B * 40.) * .3;
        float frost = smoothstep(.14, .0, edge - .04 * fbm2(B * 9.)) * (.4 + .6 * fern);
        vec3 firn = vec3(.86, .93, .98) * (.9 + .1 * fbm2(B * 14.));
        alb = mix(vec3(.04, .08, .1), firn * .9, lit);
        alb = mix(alb, vec3(.95, .98, 1.), frost * .85);
        rgh = mix(mix(.04, .38, lit), .6, frost);
        glow = ice * mix(.9, .3, lit) * (1. - frost * .8);`,
    }
    // ── 심해: the sea under glass: a reef floor with caustics, a trench, marine snow and slow lights ──
    case 'abyss': return {
      mat: { clearcoat: 1, clearcoatRoughness: .03 },
      body: /* glsl */`
        vec2 rip = vec2(0.);
        for (int k = 0; k < 4; k++) { vec3 R = uRip[k]; float age = uTime - R.z; if (age < 0. || age > 3.) continue; vec2 dd = B - 4. - R.xy; float r = length(dd); float w = sin(r * 9. - age * 9.) * exp(-age * 1.2) * smoothstep(age * 3. + .5, age * 3. - .5, r); rip += normalize(dd + 1e-4) * w * .05; }
        float floorD = 1.4 + 1.6 * smoothstep(.3, .7, fbm2((B - 4.) * .18 + 3.)) ;
        vec2 q = AT(floorD) + rip;
        float sand = fbm2(q * 3.) * .5 + .5 * fbm2(q * 11.);
        float c1 = voro2(q * 2.2 + vec2(uTime * .12, uTime * .07)).x, c2 = voro2(q * 2.9 - vec2(uTime * .09, -uTime * .1)).x;
        float caus = pow(1. - min(c1, c2), 7.) * 2.2;
        float depthK = smoothstep(1.4, 3., floorD);
        vec3 seaFloor = mix(vec3(.55, .5, .38) * (.6 + .5 * sand), vec3(.05, .1, .14), depthK) + vec3(.6, .95, 1.) * caus * (1. - depthK * .85);
        vec3 water = mix(vec3(.02, .28, .34), vec3(.0, .03, .08), depthK);
        float fogK = 1. - exp(-floorD / ty * .35);
        vec3 col = mix(seaFloor, water, fogK);
        // marine snow at three depths, drifting
        for (int i = 0; i < 3; i++) { float d = .2 + float(i) * .4; vec2 s = (AT(d) + rip + vec2(uTime * .03, uTime * .015) * (1. + float(i))) * (14. - float(i) * 3.);
          vec2 id = floor(s), f = fract(s) - .5 - (h22(id) - .5) * .6; col += step(.8, h21(id)) * smoothstep(.09, 0., length(f)) * vec3(.7, .85, .9) * .5; }
        // bioluminescence in the deep: points that wake and fade
        { vec2 s = (AT(1.1) + rip) * 2.2; vec2 id = floor(s), f = fract(s) - .5 - (h22(id + 3.) - .5) * .7; float ph = h21(id + 8.);
          float on = pow(max(0., sin(uTime * (.3 + ph * .4) + ph * 30.)), 8.) * step(.55, ph);
          col += on * smoothstep(.3, 0., length(f)) * vec3(.2, 1., .85) * 1.5 * depthK; }
        vec3 seaGlass = vec3(.55, .82, .8);
        alb = mix(vec3(.004, .02, .03), seaGlass * .55, lit); rgh = mix(.03, .34, lit);
        glow = col * mix(1., .38, lit);`,
    }
    // ── 사건의 지평선: a black hole under the centre of the board; the sky behind it is lensed into an Einstein ring,
    // the shadow is black, and a disk of hot gas turns faster inside than out (brighter on the side coming at you) ──
    case 'horizon': return {
      mat: { clearcoat: 1, clearcoatRoughness: .03 },
      body: /* glsl */`
        float Dh = 2.6, Rs = .95;
        vec2 qh = AT(Dh); float r = length(qh);
        vec3 col = vec3(0.);
        // the background sky, bent by the hole: an image is pushed away from it (a thin-lens mapping)
        vec2 qs = AT(7.); vec2 bend = qh * (1. + Rs * Rs * 2.6 / max(r * r, .02));
        vec2 sk = bend + (qs - qh) ;
        { vec2 g = sk * 3.5; vec2 id = floor(g), f = fract(g) - .5 - (h22(id) - .5) * .7; float s = h21(id);
          col += step(.7, s) * smoothstep(.08, 0., length(f)) * mix(vec3(1., .85, .65), vec3(.65, .8, 1.), h21(id + 1.)) * 1.6;
          float neb = fbm2(sk * .25 + 4.); col += mix(vec3(.1, .03, .18), vec3(.02, .1, .22), fbm2(sk * .6)) * smoothstep(.4, .8, neb) * .7; }
        // the accretion disk: Keplerian shear, hot inside, beamed toward the viewer
        float a = atan(qh.y, qh.x);
        if (r > 1.25 && r < 3.4) {
          float om = 1.4 * pow(r / 1.25, -1.5);
          float swirl = fbm2(vec2(a * 2.5 + uTime * om, r * 3.)) * .6 + fbm2(vec2(a * 6. + uTime * om * 1.3, r * 9.)) * .4;
          float tK = smoothstep(3.4, 1.25, r);
          vec3 hot = mix(vec3(.9, .25, .05), vec3(1., .9, .7), tK * tK);
          vec2 tang = vec2(-sin(a), cos(a));
          float beam = 1. + .7 * dot(tang, normalize(V.xz + 1e-4));
          float edgeF = smoothstep(1.25, 1.45, r) * smoothstep(3.4, 2.6, r);
          col = mix(col, hot * (.5 + 1.4 * swirl) * beam * 1.6, edgeF * (.55 + .45 * swirl));
        }
        // the far side of the disk, lensed over the top of the shadow
        { float ri = Rs * Rs * 2.4 / max(r, .05); if (r > Rs && ri > 1.25 && ri < 2.6) { float sw = fbm2(vec2(-a * 2.5 + uTime * 1.4 * pow(ri / 1.25, -1.5), ri * 3.)); col += vec3(1., .6, .3) * sw * .9 * smoothstep(2.6, 1.3, ri) * smoothstep(Rs, Rs * 1.3, r); } }
        // the photon ring and the shadow
        col += vec3(1., .82, .6) * exp(-abs(r - Rs * 1.06) * 26.) * 1.6;
        col *= smoothstep(Rs * .97, Rs * 1.02, r);
        vec3 smoky = vec3(.34, .31, .3) * (.85 + .15 * fbm2(B * 6. + seed));
        alb = mix(vec3(.008), smoky * .6, lit); rgh = mix(.03, .3, lit);
        glow = col * mix(1., .3, lit);`,
    }
    // ── 유체: ink and gold in slow water (suminagashi): domain-warped flow, three depths, ripples where pieces strike ──
    case 'ink': return {
      mat: { clearcoat: 1, clearcoatRoughness: .02 },
      body: /* glsl */`
        vec2 rip = vec2(0.);
        for (int k = 0; k < 4; k++) { vec3 R = uRip[k]; float age = uTime - R.z; if (age < 0. || age > 4.) continue; vec2 dd = B - 4. - R.xy; float r = length(dd); float w = sin(r * 7. - age * 7.) * exp(-age * .9) * smoothstep(age * 2.4 + .6, age * 2.4 - .6, r); rip += normalize(dd + 1e-4) * w * .12; }
        vec3 col = vec3(0.); float tr = 1.;
        for (int i = 0; i < 3; i++) {
          float d = .08 + float(i) * .22;
          vec2 q = AT(d) * (.55 + float(i) * .1) + rip * (1. - float(i) * .3);
          float t = uTime * .02 * (1. + float(i) * .3);
          vec2 w1 = vec2(fbm2(q + vec2(t, -t)), fbm2(q + vec2(5.2 - t, 1.3 + t)));
          vec2 w2 = vec2(fbm2(q + 3. * w1 + vec2(1.7, 9.2) + t), fbm2(q + 3. * w1 + vec2(8.3, 2.8) - t));
          float f = fbm2(q + 3.5 * w2);
          float rings = .5 + .5 * sin(f * 22. + float(i) * 2.);                       // the marbling's concentric lines
          vec3 inkC = mix(vec3(.05, .07, .2), vec3(.0, .01, .03), f);
          float gold = smoothstep(.62, .75, f * rings) * step(1.5, float(i) + .6);
          vec3 lay = mix(vec3(.0), inkC, smoothstep(.35, .6, f)) + vec3(1., .78, .35) * gold * 1.2;
          float a = smoothstep(.3, .65, f * (.6 + .4 * rings)) * .7;
          col += tr * lay * a; tr *= 1. - a * .8;
        }
        vec3 paper = vec3(.9, .88, .82);
        alb = mix(vec3(.01, .012, .02), paper * .75 * (1. - col.b * .0), lit);
        glow = mix(col * 1.4 + tr * vec3(.0, .01, .02), col * .0, lit);
        // on light squares the ink shows as a stain in the paper-white water (subtractive)
        alb = mix(alb, alb * (1. - min(vec3(1.), col * 4.)) + col * .6, lit);
        rgh = mix(.02, .2, lit);`,
    }
    // ── 오로라: black ice over a frozen lake: it mirrors the sky, and the aurora's curtains move in the reflection ──
    case 'aurora': return {
      mat: { clearcoat: 1, clearcoatRoughness: .02 },
      body: /* glsl */`
        vec3 Rr = reflect(V, vec3(0., 1., 0.)); float ry = max(Rr.y, .05);
        vec3 sky = vec3(.005, .01, .03);
        // curtains: a few sheets at increasing heights, folded along a slow curve, with rays along their length
        for (int i = 0; i < 6; i++) {
          float h = 6. + float(i) * .7;
          vec2 s = vWp.xz + Rr.xz * (h / ry);
          float fold = s.x * .12 + 1.6 * fbm2(vec2(s.x * .05 + uTime * .02, float(i) * .3));
          float band = exp(-pow((s.y * .12 - fold + 1.2) * 2.4, 2.));
          float rays = .55 + .45 * sin(s.x * 3. + fbm2(vec2(s.x * .5, uTime * .15)) * 6.);
          vec3 c = mix(vec3(.15, 1., .55), vec3(.85, .25, .9), float(i) / 6.);
          sky += c * band * rays * (.32 - float(i) * .035);
        }
        { vec2 s = vWp.xz + Rr.xz * (20. / ry); vec2 g = s * 1.4; vec2 id = floor(g), f = fract(g) - .5; sky += step(.88, h21(id)) * smoothstep(.06, 0., length(f - (h22(id) - .5) * .7)) * .9; }
        // beneath the black ice: bubbles hanging in the dark
        vec2 q = AT(.35) * 8.; vec2 id = floor(q), f = fract(q) - .5 - (h22(id) - .5) * .6;
        float bub = step(.86, h21(id)) * smoothstep(.12, .07, length(f)) * .25;
        // snow on the light squares, wind-packed
        float snow = .85 + .15 * fbm2(B * vec2(5., 18.) + seed);
        alb = mix(vec3(.004, .006, .01), vec3(.88, .92, .98) * snow, lit); rgh = mix(.02, .55, lit);
        glow = mix(sky * 1.1 + vec3(.6, .8, .9) * bub, sky * .18, lit);`,
    }
    // ── 정원: a terrarium: moss floor, leaves at two depths swaying, fireflies, condensation on the glass ──
    case 'terrarium': return {
      mat: { clearcoat: .9, clearcoatRoughness: .08 },
      maps: { tMo: tex('moss', 'c'), tSt: tex('granite', 'c') },
      body: /* glsl */`
        vec2 q0 = AT(.55);
        vec3 col = texture2D(tMo, q0 * .35).rgb * vec3(.55, .75, .45) * (.55 + .45 * fbm2(q0 * 2.));
        // leaves: elongated shapes on a jittered lattice, two depths; the near ones shade the far ones
        for (int i = 0; i < 2; i++) {
          float d = i == 0 ? .34 : .16;
          vec2 q = AT(d) * (i == 0 ? 2.2 : 1.6) + vec2(sin(uTime * .4 + float(i)) * .03, 0.);
          vec2 id = floor(q); vec2 f = fract(q) - .5;
          float an = h21(id + float(i)) * 6.28 + sin(uTime * .6 + h21(id) * 9.) * .08;
          vec2 p = rot2(an) * (f - (h22(id) - .5) * .3);
          float leaf = length(vec2(p.x * 2.3, p.y * (1. + 1.4 * p.x * p.x * 0.))) - .42 + abs(p.y) * .0;
          leaf = length(p * vec2(1., 2.6)) - .4;
          float vein = smoothstep(.02, 0., abs(p.y)) * step(abs(p.x), .38);
          if (leaf < 0. && h21(id + 5.) > .35) {
            vec3 lc = mix(vec3(.08, .3, .1), vec3(.25, .55, .2), h21(id + 2.)) * (i == 0 ? .7 : 1.);
            col = lc * (.7 + .3 * smoothstep(-.4, 0., leaf)) + vein * vec3(.3, .5, .2) * .4;
          }
        }
        // fireflies
        { vec2 q = AT(.22) * 1.3 + vec2(uTime * .05, sin(uTime * .1) * .2); vec2 id = floor(q), f = fract(q) - .5 - vec2(sin(uTime * .7 + h21(id) * 20.), cos(uTime * .5 + h21(id + 1.) * 20.)) * .25;
          float on = step(.6, h21(id + 7.)) * (.5 + .5 * sin(uTime * 2. + h21(id) * 30.));
          col += on * smoothstep(.12, 0., length(f)) * vec3(1., .9, .35) * 2.; }
        // condensation: beads on the inside of the glass
        vec2 dq = B * 22.; vec2 did = floor(dq), df = fract(dq) - .5 - (h22(did) - .5) * .6; float dr = .1 + .25 * h21(did + 2.);
        float bead = step(.7, h21(did)) * smoothstep(dr, dr * .7, length(df));
        vec3 stone = texture2D(tSt, B * .4).rgb * vec3(1.05, 1., .9);
        float mossEdge = smoothstep(.12, .0, edge - .05 * fbm2(B * 7.)) * smoothstep(.4, .6, fbm2(B * 5. + seed));
        alb = mix(vec3(.02, .03, .02) + bead * .06, mix(stone * .9, texture2D(tMo, B).rgb * .6, mossEdge), lit);
        rgh = mix(.05, .6, lit);
        glow = col * (1. - lit) * (1. - bead * .5);`,
    }
    // ── 성탄 전야: cloisonné: gold wire cells of translucent enamel over gold foil (paillons glint through as the
    // view moves), ivory enamel on the light squares, forest green and oxblood on the dark ──
    case 'noel': return {
      mat: { clearcoat: 1, clearcoatRoughness: .04 },
      body: /* glsl */`
        vec2 c = tu - .5; float r = length(c), a = atan(c.y, c.x);
        // a six-fold motif (a frost star) on light squares, a holly sprig on dark ones: gold wire outlines
        float k = 3.14159 / 3.; float af = mod(a, k) - k * .5; vec2 p = vec2(cos(af), sin(af)) * r;
        float arm = abs(p.y) - .015 - .03 * smoothstep(.1, .3, p.x) * (1. - smoothstep(.3, .36, p.x));
        float star = min(abs(arm), abs(r - .38));
        float twig = abs(p.y - .5 * p.x * p.x) ;
        vec2 lp = rot2(.8) * c; float leafD = abs(length(lp * vec2(1., 2.2) - vec2(.0, .0)) - .3);
        float berry = min(length(c - vec2(.08, -.1)), min(length(c - vec2(-.06, -.12)), length(c - vec2(.0, -.02)))) - .055;
        float wire = lit > .5 ? star : min(min(leafD, abs(berry)), abs(r - .42));
        float w = smoothstep(.012, .005, wire);
        // enamel colours
        float alt = mod(cell.x, 4.) < 2. ? 1. : 0.;
        vec3 enamelD = mix(vec3(.02, .16, .08), vec3(.26, .02, .03), step(berry, 0.));
        vec3 enamelL = vec3(.92, .88, .78);
        // gold foil under the dark enamel: a glitter that moves with the view
        vec2 fg = B * 60.; vec2 fid = floor(fg); float fl = step(.9, h21(fid)) * pow(max(0., sin(dot(V, vec3(31., 17., 23.)) + h21(fid) * 40.)), 12.);
        float foilN = fbm2(B * 8. + V.xz * 2.);
        alb = mix(enamelD * .7, enamelL, lit);
        glow = (1. - lit) * (enamelD * (.25 + .35 * foilN) + vec3(1., .8, .4) * fl * .7);
        alb = mix(alb, vec3(1., .78, .36), w); mtl = w; rgh = mix(mix(.05, .2, lit), .22, w); glow *= 1. - w;
        float seam = smoothstep(.014, .007, edge); alb = mix(alb, vec3(.95, .72, .34), seam); mtl = max(mtl, seam); glow *= 1. - seam;`,
    }
  }
}

const cache = new Map<TileStyle, T.MeshPhysicalMaterial | null>()
/** The material of a tile style (null = the board's own squares). Cached: a style compiles once per session. */
export function tileMaterial(style: TileStyle): T.MeshPhysicalMaterial | null {
  if (cache.has(style)) return cache.get(style)!
  const s = specOf(style)
  if (!s) { cache.set(style, null); return null }
  const m = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .3, metalness: 0, ...s.mat })
  const maps = s.maps ?? {}
  const uniforms: Record<string, T.IUniform> = {
    uTintL: { value: new T.Color(1, 1, 1) }, uTintD: { value: new T.Color(1, 1, 1) },
    uRev: { value: new T.Vector4(2, 0, 0, 0) }, uRevEdge: { value: new T.Color(EDGE[style] ?? 0xffe0b0) },
    uRip: { value: [new T.Vector3(0, 0, -99), new T.Vector3(0, 0, -99), new T.Vector3(0, 0, -99), new T.Vector3(0, 0, -99)] },
  }
  for (const [k, t] of Object.entries(maps)) uniforms[k] = { value: t }
  patch(m, {
    key: 'tile-' + style, uniforms, fragHead: SKY,
    color: FRAME + s.body + OUT + '\n diffuseColor.rgb = alb;',
    rough: 'roughnessFactor = rgh; metalnessFactor = mtl;',
    emissive: /* glsl */`
      float shouSh = 1.;
      #if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0 && NUM_SPOT_LIGHT_COORDS > 0
        shouSh = getShadow( spotShadowMap[ 0 ], spotLightShadows[ 0 ].shadowMapSize, spotLightShadows[ 0 ].shadowIntensity, spotLightShadows[ 0 ].shadowBias, spotLightShadows[ 0 ].shadowRadius, vSpotLightCoord[ 0 ] );
      #endif
      totalEmissiveRadiance += glow * (.45 + .55 * shouSh);`,
  })
  m.userData.style = style
  cache.set(style, m)
  return m
}
/** A ripple in styles with water (ink, abyss): x, z on the board, at the shared clock's time. */
let ripAt = 0
export function ripple(x: number, z: number, now: number) {
  for (const m of cache.values()) {
    const u = m?.userData.uniforms?.uRip?.value as T.Vector3[] | undefined; if (!u) continue
    u[ripAt % 4].set(x, z, now)
  }
  ripAt++
}
/** The editor's tints for light and dark squares (white = as made). */
export function tintTiles(m: T.Material, light: string | null, dark: string | null) {
  const u = m.userData.uniforms; if (!u) return
  ;(u.uTintL.value as T.Color).set(light ?? '#ffffff'); (u.uTintD.value as T.Color).set(dark ?? '#ffffff')
}
/** Reveal progress of an arrival (0..1; >= 1.5 means fully shown). */
export function setReveal(m: T.Material, progress: number, arrival: Arrival) {
  const u = m.userData.uniforms; if (!u) return
  ;(u.uRev.value as T.Vector4).set(progress >= 1 ? 2 : progress, REVEAL_MODE[arrival] ?? 1, 0, 0)
}
export const revealsInShader = (a: Arrival) => REVEAL_MODE[a] !== undefined

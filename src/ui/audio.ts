// All sounds are synthesized at runtime (no audio files). Every cue follows a real event.
export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private hum: { o: OscillatorNode; g: GainNode }[] = [];
  muted = false;
  volume = .8;
  private pitch = 1;
  private ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext; if (!AC) return null;
    this.ctx = new AC();
    this.out = this.ctx.createGain(); this.out.gain.value = this.muted ? 0 : .7 * this.volume;
    const comp = this.ctx.createDynamicsCompressor(); this.out.connect(comp); comp.connect(this.ctx.destination);
    return this.ctx;
  }
  unlock() { const c = this.ensure(); if (c?.state === 'suspended') void c.resume(); }
  /** The shared audio context (the music streams through it too). */
  context() { return this.ensure(); }
  setMuted(m: boolean) { this.muted = m; if (this.out) this.out.gain.value = m ? 0 : .7 * this.volume; }
  setVolume(v: number) { this.volume = v; this.setMuted(this.muted); }
  /** The lamp hum rises a semitone per problem tier (the room gets colder and tenser). */
  setPitch(semis: number) { this.pitch = 2 ** (semis / 12); this.hum.forEach((h, i) => h.o.frequency.setTargetAtTime(60 * (i + 1) * this.pitch, this.ctx!.currentTime, .3)); }
  private tone(f: number, dur: number, type: OscillatorType, vol: number, o: { glide?: number; delay?: number; attack?: number } = {}) {
    const c = this.ensure(); if (!c || !this.out || this.muted) return;
    const t = c.currentTime + (o.delay ?? 0), osc = c.createOscillator(), g = c.createGain();
    osc.type = type; osc.frequency.setValueAtTime(f, t); if (o.glide) osc.frequency.exponentialRampToValueAtTime(o.glide, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + (o.attack ?? .004)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    osc.connect(g); g.connect(this.out); osc.start(t); osc.stop(t + dur + .05);
  }
  private noise(dur: number, vol: number, o: { from?: number; to?: number; q?: number; delay?: number; attack?: number } = {}) {
    const c = this.ensure(); if (!c || !this.out || this.muted) return;
    const t = c.currentTime + (o.delay ?? 0), n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = o.q ?? 1.2;
    bp.frequency.setValueAtTime(o.from ?? 800, t); bp.frequency.exponentialRampToValueAtTime(o.to ?? o.from ?? 800, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + (o.attack ?? .01)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    src.connect(bp); bp.connect(g); g.connect(this.out); src.start(t); src.stop(t + dur);
  }
  /** Lamp hum + distant clock: the only "music". */
  ambience(on: boolean) {
    const c = this.ensure(); if (!c || !this.out) return;
    if (on && !this.hum.length) for (const [f, v] of [[60, .018], [120, .01], [180, .004]] as const) {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * this.pitch; g.gain.value = v; o.connect(g); g.connect(this.out); o.start(); this.hum.push({ o, g });
    }
    if (!on) { this.hum.forEach(h => h.o.stop()); this.hum = []; }
  }
  switchOn() { this.noise(.05, .5, { from: 3000, q: 4 }); this.tone(90, .25, 'square', .03, { delay: .02 }); }
  chalk(ms = 400) { this.noise(ms / 1000, .06, { from: 2600, to: 3400, q: .9, attack: .03 }); }
  slide(speedFrac: number, ms: number) { this.noise(ms / 1000, .03 + .06 * speedFrac, { from: 500 + 900 * speedFrac, to: 300, q: .7, attack: .05 }); }
  /** Ivory clack: pitch falls with total mass, loudness grows with impulse; chains climb a scale. */
  clack(massSum: number, impulse: number, chain = 1) {
    const f = 2600 / Math.sqrt(massSum) * Math.pow(1.122, chain - 1), v = Math.min(.5, .12 + impulse * .03);
    this.tone(f, .16, 'triangle', v); this.tone(f * 2.76, .06, 'sine', v * .5); this.noise(.04, v * .8, { from: f * 1.5, q: 2 });
  }
  strobe() { this.tone(5200, .012, 'square', .012); }
  fall() { this.noise(.7, .07, { from: 1200, to: 200, q: .6, attack: .1 }); this.tone(70, .5, 'sine', .12, { delay: 1.25 }); this.noise(.12, .05, { from: 300, delay: 1.25 }); }
  whistle() { this.tone(1800, .45, 'sine', .04, { glide: 600 }); }
  stomp(mass: number) { this.tone(70 + 40 / mass, .35, 'sine', .35, { glide: 40 }); this.noise(.25, .25, { from: 400, to: 120 }); }
  sizzle() { this.noise(1.4, .05, { from: 5000, to: 3000, q: .5, attack: .02 }); }
  settle() { this.tone(240, .05, 'triangle', .04); }
  /** A blind move that found nothing: a hollow knock. */
  miss() { this.tone(180, .35, 'sine', .08, { glide: 110 }); this.noise(.2, .03, { from: 400 }); }
  check() { this.tone(98, .22, 'sine', .14); this.tone(92, .22, 'sine', .12, { delay: .28 }); }
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 1.2, 'sine', .08, { delay: i * .1 })); }
  lose() { this.tone(60, 2.2, 'sine', .15, { glide: 40 }); }
  /** The pyramid opens: a rising tone. */
  unfold() { this.tone(220, .5, 'sine', .05, { glide: 520 }); }
  /** a coin reaching the purse: a bright bell a semitone higher for each coin of the run */
  coin(i: number) { const f = 1568 * Math.pow(2, Math.min(i, 14) / 12); this.tone(f, .16, 'sine', .045); this.tone(f * 2.01, .07, 'triangle', .012); }
  tick() { this.tone(1500, .03, 'sine', .03); }
  // ── v1.8: the products' own sounds and the mint (all synthesized) ──
  /** a small bell: inharmonic partials of a struck bronze bell (hum, prime, tierce, quint, nominal) */
  chime(pitch = 1, vol = .05) { [.5, 1, 1.183, 1.506, 2, 2.514].forEach((r, i) => this.tone(880 * pitch * r, 1.6 - i * .18, 'sine', vol * [.5, 1, .6, .35, .5, .2][i], { attack: .003 })) }
  /** glass struck lightly: a high ping and its octave, short */
  ping(pitch = 1) { this.tone(2637 * pitch, .5, 'sine', .035); this.tone(5274 * pitch * 1.004, .25, 'sine', .012); this.noise(.03, .02, { from: 6000, q: 3 }) }
  /** ice forming and cracking: a dry crackle */
  frost() { for (let i = 0; i < 7; i++) this.noise(.02, .02 + Math.random() * .03, { from: 2500 + Math.random() * 3000, to: 1500, q: 5, delay: i * .045 + Math.random() * .03 }) }
  /** a low, slow swell (a gravitational wave passing) */
  swell() { this.tone(48, 1.4, 'sine', .14, { glide: 30, attack: .25 }); this.tone(96, 1.1, 'sine', .04, { glide: 60, attack: .2 }) }
  /** the mint: a struck coin of real metal, its ring decaying, then a short shimmer (a reward lands) */
  mint(n = 1) {
    const base = 2093 + Math.random() * 40
    this.noise(.012, .06, { from: 7000, q: 2, attack: .001 })
    ;[1, 2.76, 5.4, 8.93].forEach((r, i) => this.tone(base * r / 2, .9 - i * .18, 'sine', [.05, .03, .016, .008][i], { attack: .002 }))
    for (let i = 1; i < Math.min(5, n); i++) this.tone(base * (1 + i * .06), .3, 'sine', .015, { delay: .07 * i })
  }
  /** A wooden piece hitting the table or the brass: louder with speed, deeper with mass. */
  private lastThud = 0;
  thud(mass: number, speed: number) {
    const c = this.ensure(); if (!c) return;
    if (c.currentTime - this.lastThud < .045) return; this.lastThud = c.currentTime;
    const v = Math.min(.32, .04 + speed * .012), f = 520 / Math.sqrt(mass + 1);
    this.tone(f, .09, 'triangle', v); this.noise(.05, v * .8, { from: f * 2.2, q: 1.6 });
  }
  /** UI hover: a dry, tiny click. */
  hover() { this.tone(2400, .012, 'square', .008); }
  /** Seal: a wooden thud + paper. */
  stamp() { this.tone(110, .18, 'sine', .3, { glide: 60 }); this.noise(.09, .22, { from: 900, to: 300, q: .8 }); this.noise(.25, .04, { from: 3000, delay: .03, q: .5 }); }
  /** Codex discovery: two glassy partials. */
  found() { this.tone(1318, .9, 'sine', .05); this.tone(1975, .7, 'sine', .035, { delay: .07 }); this.stamp(); }
  /** Problem failed: a dry pencil scratch. */
  fail() { this.noise(.32, .08, { from: 1600, to: 700, q: 1.2 }); this.tone(150, .25, 'triangle', .06, { glide: 110 }); }
  /** Paper tearing (★10 failure). */
  tear() { this.noise(.5, .12, { from: 2500, to: 900, q: .6, attack: .02 }); this.noise(.3, .08, { from: 4000, delay: .15, q: .7 }); }
  /** Typewriter: a very soft key tap while text is being written out. */
  key() { this.noise(.018, .012 + Math.random() * .006, { from: 2600 + Math.random() * 900, to: 1800, q: 2.5, attack: .002 }); }
  /** Easter egg spin: a short whoosh. */
  whoosh() { this.noise(.45, .05, { from: 600, to: 2400, q: .8, attack: .12 }); }
  // ── the turntable ──
  /** The stylus meets the groove: a soft thump and a short scratch. */
  needle() { this.tone(70, .12, 'sine', .12, { glide: 45 }); this.noise(.06, .05, { from: 2400, to: 900, q: 1.1 }); }
  /** The cue lifts the arm. */
  lift() { this.noise(.05, .02, { from: 1800, q: 2 }); this.tone(320, .05, 'triangle', .015); }
  /** The acrylic lid on its hinges. */
  lid() { this.noise(.18, .03, { from: 900, to: 500, q: 1.4, attack: .03 }); this.tone(180, .1, 'triangle', .02, { delay: .14 }); }
  private crackle: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  private motorHum: { o: OscillatorNode; g: GainNode } | null = null;
  /** Surface noise: sparse clicks and a faint hiss, looped; very quiet. */
  vinyl(on: boolean) {
    const c = this.ensure(); if (!c || !this.out) return;
    if (!on) { if (this.crackle) { const k = this.crackle; k.g.gain.setTargetAtTime(0, c.currentTime, .15); setTimeout(() => k.src.stop(), 600); this.crackle = null; } return; }
    if (this.crackle) return;
    const n = c.sampleRate * 3, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < n; i++) { b = b * .97 + (Math.random() * 2 - 1) * .03; d[i] = b * .25; }
    for (let k = 0; k < 70; k++) { const at = Math.floor(Math.random() * (n - 40)), a = (Math.random() < .15 ? .9 : .35) * (Math.random() < .5 ? -1 : 1); for (let j = 0; j < 30; j++) d[at + j] += a * Math.exp(-j / 4) * (j % 2 ? -.6 : 1); }
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
    const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.05, c.currentTime, .3);
    src.connect(hp); hp.connect(g); g.connect(this.out); src.start();
    this.crackle = { src, g };
  }
  /** A hand on the record: the stylus drags through the groove. `speed` is how fast the disc moves against its
   *  playing speed (signed; 0 = held still); the rasp rises and falls with it. 0 and no motion silences it. */
  private hand: { src: AudioBufferSourceNode; bp: BiquadFilterNode; g: GainNode } | null = null;
  scratch(speed: number) {
    const c = this.ensure(); if (!c || !this.out) return;
    const v = Math.min(3, Math.abs(speed));
    if (!this.hand) {
      if (v < .05) return;
      const n = c.sampleRate, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      let b = 0; for (let i = 0; i < n; i++) { b = b * .6 + (Math.random() * 2 - 1) * .4; d[i] = b; }
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.2; bp.frequency.value = 400;
      const g = c.createGain(); g.gain.value = 0; src.connect(bp); bp.connect(g); g.connect(this.out); src.start();
      this.hand = { src, bp, g };
    }
    const h = this.hand, t = c.currentTime;
    h.bp.frequency.setTargetAtTime(220 + v * 900, t, .03);
    h.src.playbackRate.setTargetAtTime(.5 + v * .8, t, .03);
    h.g.gain.setTargetAtTime(v < .05 ? 0 : Math.min(.12, .03 + v * .05), t, .04);
  }
  /** The motor: a low, barely-there hum while the platter turns. */
  motor(on: boolean) {
    const c = this.ensure(); if (!c || !this.out) return;
    if (!on) { if (this.motorHum) { const m = this.motorHum; m.g.gain.setTargetAtTime(0, c.currentTime, .4); setTimeout(() => m.o.stop(), 2000); this.motorHum = null; } return; }
    if (this.motorHum) return;
    const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = 100;
    g.gain.value = 0; g.gain.setTargetAtTime(.006, c.currentTime, .5); o.connect(g); g.connect(this.out); o.start();
    this.motorHum = { o, g };
  }
  // ── the clockwork lift ──
  /** Two bolts drawn back (or shot home): the platform is unlocked / locked. */
  bolts() { this.tone(140, .09, 'square', .05, { glide: 90 }); this.noise(.05, .1, { from: 2200, to: 900, q: 1.5 }); this.tone(120, .1, 'square', .045, { glide: 80, delay: .13 }); this.noise(.05, .09, { from: 2000, to: 800, q: 1.5, delay: .13 }); }
  /** A tooth of the great wheel going past: a small metallic tick, brighter as the lift runs faster. */
  gearTick(speed: number) { const v = Math.min(1, speed * 18); this.noise(.012, .01 + .02 * v, { from: 3800 + 1200 * Math.random(), to: 2600, q: 6, attack: .001 }); }
  /** Brake shoes and the platform settling. */
  brake() { this.noise(.35, .05, { from: 1400, to: 300, q: 2.5, attack: .02 }); this.tone(55, .3, 'sine', .12, { delay: .25 }); }
  /** The winding crank's ratchet. */
  crank() { for (let i = 0; i < 9; i++) this.noise(.015, .035, { from: 3000, to: 1800, q: 4, delay: i * .17 }); }
  /** A small switch or knob. */
  switch() { this.tone(900, .02, 'square', .02); this.noise(.02, .03, { from: 2500, q: 3 }); }
}

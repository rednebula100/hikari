// Background music. Tracks are streamed on demand (never preloaded together), crossfade when the scene changes,
// and loop by crossfading their own tail into their head so the seam is not heard. A scene that asks for the track
// already playing changes nothing (menus never restart the music).
import { OST } from '../content/ost'

const base = import.meta.env.BASE_URL + 'music/'
const opus = typeof Audio !== 'undefined' && !!new Audio().canPlayType('audio/webm; codecs=opus')
const url = (no: number) => base + String(no).padStart(2, '0') + (opus ? '.webm' : '.m4a')
const FADE = 1.8, LOOP_FADE = 3.2

interface Voice { no: number; el: HTMLAudioElement; g: GainNode; src: MediaElementAudioSourceNode; looped: boolean; once: boolean }

export class Music {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private voices: Voice[] = []
  private want = 0          // the track the scene asks for (0 = silence)
  private timer = 0
  volume = .7
  muted = false
  /** called when a track starts for real (the shelf marks it as heard) */
  onStart: (no: number) => void = () => {}
  /** called when a track played once (from the turntable) reaches its end */
  onEnd: (no: number) => void = () => {}
  private rate = 1
  /** the record player has the floor: scene music is ignored until it lets go */
  held = false

  constructor(private context: () => AudioContext | null) {}

  private ensure() {
    if (this.ctx) return this.ctx
    const c = this.context(); if (!c) return null
    this.ctx = c
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : this.volume; this.master.connect(c.destination)
    this.toneChain()
    this.timer = window.setInterval(() => this.watch(), 250)
    return c
  }
  setVolume(v: number) { this.volume = v; this.apply() }
  /** the record player's own level (its volume knob, and silence when the platter barely turns), 0..1 */
  private deckLevel = 1
  setDeckLevel(v: number) { if (Math.abs(v - this.deckLevel) < .01) return; this.deckLevel = v; this.apply(.03) }
  setMuted(m: boolean) { this.muted = m; this.apply() }
  private apply(k = .15) { if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * this.deckLevel, this.ctx.currentTime, k) }
  get playing() { return this.want }

  /** Ask for a track (0 = fade to silence). The same track keeps playing from where it is. */
  play(no: number) {
    if (this.held || no === this.want) return
    this.want = no
    const c = this.ensure(); if (!c) return
    for (const v of this.voices) this.fadeOut(v)
    if (no) this.voice(no, 0)
  }
  /** The turntable: play a track from a point, once (no loop), cutting quickly over whatever was playing. */
  playAt(no: number, at: number, fade = .35) {
    this.want = no
    const c = this.ensure(); if (!c) return
    for (const v of this.voices) this.fadeOut(v, fade)
    const v = this.voice(no, at, true); v.el.playbackRate = this.rate
  }
  /** Where the current track is: seconds and running time (null when nothing plays yet). */
  position(): { t: number; d: number } | null {
    const v = [...this.voices].reverse().find(x => x.no === this.want && !x.looped)
    if (!v || !Number.isFinite(v.el.duration) || v.el.paused) return null
    return { t: v.el.currentTime, d: v.el.duration }
  }
  /** 33 or 45 rpm: the record simply runs faster (and higher), like vinyl. */
  setRate(r: number) {
    r = Math.max(.0625, Math.min(4, r)) // what a media element accepts; the platter's own speed is followed within it
    if (Math.abs(r - this.rate) < .004) return
    this.rate = r
    for (const v of this.voices) { v.el.preservesPitch = false; v.el.playbackRate = r }
  }
  /** How the music is heard: straight, or through an acoustic gramophone (mono, a horn's narrow band and its
   *  resonance, a little saturation, and the wow and flutter of a hand-wound motor). */
  private tone: 'clean' | 'antique' = 'clean'
  private chain: AudioNode[] = []
  private wow = 0
  setTone(kind: 'clean' | 'antique') { if (kind === this.tone) return; this.tone = kind; this.toneChain() }
  private toneChain() {
    const c = this.ctx, m = this.master; if (!c || !m) return
    m.disconnect(); for (const n of this.chain) n.disconnect(); this.chain = []
    clearInterval(this.wow); this.wow = 0
    if (this.tone === 'clean') { m.connect(c.destination); return }
    const mono = c.createGain(); mono.channelCount = 1; mono.channelCountMode = 'explicit'; mono.channelInterpretation = 'speakers'
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 320; hp.Q.value = .8
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600; lp.Q.value = .9
    const horn = c.createBiquadFilter(); horn.type = 'peaking'; horn.frequency.value = 1150; horn.Q.value = 1.4; horn.gain.value = 6
    const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 520; body.Q.value = 2; body.gain.value = 3
    const shaper = c.createWaveShaper(), curve = new Float32Array(1024)
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8) }
    shaper.curve = curve; shaper.oversample = '2x'
    const out = c.createGain(); out.gain.value = 1.15
    m.connect(mono); mono.connect(hp); hp.connect(lp); lp.connect(horn); horn.connect(body); body.connect(shaper); shaper.connect(out); out.connect(c.destination)
    this.chain = [mono, hp, lp, horn, body, shaper, out]
    const t0 = performance.now()
    this.wow = window.setInterval(() => {
      const t = (performance.now() - t0) / 1000, k = 1 + .0035 * Math.sin(t * Math.PI * 2 * .55) + .0012 * Math.sin(t * Math.PI * 2 * 5.7)
      for (const v of this.voices) if (v.once) v.el.playbackRate = this.rate * k
    }, 40)
  }
  /** Fade everything out over `s` seconds (the ending's blackout). */
  stop(s = FADE) { this.want = 0; for (const v of this.voices) this.fadeOut(v, s) }

  private voice(no: number, at: number, once = false) {
    const c = this.ctx!, el = new Audio(url(no))
    el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.currentTime = at
    const src = c.createMediaElementSource(el), g = c.createGain()
    g.gain.value = 0; src.connect(g); g.connect(this.master!)
    el.preservesPitch = false
    const v: Voice = { no, el, g, src, looped: false, once }
    this.voices.push(v)
    el.addEventListener('playing', () => { g.gain.setTargetAtTime(1, c.currentTime, FADE / 3); this.onStart(no) }, { once: true })
    void el.play().catch(() => { /* waits for a user gesture; watch() retries */ })
    return v
  }
  private fadeOut(v: Voice, s = FADE) {
    const c = this.ctx!
    v.g.gain.cancelScheduledValues(c.currentTime); v.g.gain.setTargetAtTime(0, c.currentTime, s / 3)
    window.setTimeout(() => { v.el.pause(); v.src.disconnect(); v.g.disconnect(); this.voices = this.voices.filter(x => x !== v) }, s * 1000 + 200)
    v.looped = true
  }
  private watch() {
    const c = this.ctx; if (!c) return
    if (c.state === 'suspended') return
    for (const v of [...this.voices]) {
      if (v.no !== this.want || v.looped) continue
      if (v.once) { if (v.el.ended) { this.want = 0; this.fadeOut(v, .2); this.onEnd(v.no) } else if (v.el.paused && v.el.readyState < 3) void v.el.play().catch(() => {}); continue }
      if (v.el.paused && !v.el.ended && v.el.currentTime < .1) { void v.el.play().catch(() => {}); continue }
      const meta = OST.find(t => t.no === v.no), d = v.el.duration
      if (!meta?.loop || !Number.isFinite(d)) continue
      // seamless loop: a second copy enters from the top while this one fades over its last seconds
      if (d - v.el.currentTime < LOOP_FADE) { this.voice(v.no, 0); this.fadeOut(v, LOOP_FADE) }
    }
  }
}

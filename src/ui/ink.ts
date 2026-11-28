// The ★10 tab's living stain: ink dropped into slow water. A domain-warped flow field (layered noise feeding its own
// coordinates, after Inigo Quilez's "warp" technique) drifts on its own; the pointer stirs a slow vortex into it.
// One small WebGL canvas, rendered only while it is in the document.
const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'
const FRAG = `precision highp float;
uniform vec2 res; uniform float t; uniform vec3 stir;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 5; i++) { s += a * n(p); p = m * p; a *= .5; } return s; }
void main(){
  vec2 uv = gl_FragCoord.xy / res, p = (gl_FragCoord.xy - res * .5) / 34.;
  // the pointer's vortex: a swirl that fades with distance and with time since the last stir
  vec2 m = (stir.xy - .5) * res / 34.; float d = length(p - m);
  float a = stir.z * 2.2 * exp(-d * d * 2.5); p = m + mat2(cos(a), -sin(a), sin(a), cos(a)) * (p - m);
  float T = t * .07;
  vec2 q = vec2(fbm(p + vec2(0., T)), fbm(p + vec2(5.2, 1.3) - T));
  vec2 r = vec2(fbm(p + 3.2 * q + vec2(1.7, 9.2) + .6 * T), fbm(p + 3.2 * q + vec2(8.3, 2.8) - .5 * T));
  float f = fbm(p + 3.6 * r);
  vec3 col = vec3(.012, .006, .02);
  col = mix(col, vec3(.72, .04, .12), smoothstep(.36, .74, f));                 // crimson ink
  col = mix(col, vec3(.42, .1, .75), smoothstep(.45, 1., length(q)) * .85);      // violet bloom
  col = mix(col, vec3(.02, .0, .03), smoothstep(.55, 1.1, r.x) * .7);           // dark pockets
  float vein = exp(-abs(f - .58) * 70.) + .5 * exp(-abs(f - .44) * 90.);         // gilded edges of the stain
  col += vec3(1., .74, .38) * vein * .9;
  col *= .8 + .2 * smoothstep(1.4, .2, length(uv - .5) * 2.);                 // vignette
  gl_FragColor = vec4(col, 1.);
}`

export class Ink {
  readonly canvas = document.createElement('canvas')
  private gl: WebGLRenderingContext | null
  private u: Record<string, WebGLUniformLocation | null> = {}
  private stir = { x: .5, y: .5, s: 0, goal: 0 }
  private raf = 0
  private t0 = performance.now()

  constructor() {
    this.canvas.className = 'ink'
    this.gl = this.canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false })
    const gl = this.gl; if (!gl) return
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s }
    const pr = gl.createProgram()!
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    for (const k of ['res', 't', 'stir']) this.u[k] = gl.getUniformLocation(pr, k)
  }

  /** Puts the stain behind `host` (positioned) and starts it; returns false without WebGL. */
  mount(host: HTMLElement) {
    if (!this.gl) return false
    host.prepend(this.canvas)
    host.onpointermove = e => { const r = host.getBoundingClientRect(); this.stir.x = (e.clientX - r.left) / r.width; this.stir.y = 1 - (e.clientY - r.top) / r.height; this.stir.goal = 1 }
    host.onpointerleave = () => { this.stir.goal = 0 }
    if (!this.raf) this.raf = requestAnimationFrame(t => this.frame(t))
    return true
  }

  private frame(now: number) {
    if (!this.canvas.isConnected) { this.raf = 0; return }
    this.raf = requestAnimationFrame(t => this.frame(t))
    const gl = this.gl!, c = this.canvas, dpr = Math.min(1, devicePixelRatio || 1) * .75
    const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr))
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; gl.viewport(0, 0, w, h) }
    this.stir.s += (this.stir.goal - this.stir.s) * .02
    gl.uniform2f(this.u.res, w, h); gl.uniform1f(this.u.t, (now - this.t0) / 1000); gl.uniform3f(this.u.stir, this.stir.x, this.stir.y, this.stir.s)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}

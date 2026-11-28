// Encodes the OST masters (WAV, kept outside the repo) for the web:
//   npm i --no-save ffmpeg-static && node tools/encode-ost.mjs "<folder with the 14 WAVs>"
// → public/music/NN.webm (Opus 160 kbit/s, near-transparent) and NN.m4a (AAC 160 kbit/s, for browsers without Opus),
//   plus src/content/ost-durations.json (exact running times, shown on the record sleeves).
import { execFileSync, spawnSync } from 'node:child_process'
import { readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import ffmpeg from 'ffmpeg-static'

const src = process.argv[2]
if (!src) { console.error('usage: node tools/encode-ost.mjs <folder>'); process.exit(1) }
mkdirSync('public/music', { recursive: true })
const files = readdirSync(src).filter(f => /^\d\d\. .+\.wav$/i.test(f)).sort()
const durations = {}
for (const f of files) {
  const no = f.slice(0, 2), input = join(src, f)
  // running time from ffmpeg's own probe line
  const probe = spawnSync(ffmpeg, ['-hide_banner', '-i', input], { encoding: 'utf8' })
  const m = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(probe.stderr)
  durations[no] = m ? +(+m[1] * 3600 + +m[2] * 60 + +m[3]).toFixed(2) : 0
  for (const [ext, args] of [
    ['webm', ['-c:a', 'libopus', '-b:a', '160k', '-vbr', 'on', '-application', 'audio']],
    ['m4a', ['-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart']],
  ]) {
    const out = join('public/music', no + '.' + ext)
    if (existsSync(out)) continue
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-vn', ...args, out])
  }
  console.log(no, f, durations[no] + 's')
}
writeFileSync('src/content/ost-durations.json', JSON.stringify(durations, null, 1) + '\n')
console.log('done', files.length)

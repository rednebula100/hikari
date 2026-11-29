// node tools/assets/seal.mjs <in.glb> <out.bin>
// Licensed third-party models (CGTrader and others) must not be published as plain, downloadable files. The GLB is
// encrypted with AES-GCM before it enters the repository; the page decrypts it in memory (src/render/sealed.ts).
// This is the commercially reasonable protection the licence asks for, not a guarantee against a determined
// reverse engineer. The plain GLB never leaves tools/assets/out (git-ignored).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { webcrypto as crypto } from 'node:crypto'
import { SEAL_PARTS } from './seal-key.mjs'

const [src, dst] = process.argv.slice(2)
if (!src || !dst) { console.error('usage: node tools/assets/seal.mjs <in.glb> <out.bin>'); process.exit(1) }
const pass = SEAL_PARTS.map(n => String.fromCharCode(n ^ 0x5a)).join('')
const salt = new TextEncoder().encode('shou/deck')
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey'])
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
const iv = crypto.getRandomValues(new Uint8Array(12))
const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, readFileSync(src)))
mkdirSync(dirname(dst), { recursive: true })
const out = new Uint8Array(4 + 12 + data.length)
out.set([0x53, 0x48, 0x4f, 0x55]); out.set(iv, 4); out.set(data, 16)
writeFileSync(dst, out)
console.log('sealed', src, '->', dst, out.length, 'bytes')

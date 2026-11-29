// Licensed models arrive sealed (AES-GCM, tools/assets/seal.mjs) and are opened here, in memory, just before
// three.js parses them. Commercially reasonable protection for third-party assets, not DRM.
const P = [37,45,6,19,36,14,26,237,242,210,8,205,201,245,183,216,188,185,252,245,144,149,218,147,140,155,107,130,187,104,72,107,59,88,64,69,43,61,37,111];
let key: Promise<CryptoKey> | null = null;
function deriveKey() {
  const pass = P.slice().reverse().map((n, i) => String.fromCharCode(((n - i * 7) & 255) ^ 0x5a)).join('');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey'])
    .then(b => crypto.subtle.deriveKey({ name: 'PBKDF2', salt: new TextEncoder().encode('shou/deck'), iterations: 120000, hash: 'SHA-256' }, b, { name: 'AES-GCM', length: 256 }, false, ['decrypt']));
}
/** Fetch and open a sealed model; resolves to the plain GLB bytes. */
export async function openSealed(url: string, progress?: (f: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url); if (!res.ok) throw new Error('model ' + res.status);
  const total = Number(res.headers.get('content-length')) || 0, reader = res.body?.getReader();
  let buf: Uint8Array<ArrayBuffer>;
  if (reader && total) {
    buf = new Uint8Array(total); let at = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; buf.set(value, at); at += value.length; progress?.(at / total * .9); }
  } else buf = new Uint8Array(await res.arrayBuffer());
  if (buf[0] !== 0x53 || buf[1] !== 0x48 || buf[2] !== 0x4f || buf[3] !== 0x55) throw new Error('not a sealed model');
  key ??= deriveKey();
  const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(4, 16) }, await key, buf.subarray(16));
  progress?.(1);
  return out;
}

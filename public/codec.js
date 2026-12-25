// Packs speech small enough to travel with the race data: 16,000 samples a second, 4 bits each (IMA ADPCM).
// Every packet stands alone, so a missing one never spoils the next.
export const RATE = 16000, FRAME = 640; // 40 ms
const STEP = Array.from({ length: 89 }, (_, i) => Math.min(32767, Math.floor(7 * 1.1 ** i + 0.5))), MOVE = [-1, -1, -1, -1, 2, 4, 6, 8];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function next(s, c) { const st = STEP[s.i]; let d = st >> 3; if (c & 4) d += st; if (c & 2) d += st >> 1; if (c & 1) d += st >> 2; s.p = clamp(s.p + (c & 8 ? -d : d), -32768, 32767); s.i = clamp(s.i + MOVE[c & 7], 0, 88); return s.p; }
// at: the step size the last packet ended with, so a packet starts at the right loudness
export function pack(f, at = 0) {
  const o = new Uint8Array(3 + FRAME / 2), s = { p: clamp(Math.round(f[0] * 32767), -32768, 32767), i: at }; o[0] = s.p & 255; o[1] = (s.p >> 8) & 255; o[2] = at;
  for (let k = 0; k < FRAME; k++) { const st = STEP[s.i]; let d = Math.round(f[k] * 32767) - s.p, c = 0; if (d < 0) { c = 8; d = -d; } if (d >= st) { c |= 4; d -= st; } if (d >= st >> 1) { c |= 2; d -= st >> 1; } if (d >= st >> 2) c |= 1; next(s, c); o[3 + (k >> 1)] |= k & 1 ? c << 4 : c; }
  return { bytes: o, at: s.i };
}
export function unpack(b) {
  const f = new Float32Array(FRAME); if (b.length !== 3 + FRAME / 2 || b[2] > 88) return f; const s = { p: ((b[0] | (b[1] << 8)) << 16) >> 16, i: b[2] };
  for (let k = 0; k < FRAME; k++) f[k] = next(s, k & 1 ? b[3 + (k >> 1)] >> 4 : b[3 + (k >> 1)] & 15) / 32768; return f;
}
export const toText = (b) => btoa(String.fromCharCode(...b)), toBytes = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
export function loud(f) { let e = 0; for (const x of f) e += x * x; return Math.sqrt(e / f.length); }

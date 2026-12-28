// The world around the car: grandstands, rain, spray, pit stops and the podium. Computed like the engine (engine.js), with no
// recordings. Runs in a worker, so making the sounds never holds up the picture. audio.js plays them.
import { ring, peak, low, high } from './engine.js';
const rng = (seed) => { let a = (seed * 0x9e3779b1) | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const SR = 24000, WIDE = 32000; // voices carry little above 10 kHz; rain needs more

// Scales to a wanted loudness and rounds off the few highest peaks
function level(chans, rms) { let m = 0, n = 0; for (const x of chans) for (const v of x) { m += v * v; n++; } const k = rms / Math.sqrt(m / n || 1); for (const x of chans) for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k * 1.1) / 1.1; return chans; }
const top = (x, want = 0.9) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] *= want / (m || 1); return x; };

// ---------- voices ----------
// The mouth: three resonances (Hz) for each vowel
const VOWELS = { ah: [800, 1250, 2700], oh: [520, 920, 2500], eh: [560, 1850, 2600], oo: [340, 820, 2300], ae: [700, 1700, 2600] };
function reson(sr) { let y1 = 0, y2 = 0, a = 0, b = 0, g = 0; return { tune(f, bw) { const r = Math.exp((-Math.PI * bw) / sr); a = 2 * r * Math.cos((2 * Math.PI * f) / sr); b = -r * r; g = (1 - r) * Math.sqrt(1 - 2 * r * Math.cos((4 * Math.PI * f) / sr) + r * r); }, run(x) { const y = g * x + a * y1 + b * y2; y2 = y1; y1 = y; return y; } }; }
// One person. effort 0 = talking, 1 = shouting at the top of their voice
export function voice(sr, seed, { from, to, pitch, rise, time, effort }) {
  const r = rng(seed * 6151 + 11), N = Math.round(sr * time), x = new Float32Array(N), F = [reson(sr), reson(sr), reson(sr)], A = VOWELS[from], B = VOWELS[to], size = pitch > 300 ? 1.14 : 1, soft = low(sr, 500 + effort * 5500), wob = 4.5 + r() * 2.5, rough = 0.01 + effort * 0.022;
  let ph = r(), jit = 0, last = 1, breath = 0; const edge = pitch / sr, lip = high(sr, 900), thin = high(sr, 1500), crack = effort > 0.6 && r() < 0.4 ? 0.25 + r() * 0.5 : 9;
  for (let i = 0; i < N; i++) {
    const u = i / N, t = i / sr;
    if (i % 24 === 0) { const g = clamp((u - 0.12) / 0.55, 0, 1); for (let k = 0; k < 3; k++) F[k].tune((A[k] + (B[k] - A[k]) * g) * size, [90, 120, 190][k] * (1 + effort * 0.8)); jit = jit * 0.75 + (r() - 0.5) * rough; }
    const f = pitch * (1 + rise * Math.sin(Math.min(1, u * 1.35) * Math.PI) + 0.014 * Math.sin(2 * Math.PI * wob * t) + jit) * (Math.abs(u - crack) < 0.04 ? 1.35 : 1); ph += f / sr; if (ph >= 1) { ph -= 1; last = 1 + (r() - 0.5) * (0.15 + effort * 0.55); }
    // The vocal cords open slowly and snap shut: the snap makes the bright edge that carries across a circuit
    let saw = 2 * ph - 1; if (ph < edge) { const q = ph / edge; saw -= q + q - q * q - 1; } else if (ph > 1 - edge) { const q = (ph - 1) / edge; saw -= q * q + q + q + 1; }
    breath = lip(r() * 2 - 1) * (0.1 + effort * 0.4) * (0.5 + ph); const cord = -saw * last * (1 + effort * 0.35 * Math.sin(2 * Math.PI * 71 * t)), src = soft(cord * (1 - effort * 0.75) + thin(cord) * effort * 1.9) + breath, env = Math.min(1, t / 0.045) * Math.min(1, (N - i) / (sr * Math.min(0.32, time * 0.45)));
    x[i] = Math.tanh((F[0].run(src) * 1.0 + F[1].run(src) * (0.55 + effort * 0.75) + F[2].run(src) * (0.2 + effort * 0.95) + src * 0.06 * effort) * (1.2 + effort)) * env;
  }
  return top(x);
}
// A few words: syllables of changing vowels, the voice sinking towards the end, with s and t sounds between them
function phrase(sr, seed) {
  const r = rng(seed * 419 + 3), woman = r() < 0.45, base = (woman ? 195 : 112) * (0.9 + r() * 0.35), n = 4 + ((r() * 6) | 0), all = Object.keys(VOWELS), parts = []; let at = 0;
  for (let k = 0; k < n; k++) { const time = 0.1 + r() * 0.14; parts.push([at, voice(sr, seed * 50 + k, { from: all[(r() * 5) | 0], to: all[(r() * 5) | 0], pitch: base * (1.12 - (0.25 * k) / n + r() * 0.18), rise: (r() - 0.4) * 0.3, time, effort: 0.3 + r() * 0.25 }), 0.5 + r() * 0.5]); at += time * (0.85 + r() * 0.35) + (r() < 0.3 ? 0.07 : 0); }
  const x = new Float32Array(Math.ceil((at + 0.4) * sr)); for (const [t, v, g] of parts) { const o = Math.round(t * sr); for (let i = 0; i < v.length; i++) x[o + i] += v[i] * g; if (r() < 0.6) { const h = high(sr, 2600), len = sr * (0.02 + r() * 0.06); for (let i = 0; i < len; i++) x[o + i] += h(r() * 2 - 1) * 0.2 * Math.sin((Math.PI * i) / len); } }
  return top(x);
}
const SHOUTS = [['eh', 'ae'], ['oo', 'ae'], ['ae', 'ah'], ['eh', 'eh'], ['ah', 'ae'], ['oo', 'oo'], ['ae', 'eh']];
const cast = (r, k, effort) => { const woman = r() < 0.38, [from, to] = SHOUTS[k % SHOUTS.length]; return { from, to, effort, pitch: (woman ? 330 : 205) * (1 + r() * 0.55) * (1 + effort * 0.3), rise: 0.08 + r() * 0.45, time: 0.35 + r() * 0.95 }; };
// Scatters many people over a stereo loop, each at their own place, distance and moment
function scatter(sr, seconds, people, count, seed, amp = 0.55, far = 3) { // far: how many of them are in the distance
  const N = Math.round(sr * seconds), L = new Float32Array(N), R = new Float32Array(N), r = rng(seed);
  for (let k = 0; k < count; k++) {
    const x = people[(r() * people.length) | 0], rate = 0.86 + r() * 0.3, g = amp * (0.12 + 0.88 * r() ** far), pan = r() * Math.PI * 0.5, gl = g * Math.cos(pan), gr = g * Math.sin(pan), at = (r() * N) | 0, late = Math.round((r() - 0.5) * 0.0012 * sr), n = Math.floor((x.length - 2) / rate);
    for (let i = 0, q = 0; i < n; i++, q += rate) { const j = q | 0, v = x[j] + (x[j + 1] - x[j]) * (q - j); let a = at + i; if (a >= N) a -= N; let b = a + late; if (b >= N) b -= N; else if (b < 0) b += N; L[a] += v * gl; R[b] += v * gr; }
  }
  return [L, R];
}
// Sound bouncing about under the roof of the stand: short echoes that run round the loop, so no seam
function smear(sr, chans, taps) { return chans.map((x, c) => { const N = x.length, y = Float32Array.from(x); for (const [t, g] of taps) { const d = Math.round(sr * t * (c ? 1.09 : 1)); for (let i = 0; i < N; i++) y[i] += x[(i - d + N) % N] * g; } return y; }); }
const hall = (r, g) => Array.from({ length: 24 }, () => { const t = 0.007 + r() * 0.22; return [t, (r() < 0.5 ? -g : g) * Math.exp(-t / 0.09)]; }); // two dozen uneven echoes, so no pitch of their own
function clap(sr, r, hollow = r()) { const N = Math.round(sr * 0.05), x = new Float32Array(N), p = peak(sr, 900 + hollow * 1150, 1.6, 14), h = high(sr, 500), l = low(sr, 6000); for (let i = 0; i < N; i++) { const t = i / sr; x[i] = l(h(p(r() * 2 - 1))) * Math.exp(-t * 250) * Math.min(1, t * 3000); } return top(x); }

// Talking and shuffling: what a full stand sounds like when nothing is happening
export function murmurLoop(sr = SR) { const people = Array.from({ length: 30 }, (_, k) => phrase(sr, 300 + k)); return level(smear(sr, scatter(sr, 6.3, people, 230, 91), [[0.023, 0.5], [0.051, 0.38], [0.087, 0.26], [0.134, 0.16]]).map((x) => ring(ring(x, low(sr, 3400)), high(sr, 230))), 0.16); }
// Everybody on their feet: shouts, long cheers and applause, too many to pick one out
export function roarLoop(sr = SR) {
  const r = rng(977), people = Array.from({ length: 40 }, (_, k) => voice(sr, 40 + k, cast(r, k, 0.72 + r() * 0.28))), claps = Array.from({ length: 14 }, () => clap(sr, r));
  const a = scatter(sr, 7.1, people, 300, 53, 0.55, 2), b = scatter(sr, 7.1, claps, 9000, 71, 0.36, 0.8); a.forEach((x, c) => { for (let i = 0; i < x.length; i++) x[i] += b[c][i]; });
  return level(smear(sr, a, hall(rng(5), 0.2)).map((x) => ring(ring(ring(x, low(sr, 6500)), high(sr, 480)), peak(sr, 1900, 0.7, 5))), 0.17);
}
// A paddock full of people clapping: a few close by, most further off. Too few sound like firecrackers, too many like rain
const ROOM = [[0.009, 0.42], [0.017, -0.36], [0.029, 0.33], [0.043, -0.27], [0.061, 0.23], [0.084, 0.18], [0.113, -0.13], [0.149, 0.1]];
export function applauseLoop(sr = SR) {
  const N = Math.round(sr * 5.7), L = new Float32Array(N), R = new Float32Array(N), r = rng(6211), claps = Array.from({ length: 160 }, () => clap(sr, r));
  for (let k = 0; k < 130; k++) { const mine = (r() * 158) | 0, beats = Math.round(5.7 * (3 + r() * 2.2)), pan = r() * Math.PI * 0.5, g = 0.08 + 0.7 * r() ** 2, from = r() * N; // everybody keeps their own beat
    for (let b = 0; b < beats; b++) { const x = claps[mine + ((r() * 3) | 0)], at = (from + ((b + (r() - 0.5) * 0.2) / beats) * N + N) % N | 0, v = g * (0.6 + r() * 0.4), gl = v * Math.cos(pan), gr = v * Math.sin(pan); for (let i = 0; i < x.length; i++) { const q = (at + i) % N; L[q] += x[i] * gl; R[q] += x[i] * gr; } } }
  return level(smear(sr, [L, R], hall(r, 0.25)), 0.11);
}
// A knot of friends whooping together, for the moments that matter
export const cheers = (sr = SR) => [1, 2, 3, 4, 5].map((k) => { const r = rng(8123 + k * 77), N = Math.round(sr * 2.1), x = new Float32Array(N), h = high(sr, 260); for (let j = 0; j < 8 + k; j++) { const v = voice(sr, 700 + k * 40 + j, cast(r, (r() * 7) | 0, 0.78 + r() * 0.22)), at = Math.round(r() ** 1.6 * 0.7 * sr), g = 0.25 + 0.75 * r(); for (let i = 0; i < v.length && at + i < N; i++) x[at + i] += v[i] * g; } for (const [t, g] of ROOM) { const d = Math.round(t * sr); for (let i = N - 1; i >= d; i--) x[i] += x[i - d] * g * 0.6; } for (let i = 0; i < N; i++) x[i] = h(x[i]) * Math.min(1, (N - i) / (sr * 0.2)); return top(x); });
// Two fingers in the mouth
export function whistle(sr = SR, seed = 1) { const r = rng(seed * 733 + 5), N = Math.round(sr * (0.5 + r() * 0.35)), x = new Float32Array(N), f0 = 1900 + r() * 500, up = 0.18 + r() * 0.3, n = low(sr, 900); let ph = 0; for (let i = 0; i < N; i++) { const u = i / N, dip = u < 0.38 ? u / 0.38 : 1 - 0.55 * ((u - 0.38) / 0.62), t = i / sr; ph += (2 * Math.PI * f0 * (1 + up * dip + n(r() - 0.5) * 0.12)) / sr; const gap = 1 - 0.75 * Math.exp(-(((u - 0.36) * 22) ** 2)); x[i] = (Math.sin(ph) + 0.12 * Math.sin(ph * 2) + (r() - 0.5) * 0.16) * Math.min(1, t / 0.02) * Math.min(1, (N - i) / (sr * 0.07)) * gap; } return top(x); }
// The gas horn somebody always brings
export function horn(sr = SR) { const N = Math.round(sr * 1.15), x = new Float32Array(N), l = low(sr, 2600), p = peak(sr, 1150, 1.5, 8), r = rng(37); let a = 0, b = 0; for (let i = 0; i < N; i++) { const t = i / sr, f = 1 - 0.1 * Math.exp(-t * 22) - 0.05 * clamp((t - 0.95) / 0.2, 0, 1); a = (a + (462 * f) / sr) % 1; b = (b + (581 * f) / sr) % 1; x[i] = p(l((a < 0.3 ? 1 : -0.4) + (b < 0.3 ? 0.8 : -0.32) + (r() - 0.5) * 0.5)) * Math.min(1, t / 0.018) * Math.min(1, (N - i) / (sr * 0.12)); } return top(x); }

// ---------- rain ----------
// drops: how many a second. Each is a tiny tick; the hiss underneath is all the ones too far away to tell apart
export function rainLoop(sr = WIDE) {
  const N = Math.round(sr * 4.9), out = [0, 1].map((c) => { const r = rng(211 + c * 64), x = new Float32Array(N), far = new Float32Array(N); for (let i = 0; i < N; i++) far[i] = r() * 2 - 1;
    const h = ring(ring(ring(far, high(sr, 500)), low(sr, 5200)), peak(sr, 1500, 0.6, 4)); for (let i = 0; i < N; i++) x[i] = h[i] * 0.3;
    for (let k = 0; k < 2600 * 4.9; k++) { const at = (r() * N) | 0, f = 1300 + r() ** 1.6 * 7000, a = 0.05 + 0.6 * r() ** 6, len = sr * (0.0006 + r() * 0.0022), w = (2 * Math.PI * f) / sr, m = len * 5; for (let i = 0; i < m; i++) x[(at + i) % N] += a * Math.exp(-i / len) * (0.35 * Math.sin(w * i) + (r() * 2 - 1) * 0.8); }
    return x; });
  return level(out, 0.13);
}
// Drops landing on the car and the helmet, close to the ear: duller and one by one
export function patterLoop(sr = SR) { const N = Math.round(sr * 5.3), out = [0, 1].map((c) => { const r = rng(9091 + c * 31), x = new Float32Array(N); for (let k = 0; k < 110 * 5.3; k++) { const at = (r() * N) | 0, f = 260 + r() ** 2 * 1500, a = 0.12 + 0.88 * r() ** 3.5, len = sr * (0.003 + r() * 0.007), w = (2 * Math.PI * f) / sr; for (let i = 0; i < len * 6; i++) x[(at + i) % N] += a * (0.45 * Math.exp(-i / (len * 0.5)) * Math.sin(w * i) + 0.9 * (r() * 2 - 1) * Math.exp(-i / (len * 0.3))); } return x; }); return level(out, 0.08); }
// Tyres throwing up water: a wet roar that comes in sheets
export function washLoop(sr = WIDE) { const N = Math.round(sr * 3.7), out = [0, 1].map((c) => { const r = rng(5051 + c * 17), x = new Float32Array(N), slow = new Float32Array(N); for (let i = 0; i < N; i++) { x[i] = r() * 2 - 1; slow[i] = r() * 2 - 1; } const m = ring(ring(slow, low(sr, 13)), low(sr, 13)); top(m, 1); const y = ring(ring(ring(x, high(sr, 380)), low(sr, 5600)), peak(sr, 1150, 0.8, 7)); for (let i = 0; i < N; i++) y[i] *= 0.72 + 0.4 * m[i]; return y; }); return level(out, 0.17); }

// ---------- pit stop ----------
// The wheel gun: an air motor hammering the nut. Off: it bites, then spins free. On: it runs the nut down, then hammers it tight
export function gunSound(sr = WIDE, on, seed = 1) {
  const r = rng(seed * 389 + (on ? 7 : 2)), T = on ? 0.62 : 0.5, N = Math.round(sr * T), x = new Float32Array(N), air = peak(sr, 3300, 0.9, 10), airH = high(sr, 1500), case1 = peak(sr, 1050 + r() * 200, 2.5, 9), soft = low(sr, 6800), rings = [1730, 2610, 3890, 5230].map((f) => f * (0.95 + r() * 0.1)); let ph = 0, hit = 0, since = 9, amp = 0, jog = 0.5;
  for (let i = 0; i < N; i++) {
    const t = i / sr, u = t / T, tight = on ? clamp((u - 0.42) / 0.1, 0, 1) : clamp((0.42 - u) / 0.1, 0, 1), spin = Math.min(1, t / 0.05) * (1 - 0.42 * tight), f = 160 + 270 * spin * (on ? 1 : 0.75 + 0.5 * u); ph = (ph + f / sr) % 1;
    hit += ((52 + 12 * u) * (0.85 + 0.3 * jog)) / sr; since += 1 / sr; if (hit >= 1) { hit -= 1; since = 0; jog = r(); amp = tight * (0.75 + r() * 0.4); }
    let v = (2 * ph - 1) * 0.13 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 23 * t)) + airH(air(r() * 2 - 1)) * 0.34 * (0.55 + 0.45 * spin) * (0.75 + 0.25 * ph); v = case1(v);
    if (since < 0.05) { v += amp * 0.6 * Math.sin(2 * Math.PI * 170 * since) * Math.exp(-since * 170); for (let k = 0; k < 4; k++) v += amp * 0.16 * Math.sin(2 * Math.PI * rings[k] * since * (1 + 0.02 * amp)) * Math.exp(-since * (210 + k * 60)); v += amp * (r() * 2 - 1) * 3.4 * Math.exp(-since * 520); }
    x[i] = soft(Math.tanh(v * 0.9)) * Math.min(1, t / 0.012) * Math.min(1, (N - i) / (sr * 0.07));
  }
  return top(x);
}
// The car going up on the jacks, and dropping back onto its tyres
export function jackSound(sr = SR, down) { const r = rng(down ? 61 : 29), N = Math.round(sr * (down ? 0.5 : 0.36)), x = new Float32Array(N), dull = low(sr, 900), hiss = high(sr, 1900), rattle = [640, 1010, 1490, 2230].map((f) => [f * (0.95 + r() * 0.1), r() * 0.03]);
  for (let i = 0; i < N; i++) { const t = i / sr, n = r() * 2 - 1; let v = Math.sin(2 * Math.PI * (down ? 58 * t + 1.1 * (1 - Math.exp(-t * 40)) : 92 * t)) * Math.exp(-t * (down ? 11 : 26)) * (down ? 1.1 : 0.6) + dull(n) * 1.6 * Math.exp(-t * 32); if (down && t > 0.13) v += 0.45 * Math.sin(2 * Math.PI * 66 * (t - 0.13)) * Math.exp(-(t - 0.13) * 20); for (const [f, at] of rattle) if (t > at) v += 0.16 * Math.sin(2 * Math.PI * f * (t - at)) * Math.exp(-(t - at) * (down ? 42 : 60)); if (!down) v += hiss(n) * 0.2 * Math.exp(-(((t - 0.12) * 14) ** 2)); x[i] = Math.tanh(v * 1.3) * Math.min(1, t * 2500) * Math.min(1, (N - i) / (sr * 0.05)); } return top(x); }
// A tyre pushed onto the hub
export function tyreThump(sr = SR) { const r = rng(83), N = Math.round(sr * 0.24), x = new Float32Array(N), l = low(sr, 620); for (let i = 0; i < N; i++) { const t = i / sr; x[i] = (Math.sin(2 * Math.PI * (118 * t + 0.5 * (1 - Math.exp(-t * 50)))) * Math.exp(-t * 24) + l(r() * 2 - 1) * 2 * Math.exp(-t * 46)) * Math.min(1, t * 1500) * Math.min(1, (N - i) / (sr * 0.03)); } return top(x); }
// Confetti cannons
export function cannon(sr = SR) { const r = rng(149), N = Math.round(sr * 1.3), x = new Float32Array(N), l = low(sr, 1500), h = high(sr, 2400); for (let i = 0; i < N; i++) { const t = i / sr, n = r() * 2 - 1, q = t - 0.055; const bang = (e) => (e < 0 ? 0 : Math.sin(2 * Math.PI * (74 * e + 0.8 * (1 - Math.exp(-e * 55)))) * Math.exp(-e * 15) + l(n) * 2.2 * Math.exp(-e * 38)); x[i] = Math.tanh(bang(t) + 0.8 * bang(q) + h(n) * 0.22 * Math.min(1, t * 30) * Math.exp(-t * 3.6)) * Math.min(1, t * 1500) * Math.min(1, (N - i) / (sr * 0.2)); } return top(x); }

// Everything, in the order it is likely to be needed: [name, sample rate, channels]
export function* everything() {
  yield ['murmur', SR, murmurLoop()]; yield ['roar', SR, roarLoop()]; yield ['rain', WIDE, rainLoop()]; yield ['patter', SR, patterLoop()]; yield ['wash', WIDE, washLoop()];
  yield* cheers().map((x) => ['cheer', SR, [x]]); yield* [1, 2, 3].map((k) => ['whistle', SR, [whistle(SR, k)]]); yield ['horn', SR, [horn()]];
  for (const k of [1, 2]) { yield ['gunOff', WIDE, [gunSound(WIDE, false, k)]]; yield ['gunOn', WIDE, [gunSound(WIDE, true, k)]]; }
  yield ['jackUp', SR, [jackSound(SR, false)]]; yield ['jackDown', SR, [jackSound(SR, true)]]; yield ['thump', SR, [tyreThump()]]; yield ['cannon', SR, [cannon()]]; yield ['applause', SR, applauseLoop()];
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = () => { for (const [name, sr, chans] of everything()) self.postMessage({ name, sr, chans }, chans.map((c) => c.buffer)); self.postMessage(null); self.close(); };

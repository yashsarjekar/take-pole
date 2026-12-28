// The engine, built from how one works: six cylinders fire in order, each a sharp pressure pulse that rings
// through its exhaust pipe, the shared tailpipe and the airbox. Rendered once into short loops, one per engine
// speed, on and off the throttle. Pure maths (no Web Audio), so it can be measured outside a browser.
export const RPMS = [4200, 5600, 7200, 8900, 10600, 12400];
export const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// Repeats a filter over the loop twice so its end flows into its start without a click
export const ring = (x, f) => { const y = new Float32Array(x.length); for (let pass = 0; pass < 2; pass++) for (let i = 0; i < x.length; i++) y[i] = f(x[i]); return y; };
export function peak(sr, f, q, gain) { // boosts one resonance
  const A = 10 ** (gain / 40), w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al / A; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const b0 = (1 + al * A) / a0, b1 = (-2 * c) / a0, b2 = (1 - al * A) / a0, a2 = (1 - al / A) / a0;
  return (x) => { const y = b0 * x + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}
export const low = (sr, f) => { const k = 1 - Math.exp((-2 * Math.PI * f) / sr); let y = 0; return (x) => (y += (x - y) * k); };
export const high = (sr, f) => { const l = low(sr, f); return (x) => x - l(x); };
function pipe(sr, seconds, back, damp) { // pressure wave bouncing between the valve and the open end
  const n = Math.max(2, Math.round(seconds * sr)), b = new Float32Array(n), l = low(sr, damp); let i = 0;
  return (x) => { const y = x + l(b[i]) * back; b[i] = y; i = (i + 1) % n; return y; };
}

export function engineLoop(sr, rpm, load, seed = 5) {
  const r = rng(seed * 7919 + rpm), cycle = (120 / rpm) * sr, cycles = Math.max(24, Math.round((0.62 * sr) / cycle)), N = Math.round(cycles * cycle), per = N / cycles;
  // A 90-degree V6 fires unevenly (90, then 150 degrees), which gives the growl under the scream
  const fire = [0, 90, 240, 330, 480, 570].map((d) => d / 720), str = [1, 0.86, 0.95, 0.9, 1.04, 0.83], banks = [new Float32Array(N), new Float32Array(N)], hiss = new Float32Array(N);
  const width = sr * (0.00005 + 0.3 / rpm), fall = sr * (load ? 0.00009 + 0.75 / rpm : 0.00016 + 1.3 / rpm);
  for (let k = 0; k < cycles; k++) for (let c = 0; c < 6; c++) {
    const miss = load ? 1 : r() < 0.22 ? 0.1 : 0.75 + r() * 0.6, amp = str[c] * (1 + (r() - 0.5) * (load ? 0.16 : 0.6)) * miss, at = (k + fire[c]) * per + (r() - 0.5) * sr * (load ? 0.00004 : 0.00014), end = Math.ceil(fall * 7);
    for (let j = -2; j < end; j++) { const t = Math.floor(at) + j - at; if (t < 0) continue; const i = (((Math.floor(at) + j) % N) + N) % N, e = (1 - Math.exp(-t / (width * 0.22))) * Math.exp(-t / fall); banks[c & 1][i] += amp * (e - 0.55 * Math.exp(-(((t - fall * 2.6) / fall) ** 2))); hiss[i] += amp * e; }
  }
  for (let i = 0; i < N; i++) hiss[i] *= r() * 2 - 1;
  const gas = ring(ring(hiss, high(sr, 1700)), low(sr, load ? 8200 : 5200));
  const a = ring(banks[0], pipe(sr, 0.00172, -0.3, 6500)), b = ring(banks[1], pipe(sr, 0.00191, -0.3, 6500));
  let x = new Float32Array(N); for (let i = 0; i < N; i++) x[i] = a[i] + b[i] * 0.7 + gas[i] * (load ? 0.55 : 0.32);
  x = ring(x, pipe(sr, 0.0031, 0.14, 3000)); x = ring(x, high(sr, 70));
  for (const [f, q, g] of load ? [[230, 0.8, 9], [640, 1.1, 3], [1250, 1.2, 6], [2500, 1.3, 8], [4200, 1.2, 8]] : [[190, 1, 4], [460, 1.1, 3], [1000, 1.2, 5]]) x = ring(x, peak(sr, f, q, g));
  let m = 0; for (const v of x) m += v * v; const k = (load ? 0.62 : 0.5) / Math.sqrt(m / N); // even loudness, then a little overdrive
  for (let i = 0; i < N; i++) x[i] = Math.tanh(x[i] * k * (load ? 1.9 : 1.3));
  x = ring(x, low(sr, load ? 9500 : 4200)); let mean = 0, top = 0; for (const v of x) mean += v; mean /= N; for (let i = 0; i < N; i++) { x[i] -= mean; top = Math.max(top, Math.abs(x[i])); }
  m = 0; for (let i = 0; i < N; i++) { x[i] *= 0.9 / top; m += x[i] * x[i]; }
  const lev = 0.3 / Math.sqrt(m / N); if (lev < 1) for (let i = 0; i < N; i++) x[i] *= lev;
  return { data: x, rpm: (120 * sr) / per, cycles };
}
// How much of each loop to play at this engine speed: always the two nearest, blended
export function blend(rpm) {
  const g = new Array(RPMS.length).fill(0); let i = 0; while (i < RPMS.length - 2 && rpm > RPMS[i + 1]) i++;
  const f = Math.max(0, Math.min(1, (rpm - RPMS[i]) / (RPMS[i + 1] - RPMS[i]))); g[i] = Math.cos((f * Math.PI) / 2); g[i + 1] = Math.sin((f * Math.PI) / 2); return g;
}

// One-off noises
export function crashSound(sr, kind) { // 0 = tap, 1 = heavy
  const r = rng(kind ? 91 : 37), N = Math.round(sr * (kind ? 1.6 : 0.45)), x = new Float32Array(N), l1 = low(sr, 420), l2 = low(sr, 2600), h = high(sr, 900), p1 = peak(sr, 340, 3, 9), p2 = peak(sr, 1250, 4, 10);
  const chips = Array.from({ length: kind ? 46 : 7 }, () => [r() ** 1.8 * (kind ? 1.2 : 0.25) * sr, 0.2 + r() * 0.8, 1500 + r() * 5200, sr * (0.0015 + r() * 0.008)]);
  let ph = 0; for (let i = 0; i < N; i++) { const t = i / sr, n = r() * 2 - 1; ph += (2 * Math.PI * (kind ? 34 + 70 * Math.exp(-t * 16) : 60 + 80 * Math.exp(-t * 30))) / sr;
    x[i] = Math.sin(ph) * Math.exp(-t * (kind ? 7 : 16)) * 0.95 + l1(n) * 3.2 * Math.exp(-t * (kind ? 9 : 24)) + p2(p1(l2(n))) * 0.5 * Math.exp(-t * (kind ? 13 : 38)) + h(n) * 0.5 * Math.exp(-t * 60); }
  for (const [at, a, f, len] of chips) for (let j = 0; j < len * 6 && at + j < N; j++) x[Math.floor(at + j)] += a * 0.34 * Math.exp(-j / len) * Math.sin((2 * Math.PI * f * j) / sr) * (0.6 + r() * 0.4); // carbon fibre splintering
  for (let i = 0; i < N; i++) x[i] = Math.tanh(x[i] * 1.5) * Math.min(1, (N - i) / (sr * 0.03)); return x;
}
export function popSound(sr, seed) { const r = rng(seed * 331 + 7), N = Math.round(sr * 0.09), x = new Float32Array(N), l = low(sr, 1900), p = peak(sr, 260 + r() * 160, 2, 12); for (let i = 0; i < N; i++) { const t = i / sr; x[i] = Math.tanh(p(l(r() * 2 - 1)) * 2.4 * Math.exp(-t * 75)) * Math.min(1, t * 4000); } return x; }
export function scrapeLoop(sr) { const r = rng(17), N = Math.round(sr * 1.3); let x = new Float32Array(N), e = 0.5; for (let i = 0; i < N; i++) { if (r() < 0.004) e = 0.3 + r() * 0.9; x[i] = (r() * 2 - 1) * e; } for (const [f, q, g] of [[780, 5, 15], [1730, 7, 14], [3100, 6, 11]]) x = ring(x, peak(sr, f, q, g)); x = ring(ring(x, high(sr, 260)), low(sr, 6500)); let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return x.map((v) => (v / m) * 0.9); }
export function roomTail(sr, ch) { const r = rng(400 + ch), N = Math.round(sr * 0.9), l = low(sr, 3200), x = new Float32Array(N); for (let i = 0; i < N; i++) { const t = i / sr; x[i] = l(r() * 2 - 1) * Math.exp(-t * 6.5) * (t < 0.012 ? 0 : 1); } return x; }

// One gear change. Up: the ignition is cut for a few hundredths of a second, unburnt fuel cracks in the exhaust, and the dog
// rings slam into the next gear. Down: a softer clunk with a short bark as the engine is revved to match.
export function shiftSound(sr, up, seed) {
  const r = rng(seed * 977 + (up ? 3 : 8)), N = Math.round(sr * (up ? 0.2 : 0.24)), x = new Float32Array(N), dull = low(sr, up ? 1500 : 900), crack = peak(sr, 700 + r() * 260, 1.4, 11), throat = peak(sr, 190 + r() * 50, 2.2, 13), tick = high(sr, 2600);
  const slam = up ? 0.034 : 0.022, thud = 78 + r() * 14, rings = [1180, 1910, 2740, 3620].map((f) => [f * (0.96 + r() * 0.08), 0.5 + r() * 0.5]);
  for (let i = 0; i < N; i++) {
    const t = i / sr, n = r() * 2 - 1, q = t - slam; let v = 0;
    if (up) { const g = Math.exp(-t * 85) + 0.55 * Math.exp(-Math.abs(t - 0.017) * 210); v += throat(crack(dull(n))) * 1.5 * g * Math.min(1, t * 2500); } // crack, with a second, smaller one just after
    else v += throat(dull(n)) * 1.1 * Math.exp(-Math.abs(t - 0.05) * 34) * Math.min(1, t * 900);
    if (q > 0) { v += Math.sin(2 * Math.PI * (thud * q + 0.9 * (1 - Math.exp(-q * 60)))) * 0.75 * Math.exp(-q * 42); v += tick(n) * 0.5 * Math.exp(-q * 420); for (const [f, a] of rings) v += Math.sin(2 * Math.PI * f * q) * 0.045 * a * Math.exp(-q * 95); }
    x[i] = Math.tanh(v * 1.25) * Math.min(1, (N - i) / (sr * 0.02));
  }
  return x;
}

// Racing line and safe speeds, worked out from the track shape. Used for the painted guide and the driving help.
import { TRACK } from './track.js';
const made = new Map();
// `track` is only given by the race server, which runs several circuits at once
export const lineOf = (T) => { let l = made.get(T.id); if (!l) made.set(T.id, (l = work(T))); return l; };
function work(T) {
const N = T.N, wrap = (i) => ((i % N) + N) % N;
const X = Float64Array.from(T.x), Y = Float64Array.from(T.y), lat = new Float64Array(N);
// Straighten the path as far as the track width allows, coarse to fine.
for (const [k, n] of [[24, 300], [12, 300], [6, 300], [3, 200]]) for (let it = 0; it < n; it++) for (let i = 0; i < N; i++) {
  const a = wrap(i - 2 * k), b = wrap(i - k), c = wrap(i + k), d = wrap(i + 2 * k);
  const tx = (4 * (X[b] + X[c]) - X[a] - X[d]) / 6, ty = (4 * (Y[b] + Y[c]) - Y[a] - Y[d]) / 6;
  const want = (tx - T.x[i]) * -T.ty[i] + (ty - T.y[i]) * T.tx[i], lim = T.hw[i] - 1.3;
  lat[i] += (Math.max(-lim, Math.min(lim, want)) - lat[i]) * 0.5;
  X[i] = T.x[i] - T.ty[i] * lat[i]; Y[i] = T.y[i] + T.tx[i] * lat[i];
}
const K = new Float64Array(N);
for (let i = 0; i < N; i++) {
  const a = wrap(i - 5), b = wrap(i + 5), ux = X[i] - X[a], uy = Y[i] - Y[a], vx = X[b] - X[i], vy = Y[b] - Y[i];
  K[i] = Math.abs((2 * (ux * vy - uy * vx)) / (root(ux, uy) * root(vx, vy) * root(ux + vx, uy + vy)));
}
// Highest speed at each point for a given share of the car's grip, braking early enough for what follows.
function speeds(grip, brake = grip) {
  const v = new Float64Array(N);
  for (let i = 0; i < N; i++) { const q = K[i] - 0.00576 * grip; v[i] = q > 1e-5 ? Math.min(96, Math.sqrt((15.9 * grip) / q)) : 96; }
  for (let p = 0; p < 2; p++) for (let i = N - 1; i >= 0; i--) { const n = v[wrap(i + 1)], dec = brake * (13.5 + 0.0048 * n * n); v[i] = Math.min(v[i], Math.sqrt(n * n + 2 * dec * T.ds)); }
  return v;
}
return { x: X, y: Y, lat, k: K, speeds };
}
function root(a, b) { return Math.sqrt(a * a + b * b); } // not Math.hypot: browsers round it differently
export const LINE = lineOf(TRACK), speeds = LINE.speeds;

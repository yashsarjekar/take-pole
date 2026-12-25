// Real circuit layouts. Uses only + - * / and sqrt so every JS engine produces
// bit-identical numbers (Math.sin & co. are allowed to differ per browser).
import { CIRCUITS } from './circuits.js';
export const WALL = 19;

function build(id, data) {
  const raw = [];
  for (let i = 0; i < data.length; i += 3) raw.push([data[i], data[i + 1], data[i + 2]]);
  const resample = (pts, N) => {
    const m = pts.length, cum = [0];
    for (let i = 0; i < m; i++) {
      const a = pts[i], b = pts[(i + 1) % m], dx = b[0] - a[0], dy = b[1] - a[1];
      cum.push(cum[i] + Math.sqrt(dx * dx + dy * dy));
    }
    const total = cum[m], out = [];
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = (total * i) / N;
      while (cum[j + 1] <= s) j++;
      const f = (s - cum[j]) / (cum[j + 1] - cum[j]), a = pts[j], b = pts[(j + 1) % m];
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
    }
    return { out, total };
  };
  let around = 0; for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length], dx = b[0] - a[0], dy = b[1] - a[1]; around += Math.sqrt(dx * dx + dy * dy); }
  const N = id === 'monza' ? 2900 : 4 * Math.round(around / 8); // about 2 m per sample
  const blur = (arr, times, wrapVal) => { let a = arr; for (let t = 0; t < times; t++) a = a.map((p, i) => wrapVal(a[(i + N - 1) % N], p, a[(i + 1) % N])); return a; };
  let pts = blur(resample(raw, N).out, 8, (a, p, b) => [0.25 * a[0] + 0.5 * p[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * p[1] + 0.25 * b[1], 0.25 * a[2] + 0.5 * p[2] + 0.25 * b[2]]);
  const r = resample(pts, N);
  pts = r.out;
  const ds = r.total / N, F = () => new Float64Array(N);
  const x = F(), y = F(), tx = F(), ty = F(), k = F(), hw = F(), wl = F(), wr = F();
  for (let i = 0; i < N; i++) {
    const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.sqrt(dx * dx + dy * dy);
    x[i] = pts[i][0]; y[i] = pts[i][1]; hw[i] = pts[i][2]; tx[i] = dx / l; ty[i] = dy / l;
  }
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = (i + 1) % N;
    k[i] = (tx[a] * ty[b] - ty[a] * tx[b]) / (2 * ds); // + = right-hander (y points south)
  }
  // Barriers: 19 m out, pulled in on the inside of tight corners so offsets never fold.
  const side = (sg) => {
    let w = Array.from({ length: N }, (_, i) => {
      let m = WALL;
      for (let j = -10; j <= 10; j++) { const q = (i + j + N) % N, c = k[q] * sg; if (c > 0) m = Math.min(m, Math.max(hw[i] + 3, 0.7 / c)); }
      return m;
    });
    return blur(w, 40, (a, p, b) => 0.25 * a + 0.5 * p + 0.25 * b);
  };
  const L = side(-1), R = side(1), z = F();
  for (let i = 0; i < N; i++) { wl[i] = L[i]; wr[i] = R[i]; }
  if (id !== 'monza') apart({ N, ds, x, y, tx, ty, hw, wl, wr, z }, blur);
  // The pit lane runs beside the start straight, on the right, behind a wall that stands closer to the road than the barrier did.
  // It is still well outside the point where a lap is deleted, so recorded laps are not affected. `wo` is the old, outer line.
  const wo = Float64Array.from(wr);
  for (let i = 0; i < N; i++) { const m = i * ds > (N * ds) / 2 ? i * ds - N * ds : i * ds, f = Math.max(0, Math.min(1, (m - PIT.taper) / (PIT.wall0 - PIT.taper), (PIT.wall1 + 25 - m) / 25)); wr[i] = Math.min(wr[i], WALL + (hw[i] + 5.3 - WALL) * f * f * (3 - 2 * f)); }
  return { z, id, N, ds, length: ds * N, x, y, tx, ty, k, hw, wl, wr, wo };
}
// Metres from the finish line. entry/exit: where cars leave and rejoin the road. lane/box: metres right of the middle of the road.
export const PIT = { entry: -110, taper: -55, wall0: -28, wall1: 285, exit: 335, lane: 16.8, box: 21.8, first: 10, length: 231, speed: 22.2 };
// Where two parts of a circuit run close together, barriers move in so neither stands on the other's road.
// Where they cross, one goes over the other on a bridge (z is the road's height).
function apart(T, blur) {
  const { N, ds, x, y, tx, ty, hw, wl, wr, z } = T, far = Math.round(90 / ds), capL = new Array(N).fill(WALL), capR = new Array(N).fill(WALL), cross = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const g = Math.abs(i - j); if (Math.min(g, N - g) < far) continue;
    const dx = x[j] - x[i], dy = y[j] - y[i], d2 = dx * dx + dy * dy; if (d2 > 2500) continue;
    const d = Math.sqrt(d2), lat = dx * -ty[i] + dy * tx[i], along = Math.abs(dx * tx[i] + dy * ty[i]);
    if (d < ds * 1.1 && i < j && !cross.some((c) => Math.abs(c[0] - i) < far)) cross.push([i, j]);
    if (along > 8) continue; const cap = Math.max(hw[i] + 2.1, (d - hw[j] - hw[i]) / 2 + hw[i] - 1.5); if (lat > 0) capR[i] = Math.min(capR[i], cap); else capL[i] = Math.min(capL[i], cap);
  }
  for (const [i, j] of cross) for (let k = -80; k <= 80; k++) { const o = (j + k + N) % N, u = (i + k + N) % N, f = Math.max(0, 1 - Math.max(0, Math.abs(k) - 12) / 68); z[o] = 7 * f * f * (3 - 2 * f); if (Math.abs(k) < 34) { capL[o] = Math.min(capL[o], hw[o] + 2.4); capR[o] = Math.min(capR[o], hw[o] + 2.4); capL[u] = Math.min(capL[u], hw[u] + 4); capR[u] = Math.min(capR[u], hw[u] + 4); } }
  const ease = (cap, w) => { let m = cap.map((v, i) => Math.min(v, w[i])); m = m.map((_, i) => { let q = 99; for (let j = -8; j <= 8; j++) q = Math.min(q, m[(i + j + N) % N]); return q; }); m = blur(m, 14, (a, p, b) => 0.25 * a + 0.5 * p + 0.25 * b); for (let i = 0; i < N; i++) w[i] = Math.max(m[i], hw[i] + 2.05); };
  ease(capL, wl); ease(capR, wr); T.cross = cross;
}
const built = {};
export const loadTrack = (id) => (built[id] ??= (async () => { const c = CIRCUITS.find((q) => q.id === id); if (!c) throw new Error('No such circuit: ' + id); return build(id, (await import(c.file)).default); })());
// The circuit this page (or program) is about. The race server also loads others next to it.
export const TRACK = await loadTrack(CIRCUITS.some((c) => c.id === globalThis.TP_TRACK) ? globalThis.TP_TRACK : 'monza');

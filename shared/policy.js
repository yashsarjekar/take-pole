// Neural driver: observation -> small MLP -> pedals and steering.
// Softsign activations keep inference bit-identical on every device.
import { TRACK } from './track.js';
export const LOOK = [8, 16, 26, 38, 52, 70, 92, 120, 155, 200];
export const OBS = 7 + LOOK.length;
export const ACT = 3;
export const REPEAT = 3;

export function observe(c, o) {
  const T = TRACK, i = c.idx;
  o[0] = c.vx / 45 - 1;
  o[1] = c.vy / 5;
  o[2] = c.r;
  o[3] = c.lat / T.hw[i];
  o[4] = (T.tx[i] * c.hy - T.ty[i] * c.hx) * 4;
  o[5] = c.steer;
  o[6] = c.ers;
  for (let j = 0; j < LOOK.length; j++) {
    const k = (i + Math.round(LOOK[j] / T.ds)) % T.N;
    const dx = T.x[k] - c.x, dy = T.y[k] - c.y;
    o[7 + j] = ((c.hx * dy - c.hy * dx) / Math.sqrt(dx * dx + dy * dy + 1)) * 3;
  }
  return o;
}
export const paramCount = (sizes) => sizes.slice(1).reduce((a, n, i) => a + n * (sizes[i] + 1), 0);

export function makeNet(sizes) {
  const layers = sizes.map((n) => new Float64Array(n));
  return function forward(w, obs) {
    let p = 0, a = obs;
    for (let l = 1; l < sizes.length; l++) {
      const out = layers[l], nIn = sizes[l - 1], last = l === sizes.length - 1;
      for (let j = 0; j < out.length; j++) {
        let s = w[p++];
        for (let i = 0; i < nIn; i++) s += w[p++] * a[i];
        out[j] = last ? s : s / (1 + (s < 0 ? -s : s));
      }
      a = out;
    }
    return a;
  };
}
const q8 = (x) => { const v = Math.round(x * 127); return v > 127 ? 127 : v < -127 ? -127 : v; };

// Returns a function that gives [steer, pedal, boost] for each tick.
export function makeDriver(sizes, w) {
  const net = makeNet(sizes), obs = new Float64Array(OBS), act = [0, 0, 0];
  return function drive(c) {
    if (c.tick % REPEAT === 0) {
      const o = net(w, observe(c, obs));
      act[0] = q8(o[0]); act[1] = q8(o[1]); act[2] = o[2] > 0 ? 1 : 0;
    }
    return act;
  };
}
// int8 weights with one float scale per layer.
export function quantize(sizes, w) {
  const q = new Int8Array(w.length), scales = [];
  let p = 0;
  for (let l = 1; l < sizes.length; l++) {
    const n = sizes[l] * (sizes[l - 1] + 1);
    let m = 1e-9;
    for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(w[p + i]));
    const s = Math.fround(m / 127);
    scales.push(s);
    for (let i = 0; i < n; i++) q[p + i] = Math.round(w[p + i] / s) || 0;
    p += n;
  }
  return { q, scales };
}
export function dequantize(sizes, q, scales) {
  const w = new Float64Array(q.length);
  let p = 0;
  for (let l = 1; l < sizes.length; l++) {
    const n = sizes[l] * (sizes[l - 1] + 1);
    for (let i = 0; i < n; i++, p++) w[p] = q[p] * scales[l - 1];
  }
  return w;
}

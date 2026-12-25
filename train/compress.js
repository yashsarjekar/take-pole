// Teacher -> student distillation (DAgger style), int8 quantisation, then
// quantisation-aware evolution so the tiny network recovers the lost pace.
import { readFileSync, writeFileSync } from 'node:fs';
import { trainES, rollout, noise } from './es.js';
import { newCar, step, verify } from '../shared/sim.js';
import { OBS, ACT, REPEAT, observe, makeNet, makeDriver, paramCount, quantize, dequantize } from '../shared/policy.js';

const T = JSON.parse(readFileSync('models/teacher.json'));
const tw = Float64Array.from(T.theta), S = [OBS, 14, ACT], H = S[1], n = paramCount(S);
const seconds = Number(process.argv[2] || 60);
const clip = (x) => Math.max(-1, Math.min(1, x));
let sw = noise(3, n, new Float64Array(n)).map((x) => x * 0.3);
const X = [], Y = [], tnet = makeNet(T.sizes), snet = makeNet(S), m = new Float64Array(n), v = new Float64Array(n);
let it = 0;
function collect(beta) {
  const c = newCar(), o = new Float64Array(OBS); let a = [0, 0, 0];
  while (!c.done && c.tick < 7500) {
    if (c.tick % REPEAT === 0) {
      observe(c, o);
      const t = Array.from(tnet(tw, o)), y = [clip(t[0]), clip(t[1]), clip(t[2] * 3)];
      X.push(Float64Array.from(o)); Y.push(y);
      const s = Math.random() < beta ? y : Array.from(snet(sw, o)).map(clip);
      a = [Math.round(s[0] * 127), Math.round(s[1] * 127), s[2] > 0 ? 1 : 0];
    }
    step(c, a[0], a[1], a[2]);
    if (c.off) break;
  }
}
function fit(steps) {
  const g = new Float64Array(n), h = new Float64Array(H), base = H * (OBS + 1);
  let loss = 0;
  for (let k = 0; k < steps; k++) {
    g.fill(0);
    for (let b = 0; b < 64; b++) {
      const i = (Math.random() * X.length) | 0, x = X[i], y = Y[i];
      for (let j = 0; j < H; j++) { let s = sw[j * (OBS + 1)]; for (let q = 0; q < OBS; q++) s += sw[j * (OBS + 1) + 1 + q] * x[q]; h[j] = s / (1 + Math.abs(s)); }
      const dh = new Float64Array(H);
      for (let a = 0; a < ACT; a++) {
        const p = base + a * (H + 1); let s = sw[p];
        for (let j = 0; j < H; j++) s += sw[p + 1 + j] * h[j];
        // Clipped targets: no penalty for overshooting an already saturated pedal.
        const e = (Math.abs(y[a]) === 1 && s * y[a] > 1 ? 0 : s - y[a]) * [4, 1, 0.2][a];
        loss += e * e; g[p] += e;
        for (let j = 0; j < H; j++) { g[p + 1 + j] += e * h[j]; dh[j] += e * sw[p + 1 + j]; }
      }
      for (let j = 0; j < H; j++) { const d = dh[j] * (1 - Math.abs(h[j])) ** 2, p = j * (OBS + 1); g[p] += d; for (let q = 0; q < OBS; q++) g[p + 1 + q] += d * x[q]; }
    }
    it++;
    for (let j = 0; j < n; j++) { const q = g[j] / 64; m[j] = 0.9 * m[j] + 0.1 * q; v[j] = 0.999 * v[j] + 0.001 * q * q; sw[j] -= (0.004 * m[j] / (1 - 0.9 ** it)) / (Math.sqrt(v[j] / (1 - 0.999 ** it)) + 1e-8); }
  }
  return loss / steps / 64;
}
const show = (r) => (r.ms ? r.ms / 1000 + 's' : `crashed at ${r.car.dist.toFixed(0)}m`);
let bestS = { fit: -1e9 };
for (let r = 0; r < 14; r++) {
  collect(r === 0 ? 1 : 0.5 ** r); collect(0);
  const loss = fit(2500), e = rollout(S, sw);
  if (e.fit > bestS.fit) bestS = { fit: e.fit, w: Float64Array.from(sw), txt: show(e) };
  console.log(`dagger ${r} samples ${X.length} loss ${loss.toFixed(4)} student ${show(e)}`);
}
const Q = (sizes, w) => { const k = quantize(sizes, w); return { ...k, w: dequantize(sizes, k.q, k.scales) }; };
const q0 = Q(S, bestS.w), raw8 = show(rollout(S, q0.w));
console.log('student float', bestS.txt, '| int8 before tuning', raw8);
const tuned = await trainES({ sizes: S, theta: Float64Array.from(bestS.w), gens: 1e6, seconds, pop: 96, sigma: 0.03, lr: 0.012, quant: true, decay: 0 });
const ace = Q(S, tuned.theta);
const pack = (name, sizes, k, ms) => ({ name, sizes, scales: k.scales, weights: Buffer.from(k.q.buffer).toString('base64'), ms });
const drivers = [pack('ACE', S, ace, rollout(S, ace.w).ms)];
writeFileSync('models/drivers.json', JSON.stringify(drivers));
await import('./rivals.js');
drivers.splice(0, 9, ...JSON.parse(readFileSync('models/drivers.json')));
const chk = JSON.parse(readFileSync('models/house.json'));
const rep = { teacher: { lap: T.ms, params: tw.length, bytes: tw.length * 4 }, studentFloat: { lap: bestS.txt, params: n, bytes: n * 4 }, studentInt8Raw: { lap: raw8 }, studentInt8Tuned: { lap: drivers[0].ms, params: n, bytes: n + ace.scales.length * 4 }, rivals: drivers.map((d) => [d.name, d.ms, d.gen]), house: chk.ms };
writeFileSync('models/report.json', JSON.stringify(rep, null, 1));
console.log(JSON.stringify(rep, null, 1));

// Evolution Strategies (Salimans et al. 2017): workers only exchange seeds and
// scalar scores, so it scales across cores without backprop through physics.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { newCar, step, lapMs } from '../shared/sim.js';
import { TRACK } from '../shared/track.js';
import { makeDriver, paramCount, quantize, dequantize } from '../shared/policy.js';

const HORIZON = 60 * 125;
export function rollout(sizes, w) {
  const c = newCar(), drive = makeDriver(sizes, w);
  let slow = 0;
  while (!c.done && c.tick < HORIZON) {
    const a = drive(c);
    step(c, a[0], a[1], a[2]);
    if (c.off) break;
    slow = c.vx < 7 ? slow + 1 : 0;
    if (slow > 90) break;
  }
  const ms = c.done && c.valid ? lapMs(c) : null;
  return { fit: ms ? TRACK.length + (125 - ms / 1000) * 90 : c.dist, ms, car: c };
}
export function noise(seed, n, out) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const u = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s + 0.5) / 4294967296; };
  for (let i = 0; i < 8; i++) u();
  for (let i = 0; i < n; i += 2) {
    const r = Math.sqrt(-2 * Math.log(u())), t = 6.283185307179586 * u();
    out[i] = r * Math.cos(t);
    if (i + 1 < n) out[i + 1] = r * Math.sin(t);
  }
  return out;
}
if (!isMainThread) {
  parentPort.on('message', ({ sizes, theta, seeds, sigma, quant }) => {
    const n = theta.length, e = new Float64Array(n), w = new Float64Array(n), res = [];
    const score = () => { let p = w; if (quant) { const k = quantize(sizes, w); p = dequantize(sizes, k.q, k.scales); } return rollout(sizes, p).fit; };
    for (const seed of seeds) {
      noise(seed, n, e);
      for (let i = 0; i < n; i++) w[i] = theta[i] + sigma * e[i];
      const a = score();
      for (let i = 0; i < n; i++) w[i] = theta[i] - sigma * e[i];
      res.push([seed, a, score()]);
    }
    parentPort.postMessage(res);
  });
}
export async function trainES({ sizes, theta, gens, pop = 112, sigma = 0.05, lr = 0.03, quant = false, decay = 0.002, seconds = 1e9, onGen }) {
  const W = Math.max(1, os.cpus().length - 2);
  const workers = Array.from({ length: W }, () => new Worker(fileURLToPath(import.meta.url)));
  const n = paramCount(sizes), m = new Float64Array(n), v = new Float64Array(n), e = new Float64Array(n), g = new Float64Array(n);
  let seed = (Math.random() * 1e9) | 0, best = { fit: -1e9 };
  const t0 = Date.now();
  for (let gen = 1; gen <= gens && (Date.now() - t0) / 1000 < seconds; gen++) {
    const f = 1 - Math.min(1, Math.max(gen / gens, (Date.now() - t0) / 1000 / seconds)), sg = sigma * (0.25 + 0.75 * f), rate = lr * (0.15 + 0.85 * f);
    const parts = await Promise.all(workers.map((w, k) => new Promise((ok) => {
      w.once('message', ok);
      w.postMessage({ sizes, theta, sigma: sg, quant, seeds: Array.from({ length: Math.ceil(pop / W) }, (_, j) => seed + k * 1000 + j) });
    })));
    seed += W * 1000;
    const all = parts.flat(), flat = [];
    all.forEach(([, a, b], i) => flat.push([a, i, 0], [b, i, 1]));
    flat.sort((p, q) => p[0] - q[0]);
    const rank = all.map(() => [0, 0]);
    flat.forEach(([, i, s], r) => (rank[i][s] = r / (flat.length - 1) - 0.5));
    g.fill(0);
    all.forEach(([sd], i) => { noise(sd, n, e); const d = rank[i][0] - rank[i][1]; for (let j = 0; j < n; j++) g[j] += d * e[j]; });
    for (let j = 0; j < n; j++) {
      const gj = g[j] / (all.length * 2 * sg) - decay * theta[j];
      m[j] = 0.9 * m[j] + 0.1 * gj; v[j] = 0.999 * v[j] + 0.001 * gj * gj;
      theta[j] += (rate * (m[j] / (1 - 0.9 ** gen))) / (Math.sqrt(v[j] / (1 - 0.999 ** gen)) + 1e-8);
    }
    let p = theta;
    if (quant) { const k = quantize(sizes, theta); p = dequantize(sizes, k.q, k.scales); }
    const now = rollout(sizes, p);
    if (now.fit > best.fit) best = { fit: now.fit, ms: now.ms, theta: Float64Array.from(theta), gen };
    onGen?.({ gen, fit: now.fit, ms: now.ms, best, popBest: flat.at(-1)[0], t: (Date.now() - t0) / 1000 });
  }
  workers.forEach((w) => w.terminate());
  return best;
}

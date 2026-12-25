// Picks the slower rivals from the teacher's own learning history, and records THE MACHINE's opening lap.
// Targets come from tools/human-test.mjs: ROOKIE suits a first-timer, PRO (the opening No. 1) a decent player.
import { readFileSync, writeFileSync } from 'node:fs';
import { rollout } from './es.js';
import { newCar, step, verify } from '../shared/sim.js';
import { makeDriver, quantize, dequantize } from '../shared/policy.js';
const T = JSON.parse(readFileSync('models/teacher.json')), ace = JSON.parse(readFileSync('models/drivers.json')).find((d) => d.name === 'ACE');
const cands = T.snaps.map((s) => { const k = quantize(T.sizes, Float64Array.from(s.theta)); return { ...k, gen: s.gen, ms: rollout(T.sizes, dequantize(T.sizes, k.q, k.scales)).ms }; }).filter((c) => c.ms);
const drivers = [ace];
for (const [name, ms] of [['EXPERT', 101000], ['PRO', 110500], ['ROOKIE', 121000]]) { const c = cands.reduce((a, b) => (Math.abs(b.ms - ms) < Math.abs(a.ms - ms) ? b : a)); drivers.push({ name, sizes: T.sizes, scales: c.scales, weights: Buffer.from(c.q.buffer).toString('base64'), ms: c.ms, gen: c.gen }); }
writeFileSync('models/drivers.json', JSON.stringify(drivers));
const P = drivers.find((d) => d.name === 'PRO'), c = newCar(), dr = makeDriver(P.sizes, dequantize(P.sizes, new Int8Array(Buffer.from(P.weights, 'base64')), P.scales)), out = [];
while (!c.done) { const a = dr(c); step(c, a[0], a[1], a[2]); out.push(a[0] & 255, a[1] & 255, a[2]); }
const chk = verify(Uint8Array.from(out));
if (!chk.ok) throw new Error('house lap failed: ' + chk.reason);
writeFileSync('models/house.json', JSON.stringify({ name: 'THE MACHINE', ms: chk.ms, data: Buffer.from(out).toString('base64') }));
console.log('candidates', cands.map((c) => (c.ms / 1000).toFixed(1)).join(' ')); console.log('rivals', drivers.map((d) => `${d.name} ${d.ms / 1000}`).join(', '));

import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { trainES, noise } from './es.js';
import { OBS, ACT, paramCount } from '../shared/policy.js';
const sizes = [OBS, 48, 48, ACT], n = paramCount(sizes);
const theta = noise(7, n, new Float64Array(n)).map((x) => x * 0.15);
const log = [], snaps = [];
const warm = process.argv[3];
if (warm && existsSync(warm)) { theta.set(JSON.parse(readFileSync(warm)).theta); console.log('warm start from', warm); }
let lastSnap = Infinity;
const best = await trainES({
  sizes, theta, gens: 1e6, seconds: Number(process.argv[2] || 420), pop: 112, sigma: 0.05, lr: 0.025,
  onGen: ({ gen, fit, ms, best, t }) => {
    log.push([gen, Math.round(fit), ms]);
    if (ms && ms < lastSnap * 0.985) { lastSnap = ms; snaps.push({ gen, ms, theta: Array.from(best.theta) }); }
    if (gen % 40 === 0) console.log(`gen ${gen} t=${t.toFixed(0)}s fit=${fit.toFixed(0)} lap=${ms ? ms / 1000 : '-'} best=${best.ms ? best.ms / 1000 : '-'}`);
  },
});
writeFileSync('models/teacher.json', JSON.stringify({ sizes, ms: best.ms, gen: best.gen, theta: Array.from(best.theta), snaps, log }));
console.log('teacher best', best.ms / 1000, 'params', n, 'snapshots', snaps.map((s) => `${s.gen}:${s.ms / 1000}`).join(' '));

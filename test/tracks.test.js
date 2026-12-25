import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUITS } from '../shared/circuits.js';
import { loadTrack } from '../shared/track.js';
import { newCar, step, verify } from '../shared/sim.js';
import { gridCar, stepRace, MAX_CARS } from '../shared/race.js';
import { scenery } from '../public/scenery.js';
const drive = (c, grip) => { const T = c.T, k = (c.idx + Math.round(Math.max(12, c.vx * 0.4) / T.ds)) % T.N, dx = T.x[k] - c.x, dy = T.y[k] - c.y, e = (c.hx * dy - c.hy * dx) / Math.sqrt(dx * dx + dy * dy); let km = 1e-4; for (let q = 0; q < c.vx * 1.6; q += 4) km = Math.max(km, Math.abs(T.k[(c.idx + Math.round(q / T.ds)) % T.N])); return [Math.round(Math.max(-1, Math.min(1, e * 2)) * 127), c.vx < Math.min(90, Math.sqrt(grip / km)) ? 127 : -90, 0]; };
for (const { id, name } of CIRCUITS) test(name + ': walls stay off the road, a lap can be driven and checked, a full grid fits', async () => {
  const T = await loadTrack(id);
  for (let i = 0; i < T.N; i += 3) for (const w of [T.wr[i] + 1.1, -T.wl[i] - 1.1]) { const X = T.x[i] - T.ty[i] * w, Y = T.y[i] + T.tx[i] * w; for (let j = 0; j < T.N; j++) { const dx = X - T.x[j], dy = Y - T.y[j]; if (dx * dx + dy * dy < T.hw[j] ** 2) assert.ok(Math.abs(T.z[i] - T.z[j]) > 3, `wall at ${i} stands on the road at ${j}`); } }
  const c = newCar(T), bytes = []; while (!c.done && c.tick < 14000) { const a = drive(c, 13); step(c, ...a); bytes.push(a[0] & 255, a[1] & 255, a[2]); }
  assert.ok(c.done && c.valid, 'clean lap');
  const cars = Array.from({ length: MAX_CARS }, (_, s) => gridCar(T, s)); for (let t = 0; t < 120; t++) stepRace(cars, cars.map(() => [0, 0, 0]), { laps: 1 }); assert.ok(cars.every((q) => !q.off && !q.wall && Math.abs(q.vx) < 0.1), 'grid is on the road and nobody touches');
  if (id !== 'monza') { const g = scenery(T); for (let i = 0; i < g.trees.length; i += 20) for (let j = 0; j < T.N; j += 2) assert.ok((g.trees[i] - T.x[j]) ** 2 + (g.trees[i + 1] - T.y[j]) ** 2 > 20 ** 2, 'no tree on the road'); }
  assert.equal(verify(Uint8Array.from(bytes), T).ok, true, 'server accepts the same lap');
});

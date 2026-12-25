import test from 'node:test';
import assert from 'node:assert/strict';
import { newCar, step, collide, locate, BODY } from '../shared/sim.js';
import { TRACK as T } from '../shared/track.js';
const energy = (c) => 0.5 * 760 * (c.vx ** 2 + c.vy ** 2) + 0.5 * 1150 * c.r ** 2;
const put = (i, lat, deg, v) => { const c = newCar(), a = (deg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a); c.idx = i; c.x = T.x[i] - T.ty[i] * lat; c.y = T.y[i] + T.tx[i] * lat; c.hx = T.tx[i] * cs - T.ty[i] * sn; c.hy = T.ty[i] * cs + T.tx[i] * sn; c.vx = v; c.s = i * T.ds; locate(c); return c; };
// How far the outermost corner pokes through the barrier face
const poke = (c) => { let m = -99; for (const f of [BODY.front, BODY.back]) for (const z of [BODY.half, -BODY.half]) { const x = c.x + f * c.hx - z * c.hy, y = c.y + f * c.hy + z * c.hx; let b = c.idx, d = 1e9; for (let k = -4; k <= 4; k++) { const j = (c.idx + k + T.N) % T.N, q = (x - T.x[j]) ** 2 + (y - T.y[j]) ** 2; if (q < d) { d = q; b = j; } } const lat = (x - T.x[b]) * -T.ty[b] + (y - T.y[b]) * T.tx[b]; m = Math.max(m, lat > 0 ? lat - T.wr[b] - 1.1 : -lat - T.wl[b] - 1.1); } return m; };
for (const [name, deg, v] of [['glancing', 8, 80], ['hard angle', 35, 70], ['head-on', 90, 60], ['other side', -35, 70]]) test(`${name} wall hit: bodywork stays on the track side, speed is lost, nothing blows up`, () => {
  const c = put(150, deg > 0 ? 12 : -12, deg, v), e0 = energy(c); let hit = 0, worst = -9, spin = 0;
  for (let t = 0; t < 240; t++) { step(c, 0, 0, 0); hit = Math.max(hit, c.hit); worst = Math.max(worst, poke(c)); spin = Math.max(spin, Math.abs(c.r)); assert.ok(Number.isFinite(c.x + c.vx + c.r)); }
  assert.ok(hit > 1, 'hit felt'); assert.ok(worst < 0.15, 'poked through by ' + worst.toFixed(2)); assert.ok(energy(c) < e0);
  if (deg === 90) assert.ok(c.vx < 2 && hit > 40, 'head-on stops the car'); if (deg === 8) assert.ok(c.vx > 30, 'glancing hit keeps most speed ' + c.vx);
  console.log(name, 'impact', hit.toFixed(1), 'max spin', spin.toFixed(2), 'poke', worst.toFixed(2), 'speed after 4s', Math.hypot(c.vx, c.vy).toFixed(1));
});
test('after a head-on hit you can back up and drive away', () => { const c = put(150, 12, 90, 50); for (let t = 0; t < 120; t++) step(c, 0, 0, 0); const l0 = c.lat; for (let t = 0; t < 180; t++) step(c, 127, -127, 0); assert.ok(c.lat < l0 - 3, 'backed off'); for (let t = 0; t < 240; t++) step(c, -127, 127, 0); assert.ok(c.vx > 5, 'moving again'); });
test('car hits car: they separate, momentum is shared, energy is not created', () => {
  const a = put(150, 0, 0, 80), b = put(156, 0.6, 0, 50); let hit = 0; const p0 = a.vx + b.vx, e0 = energy(a) + energy(b);
  for (let t = 0; t < 90 && !hit; t++) { step(a, 0, 0, 0); step(b, 0, 0, 0); hit = collide(a, b); }
  assert.ok(hit > 5); assert.ok(b.vx > 55 && a.vx < 72); assert.ok(a.vx + b.vx <= p0 + 1); assert.ok(energy(a) + energy(b) < e0);
  for (let t = 0; t < 60; t++) { step(a, 0, 0, 0); step(b, 0, 0, 0); collide(a, b); } assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 1.9);
});
test('side by side contact pushes both cars apart', () => { const a = put(150, -0.5, 4, 70), b = put(150, 1.5, -4, 70); let hit = 0; for (let t = 0; t < 40; t++) { step(a, 0, 0, 0); step(b, 0, 0, 0); hit = Math.max(hit, collide(a, b)); } assert.ok(hit > 0.5); assert.ok(b.lat - a.lat > 1.85, String(b.lat - a.lat)); });
test('cars far apart never touch', () => assert.equal(collide(put(100, 0, 0, 50), put(110, 0, 0, 50)), 0));

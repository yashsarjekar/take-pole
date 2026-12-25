import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newCar, step, verify, lapMs } from '../shared/sim.js';
import { makeAssist } from '../shared/assist.js';
import { QUALIFY } from '../server/game.js';
const house = JSON.parse(readFileSync(new URL('../models/house.json', import.meta.url)));
test('full help with only the accelerator held gets round cleanly, but is too slow to qualify', () => {
  const c = newCar(), help = makeAssist(), out = [];
  while (!c.done && c.tick < 9000) { const [s, p] = help(c, 0, 1, 'easy').map((v) => Math.round(v * 127)); step(c, s, p, 0); out.push(s & 255, p & 255, 0); }
  const v = verify(Uint8Array.from(out)); assert.ok(v.ok, v.reason); assert.equal(v.ms, lapMs(c));
  console.log('hands-off lap', v.ms / 1000, 'gate', (house.ms * QUALIFY) / 1000);
  assert.ok(v.ms > house.ms * QUALIFY, 'the help alone must not earn a challenge');
});
test('no help leaves the inputs alone', () => assert.deepEqual(makeAssist()(newCar(), 0.3, -0.5, 'off'), [0.3, -0.5]));

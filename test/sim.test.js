import test from 'node:test';
import assert from 'node:assert/strict';
import { verify, newCar, step } from '../shared/sim.js';
import { lap } from './helper.js';
const good = lap(18);
test('same inputs always give the same time', () => { const a = verify(good), b = verify(good); assert.ok(a.ok); assert.deepEqual(a, b); });
test('changing the inputs changes or voids the lap', () => { const x = Buffer.from(good); for (let i = 900; i < 1500; i += 3) x[i] = 127; const v = verify(x); assert.ok(!v.ok || v.ms !== verify(good).ms); });
test('truncated, padded and malformed laps are rejected', () => {
  assert.equal(verify(good.subarray(0, 3000)).ok, false);
  assert.equal(verify(Buffer.concat([good, Buffer.alloc(3)])).ok, false);
  assert.equal(verify(good.subarray(0, good.length - 1)).ok, false);
  const x = Buffer.from(good); x[2] = 9; assert.equal(verify(x).ok, false);
  assert.equal(verify(Buffer.alloc(0)).ok, false);
});
test('going straight off at turn 1 breaks track limits', () => { const c = newCar(); for (let i = 0; i < 1500; i++) step(c, 0, 127, 0); assert.equal(c.valid, false); });
test('no Math trig in shared physics (would break determinism)', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['sim.js', 'track.js', 'policy.js', 'race.js']) assert.doesNotMatch(readFileSync(new URL('../shared/' + f, import.meta.url), 'utf8').replace(/\/\/.*$/gm, ''), /Math\.(sin|cos|tan|atan|exp|pow|log|tanh|hypot)|\*\*/, f);
});

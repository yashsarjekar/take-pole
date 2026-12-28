// The sounds of the world around the car are computed, so they can be measured: no gaps, no clicks where a loop starts again, no overload
import test from 'node:test'; import assert from 'node:assert/strict';
import { everything } from '../public/ambient.js';
const LOOPS = ['murmur', 'roar', 'rain', 'patter', 'wash', 'applause'], ONCE = ['cheer', 'whistle', 'horn', 'gunOff', 'gunOn', 'jackUp', 'jackDown', 'thump', 'cannon'];
test('every sound is made, clean and at a sensible level', () => {
  const seen = new Set();
  for (const [name, sr, chans] of everything()) { seen.add(name); assert.equal(chans.length, LOOPS.includes(name) ? 2 : 1, name);
    for (const x of chans) { let top = 0, sum = 0, step = 0; for (let i = 0; i < x.length; i++) { assert.ok(Number.isFinite(x[i]), name); top = Math.max(top, Math.abs(x[i])); sum += x[i] * x[i]; if (i) step = Math.max(step, Math.abs(x[i] - x[i - 1])); }
      assert.ok(top <= 1 && Math.sqrt(sum / x.length) > 0.03, `${name}: peak ${top}`);
      if (LOOPS.includes(name)) assert.ok(Math.abs(x[0] - x.at(-1)) <= step, `${name} clicks where it repeats`); else assert.ok(Math.abs(x.at(-1)) < 0.02, `${name} stops with a click`);
      if (LOOPS.includes(name)) { const part = x.length >> 3, l = Array.from({ length: 8 }, (_, k) => { let s = 0; for (let i = k * part; i < (k + 1) * part; i++) s += x[i] * x[i]; return Math.sqrt(s / part); }); assert.ok(Math.min(...l) > Math.max(...l) * 0.45, `${name} has a hole in it`); } } }
  assert.deepEqual([...seen].sort(), [...LOOPS, ...ONCE].sort());
});

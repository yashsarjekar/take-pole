import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUITS } from '../shared/circuits.js';
import { loadTrack } from '../shared/track.js';
import { corners } from '../public/corners.js';

test('every circuit has a second corner early in the lap', async () => {
  for (const c of CIRCUITS) {
    const T = await loadTrack(c.id), q = corners(T); assert.ok(q.length >= 8 && q.length <= 24, `${c.id}: ${q.length} corners`);
    assert.ok(q.every((s, i) => !i || s > q[i - 1]) && q.at(-1) <= T.length, c.id + ' in order');
    assert.ok(q[1] > 350 && q[1] < T.length * 0.25, `${c.id}: second corner ends at ${q[1]} m`);
  }
});

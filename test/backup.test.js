// A backup is only worth something if it can be put back: save a filled database, restore it into an empty one, and compare everything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PgStore } from '../server/store.js';
import { Game } from '../server/game.js';
import { counts, dump, read, restore } from '../server/backup.mjs';
import { lap } from './helper.js';
const URL = process.env.DATABASE_URL || 'postgresql://localhost/takepole', A = `test_${process.pid}_from`, B = `test_${process.pid}_to`;
test('a backup can be restored, and never over existing players', async () => {
  let s = new PgStore(URL, A); try {
    let g = new Game({ store: s, db: await s.open(), house: { name: 'HOUSE', bytes: lap(15) } }); const p = g.register('Backup Tester', 'hashed', 'backup@example.com'); g.practice(p.token, lap(11)); g.played('ready'); g.count('start', new Date().toISOString().slice(0, 10)); await g.saved(); const before = await s.load();
    const file = await dump(URL, A), n = counts(await read(file)); assert.ok(n.players >= 2 && n.laps >= 1 && n.meta >= 1); await s.close();
    assert.deepEqual(await restore(file, URL, B), n); s = new PgStore(URL, B); const after = await s.open(); for (const x of Object.values(before.players)) delete x.sessions; assert.deepEqual(after, before);
    await assert.rejects(restore(file, URL, B), /already has players/); await assert.rejects(read(Buffer.from('nonsense')));
  } finally { await s.close().catch(() => {}); const c = new PgStore(URL); await c.pool.query(`drop schema if exists ${A} cascade`); await c.pool.query(`drop schema if exists ${B} cascade`); await c.pool.end(); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { PgStore } from '../server/store.js';
import { Game, lockPassword } from '../server/game.js';
import { lap, jpg } from './helper.js';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const URL = process.env.DATABASE_URL || 'postgresql://localhost/takepole', schema = 'test_' + process.pid;
const up = await (async () => { const s = new PgStore(URL); try { await s.pool.query('select 1'); return true; } catch { return false; } finally { await s.pool.end(); } })();
test('Postgres keeps everything: accounts, sessions, looks, records, laps, counts, reigns', { skip: !up && 'Postgres is not running' }, async () => {
  let s = new PgStore(URL, schema), t = 1e12;
  try {
    const house = { name: 'HOUSE', bytes: lap(15) }, now = () => t; let g = new Game({ store: s, db: await s.open(), house, now }); await g.saved();
    const a = g.register("O'Neil; drop", await lockPassword('a-long-password')), b = g.register('Meera', await lockPassword('another-password')); const second = await g.login('meera', 'another-password');
    g.look(a.token, { avatar: { skin: 3, code: 'one', helmetC: [1, 2, 3] }, car: { trio: [1, 2, 3], num: 44, paint: 99 } }); g.setFace(a.token, jpg()); g.setFace(a.token, jpg()); g.setFace(b.token, jpg()); g.setFace(b.token, null); g.practice(a.token, lap(16)); g.practice(a.token, lap(17)); g.count('start', new Date(t).toISOString().slice(0, 10)); g.startAttempt(a.token); t += 700e3; const run = g.startAttempt(a.token); t += 200e3; assert.equal(g.finishAttempt(a.token, run.attempt, lap(17)).won, true); g.raceDone([{ id: b.id, won: true, podium: true }]); g.logout(second.token);
    const before = JSON.parse(JSON.stringify(g.db)); await s.close();
    s = new PgStore(URL, schema); const db = await s.open(); const tidy = (d) => JSON.parse(JSON.stringify(d), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([q, x]) => !(['races', 'wins', 'podiums'].includes(q) && !x)).sort()) : v)); delete before.players.house.at; delete db.players.house.at;
    assert.deepEqual(tidy(db), tidy(before)); g = new Game({ store: s, db, house, now }); assert.equal(g.me(a.token).king, true); assert.equal(g.me(a.token).car.num, 44); assert.equal(g.me(a.token).car.paint, 0); assert.equal(g.me(a.token).avatar.code, 'ONE'); assert.equal(g.me(b.token).wins, 1); assert.throws(() => g.me(second.token), /Sign in/); await g.login('ONeil drop', 'a-long-password');
    assert.ok(!JSON.stringify(db).includes('a-long-password'));
  } finally { await s.close(); const c = new PgStore(URL); await c.pool.query(`drop schema if exists ${schema} cascade`); await c.pool.end(); }
});
test('players deleted straight from Postgres leave the game, and do not come back', { skip: !up && 'Postgres is not running' }, async () => {
  const sc = schema + '_del', now = () => 1e12, house = { name: 'HOUSE', bytes: lap(15) }; let s = new PgStore(URL, sc);
  try {
    let g = new Game({ store: s, db: await s.open(), house, now }); const a = g.register('Ana'), b = g.register('Bo'); g.practice(a.token, lap(17)); const k = g.startAttempt(a.token); g.now = () => 1e12 + 200e3; g.finishAttempt(a.token, k.attempt, lap(17)); await g.saved();
    assert.equal(g.state().king.name, 'Ana'); assert.deepEqual(await s.missing(g.db), []);
    const c = g.register('Cy'); assert.deepEqual(await s.missing(g.db), [], 'somebody signing up is not a deleted player'); await g.saved();
    const q = (t) => s.pool.query(t); await q(`delete from attempts`); await q(`delete from reigns where player='${a.id}'`); await q(`delete from players where id='${a.id}'`);
    g.forget(await s.missing(g.db)); await g.saved(); assert.equal(g.state().king.name, 'HOUSE'); assert.equal(g.state().king.bot, true); assert.throws(() => g.me(a.token), /Sign in/); assert.equal(g.me(b.token).name, 'Bo');
    // Still busy in the game when deleted: nothing they do may bring them back
    const d = g.register('Dee', 'x'), e = g.register('Eve', 'x'); g.practice(e.token, lap(17)); await g.saved(); await q(`delete from players where id in ('${d.id}','${e.id}')`); g.practice(d.token, lap(17)); g.setFace(d.token, jpg()); g.logout(d.token); const r = g.startAttempt(e.token); g.now = () => 1e12 + 400e3; assert.equal(g.finishAttempt(e.token, r.attempt, lap(17)).won, true); await g.saved();
    assert.equal((await q(`select 1 from players where name in ('Dee','Eve')`)).rowCount, 0); assert.equal((await s.missing(g.db)).length, 2); g.forget([d.id, e.id]); await g.saved(); assert.equal(g.state().king.name, 'HOUSE'); assert.equal((await q('select player from reigns')).rows.map((x) => x.player).join(), 'house');
    await q('delete from attempts'); await q('delete from reigns'); await q('delete from players'); g.forget(await s.missing(g.db)); await g.saved(); assert.equal(g.state().king.name, 'HOUSE'); assert.equal(g.state().board.length, 0); assert.throws(() => g.me(c.token), /Sign in/);
    await q('delete from reigns'); await q('delete from players'); await s.close(); const old = path.join(mkdtempSync(path.join(tmpdir(), 'tp-')), 'db.json'); writeFileSync(old, JSON.stringify({ players: { z: { id: 'z', name: 'Zed' } }, laps: {}, attempts: {}, reigns: [], challenges: 0 }));
    s = new PgStore(URL, sc); g = new Game({ store: s, db: await s.open(old), house, now }); await g.saved(); assert.deepEqual(Object.keys(g.db.players), ['house'], 'the old file is not copied in a second time'); assert.ok(g.ghost(g.reign.lap).ms > 0);
  } finally { await s.close(); const c = new PgStore(URL); await c.pool.query(`drop schema if exists ${sc} cascade`); await c.pool.end(); }
});
test('an account deleted by its player is gone from Postgres too, with the name free again', { skip: !up && 'Postgres is not running' }, async () => {
  const sc = schema + '_own', house = { name: 'HOUSE', bytes: lap(15) }; let t = 1e12, s = new PgStore(URL, sc); const now = () => t, q = async (x) => (await s.pool.query(x)).rows;
  try {
    let g = new Game({ store: s, db: await s.open(), house, now }); const a = g.register('Ana', await lockPassword('a-long-password'), 'ana@example.com'), b = g.register('Bo'); g.setFace(a.token, jpg()); for (const p of [a, b]) g.practice(p.token, lap(17));
    const k = g.startAttempt(a.token); t += 200e3; g.finishAttempt(a.token, k.attempt, lap(17)); await g.saved(); await q(`insert into tickets values ('t1','${a.id}','r','x',1,now())`); assert.equal(g.state().king.name, 'Ana');
    const late = g.setPassword(a.token, 'another-password', 'a-long-password').catch((e) => e.message); await g.remove(a.token, 'a-long-password'); await late; await g.saved();
    for (const [n, c] of [['players', 'id'], ['sessions', 'player'], ['laps', 'player'], ['records', 'player'], ['faces', 'player'], ['attempts', 'player'], ['tickets', 'player'], ['reigns', 'player']]) assert.equal((await q(`select 1 from ${n} where ${c}='${a.id}'`)).length, 0, n);
    assert.equal(g.state().king.name, 'HOUSE'); const again = g.register('Ana'); await g.saved(); assert.deepEqual(await s.missing(g.db), []); const daily = structuredClone(g.db.daily); await s.close(); s = new PgStore(URL, sc); g = new Game({ store: s, db: await s.open(), house, now }); assert.equal(g.me(again.token).name, 'Ana'); assert.equal(g.me(b.token).name, 'Bo'); assert.deepEqual(g.db.daily, daily);
  } finally { await s.close(); const c = new PgStore(URL); await c.pool.query(`drop schema if exists ${sc} cascade`); await c.pool.end(); }
});

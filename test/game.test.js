import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, lockPassword } from '../server/game.js';
import { lap } from './helper.js';
const slow = lap(11), house = lap(17), mid = lap(18), fast = lap(19);
function setup() { let t = 1e12; const g = new Game({ house: { name: 'HOUSE', bytes: house }, now: () => t }); return { g, wait: (ms) => (t += ms) }; }
const run = (s, tok, bytes) => { const a = s.g.startAttempt(tok); s.wait(120e3); return s.g.finishAttempt(tok, a.attempt, bytes); };
test('practice laps never take #1, even when faster', () => { const { g } = setup(), p = g.register('Ana'); const r = g.practice(p.token, fast); assert.ok(r.pb); assert.equal(g.state().king.name, 'HOUSE'); });
test('must qualify before challenging', () => { const { g } = setup(), p = g.register('Ana'); assert.throws(() => g.startAttempt(p.token), /Qualify/); g.practice(p.token, slow); assert.equal(g.me(p.token).qualified, false); assert.throws(() => g.startAttempt(p.token), /Qualify/); g.practice(p.token, mid); g.startAttempt(p.token); });
test('challenge runs are free and unlimited, and old ones are tidied away', () => { const s = setup(), p = s.g.register('Ana'); s.g.practice(p.token, slow); s.g.practice(p.token, mid); for (let i = 0; i < 8; i++) { s.g.startAttempt(p.token); s.wait(11 * 60e3); } assert.equal(Object.keys(s.g.db.attempts).length, 1); assert.equal(s.g.state().challenges, 8); });
test('test counts are totals per day and refuse nonsense', () => { const { g } = setup(), d = new Date(1e12).toISOString().slice(0, 10); g.count('start', d); g.count('start', d); g.count('lap', d); assert.deepEqual(g.db.stats, { [d]: { start: 2, lap: 1, back: 0, invite: 0 } }); for (const [w, x] of [['hack', d], ['__proto__', d], ['lap', '1999-01-01'], ['lap', '2099-01-01'], ['lap', '__proto__'], ['lap', undefined]]) assert.throws(() => g.count(w, x), /Nothing/); });
test('faster official lap dethrones #1, and the loser can try again at once', () => {
  const s = setup(), a = s.g.register('Ana'), b = s.g.register('Bo');
  s.g.practice(a.token, mid); s.g.practice(b.token, mid); assert.equal(run(s, a.token, mid).won, true); assert.equal(s.g.state().king.name, 'Ana');
  assert.throws(() => s.g.startAttempt(a.token), /already hold/);
  assert.equal(run(s, b.token, mid).won, false, 'tie keeps holder');
  assert.equal(run(s, b.token, fast).won, true); s.g.startAttempt(a.token);
});
test('attempts are single-use, owner-only and cannot arrive too early', () => {
  const s = setup(), a = s.g.register('Ana'), b = s.g.register('Bo'); s.g.practice(a.token, mid);
  const k = s.g.startAttempt(a.token).attempt; assert.throws(() => s.g.finishAttempt(b.token, k, mid), /Unknown/);
  assert.throws(() => s.g.finishAttempt(a.token, k, mid), /faster than/); s.wait(120e3); assert.throws(() => s.g.finishAttempt(a.token, k, mid), /used/);
});
test('names are cleaned and unique; bad tokens fail', () => { const { g } = setup(); assert.equal(g.register('<b>Zed</b>').name, 'bZedb'); assert.throws(() => g.register('BZEDB'), /taken/); assert.throws(() => g.register('!'), /at least/); assert.throws(() => g.me('nope'), /Sign in/); });
test('deleting your own account needs the password, takes everything along and hands No. 1 back', async () => {
  let t = 1e12; const g = new Game({ house: { name: 'HOUSE', bytes: lap(15) }, now: () => t }), a = g.register('Ana', await lockPassword('a-long-password'), 'ana@example.com'), b = g.register('Bo'), day = new Date(t).toISOString().slice(0, 10);
  g.practice(a.token, lap(17)); const k = g.startAttempt(a.token); t += 200e3; g.finishAttempt(a.token, k.attempt, lap(17)); assert.equal(g.state().king.name, 'Ana');
  await assert.rejects(g.remove(a.token, 'wrong-password'), /password is not right/); await assert.rejects(g.remove(a.token), /password is not right/); await assert.rejects(g.remove('nobody', 'x'), /Sign in/); assert.equal(g.me(a.token).name, 'Ana');
  assert.deepEqual(await g.remove(a.token, 'a-long-password'), { id: a.id }); assert.ok(!JSON.stringify(g.db).includes(a.id)); assert.ok(!JSON.stringify(g.db).includes('ana@')); assert.equal(g.state().king.name, 'HOUSE'); assert.throws(() => g.me(a.token), /Sign in/); await assert.rejects(g.login('Ana', 'a-long-password'), /Wrong name/);
  await g.remove(b.token); assert.deepEqual(Object.keys(g.db.players), ['house']); assert.equal(g.register('Ana').name, 'Ana', 'the name is free again'); assert.deepEqual(g.db.daily[day], { joined: 3, left: 2 });
});
test('visits and games are counted per day, as totals only', () => {
  let t = Date.parse('2026-12-26T10:00:00Z'); const g = new Game({ house: { name: 'HOUSE', bytes: lap(17) }, now: () => t }); g.visit('/', { opened: true, today: true, fresh: true }); g.visit('/circuits', { opened: 'yes' }); g.played('practice'); g.played('grid'); t += 864e5; g.visit('/', { opened: true, today: true }); assert.throws(() => g.played('__proto__'), /Nothing/);
  assert.deepEqual(g.db.daily, { '2026-12-26': { 'page:/': 1, visits: 1, people: 1, fresh: 1, 'page:/circuits': 1, practice: 1, grid: 1 }, '2026-12-27': { 'page:/': 1, visits: 1, people: 1 } });
});

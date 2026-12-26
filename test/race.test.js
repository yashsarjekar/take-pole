import { pack as squeeze, unpack as open, toText, toBytes, loud, FRAME } from '../public/codec.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, lockPassword } from '../server/game.js';
import { Rooms } from '../server/rooms.js';
import { CIRCUITS } from '../shared/circuits.js';
import { TRACK as T, loadTrack } from '../shared/track.js';
import { gridCar, stepRace, pack, unpack, order, known, metres, gripOf } from '../shared/race.js';
import { field } from '../shared/ai.js';
import { PIT } from '../shared/track.js';
import { lap } from './helper.js';
const steer = (c, grip = 16) => { const k = (c.idx + Math.round(Math.max(12, c.vx * 0.4) / T.ds)) % T.N, dx = T.x[k] - c.x, dy = T.y[k] - c.y, e = (c.hx * dy - c.hy * dx) / Math.sqrt(dx * dx + dy * dy); let km = 0; for (let q = 0; q < c.vx * 1.6; q += 4) km = Math.max(km, Math.abs(T.k[(c.idx + Math.round(q / T.ds)) % T.N])); return [Math.round(Math.max(-1, Math.min(1, e * 2)) * 127), c.vx < Math.min(90, Math.sqrt(grip / Math.max(km, 1e-4))) ? 127 : -90, 0]; };
function setup() {
  let t = 0; const g = new Game({ house: { name: 'HOUSE', bytes: lap(17) } }), R = new Rooms({ game: g, tracks: CIRCUITS, load: loadTrack, now: () => t, auto: false, draw: (a, b) => (b === undefined ? a - 1 : a) }); // same grid every run: the test driver cannot overtake
  const go = (name) => { const p = g.register(name), ws = { got: [], send(m) { this.got.push(m); }, close() { this.closed = true; this.onclose(); }, last(k) { return this.got.filter((m) => m.t === k).at(-1); } }; R.connect(ws); return { p, ws, say: (m) => ws.onmessage(m) }; };
  return { g, R, go, wait: (ms) => { for (let k = 0; k < ms; k += 16) { t += 16; R.tick(); } } };
}
const settle = () => new Promise((r) => setTimeout(r, 5));
test('passwords: sign up, log in elsewhere, wrong password refused, old accounts can add one', async () => {
  const { g } = setup(), a = g.register('Yash', await lockPassword('first-password'));
  await assert.rejects(() => lockPassword('short'), /at least 8/); await assert.rejects(() => g.login('Yash', 'nope-nope'), /Wrong name or password/); await assert.rejects(() => g.login('Nobody', 'x'), /Wrong name or password/);
  await assert.rejects(() => g.login('HOUSE', ''), /Wrong/); const b = await g.login('yash', 'first-password'); assert.equal(g.me(b.token).id, a.id); assert.ok(g.me(a.token), 'first device stays signed in');
  await assert.rejects(() => g.setPassword(b.token, 'second-password', 'bad'), /not right/); await g.setPassword(b.token, 'second-password', 'first-password'); assert.throws(() => g.me(a.token), /Sign in/); await g.login('Yash', 'second-password');
  const old = g.register('Legacy'); assert.equal(g.me(old.token).locked, false); assert.throws(() => g.logout(old.token), /Set a password/); await g.setPassword(old.token, 'my-new-password'); await g.login('Legacy', 'my-new-password');
  assert.ok(!JSON.stringify(g.db).includes('password'), 'no password is stored'); g.logout(b.token); assert.throws(() => g.me(b.token), /Sign in/);
});
test('a full race through the server: link, ready, grid, laps, result, wins', async () => {
  const s = setup(), y = s.go('Yash'), v = s.go('Meera');
  y.say({ t: 'join', token: y.p.token, track: 'monza' }); const code = y.ws.last('room').code; assert.match(code, /^[A-Z2-9]{6}$/);
  v.say({ t: 'join', token: v.p.token, code }); assert.equal(y.ws.last('room').players.length, 2);
  v.say({ t: 'set', laps: 1 }); assert.match(v.ws.last('err').m, /Only the host/); y.say({ t: 'set', laps: 1, fill: 0 }); assert.equal(v.ws.last('room').laps, 1);
  y.say({ t: 'start' }); assert.match(y.ws.last('err').m, /ready/); v.say({ t: 'ready', on: true }); y.say({ t: 'start' }); await settle();
  assert.equal(v.ws.last('room').phase, 'race'); const go = [y, v].map((q) => q.ws.last('go')); assert.notEqual(go[0].slot, go[1].slot);
  s.wait(6100); const room = [...s.R.rooms.values()][0]; let bumps = 0;
  for (let k = 0; k < 60 * 170 && room.phase === 'race'; k++) { [y, v].forEach((q, j) => { const c = room.cars?.[go[j].slot]; if (c) { q.say({ t: 'i', k: room.tick, a: [steer(c, j ? 10 : 14)] }); if (c.hit) bumps++; } }); s.wait(16); q0(); }
  function q0() {} const res = y.ws.last('room').result; assert.ok(res, 'race finished'); assert.equal(res[0].name, 'Yash'); assert.equal(res[1].out, false); assert.ok(res[0].ms > 80e3 && res[0].ms < res[1].ms);
  assert.deepEqual([s.g.me(y.p.token).wins, s.g.me(y.p.token).races, s.g.me(v.p.token).wins], [1, 1, 0]); console.log('race times', res.map((r) => r.name + ' ' + r.ms / 1000).join(', '), 'contact ticks', bumps);
});
test('bad input is ignored, a driver who leaves does not stop the race, same account replaces its old window', async () => {
  const s = setup(), y = s.go('Yash'), v = s.go('Meera'); y.say({ t: 'join', token: y.p.token }); y.say({ t: 'set', fill: 0 }); const code = y.ws.last('room').code; v.say({ t: 'join', token: v.p.token, code }); v.say({ t: 'ready', on: true }); y.say({ t: 'start' }); await settle(); s.wait(6200);
  const room = [...s.R.rooms.values()][0]; for (const a of [[999, 0, 0], ['x', 1, 0], [1.5, 0, 0], null, [0, 0, 64]]) y.say({ t: 'i', k: room.tick, a: [a] }); y.say({ t: 'i', k: -5, a: [[1, 1, 0]] }); y.say({ t: 'i', k: 9e9, a: [[1, 1, 0]] }); assert.equal(room.players.get(y.p.id).inputs.size, 0);
  v.ws.close(); s.wait(9000); assert.equal(room.cars.filter(Boolean).length, 1); assert.equal(room.phase, 'race');
  const again = s.go('Third'); again.say({ t: 'join', token: 'forged', code }); assert.match(again.ws.last('err').m, /Sign in/);
});
test('browser prediction matches the server exactly, and packing loses nothing that matters', () => {
  const a = [gridCar(T, 0), gridCar(T, 1)], b = a.map((c) => unpack(JSON.parse(JSON.stringify(pack(c))), T)); for (let k = 0; k < 900; k++) { const i = a.map((c, j) => (j ? steer(c, 14) : [0, 127, 0])); stepRace(a, i, { laps: 3 }); stepRace(b, i, { laps: 3 }); }
  a.forEach((c, i) => assert.ok(Math.hypot(c.x - b[i].x, c.y - b[i].y) < 0.05)); assert.equal(order(a).length, 2); assert.equal(a[0].T.id, 'monza');
});
test('six cars start without touching, and a pile-up at turn 1 never breaks the numbers', () => { const cars = Array.from({ length: 6 }, (_, i) => gridCar(T, i)); assert.equal(stepRace(cars, cars.map(() => [0, 0, 0]), { laps: 1 }).length, 0); let hits = 0; for (let k = 0; k < 60 * 40; k++) hits += stepRace(cars, cars.map((c, i) => [steer(c)[0], 127, i % 2]), { laps: 1 }).length; assert.ok(hits > 0); for (const c of cars) assert.ok(Number.isFinite(c.x + c.vx + c.r) && Math.abs(c.lat) <= 19.01); });

test('speech survives being packed for the trip through the server', () => {
  let at = 0, e = 0, all = 0; for (let n = 0; n < 50; n++) { const f = Float32Array.from({ length: FRAME }, (_, k) => { const t = (n * FRAME + k) / 16000; return (0.3 * Math.sin(1130 * t) + 0.15 * Math.sin(4400 * t) + 0.05 * Math.sin(12000 * t)) * (0.6 + 0.4 * Math.sin(20 * t)); }), p = squeeze(f, at), g = open(toBytes(toText(p.bytes))); at = p.at; for (let k = 0; k < FRAME; k++) { e += (f[k] - g[k]) ** 2; all += f[k] ** 2; } }
  const db = 10 * Math.log10(all / e); assert.ok(db > 18, `clear enough (${db.toFixed(1)} dB)`); assert.equal(loud(open(new Uint8Array(5))), 0); assert.ok(open(new Uint8Array(323).fill(255)).every(Number.isFinite));
});
test('talking: messages reach the whole room, late friends see them, voice notes go to one player only', async () => {
  const s = setup(), y = s.go('Yash'), v = s.go('Meera'), t = s.go('Third'); y.say({ t: 'join', token: y.p.token }); const code = y.ws.last('room').code; v.say({ t: 'join', token: v.p.token, code });
  y.say({ t: 'say', x: '  hi\n\u202e there  ' }); assert.deepEqual(v.ws.last('say'), { t: 'say', id: y.p.id, name: 'Yash', x: 'hi there' }); for (const x of ['', '   ', 5, null, {}]) y.say({ t: 'say', x }); y.say({ t: 'say', x: 'x'.repeat(900) }); assert.equal(v.ws.last('say').x.length, 140);
  for (let i = 0; i < 20; i++) y.say({ t: 'say', x: 'spam' }); assert.equal(v.ws.got.filter((m) => m.t === 'say').length, 6); assert.match(y.ws.last('err').m, /Slow down/);
  t.say({ t: 'join', token: t.p.token, code }); assert.equal(t.ws.last('log').a[0].x, 'hi there');
  v.say({ t: 'mic', on: true }); const ps = y.ws.last('room').players, V = ps.find((p) => p.name === 'Meera'), Y = ps.find((p) => p.name === 'Yash'); assert.deepEqual([V.mic, Y.mic], [true, false]);
  y.say({ t: 'sig', to: V.id, sid: V.sid, d: { c: 1 } }); assert.deepEqual(v.ws.last('sig'), { t: 'sig', from: Y.id, sid: Y.sid, d: { c: 1 } }); assert.equal(t.ws.last('sig'), undefined);
  y.say({ t: 'sig', to: V.id, sid: V.sid + 99, d: { c: 2 } }); y.say({ t: 'sig', to: 'nobody', sid: 1, d: {} }); assert.equal(v.ws.last('sig').d.c, 1, 'old or unknown targets get nothing');
  const x = toText(squeeze(new Float32Array(FRAME)).bytes); y.say({ t: 'v', to: [V.id], x }); assert.equal(v.ws.last('v'), undefined, 'nothing is passed on while the microphone is off');
  v.say({ t: 'v', to: [Y.id, V.id, 'nobody', null], x }); assert.deepEqual(y.ws.last('v'), { t: 'v', from: V.id, x }); assert.equal(v.ws.last('v'), undefined); assert.equal(t.ws.last('v'), undefined, 'only for those who need it');
  const count = () => y.ws.got.filter((m) => m.t === 'v').length; for (const bad of [{ to: [Y.id], x: 'short' }, { to: [Y.id], x: x + x }, { to: [Y.id], x: '<'.repeat(432) }, { to: Y.id, x }, { x }]) v.say({ t: 'v', ...bad }); assert.equal(count(), 1); for (let i = 0; i < 900; i++) v.say({ t: 'v', to: [Y.id], x }); assert.ok(count() <= 320, 'cannot flood a friend');
  v.ws.close(); assert.ok(!y.ws.last('room').players.some((p) => p.mic));
});

test('the person who made the room stays host through a page reload, but not after leaving', () => {
  const s = setup(), y = s.go('Yash'), v = s.go('Meera'), again = (q) => { const n = { ws: { got: [], send(m) { this.got.push(m); }, close() { this.onclose(); }, last(k) { return this.got.filter((m) => m.t === k).at(-1); } } }; s.R.connect(n.ws); n.say = (m) => n.ws.onmessage(m); n.say({ t: 'join', token: q.p.token, code }); return n; };
  y.say({ t: 'join', token: y.p.token }); const code = y.ws.last('room').code; v.say({ t: 'join', token: v.p.token, code });
  y.say({ t: 'set', track: 'spa' }); y.ws.close(); assert.equal(v.ws.last('room').host, v.p.id); const y2 = again(y); assert.equal(y2.ws.last('room').host, y.p.id); assert.equal(y2.ws.last('room').track, 'spa');
  y2.say({ t: 'leave' }); assert.equal(v.ws.last('room').host, v.p.id); assert.equal(again(y).ws.last('room').host, v.p.id);
});

test('one person and 21 computer cars: starts alone, everyone is ranked, browser copy agrees with the server', async () => {
  const s = setup(), y = s.go('Yash'); s.g.look(y.p.token, { avatar: { code: 'yas' }, car: { num: 7 } }); y.say({ t: 'join', token: y.p.token }); y.say({ t: 'set', laps: 1, pace: 'pro', weather: 'nonsense', fill: 5 }); y.say({ t: 'start' }); await settle(); s.wait(6100);
  const go = y.ws.last('go'), room = [...s.R.rooms.values()][0]; assert.equal(go.grid.length, 22); assert.equal(go.weather, 'dry'); assert.equal(go.grid[go.slot].code, 'YAS'); assert.equal(go.grid[go.slot].car.num, 7); assert.equal(new Set(go.grid.map((g) => g.box)).size, 22); assert.ok(go.slot >= 7);
  let mine, twin, worst = 0, apart = 0; const drift = []; const same = () => room.cars.map((c, i) => known(unpack(pack(c), T), go.grid[i], i)); while (room.tick < 1500) { if (!mine || mine[0].tick % 40 === 0) { if (mine) mine.forEach((c, i) => { const d = Math.hypot(c.x - room.cars[i].x, c.y - room.cars[i].y); drift.push(d); worst = Math.max(worst, d); apart = Math.max(apart, Math.hypot(twin[i].x - room.cars[i].x, twin[i].y - room.cars[i].y)); }); mine = same(); twin = room.cars.map((c) => ({ ...c })); } const a = steer(room.cars[go.slot], 13), k = room.tick; y.say({ t: 'i', k, a: [a] }); s.wait(16); while (mine[0].tick < room.tick) for (const m of [mine, twin]) stepRace(m, go.grid.map((_, i) => (i === go.slot ? a : null)), { laps: 1, weather: 'dry' }); }
  // An exact copy must never drift. A packed one is rounded to under a millimetre, which contact between cars can magnify, so its typical and worst drift are both limited.
  assert.equal(apart, 0, 'the browser and the server do not run the same rules'); drift.sort((a, b) => a - b); assert.ok(drift[Math.floor(drift.length * 0.95)] < 0.02, 'typical drift ' + drift[Math.floor(drift.length * 0.95)]); assert.ok(worst < 1, 'after 40 ticks without news the copies differ by ' + worst);
  const snap = y.ws.last('s'); assert.ok(JSON.stringify(snap).length < 6500, 'snapshot ' + JSON.stringify(snap).length); const u = known(unpack(snap.c[3], T), go.grid[3], 3); assert.equal(u.pace, go.grid[3].pace);
  for (let k = 0; k < 60 * 200 && room.phase === 'race'; k++) { const c = room.cars[go.slot]; y.say({ t: 'i', k: room.tick, a: [steer(c, 13)] }); s.wait(16); } const res = y.ws.last('room').result; assert.equal(res.length, 22); assert.ok(res.every((r) => !r.out && r.ms > 0)); assert.ok(res.every((r, i) => !i || r.ms >= res[i - 1].ms));
});
test('pit stops: asked for with one bit, limiter kept, tyres changed on the marks, and back out; never on the last lap', () => {
  const race = { laps: 3, weather: 'dry' }, c = gridCar(T, 0, { tyre: 0, box: 5 }); let top = 0, still = 0, inLane = 0; const want = 4 | (2 << 3);
  for (let k = 0; k < 60 * 700 && !c.fin; k++) { const a = steer(c, 13); stepRace([c], [[a[0], a[1], want]], race); assert.ok(Number.isFinite(c.x + c.lat)); if (c.pit && metres(c) > PIT.entry && metres(c) < PIT.wall1) { inLane++; top = Math.max(top, c.vx); if (c.pit === 2) still++; } }
  assert.equal(c.stops, 2); assert.equal(c.tyre, 2); assert.ok(top < 22.9, 'pit speed ' + top); assert.ok(still / 2 > 120 && still / 2 < 175); assert.ok(inLane > 0); assert.equal(c.lap, 3);
});
test('rain: slicks lose grip, wets keep it, and computer drivers change tyres when the rain arrives', () => {
  assert.ok(gripOf(4, 0, 0.85) > gripOf(1, 0, 0.85) + 0.1); assert.ok(gripOf(0, 0, 0) > gripOf(3, 0, 0)); assert.ok(gripOf(3, 0, 0.36) > gripOf(4, 0, 0.36));
  const race = { laps: 4, weather: 'shower' }, F = field(6, [], 'pro', race, 3), cars = F.map((f, i) => gridCar(T, i, f)); for (let k = 0; k < 60 * 700 && cars.some((c) => !c.fin); k++) stepRace(cars, [], race); assert.ok(cars.every((c) => c.fin && c.stops >= 1 && c.tyre === 3), JSON.stringify(cars.map((c) => [c.stops, c.tyre])));
});
test('deleting an account takes the player out of their room, with what they wrote', async () => {
  const { R, go, g } = setup(), a = go('Ana'), b = go('Bo'); a.say({ t: 'join', token: a.p.token }); const code = a.ws.last('room').code; b.say({ t: 'join', token: b.p.token, code }); a.say({ t: 'say', x: 'hello' }); await g.remove(a.p.token); R.forget([a.p.id]);
  assert.ok(a.ws.closed); const r = R.rooms.get(code); assert.deepEqual([...r.players.keys()], [b.p.id]); assert.equal(r.host, b.p.id); assert.equal(r.talk.length, 0); assert.equal(b.ws.last('room').players.length, 1);
});

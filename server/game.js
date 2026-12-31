// Rules of the throne. No HTTP here, so it can be tested directly.
import { cleanFace } from './face.js';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { cleanAvatar, cleanCar } from '../shared/look.js';
import { blank } from './store.js';
import { verify, BYTES_PER_TICK, TICK } from '../shared/sim.js';

export const QUALIFY = 1.07;          // must be within 107% of the #1 lap to challenge
const ATTEMPT_TTL = 10 * 60e3;
const id = (n = 12) => randomBytes(n).toString('hex');
const hash = (t) => createHash('sha256').update(t).digest('hex');
const stretch = promisify(scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
// Passwords are never stored, only a slow one-way scramble of them
export async function lockPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) throw new GameError('Password needs at least 8 characters');
  if (pw.length > 200) throw new GameError('Password is too long');
  const salt = randomBytes(16); return salt.toString('hex') + ':' + (await stretch(pw.normalize('NFKC'), salt, 32, COST)).toString('hex');
}
const DUMMY = '00'.repeat(16) + ':' + '00'.repeat(32);
async function opens(pw, lock) { const [s, h] = (lock || DUMMY).split(':'), k = await stretch(String(pw ?? '').slice(0, 200).normalize('NFKC'), Buffer.from(s, 'hex'), 32, COST); return timingSafeEqual(k, Buffer.from(h, 'hex')) && !!lock; }
export class GameError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

// Checks the shape only. Whether it really belongs to the player is unknown until we can send mail, so it never says "already used".
export function cleanEmail(v) { const e = String(v ?? '').trim().toLowerCase(); if (e.length > 254 || !/^[^\s@<>"(),:;\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e)) throw new GameError('Enter a valid email address'); return e; }
export class Game {
  constructor({ file = null, store = null, db = null, house, now = Date.now } = {}) {
    this.file = file; this.store = store; this.now = now;
    this.db = db || (file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : blank());
    this.db.faces ??= {}; this.db.stats ??= {}; this.db.daily ??= {}; this.house = house; this.#settle();
  }
  // There is always a No. 1. If players or laps were deleted from the database, the last one left holds it, or else the house driver
  #settle() {
    const { players, laps } = this.db, kept = this.db.reigns.filter((r) => players[r.player] && laps[r.lap]);
    if (kept.length && kept.length === this.db.reigns.length && kept.at(-1).to == null) return;
    this.db.reigns = kept;
    if (!kept.length) {
      const v = verify(this.house.bytes); if (!v.ok) throw new Error('house lap invalid: ' + v.reason);
      players.house ??= { id: 'house', name: this.house.name, bot: true };
      kept.push({ player: 'house', lap: this.#lap('house', v.ms, this.house.bytes, true), ms: v.ms, from: this.now(), to: null });
    }
    kept.at(-1).to = null; this.#touch('laps', ...kept.map((r) => r.lap)); this.#touch('reigns', 'all'); this.save(...new Set(kept.map((r) => players[r.player])));
  }
  // Players deleted straight from the database, with a database app for example
  forget(ids) {
    const gone = new Set(ids); for (const k of gone) delete this.db.players[k];
    for (const kind of ['laps', 'attempts', 'faces']) for (const [k, r] of Object.entries(this.db[kind])) if (gone.has(r.player)) delete this.db[kind][k];
    this.#settle();
  }
  // A player deletes their own account, for good. Someone who has a password must give it, so a borrowed phone is not enough.
  async remove(token, pw) {
    let p = this.auth(token); if (p.lock && !(await opens(pw, p.lock))) throw new GameError('Your password is not right', 403);
    p = this.auth(token); this.#touch('gone', p.id); this.forget([p.id]); this.bump('left'); return { id: p.id };
  }
  // Say what changed, then save
  #touch(kind, ...ids) { for (const k of ids) this.store?.touch(kind, k); }
  saved() { return this.store?.flushed(); }
  save(...players) {
    this.#touch('players', ...players.map((p) => p.id));
    if (this.store) return this.store.save(this.db);
    if (!this.file) return;
    writeFileSync(this.file + '.tmp', JSON.stringify(this.db));
    renameSync(this.file + '.tmp', this.file);
  }
  #lap(player, ms, bytes, official) {
    const k = id(8);
    this.db.laps[k] = { player, ms, official, at: this.now(), data: Buffer.from(bytes).toString('base64') };
    this.#touch('laps', k); return k;
  }
  get reign() { return this.db.reigns.at(-1); }
  register(name, lock, email) {
    name = String(name ?? '').normalize('NFKC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (name.length < 2) throw new GameError('Name needs at least 2 letters or numbers');
    const taken = Object.values(this.db.players).some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new GameError('That name is taken', 409);
    const token = id(24), pid = id(8);
    this.db.players[pid] = { id: pid, name, sessions: [hash(token)], at: this.now(), ...(lock && { lock }), ...(email && { email }) };
    this.save(this.db.players[pid]); this.bump('joined');
    return { token, id: pid, name };
  }
  auth(token) {
    const h = hash(String(token ?? ''));
    const p = Object.values(this.db.players).find((q) => q.token === h || q.sessions?.includes(h));
    if (!p) throw new GameError('Sign in first', 401);
    return p;
  }
  async login(name, pw) {
    const key = String(name ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase(), p = Object.values(this.db.players).find((q) => !q.bot && q.name.toLowerCase() === key);
    if (!(await opens(pw, p?.lock))) throw new GameError('Wrong name or password', 401); // same answer either way, so names cannot be probed here
    const token = id(24); p.sessions = [...(p.sessions || []), hash(token)].slice(-8); this.save(p); return { token, id: p.id, name: p.name };
  }
  logout(token) { const p = this.auth(token), h = hash(token); if (!p.lock) throw new GameError('Set a password first, or you could never get back in'); if (p.token === h) delete p.token; p.sessions = (p.sessions || []).filter((q) => q !== h); this.save(p); return {}; }
  // First password for an older account, or a change (which signs out every other device)
  async setPassword(token, pw, old) {
    const p = this.auth(token); if (p.lock && !(await opens(old, p.lock))) throw new GameError('Your current password is not right', 403);
    p.lock = await lockPassword(pw); delete p.token; p.sessions = [hash(token)]; this.save(p); return this.me(token);
  }
  // Changing the address needs the password: it will be the way back into the account one day
  async setEmail(token, email, pw) { const p = this.auth(token), e = cleanEmail(email); if (p.lock && !(await opens(pw, p.lock))) throw new GameError('Your password is not right', 403); p.email = e; this.save(p); return this.me(token); }
  // Counts for the player test: only totals per starting day, nothing about who. Days are the player's own calendar days.
  count(what, day) {
    const at = Date.parse(day + 'T00:00:00Z'), age = (this.now() - at) / 864e5; if (!['start', 'lap', 'back', 'invite'].includes(what) || !/^\d{4}-\d\d-\d\d$/.test(day) || !(age > -1 && age < 60)) throw new GameError('Nothing to count');
    const d = (this.db.stats[day] ??= { start: 0, lap: 0, back: 0, invite: 0 }); d[what]++; this.#touch('stats', 'all'); this.save(); return {};
  }
  // Visits and games per day (UTC), for the owner only: totals, never who. `npm run stats` shows them.
  bump(...what) { const d = (this.db.daily[new Date(this.now()).toISOString().slice(0, 10)] ??= {}); for (const k of what) d[k] = (d[k] || 0) + 1; this.#touch('daily', 'all'); this.save(); return {}; }
  // What a browser may report itself. opened: first page in this tab. today: first time today. fresh: first time ever
  visit(page, { opened, today, fresh }) { return this.bump('page:' + page, ...(opened === true ? ['visits'] : []), ...(today === true ? ['people'] : []), ...(fresh === true ? ['fresh'] : [])); }
  played(what) { if (!['practice', 'grid', 'challenge', 'reaction', 'first', 'ready', 'began', 'corner2', 'onelap', 'touch', 'no3d', 'wait3', 'wait6', 'wait12', 'wait99'].includes(what)) throw new GameError('Nothing to count'); return this.bump(what); }
  raceDone(rows) { const seen = []; for (const r of rows) { const p = this.db.players[r.id]; if (!p) continue; seen.push(p); p.races = (p.races || 0) + 1; if (r.won) p.wins = (p.wins || 0) + 1; if (r.podium) p.podiums = (p.podiums || 0) + 1; } this.save(...seen); }
  // Your driver and your car
  look(token, { avatar, car }) { const p = this.auth(token); if (avatar !== undefined) p.avatar = cleanAvatar(avatar, p.name); if (car !== undefined) p.car = cleanCar(car); this.save(p); return this.me(token); }
  // The face on the driver, made from the player's own photo in their browser. Nothing at all removes it for good.
  setFace(token, data) {
    const p = this.auth(token), old = p.face; let pic = null; if (data != null) try { pic = cleanFace(data); } catch { throw new GameError('That picture cannot be used'); }
    if (old) { delete this.db.faces[old]; delete p.face; this.#touch('faces', old); } if (pic) { p.face = id(12); this.db.faces[p.face] = { player: p.id, at: this.now(), data: pic.toString('base64') }; this.#touch('faces', p.face); }
    this.save(p); return this.me(token);
  }
  face(k) { const f = Object.hasOwn(this.db.faces, k) && this.db.faces[k]; if (!f) throw new GameError('Not found', 404); return Buffer.from(f.data, 'base64'); }
  me(token) {
    const p = this.auth(token), gate = this.gate();
    return { id: p.id, name: p.name, email: p.email || null, best: p.best ?? null, qualified: p.best != null && p.best <= gate, gate, king: this.reign.player === p.id, locked: !!p.lock, races: p.races || 0, wins: p.wins || 0, podiums: p.podiums || 0, avatar: cleanAvatar(p.avatar, p.name), ownAvatar: !!p.avatar, face: p.face || null, car: cleanCar(p.car), bests: { monza: p.best, ...Object.fromEntries(Object.entries(p.bests || {}).map(([k, b]) => [k, b.ms])) } };
  }
  gate() { return Math.floor(this.reign.ms * QUALIFY); }
  #check(bytes, track) {
    const v = verify(bytes, track);
    if (!v.ok) throw new GameError('Lap rejected: ' + v.reason, 422);
    return v;
  }
  practice(token, bytes, track) {
    const p = this.auth(token), v = this.#check(bytes, track);
    if (track && track.id !== 'monza') { // other circuits keep their own records; the No. 1 spot lives at Monza
      p.bests ??= {}; const o = p.bests[track.id], pb = !o || v.ms < o.ms;
      if (pb) { if (o) { delete this.db.laps[o.lap]; this.#touch('laps', o.lap); } p.bests[track.id] = { ms: v.ms, lap: this.#lap(p.id, v.ms, bytes, false) }; this.save(p); }
      return { ms: v.ms, pb, me: this.me(token) };
    }
    const pb = p.best == null || v.ms < p.best;
    if (pb) {
      if (p.bestLap && !this.db.laps[p.bestLap]?.official) { delete this.db.laps[p.bestLap]; this.#touch('laps', p.bestLap); }
      p.best = v.ms; p.bestLap = this.#lap(p.id, v.ms, bytes, false);
      this.save(p);
    }
    return { ms: v.ms, pb, me: this.me(token) };
  }
  // Free and unlimited for anyone who has qualified
  startAttempt(token) {
    const p = this.auth(token);
    if (this.reign.player === p.id) throw new GameError('You already hold #1');
    if (p.best == null || p.best > this.gate()) throw new GameError('Qualify first: get within 107% of the No. 1 lap', 403);
    for (const [k, a] of Object.entries(this.db.attempts)) if (a.player === p.id && (a.used || this.now() - a.at > ATTEMPT_TTL)) { delete this.db.attempts[k]; this.#touch('attempts', k); } // finished runs are of no more use
    this.db.challenges++;
    const k = id();
    this.db.attempts[k] = { player: p.id, at: this.now(), used: false };
    this.#touch('attempts', k); this.save(p);
    return { attempt: k, target: this.reign.ms };
  }
  finishAttempt(token, attemptId, bytes) {
    const p = this.auth(token), a = this.db.attempts[String(attemptId)];
    if (!a || a.player !== p.id || a.used) throw new GameError('Unknown or used challenge run', 409);
    const age = this.now() - a.at, need = (bytes.length / BYTES_PER_TICK / TICK) * 1000;
    a.used = true; this.#touch('attempts', attemptId); this.save(p);
    if (age > ATTEMPT_TTL) throw new GameError('Challenge run expired', 410);
    if (age < need * 0.97) throw new GameError('Lap arrived faster than it could be driven', 422);
    const v = this.#check(bytes), old = this.reign;
    if (p.best == null || v.ms < p.best) p.best = v.ms;
    const won = v.ms < old.ms;            // ties go to the holder
    if (won) {
      const lap = this.#lap(p.id, v.ms, bytes, true);
      p.bestLap = lap; old.to = this.now();
      this.db.reigns.push({ player: p.id, lap, ms: v.ms, from: this.now(), to: null });
      this.#touch('reigns', this.db.reigns.length - 2, this.db.reigns.length - 1);
    }
    this.save(p);
    return { ms: v.ms, won, target: old.ms, gap: v.ms - old.ms, me: this.me(token) };
  }
  ghost(lap) {
    const l = this.db.laps[lap];
    if (!l) throw new GameError('No such lap', 404);
    return { ms: l.ms, name: this.db.players[l.player].name, data: l.data };
  }
  state(track = 'monza') {
    const best = (p) => (track === 'monza' ? p.best : p.bests?.[track]?.ms);
    const nm = (k) => this.db.players[k].name, t = this.now();
    const row = (r) => ({ name: nm(r.player), ms: r.ms, from: r.from, held: (r.to ?? t) - r.from, bot: !!this.db.players[r.player].bot });
    const board = Object.values(this.db.players).filter((p) => best(p) != null).sort((a, b) => best(a) - best(b)).slice(0, 50).map((p) => ({ name: p.name, ms: best(p), king: track === 'monza' && p.id === this.reign.player }));
    return { king: { ...row(this.reign), lap: this.reign.lap }, gate: this.gate(), board, reigns: this.db.reigns.slice(-20).reverse().map(row), challenges: this.db.challenges };
  }
}

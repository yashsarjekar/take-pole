// Race rooms: friends open the same link, pick a circuit, and race. The server drives every car from the
// players' inputs, so nobody can fake a position, and everybody sees the same crashes.
import { randomInt } from 'node:crypto';
import { gridCar, stepRace, pack, order, callIt, MAX_CARS, INPUT_MAX, RESPAWN, WEATHER } from '../shared/race.js';
import { PACES, field } from '../shared/ai.js';
import { cleanAvatar, cleanCar } from '../shared/look.js';
import { TICK } from '../shared/sim.js';
import { GameError } from './game.js';

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alike letters
const LEAD_IN = 6000, KEEP = 60e3, LATE_FINISH = 45, LATE_MIXED = 150, AFTER_ALL = 4, SIZES = [0, 10, 16, 22];
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

export class Rooms {
  constructor({ game, tracks, load, now = () => performance.now(), auto = true, draw = randomInt }) { // draw: picks grid places; tests pass a repeatable one
    this.draw = draw; this.auto = auto;
    Object.assign(this, { game, tracks, load, now, rooms: new Map(), joins: 0 });
    if (auto) this.timer = setInterval(() => this.tick(), 5);
  }
  close() { clearInterval(this.timer); }
  // Wires up a fresh connection. The first message must say who you are.
  connect(ws) {
    let room = null, me = null; const late = setTimeout(() => !me && ws.close(), 8000); late.unref?.();
    ws.onclose = () => { clearTimeout(late); if (room && me && me.ws === ws) this.drop(room, me); };
    ws.onmessage = (m) => {
      try {
        if (m.t === 'ping') return ws.send({ t: 'pong', c: m.c });
        if (m.t === 'join') { if (me) return; const p = this.game.auth(m.token); [room, me] = this.join(ws, p, m); return; }
        if (!me || me.ws !== ws) return;
        this.message(room, me, m);
      } catch (e) { ws.send({ t: 'err', m: e instanceof GameError ? e.message : 'Something went wrong', fatal: !me }); if (!(e instanceof GameError)) console.error(e); }
    };
  }
  join(ws, p, { code, track }) {
    let r;
    if (code) { r = this.rooms.get(String(code).toUpperCase()); if (!r) throw new GameError('That race has ended or the link is wrong', 404); }
    else {
      if (this.rooms.size >= 200) throw new GameError('Too many races right now, try again soon', 503);
      do code = Array.from({ length: 6 }, () => ABC[randomInt(ABC.length)]).join(''); while (this.rooms.has(code));
      r = { code, host: p.id, owner: p.id, track: this.tracks.some((t) => t.id === track) ? track : this.tracks[0].id, laps: 3, fill: 22, pace: 'club', weather: 'dry', phase: 'lobby', players: new Map(), empty: 0, talk: [] }; this.rooms.set(code, r);
    }
    let me = r.players.get(p.id);
    if (me) { const old = me.ws; me.ws = ws; me.on = true; me.inputs?.clear(); if (old && old !== ws) { old.send({ t: 'err', m: 'You joined from another window', fatal: true }); old.close(); } }
    else {
      if (r.players.size >= MAX_CARS) throw new GameError(`This race is full (${MAX_CARS} drivers)`, 409);
      let team = 0; while (this.seats(r, team) > (r.players.size >= 11 ? 1 : 0)) team++; // an empty team if there is one
      me = { id: p.id, name: p.name, ws, on: true, ready: false, team, tyre: -1, slot: -1, inputs: new Map(), last: [0, 0, 0], top: 0 }; r.players.set(p.id, me);
    }
    Object.assign(me, { sid: ++this.joins, mic: false, budget: {} }); r.empty = 0; if (p.id === r.owner) r.host = p.id; /* back from a page reload */ this.share(r); if (r.talk.length) ws.send({ t: 'log', a: r.talk });
    if (r.phase === 'race') this.sendGo(r, me);
    return [r, me];
  }
  drop(r, me) {
    me.on = me.mic = false; me.ws = null; me.ready = false; me.gone = this.now();
    if (r.phase !== 'race' || me.slot < 0) r.players.delete(me.id);
    this.newHost(r); if (![...r.players.values()].some((q) => q.on)) r.empty = this.now(); this.share(r);
  }
  // Somebody deleted their account: out of every race, along with what they wrote
  forget(ids) { for (const r of this.rooms.values()) for (const id of ids) { const me = r.players.get(id); if (me?.on) this.message(r, me, { t: 'leave' }); else if (me) { if (r.phase === 'race' && me.slot >= 0) r.cars[me.slot] = null; r.players.delete(id); this.share(r); } r.talk = r.talk.filter((l) => l.id !== id); } }
  newHost(r) { if (!r.players.get(r.host)?.on) r.host = [...r.players.values()].find((q) => q.on)?.id ?? r.host; }
  message(r, me, m) {
    const host = r.host === me.id;
    if (m.t === 'i') { // inputs for ticks m.k, m.k+1, ...
      if (r.phase !== 'race' || me.slot < 0 || !int(m.k, 0, 1e6) || !Array.isArray(m.a) || m.a.length > 12) return;
      m.a.forEach((a, j) => { const k = m.k + j; if (!Array.isArray(a) || !int(a[0], -127, 127) || !int(a[1], -127, 127) || !int(a[2], 0, INPUT_MAX)) return; if (k > r.tick + 90) return; me.top = Math.max(me.top, k); if (k >= r.tick) me.inputs.set(k, [a[0], a[1], a[2]]); else me.last = [a[0], a[1], a[2] & ~RESPAWN]; });
      return;
    }
    // Talking: messages go to the whole room; voice set-up notes go to one player, and the voice itself goes straight between players where their networks allow it
    if (m.t === 'say') {
      const text = typeof m.x === 'string' ? m.x.slice(0, 400).replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, 140) : ''; if (!text) return;
      if (!this.spend(me, 'say', 6, 8000)) throw new GameError('Slow down a little');
      const line = { id: me.id, name: me.name, x: text }; r.talk = [...r.talk, line].slice(-30); for (const q of r.players.values()) if (q.on) q.ws.send({ t: 'say', ...line }); return;
    }
    if (m.t === 'mic') { if (me.mic !== !!m.on && this.spend(me, 'mic', 10, 10e3)) { me.mic = !!m.on; this.share(r); } return; }
    if (m.t === 'sig') { const q = r.players.get(m.to); if (q && q !== me && q.on && q.sid === m.sid && m.d && typeof m.d === 'object' && this.spend(me, 'sig', 400, 10e3)) q.ws.send({ t: 'sig', from: me.id, sid: me.sid, d: m.d }); return; }
    if (m.t === 'v') { // a piece of speech, only for players whose networks refuse a direct link. Passed on at once, never kept
      if (!me.mic || typeof m.x !== 'string' || !/^[A-Za-z0-9+/]{431}=$/.test(m.x) || !Array.isArray(m.to) || m.to.length > 21 || !this.spend(me, 'v', 320, 10e3)) return;
      if (!r.relayed) { r.relayed = true; if (this.auto) console.log('Voice: a room is using the server, because a direct link was refused'); }
      for (const id of new Set(m.to)) { const q = r.players.get(id); if (q && q !== me && q.on) q.ws.send({ t: 'v', from: me.id, x: m.x }, true); } return;
    }
    if (m.t === 'leave') { const ws = me.ws; if (r.phase === 'race' && me.slot >= 0) r.cars[me.slot] = null; me.slot = -1; this.drop(r, me); if (r.owner === me.id) r.owner = r.host; return ws.close(); }
    if (r.phase === 'race') return;
    if (m.t === 'ready') me.ready = !!m.on;
    if (m.t === 'team' && int(m.team, 0, 10) && this.seats(r, m.team, me) < 2) me.team = m.team;
    if (m.t === 'tyre' && int(m.tyre, 0, 4)) me.tyre = m.tyre;
    if (m.t === 'set') { if (!host) throw new GameError('Only the host can change that', 403); if (int(m.laps, 1, 15)) r.laps = m.laps; if (SIZES.includes(m.fill)) r.fill = m.fill; if (Object.hasOwn(PACES, m.pace)) r.pace = m.pace; if (Object.hasOwn(WEATHER, m.weather)) { if (r.weather !== m.weather) for (const q of r.players.values()) q.tyre = -1; r.weather = m.weather; } if (this.tracks.some((t) => t.id === m.track) && m.track !== r.track) { r.track = m.track; for (const q of r.players.values()) q.ready = false; } r.phase = 'lobby'; }
    if (m.t === 'start') {
      if (!host) throw new GameError('Only the host can start the race', 403);
      const on = [...r.players.values()].filter((q) => q.on);
      if (on.length < 2 && r.fill < 2) throw new GameError('You need at least two drivers. Send your friend the link, or add computer drivers.');
      if (on.some((q) => !q.ready && q.id !== r.host)) throw new GameError('Wait until everyone is ready');
      return void this.start(r, on);
    }
    this.share(r);
  }
  // At most `max` of something in `ms`
  spend(me, what, max, ms) { const b = (me.budget[what] ||= { n: 0, t: -1e9 }), now = this.now(); if (now - b.t > ms) { b.n = 0; b.t = now; } return b.n++ < max; }
  async start(r, on) {
    if (r.starting) return; r.starting = true;
    try {
      const T = await this.load(r.track); on = on.filter((q) => q.on); for (let i = on.length - 1; i > 0; i--) { const j = this.draw(i + 1); [on[i], on[j]] = [on[j], on[i]]; } // fair draw for the grid
      for (const q of r.players.values()) q.slot = -1;
      on.forEach((q) => Object.assign(q, { inputs: new Map(), last: [0, 0, 0], top: 0, ready: false }));
      const race = { laps: r.laps, weather: r.weather }, seat = Array(11).fill(0), people = on.map((q) => { const p = this.game.db.players[q.id], a = cleanAvatar(p?.avatar, q.name); return { id: q.id, name: q.name, code: a.code, team: q.team, box: q.team * 2 + seat[q.team]++, tyre: q.tyre >= 0 ? q.tyre : r.weather === 'rain' ? 4 : 1, avatar: a, ownAvatar: !!p?.avatar, face: p?.face || null, car: cleanCar(p?.car) }; });
      const bots = field(r.fill - on.length, people, r.pace, race, 1 + this.draw(1e6)), grid = [...bots]; for (const p of people) grid.splice(bots.length ? this.draw(Math.floor(grid.length / 3), grid.length + 1) : grid.length, 0, p); // people start from the middle or back, with cars to pass
      on.forEach((q) => (q.slot = grid.findIndex((g) => g.id === q.id)));
      Object.assign(r, { T, race, cars: grid.map((g, i) => gridCar(T, i, g)), names: grid, tick: 0, t0: this.now() + LEAD_IN, phase: 'race', first: 0, result: null }); this.game.bump?.(on.length > 1 ? 'friends' : 'alone');
      this.share(r); for (const q of r.players.values()) if (q.on) this.sendGo(r, q);
    } finally { r.starting = false; }
  }
  sendGo(r, q) { q.ws.send({ t: 'go', in: r.t0 - this.now(), slot: q.slot, laps: r.race.laps, weather: r.race.weather, track: r.track, grid: r.names }); }
  share(r) {
    const players = [...r.players.values()].map((q) => ({ id: q.id, name: q.name, team: q.team, tyre: q.tyre, ready: q.ready, on: q.on, sid: q.sid, mic: q.on && q.mic, wins: this.game.db.players[q.id]?.wins ?? 0 }));
    for (const q of r.players.values()) if (q.on) q.ws.send({ t: 'room', code: r.code, you: q.id, host: r.host, track: r.track, laps: r.laps, fill: r.fill, pace: r.pace, weather: r.weather, phase: r.phase, players, result: r.result });
  }
  tick() {
    const now = this.now();
    for (const r of this.rooms.values()) {
      if (r.empty && now - r.empty > KEEP) { this.rooms.delete(r.code); continue; }
      if (r.phase !== 'race') continue;
      let due = Math.floor(((now - r.t0) * TICK) / 1000), n = 0;
      if (due - r.tick > 240) { r.t0 += ((due - r.tick) * 1000) / TICK; continue; } // the machine was asleep
      while (r.tick < due && n++ < 30 && r.phase === 'race') this.advance(r, now);
    }
  }
  advance(r, now) {
    const inputs = r.cars.map(() => null);
    for (const q of r.players.values()) { if (q.slot < 0) continue; if (q.on) { const a = q.inputs.get(r.tick); if (a) { q.last = [a[0], a[1], a[2] & ~RESPAWN]; q.inputs.delete(r.tick); } inputs[q.slot] = a || (q.top < r.tick - 45 ? null : q.last); } else if (r.cars[q.slot] && now - q.gone > 8000) r.cars[q.slot] = null; }
    stepRace(r.cars, inputs, r.race); r.tick++;
    if (r.tick % (r.cars.length > 8 ? 4 : 2) === 0) { const c = r.cars.map(pack), i = inputs.map((a) => (a ? [a[0], a[1], a[2] & ~RESPAWN] : 0)); for (const q of r.players.values()) if (q.on) q.ws.send({ t: 's', k: r.tick, c, i, m: q.slot >= 0 ? q.top - r.tick : 0 }, true); }
    const left = r.cars.filter((c) => c && !c.pace), done = left.filter((c) => c.fin); if (done.length && !r.first) r.first = r.tick;
    if (!left.length || (r.first && done.length === left.length && r.tick > Math.max(...done.map((c) => c.fin)) + AFTER_ALL * TICK) || (r.first && r.tick > r.first + (r.fill ? LATE_MIXED : LATE_FINISH) * TICK) || r.tick > TICK * 60 * 60) this.finish(r);
  }
  // How many people already drive for a team
  seats(r, team, not) { let n = 0; for (const q of r.players.values()) if (q !== not && q.team === team) n++; return n; }
  finish(r) {
    callIt(r.cars, r.race.laps);
    const place = order(r.cars), gone = r.cars.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
    r.result = [...place, ...gone].map((i) => { const c = r.cars[i]; return { ...r.names[i], ms: c?.fin ? Math.round((c.fin * 1000) / TICK) : 0, best: c?.best || 0, laps: c?.lap ?? 0, stops: c?.stops ?? 0, out: !c?.fin }; });
    const real = r.result.length > 1; this.game.raceDone(r.result.map((x, i) => ({ id: x.id, won: real && i === 0 && !x.out, podium: real && i < 3 && !x.out })));
    r.phase = 'result'; r.cars = null; for (const q of [...r.players.values()]) { q.slot = -1; if (!q.on) r.players.delete(q.id); }
    this.newHost(r); this.share(r);
  }
}

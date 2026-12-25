// Browser side of a race: talks to the server, and keeps a local copy of the race running slightly ahead of it.
import { TICK } from '/shared/sim.js';
import { gridCar, stepRace, unpack, known, RESPAWN } from '/shared/race.js';
import { Timing } from './timing.js';

export function connect(token, code, track, on) {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/race`); let rtt = 60, beat, left = false;
  const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  ws.onopen = () => { send({ t: 'join', token, code, track }); const ping = () => send({ t: 'ping', c: performance.now() }); ping(); beat = setInterval(ping, 2000); };
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'pong') { rtt += (performance.now() - m.c - rtt) * 0.4; return; } on[m.t]?.(m); };
  ws.onclose = () => { clearInterval(beat); if (!left) on.lost?.(); };
  return { send, get rtt() { return rtt; }, leave() { left = true; send({ t: 'leave' }); setTimeout(() => ws.close(), 150); }, close() { left = true; ws.close(); } };
}

const WANT = 4; // how many ticks early our inputs should reach the server
export class LocalRace {
  // net is null for a race against the computer: then this copy is the real one
  constructor(go, T, net) {
    Object.assign(this, { T, net, me: go.slot, laps: go.laps, rules: { laps: go.laps, weather: go.weather || 'dry' }, grid: go.grid, tick: 0, mine: new Map(), out: [], outK: 0 });
    this.t0 = performance.now() + go.in; this.lead = !net ? 0 : go.slot < 0 ? -8 : (net.rtt * TICK) / 1000 + WANT;
    this.cars = go.grid.map((g, i) => gridCar(T, i, g)); this.timing = new Timing(this.cars.length, go.laps, T.length); this.prev = this.cars.map(pose); this.off = this.cars.map(() => ({ x: 0, y: 0, hx: 0, hy: 0 })); this.last = go.grid.map(() => [0, 0, 0]);
  }
  get car() { return this.cars[this.me]; }
  clock(now) { return ((now - this.t0) * TICK) / 1000 + this.lead; }
  secondsToGo(now) { return (this.t0 - now) / 1000; }
  inputs(k) { return this.last.map((a, i) => (i === this.me ? this.mine.get(k) || [0, 0, 0] : a)); }
  // Runs every tick that is due. read() gives this player's controls; hit(i, strength) reports fresh impacts.
  advance(now, read, hit) {
    const due = Math.floor(this.clock(now)); let n = 0; if (due - this.tick > 60) { if (this.net) this.tick = due - 1; else { this.t0 += ((due - this.tick - 1) * 1000) / TICK; return; } }
    while (this.tick < due && n++ < 12) {
      if (this.car) { const a = read(this.car); this.mine.set(this.tick, a); if (this.net) { if (!this.out.length) this.outK = this.tick; this.out.push(a); if (this.out.length >= 2) { this.net.send({ t: 'i', k: this.outK, a: this.out }); this.out = []; } } }
      this.prev = this.cars.map(pose); stepRace(this.cars, this.inputs(this.tick), this.rules); this.tick++; this.timing.tick(this.cars, this.tick); if (!this.net) this.mine.clear();
      this.cars.forEach((c, i) => c && c.hit > 0.6 && hit(i, c.hit));
    }
    return Math.max(0, Math.min(1, this.clock(now) - this.tick + 0));
  }
  // Server truth for tick k arrived: start from it, replay our own later inputs, and hide the difference smoothly.
  correct(m) {
    const old = this.cars.map(pose); this.cars = m.c.map((a, i) => known(unpack(a, this.T), this.grid[i], i)); m.i.forEach((a, i) => { if (i !== this.me) this.last[i] = a; });
    for (const k of this.mine.keys()) if (k < m.k) this.mine.delete(k);
    if (m.k >= this.tick || this.tick - m.k > 90) this.tick = m.k; this.prev = this.cars.map(pose);
    for (let k = m.k; k < this.tick; k++) { this.prev = this.cars.map(pose); stepRace(this.cars, this.inputs(k), this.rules); }
    this.cars.forEach((c, i) => { const o = this.off[i], p = old[i]; if (!c || !p) return; for (const k of ['x', 'y', 'hx', 'hy']) o[k] += p[k] - c[k]; if (o.x * o.x + o.y * o.y > 900) o.x = o.y = o.hx = o.hy = 0; });
    if (this.me < 0) return; const now = performance.now(), ahead = this.clock(now) - m.k;
    // Badly out of step, for example after the page froze: set the clock from the server's, at most once a second. Always to a fixed target, so late or repeated news cannot push it further and further.
    if (m.m < -12 || ahead > 90) { if (now - (this.jumped ?? -1e9) > 1000) { this.jumped = now; this.lead += (this.net.rtt * TICK) / 1000 + WANT - ahead; this.out = []; } } else this.lead += Math.max(-0.05, Math.min(0.05, (WANT - m.m) * 0.012));
  }
  // Where to draw car i, f of the way from the last tick to this one
  at(i, f) { const c = this.cars[i], p = this.prev[i] || c, o = this.off[i], L = (k) => p[k] + (c[k] - p[k]) * f + o[k]; const hx = L('hx'), hy = L('hy'), l = Math.hypot(hx, hy) || 1; return { x: L('x'), y: L('y'), hx: hx / l, hy: hy / l }; }
  settle(dt) { const k = Math.exp(-dt * 9); for (const o of this.off) { o.x *= k; o.y *= k; o.hx *= k; o.hy *= k; } }
}
const pose = (c) => c && { x: c.x, y: c.y, hx: c.hx, hy: c.hy };

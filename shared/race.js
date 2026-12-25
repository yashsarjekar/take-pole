// A race: up to 22 cars on one circuit, sharing one clock. The server runs this for real; each browser runs the
// same code a few ticks ahead so your own car answers instantly, then corrects itself from the server's copy.
import { newCar, step, collide, locate, lapMs, tally, TICK } from './sim.js';
import { PIT } from './track.js';
import { drive } from './ai.js';

export const MAX_CARS = 22;
export const RESPAWN = 2; // bits in the third input byte: 1 boost, 2 put me back on the road, 4 pit at the end of this lap, then the tyre I want
export const PITTING = 4;
export const INPUT_MAX = 63;
export const nextTyre = (n) => n << 3;

// ---------- tyres and weather ----------
// base: grip when new. rain: grip lost on a fully wet road. life: share of the race it lasts, but never less than `laps`.
export const TYRES = [
  { id: 'S', name: 'Soft', color: 0xe8352b, base: 1.02, rain: 0.34, life: 0.4, laps: 4 },
  { id: 'M', name: 'Medium', color: 0xf5c518, base: 1, rain: 0.34, life: 0.62, laps: 7 },
  { id: 'H', name: 'Hard', color: 0xf2f2f2, base: 0.98, rain: 0.34, life: 0.95, laps: 10 },
  { id: 'I', name: 'Intermediate', color: 0x2fae4e, base: 0.95, rain: 0.13, life: 0.6, laps: 6 },
  { id: 'W', name: 'Wet', color: 0x2b7de0, base: 0.91, rain: 0.04, life: 0.75, laps: 8 },
];
export const WEATHER = { dry: 'Dry', shower: 'Rain on the way', rain: 'Heavy rain' };
// How wet the road is at this moment, 0 to 1
export function wetness(race, tick, T) {
  if (race.weather === 'rain') return 0.85; if (race.weather !== 'shower') return 0;
  return 0.36 * Math.max(0, Math.min(1, (tick - 0.28 * race.laps * T.length) / (TICK * 25)));
}
export const life = (tyre, laps) => Math.max(TYRES[tyre].laps, TYRES[tyre].life * laps);
export const gripOf = (tyre, wear, wet) => { const t = TYRES[tyre]; return (t.base - t.rain * wet) * (1 - 0.07 * wear - Math.max(0, wear - 0.8) * 0.35); };

// Standing start: two staggered columns behind the line
export function gridCar(track, slot, who = {}) {
  const T = track, c = newCar(T), i = (((-Math.round((7 + slot * 8) / T.ds)) % T.N) + T.N) % T.N, lat = (slot % 2 ? -1 : 1) * T.hw[i] * 0.42;
  Object.assign(c, { idx: i, x: T.x[i] - T.ty[i] * lat, y: T.y[i] + T.tx[i] * lat, hx: T.tx[i], hy: T.ty[i], vx: 0, lat, s: i * T.ds, dist: i * T.ds - T.length, lap: 0, last: 0, best: 0, fin: 0 });
  // pit: 0 on track, 1 coming in, 2 being serviced, 3 leaving. safe: ticks during which other cars pass through it
  Object.assign(c, { tyre: who.tyre ?? 1, wear: 0, next: 1, stops: 0, pit: 0, pitT: 0, pitLat: 0, safe: 0, aim: lat, slow: 0 }); return known(c, who, slot);
}
// Facts about a car that never change in a race, so they are not sent over the network
export function known(c, who, slot) { if (c) { c.pace = who.pace || 0; c.box = who.box ?? slot; c.slot = slot; } return c; }
// Boxes: two for each of the eleven teams, in garage order
export const boxAt = (box) => PIT.first + ((box >> 1) + 0.5) * (PIT.length / 11) + (box & 1 ? 5 : -5);

function respawn(c) {
  const T = c.T, i = c.idx; if (c.vx * c.vx + c.vy * c.vy > 64) return; // only when nearly stopped, so it is never a shortcut
  c.x = T.x[i]; c.y = T.y[i]; c.hx = T.tx[i]; c.hy = T.ty[i]; c.vx = c.vy = c.r = c.steer = 0; c.safe = 120; c.aim = 0; c.slow = 0; locate(c);
}
// Finished or absent drivers roll on gently down the middle of the road
function coast(c) {
  const T = c.T, k = (c.idx + Math.round(Math.max(10, c.vx * 0.5) / T.ds)) % T.N, dx = T.x[k] - c.x, dy = T.y[k] - c.y;
  const e = (c.hx * dy - c.hy * dx) / Math.sqrt(dx * dx + dy * dy);
  return [Math.round(Math.max(-1, Math.min(1, e * 2)) * 127), c.vx > 24 ? -70 : 25, 0];
}
// ---------- pit lane ----------
// Metres past the finish line, negative just before it
export const metres = (c) => (c.s > c.T.length / 2 ? c.s - c.T.length : c.s);
const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const canPit = (c, laps) => !c.pit && !c.fin && c.lap < laps - 1 && c.dist > c.T.length / 2;
const braking = (v) => Math.max(0, (v * v - PIT.speed * PIT.speed) / 76);
// The team drives the pit lane for you: brake to the limit, stop on the marks, new tyres, and back out
function pitStep(c, cars) {
  const T = c.T, m = metres(c), box = boxAt(c.box), prev = c.dist, dt = 1 / TICK; let v = c.vx; c.hit = 0; c.wall = c.off = c.boosting = false; c.vy = 0; c.slip = 0; c.grip = c.tow = 1;
  if (c.pit === 2) {
    c.vx = 0; c.pedal = -1; if (--c.pitT <= 0) { c.pit = 3; c.tyre = c.next; c.wear = 0; c.stops++; }
  } else {
    let want = PIT.speed;
    if (c.pit === 1) want = m < PIT.entry ? Math.sqrt(want * want + 76 * (PIT.entry - m)) : Math.min(want, Math.sqrt(Math.max(0, 20 * (box - m))) + 0.25);
    else if (m > PIT.wall1 + 5) want = 60;
    for (const o of cars) if (o && o !== c && o.pit && Math.abs(o.lat - c.lat) < 2.1) { const g = metres(o) - m; if (g > 0 && g < 26) want = Math.min(want, Math.max(0, (g - 6.4) * 2)); }
    c.pedal = want > v + 0.3 ? 0.7 : want < v - 0.3 ? -0.6 : 0.15; v += Math.max(-40 * dt, Math.min(11 * dt, want - v)); c.vx = v;
    const go = v * dt, at = m + go, edge = T.hw[c.idx] - 1.6;
    let lat = at < PIT.entry ? c.lat + Math.max(-0.07, Math.min(0.07, edge - c.lat)) : c.pitLat + (PIT.lane - c.pitLat) * ease(PIT.entry, PIT.wall0 - 4, at);
    if (at < PIT.entry) c.pitLat = lat;
    lat += (PIT.box - PIT.lane) * (c.pit === 1 ? ease(box - 12, box - 4, at) : at < box + 14 ? 1 - ease(box + 3, box + 13, at) : 0);
    if (at > PIT.wall1) lat += (edge - 0.6 - PIT.lane) * ease(PIT.wall1 + 4, PIT.exit, at);
    const s = (((at % T.length) + T.length) % T.length) / T.ds, i = Math.floor(s) % T.N, j = (i + 1) % T.N, f = s - Math.floor(s), mix = (a) => a[i] * (1 - f) + a[j] * f, tx = mix(T.tx), ty = mix(T.ty), slope = go > 0.01 ? (lat - c.lat) / go : 0;
    c.x = mix(T.x) - ty * lat; c.y = mix(T.y) + tx * lat; const hx = tx - ty * slope, hy = ty + tx * slope, l = Math.sqrt(hx * hx + hy * hy);
    c.steer = Math.max(-1, Math.min(1, (c.hx * hy - c.hy * hx) * 40)); c.hx = hx / l; c.hy = hy / l; c.r = 0; c.idx = f < 0.5 ? i : j; c.lat = lat; c.s = s * T.ds; c.dist += go;
    if (c.pit === 1 && box - at < 0.12) { c.pit = 2; c.pitT = 126 + ((c.box * 37 + c.stops * 53 + c.lap * 17) % 44); } // 2.1 to 2.8 seconds
    if (c.pit === 3 && at >= PIT.exit) { c.pit = 0; c.safe = 90; c.aim = c.lat; }
  }
  c.tick++; tally(c, prev);
}
// inputs[i] = [steer, pedal, buttons] or null for a driver who has gone. Cars with a pace drive themselves.
// race = { laps, weather }. Returns the hits that happened.
export function stepRace(cars, inputs, race) {
  const hits = [], { laps } = race;
  cars.forEach((c, i) => {
    if (!c) return; const T = c.T;
    const a = c.fin || c.pit && c.pace ? coast(c) : c.pace ? drive(c, cars, race) : inputs[i] || coast(c), wet = wetness(race, c.tick, T);
    if (a[2] & PITTING) { const m = metres(c), v = braking(c.vx); if (canPit(c, laps) && m < PIT.entry && m > PIT.entry - v - 6) { c.pit = 1; c.pitLat = c.lat; } }
    if (c.pace ? a[2] & PITTING : inputs[i] && c.pit < 2) c.next = Math.min(4, a[2] >> 3);
    if (c.pit) pitStep(c, cars);
    else {
      if (a[2] & RESPAWN) respawn(c);
      c.grip = gripOf(c.tyre, c.wear, wet); c.tow = tow(c, cars);
      const s0 = c.dist; step(c, a[0], a[1], a[2] & 1);
      if (!c.fin) c.wear = Math.min(1.3, c.wear + (Math.max(0, c.dist - s0) / (life(c.tyre, laps) * T.length)) * (1 + Math.min(1, c.slip) * 1.5) * (c.tyre > 2 && wet < 0.1 ? 3 : 1));
      if (c.safe > 0) c.safe--; c.slow = c.tick > 300 && c.vx < 3 ? c.slow + 1 : 0;
    }
    if (c.done) {
      c.last = lapMs(c); if (!c.best || c.last < c.best) c.best = c.last;
      c.startT += c.lapT; c.lap++; c.dist -= T.length; c.done = false; c.valid = true; c.ers = 1;
      if (c.lap >= laps && !c.fin) c.fin = c.startT;
    }
  });
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) { const a = cars[i], b = cars[j]; if (!a || !b || a.pit || b.pit || a.safe || b.safe) continue; const h = collide(a, b); if (h) hits.push([i, j, h]); }
  return hits;
}
// Tucked in behind another car there is less air to push: up to a quarter less drag
function tow(c, cars) {
  let best = 0; if (c.vx < 40) return 1;
  for (const o of cars) { if (!o || o === c || o.pit || o.vx < 30) continue; const dx = o.x - c.x, dy = o.y - c.y, f = dx * c.hx + dy * c.hy; if (f < 4 || f > 45) continue; const side = Math.abs(dy * c.hx - dx * c.hy); if (side < 2.2) best = Math.max(best, (1 - side / 2.2) * (1 - f / 45)); }
  return 1 - 0.27 * best;
}
export const progress = (c) => (c.fin ? 1e9 - c.fin : c.lap * c.T.length + c.dist);
export const order = (cars) => cars.map((c, i) => [c, i]).filter(([c]) => c).sort((a, b) => progress(b[0]) - progress(a[0])).map(([, i]) => i);
// Once the people have finished, the remaining computer cars get the time they were on course for
export function callIt(cars, laps) { for (const c of cars) if (c && !c.fin && c.pace && c.tick > 0) { const gone = c.lap * c.T.length + Math.max(0, c.dist); c.fin = c.tick + (laps * c.T.length - gone) / Math.max(0.5, gone / c.tick); } }

// Compact form for the network. The number is how finely each value is kept.
const NUM = { x: 1e4, y: 1e4, hx: 1e6, hy: 1e6, vx: 1e4, vy: 1e4, r: 1e5, steer: 1e4, idx: 1, lat: 1e4, s: 1e4, dist: 1e4, ers: 1e4, tick: 1, startT: 1e4, lapT: 1e4, pedal: 1e3, slip: 1e3, lap: 1, last: 1, best: 1, fin: 1e4, tyre: 1, wear: 1e6, next: 1, stops: 1, pit: 1, pitT: 1, pitLat: 1e3, safe: 1, aim: 1e4, slow: 1 }, KEYS = Object.keys(NUM), BIT = ['boosting', 'valid', 'off', 'wall', 'done'];
export const pack = (c) => c && [...KEYS.map((k) => Math.round(c[k] * NUM[k]) / NUM[k]), BIT.reduce((m, k, i) => m | (c[k] ? 1 << i : 0), 0)];
export function unpack(a, T) { if (!a) return null; const c = { T, hit: 0, grip: 1, tow: 1 }; KEYS.forEach((k, i) => (c[k] = a[i])); BIT.forEach((k, i) => (c[k] = !!(a[KEYS.length] & (1 << i)))); return c; }

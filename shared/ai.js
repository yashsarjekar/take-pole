// Computer drivers. Everything they decide comes from the state of the race, so every copy of a race
// (the server's and each player's) has them doing exactly the same thing.
import { lineOf } from './line.js';
import { PIT } from './track.js';
import { TYRES, wetness, gripOf, life, canPit } from './race.js';
import { TICK } from './sim.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
// How much of the car's grip the leaders of each field use
export const PACES = { rookie: { name: 'Rookie', top: 0.46 }, club: { name: 'Club', top: 0.56 }, pro: { name: 'Pro', top: 0.67 }, ace: { name: 'Ace', top: 0.8 } };
// The regulars: invented people, two to a team, quickest teams first in each field
export const DRIVERS = [['Luka Marant', 'MAR'], ['Imre Solvik', 'SOL'], ['Teo Barrandas', 'BAR'], ['Nils Ackerholt', 'ACK'], ['Rafa Quintero', 'QUI'], ['Jonah Pell', 'PEL'], ['Kenji Morizaki', 'MOR'], ['Aoi Tanemura', 'TAN'], ['Carla Vettori', 'VET'], ['Dario Lunghi', 'LUN'], ['Ines Cardoval', 'CAR'], ['Mateus Brandt', 'BRA'], ['Freya Hollund', 'HOL'], ['Sten Varga', 'VAR'], ['Oskar Lindqvor', 'LIN'], ['Petra Zelnik', 'ZEL'], ['Amir Rahvani', 'RAH'], ['Zane Okoro', 'OKO'], ['Priya Nandal', 'NAN'], ['Eli Fontaine', 'FON'], ['Wren Castell', 'CAS'], ['Gus Thornby', 'THO']];
const mix = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = (h * 2246822519) >>> 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

// Fills the grid. taken = cars that already belong to people: [{ team, ... }]. Returns entries for the rest.
export function field(count, taken, pace, race, seed = 1) {
  const free = []; const used = Array(11).fill(0); for (const p of taken) used[p.team]++;
  for (let seat = 0; seat < 2; seat++) for (let t = 0; t < 11; t++) if (used[t] + seat < 2) free.push([t, used[t] + seat]);
  const pick = free.map((f, i) => [mix(seed * 131 + i * 7 + 3) + (f[1] === 1 && used[f[0]] ? 1 : 0), f]).sort((a, b) => a[0] - b[0]).slice(0, Math.max(0, count)), top = (PACES[pace] || PACES.club).top;
  return pick.map(([, [team, seat]], i) => { const n = team * 2 + seat, [name, code] = DRIVERS[n]; return { id: 'ai' + n, name, code, team, box: n, pace: Math.round((top - (i / Math.max(1, count - 1)) * 0.1 + (mix(seed * 17 + n) - 0.5) * 0.02) * 1000) / 1000, tyre: startTyre(n + seed, race) }; });
}
export function startTyre(n, race) { if (race.weather === 'rain') return 4; const r = mix(n * 97 + 5); return race.laps < 5 ? (r < 0.6 ? 0 : 1) : r < 0.4 ? 0 : r < 0.8 ? 1 : 2; }
// Best tyre for the laps that are left on this road
export function choose(left, wet, race) { if (wet > 0.1 || race.weather === 'shower') { const g = [1, 3, 4].map((t) => [gripOf(t, 0.2, Math.max(wet, race.weather === 'shower' && wet > 0.02 ? 0.36 : 0)), t]).sort((a, b) => b[0] - a[0]); if (g[0][1] > 2) return g[0][1]; } return [0, 1, 2].find((t) => life(t, race.laps) * 0.85 >= left) ?? 2; }

const tables = new Map(); // safe speed at every point for each level of grip, worked out once
function table(T, g) { const q = Math.round(clamp(g, 0.2, 1.05) * 50), key = T.id + q; let v = tables.get(key); if (!v) tables.set(key, (v = lineOf(T).speeds(q / 50, (q / 50) * 0.93))); return v; }

export function drive(c, cars, race) {
  const T = c.T, L = T.length, line = lineOf(T), v = Math.max(0, c.vx), hw = T.hw[c.idx], me = c.slot, seed = me * 31 + c.lap * 7;
  if (c.tick < 8 + mix(me + 400) * 16) return [0, 0, 0]; // reactions at the lights
  if (c.slow > 100) return [0, 0, 2]; // stuck: back on the road
  const wet = wetness(race, c.tick, T), at = (m) => (c.idx + Math.round(m / T.ds)) % T.N;
  // Where I would like to be across the road: the racing line, unless somebody is there
  const early = c.tick < TICK * 4, look = at(Math.max(9, v * 0.34)), wantLine = early ? c.aim : line.lat[look];
  let want = wantLine, cap = 999, attack = false; const V0 = table(T, c.pace * c.grip), tight = Math.min(V0[at(v * 0.5)], V0[at(v * 1.1)]) < 36; // a slow corner is no place for two abreast
  for (const o of cars) {
    if (!o || o === c || o.pit) continue; let d = o.s - c.s; if (d > L / 2) d -= L; else if (d < -L / 2) d += L;
    if (d > 60 || d < -8) continue; const side = o.lat - c.lat, close = v - o.vx;
    if (d > 0 && d < 45) attack = true;
    if (Math.abs(d) < 6.2) { if (Math.abs(side) < 3.4) { const push = side > 0 || (side === 0 && me > o.slot) ? o.lat - 3 : o.lat + 3; want = side > 0 ? Math.min(want, push) : Math.max(want, push); if (tight && (d > 0.6 || (d > -0.6 && me > o.slot))) cap = Math.min(cap, Math.max(5, o.vx - 2.5)); } } // alongside: leave room
    else if (d > 0 && d < 9 + Math.max(0, close) * 1.5 + v * 0.12) {
      if (Math.abs(o.lat - want) < 2.5) { // in my way: go round on the side with more room, or tuck in behind
        const lim = T.hw[look] - 1.2, a = o.lat + 2.9, b = o.lat - 2.9, okA = a < lim, okB = b > -lim, goA = okA && (!okB || Math.abs(a - wantLine) < Math.abs(b - wantLine));
        if ((okA || okB) && !tight && (close > -1 || d > 11)) want = goA ? a : b;
        if (Math.abs(side) < 2.15) cap = Math.min(cap, Math.max(4, o.vx + (d - 8.5) * 0.9));
      } else if (Math.abs(side) < 2.05) cap = Math.min(cap, Math.max(4, o.vx + (d - 8) * 1.4));
    }
  }
  const lim = Math.min(hw, T.hw[look]) - 1.15; want = clamp(want, -lim, lim); c.aim += clamp(want - c.aim, -0.075, 0.075) * (early ? 0.5 : 1);
  const tx = T.x[look] - T.ty[look] * c.aim, ty = T.y[look] + T.tx[look] * c.aim, dx = tx - c.x, dy = ty - c.y;
  const steer = clamp(((c.hx * dy - c.hy * dx) / Math.sqrt(dx * dx + dy * dy)) * (1.5 + v * 0.022) - c.r * 0.05, -1, 1);
  // Speed: what the tyres can take, a little less away from the ideal line, and never into the car in front
  const wide = Math.abs(c.lat - line.lat[c.idx]), pace = c.pace * (0.985 + mix(seed) * 0.03) * c.grip * (1 - Math.min(0.1, wide * 0.016)) * (c.tick < TICK * 14 ? 0.86 : 1), V = table(T, pace);
  const target = Math.min(V[at(v * 0.06)], cap, Math.abs(c.lat) > hw + 0.6 ? 45 : 999), over = v - target, pedal = over > 0 ? clamp(0.35 - over * 0.45, -1, 1) : 1;
  const boost = pedal === 1 && c.ers > 0 && v > 45 && V[at(v * 1.2)] > 80 && (attack || c.ers > 0.45) ? 1 : 0;
  // Pit wall: worn out, or on the wrong tyre for the weather
  const left = race.laps - c.lap - 1; let b = boost;
  if (canPit(c, race.laps)) { const next = choose(left, wet, race), wrong = next > 2 !== c.tyre > 2 && gripOf(next, 0, wet) > gripOf(c.tyre, c.wear, wet) + 0.03, worn = c.wear > 0.7 + mix(me * 3 + 9) * 0.16 && c.wear + left / life(c.tyre, race.laps) > 1.02; if (wrong || worn) b |= 4 | (next << 3); }
  return [Math.round(steer * 127), Math.round(pedal * 127), b];
}

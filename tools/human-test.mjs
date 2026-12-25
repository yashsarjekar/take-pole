// Rough stand-in for a keyboard player: late reactions, wobbly aim, misjudged braking, on/off keys.
// It is a model, not a person: use it to compare settings, not to predict anyone's exact lap.
import { newCar, step, TICK, lapMs } from '../shared/sim.js';
import { TRACK as T } from '../shared/track.js';
import { LINE, speeds } from '../shared/line.js';
import { makeAssist } from '../shared/assist.js';
const PEOPLE = { beginner: { g: 0.55, late: 15, wob: 1.1, brk: 0.16 }, average: { g: 0.7, late: 12, wob: 0.8, brk: 0.11 }, good: { g: 0.84, late: 9, wob: 0.5, brk: 0.07 } };
const n01 = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.283 * Math.random());
export function humanLap(P, level) {
  const c = newCar(), assist = makeAssist(), V = P.v ||= speeds(P.g, P.g * 0.85), seen = []; let steerS = 0, key = 0, gas = 1, wob = 0, judge = 1, off = 0;
  while (!c.done && c.tick < TICK * 240) {
    seen.push({ x: c.x, y: c.y, hx: c.hx, hy: c.hy, vx: c.vx, vy: c.vy, r: c.r, idx: c.idx });
    if (c.tick % 5 === 0) {
      const s = seen[Math.max(0, seen.length - 1 - P.late)], t = P.late / TICK * 0.7; // people predict part of their own delay
      wob = wob * 0.93 + n01() * P.wob * 0.37; if (c.tick % 90 === 0) judge = 1 + n01() * P.brk;
      const a = s.r * t, hx = s.hx - s.hy * a, hy = s.hy + s.hx * a, x = s.x + s.hx * s.vx * t, y = s.y + s.hy * s.vx * t;
      const k = (s.idx + Math.round((s.vx * t + Math.max(11, s.vx * 0.42)) / T.ds)) % T.N, dx = LINE.x[k] - T.ty[k] * wob - x, dy = LINE.y[k] + T.tx[k] * wob - y;
      const want = Math.max(-1, Math.min(1, ((hx * dy - hy * dx) / Math.hypot(dx, dy)) * (1.5 + s.vx * 0.02)));
      key = want - steerS > 0.13 ? 1 : want - steerS < -0.13 ? -1 : Math.abs(want) < 0.1 ? 0 : key && Math.sign(want) === key ? key : 0;
      const lim = V[(s.idx + Math.round((s.vx * (t + 0.1)) / T.ds)) % T.N] * judge; gas = s.vx > lim * 1.04 ? -1 : s.vx > lim ? 0 : 1;
    }
    const r = (key === 0 || key * steerS < 0 ? 7 : 3.4) / TICK; steerS += Math.max(-r, Math.min(r, key - steerS));
    const [st, pe] = assist(c, steerS, gas, level); step(c, Math.round(st * 127), Math.round(pe * 127), 0); if (c.off) off++;
  }
  return { ms: c.done ? lapMs(c) : 0, clean: c.done && c.valid, off };
}
const fmt = (m) => (m ? `${Math.floor(m / 60000)}:${((m % 60000) / 1000).toFixed(1).padStart(4, '0')}` : '-');
if (process.argv[1].endsWith('human-test.mjs')) for (const level of ['off', 'mid', 'easy']) for (const who in PEOPLE) {
  const L = Array.from({ length: +process.argv[2] || 60 }, () => humanLap(PEOPLE[who], level)), ok = L.filter((l) => l.clean).map((l) => l.ms).sort((a, b) => a - b);
  console.log(`help ${level.padEnd(5)} ${who.padEnd(9)} clean laps ${String(Math.round((ok.length / L.length) * 100)).padStart(3)}%  best ${fmt(ok[0])}  typical ${fmt(ok[ok.length >> 1])}`);
}

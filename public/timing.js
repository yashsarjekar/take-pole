// Live timing: when each car passed each of many invisible lines round the lap, so gaps are in real seconds.
import { order } from '/shared/race.js';
import { TICK } from '/shared/sim.js';

export class Timing {
  constructor(n, laps, length) { this.gap = length / Math.round(length / 40); this.length = length; this.max = Math.ceil((laps * length) / this.gap) + 2; this.at = Array.from({ length: n }, () => new Float64Array(this.max)); this.last = new Int32Array(n).fill(-1); this.lapAt = Array.from({ length: n }, () => []); }
  tick(cars, t) {
    cars.forEach((c, i) => { if (!c) return; const p = c.lap * this.length + c.dist; if (p < 0 || c.fin) { if (c.fin) this.at[i][this.max - 1] = c.fin; return; } const k = Math.min(this.max - 2, Math.floor(p / this.gap)); while (this.last[i] < k) this.at[i][++this.last[i]] = t; });
  }
  // Seconds car i is behind car j, or null when they have not both been timed yet
  behind(cars, i, j) { const a = cars[i], b = cars[j]; if (!a || !b) return null; if (a.fin && b.fin) return (a.fin - b.fin) / TICK; const k = this.last[i]; if (k < 0 || this.last[j] < k) return this.last[j] === k && k >= 0 ? 0 : null; return Math.max(0, (this.at[i][k] - this.at[j][k]) / TICK); }
  // One row per car, in race order
  rows(cars) { const o = order(cars); return o.map((i, k) => ({ i, pos: k + 1, toLeader: k ? this.behind(cars, i, o[0]) : 0, toNext: k ? this.behind(cars, i, o[k - 1]) : 0, laps: k ? Math.floor((cars[o[0]].lap * this.length + cars[o[0]].dist - cars[i].lap * this.length - cars[i].dist) / this.length) : 0 })); }
}

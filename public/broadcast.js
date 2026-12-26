// What the viewer sees on top of the pictures: timing tower, telemetry, radio captions and the data screen.
import { TYRES, life } from '/shared/race.js';
import { TEAMS, BRANDS } from './brands.js';
import { gearFor, revsFor, REV } from './audio.js';

import { faceSrc } from './face.js';

const $ = (id) => document.getElementById(id), hex = (c) => '#' + c.toString(16).padStart(6, '0');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
export const colourOf = (g) => hex(g.car ? g.car.trio[0] : TEAMS[g.team].trio[0]);
export const teamName = (g) => (g.car ? 'Own design' : BRANDS[TEAMS[g.team].id].name);
const lapText = (ms) => { if (!ms) return '-'; const m = Math.floor(ms / 60000); return `${m}:${((ms % 60000) / 1000).toFixed(3).padStart(6, '0')}`; };
const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
const tyreMark = (e, k) => { if (e.dataset.k === String(k)) return; e.dataset.k = k; e.textContent = TYRES[k].id; e.style.setProperty('--c', hex(TYRES[k].color)); e.title = TYRES[k].name; };

// A phone in the hand: little room, so only what a driver needs (the layout is at the end of style.css)
export const phone = () => document.body.classList.contains('touch') && (innerWidth <= 700 || innerHeight <= 500);

// ---------- timing tower ----------
export class Tower {
  constructor(race, pick) { this.race = race; this.mode = localStorage.gaps === 'leader' ? 'leader' : 'next'; this.moved = new Map(); this.was = new Map(); const box = $('order'); box.replaceChildren();
    this.rows = race.grid.map((_, k) => { const li = el('li'), r = { li, pos: el('span', 'num'), bar: el('i', 'bar'), code: el('b'), gap: el('span', 'num gap'), tyre: el('em', 'tyre'), stops: el('small', 'num') }; r.stops.title = 'Pit stops'; li.append(r.pos, r.bar, r.code, r.gap, r.tyre, r.stops); li.onclick = () => r.i != null && pick(r.i); box.append(li); return r; });
    $('towGap').onclick = () => this.flip(); this.label(); }
  label() { $('towGap').textContent = this.mode === 'next' ? 'Gap to car ahead' : 'Gap to leader'; }
  flip() { this.mode = this.mode === 'next' ? 'leader' : 'next'; localStorage.gaps = this.mode; this.label(); }
  draw(rows, focus, talking, now) {
    const { cars, grid, laps } = this.race, lead = cars[rows[0]?.i]; if (!lead) return; const mine = this.race.me >= 0 && phone() ? rows.findIndex((w) => w.i === this.race.me) : -1, from = Math.max(0, Math.min(rows.length - 3, mine - 1));
    put($('towLap'), (mine >= 0 ? `P${mine + 1}/${rows.length} · ` : '') + (lead.fin ? 'Finished' : `Lap ${Math.min(laps, Math.max(1, lead.lap + 1))}/${laps}`));
    this.rows.forEach((r, k) => { const q = rows[k]; r.li.hidden = !q || (mine >= 0 ? k < from || k > from + 2 : (innerWidth <= 700 || innerHeight <= 500) && k > 2 && Math.abs(k - rows.findIndex((w) => w.i === (this.race.me >= 0 ? this.race.me : focus))) > 2); /* on a phone a driver sees the car ahead and the car behind; someone watching, the front three as well */ if (!q) { r.i = null; return; } const c = cars[q.i], g = grid[q.i]; r.i = q.i;
      const w = this.was.get(q.i); if (w && w !== q.pos) this.moved.set(q.i, [now + 2600, q.pos < w]); this.was.set(q.i, q.pos); const mv = this.moved.get(q.i), hot = mv && mv[0] > now;
      put(r.pos, String(q.pos)); r.bar.style.background = colourOf(g); put(r.code, g.code); r.code.title = g.name; tyreMark(r.tyre, c.tyre); put(r.stops, String(c.stops)); const d = this.mode === 'next' ? q.toNext : q.toLeader;
      put(r.gap, c.pit ? 'in pit' : k === 0 ? (this.mode === 'next' && mine < 0 ? 'Interval' : 'Leader') : q.laps > 0 && this.mode === 'leader' ? `+${q.laps} lap${q.laps > 1 ? 's' : ''}` : d == null ? '' : '+' + d.toFixed(d < 100 ? 3 : 1));
      const cls = [q.i === this.race.me ? 'me' : '', q.i === focus ? 'on' : '', hot ? (mv[1] ? 'gain' : 'drop') : '', talking?.has(g.id) ? 'talk' : '', c.pit ? 'pit' : ''].filter(Boolean).join(' '); if (r.li.className !== cls) r.li.className = cls; });
  }
}

// ---------- telemetry ----------
export class Telemetry {
  constructor() { this.g = $('gball').getContext('2d'); this.v = 0; this.gx = 0; this.gy = 0; this.gear = 0; this.trail = []; this.i = -1; }
  draw(i, c, g, row, dt) {
    if (i !== this.i) { this.i = i; this.v = c.vx; this.gear = 0; this.trail = []; } if (dt > 0) { const k = 1 - Math.exp(-dt * 9), ax = Math.max(-6, Math.min(3, (c.vx - this.v) / dt / 9.81)), ay = c.pit ? 0 : Math.max(-6, Math.min(6, (c.vx * c.r) / 9.81)); this.gy += (ax - this.gy) * k; this.gx += (ay - this.gx) * k; } this.v = c.vx; this.gear = gearFor(c.vx, this.gear); const rpm = revsFor(c.vx, this.gear, c.pedal);
    put($('teName'), g.name); put($('teTeam'), teamName(g)); const pic = faceSrc(g.face); $('teFace').hidden = !pic; if (pic && $('teFace').getAttribute('src') !== pic) $('teFace').src = pic; $('teBar').style.background = colourOf(g); put($('tePos'), row ? 'P' + row.pos : ''); put($('teSpd'), String(Math.round(Math.abs(c.vx) * 3.6))); put($('teGear'), c.vx < 0.5 ? 'N' : String(this.gear)); put($('teRpm'), String(Math.round((REV.idle + rpm * (REV.max - REV.idle)) / 50) * 50));
    const gas = Math.round(Math.max(0, c.pedal) * 100), brk = Math.round(Math.max(0, -c.pedal) * 100); $('teRpmB').style.transform = `scaleX(${rpm})`; $('teGasB').style.transform = `scaleX(${gas / 100})`; $('teBrkB').style.transform = `scaleX(${brk / 100})`; put($('teGas'), gas + '%'); put($('teBrk'), brk + '%'); tyreMark($('teTyre'), c.tyre);
    const x = this.g, S = 132, m = S / 2, k = 10.4; x.clearRect(0, 0, S, S); x.lineWidth = 1.5; x.strokeStyle = 'rgba(245,241,232,.28)'; for (const r of [2, 4, 6]) { x.beginPath(); x.arc(m, m, r * k, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(m, 2); x.lineTo(m, S - 2); x.moveTo(2, m); x.lineTo(S - 2, m); x.stroke();
    this.trail.push([this.gx, this.gy]); if (this.trail.length > 26) this.trail.shift(); this.trail.forEach(([a, b], n) => { x.fillStyle = `rgba(255,178,26,${(n / this.trail.length) * 0.5})`; x.beginPath(); x.arc(m - a * k, m + b * k, 3, 0, 7); x.fill(); }); x.fillStyle = '#ffb21a'; x.beginPath(); x.arc(m - this.gx * k, m + this.gy * k, 6.5, 0, 7); x.fill(); put($('teG'), Math.hypot(this.gx, this.gy).toFixed(1) + ' G');
  }
}
// ---------- data screen for multi-view ----------
export function dataScreen(race, all, focus = 0) {
  // As many drivers as fit, around the one being watched
  const fit = Math.max(3, Math.min(all.length, Math.floor(($('mvData').clientHeight - 24) / 22))), at = Math.max(0, all.findIndex((q) => q.i === focus)), from = Math.max(0, Math.min(all.length - fit, at - (fit >> 1))), rows = all.slice(from, from + fit);
  const box = $('mvRows'); while (box.children.length < rows.length) { const li = el('li'); for (let i = 0; i < 6; i++) li.append(el(i === 4 ? 'em' : 'span', i === 4 ? 'tyre' : i ? 'num' : '')); box.append(li); } const best = Math.min(...race.cars.map((c) => (c && c.best) || 1e9));
  [...box.children].forEach((li, k) => { const q = rows[k]; li.hidden = !q; if (!q) return; const c = race.cars[q.i], g = race.grid[q.i], s = li.children; put(s[0], g.code); s[0].style.borderColor = colourOf(g); put(s[1], lapText(c.last)); put(s[2], lapText(c.best)); s[2].className = 'num' + (c.best && c.best === best ? ' fast' : ''); put(s[3], Math.round(Math.abs(c.vx) * 3.6) + ''); tyreMark(s[4], c.tyre); put(s[5], Math.round(Math.min(1, c.wear) * 100) + '%'); });
}
// ---------- your tyres and the call to the pits ----------
export function tyreCard(c, race, want, next) {
  const left = Math.max(0, Math.round((1 - c.wear) * 100)), laps = Math.max(0, (1 - c.wear) * life(c.tyre, race.laps)); tyreMark($('tyNow'), c.tyre); put($('tyWear'), `${left}%`); $('tyBar').style.transform = `scaleX(${left / 100})`; $('tyBar').style.background = left > 45 ? 'var(--good)' : left > 20 ? 'var(--gold)' : 'var(--hot)'; put($('tyLeft'), `about ${laps.toFixed(laps < 3 ? 1 : 0)} laps left`);
  tyreMark($('tyNext'), next); const last = c.lap >= race.laps - 1; $('pitBtn').disabled = last && !c.pit; put($('pitTxt'), phone() ? (c.pit ? 'In pit' : last ? 'Last lap' : want ? 'Pitting' : 'Pit') : c.pit === 2 ? 'Changing tyres' : c.pit ? 'In the pit lane' : last ? 'Last lap' : want ? 'Pitting this lap' : 'Pit this lap'); $('pitBtn').classList.toggle('want', want || !!c.pit);
}
let capT;
export function caption({ g, text, from }) { const c = $('radio'); c.hidden = false; c.style.setProperty('--c', colourOf(g)); put($('raWho'), `${g.code} team radio`); put($('raFrom'), from); put($('raText'), text.replace(/\bP (\d)/g, 'P$1')); clearTimeout(capT); capT = setTimeout(() => (c.hidden = true), 5200); }
export const hideCaption = () => { clearTimeout(capT); $('radio').hidden = true; };

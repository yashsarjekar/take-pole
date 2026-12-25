// The broadcast: trackside, kerb, helicopter, pit lane and on-board cameras, and a director that picks between them.
import * as THREE from 'three';
import { TRACK as T, PIT } from '/shared/track.js';
import { metres, boxAt } from '/shared/race.js';
import { at } from './world.js';

const N = T.N, wrap = (i) => ((i % N) + N) % N, V = () => new THREE.Vector3();
// ---- fixed camera positions, worked out from the shape of the circuit ----
const posts = [];
{ let last = -1e9; for (let i = 0; i < N; i++) { const bend = Math.max(Math.abs(T.k[i]), Math.abs(T.k[wrap(i + 12)])); if ((i - last) * T.ds < (bend > 1 / 150 ? 150 : 260)) continue; last = i; const k = T.k[wrap(i + 10)], side = Math.abs(k) > 1 / 400 ? (k > 0 ? -1 : 1) : i % 2 ? 1 : -1, wall = side > 0 ? T.wr[i] : T.wl[i]; posts.push({ i, pos: at(i, side * (wall - 1.2), 3.1 + (i % 5) * 0.5) }); } }
const kerbs = []; for (let i = 0, last = -1e9; i < N; i++) if (Math.abs(T.k[i]) > 1 / 110 && (i - last) * T.ds > 120) { let b = i; for (let j = 0; j < 30; j++) if (Math.abs(T.k[wrap(i + j)]) > Math.abs(T.k[wrap(b)])) b = wrap(i + j); last = i; const s = T.k[b] > 0 ? 1 : -1, e = wrap(b + 5); kerbs.push({ i: b, pos: at(e, s * (T.hw[e] + 1.9), 0.34) }); }
// Can this camera see the car, or is there a barrier in between? Walks along the line of sight and checks each point is still between the walls.
const sees = (p, i, x, z) => { for (let q = 1; q < 9; q++) { const px = p.pos.x + ((x - p.pos.x) * q) / 9, pz = p.pos.z + ((z - p.pos.z) * q) / 9; let gap = Math.round(i - p.i); if (gap > N / 2) gap -= N; if (gap < -N / 2) gap += N; if (Math.abs(gap) > 170) return false; let ok = false; const a = Math.min(0, gap) - 12, b = Math.max(0, gap) + 12; for (let j = a; j <= b && !ok; j += 2) { const k = wrap(p.i + j), dx = px - T.x[k], dy = pz - T.y[k], al = dx * T.tx[k] + dy * T.ty[k], lat = -dx * T.ty[k] + dy * T.tx[k]; ok = Math.abs(al) < 5 && lat < T.wr[k] && lat > -T.wl[k]; } if (!ok) return false; } return true; };
const nearestPost = (list, idx) => { let b = list[0], m = 1e9; for (const p of list) { let d = p.i - idx; if (d > N / 2) d -= N; if (d < -N / 2) d += N; const q = d > 0 ? d : -d * 1.6; if (q < m) { m = q; b = p; } } return b; };

export const VIEWS = { tv: 'Director', track: 'Trackside', heli: 'Helicopter', kerb: 'Kerb', onboard: 'On board', pit: 'Pit lane' };
const fwd = V(), rgt = V(), up = new THREE.Vector3(0, 1, 0);
// Works out one camera. car: { pos: Vector3, hx, hy, c } for the car being filmed; mem keeps smoothing between frames.
export function aim(kind, car, mem, dt, out) {
  const p = car.pos, c = car.c, v = Math.abs(c.vx); fwd.set(car.hx, 0, car.hy); rgt.set(-car.hy, 0, car.hx); out.roll = 0; let cut = mem.kind !== kind || mem.car !== car.i; mem.kind = kind; mem.car = car.i;
  if (kind === 'onboard') { // the camera on the pod above the air intake
    out.pos.copy(p).addScaledVector(fwd, -0.2).addScaledVector(rgt, 0.14); out.pos.y += 1.2; out.look.copy(p).addScaledVector(fwd, 18).addScaledVector(rgt, c.steer * 1.4); out.look.y += 0.15; out.fov = 66 + v * 0.1; const sh = (v / 90) ** 2 * 0.004 + (c.off ? 0.02 : 0); out.pos.y += (Math.random() - 0.5) * sh; out.roll = c.steer * 0.02;
  } else if (kind === 'heli') {
    if (cut) mem.a = 0; mem.a += dt * 0.12; const a = Math.sin(mem.a) * 0.8 + 0.5, want = V().copy(p).addScaledVector(fwd, -30 * Math.cos(a)).addScaledVector(rgt, 30 * Math.sin(a)); want.y += 34; if (cut) { mem.pos = want.clone(); mem.look = p.clone().addScaledVector(fwd, 12); } mem.pos.lerp(want, 1 - Math.exp(-dt * 1.3)); mem.look.lerp(V().copy(p).addScaledVector(fwd, v * 0.32), 1 - Math.exp(-dt * 5)); out.pos.copy(mem.pos); out.look.copy(mem.look); out.fov = 38;
  } else if (kind === 'pit') {
    const m = metres(c), box = boxAt(c.box), i = wrap(Math.round((c.pit || m > -40 && m < 260 ? box - 5.5 : 40) / T.ds)); out.pos.copy(at(i, PIT.lane - 3.1, 2.3)); if (c.pit) { out.look.copy(p); out.look.y += 0.5; } else out.look.copy(at(wrap(i + 14), PIT.box, 0.8)); out.fov = c.pit ? Math.max(16, 62 - out.pos.distanceTo(p) * 0.9) : 52; if (mem.stand !== i) { cut = true; mem.stand = i; }
  } else { // trackside and kerb: fixed positions with a long lens that follows the car
    const list = kind === 'kerb' ? kerbs : posts, seen = list.filter((q) => sees(q, c.idx, p.x, p.z)), best = seen.length ? nearestPost(seen, c.idx) : null; if (!best && kind === 'kerb') { mem.kind = 'none'; const o = aim('track', car, (mem.sub ??= {}), dt, out); o.cut = o.cut || !mem.wide; mem.wide = true; return o; } if (kind === 'kerb') { cut = cut || !!mem.wide; mem.wide = false; } if (best && (cut || !mem.post || (best !== mem.post && (!seen.includes(mem.post) || mem.post.pos.distanceTo(p) > 45)))) { cut = cut || best !== mem.post; mem.post = best; mem.look = p.clone(); }
    if (!mem.post) { mem.post = nearestPost(posts, c.idx); mem.look = p.clone(); cut = true; } out.pos.copy(mem.post.pos); mem.look.lerp(V().copy(p).addScaledVector(fwd, 0.6), 1 - Math.exp(-dt * 16)); out.look.copy(mem.look); out.look.y = p.y + 0.55; const d = out.pos.distanceTo(p); out.fov = kind === 'kerb' ? Math.max(24, Math.min(70, 900 / Math.max(12, d))) : Math.max(5.5, Math.min(58, 640 / Math.max(10, d)));
  }
  out.cut = cut; return out;
}
export function place(cam, o) { cam.position.copy(o.pos); cam.up.copy(up); cam.lookAt(o.look); if (o.roll) cam.rotateZ(-o.roll); if (Math.abs(cam.fov - o.fov) > 0.01) { cam.fov = o.fov; cam.updateProjectionMatrix(); } }
export const shotSpace = () => ({ pos: V(), look: V(), fov: 50, roll: 0, cut: true });

// The director follows the story of the race: crashes and pit stops first, then the closest fight, then a look round the field
export class Director {
  constructor() { this.until = 0; this.kind = 'track'; this.car = 0; this.why = ''; this.news = []; this.n = 0; }
  tell(kind, i, weight, text) { this.news.push({ kind, i, weight, text, at: performance.now() }); }
  pick(now, race, rows) {
    const fresh = this.news.filter((n) => now - n.at < 2500).sort((a, b) => b.weight - a.weight)[0]; this.news = this.news.filter((n) => now - n.at < 2500);
    if (fresh && (now > this.until || fresh.weight > (this.weight || 0) + 1)) { this.news = []; this.weight = fresh.weight; return this.set(now, fresh.i, fresh.kind === 'pit' ? 'pit' : fresh.kind === 'crash' ? (this.n++ % 2 ? 'heli' : 'track') : 'track', fresh.kind === 'pit' ? 9000 : 6000, fresh.text); }
    const c = race.cars[this.car]; if (now < this.until && c && !(this.kind === 'pit' && !c.pit && now > this.until - 6500)) return; this.weight = 0;
    const live = rows.filter((r) => race.cars[r.i] && !race.cars[r.i].fin && !race.cars[r.i].pit); if (!live.length) return; const last = live.find((r) => r.pos === 1); this.n++;
    const fights = live.filter((r) => r.pos > 1 && r.toNext !== null && r.toNext < 1.1).sort((a, b) => a.pos * 0.12 + a.toNext - (b.pos * 0.12 + b.toNext)), r = this.n % 5 === 0 && last ? last : fights.length ? fights[(this.n * 3) % Math.min(4, fights.length)] : live[(this.n * 7) % Math.min(8, live.length)];
    const kinds = ['track', 'onboard', 'track', 'heli', 'track', 'kerb', 'onboard']; this.set(now, r.i, kinds[this.n % kinds.length], 5200 + (this.n % 3) * 1500, r.pos === 1 ? 'Leading' : r.toNext !== null && r.toNext < 1.1 ? `Fighting for P${r.pos - 1}` : '');
  }
  set(now, i, kind, ms, why) { this.car = i; this.kind = kind; this.until = now + ms; this.why = why; }
}

// Small extra pictures for multi-view, each drawn from its own camera every few frames
export class Inset {
  constructor(renderer, w = 560, h = 315) { this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 2 }); this.cam = new THREE.PerspectiveCamera(60, w / h, 0.3, 9000); this.mem = {}; this.o = shotSpace(); this.scene = new THREE.Scene(); this.view = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.rt.texture, depthTest: false, depthWrite: false }))); this.r = renderer; }
  shoot(scene, kind, car, dt) { place(this.cam, aim(kind, car, this.mem, dt, this.o)); this.r.setRenderTarget(this.rt); this.r.render(scene, this.cam); this.r.setRenderTarget(null); }
  // box: where on the page, in CSS pixels
  show(box) { const r = this.r, a = r.autoClear, h = innerHeight; r.autoClear = false; r.setRenderTarget(null); r.setScissorTest(true); r.setViewport(box.x, h - box.y - box.height, box.width, box.height); r.setScissor(box.x, h - box.y - box.height, box.width, box.height); r.render(this.scene, this.view); r.setScissorTest(false); r.setViewport(0, 0, innerWidth, h); r.autoClear = a; }
}

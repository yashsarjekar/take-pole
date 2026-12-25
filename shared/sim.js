// Deterministic car simulation shared by browser, server and trainer.
// A lap is fully described by its input bytes, so the server can re-drive it.
import { TRACK } from './track.js';

export const TICK = 60;
export const START_BACK = 130;
export const MAX_TICKS = TICK * 240; // long enough for a careful lap of the longest circuit
export const BYTES_PER_TICK = 3;
const SUB = 2, DT = 1 / TICK / SUB;
const M = 760, IZ = 1150, LF = 1.75, LR = 1.6, G = 9.81;
const MU_F = 1.62, MU_R = 1.9, DOWN = 2.7, DRAG = 0.98, POWER = 730000, ERS_POWER = 130000;
export const BODY = { front: 2.72, back: -2.72, half: 0.96 }; // car outline used for every collision
const SKIN = 1.04; // barrier face sits this far beyond the drivable width
const LIMIT = 2; // past this the lap is deleted; between the two you are just slow on the grass
const MARGIN = 1; // car centre may pass the white line by this much (wheels still on it)

const sat = (x) => x / Math.sqrt(1 + x * x);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// `track` is only given when several circuits run side by side (the race server)
export function newCar(track = TRACK) {
  const T = track, i = Math.round((T.length - START_BACK) / T.ds) % T.N;
  return {
    T: track, hit: 0, grip: 1, tow: 1, // both stay 1 in a timed lap; tyres, rain and slipstream change them in a race
    x: T.x[i], y: T.y[i], hx: T.tx[i], hy: T.ty[i], vx: 58, vy: 0, r: 0, steer: 0,
    idx: i, lat: 0, s: i * T.ds, dist: i * T.ds - T.length, ers: 1, boosting: false,
    tick: 0, startT: -1, lapT: -1, valid: true, off: false, wall: false, done: false, slip: 0, pedal: 0,
  };
}

// steerI, pedalI: integers -127..127 (pedal < 0 brakes). boost: 0/1
export function step(c, steerI, pedalI, boost) {
  if (c.done) return;
  const T = c.T, target = steerI / 127, pedal = pedalI / 127;
  c.pedal = pedal;
  c.boosting = boost === 1 && c.ers > 0 && pedal > 0;
  if (c.boosting) c.ers = Math.max(0, c.ers - 1 / (TICK * 6));
  const prevDist = c.dist;
  c.wall = false; c.hit = 0;
  for (let q = 0; q < SUB; q++) {
    if (c.vx < 0 || (c.vx < 0.5 && pedal < 0)) { reverse(c, target, pedal); continue; }
    c.steer += clamp(target - c.steer, -6 * DT, 6 * DT);
    const v = c.vx, v2 = v * v, off = Math.abs(c.lat) > T.hw[c.idx] + MARGIN;
    const load = M * G + DOWN * v2, mu = (off ? 0.45 + 0.3 * Math.max(0, 1 - v / 14) : 1) * c.grip;
    const maxF = MU_F * mu * load * 0.48, maxR = MU_R * mu * load * 0.52;
    const ay = (MU_F * load) / M;
    const lock = Math.min(0.4, ((LF + LR) * ay) / Math.max(v2, 1) + 0.075) * (v < 8 ? 0.4 + 0.075 * v : 1); // gentler at walking pace so the car can pull away
    const d = c.steer * lock, d2 = d * d, cd = 1 - d2 / 2 + (d2 * d2) / 24, sd = d - (d * d2) / 6;
    const vs = Math.max(v, 6);
    const af = (c.vy + LF * c.r) / vs - d, ar = (c.vy - LR * c.r) / vs, sl = Math.abs(ar);
    let fx, useF = 0, useR = 0;
    if (pedal >= 0) {
      const p = POWER + (c.boosting ? ERS_POWER : 0);
      fx = Math.min((pedal * p) / Math.max(v, 8), 0.72 * (1 - Math.min(0.9, sl * 11)) * maxR); // traction control
      useR = fx / maxR;
    } else {
      const b = -pedal * 0.93;
      useF = b; useR = b * 0.92;
      fx = -(maxF * useF + maxR * useR) * Math.min(1, v / 2);
    }
    const Fyf = -maxF * Math.sqrt(1 - useF * useF) * sat(af * 15);
    const Fyr = -maxR * Math.sqrt(1 - useR * useR) * sat(ar * 22);
    const drag = DRAG * v2 * c.tow + 250 + (off ? 2600 * Math.min(1, v / 14) + 45 * v : 0);
    const ax = (fx - Fyf * sd - (v > 0.5 ? drag : 0)) / M + c.vy * c.r;
    const ayy = (Fyf * cd + Fyr) / M - v * c.r;
    c.r += ((LF * Fyf * cd - LR * Fyr) / IZ) * DT;
    if (sl > 0.1) c.r += clamp(ar * (sl - 0.1) * 60, -9, 9) * DT; // stability assist
    c.vx = Math.max(0, v + ax * DT);
    c.vy += ayy * DT;
    if (v < 6) { c.vy *= 0.9; c.r *= 0.96; }
    turn(c);
    c.slip = Math.abs(ar) + Math.abs(af) * 0.5;
    locate(c); hitWall(c);
  }
  c.tick++;
  c.off = Math.abs(c.lat) > T.hw[c.idx] + MARGIN;
  tally(c, prevDist);
}
// Lap timing, after the car has moved
export function tally(c, prevDist) {
  const T = c.T;
  if (prevDist < 0 && c.dist >= 0) { c.startT = c.tick - c.dist / (c.dist - prevDist); c.valid = true; }
  if (Math.abs(c.lat) > T.hw[c.idx] + LIMIT) c.valid = false;
  if (c.startT >= 0 && c.dist >= T.length) {
    c.lapT = c.tick - (c.dist - T.length) / (c.dist - prevDist) - c.startT;
    c.done = true;
  }
}

function turn(c) {
  const a = c.r * DT, nx = c.hx * (1 - (a * a) / 2) - c.hy * a, ny = c.hy * (1 - (a * a) / 2) + c.hx * a;
  const l = Math.sqrt(nx * nx + ny * ny);
  c.hx = nx / l; c.hy = ny / l;
  c.x += (c.hx * c.vx - c.hy * c.vy) * DT;
  c.y += (c.hy * c.vx + c.hx * c.vy) * DT;
}

// After a spin or a head-on hit: slide to a stop, then back up slowly while the brake is held.
function reverse(c, target, pedal) {
  const sp = Math.sqrt(c.vx * c.vx + c.vy * c.vy);
  c.steer += clamp(target - c.steer, -6 * DT, 6 * DT);
  if (sp > 9 || pedal >= 0) { const k = sp > 0 ? Math.max(0, sp - (pedal > 0 ? 16 : 11) * DT) / sp : 0; c.vx *= k; c.vy *= k; if (pedal > 0 && c.vx > -0.6) c.vx = 0.01; }
  else { c.vx = Math.max(-8, c.vx - 5 * -pedal * DT); c.vy *= 0.95; }
  const want = (c.vx * c.steer * 0.42) / (LF + LR);
  c.r += (want - c.r) * (sp > 9 ? 0.012 : 0.12);
  turn(c); c.slip = Math.min(1, Math.abs(c.vy) / 12); locate(c); hitWall(c);
}

export function locate(c) {
  const T = c.T, N = T.N;
  let i = c.idx, along = 0, dx = 0, dy = 0;
  for (let g = 0; g < 12; g++) {
    dx = c.x - T.x[i]; dy = c.y - T.y[i];
    along = dx * T.tx[i] + dy * T.ty[i];
    if (along > T.ds * 0.5) i = i + 1 === N ? 0 : i + 1;
    else if (along < -T.ds * 0.5) i = i === 0 ? N - 1 : i - 1;
    else break;
  }
  const nx = -T.ty[i], ny = T.tx[i];
  let lat = dx * nx + dy * ny;
  if (lat > T.wr[i] || lat < -T.wl[i]) {
    const side = lat > 0 ? 1 : -1, lim = lat > 0 ? T.wr[i] : T.wl[i], over = lat - side * lim;
    c.x -= nx * over; c.y -= ny * over; lat = side * lim;
  }
  let ds = i * T.ds + along - c.s;
  if (ds > T.length / 2) ds -= T.length; else if (ds < -T.length / 2) ds += T.length;
  c.dist += ds;
  c.s = i * T.ds + along;
  c.idx = i; c.lat = lat;
}

// Pushes velocity (jx, jy per unit mass) into the car at a point (rx, ry) from its centre
function kick(c, jx, jy, rx, ry) {
  const wx = c.hx * c.vx - c.hy * c.vy + jx, wy = c.hy * c.vx + c.hx * c.vy + jy;
  c.vx = wx * c.hx + wy * c.hy; c.vy = -wx * c.hy + wy * c.hx;
  c.r = clamp(c.r + ((rx * jy - ry * jx) * M) / IZ, -7, 7);
}
const velAt = (c, rx, ry) => [c.hx * c.vx - c.hy * c.vy - c.r * ry, c.hy * c.vx + c.hx * c.vy + c.r * rx];
const CORNERS = [[BODY.front, BODY.half], [BODY.front, -BODY.half], [BODY.back, BODY.half], [BODY.back, -BODY.half]];

// Barriers stop the bodywork, not the middle of the car: whichever corner touches takes the blow, so an off-centre hit spins you.
function hitWall(c) {
  const T = c.T, i = c.idx;
  if (Math.abs(c.lat) + 3.2 < Math.min(T.wr[i], T.wl[i])) return;
  let deep = 0, px = 0, py = 0;
  for (const [f, z] of CORNERS) {
    const rx = f * c.hx - z * c.hy, ry = f * c.hy + z * c.hx;
    const j = (((i + Math.round((rx * T.tx[i] + ry * T.ty[i]) / T.ds)) % T.N) + T.N) % T.N;
    const nx = -T.ty[j], ny = T.tx[j], d = (c.x + rx - T.x[j]) * nx + (c.y + ry - T.y[j]) * ny;
    const side = d > 0 ? 1 : -1, pen = d * side - ((d > 0 ? T.wr[j] : T.wl[j]) + SKIN);
    if (pen <= 0) continue;
    const ox = nx * side, oy = ny * side;
    if (pen > deep) { deep = pen; px = ox; py = oy; }
    const [vx, vy] = velAt(c, rx, ry), vn = vx * ox + vy * oy;
    if (vn <= 0) continue;
    const rn = rx * oy - ry * ox, tx = -oy, ty = ox, rt = rx * ty - ry * tx, vt = vx * tx + vy * ty;
    const jn = ((vn < 3 ? 1 : 1.16) * vn) / (1 + (rn * rn * M) / IZ), jt = clamp(vt / (1 + (rt * rt * M) / IZ), -0.3 * jn, 0.3 * jn);
    kick(c, -ox * jn - tx * jt, -oy * jn - ty * jt, rx, ry);
    c.wall = true; if (jn > c.hit) c.hit = jn;
  }
  if (deep > 0) { c.x -= px * deep; c.y -= py * deep; c.lat -= (px * -T.ty[i] + py * T.tx[i]) * deep; }
}

// Two cars touching. Returns how hard the hit was (change of speed in m/s), or 0.
export function collide(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (dx * dx + dy * dy > 34) return 0;
  if (Math.abs(a.T.z[a.idx] - b.T.z[b.idx]) > 3) return 0; // one is on the bridge, the other underneath
  let best = -1e9, nx = 0, ny = 0;
  for (const [ux, uy] of [[a.hx, a.hy], [-a.hy, a.hx], [b.hx, b.hy], [-b.hy, b.hx]]) {
    const reach = (c) => Math.abs(c.hx * ux + c.hy * uy) * BODY.front + Math.abs(-c.hy * ux + c.hx * uy) * BODY.half;
    const d = dx * ux + dy * uy, gap = Math.abs(d) - reach(a) - reach(b);
    if (gap > 0) return 0;
    if (gap > best) { best = gap; const s = d < 0 ? -1 : 1; nx = ux * s; ny = uy * s; }
  }
  // Contact point: middle of every corner that is inside the other car
  let cx = 0, cy = 0, n = 0;
  for (const [p, q] of [[a, b], [b, a]]) for (const [f, z] of CORNERS) {
    const wx = p.x + f * p.hx - z * p.hy, wy = p.y + f * p.hy + z * p.hx, ex = wx - q.x, ey = wy - q.y;
    if (Math.abs(ex * q.hx + ey * q.hy) <= BODY.front + 0.02 && Math.abs(-ex * q.hy + ey * q.hx) <= BODY.half + 0.02) { cx += wx; cy += wy; n++; }
  }
  if (n) { cx /= n; cy /= n; } else { cx = (a.x + b.x) / 2; cy = (a.y + b.y) / 2; }
  const ax = cx - a.x, ay = cy - a.y, bx = cx - b.x, by = cy - b.y, push = -best / 2 + 0.002;
  a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
  const [avx, avy] = velAt(a, ax, ay), [bvx, bvy] = velAt(b, bx, by), rvx = avx - bvx, rvy = avy - bvy, vn = rvx * nx + rvy * ny;
  let hit = 0;
  if (vn > 0) {
    const k = M / IZ, ra = ax * ny - ay * nx, rb = bx * ny - by * nx, tx = -ny, ty = nx, ta = ax * ty - ay * tx, tb = bx * ty - by * tx;
    const jn = (1.2 * vn) / (2 + (ra * ra + rb * rb) * k), jt = clamp((rvx * tx + rvy * ty) / (2 + (ta * ta + tb * tb) * k), -0.25 * jn, 0.25 * jn);
    const jx = nx * jn + tx * jt, jy = ny * jn + ty * jt;
    kick(a, -jx, -jy, ax, ay); kick(b, jx, jy, bx, by); hit = jn;
    if (jn > a.hit) a.hit = jn; if (jn > b.hit) b.hit = jn;
  }
  locate(a); locate(b);
  return hit;
}

export const lapMs = (c) => Math.round((c.lapT * 1000) / TICK);

// Re-drives a recorded lap. Returns {ok, ms, reason}. This is the anti-cheat.
export function verify(bytes, track = TRACK) {
  if (bytes.length % BYTES_PER_TICK || bytes.length > MAX_TICKS * BYTES_PER_TICK) return { ok: false, reason: 'malformed input' };
  const c = newCar(track), n = bytes.length / BYTES_PER_TICK;
  for (let t = 0; t < n && !c.done; t++) {
    const o = t * 3;
    const st = (bytes[o] << 24) >> 24, pe = (bytes[o + 1] << 24) >> 24;
    if (st === -128 || pe === -128 || bytes[o + 2] > 1) return { ok: false, reason: 'malformed input' };
    step(c, st, pe, bytes[o + 2]);
  }
  if (!c.done) return { ok: false, reason: 'lap not finished' };
  if (c.tick !== n) return { ok: false, reason: 'extra input after finish' };
  if (!c.valid) return { ok: false, reason: 'track limits exceeded' };
  return { ok: true, ms: lapMs(c), ticks: n };
}

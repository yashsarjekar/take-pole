// Sculpts the human body once and writes public/body.bin: npm run body. Nothing here runs in the game.
// The body is a soft blend of rounded shapes placed like the big muscles and bones, turned into one skin, and every point is told which bones move it.
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { REST, INVERSE, INDEX } from '../public/skeleton.js';

const V = (x, y, z) => [x, y, z], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * h * k / 6; }, smax = (a, b, k) => -smin(-a, -b, k);
const egg = (p, c, r) => { const q = sub(p, c), a = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]), b = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2); return b < 1e-9 ? -Math.min(...r) : a * (a - 1) / b; };
const cone = (p, a, b, ra, rb) => { const ab = sub(b, a), ap = sub(p, a), t = clamp(dot(ap, ab) / dot(ab, ab)); return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t) - mix(ra, rb, t); };
const place = (n, v) => new THREE.Vector3(...v).applyMatrix4(REST[INDEX[n]]).toArray(), local = (n, p) => { const e = INVERSE[INDEX[n]].elements; return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]]; };

// ---- the suit: torso, right arm and right leg. The left side is a mirror image, so z is always positive here ----
const torso = (p) => { const s = (c, r) => egg(p, c, r);
  let d = s([-0.004, 0.945, 0], [0.108, 0.12, 0.158]); d = smin(d, s([-0.05, 0.9, 0.072], [0.083, 0.095, 0.086]), 0.05); // pelvis, seat
  d = smin(d, s([0.0, 1.07, 0], [0.101, 0.17, 0.14]), 0.09); d = smin(d, s([-0.004, 1.265, 0], [0.118, 0.19, 0.163]), 0.1); // waist, ribs
  d = smin(d, s([0.05, 1.335, 0.055], [0.055, 0.075, 0.1]), 0.08); d = smin(d, s([-0.062, 1.32, 0.085], [0.05, 0.125, 0.082]), 0.06); // chest, shoulder blades
  d = smin(d, cone(p, [-0.022, 1.52, 0.02], [-0.008, 1.43, 0.15], 0.05, 0.045), 0.06); d = smin(d, cone(p, [-0.02, 1.43, 0], [-0.008, 1.508, 0], 0.074, 0.058), 0.05); // neck muscles, collar
  d += 0.006 * Math.exp(-((p[1] - 1.035) ** 2) / 0.0004); // pulled in by the belt
  return d; };
const arm = (p) => { const u = local('shR', p), f = local('elR', p); let d = egg(u, [0, 0.0, -0.002], [0.064, 0.078, 0.06]); d = smin(d, cone(u, V(0, 0, 0), V(0, -0.285, 0), 0.054, 0.045), 0.03); d = smin(d, egg(u, [0.013, -0.15, 0], [0.043, 0.085, 0.045]), 0.03); d = smin(d, egg(u, [-0.017, -0.13, 0.003], [0.042, 0.1, 0.045]), 0.03);
  let e = cone(f, V(0, 0, 0), V(0, -0.262, 0), 0.044, 0.037); e = smin(e, egg(f, [0.003, -0.075, 0.004], [0.047, 0.085, 0.046]), 0.03); return smin(d, e, 0.03); };
const leg = (p) => { const h = local('hpR', p), k = local('knR', p); let d = cone(h, V(-0.004, 0.0, 0.002), V(0, -0.41, 0), 0.088, 0.06); d = smin(d, egg(h, [0.022, -0.17, 0.004], [0.072, 0.18, 0.074]), 0.04); d = smin(d, egg(h, [-0.03, -0.2, -0.004], [0.055, 0.16, 0.062]), 0.04);
  let e = cone(k, V(0, 0, 0), V(-0.004, -0.29, 0), 0.055, 0.051); e = smin(e, egg(k, [0.012, 0.004, 0], [0.052, 0.06, 0.052]), 0.03); e = smin(e, egg(k, [-0.024, -0.12, 0.002], [0.052, 0.115, 0.056]), 0.04); return smin(d, e, 0.035); };
// Cloth hangs in soft folds: rings where a sleeve or trouser leg bunches up, creases that fan out from the crotch and armpits
const folds = (p) => { const f = local('elR', p), k = local('knR', p), w = Math.sin(p[0] * 31 + p[2] * 23) * 1.1 + Math.sin(p[0] * 17 - p[2] * 41 + 2) * 0.8, bump = (y, c, s) => Math.exp(-(((y - c) / s) ** 2)), a = Math.abs(f[0]) < 0.09 && Math.abs(f[2]) < 0.08;
  let o = 0; if (a) o += Math.sin(f[1] * 150 + w) * (0.0022 * bump(f[1], 0, 0.06) + 0.0024 * bump(f[1], -0.2, 0.05)); if (p[1] < 0.8) o += Math.sin(k[1] * 125 + w * 1.2) * (0.0024 * bump(k[1], -0.02, 0.07) + 0.0036 * bump(k[1], -0.27, 0.07));
  if (p[1] > 0.95 && p[1] < 1.4 && !a) o += Math.sin(p[1] * 110 + w * 1.5) * 0.0022 * bump(p[1], 1.09, 0.06); return o; };
const suitParts = (p) => { const q = [p[0], p[1], Math.abs(p[2])]; return [torso(q), arm(q), leg(q), q]; };
const suit = (p) => { const [t, a, l, q] = suitParts(p), other = leg([q[0], q[1], -q[2]]); let d = smin(t, l, 0.045); d = Math.min(d, smin(t, other, 0.045)); d = smin(d, a, 0.05); d += folds(q);
  const f = local('elR', q), k = local('knR', q); if (a < 0.06 && a < t) d = smax(d, -0.245 - f[1], 0.006); return smax(d, -0.3 - k[1], 0.006); };
// ---- glove and boot, in the space of the wrist and the ankle ----
const FINGERS = [[0.0305, 0.074, 0.0098], [0.0105, 0.084, 0.0102], [-0.0098, 0.079, 0.0099], [-0.0292, 0.061, 0.0088]];
const glove = (p) => { let d = egg(p, [0.001, -0.052, 0], [0.047, 0.056, 0.0205]); d = smax(d, Math.abs(p[2]) - 0.0165, 0.012); d = smin(d, egg(p, [0.02, -0.04, -0.012], [0.02, 0.032, 0.015]), 0.016); d = smin(d, egg(p, [-0.024, -0.045, -0.01], [0.016, 0.034, 0.013]), 0.014);
  let g = 1; for (const [x, l, r] of FINGERS) { const a = V(x, -0.086, 0), b = V(x * 1.06, -0.132, -0.002), c = V(x * 1.08, -0.092 - l, -0.009); g = Math.min(g, smin(cone(p, a, b, r + 0.0008, r), cone(p, b, c, r, r - 0.0014), 0.004)); } d = smin(d, g, 0.009);
  const t = smin(cone(p, V(0.024, -0.03, -0.01), V(0.052, -0.066, -0.019), 0.0145, 0.0118), cone(p, V(0.052, -0.066, -0.019), V(0.062, -0.095, -0.024), 0.0118, 0.0098), 0.006); d = smin(d, t, 0.014);
  let c = cone(p, V(0, -0.01, 0), V(0, 0.07, 0), 0.031, 0.045); c = smax(c, p[1] - 0.066, 0.005); d = smin(d, c, 0.018); return d + 0.0012 * Math.exp(-((p[1] - 0.006) ** 2) / 0.00002) - 0.0014 * Math.exp(-((p[1] + 0.004) ** 2) / 0.00002); };
const boot = (p) => { const w = (c, r) => egg(p, c, r); let d = w([-0.034, -0.03, 0], [0.044, 0.048, 0.035]); d = smin(d, cone(p, V(-0.012, -0.012, 0), V(0.075, -0.036, 0), 0.04, 0.031), 0.03); d = smin(d, w([0.108, -0.046, 0.004], [0.058, 0.026, 0.045]), 0.035); d = smin(d, w([0.15, -0.05, 0], [0.044, 0.02, 0.036]), 0.02);
  let c = cone(p, V(-0.006, 0, 0), V(-0.004, 0.12, 0), 0.04, 0.045); c = smax(c, p[1] - 0.118, 0.006); d = smin(d, c, 0.03); d += Math.sin(p[1] * 260 + p[0] * 30) * 0.0009 * Math.exp(-(((p[1] - 0.035) / 0.03) ** 2));
  const sole = smin(w([-0.032, -0.05, 0], [0.05, 0.05, 0.0375]), smin(w([0.105, -0.05, 0.003], [0.092, 0.045, 0.0475]), cone(p, V(-0.03, -0.05, 0), V(0.1, -0.05, 0), 0.034, 0.036), 0.02), 0.02); d = smin(d, smax(sole, p[1] + 0.047, 0.008), 0.004); return smax(d, -0.0685 - p[1], 0.006); };

// ---- skin over a field: one point per cell the surface passes through, pulled onto it ----
function skin(f, [x0, y0, z0], [x1, y1, z1], h, half = false) {
  if (half) z0 = -h * 1.5; const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1, F = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k), P = [], id = new Int32Array(F.length).fill(-1), T = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[at(i, j, k)] = f([x0 + i * h, y0 + j * h, z0 + k * h]);
  const E = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  const grad = (p, e = h * 0.12) => { const g = [f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])], l = len(g) || 1; return [g.map((v) => v / l), l / (2 * e)]; };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const c = []; let m = 0; for (let q = 0; q < 8; q++) { c[q] = F[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (c[q] < 0) m++; } if (!m || m === 8) continue; let n = 0; const s = [0, 0, 0]; for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); s[0] += (a & 1) + ((b & 1) - (a & 1)) * t; s[1] += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; s[2] += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
    let p = [x0 + (i + s[0] / n) * h, y0 + (j + s[1] / n) * h, z0 + (k + s[2] / n) * h]; const mid = half && k === 1; if (mid) p[2] = 0; for (let r = 0; r < 3; r++) { const [g, l] = grad(p), d = clamp(f(p) / Math.max(l, 0.4), -h * 0.4, h * 0.4); p = p.map((v, q) => v - g[q] * d); if (mid) p[2] = 0; } id[at(i, j, k)] = P.length; P.push(p); }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; const s = (u, v) => len(sub(P[u], P[v])); if (s(a, c) <= s(b, d)) T.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])); else T.push(...(flip ? [a, d, b, b, d, c] : [a, b, d, b, c, d])); };
  for (let k = half ? 1 : 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const o = F[at(i, j, k)] < 0; if (j && k && (!half || k > 1) && o !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !o); if (i && k && (!half || k > 1) && o !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !o); if (i && j && o !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !o); }
  return { P, T, N: P.map((p) => { const g = grad(p, h * 0.3)[0]; if (half && p[2] === 0) { g[2] = 0; const l = len(g); return g.map((v) => v / l); } return g; }) };
}
// ---- which bones move a point ----
const three = (t, a, h, b) => [[a, (1 - t) ** 2], [h, 2 * t * (1 - t)], [b, t * t]], times = (l, k) => l.map(([n, w]) => [n, w * k]);
function suitBones(p) {
  const [t, a, l, q] = suitParts(p), u = local('shR', q), h = local('hpR', q), k = local('knR', q);
  const isArm = step(-0.03, 0.035, t - a) * step(0.075, -0.045, u[1]), isLeg = step(0.09, -0.09, h[1] + (q[0] < 0 ? 0.0 : 0.02)) * step(-0.004, 0.035, q[2]) * (1 - isArm);
  const trunk = times(three(step(0.97, 1.27, q[1]), 'hips', 'spine', 'chest'), 1).concat([]), up = step(1.46, 1.55, q[1]) * 0.7, clav = step(0.05, 0.16, q[2]) * step(1.3, 1.42, q[1]) * 0.8;
  const body = [...times(trunk, (1 - up) * (1 - clav)), ['neck', up], ['clR', (1 - up) * clav]], armW = times(three(step(0.055, -0.055, u[1] + 0.285), 'shR', 'elHR', 'elR'), 1), legW = three(step(0.075, -0.075, k[1]), 'hpR', 'knHR', 'knR');
  const A = isArm, L = isLeg; return [...times(body, (1 - A) ** 2 * (1 - L) ** 2), ['shHR', 2 * A * (1 - A)], ...times(armW, A * A), ['hpHR', 2 * L * (1 - L) * (1 - A) ** 2], ...times(legW, L * L * (1 - A) ** 2)];
}
const gloveBones = (p) => { const thumb = step(0.004, 0.018, cone(p, V(0, -0.05, 0), V(0, -0.09, 0), 0.03, 0.03)) * step(0.03, 0.044, p[0]) * step(-0.115, -0.1, p[1]) * (p[0] > 0.0305 + 0.0105 ? 1 : 0), a = step(-0.08, -0.104, p[1]) * (1 - thumb), b = step(-0.12, -0.144, p[1]) * (1 - thumb), c = step(0.0, 0.05, p[1]); return [['thR', thumb], ['f2R', b * a], ['f1R', a * (1 - b)], ['haR', (1 - thumb) * (1 - a) * (1 - c)], ['haHR', c * (1 - c)], ['elR', c * c]]; };
const bootBones = (p) => { const t = step(0.095, 0.13, p[0]), s = step(0.02, 0.085, p[1]); return [['toR', t], ['anR', (1 - t) * (1 - s)], ['knR', (1 - t) * s]]; };
const shadeOf = (f, p, n, r) => { let o = 0, k = 1; for (let i = 1; i <= 5; i++) { const h = r * i / 5; o += Math.max(0, h - f([p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h])) / h * k; k *= 0.8; } return clamp(1 - o * 0.36); };

function build(h, hg, hb) {
  const out = { pos: [], nor: [], rest: [], bone: [], weight: [], idx: [], mid: [] }, moved = (n, p, dir) => { const e = REST[INDEX[n]].elements; return [0, 1, 2].map((i) => e[i] * p[0] + e[4 + i] * p[1] + e[8 + i] * p[2] + (dir ? 0 : e[12 + i])); };
  const add = (m, part, bones, f, r, to) => { const o = out.pos.length; m.P.forEach((p, i) => { const n = m.N[i], w = bones(p).filter((q) => q[1] > 0.004), sum = new Map(); for (const [b, v] of w) sum.set(b, (sum.get(b) || 0) + v); const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), t = best.reduce((s, q) => s + q[1], 0); out.pos.push(to ? moved(to, p) : p); out.nor.push(to ? moved(to, n, true) : n); out.rest.push([0, part, shadeOf(f, p, n, r)]); out.bone.push([0, 1, 2, 3].map((q) => (best[q] ? INDEX[best[q][0]] : 0))); const ws = [0, 1, 2, 3].map((q) => (best[q] ? Math.round((best[q][1] / t) * 255) : 0)); ws[0] += 255 - ws.reduce((a, b) => a + b, 0); out.weight.push(ws); out.mid.push(!to && p[2] === 0 ? 1 : 0); }); for (const i of m.T) out.idx.push(i + o); };
  add(skin(suit, [-0.17, 0.12, 0], [0.17, 1.62, 0.62], h, true), 0, suitBones, suit, 0.1); add(skin(glove, [-0.06, -0.195, -0.06], [0.085, 0.085, 0.06], hg), 1, gloveBones, glove, 0.02, 'haR'); add(skin(boot, [-0.1, -0.085, -0.07], [0.215, 0.135, 0.07], hb), 2, bootBones, boot, 0.03, 'anR'); return out;
}
const LEVELS = [build(0.0175, 0.0064, 0.0105), build(0.034, 0.0105, 0.023)], chunks = [new Uint32Array([0x31594442, LEVELS.length])]; // "BDY1"
for (const L of LEVELS) { const n = L.pos.length, m = L.idx.length; console.log(n, 'points,', m / 3, 'triangles, doubled:', (m / 3) * 2); chunks.push(new Uint32Array([n, m]), new Int16Array(L.pos.flat().map((v) => Math.round(v * 16000))), new Uint16Array(L.idx), new Int8Array(L.nor.flat().map((v) => Math.round(clamp(v, -1, 1) * 127))), new Uint8Array(L.rest.flatMap((r, i) => [r[1] + (L.mid[i] ? 128 : 0), Math.round(r[2] * 255)])), new Uint8Array(L.bone.flat()), new Uint8Array(L.weight.flat())); }
const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]), data = Buffer.concat(chunks.map((c) => pad(Buffer.from(c.buffer, c.byteOffset, c.byteLength)))); writeFileSync(new URL('../public/body.bin', import.meta.url), data); console.log('public/body.bin', data.length);

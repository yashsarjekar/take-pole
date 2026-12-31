// Sculpts what a driver sees of themselves in the cockpit and writes public/driver.bin: npm run driver. Nothing here runs in the game.
// Four pieces of the right side; the game mirrors them for the left. The hand is in the steering wheel's space (x right, y up, z to the driver), the
// cuff and sleeve run up y from the wrist to the elbow, the leg is in the car's space.
import { writeFileSync } from 'node:fs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * h * k / 6; }, smax = (a, b, k) => -smin(-a, -b, k), bump = (x, c, s) => Math.exp(-(((x - c) / s) ** 2));
const cone = (p, a, b, ra, rb) => { const ab = sub(b, a), ap = sub(p, a), t = clamp(dot(ap, ab) / dot(ab, ab)); return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t) - mix(ra, rb, t); };
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k); let o = 0; for (let q = 0; q < 8; q++) o += hash(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)) * (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v) * (q & 4 ? w : 1 - w); return o * 2 - 1; };
// Cloth: rounded ridges with sharp valleys, bent by noise so no two are alike. s: along the limb, a: round it
const crease = (s, a, p, n, k) => { const w = noise(p[0] * k, p[1] * k, p[2] * k) * 2.2 + noise(p[0] * k * 2.3 + 9, p[1] * k * 2.3, p[2] * k * 2.3) * 0.9; return Math.abs(Math.sin(s * n + a + w)) ** 0.7 - 0.64; };

// ---- hand round the grip ----
const GX = 0.1395, FY = [0.012, -0.0095, -0.031, -0.0515], WR = [0.166, -0.07, 0.054], ring = (deg, R, y) => [GX + Math.cos(deg / 57.296) * R, y, 0.001 + Math.sin(deg / 57.296) * R];
const FING = FY.map((y, f) => { const r = [0.0112, 0.0115, 0.011, 0.0098][f], c = [ring(-14, 0.0385, y), ring(-74, 0.0325, y + 0.001), ring(-138, 0.0268, y + 0.001), ring(-222, 0.0232, y + 0.0025)]; return { r, c }; });
const THUMB = [[0.163, -0.044, 0.046], [0.1545, -0.012, 0.0425], [0.1425, 0.014, 0.0345], [0.1285, 0.0325, 0.0255]];
const thumb = (p) => smin(smin(cone(p, THUMB[0], THUMB[1], 0.0195, 0.0142), cone(p, THUMB[1], THUMB[2], 0.0148, 0.0108), 0.003), cone(p, THUMB[2], THUMB[3], 0.0121, 0.0093), 0.002);
const hand = (p) => {
  let g = 1; for (const { r, c } of FING) { const d = smin(smin(cone(p, c[0], c[1], r + 0.0012, r), cone(p, c[1], c[2], r + 0.0004, r), 0.003), cone(p, c[2], c[3], r, r - 0.0022), 0.003); g = smin(g, d, 0.0022); }
  let b = 1; FING.forEach(({ r, c }, f) => { b = smin(b, cone(p, c[0], [WR[0] + 0.004, WR[1] + 0.012 - f * 0.006, WR[2] - 0.004 - f * 0.002], r + 0.0022, 0.021), 0.012); });
  let d = smin(g, b, 0.007); d = smin(d, thumb(p), 0.011); d = smin(d, cone(p, [0.166, -0.05, 0.036], [WR[0] + 0.012, WR[1] - 0.024, WR[2] + 0.027], 0.024, 0.0275), 0.018);
  const t = [p[0] - 0.158, p[1] + 0.03, p[2] - 0.04], web = bump(len(t), 0.0, 0.03), low = bump(p[1] - (p[2] - 0.05) * 0.6, -0.078, 0.018);
  d += crease((p[1] * 0.8 - p[2] * 0.55 + p[0] * 0.3), 0, p, 210, 38) * (0.0021 * web + 0.0032 * low); d += crease(p[1] + p[2] * 0.4, 1, p, 330, 60) * 0.0007 + crease(p[1] * 0.7 - p[2] * 0.7, 2, p, 420, 45) * 0.0012 * (bump(len(sub(p, THUMB[1])), 0.012, 0.011) + bump(len(sub(p, THUMB[2])), 0.011, 0.008)); // bunched where the thumb bends and at the wrist
  for (const y of FY) d += 0.0007 * bump(p[1], y - 0.0107, 0.0013) * (p[2] < 0.02 ? 1 : 0); return d; };
// Leather over the thumb and palm; the rest is cloth
const patch = (p) => Math.min(cone(p, THUMB[0], THUMB[2], 0.0235, 0.0185), cone(p, THUMB[2], [0.126, 0.036, 0.024], 0.0185, 0.0185)) + (p[0] - 0.158) * 0.3 + step(0.018, 0.006, thumb(p) < 0.0015 ? 1 : 0) * 0.05 + step(-0.02, -0.05, p[1]) * 0.012;

// ---- cuff and sleeve ----
const tube = (p, at) => { const [rx, rz, cx = 0, cz = 0] = at(p[1]), x = p[0] - cx, z = p[2] - cz, a = Math.hypot(x / rx, z / rz); return (a - 1) * Math.min(rx, rz); }, round = (p) => Math.atan2(p[2], p[0]);
const cuff = (p) => { const y = p[1], a = round(p); let d = tube(p, (y) => { const t = step(-0.02, 0.16, y); return [mix(0.0315, 0.0455, t), mix(0.0285, 0.043, t)]; });
  d += 0.0022 * bump(y, 0.026, 0.006) - 0.0012 * bump(y, 0.035, 0.005) - 0.001 * bump(y, 0.017, 0.005); // the elastic at the wrist
  d += crease(y, Math.sin(a) * 1.6 + a * 0.5, p, 118, 21) * (0.0052 * bump(y, 0.058, 0.026) + 0.003 * bump(y, 0.0, 0.016) + 0.0032) + noise(p[0] * 26, y * 15, p[2] * 26 + 4) * 0.0036;
  d -= 0.0016 * step(0.147, 0.1495, y); d = smax(d, y - 0.158, 0.003); d = smax(d, -0.022 - y, 0.01); return d; };
const sleeve = (p) => { const y = p[1], a = round(p); let d = tube(p, (y) => { const t = step(0.13, 0.42, y); return [mix(0.0415, 0.062, t), mix(0.0395, 0.058, t), 0, 0]; });
  d += crease(y, Math.sin(a + 0.6) * 2.1 + a * 0.5, p, 70, 12) * (0.0065 * bump(y, 0.19, 0.045) + 0.007 * bump(y, 0.4, 0.08) + 0.0042) + noise(p[0] * 15, y * 9, p[2] * 15 + 9) * 0.0032; d = smax(d, 0.138 - y, 0.004); return smax(d, y - 0.47, 0.004); };
// ---- thigh, knee and shin, pointing down the footwell ----
const HIP = [-0.12, 0.43, 0.105], KNEE = [0.5, 0.498, 0.145], FOOT = [0.93, 0.4, 0.1];
const leg = (p) => { let d = smin(cone(p, HIP, KNEE, 0.085, 0.06), cone(p, KNEE, FOOT, 0.059, 0.047), 0.05); const s = p[0], a = Math.atan2(p[1] - 0.47, p[2] - 0.14); d += crease(s, Math.sin(a) * 2, p, 72, 10) * (0.009 * bump(s, 0.5, 0.12) + 0.005 * bump(s, 0.25, 0.1) + 0.005) + noise(p[0] * 9, p[1] * 13, p[2] * 13) * 0.004; d = smax(d, 0.12 - s, 0.004); return smax(d, s - 0.9, 0.004); };

// One point per cell the surface passes through, pulled onto it
function skin(f, [x0, y0, z0], [x1, y1, z1], h) {
  const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1, F = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k), P = [], id = new Int32Array(F.length).fill(-1), T = [], E = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[at(i, j, k)] = f([x0 + i * h, y0 + j * h, z0 + k * h]);
  const grad = (p, e) => { const g = [0, 1, 2].map((q) => { const a = p.slice(), b = p.slice(); a[q] += e; b[q] -= e; return f(a) - f(b); }), l = len(g) || 1; return [g.map((v) => v / l), l / (2 * e)]; };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const c = []; let m = 0; for (let q = 0; q < 8; q++) { c[q] = F[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (c[q] < 0) m++; } if (!m || m === 8) continue; let n = 0; const s = [0, 0, 0]; for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); for (let q = 0; q < 3; q++) s[q] += ((a >> q) & 1) + (((b >> q) & 1) - ((a >> q) & 1)) * t; n++; }
    let p = [x0 + (i + s[0] / n) * h, y0 + (j + s[1] / n) * h, z0 + (k + s[2] / n) * h]; for (let r = 0; r < 3; r++) { const [g, l] = grad(p, h * 0.12), d = clamp(f(p) / Math.max(l, 0.4), -h * 0.4, h * 0.4); p = p.map((v, q) => v - g[q] * d); } id[at(i, j, k)] = P.length; P.push(p); }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; const s = (u, v) => len(sub(P[u], P[v])); if (s(a, c) <= s(b, d)) T.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])); else T.push(...(flip ? [a, d, b, b, d, c] : [a, b, d, b, c, d])); };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const o = F[at(i, j, k)] < 0; if (j && k && o !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !o); if (i && k && o !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !o); if (i && j && o !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !o); }
  return { P, T, N: P.map((p) => grad(p, h * 0.22)[0]) };
}
const shade = (f, p, n, r) => { let o = 0, k = 1; for (let i = 1; i <= 5; i++) { const h = r * i / 5; o += Math.max(0, h - f([p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h])) / h * k; k *= 0.8; } return clamp(1 - o * 0.32); }; // how open to the sky
const PIECES = { hand: [hand, [0.09, -0.13, -0.05], [0.215, 0.05, 0.12], 0.0032, patch], cuff: [cuff, [-0.056, -0.03, -0.056], [0.056, 0.17, 0.056], 0.0042, () => 1], sleeve: [sleeve, [-0.08, 0.125, -0.08], [0.08, 0.48, 0.08], 0.0078, () => 1], leg: [leg, [0.1, 0.33, 0.0], [0.92, 0.6, 0.27], 0.0135, () => 1] };
const S = 32000, chunks = [new Uint32Array([0x31565244, 4])]; // "DRV1"
for (const [name, [f, a, b, h, mark]] of Object.entries(PIECES)) { const m = skin(f, a, b, h), n = m.P.length; console.log(name, n, 'points,', m.T.length / 3, 'triangles'); chunks.push(new Uint32Array([n, m.T.length]), new Int16Array(m.P.flat().map((v) => Math.round(v * S))), new Uint16Array(m.T), new Int8Array(m.N.flatMap((v, i) => [...v.map((c) => Math.round(clamp(c, -1, 1) * 127)), Math.round(clamp(mark(m.P[i]) * 8000, -127, 127))])), new Uint8Array(m.P.map((p, i) => Math.round(shade(f, p, m.N[i], h * 5) * 255)))); }
const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]), data = Buffer.concat(chunks.map((c) => pad(Buffer.from(c.buffer, c.byteOffset, c.byteLength)))); writeFileSync(new URL('../public/driver.bin', import.meta.url), data); console.log('public/driver.bin', data.length);

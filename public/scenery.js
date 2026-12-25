// Surroundings for circuits where we only have the road: stands where people would really sit (start straight and the
// outside of corners), a pit building, and woodland to suit the place. Same shape of data as surroundings.json.
const WOODS = { silverstone: 0.28, spa: 1, suzuka: 0.62, interlagos: 0.42, yasmarina: 0.12 };
export function scenery(T) {
  let s = T.N * 131 + 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), wrap = (i) => ((i % T.N) + T.N) % T.N, idx = (m) => wrap(Math.round(m / T.ds));
  const p = (i, lat) => [T.x[i] - T.ty[i] * lat, T.y[i] + T.tx[i] * lat];
  // Grid of road points, so "how far is the nearest road" is quick
  const cell = 60, grid = new Map(), key = (a, b) => a * 4096 + b; for (let i = 0; i < T.N; i += 3) { const k = key(Math.floor(T.x[i] / cell), Math.floor(T.y[i] / cell)); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  const road = (x, z) => { let m = 1e9; const a = Math.floor(x / cell), b = Math.floor(z / cell); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const i of grid.get(key(a + u, b + v)) || []) m = Math.min(m, (T.x[i] - x) ** 2 + (T.y[i] - z) ** 2); return Math.sqrt(m); };
  const stands = [], buildings = [], taken = [];
  const free = (q, gap) => { for (let a = 0; a < 4; a++) { const [x0, z0] = q[a], [x1, z1] = q[(a + 1) % 4]; for (let f = 0; f <= 1; f += 0.125) if (road(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f) < gap) return false; } const c = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2], R = Math.hypot(q[0][0] - c[0], q[0][1] - c[1]); if (taken.some((t) => Math.hypot(t[0] - c[0], t[1] - c[1]) < (t[2] + R) * 0.8)) return false; taken.push([...c, R]); return true; };
  const block = (m, side, len, gap, deep) => { const i = idx(m), w = (side > 0 ? T.wo[i] : T.wl[i]) + gap, c = p(i, side * (w + deep / 2)), t = [T.tx[i], T.ty[i]], n = [-T.ty[i], T.tx[i]]; return [[-len / 2, -deep / 2], [len / 2, -deep / 2], [len / 2, deep / 2], [-len / 2, deep / 2]].map(([u, v]) => [c[0] + t[0] * u + n[0] * v, c[1] + t[1] * u + n[1] * v]); };
  { const a = idx(10), b = idx(242), q = [p(a, 26), p(a, 51), p(b, 52), p(b, 27)]; buildings.push([12, 1, q.flat()]); taken.push([(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2, 90]); }
  for (let m = -30; m < 230; m += 92) { const q = block(m + 46, -1, 86, 6, 17); if (free(q, 20)) stands.push(q.flat()); }
  for (let i = 0, last = -999; i < T.N; i++) { // a stand on the outside of each real corner
    if (Math.abs(T.k[i]) < 1 / 130 || (i - last) * T.ds < 170) continue; last = i; const out = T.k[i] > 0 ? -1 : 1, m = i * T.ds;
    for (const [dm, len] of [[-55, 62], [25, 40]]) { const q = block(m + dm, out, len, 7, 11 + r() * 5); if (r() < 0.8 && free(q, 21)) stands.push(q.flat()); }
  }
  for (let n = 0; n < 60 && buildings.length < 26; n++) { const q = block(r() * T.length, r() < 0.5 ? -1 : 1, 16 + r() * 34, 26 + r() * 60, 9 + r() * 8); if (free(q, 34)) buildings.push([4 + r() * 5, 0, q.flat()]); }
  if (buildings.length < 2) buildings.push([6, 0, [[3000, 3000], [3020, 3000], [3020, 3010], [3000, 3010]].flat()]);
  // Trees gather in woods rather than being sprinkled evenly
  const trees = [], amount = WOODS[T.id] ?? 0.5, want = Math.round(6800 * amount), hum = (x, z) => Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.013 - 0.7) + 0.6 * Math.sin(x * 0.027 - z * 0.019);
  for (let n = 0; n < want * 14 && trees.length < want * 2; n++) { const i = (r() * T.N) | 0, lat = (r() < 0.5 ? -1 : 1) * (27 + r() ** 1.6 * 150), [x, z] = p(i, lat); if (hum(x, z) < 0.5 - amount * 1.5 + r() * 0.5 || road(x, z) < 26 || taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < t[2] * 0.95 + 5)) continue; trees.push(Math.round(x * 10) / 10, Math.round(z * 10) / 10); }
  return { trees, stands, buildings, banking: [] };
}

// Turns material sets from ambientCG and Poly Haven (both CC0) into one small picture each for the cockpit.
// usage: node tools/prepare-cockpit.mjs <folder with NAME/Diffuse.jpg, NAME/nor_gl.jpg and Fingerprints002/Opacity.jpg>      (needs ffmpeg)
// Red and green lean the surface, blue is how light it is around middle grey. The game chooses the colour. All sets get the same contrast.
import { spawnSync } from 'node:child_process';
import { statSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const src = process.argv[2], out = 'public/textures/cab', N = 512;
const ff = (args, input) => { const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 }); if (r.status) throw new Error(String(r.stderr)); return r.stdout; };
const read = (f, cut) => ff(['-i', path.join(src, f + '.jpg'), '-vf', cut ? `crop=${N}:${N}:0:0` : `scale=${N}:${N}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
const spread = (v, want) => { const m = v.reduce((a, b) => a + b) / v.length, s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); return v.map((x) => Math.max(0, Math.min(255, Math.round(128 + ((x - m) / s) * want)))); };
const pick = (px, k) => Float64Array.from({ length: N * N }, (_, i) => px[i * 3 + k]), grey = (px) => Float64Array.from({ length: N * N }, (_, i) => px[i * 3] * 0.3 + px[i * 3 + 1] * 0.55 + px[i * 3 + 2] * 0.15);
// Threads running across catch the light differently from threads running up: that is what draws the diagonals of carbon
const threads = (x, y) => Float64Array.from({ length: N * N }, (_, i) => { let d = 0; for (let k = -6; k <= 6; k += 2) for (let j = -6; j <= 6; j += 2) { const at = ((((i / N) | 0) + k + N) % N) * N + (((i % N) + j + N) % N); d += Math.abs(x[at] - 128) - Math.abs(y[at] - 128); } return d > 0 ? 34 : -34; });
mkdirSync(out, { recursive: true }); let all = 0;
const save = (px, fmt, to, q) => { ff(['-f', 'rawvideo', '-pix_fmt', fmt, '-s', `${N}x${N}`, '-i', '-', '-qmin', '1', '-q:v', String(q), '-pix_fmt', fmt === 'gray' ? 'gray' : 'yuvj444p', `${out}/${to}.jpg`], px); const s = statSync(`${out}/${to}.jpg`).size; all += s; console.log(to, (s / 1024) | 0, 'KB'); };
for (const [name, to, cut] of [['Fabric004', 'carbon', true], ['Rubber004', 'rubber'], ['scuba_suede', 'suede'], ['leather_white', 'leather'], ['stretch_poplin', 'cloth']]) { // a quarter of the carbon holds the whole pattern
  const n = read(name + '/nor_gl', cut), way = cut && threads(pick(n, 0), pick(n, 1)), a = spread(pick(n, 0), 34), b = spread(pick(n, 1), 34), c = spread(grey(read(name + '/Diffuse', cut)), cut ? 14 : 30), o = Buffer.alloc(N * N * 3); for (let i = 0; i < N * N; i++) { o[i * 3] = a[i]; o[i * 3 + 1] = b[i]; o[i * 3 + 2] = way ? Math.max(0, Math.min(255, c[i] + way[i])) : c[i]; }
  save(o, 'rgb24', to, 5); }
save(Buffer.from(pick(read('Fingerprints002/Opacity'), 0)), 'gray', 'smudge', 5);
console.log('cockpit', (all / 1e6).toFixed(2), 'MB');

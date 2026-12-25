// Turns the Poly Haven (CC0) downloads into small files for the game.
// usage: node tools/prepare-textures.mjs <folder with the 2k downloads>      (needs macOS `sips`)
import { readFileSync, writeFileSync, unlinkSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const src = process.argv[2], out = 'public/textures', sips = (...a) => execFileSync('sips', a, { stdio: 'ignore' });
for (const [f, to, size, q] of [['asphalt_02_diff', 'asphalt', 1024, 72], ['asphalt_02_nor_gl', 'asphalt-n', 1024, 78], ['asphalt_02_rough', 'asphalt-r', 512, 70], ['leafy_grass_diff', 'grass', 1024, 72], ['leafy_grass_nor_gl', 'grass-n', 1024, 72], ['leafy_grass_rough', 'grass-r', 512, 70]])
  sips('-Z', String(size), '-s', 'format', 'jpeg', '-s', 'formatOptions', String(q), path.join(src, f + '_2k.jpg'), '--out', `${out}/${to}.jpg`);

// ---- sky: decode Radiance RGBE, find the sun, keep the upper half ----
const b = readFileSync(path.join(src, 'kloofendal_48d_partly_cloudy_puresky_2k.hdr'));
let p = b.indexOf('\n\n') + 2, e = b.indexOf('\n', p);
const [, hs, , ws] = b.toString('latin1', p, e).split(' '), W = +ws, H = +hs; p = e + 1;
const px = new Float32Array(W * H * 3), line = new Uint8Array(W * 4);
for (let y = 0; y < H; y++) {
  if (b[p] !== 2 || b[p + 1] !== 2 || ((b[p + 2] << 8) | b[p + 3]) !== W) throw new Error('unexpected scanline format');
  p += 4;
  for (let c = 0; c < 4; c++) for (let x = 0; x < W;) { let n = b[p++]; if (n > 128) { n -= 128; const v = b[p++]; while (n--) line[c * W + x++] = v; } else while (n--) line[c * W + x++] = b[p++]; }
  for (let x = 0; x < W; x++) { const k = line[3 * W + x] ? 2 ** (line[3 * W + x] - 136) : 0; for (let c = 0; c < 3; c++) px[(y * W + x) * 3 + c] = line[c * W + x] * k; }
}
const lum = (i) => 0.2126 * px[i * 3] + 0.7152 * px[i * 3 + 1] + 0.0722 * px[i * 3 + 2];
let top = 0; for (let i = 0; i < W * H; i++) top = Math.max(top, lum(i));
let sx = 0, sy = 0, sw = 0; for (let i = 0; i < W * H; i++) { const l = lum(i); if (l > top * 0.5) { sx += (i % W) * l; sy += Math.floor(i / W) * l; sw += l; } }
const mean = (y0, y1) => { const s = [0, 0, 0]; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) s[c] += Math.min(px[(y * W + x) * 3 + c], 4); return s.map((v) => +(v / W / (y1 - y0)).toFixed(4)); };
const R = 4, h = H / 2, row = Math.ceil((W * 3) / 4) * 4, bmp = Buffer.alloc(54 + row * h);
bmp.write('BM'); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14); bmp.writeInt32LE(W, 18); bmp.writeInt32LE(h, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
// Stored as sqrt(light / R) so highlights survive in an 8-bit JPEG; the sky shader squares it back.
for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) bmp[54 + (h - 1 - y) * row + x * 3 + (2 - c)] = Math.round(255 * Math.sqrt(Math.min(1, px[(y * W + x) * 3 + c] / R)));
writeFileSync(`${out}/sky.bmp`, bmp); sips('-s', 'format', 'jpeg', '-s', 'formatOptions', '88', `${out}/sky.bmp`, '--out', `${out}/sky.jpg`); unlinkSync(`${out}/sky.bmp`);
const meta = { range: R, sunU: +((sx / sw + 0.5) / W).toFixed(5), sunElev: +(90 - ((sy / sw + 0.5) / H) * 180).toFixed(2), horizon: mean(h - 24, h - 4), upper: mean(0, h) };
writeFileSync(`${out}/sky.json`, JSON.stringify(meta)); console.log(meta, 'peak', top);
let t = 0; for (const f of ['sky', 'asphalt', 'asphalt-n', 'asphalt-r', 'grass', 'grass-n', 'grass-r']) { const s = statSync(`${out}/${f}.jpg`).size; t += s; console.log(f, (s / 1024).toFixed(0) + ' KB'); } console.log('total', (t / 1e6).toFixed(2), 'MB');

// Turns Poly Haven (CC0) photo sets into small files for buildings, stands, trees and the road.
// usage: node tools/prepare-buildings.mjs <folder with NAME-Diffuse.jpg, NAME-nor_gl.jpg, NAME-Rough.jpg>      (needs ffmpeg)
// Colour photos are evened out to the same average, so the game chooses the paint and the photo only adds what is in it.
// The bumps and the shine share one picture: red and green lean the surface, blue is how rough it is.
import { spawnSync } from 'node:child_process';
import { statSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const src = process.argv[2], out = 'public/textures', MEAN = 0.25;
const ff = (args, input) => { const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 }); if (r.status) throw new Error(String(r.stderr)); return r.stdout; };
const read = (f, size) => ff(['-i', path.join(src, f + '.jpg'), '-vf', `scale=${size}:${size}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
const write = (px, size, to, q) => { ff(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${size}x${size}`, '-i', '-', '-qmin', '1', '-q:v', String(q), '-pix_fmt', 'yuvj444p', `${out}/${to}.jpg`], px); return statSync(`${out}/${to}.jpg`).size; };
const lin = Float64Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }), srgb = (c) => Math.max(0, Math.min(255, Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055))));
const mean = (px) => { const m = [0, 0, 0]; for (let i = 0; i < px.length; i++) m[i % 3] += lin[px[i]]; return m.map((v) => v / (px.length / 3)); };
const even = (px, m) => { const o = Buffer.alloc(px.length); for (let i = 0; i < px.length; i++) o[i] = srgb((lin[px[i]] / m[i % 3]) * MEAN); return o; };
const detail = (n, r) => { const o = Buffer.from(n); for (let i = 2; i < o.length; i += 3) o[i] = r[i]; return o; };
mkdirSync(`${out}/clad`, { recursive: true }); let big = 0, small = 0;
for (const [name, to] of [['concrete_wall_008', 'concrete'], ['white_plaster_02', 'plaster'], ['corrugated_iron_02', 'metal'], ['painted_plaster_wall', 'paint'], ['clay_roof_tiles_02', 'tiles'], ['bark_brown_02', 'bark']]) {
  const c = read(name + '-Diffuse', 1024), m = mean(c), a = write(even(c, m), 1024, `clad/${to}`, 3), b = write(even(read(name + '-Diffuse', 512), m), 512, `clad/${to}-s`, 3), d = write(detail(read(name + '-nor_gl', 512), read(name + '-Rough', 512)), 512, `clad/${to}-d`, 1);
  big += a + d; small += b + d; console.log(to, 'colour', m.map((v) => v.toFixed(3)).join(' '), `${(a / 1024) | 0} + ${(d / 1024) | 0} KB, phones ${(b / 1024) | 0} + ${(d / 1024) | 0} KB`);
}
console.log('buildings', (big / 1e6).toFixed(2), 'MB, phones', (small / 1e6).toFixed(2), 'MB');
// The road keeps its three pictures and their names, with tiny copies for the first seconds
for (const [part, to, size, tiny, q] of [['Diffuse', 'asphalt', 1024, 256, 3], ['nor_gl', 'asphalt-n', 1024, 256, 2], ['Rough', 'asphalt-r', 512, 128, 3]]) { const f = 'asphalt_track-' + part, c = read(f, size), m = part === 'Diffuse' && mean(c), k = (px) => (m ? even(px, m) : px); console.log(to, (write(k(c), size, to, q) / 1024) | 0, 'KB, first', (write(k(read(f, tiny)), tiny, 'small/' + to, q) / 1024) | 0, 'KB'); }

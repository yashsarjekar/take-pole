import { newCar, step } from '../shared/sim.js';
import { TRACK as T } from '../shared/track.js';
// Simple hand-written driver; higher grip = faster lap.
export function lap(grip = 16, maxV = 90) {
  const c = newCar(), out = [];
  while (!c.done && c.tick < 8000) {
    const k = (c.idx + Math.round(Math.max(12, c.vx * 0.4) / T.ds)) % T.N, dx = T.x[k] - c.x, dy = T.y[k] - c.y;
    const e = (c.hx * dy - c.hy * dx) / Math.sqrt(dx * dx + dy * dy);
    let km = 0;
    for (let q = 0; q < c.vx * 1.6; q += 4) km = Math.max(km, Math.abs(T.k[(c.idx + Math.round(q / T.ds)) % T.N]));
    const st = Math.round(Math.max(-1, Math.min(1, e * 2)) * 127), pe = c.vx < Math.min(maxV, Math.sqrt(grip / Math.max(km, 1e-4))) ? 127 : -90;
    step(c, st, pe, 0);
    out.push(st & 255, pe & 255, 0);
  }
  return Buffer.from(out);
}
// A tiny made-up JPEG, with optional extra blocks
export const seg = (m, body) => { const h = Buffer.alloc(4); h[0] = 0xff; h[1] = m; h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]); };
export const jpg = (w = 240, h = 320, extra = [], tail = Buffer.alloc(0)) => { const s = Buffer.alloc(15); s[0] = 8; s.writeUInt16BE(h, 1); s.writeUInt16BE(w, 3); s[5] = 3; return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0aaaaaaaaa')), ...extra, seg(0xdb, Buffer.alloc(65, 1)), seg(0xc0, s), seg(0xda, Buffer.alloc(10, 1)), Buffer.alloc(60, 7), Buffer.from([0xff, 0xd9]), tail]).toString('base64'); };

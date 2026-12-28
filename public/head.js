// A real 3D head from one photo. An AI model (MediaPipe Face Landmarker) finds 468 points on the face, here in the browser;
// they become the front of the head, the photo becomes its skin, and the rest of the skull is grown around it.
import * as THREE from 'three';
import { POINTS, TRIS } from './facemesh.js';
import { measureHair, readHair, growHair, hairMesh } from './hair.js';
const N = 468, W = 360, H = 480, MAGIC = 'TP3D', TAIL = 4 + N * 10, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), REF = Float64Array.from(POINTS, (v) => v / 1000);
// The edge of the face, as a loop of points, and how many steps each point is from it
const RIM = (() => { const all = new Set(); for (let i = 0; i < TRIS.length; i += 3) for (let k = 0; k < 3; k++) all.add(TRIS[i + k] + '_' + TRIS[i + (k + 1) % 3]); const next = new Map(); for (const s of all) { const [a, b] = s.split('_').map(Number); if (!all.has(b + '_' + a)) next.set(a, b); } const o = []; let c = 10; do { o.push(c); c = next.get(c); } while (c !== 10 && o.length < 60); return o; })();
const DEPTH = (() => { const d = new Int8Array(N).fill(9); RIM.forEach((i) => (d[i] = 0)); for (let r = 0; r < 4; r++) for (let i = 0; i < TRIS.length; i += 3) { const t = [TRIS[i], TRIS[i + 1], TRIS[i + 2]], m = Math.min(...t.map((q) => d[q])); for (const q of t) if (d[q] > m + 1) d[q] = m + 1; } return d; })();

let model = null;
const load = () => (model ||= (async () => { const { FaceLandmarker } = await import('/face/vision_bundle.mjs'); return FaceLandmarker.createFromOptions({ wasmLoaderPath: '/face/wasm/vision_wasm_internal.js', wasmBinaryPath: '/face/wasm/vision_wasm_internal.wasm' }, { baseOptions: { modelAssetPath: '/ai/face_landmarker.task', delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 2 }); })().catch((e) => { model = null; throw e; }));

// Turns, moves and scales the measured points onto the standard face, so a tilted or turned head comes out looking straight ahead (Horn's method)
export function align(p) {
  const a = [0, 0, 0], b = [0, 0, 0]; for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { a[k] += p[i * 3 + k] / N; b[k] += REF[i * 3 + k] / N; }
  const S = Array.from({ length: 3 }, () => [0, 0, 0]); let pp = 0, rr = 0; for (let i = 0; i < N; i++) { const u = [0, 1, 2].map((k) => p[i * 3 + k] - a[k]), v = [0, 1, 2].map((k) => REF[i * 3 + k] - b[k]); for (let j = 0; j < 3; j++) { pp += u[j] ** 2; rr += v[j] ** 2; for (let k = 0; k < 3; k++) S[j][k] += u[j] * v[k]; } }
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S, M = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]], sh = Math.sqrt(pp * rr) + 1e-9;
  let q = [1, 0.01, 0.01, 0.01]; for (let n = 0; n < 200; n++) { const r = M.map((m, i) => m.reduce((t, v, k) => t + v * q[k], sh * q[i])), l = Math.hypot(...r); q = r.map((v) => v / l); }
  const [w, x, y, z] = q, R = [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]], s = Math.sqrt(rr / pp), out = new Float64Array(N * 3);
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = b[k] + s * (R[k][0] * (p[i * 3] - a[0]) + R[k][1] * (p[i * 3 + 1] - a[1]) + R[k][2] * (p[i * 3 + 2] - a[2]));
  return { points: out, turned: (Math.acos(clamp(R[2][2], -1, 1)) * 180) / Math.PI };
}
const average = (d, w, h, spots) => { const c = [0, 0, 0]; let n = 0; for (const [u, v, r] of spots) for (let y = Math.round(v * h - r); y <= v * h + r; y++) for (let x = Math.round(u * w - r); x <= u * w + r; x++) { if (x < 0 || y < 0 || x >= w || y >= h) continue; const i = (y * w + x) * 4; for (let k = 0; k < 3; k++) c[k] += d[i + k]; n++; } return c.map((v) => v / Math.max(1, n)); };

// photo: a canvas. Gives { data, preview, skin, hair } where skin and hair are colours seen in the photo, or throws a message for the player
export async function measure(photo) {
  let ai; try { ai = await load(); } catch (e) { console.error(e); throw new Error('The face finder could not start. Check your connection and try again.'); }
  const all = ai.detect(photo).faceLandmarks || []; if (!all.length) throw new Error('No face found. Use a clear photo with your whole face, looking at the camera.');
  if (all.length > 1) throw new Error('There is more than one face. Use a photo with only you in it.');
  const m = all[0], PW = photo.width, PH = photo.height, p = new Float64Array(N * 3); for (let i = 0; i < N; i++) { p[i * 3] = m[i].x * PW; p[i * 3 + 1] = -m[i].y * PH; p[i * 3 + 2] = -m[i].z * PW; }
  const at = (i) => [m[i].x * PW, m[i].y * PH], [ex, ey] = at(33), [fx, fy] = at(263), tall = Math.hypot(at(10)[0] - at(152)[0], at(10)[1] - at(152)[1]); if (tall < 90) throw new Error('Your face is too small in this photo. Use a closer one.');
  const { points, turned } = align(p), yaw = Math.abs(Math.hypot(at(1)[0] - at(234)[0], at(1)[1] - at(234)[1]) / Math.hypot(at(1)[0] - at(454)[0], at(1)[1] - at(454)[1])); if (yaw > 3 || yaw < 1 / 3) throw new Error('Your head is turned too far. Look straight at the camera.');
  // An upright portrait around the face; the points remember where they fall on it
  const roll = Math.atan2(fy - ey, fx - ex), k = (H * 0.6) / tall, cx = (at(10)[0] + at(152)[0]) / 2, cy = (at(10)[1] + at(152)[1]) / 2, c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#8a8d92'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; const place = (g, x = 0, y = 0) => { g.translate(x + W / 2, y + H * 0.54); g.rotate(-roll); g.scale(k, k); g.drawImage(photo, -cx, -cy); g.setTransform(1, 0, 0, 1, 0, 0); }; place(g);
  const uv = new Float64Array(N * 2), co = Math.cos(-roll) * k, si = Math.sin(-roll) * k; for (let i = 0; i < N; i++) { const [x, y] = at(i), dx = x - cx, dy = y - cy; uv[i * 2] = (W / 2 + dx * co - dy * si) / W; uv[i * 2 + 1] = (H * 0.54 + dx * si + dy * co) / H; }
  const d = g.getImageData(0, 0, W, H).data, skin = average(d, W, H, [50, 280].map((i) => [uv[i * 2], uv[i * 2 + 1], 5])), far = (a, b) => Math.hypot(...a.map((v, k) => v - b[k])), wall = average(d, W, H, [[0.06, 0.06, 8], [0.94, 0.06, 8]]);
  // Hair colour: go up from the forehead until it stops looking like skin. If that is already the wall behind, there is no hair to copy
  let hair = null; for (let v = uv[21]; v > 0.03 && !hair; v -= 0.008) { const q = average(d, W, H, [-0.04, 0, 0.04].map((o) => [uv[20] + o, v, 3])); if (far(q, skin) > 75) { const h = average(d, W, H, [-0.04, 0, 0.04].map((o) => [uv[20] + o, v - 0.03, 4])); if (far(h, wall) < 40) break; hair = h; } }
  // The hairstyle itself. Without it the driver simply keeps one of the ready-made styles
  let style = null, tried = true; try { const cr = Math.cos(roll) / k, sr = Math.sin(roll) / k; style = await measureHair(place, (u, v) => { const x = u * W - W / 2, y = (v - 0.54) * H, X = cx + x * cr - y * sr, Y = cy + x * sr + y * cr; return X >= 0 && Y >= 0 && X < PW && Y < PH; }); } catch (e) { console.error(e); tried = false; } if (style) hair = style.colour; else if (tried) hair = null;
  const tail = new DataView(new ArrayBuffer(TAIL)); [...MAGIC].forEach((ch, i) => tail.setUint8(i, ch.charCodeAt(0))); points.forEach((v, i) => tail.setInt16(4 + i * 2, clamp(Math.round(v * 1000), -32767, 32767), true)); uv.forEach((v, i) => tail.setUint16(4 + N * 6 + i * 2, clamp(Math.round(v * 65535), 0, 65535), true));
  let q = 0.88, jpg; do { jpg = atob(c.toDataURL('image/jpeg', q).split(',')[1]); q -= 0.08; } while (jpg.length > 58000 && q > 0.3);
  return { data: 'data:image/jpeg;base64,' + btoa(jpg + String.fromCharCode(...(style?.bytes || [])) + String.fromCharCode(...new Uint8Array(tail.buffer))), portrait: c, spots: m, skin, hair, style: !!style, turned };
}

// ---------- picture + points → head ----------
const S = 0.0105, MID = [-0.006, 0.004]; // centimetres to metres, and the old skull's centre
export function readShape(bytes) { const o = bytes.length - TAIL; if (o < 100 || String.fromCharCode(...bytes.subarray(o, o + 4)) !== MAGIC) return null; const v = new DataView(bytes.buffer, bytes.byteOffset + o, TAIL), p = new Float64Array(N * 3), uv = new Float32Array(N * 2); for (let i = 0; i < p.length; i++) p[i] = clamp(v.getInt16(4 + i * 2, true) / 1000, -14, 14) * 0.9 + REF[i] * 0.1; for (let i = 0; i < uv.length; i++) uv[i] = v.getUint16(4 + N * 6 + i * 2, true) / 65535; return { p, uv, hair: readHair(bytes, o) }; }
export function growHead({ p, uv }, wrong = () => false) {
  const at = (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], eyes = (at(33)[1] + at(263)[1]) / 2, eyeZ = (at(33)[2] + at(263)[2]) / 2, half = clamp((at(454)[0] - at(234)[0]) / 2, 5.5, 9.5), brow = at(151)[2];
  const C = [(at(454)[0] + at(234)[0]) / 2, eyes + 2.3, brow - 9.6], a = half * 1.04, up = Math.max(8.6, (at(10)[1] - C[1]) * 1.45), down = 7.4, back = 9.9, K = 16, pos = [...p], tuv = [...uv], blend = Array.from(DEPTH, (d, i) => (d < 5 && wrong(i) ? 0 : [0, 0.55, 0.92, 1][Math.min(3, d)])), idx = [...TRIS], n = RIM.length;
  let last = RIM; for (let r = 1; r <= K; r++) { const t = r / K, ring = []; for (let j = 0; j < n; j++) { if (r === K && j) { ring.push(ring[0]); continue; } const o = at(RIM[j]), d = o.map((v, k) => v - C[k]), l = Math.hypot(...d), th0 = Math.acos(d[2] / l), ph = Math.atan2(d[1], d[0]), th = th0 + (Math.PI - th0) * t, u = [Math.cos(ph) * Math.sin(th), Math.sin(ph) * Math.sin(th), Math.cos(th)], e = 1 / Math.hypot(u[0] / a, u[1] / (u[1] > 0 ? up : down), u[2] / back), f = Math.min(1, t * 2.4), m = l + (e - l) * f * f * (3 - 2 * f); ring.push(pos.length / 3); pos.push(...u.map((v, k) => C[k] + v * m)); tuv.push(uv[RIM[j] * 2], uv[RIM[j] * 2 + 1]); blend.push(0); }
    for (let j = 0; j < n; j++) { const q = (j + 1) % n; idx.push(last[q], last[j], ring[j]); if (r < K) idx.push(last[q], ring[j], ring[q]); } last = ring; }
  const x = (z) => (z - eyeZ) * S + 0.079, y = (v) => (v - eyes) * S + 0.016, out = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) { out[i] = x(pos[i + 2]); out[i + 1] = y(pos[i + 1]); out[i + 2] = -pos[i] * S; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tuv.map((v, i) => (i % 2 ? 1 - v : v)), 2)); g.setAttribute('real', new THREE.Float32BufferAttribute(blend, 1)); g.setIndex(idx); g.computeVertexNormals();
  // How far the forehead stands out from the plain skull shape: hair has to clear it
  let bulge = 1; for (let i = 0; i < N; i++) if (DEPTH[i] < 3 && p[i * 3 + 1] > eyes + 3.4) bulge = Math.max(bulge, Math.hypot((p[i * 3] - C[0]) / a, (p[i * 3 + 1] - C[1]) / up, (p[i * 3 + 2] - C[2]) / back)); bulge = Math.min(1.14, bulge);
  const ear = (i) => [x(at(i)[2] - 1.5), y((at(i)[1] + eyes) / 2 - 0.4), -at(i)[0] * S];
  const rim = RIM.map((i) => { const d = at(i).map((v, k) => v - C[k]), l = Math.hypot(...d); return [Math.atan2(d[1], d[0]), Math.acos(d[2] / l), l]; }).sort((q, r) => q[0] - r[0]);
  // How far the grown skull is from its centre in a direction, or 0 where the face itself is: hair must stay outside it
  const skull = (x, y, z) => { const ph = Math.atan2(y, x), th = Math.acos(clamp(z, -1, 1)); let i = rim.findIndex((q) => q[0] > ph); if (i < 0) i = 0; const B = rim[i], A = rim[(i + n - 1) % n], span = (B[0] - A[0] + Math.PI * 2) % (Math.PI * 2) || 1, k = ((ph - A[0] + Math.PI * 2) % (Math.PI * 2)) / span, th0 = A[1] + (B[1] - A[1]) * k, l = A[2] + (B[2] - A[2]) * k, t = (th - th0) / (Math.PI - th0); if (t < -0.05) return 0; const e = 1 / Math.hypot(x / a, y / (y > 0 ? up : down), z / back), f = clamp(t * 2.4, 0, 1); return l + (e - l) * f * f * (3 - 2 * f); };
  const frame = { C, a, up, down, back, eyes, skull }, put = (q, i, o) => { o[i] = x(q[i + 2]); o[i + 1] = y(q[i + 1]); o[i + 2] = -q[i] * S; };
  return { frame, put, geo: g, ears: [ear(454), ear(234)], cap: { at: [x(C[2]), y(C[1]), -C[0] * S], r: [back * S * bulge, up * S, a * S * bulge], old: [MID[0], MID[1], 0], oldR: [0.1, 0.128, 0.084] } };
}
const ready = new Map();
// Everything needed to put this face on a driver; null for the older flat pictures
export function headFrom(src) {
  if (ready.has(src)) return ready.get(src); if (ready.size > 30) ready.delete(ready.keys().next().value);
  const job = (async () => {
    const r = await fetch(src); if (!r.ok) throw new Error('no face'); const bytes = new Uint8Array(await r.arrayBuffer()), shape = readShape(bytes); if (!shape) return null;
    const img = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })), c = canvas(img.width, img.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); img.close(); const { uv } = shape, px = g.getImageData(0, 0, c.width, c.height).data, look = (l, r) => average(px, c.width, c.height, l.map((i) => [uv[i * 2], uv[i * 2 + 1], r])), skin = look([50, 280, 151], 5), [sr, sg, sb] = skin, sum = sr + sg + sb + 1;
    // Near the edge the photo may show the wall, an ear or a collar instead of skin. Skin in shade keeps its hue, so compare hue rather than brightness
    const wrong = (i) => { const q = look([i], 4), n = q[0] + q[1] + q[2] + 1; return n > 90 && Math.hypot(q[0] / n - sr / sum, q[1] / n - sg / sum) > 0.05; };
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const head = growHead(shape, wrong), style = shape.hair && growHair(shape.hair, shape, head.frame); return { ...head, p: shape.p, map, hair: style && { colour: shape.hair.tones[1].reduce((t, v) => t * 256 + v, 0), mesh: (tint) => hairMesh(style, head.put, map, tint) }, skin: (Math.round(sr) << 16) | (Math.round(sg) << 8) | Math.round(sb) };
  })(); ready.set(src, job); job.catch(() => ready.delete(src)); return job;
}
// The photo in the middle of the face, melting into plain skin towards the edge
export function faceMaterial(map, skin) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.55 }), c = (m.userData.skin = new THREE.Color(skin)); m.onBeforeCompile = (s) => { s.uniforms.skinC = { value: c }; s.vertexShader = 'attribute float real; varying float vReal;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvReal = real;'); s.fragmentShader = 'uniform vec3 skinC; varying float vReal;\n' + s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb = mix(skinC, texture2D(map, vMapUv).rgb, smoothstep(0., 1., vReal));'); }; m.customProgramCacheKey = () => 'photo-face'; return m;
}

import * as THREE from 'three';
import { sharp } from './fx.js';
import { TEAMS, logo, mark } from './brands.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Lofts a smooth body through superellipse cross-sections: [x, y, z, halfWidth, halfHeight, squareness]
let SEG = 32, SMOOTH = 5; // lowered while building the simple version seen from far away
export function loft(raw, N = SEG) {
  // Smooth the sections lengthwise so panels curve instead of kinking
  const sec = []; if (raw.length < 3) sec.push(...raw); else { const R = raw.map((q) => [...q, ...(q.length < 6 ? [2.4] : [])]); for (let i = 0; i < R.length - 1; i++) { const [a, b, c, d] = [R[Math.max(0, i - 1)], R[i], R[i + 1], R[Math.min(R.length - 1, i + 2)]]; for (let k = 0; k < SMOOTH; k++) { const t = k / SMOOTH; sec.push(b.map((v, j) => (j === 0 || j === 2 ? v + (c[j] - v) * t : 0.5 * (2 * v + (c[j] - a[j]) * t + (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * t * t + (3 * v - a[j] - 3 * c[j] + d[j]) * t * t * t)))); } } sec.push(R.at(-1)); }
  const pos = [], idx = [];
  for (const [x, y, z, w, h, p = 2.4] of sec) for (let j = 0; j < N; j++) { const a = (j / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(x, y + Math.sign(s) * Math.abs(s) ** (2 / p) * h, z + Math.sign(c) * Math.abs(c) ** (2 / p) * w); }
  for (let i = 0; i < sec.length - 1; i++) for (let j = 0; j < N; j++) { const a = i * N + j, b = i * N + ((j + 1) % N), c = a + N, d = b + N; idx.push(a, b, c, b, d, c); }
  for (const [r, f] of [[0, 1], [sec.length - 1, 0]]) { const o = pos.length / 3, S = sec[r]; pos.push(S[0], S[1], S[2]); for (let j = 0; j < N; j++) { const a = r * N + j, b = r * N + ((j + 1) % N); f ? idx.push(o, b, a) : idx.push(o, a, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const strip = (g) => { const h = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(h.attributes)) if (k !== 'position' && k !== 'normal') h.deleteAttribute(k); return h; };
export const join = (l) => mergeGeometries(l.map(strip));
export const box = (w, h, d, x, y, z, ry = 0, rz = 0, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);
export const rod = (a, b, r = 0.016) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); return g.translate(...A.add(B).multiplyScalar(0.5).toArray()); };
// Curved wing element
function foil(span, chord, camber, x, y, sweep = 0, rise = 0) {
  const g = new THREE.BoxGeometry(chord, 0.022, span, 8, 1, 24), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / chord, z = p.getZ(i) / (span / 2), a = Math.abs(z); p.setXYZ(i, p.getX(i) + x - sweep * a * a, p.getY(i) * (1 - u * u * 2.6) + y + camber * (u - 0.5) * (u - 0.5) * chord * 2.2 + rise * a * a, p.getZ(i)); }
  g.computeVertexNormals(); return g;
}
// Paint job. Colours are worked out from where each point sits on the car, so they flow across panels without seams;
// logos are printed on from the side and from above, so they bend with the bodywork.
const SPAN = 5.7, SIDE_H = 1.14, TOP_W = 2;
const css = (c) => '#' + c.toString(16).padStart(6, '0');
export function liveryPrints(cv, team, detail) {
  const [a, b, c, d, e] = team.backers, ink = css(team.trio[2]), W = 2560 * detail, H = 1024 * detail, TW = 2048 * detail, k = W / SPAN;
  const side = cv(W, H, (g) => {
    for (const s of [1, -1]) { // upper half: driver's right side, lower half: left side, so words read forwards on both
      const at = (x, y, f) => { g.save(); g.translate((x * s + SPAN / 2) * k, (s > 0 ? 0 : H / 2) + (1 - y / SIDE_H) * (H / 2)); g.scale(k, k); f(); g.restore(); };
      at(-0.27, 0.415, () => logo(g, a, 0, 0, 0.98, 0.17, { ink }));
      at(1.33, 0.44, () => logo(g, b, 0, 0, 0.66, 0.085, { ink }));
      at(-0.98, 0.765, () => logo(g, c, 0, 0, 0.6, 0.105, { ink }));
      at(-2.48, 0.86, () => logo(g, d, 0, 0, 0.46, 0.2, { ink, stack: true })); at(-2.48, 0.62, () => logo(g, e, 0, 0, 0.4, 0.075, { ink }));
      at(2.36, 0.165, () => logo(g, d, 0, 0, 0.4, 0.075, { ink }));
      if (team.num) at(-1.62, 0.79, () => { g.fillStyle = ink; g.scale(0.0021, 0.0021); g.font = 'italic 900 100px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(team.num, 0, 0); });
    }
  });
  const top = cv(TW, Math.round((TW / SPAN) * TOP_W), (g) => {
    const q = TW / SPAN, at = (x, z, r, f) => { g.save(); g.translate((x + SPAN / 2) * q, (z + TOP_W / 2) * q); g.rotate(r); g.scale(q, q); f(); g.restore(); };
    at(1.94, 0, -Math.PI / 2, () => { g.fillStyle = ink; g.font = 'italic 900 100px Arial, sans-serif'; g.scale(0.0024, 0.0024); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(team.num || '1', -3, 4, 74); }); // reads from the front
    at(1.45, 0, -Math.PI / 2, () => mark(g, team.id, 0, 0, 0.17, ink));
    for (const s of [1, -1]) at(-0.36, s * 0.585, Math.PI / 2, () => logo(g, b, 0, 0, 0.3, 0.2, { ink, stack: true })); // reads from behind
  });
  for (const t of [side, top]) { t.premultiplyAlpha = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  return { side, top };
}
// paint: 0 blade, 1 split, 2 stripes, 3 fade. parts: the geometry says which bits are in the pinstripe colour.
export function livery(mat, trio, prints, paint = 0, parts = false) {
  const old = mat.onBeforeCompile, col = trio.map((c) => new THREE.Color(c));
  mat.onBeforeCompile = (sh, r) => {
    old?.call(mat, sh, r); Object.assign(sh.uniforms, { lvA: { value: col[0] }, lvB: { value: col[1] }, lvC: { value: col[2] }, lvS: { value: prints?.side || null }, lvT: { value: prints?.top || null } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar, vCarN;' + (parts ? '\nattribute float part; varying float vPart;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position; vCarN = normal;' + (parts ? ' vPart = part;' : ''));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vCar, vCarN; ${parts ? 'varying float vPart;' : ''} uniform vec3 lvA, lvB, lvC; uniform sampler2D lvS, lvT;
vec3 paintJob(){
  vec3 p = vCar, n = normalize(vCarN); float az = abs(p.z);
  // How far this point is inside the second colour, in metres: a blade that climbs towards the tail, and the nose tip
  float blade = .255 + .92 * pow(clamp((-.3 - p.x) / 1.95, 0., 1.), 1.55) + .05 * smoothstep(.4, 2.2, p.x) - p.y;
  float e = max(blade * .86, (p.x - 2.2 + az * .9) * .74), w = max(fwidth(e), .0008);
  ${['', 'e = .43 + .1 * p.x - p.y + .06 * sin(p.x * 1.7);', 'e = max(.05 - abs(az - .105), .045 - abs(p.y - .33 - .03 * p.x)); if (abs(n.y) > .6) e = .05 - abs(az - .105);', 'e = (-p.x - .2 + (.5 - p.y) * .9) * .5;'][paint]}
  ${paint ? 'w = max(fwidth(e), .0008);' : ''}
  vec3 c = mix(lvA * mix(.62, 1., smoothstep(.2, .75, p.y)), lvB, ${paint === 3 ? 'smoothstep(-.55, .6, e)' : 'smoothstep(-w, w, e)'});
  ${paint === 3 ? '' : 'c = mix(c, lvC, smoothstep(-w, w, .011 - abs(e + .034)));'}
  ${prints ? `vec4 s = vec4(0.);
  if (abs(n.y) < .74) { float r = step(0., p.z); if (abs(n.z) > .35) s = texture2D(lvS, vec2((p.x * (r * 2. - 1.) + ${(SPAN / 2).toFixed(3)}) / ${SPAN.toFixed(3)}, clamp(p.y / ${SIDE_H.toFixed(3)}, .004, .996) * .5 + r * .5)); }
  else if (n.y > 0.) s = texture2D(lvT, vec2((p.x + ${(SPAN / 2).toFixed(3)}) / ${SPAN.toFixed(3)}, .5 - p.z / ${TOP_W.toFixed(3)}));
  c = c * (1. - s.a) + s.rgb;` : ''}
  ${parts ? 'c = mix(c, lvC, step(.5, vPart));' : ''}
  return c; }`).replace('#include <color_fragment>', 'diffuseColor.rgb = paintJob();\n#include <color_fragment>');
  };
  mat.prints = prints ? [prints.side, prints.top] : []; mat.customProgramCacheKey = () => 'livery' + !!prints + paint + parts; return mat;
}
const mirror = (f) => [f(1), f(-1)];

// Shine of the paint: gloss, matte, metallic
export const GLOSS = [{ roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.3 }, { roughness: 0.72, metalness: 0.1, clearcoat: 0, clearcoatRoughness: 0.5, envMapIntensity: 0.9 }, { roughness: 0.26, metalness: 0.85, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.7 }];
const hexOf = (c) => '#' + c.toString(16).padStart(6, '0');
// Helmet design, wrapped round a ball: the middle of the picture faces forwards
export function helmetArt(g, W, H, kind, [a, b, c]) {
  g.fillStyle = hexOf(a); g.fillRect(0, 0, W, H); const at = (f, y, w, h, col) => { g.fillStyle = hexOf(col); g.fillRect(f * W, y * H, w * W, h * H); };
  if (kind === 0) { at(0, 0.5, 1, 0.16, b); at(0, 0.49, 1, 0.015, c); at(0, 0.655, 1, 0.015, c); at(0, 0, 1, 0.12, b); }
  if (kind === 1) { at(0, 0, 0.5, 1, b); at(0.49, 0, 0.02, 1, c); at(0, 0, 0.012, 1, c); at(0.988, 0, 0.012, 1, c); }
  if (kind === 2) { for (const x of [0, 0.25, 0.5, 0.75]) { at(x + 0.09, 0, 0.07, 1, b); at(x + 0.075, 0, 0.008, 1, c); at(x + 0.167, 0, 0.008, 1, c); } }
  if (kind === 3) { for (const [col, k] of [[c, 1.12], [b, 1]]) { g.fillStyle = hexOf(col); g.beginPath(); g.moveTo(0, H); for (let i = 0; i <= 48; i++) { const u = i / 48; g.lineTo(u * W, H * (0.78 - (i % 4 === 2 ? 0.42 : i % 2 ? 0.2 : 0.02) * k * (0.65 + 0.35 * Math.cos((u - 0.0) * 12.566)))); } g.lineTo(W, H); g.fill(); } }
  if (kind === 4) at(0, 0.62, 1, 0.012, c);
}
const helmets = new Map();
export function helmetTex(kind, cols) { const key = kind + ':' + cols; let t = helmets.get(key); if (!t) { const c = document.createElement('canvas'); c.width = 512; c.height = 256; helmetArt(c.getContext('2d'), 512, 256, kind, cols); t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.shared = true; helmets.set(key, t); } return t; }
// Painted marks on the side of one tyre compound: the maker's name twice, joined by a thin band, all in the compound's colour
const walls = new Map(), WIDE = 0.36, PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export function sidewall(col) { let t = walls.get(col); if (!t) { const S = PHONE ? 512 : 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.scale(S / 1024, S / 1024); g.translate(512, 512); g.fillStyle = g.strokeStyle = hexOf(col); g.textAlign = 'center';
  g.lineWidth = 17; for (const o of [0, Math.PI]) { g.beginPath(); g.arc(0, 0, 440, o - Math.PI / 2 + 0.52, o + Math.PI / 2 - 0.52); g.stroke(); }
  g.font = '900 italic 58px Arial, sans-serif'; for (const o of [0, Math.PI]) [...'TAVROSK'].forEach((ch, i) => { g.save(); g.rotate(o + (i - 3) * 0.118); g.fillText(ch, 0, -420); g.restore(); });
  g.fillStyle = '#a9a9a6'; g.font = '700 21px Arial, sans-serif'; for (const o of [Math.PI / 2, -Math.PI / 2]) [...'RACING ONLY · 18 INCH'].forEach((ch, i) => { g.save(); g.rotate(o + (i - 10) * 0.043); g.fillText(ch, 0, -386); g.restore(); });
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.shared = true; walls.set(col, t); } return t; }
// The rubber, shared by every tyre: colour, relief and shine. Across: once round half the tyre. Up: inner side, tread, outer side, and a plain strip
// at the top (v above 0.97) for parts of a wheel that are not rubber. SIDE is where the side ends and the tread begins.
const SIDE = 0.27, FILL = 0.96; let rubber = null;
export function rubberMaps() {
  if (rubber) return rubber; const W = PHONE ? 512 : 1024, H = W / 2, hgt = new Float32Array(W * H), col = new Uint8ClampedArray(W * H * 4), nor = new Uint8ClampedArray(W * H * 4), rou = new Uint8ClampedArray(W * H * 4); let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, k = W / 1024;
  const line = Float32Array.from({ length: H }, () => rnd()), grain = Float32Array.from({ length: 64 }, () => rnd() * 6.28), low = (x, y) => Math.sin(x * 6.2832 * 3 + y * 9) * 0.5 + Math.sin(x * 6.2832 * 7 - y * 23) * 0.3 + Math.sin(x * 6.2832 * 2 + y * 41) * 0.2;
  const blobs = new Float32Array(W * H); for (let n = 0; n < 900; n++) { const edge = rnd() < 0.7, v = edge ? (rnd() < 0.5 ? SIDE + rnd() * 0.05 : 1 - SIDE - rnd() * 0.05) : SIDE + rnd() * (1 - 2 * SIDE), x0 = rnd() * W, y0 = v * FILL * H, r = (1 + rnd() * 2.4) * k, l = 1 + rnd() * 2.5, R = Math.ceil(r * l); for (let y = -Math.ceil(r); y <= r; y++) for (let x = -R; x <= R; x++) { const d = Math.hypot(x / l, y) / r; if (d < 1) { const i = (Math.round(y0 + y) * W) + ((Math.round(x0 + x) + W) % W); if (i >= 0 && i < W * H) blobs[i] = Math.max(blobs[i], 1 - d * d); } } } // bits of rubber picked up from the road
  for (let y = 0; y < H; y++) { const v = y / H / FILL, e = Math.min(v, 1 - v), t = Math.min(1, Math.max(0, (e - SIDE + 0.03) / 0.06)), w = v * 40; for (let x = 0; x < W; x++) { const i = y * W + x, j = i * 4, u = x / W, n = rnd();
    if (v > 1) { col[j] = col[j + 1] = col[j + 2] = 255; hgt[i] = 0; rou[j + 1] = 150; } else {
      const L = low(u, v), rip = Math.sin(v * 420 + Math.sin(u * 6.2832 * 9 + grain[w | 0] * 0.25) * 2.2 + L * 2), tear = Math.max(0, Math.sin(u * 6.2832 * 61 + Math.sin(v * 70) * 1.6 + grain[(w * 1.6 | 0) % 64]) - 0.35);
      const tread = 0.5 + line[y] * 0.28 + rip * 0.1 + tear * 0.42 + n * 0.25 + blobs[i] * 1.6, s = e / SIDE, rib = (Math.abs(s - 0.16) < 0.018 || Math.abs(s - 0.235) < 0.018 || Math.abs(s - 0.9) < 0.02 ? 0.9 : 0) + (s > 0.93 && s < 1 ? 0.35 * (Math.sin(u * 6.2832 * 90) > 0 ? 1 : 0) : 0), side = 0.5 + rib + n * 0.07;
      hgt[i] = side + (tread - side) * t; const lt = 60 + line[y] * 9 + L * 5 + tear * 7 + n * 8 - blobs[i] * 22, ls = 41 + L * 2 + n * 4 + rib * 5, l = ls + (lt - ls) * t; col[j] = l * 1.015; col[j + 1] = l; col[j + 2] = l * 0.985; rou[j + 1] = 158 + (218 - 158) * t + (n - 0.5) * 16 - blobs[i] * 45 * t; } col[j + 3] = rou[j + 3] = 255; } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, j = i * 4, dx = hgt[y * W + ((x + 1) % W)] - hgt[y * W + ((x + W - 1) % W)], dy = hgt[Math.min(H - 1, y + 1) * W + x] - hgt[Math.max(0, y - 1) * W + x], f = y / H > FILL - 0.004 ? 0 : 0.38, a = -dx * f, b = -dy * f, l = 1 / Math.hypot(a, b, 1); nor[j] = (a * l * 0.5 + 0.5) * 255; nor[j + 1] = (b * l * 0.5 + 0.5) * 255; nor[j + 2] = (l * 0.5 + 0.5) * 255; nor[j + 3] = 255; }
  const tex = (d, srgb) => { const t = new THREE.DataTexture(new Uint8Array(d.buffer), W, H); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true; t.needsUpdate = true; return t; };
  return (rubber = { map: tex(col, true), normalMap: tex(nor), roughnessMap: tex(rou) });
}
export const WHEELS = [[1.75, 0.84, 0.31], [1.75, -0.84, 0.31], [-1.6, 0.82, 0.39], [-1.6, -0.82, 0.39]]; // x, z, width
// Outline of a tyre from its inner bead to its outer bead: bulging sides, round shoulders and a slightly domed tread. [radius, z, v]
function outline(w, n) {
  const h = w / 2, half = [[0.236, h - 0.026], [0.243, h - 0.012], [0.262, h - 0.002], [0.285, h + 0.003], [0.306, h + 0.001], [0.324, h - 0.006], [0.339, h - 0.018], [0.35, h - 0.036], [0.3565, h - 0.062], [0.359, h * 0.45]], P = [...half.map(([r, z]) => [r, -z]), [0.36, 0], ...half.slice().reverse()];
  const pts = new THREE.SplineCurve(P.map((p) => new THREE.Vector2(...p))).getSpacedPoints(n), len = [0]; for (let i = 1; i <= n; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1])); const L = len[n], s0 = 0.128;
  return pts.map((p, i) => { const s = Math.min(len[i], L - len[i]), e = s < s0 ? (SIDE * s) / s0 : SIDE + ((s - s0) / (L / 2 - s0)) * (0.5 - SIDE); return [p.x, p.y, (len[i] <= L / 2 ? e : 1 - e) * FILL]; });
}
const turned = (pts, seg) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg).rotateX(Math.PI / 2);
function tyreShape(w, seg, n) { const o = outline(w, n), g = turned(o, seg), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, o[i % (n + 1)][2]); return g; }
// The painted marks follow the bulge of the side, a hair above the rubber
export function markShape(w, side, seg = 56) {
  const o = outline(w, 40).filter((p) => p[1] > 0 && p[0] > 0.255 && p[0] < 0.352).map(([r, z]) => [r, z + 0.0012]), g = turned(o, seg), P = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, P.getX(i) / WIDE / 2 + 0.5, P.getY(i) / WIDE / 2 + 0.5);
  return side < 0 ? g.rotateY(Math.PI) : g;
}
// Forged wheel, drawn with its outer face towards +z: deep barrel, lip, ten curved spokes and a hub
function rimShape(w, seg, fine) {
  const h = w / 2, list = [turned([[0.24, h - 0.016], [0.236, h - 0.008], [0.23, h - 0.007], [0.225, h - 0.012], [0.221, h - 0.026], [0.213, h - 0.05], [0.209, 0], [0.209, -h + 0.02]], seg), turned([[0.056, h - 0.13], [0.054, h - 0.082], [0.047, h - 0.07], [0, h - 0.068]].map(([r, z]) => [r, z]), 16)];
  const secs = [[0.04, h - 0.088, 0.017, 0.013], [0.09, h - 0.083, 0.0115, 0.011], [0.15, h - 0.068, 0.0095, 0.0095], [0.195, h - 0.045, 0.011, 0.0095], [0.219, h - 0.03, 0.019, 0.01]], use = fine ? secs : [secs[0], secs[2], secs[4]], m = fine ? 6 : 3;
  const pos = [], idx = []; for (const [r, z, a, b] of use) for (let j = 0; j < m; j++) { const t = ((j + 0.5) / m) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); pos.push(r, Math.sign(c) * Math.abs(c) ** 0.7 * a, z + Math.sign(s) * Math.abs(s) ** 0.7 * b); }
  for (let i = 0; i < use.length - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m); idx.push(a, b, a + m, b, b + m, a + m); }
  const spoke = new THREE.BufferGeometry(); spoke.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); spoke.setIndex(idx); spoke.computeVertexNormals(); { const N = spoke.attributes.normal, P = spoke.attributes.position; let out = 0; for (let i = 0; i < N.count; i++) out += N.getY(i) * P.getY(i); if (out < 0) { spoke.setIndex(idx.map((_, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]])); spoke.computeVertexNormals(); } }
  for (let k = 0; k < 10; k++) list.push(spoke.clone().rotateZ((k * Math.PI) / 5)); return join(list);
}
// Soft shadow under a car, darkest where the tyres touch the road
export function underTex() { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.filter = 'blur(26px)'; g.fillStyle = 'rgba(0,0,0,.8)'; g.fillRect(60, 60, 392, 136); g.filter = 'blur(6px)'; g.fillStyle = 'rgba(0,0,0,.85)'; for (const [x, z, w] of WHEELS) g.fillRect(((x + 3.2 - 0.14) / 6.4) * 512, ((z + 1.35 - w / 2) / 2.7) * 256, (0.28 / 6.4) * 512, (w / 2.7) * 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

let coarseNow = false;
export function buildCar({ team = TEAMS[0], ghost = false, tint = 0x49b6ff, detail = 1, coarse = false } = {}) {
  if (coarse) { SEG = 10; SMOOTH = 2; coarseNow = true; try { return buildCar({ team, detail }); } finally { SEG = 32; SMOOTH = 5; coarseNow = false; } }
  const car = new THREE.Group(), [main, , accent] = team.trio;
  const gm = ghost && new THREE.MeshStandardMaterial({ color: tint, emissive: tint, emissiveIntensity: 0.45, transparent: true, opacity: 0.32, depthWrite: false, roughness: 0.4 });
  const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t; };
  const mat = (o, T = THREE.MeshStandardMaterial) => gm || sharp(new T(o));
  const paint = mat({ color: main, ...GLOSS[team.finish || 0] }, THREE.MeshPhysicalMaterial);
  if (!ghost) livery(paint, team.trio, liveryPrints(cv, team, detail), team.paint || 0);
  const trim = mat({ color: accent, roughness: 0.35, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1 }, THREE.MeshPhysicalMaterial);
  const tag = (m, part) => { if (!ghost) m.userData.part = part; return m; }; tag(paint, 'paint'); tag(trim, 'accent');
  const weave = !ghost && cv(64, 64, (g) => { g.fillStyle = '#17191d'; g.fillRect(0, 0, 64, 64); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 4 < 2 ? '#22252b' : '#101215'; g.fillRect(x * 8, y * 8, 8, 8); } });
  const carbon = mat({ color: 0x15171b, roughness: 0.38, metalness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 }, THREE.MeshPhysicalMaterial), carbonW = ghost ? gm : sharp(new THREE.MeshPhysicalMaterial({ map: weave, roughness: 0.35, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 })); if (!ghost) { weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(6, 3); }
  const put = (g, m, parent = car) => { const o = new THREE.Mesh(g, m); o.castShadow = !ghost; o.receiveShadow = !ghost; parent.add(o); return o; };
  const outside = [], out = (o) => (outside.push(o), o); // parts the driver's-seat view replaces with its own

  // Monocoque + nose, engine cover, sidepods
  out(put(loft([[2.72, 0.2, 0, 0.07, 0.035], [2.6, 0.24, 0, 0.13, 0.06], [2.2, 0.32, 0, 0.17, 0.1], [1.6, 0.42, 0, 0.23, 0.16, 3], [1.0, 0.48, 0, 0.31, 0.22, 3.2], [0.55, 0.48, 0, 0.36, 0.24, 3.4], [0.1, 0.46, 0, 0.38, 0.23, 3.4], [-0.5, 0.45, 0, 0.38, 0.24, 3]]), paint));
  const nose = ghost ? null : put(loft([[2.72, 0.2, 0, 0.07, 0.035], [2.6, 0.24, 0, 0.13, 0.06], [2.2, 0.32, 0, 0.17, 0.1], [1.6, 0.42, 0, 0.23, 0.16, 3], [1.0, 0.48, 0, 0.31, 0.22, 3.2], [0.62, 0.48, 0, 0.355, 0.238, 3.4]]), paint); if (nose) nose.visible = false;
  put(loft([[-0.28, 0.66, 0, 0.2, 0.2], [-0.42, 0.8, 0, 0.19, 0.2, 2.6], [-0.7, 0.76, 0, 0.21, 0.26, 2.4], [-1.2, 0.62, 0, 0.23, 0.27, 2.2], [-1.8, 0.48, 0, 0.17, 0.2, 2.1], [-2.35, 0.38, 0, 0.09, 0.1, 2]]), paint);
  put(join(mirror((s) => loft([[0.42, 0.44, s * 0.56, 0.2, 0.17, 4], [0.1, 0.42, s * 0.6, 0.27, 0.2, 3.6], [-0.5, 0.38, s * 0.58, 0.28, 0.2, 3], [-1.1, 0.31, s * 0.46, 0.21, 0.16, 2.6], [-1.8, 0.24, s * 0.28, 0.1, 0.09, 2.2]]))), paint);
  put(join(mirror((s) => loft([[0.44, 0.45, s * 0.56, 0.165, 0.13, 4], [0.4, 0.45, s * 0.56, 0.165, 0.13, 4]]))), carbon); // intakes
  put(join([loft([[-0.27, 0.86, 0, 0.12, 0.09], [-0.3, 0.86, 0, 0.12, 0.09]])]), carbon);
  put(join([box(1.15, 0.36, 0.022, -1.45, 0.78, 0, 0, 0.17)]), paint); // shark fin
  // Floor + diffuser
  put(join([box(3.1, 0.035, 1.5, -0.35, 0.09, 0), box(0.6, 0.03, 0.95, 1.45, 0.1, 0), ...mirror((s) => box(2.2, 0.1, 0.02, -0.4, 0.14, s * 0.76)), box(0.75, 0.03, 1.05, -2.15, 0.18, 0, 0, -0.27), ...[-0.4, -0.13, 0.13, 0.4].map((z) => box(0.6, 0.13, 0.015, -2.12, 0.2, z, 0, -0.2))]), carbon);
  // Front wing
  put(foil(1.92, 0.27, 0.05, 2.74, 0.085, 0.24, 0.02), carbon); put(foil(1.88, 0.14, 0.16, 2.545, 0.115, 0.22, 0.025), trim);
  put(join([foil(1.86, 0.125, 0.26, 2.43, 0.15, 0.2, 0.03), foil(1.84, 0.11, 0.36, 2.33, 0.195, 0.18, 0.035), ...mirror((s) => box(0.52, 0.17, 0.018, 2.36, 0.165, s * 0.962)), ...mirror((s) => box(0.24, 0.1, 0.02, 2.66, 0.14, s * 0.09))]), paint);
  // Rear wing
  put(join([foil(1.0, 0.34, 0.3, -2.42, 0.87), foil(1.0, 0.19, 0.5, -2.65, 1.0)]), trim);
  put(join(mirror((s) => box(0.6, 0.62, 0.02, -2.48, 0.78, s * 0.51))), paint);
  put(join([box(0.05, 0.5, 0.05, -2.3, 0.62, 0, 0, 0.18), foil(0.9, 0.16, 0.3, -2.42, 0.42)]), carbon);
  if (!ghost) {
    put(new THREE.BoxGeometry(0.62, 0.6, 0.004).translate(-2.48, 0.78, 0.4985), carbonW); put(new THREE.BoxGeometry(0.62, 0.6, 0.004).translate(-2.48, 0.78, -0.4985), carbonW);
    put(join([...mirror((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-2.12, 0.42, s * 0.09], [-2.2, 0.78, s * 0.09], [-2.34, 0.99, s * 0.09], [-2.47, 0.93, s * 0.09]].map((p) => new THREE.Vector3(...p))), 14, 0.017, 6)), loft([[-1.9, 0.36, 0, 0.13, 0.12, 3], [-2.2, 0.35, 0, 0.085, 0.09, 3], [-2.46, 0.34, 0, 0.055, 0.07, 3]]), ...mirror((s) => rod([-1.6, 0.36, s * 0.12], [-1.6, 0.36, s * 0.66], 0.03)), ...mirror((s) => rod([-1.42, 0.52, s * 0.14], [-1.6, 0.28, s * 0.64], 0.014)), rod([-2.5, 1.0, -0.02], [-2.62, 1.05, -0.02], 0.012)]), carbon);
    put(join([-0.33, -0.2, -0.07, 0.07, 0.2, 0.33].map((z) => box(0.5, 0.15, 0.012, -2.22, 0.23, z, 0, -0.26))), carbon);
    const led = sharp(new THREE.MeshStandardMaterial({ color: 0x400606, emissive: 0xff1a10, emissiveIntensity: 1.6 })); put(join([0, 1, 2].flatMap((i) => [-0.022, 0, 0.022].map((z) => box(0.012, 0.018, 0.016, -2.475, 0.31 + i * 0.026, z)))), led);
    put(join(mirror((s) => box(0.012, 0.3, 0.02, -2.785, 0.82, s * 0.512))), led);
    // Cooling louvres and panel gaps
    put(join([...mirror((s) => [0, 1, 2, 3, 4, 5].map((i) => box(0.05, 0.008, 0.2, -0.75 - i * 0.09, 0.565 - i * 0.021, s * 0.5, 0, 0.5))).flat(), box(0.008, 0.012, 0.44, 1.52, 0.585, 0), ...mirror((s) => box(0.7, 0.006, 0.006, -0.95, 0.62, s * 0.215))]), mat({ color: 0x070809, roughness: 0.8 }));
  }
  // Halo, cockpit, driver
  const halo = new THREE.CatmullRomCurve3([[-0.32, 0.78, 0.31], [0.02, 0.92, 0.33], [0.4, 0.95, 0.23], [0.58, 0.94, 0], [0.4, 0.95, -0.23], [0.02, 0.92, -0.33], [-0.32, 0.78, -0.31]].map((p) => new THREE.Vector3(...p)));
  out(put(join([new THREE.TubeGeometry(halo, 40, 0.032, 8), rod([0.58, 0.93, 0], [0.82, 0.66, 0], 0.026)]), carbon));
  out(put(new THREE.SphereGeometry(1, 24, 12).scale(0.42, 0.05, 0.24).translate(0.16, 0.695, 0), mat({ color: 0x050607, roughness: 0.9 })));
  const helmet = put(new THREE.SphereGeometry(0.15, 24, 18).scale(1.12, 1.05, 0.95), tag(mat({ ...(ghost ? {} : { map: helmetTex(...(team.helmet || [0, [0xffb21a, 0x1a1c22, 0xffffff]])) }), roughness: 0.25, clearcoat: 1 }, THREE.MeshPhysicalMaterial), 'helmet')); helmet.position.set(0.06, 0.82, 0); out(helmet);
  out(put(new THREE.SphereGeometry(0.153, 24, 10, -0.9, 1.8, 1.15, 0.5).rotateY(Math.PI).scale(1.12, 1.05, 0.96).translate(0.065, 0.82, 0), mat({ color: 0x0a0f18, roughness: 0.05, metalness: 1 })));
  out(put(join(mirror((s) => box(0.05, 0.09, 0.2, 0.62, 0.73, s * 0.55))), paint));
  // Suspension
  const arms = []; for (const s of [1, -1]) { for (const [x, w] of [[1.75, 0.2], [-1.6, 0.16]]) for (const [dy, dx] of [[0.12, 0.22], [0.12, -0.22], [-0.1, 0.25], [-0.1, -0.25]]) arms.push(rod([x, 0.34 + dy * 0.8, s * 0.72], [x + dx, 0.36 + dy, s * w])); }
  out(put(join(mirror((s) => rod([0.6, 0.7, s * 0.3], [0.62, 0.73, s * 0.47], 0.01))), carbon));
  put(join(arms), carbon);

  // Wheels
  const wheels = [], fine = !coarseNow, tyreM = ghost ? gm : sharp(new THREE.MeshStandardMaterial({ color: 0xffffff, ...rubberMaps() })), rimM = mat({ color: team.rim ?? 0x2a2d33, roughness: 0.3, metalness: 0.75 }), wallM = ghost ? null : tag(sharp(new THREE.MeshStandardMaterial({ map: sidewall(0xe8352b), alphaTest: 0.4, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -2 })), 'band');
  if (!ghost) tyreM.userData.rubber = true;
  const drumM = mat({ color: 0x1b1c1f, roughness: 0.55, metalness: 0.2 }), nutM = [0xc0182c, 0x1f55c4].map((k) => mat({ color: k, roughness: 0.3, metalness: 0.7 }));
  const discM = ghost ? gm : new THREE.MeshStandardMaterial({ color: 0x3a3836, roughness: 0.6, emissive: 0xff3a00, emissiveIntensity: 0 }); if (!ghost) sharp(discM);
  for (const [x, z, w] of WHEELS) {
    const s = Math.sign(z), hub = new THREE.Group(), spin = new THREE.Group(), h = w / 2, R = 0.36, out = (g) => (s < 0 ? g.rotateY(Math.PI) : g); spin.userData.spin = true; // turning parts get one even shade
    put(tyreShape(w, fine ? 52 : 14, fine ? 20 : 8), tyreM, spin);
    if (!ghost) { const ring = new THREE.Mesh(markShape(w, s), wallM); spin.add(ring); }
    put(out(rimShape(w, fine ? 32 : 10, fine)), rimM, spin);
    put(out(join([new THREE.CylinderGeometry(0.027, 0.031, 0.034, 6).rotateX(Math.PI / 2).translate(0, 0, h - 0.052)])), nutM[s > 0 ? 0 : 1], spin);
    put(out(new THREE.RingGeometry(0.1, 0.168, fine ? 28 : 10).translate(0, 0, h - 0.118)), discM, spin);
    if (!ghost) { // the brake drum stands still behind the spokes and closes the inner face
      put(join([out(turned([[0.206, -h + 0.05], [0.206, h - 0.15], [0.198, h - 0.135], [0.1, h - 0.128], [0, h - 0.128]], fine ? 28 : 10)), out(new THREE.CylinderGeometry(0.214, 0.225, 0.05, fine ? 28 : 10).rotateX(Math.PI / 2).translate(0, 0, -h * 0.62))]), drumM, hub);
      put(join([box(0.2, 0.13, 0.05, 0.05, 0.02, -s * (h * 0.62 + 0.04)), new THREE.TorusGeometry(0.205, 0.008, 6, 32).translate(0, 0, -s * (h * 0.62 + 0.024))]), carbon, hub); }
    if (!ghost && x > 0) { // the little fin that arches over the inside of a front tyre
      const arc = (r0, r1, a0, a1, d, z0) => { const q = new THREE.Shape(); q.absarc(0, 0, r1, a0, a1, false); q.absarc(0, 0, r0, a1, a0, true); q.closePath(); return new THREE.ExtrudeGeometry(q, { depth: d, bevelEnabled: false, curveSegments: fine ? 18 : 8 }).translate(0, 0, z0); };
      put(join([arc(0.386, 0.392, 0.75, 2.5, 0.06, s > 0 ? -h - 0.02 : h - 0.04), arc(0.386, 0.406, 0.8, 2.45, 0.004, s > 0 ? -h - 0.022 : h + 0.017), rod([0.02, 0.08, -s * (h + 0.03)], [0.0, 0.392, -s * (h + 0.012)], 0.005)]), carbon, hub); put(arc(0.3921, 0.394, 0.95, 1.5, 0.034, s > 0 ? -h - 0.006 : h - 0.028), trim, hub); }
    hub.position.set(x, R, z); hub.add(spin); car.add(hub); wheels.push({ hub, spin, front: x > 0 });
  }
  const tail = put(new THREE.BoxGeometry(0.03, 0.1, 0.07).translate(-2.4, 0.34, 0), ghost ? gm : sharp(new THREE.MeshStandardMaterial({ color: 0x300505, emissive: 0xff2010, emissiveIntensity: 1 })));
  if (!ghost) {
    // Team name across the rear wing, seen by whoever is behind
    const decal = (w, h, draw, W, H) => { const m = sharp(new THREE.MeshPhysicalMaterial({ map: cv(w, h, draw), transparent: true, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.05, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.DoubleSide, alphaTest: 0.4 })); m.transparent = false; m.userData.part = 'decal'; const o = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m); car.add(o); return o; };
    const d = decal(1024, 256, (g) => logo(g, team.id, 512, 128, 940, 190, { ink: css(team.trio[0]) }), 0.62, 0.155); d.rotation.set(0, -Math.PI / 2, 0); d.position.set(-2.76, 1.1, 0);
    // Aero furniture: turning vanes, brake ducts, wheel tethers, antennae, T-camera
    put(join([...mirror((s) => box(0.5, 0.3, 0.012, 0.95, 0.27, s * 0.5, s * 0.12)), ...mirror((s) => box(0.42, 0.22, 0.012, 1.0, 0.24, s * 0.6, s * 0.18)), ...mirror((s) => box(0.36, 0.13, 0.012, 1.05, 0.2, s * 0.69, s * 0.22)), ...mirror((s) => box(0.16, 0.26, 0.05, 1.86, 0.36, s * 0.64)), ...mirror((s) => box(0.18, 0.3, 0.05, -1.48, 0.38, s * 0.58)), rod([1.2, 0.56, 0], [1.2, 0.72, 0], 0.006), rod([1.35, 0.52, 0], [1.35, 0.64, 0], 0.005)]), carbon);
    put(join([box(0.13, 0.055, 0.22, -0.36, 1.05, 0), box(0.05, 0.1, 0.03, -0.38, 0.99, 0)]), mat({ color: 0xffd21a, roughness: 0.4 }));
    put(join([new THREE.CylinderGeometry(0.055, 0.065, 0.3, 16, 1, true).rotateZ(Math.PI / 2).translate(-2.42, 0.47, 0)]), mat({ color: 0x5b4a3e, metalness: 1, roughness: 0.35, side: THREE.DoubleSide }));
    // Soft contact shadow
    const cs = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, map: underTex() })); cs.position.y = 0.022; cs.material.userData.part = 'shadow'; car.add(cs);
  }
  return {
    group: car, wheels, helmet,
    setTyre(col) { if (!ghost) { wallM.map = sidewall(col); } },
    inside(on) { for (const o of outside) o.visible = !on; if (nose) nose.visible = on; },
    update(dt, v, steer, brake, boost) {
      for (const w of wheels) { w.spin.rotation.z -= (v / 0.36) * dt; if (w.front) w.hub.rotation.y = -steer * 0.3; }
      if (!ghost) { discM.emissiveIntensity += ((brake > 0.2 && v > 15 ? 3.2 : 0) - discM.emissiveIntensity) * Math.min(1, dt * 5); tail.material.emissiveIntensity = boost ? 7 : 1; }
    },
  };
}

// Soft shading in every crevice of the car: how much sky each point can see, measured on the graphics card. That takes a second or more, so the result
// is kept in shade.json (npm run shade) and used as long as the shapes are the same ones it was made for.
let ready = {}; export const made = {}; export async function loadShade() { try { ready = await (await fetch('shade.json')).json(); } catch { ready = {}; } }
const shapesOf = (car) => { const l = []; car.traverse((o) => { if (o.isMesh && o.castShadow) { const a = o.geometry.attributes.position.array; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i]) * (1 + (i % 7)); l.push([o, s]); } }); return l; };
function useShade(car, key) {
  const k = ready[key], l = shapesOf(car); if (!k || k.sums.length !== l.length || l.some(([o, s], i) => o.geometry.attributes.position.count !== k.counts[i] || Math.abs(s - k.sums[i]) > 1e-3 * (1 + s))) return false;
  const b = atob(k.data); let at = 0; for (const [o] of l) { const n = o.geometry.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.fill(b.charCodeAt(at++) / 255, i * 3, i * 3 + 3); o.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); o.material.vertexColors = true; o.material.needsUpdate = true; }
  return true;
}
function keepShade(car, key) { const l = shapesOf(car); let s = ''; for (const [o] of l) { const c = o.geometry.attributes.color; for (let i = 0; i < c.count; i++) s += String.fromCharCode(Math.round(Math.min(1, c.getX(i)) * 255)); } made[key] = { counts: l.map(([o]) => o.geometry.attributes.position.count), sums: l.map(([, v]) => +v.toPrecision(7)), data: btoa(s) }; }
export function bakeShade(renderer, car, key, opts) { if (useShade(car, key)) return; measureShade(renderer, car, opts); keepShade(car, key); }
function measureShade(renderer, car, { views = 48, half = 3.1, centre = [0, 0, 0], lift = 0.02, bias = 0.006, floor = 0.22 } = {}) {
  const S = 192, rt = new THREE.WebGLRenderTarget(S, S, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), px = new Uint8Array(S * S * 4), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 8);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), list = [], parent = car.parent; car.position.set(0, 0, 0); car.rotation.set(0, 0, 0);
  sc.add(car); car.updateMatrixWorld(true); const hidden = [];
  car.traverse((o) => { if (!o.isMesh) return; if (!o.castShadow) { if (o.visible) hidden.push(o); o.visible = false; } if (o.castShadow) { const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, w = [], v = new THREE.Vector3(), m3 = new THREE.Matrix3().getNormalMatrix(o.matrixWorld); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(N, i).applyMatrix3(m3).normalize(); const n = [v.x, v.y, v.z]; v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); w.push(v.x + n[0] * lift, v.y + n[1] * lift, v.z + n[2] * lift, ...n); } list.push({ o, w, sum: new Float32Array(P.count), tot: new Float32Array(P.count) }); } });
  const oldT = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0xffffff, 1); sc.overrideMaterial = depth; const p = new THREE.Vector3(), d = new THREE.Vector3();
  for (let k = 0; k < views; k++) {
    const y = 0.04 + 0.95 * ((k + 0.5) / views), a = k * 2.39996, q = Math.sqrt(1 - y * y); d.set(Math.cos(a) * q, y, Math.sin(a) * q); cam.position.copy(d).multiplyScalar(4).add(new THREE.Vector3(...centre)); cam.up.set(0, y > 0.95 ? 0 : 1, y > 0.95 ? 1 : 0); cam.lookAt(...centre); cam.updateMatrixWorld();
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.readRenderTargetPixels(rt, 0, 0, S, S, px);
    for (const { w, sum, tot } of list) for (let i = 0; i < sum.length; i++) { const j = i * 6, f = w[j + 3] * d.x + w[j + 4] * d.y + w[j + 5] * d.z; if (f <= 0.02) continue; tot[i] += f; p.set(w[j], w[j + 1], w[j + 2]).project(cam); const o = ((Math.min(S - 1, Math.max(0, ((p.y + 1) / 2) * S)) | 0) * S + (Math.min(S - 1, Math.max(0, ((p.x + 1) / 2) * S)) | 0)) * 4, z = px[o] / 256 + px[o + 1] / 65536; if ((p.z + 1) / 2 <= z + bias) sum[i] += f; }
  }
  for (const { o, sum, tot } of list) { if (o.parent.userData.spin) { let a = 0, b = 0; for (let i = 0; i < sum.length; i++) { a += sum[i]; b += tot[i]; } sum.fill(a / b); tot.fill(1); } const c = new Float32Array(sum.length * 3); for (let i = 0; i < sum.length; i++) { const s = tot[i] ? sum[i] / tot[i] : 0.25; c.fill(floor + (1 - floor) * Math.pow(s, 0.8), i * 3, i * 3 + 3); } o.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); o.material.vertexColors = true; o.material.needsUpdate = true; }
  hidden.forEach((o) => (o.visible = true)); sc.overrideMaterial = null; parent.add(car); renderer.setRenderTarget(oldT); renderer.setClearColor(cc, ca); renderer.shadowMap.autoUpdate = sh; rt.dispose(); depth.dispose();
}

// Every car has the same shape, so the shading worked out for one is simply copied to the others
export function copyShade(from, to) { const a = [], b = []; from.traverse((o) => o.isMesh && a.push(o)); to.traverse((o) => o.isMesh && b.push(o)); a.forEach((o, i) => { const c = o.geometry.attributes.color; if (c && b[i]?.geometry.attributes.position.count === c.count) { b[i].geometry.setAttribute('color', c); b[i].material.vertexColors = true; b[i].material.needsUpdate = true; } }); }

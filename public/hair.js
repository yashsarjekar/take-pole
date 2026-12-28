// The player's own hairstyle. A second small AI model (MediaPipe Hair Segmenter) marks the hair in the photo, here in the browser.
// Its outline, seen from the front, becomes a shell around the 3D head; the sides and back, which no photo shows, follow from it.
import * as THREE from 'three';
const W = 360, H = 480, GW = 72, GH = 96, U0 = -0.25, V0 = -0.2, US = 1.5, VS = 1.9, MAGIC = 'TPHR', SIZE = 4 + 10 + (GW * GH) / 2; // the outline covers more than the portrait: hair can be tall or long
export const HAIR_BYTES = SIZE;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
let model = null;
const load = () => (model ||= (async () => { const { ImageSegmenter } = await import('/face/vision_bundle.mjs'); return ImageSegmenter.createFromOptions({ wasmLoaderPath: '/face/wasm/vision_wasm_internal.js', wasmBinaryPath: '/face/wasm/vision_wasm_internal.wasm' }, { baseOptions: { modelAssetPath: '/ai/hair_segmenter.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false }); })().catch((e) => { model = null; throw e; }));

// place: draws the photo upright, as in the portrait. inside: is this spot of the portrait on the photo at all? Gives { bytes, colour } or null when there is no hair to copy
export async function measureHair(place, inside) {
  const ai = await load(), N = Math.round(H * VS), left = Math.round((N - W * US) / 2), c = Object.assign(document.createElement('canvas'), { width: N, height: N }), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#8a8d92'; g.fillRect(0, 0, N, N); place(g, left - U0 * W, -V0 * H);
  // Three looks: as it is, mirrored, and from closer. Where one look is unsure another often is not
  const c2 = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), g2 = c2.getContext('2d'), looks = [[0, 0, N, 1], [0, 0, N, -1], [N * 0.17, N * 0.08, N * 0.66, 1]].map(([x, y, w, s]) => { g2.setTransform(s, 0, 0, 1, s < 0 ? 512 : 0, 0); g2.drawImage(c, x, y, w, w, 0, 0, 512, 512); const r = ai.segment(c2), m = r.confidenceMasks.at(-1), q = { d: m.getAsFloat32Array().slice(), w: m.width, h: m.height }; r.close(); return (X, Y) => { const a = (X - x) / w, b = (Y - y) / w; return a < 0 || b < 0 || a >= 1 || b >= 1 ? -1 : q.d[Math.floor(b * q.h) * q.w + Math.floor((s < 0 ? 0.9999 - a : a) * q.w)]; }; });
  const px = g.getImageData(0, 0, N, N).data, at = (x, y) => { const v = looks.map((f) => f(x, y)).filter((q) => q >= 0); return smooth(0.12, 0.5, (Math.max(...v) + v.reduce((s, q) => s + q, 0) / v.length) / 2); }; // half sure is hair: the wall behind scores close to nothing
  const grid = new Uint8Array(GW * GH), sx = (W * US) / GW, sy = (H * VS) / GH; let above = 0;
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const u = U0 + ((i + 0.5) / GW) * US, v = V0 + ((j + 0.5) / GH) * VS; if (!inside(u, v)) { grid[j * GW + i] = 15; continue; } let t = 0; for (const a of [0.25, 0.75]) for (const b of [0.25, 0.75]) t += at(left + (i + a) * sx, (j + b) * sy) / 4; grid[j * GW + i] = Math.round(clamp(t) * 14); if (t > 0.5 && v < 0.4) above += (sx * sy) / (W * H); }
  if (above < 0.012) return null; // shaved, bald, or a cap
  // Close small gaps in the outline: grow by four steps, shrink by four steps
  { const step = (src, pick) => src.map((v, n) => { if (v === 15) return v; const i = n % GW, j = (n - i) / GW; let r = v; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = i + a < 0 || i + a >= GW || j + b < 0 || j + b >= GH ? 15 : src[(j + b) * GW + i + a]; r = pick(r, q === 15 ? 0 : q); } return r; }); let q = grid; for (const f of [...Array(4).fill(Math.max), ...Array(4).fill(Math.min)]) q = step(q, f); q.forEach((v, i) => { if (v !== 15 && v > grid[i]) grid[i] = v; }); }
  const list = [], lum = new Float32Array(N * N); for (let i = 0; i < N * N; i++) lum[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11;
  for (let y = 2; y < N - 2; y += 3) for (let x = 2; x < N - 2; x += 3) if (at(x, y) > 0.85 && inside(U0 + (x - left) / W, V0 + y / H)) list.push(y * N + x); if (list.length < 60) return null; list.sort((a, b) => lum[a] - lum[b]);
  const tone = (a, b) => { const s = [0, 0, 0], q = list.slice(Math.floor(list.length * a), Math.ceil(list.length * b)); for (const i of q) for (let k = 0; k < 3; k++) s[k] += px[i * 4 + k] / q.length; return s.map(Math.round); }, tones = [tone(0.05, 0.3), tone(0.3, 0.7), tone(0.75, 0.95)];
  // Straight or curly: do neighbouring strands run the same way?
  let same = 0, all = 0; const B = 14; for (let y = B; y < N - B * 2; y += B) for (let x = B; x < N - B * 2; x += B) { if (at(x, y) < 0.85 || at(x + B, y + B) < 0.85) continue; let xx = 0, yy = 0, xy = 0; for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) { const i = (y + b) * N + x + a, p = lum[i + 1] - lum[i - 1], q = lum[i + N] - lum[i - N]; xx += p * p; yy += q * q; xy += p * q; } const e = xx + yy; if (e / (B * B) < 12) continue; same += Math.hypot(xx - yy, 2 * xy); all += e; }
  const curl = all ? clamp((0.6 - same / all) / 0.35) : 0, out = new Uint8Array(SIZE); [...MAGIC].forEach((ch, i) => (out[i] = ch.charCodeAt(0))); tones.flat().forEach((v, i) => (out[4 + i] = v)); out[13] = Math.round(curl * 255); for (let i = 0; i < grid.length; i += 2) out[14 + i / 2] = (grid[i] << 4) | grid[i + 1];
  return { bytes: out, colour: tones[1], curl };
}
export function readHair(bytes, end) { const o = end - SIZE; if (o < 100 || String.fromCharCode(...bytes.subarray(o, o + 4)) !== MAGIC) return null; const t = [0, 1, 2].map((k) => [...bytes.subarray(o + 4 + k * 3, o + 7 + k * 3)]), grid = new Uint8Array(GW * GH); for (let i = 0; i < grid.length; i++) grid[i] = i & 1 ? bytes[o + 14 + (i >> 1)] & 15 : bytes[o + 14 + (i >> 1)] >> 4; return { tones: t, curl: bytes[o + 13] / 255, grid }; }

// Slides, turns and sizes flat picture spots onto the head seen from the front (least squares), both ways
function fit(p, uv) {
  const n = uv.length / 2, m = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { m[0] += uv[i * 2] * W / n; m[1] -= uv[i * 2 + 1] * H / n; m[2] += p[i * 3] / n; m[3] += p[i * 3 + 1] / n; }
  let a = 0, b = 0, d = 0; for (let i = 0; i < n; i++) { const x = uv[i * 2] * W - m[0], y = -uv[i * 2 + 1] * H - m[1], X = p[i * 3] - m[2], Y = p[i * 3 + 1] - m[3]; a += x * X + y * Y; b += x * Y - y * X; d += X * X + Y * Y; }
  const c = a / d, s = -b / d; return (X, Y) => { X -= m[2]; Y -= m[3]; return [(m[0] + c * X - s * Y) / W, -(m[1] + s * X + c * Y) / H]; }; // head, in centimetres, to portrait
}
// shape: the head's points. f: where growHead put the skull. Gives the shell in head centimetres, ready to be placed like the head itself
export const GRID = { W, H, GW, GH, U0, V0, US, VS };
export function growHair({ tones, curl, grid }, { p, uv }, f, fine = 1) {
  const toUV = fit(p, uv), { C, a, up, down, back, eyes } = f, know = Float32Array.from(grid, (v) => v / 14);
  // Above the edge of the photo we cannot know: carry the nearest known row upwards, a little narrower each time
  for (let i = 0; i < GW; i++) for (let j = GH - 1; j >= 0; j--) if (grid[j * GW + i] === 15) know[j * GW + i] = j > GH * 0.35 ? 0 : know[(j + 1) * GW + i] * 0.93;
  const cover = (x, y) => { const [u, v] = toUV(x, y), s = ((u - U0) / US) * GW - 0.5, t = ((v - V0) / VS) * GH - 0.5, i = Math.floor(s), j = Math.floor(t), q = (k, l) => (k < 0 || l < 0 || k >= GW || l >= GH ? 0 : know[l * GW + k]); return mix(mix(q(i, j), q(i + 1, j), s - i), mix(q(i, j + 1), q(i + 1, j + 1), s - i), t - j); };
  // How far the hair reaches from the middle of the head, in every direction seen from the front
  const NT = Math.round(120 * fine), NP = Math.round(56 * fine), reach = new Float32Array(NT), low = [eyes + 1.5, eyes + 1.5]; for (let i = 0; i < NT; i++) { const t = (i / NT) * Math.PI * 2, x = Math.sin(t), y = Math.cos(t); let r = 0, gap = 0; for (let d = 4; d < 34; d += 0.2) { if (cover(C[0] + x * d, C[1] + y * d) > 0.5) { r = d; gap = 0; } else if (r && (gap += 0.2) > 1.6) break; } reach[i] = r; }
  for (const s of [0, 1]) for (let y = eyes + 3; y > eyes - 30; y -= 0.4) { let hit = false; for (let x = a * 0.72; x < a * 2.1; x += 0.35) if (cover(C[0] + (s ? x : -x), y) > 0.5) { hit = true; break; } if (hit) low[s] = Math.min(low[s], y); else if (y < low[s] - 2) break; } // where it ends on each side
  const wide = [a * 1.12, a * 1.12]; for (const s of [0, 1]) for (let y = eyes; y > low[s]; y -= 0.6) for (let x = a * 1.9; x > wide[s]; x -= 0.3) if (cover(C[0] + (s ? x : -x), y) > 0.5) wide[s] = x;
  const long = eyes - Math.min(...low) > 6.5, nape = eyes - 6, skull = (x, y) => 1 / Math.hypot(x / a, y / (y > 0 ? up : down)); let R = new Float32Array(NT), high = 0, hn = 0;
  for (let i = 0; i < NT; i++) { const t = (i / NT) * Math.PI * 2, x = Math.sin(t), y = Math.cos(t), sk = skull(x, y), end = low[x > 0 ? 1 : 0]; R[i] = Math.max(sk + 0.3, Math.min(reach[i], y > -0.2 ? sk + 9 : 34)); if (long && y < 0) R[i] = Math.max(sk, Math.min((C[1] - end) / -y, wide[x > 0 ? 1 : 0] / Math.max(0.02, Math.abs(x)))); if (y > 0.3) { high += R[i] - sk; hn++; } }
  for (let n = 0; n < 2; n++) R = R.map((v, i) => (R[(i + NT - 1) % NT] + 2 * v + R[(i + 1) % NT]) / 4);
  const vol = clamp(high / hn, 0.3, 4), Zb = back + vol * 0.85, face = []; for (let i = 0; i < p.length; i += 3) { const d = [p[i] - C[0], p[i + 1] - C[1], p[i + 2] - C[2]], l = Math.hypot(...d); if (d[1] / l > -0.25) face.push([d[0] / l, d[1] / l, d[2] / l, l]); }
  const pos = [], spot = [], keep = [], kind = [], idx = [], hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  for (let j = 0; j <= NP; j++) for (let i = 0; i < NT; i++) {
    const t = (i / NT) * Math.PI * 2, q = (j / NP) * Math.PI, st = Math.sin(t), ct = Math.cos(t), sq = Math.sin(q), cq = Math.cos(q), Zf = 8.8; let r = 1 / Math.hypot(sq / R[i], cq / (cq > 0 ? Zf : Zb));
    if (cq > -0.1) { let w = 0, l = 0; for (const [x, y, z, d] of face) { const k = x * st * sq + y * ct * sq + z * cq; if (k > 0.965) { const e = Math.exp((k - 1) * 220); w += e; l += e * d; } } if (w > 1e-4) r = Math.max(r, l / w + 0.25); } // over the forehead it lies on the real face
    if (ct > -0.3 || cq < 0) r = Math.max(r, f.skull(st * sq, ct * sq, cq) + 0.35 + (curl > 0.25 ? curl * 0.75 : 0)); // and never inside the skull
    if (curl > 0.25) r += curl * 0.55 * (Math.sin(st * sq * 19 + 3 * ct) * Math.sin(ct * sq * 23 + cq * 7) + Math.sin(cq * 21 + st * 8) * 0.6); else { const w = Math.atan2(st * sq, cq); r += (0.07 * Math.sin(w * 23 + ct * sq * 2) + 0.05 * Math.sin(w * 41 - ct * sq * 5)) * Math.hypot(st * sq, cq); } // locks fall from the crown
    const x = C[0] + st * sq * r, y = C[1] + ct * sq * r; let z = C[2] + cq * r; if (y < eyes - 7) z = mix(z, Math.min(z, C[2] + 2.5), smooth(eyes - 7, eyes - 12, y));
    const pull = 1 - 0.07 * smooth(0.5, 1, sq), m = toUV(C[0] + (x - C[0]) * pull, C[1] + (y - C[1]) * pull), front = 1 - smooth(-0.05, -0.32, cq), side = low[x > C[0] ? 1 : 0], edge = mix(Math.min(side, eyes + 3), long ? Math.min(...low) + hash(i) * 0.8 : nape + hash(i) * 0.3, smooth(-0.1, -0.7, cq));
    pos.push(x, y, z); spot.push((m[0] - U0) / US, (m[1] - V0) / VS); kind.push(front, clamp((y - edge) / 1.2, -1, 1)); keep.push(mix(clamp((y - edge) / 1.2, -1, 1), (cover(C[0] + (x - C[0]) * pull, C[1] + (y - C[1]) * pull) - 0.5) * 2, front));
  }
  for (let j = 0; j < NP; j++) for (let i = 0; i < NT; i++) { const k = (i + 1) % NT, A = j * NT + i, B = j * NT + k, D = A + NT, E = B + NT; for (const q of [[A, D, B], [B, D, E]]) if (Math.max(...q.map((n) => keep[n])) > -0.05) idx.push(...q); }
  return { pos, spot, kind, keep, idx, know, tones, curl };
}
// photo: the portrait as a texture. tint: a colour picked by hand instead of the photo's
export function hairMesh(h, place, photo, tint = null) {
  const g = new THREE.BufferGeometry(), out = new Float32Array(h.pos.length); for (let i = 0; i < out.length; i += 3) place(h.pos, i, out); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.setAttribute('spot', new THREE.Float32BufferAttribute(h.spot, 2)); g.setAttribute('kind', new THREE.Float32BufferAttribute(h.kind, 2)); g.setIndex(h.idx); g.computeVertexNormals();
  const mask = new THREE.DataTexture(Uint8Array.from(h.know, (v) => clamp(v) * 255), GW, GH, THREE.RedFormat); mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;
  const lin = (c) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace), tones = h.tones.map(lin), own = tones[1].clone(); if (tint != null) { const T = new THREE.Color(tint); tones[0] = T.clone().multiplyScalar(0.55); tones[1] = T; tones[2] = T.clone().multiplyScalar(1.7); }
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide }), u = { hMask: { value: mask }, hPhoto: { value: photo }, hT: { value: tones }, hOwn: { value: own }, hTint: { value: tint != null ? 1 : 0 }, hCurl: { value: h.curl } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = 'attribute vec2 spot; attribute vec2 kind; varying float vFace; varying vec2 vSpot; varying vec2 vKind; varying vec3 vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = spot; vKind = kind; vFace = normal.x; vAt = position * 100.;');
    s.fragmentShader = `uniform sampler2D hMask, hPhoto; uniform vec3 hT[3], hOwn; uniform float hTint, hCurl; varying vec2 vSpot, vKind; varying vec3 vAt; varying float vFace;
      float hh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float hn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }\n` + s.fragmentShader.replace('#include <map_fragment>', `
      float turn = atan(vAt.z, vAt.x) * 12., strand = mix(hn(vec2(turn * 6., vAt.y * .5)) * .6 + hn(vec2(turn * 15., vAt.y * .9)) * .4, hn(vAt.xy * 1.7 + vAt.z) * .6 + hn(vAt.zy * 2.6) * .4, hCurl);
      float cover = texture2D(hMask, vSpot).r, cut = mix(vKind.y, (cover - .5) * 2., vKind.x) + (strand - .5) * .5; if (cut < 0.) discard;
      vec3 made = mix(hT[0], hT[1], smoothstep(.15, .5, strand)); made = mix(made, hT[2], smoothstep(.6, .95, strand) * .6);
      vec2 on = vec2(${U0.toFixed(3)}, ${V0.toFixed(3)}) + vSpot * vec2(${US.toFixed(3)}, ${VS.toFixed(3)}); vec3 real = texture2D(hPhoto, vec2(on.x, 1. - on.y)).rgb; if (hTint > .5) real = hT[1] * clamp(dot(real, vec3(.3, .59, .11)) / max(.004, dot(hOwn, vec3(.3, .59, .11))), 0., 3.);
      vec2 rim = min(on, 1. - on); float seen = vKind.x * smoothstep(.25, .65, abs(vFace)) * smoothstep(.6, .9, cover) * smoothstep(0., .04, min(rim.x, rim.y));
      diffuseColor.rgb = mix(made, real, seen * .85) * 1.9; if (!gl_FrontFacing) diffuseColor.rgb *= .5;`);
  }; m.customProgramCacheKey = () => 'own-hair';
  const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; m.addEventListener('dispose', () => mask.dispose()); return o;
}

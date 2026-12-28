// The body everybody wears: one smooth skin over a skeleton, from body.bin (see tools/body.mjs), in a racing suit drawn by the graphics card.
import * as THREE from 'three';
import { makeSkeleton, INVERSE, INDEX, halfway } from './skeleton.js';

const MIRROR = new Map(Object.entries(INDEX).map(([n, i]) => [i, INDEX[n.replace(/([RL])$/, (k) => (k === 'R' ? 'L' : 'R'))]]));
let levels = null, loading = null;
export const bodyReady = () => (loading ||= (async () => { const r = await fetch('body.bin'); if (!r.ok) throw new Error('no body'); levels = unpack(await r.arrayBuffer()); })().catch((e) => { loading = null; throw e; }));
export const hasBody = () => !!levels;
// Only the right half is stored; the left is its mirror image, sharing the points in the middle
function unpack(buf) {
  let o = 0; const take = (T, n) => { const a = new T(buf, o, n); o += Math.ceil(a.byteLength / 4) * 4; return a; }, [, count] = take(Uint32Array, 2), out = [], v = new THREE.Vector3();
  for (let l = 0; l < count; l++) { const [n, m] = take(Uint32Array, 2), P = take(Int16Array, n * 3), I = take(Uint16Array, m), N = take(Int8Array, n * 3), K = take(Uint8Array, n * 2), B = take(Uint8Array, n * 4), W = take(Uint8Array, n * 4);
    const twin = new Uint16Array(n); let all = n; for (let i = 0; i < n; i++) twin[i] = K[i * 2] & 128 ? i : all++; const pos = new Float32Array(all * 3), nor = new Float32Array(all * 3), rest = new Float32Array(all * 4), si = new Uint8Array(all * 4), sw = new Uint8Array(all * 4), idx = new Uint16Array(m * 2);
    for (let i = 0; i < n; i++) { const part = K[i * 2] & 127; v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).multiplyScalar(1 / 16000); const at = v.toArray(); if (part) v.applyMatrix4(INVERSE[INDEX[part === 1 ? 'haR' : 'anR']]);
      for (const [j, s] of [[i, 1], [twin[i], -1]]) { if (s < 0 && j === i) continue; pos.set([at[0], at[1], at[2] * s], j * 3); nor.set([N[i * 3] / 127, N[i * 3 + 1] / 127, (N[i * 3 + 2] / 127) * s], j * 3); rest.set([v.x, v.y, v.z * (part ? 1 : s), part * 2 + K[i * 2 + 1] / 255], j * 4); for (let q = 0; q < 4; q++) { const b = B[i * 4 + q]; si[j * 4 + q] = s > 0 ? b : MIRROR.get(b); sw[j * 4 + q] = W[i * 4 + q]; } } }
    for (let i = 0; i < m; i += 3) { idx.set([I[i], I[i + 1], I[i + 2]], i); idx.set([twin[I[i]], twin[I[i + 2]], twin[I[i + 1]]], m + i); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('rest', new THREE.BufferAttribute(rest, 4)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); out.push(g); }
  return out;
}

// ---- the suit ----
// rest.xyz: where the point sat when the body was sculpted, so seams, belt and folds stay with the cloth. rest.w: which piece (0 suit, 1 glove, 2 boot, 4 anything else, in its own colour) and how open to the sky it is.
const SUIT = /* glsl */`
float hsh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float nz(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(hsh(i), hsh(i + vec3(1,0,0)), f.x), mix(hsh(i + vec3(0,1,0)), hsh(i + vec3(1,1,0)), f.x), f.y), mix(mix(hsh(i + vec3(0,0,1)), hsh(i + vec3(1,0,1)), f.x), mix(hsh(i + vec3(0,1,1)), hsh(i + vec3(1,1,1)), f.x), f.y), f.z); }
float bmp(float x, float c, float s){ x = (x - c) / s; return exp(-x * x); }
const vec2 AR = vec2(-.7317, .6816); // down the sleeve, in y and z
float sleeve(vec3 p){ return dot(vec2(p.y - 1.4, abs(p.z) - .185), AR); }
float offArm(vec3 p){ return dot(vec2(p.y - 1.4, abs(p.z) - .185), vec2(AR.y, -AR.x)); } // above the middle of the sleeve
bool isSleeve(vec3 p){ return sleeve(p) > .0 && offArm(p) > -.09 && abs(p.z) > .15 + max(0., 1.36 - p.y) * .5; }
// height of the cloth: soft folds that run across a limb and bunch at the joints
float cloth(vec3 p, float part){
  if (part > 1.5) return part < 2.5 ? .0011 * sin(p.y * 330. + sin(p.z * 60.) * 1.4) * bmp(p.y, .03, .022) : 0.;
  if (part > .5) return .0006 * sin(p.y * 420. + p.x * 40.) * bmp(p.y, -.005, .012) + .0007 * sin(p.y * 330.) * bmp(p.y, -.132, .012);
  float n = nz(p * vec3(13., 7., 13.)) * 2. - 1., m = nz(p * 26. + 7.) * 2. - 1.; float h;
  if (isSleeve(p)) { float s = sleeve(p); h = (1. - abs(sin(s * 62. + n * 3.4 + m * .7))) * (.0042 * bmp(s, .285, .085) + .0036 * bmp(s, .49, .06) + .003 * bmp(s, .05, .07) + .0008); }
  else { float y = p.y, z = abs(p.z); float leg = smoothstep(.9, .82, y); h = (1. - abs(sin(y * 46. + n * 3.6 + m * .8 + (z - .09) * 26. * (1. - leg)))) * (.0046 * bmp(y, .47, .09) + .0056 * bmp(y, .19, .09) + .0045 * bmp(y, .86, .07) + .0034 * bmp(y, 1.1, .06) + .0013);
    h += (1. - abs(sin((y * .8 + z) * 40. + n * 2.6))) * .003 * bmp(y, 1.33, .07) * smoothstep(.08, .16, z); }
  return h + m * .0009; }
float line(float d, float w){ float f = fwidth(d) + 1e-6; return 1. - smoothstep(w, w + f * 1.2, abs(d)); }
float side(float d){ float f = fwidth(d) + 1e-6; return smoothstep(-f, f, d); }
`;
// opts.badge: sponsor for the chest and back
export function suitMaterial({ badge = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }); m.userData.badge = badge; m.defines = badge ? { BADGE: 1 } : {};
  m.onBeforeCompile = (s) => {
    s.uniforms.badge = { value: badge };
    s.vertexShader = 'attribute vec4 rest; attribute vec3 color2; varying vec4 vRest; varying vec3 vB;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vB = color2;');
    s.fragmentShader = 'varying vec4 vRest; varying vec3 vB; uniform sampler2D badge; float gSheen = 0.;\n' + SUIT + s.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      vec3 A = vColor.rgb, B = vB, P = vRest.xyz; float part = floor(vRest.w * .5 + .002), sky = clamp(vRest.w - part * 2., 0., 1.); vec3 c = A; float rough = .82, seam = 0.;
      if (part < .5) {
        bool sl = isSleeve(P); float s = sleeve(P), z = abs(P.z), yoke = P.y - 1.385 + (P.x > 0. ? .25 * max(0., .09 - z) : 0.);
        float flank = z - mix(.142, .12, smoothstep(1.3, 1.05, P.y)) + abs(P.x + .01) * .16 - .012, leg = z - .118 - (.88 - P.y) * .1 + abs(P.x + .012) * .42 - .015;
        float two = sl ? max(offArm(P) - .012 + abs(P.x) * .35, side(.1 - s) * .1 - .05) : P.y > 1.03 ? max(yoke, flank) : leg; float t = side(two); c = mix(A, B, t);
        c = mix(c, vec3(.92), line(two, .0022) * .85); // piping between the colours
        seam = max(seam, line(P.z, .0014) * step(0., P.x) * step(1.05, P.y)); // zip
        seam = max(seam, .5 * line(abs(P.y - 1.385) - .004, .0006) * float(!sl) * step(P.x, 0.)); if (!sl && P.y < .86) seam = max(seam, .5 * max(line(P.y - .56, .0007), line(P.y - .4, .0007)) * step(0., P.x)); if (sl) seam = max(seam, .6 * line(s - .02, .0009));
        float belt = abs(P.y - 1.035) - .021; if (!sl) { c = mix(c, A * .16 + .012, side(-belt)); if (P.x > 0.) { float bk = max(abs(P.y - 1.035) - .017, z - .026); c = mix(c, vec3(.5, .52, .55), side(-bk)); rough = mix(rough, .3, side(-bk)); } }
        float neck = P.y - 1.497; c = mix(c, A * .35, side(neck)); // collar
        float cuff = sl ? s - .515 : .165 - P.y; c = mix(c, A * .3, side(cuff));
        #ifdef BADGE
        if (!sl && P.y > 1.2) { vec2 uv = P.x > 0. ? vec2(.5 - P.z / .25, (P.y - 1.255) / .094 + .5) : vec2(.5 + P.z / .29, (P.y - 1.3) / .109 + .5); vec4 t = texture2D(badge, clamp(uv, 0., 1.)); if (uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.) c = mix(c, t.rgb, t.a); }
        #endif
      } else if (part < 1.5) { c = mix(B * .82, B * .3, side(P.y - .012) * side(.02 - P.y)); c = mix(c, B * .42, side(-.012 - abs(P.z + .02)) + side(-P.z - .0125) * side(-.02 - P.y) * .75); rough = .74; }
      else if (part < 2.5) { c = mix(B * .7, vec3(.8, .79, .76), side(-.0535 - P.y)); float top = side(P.y - .012); c = mix(c, B * .4, line(P.y - .09, .009) + line(P.y - .01, .002)); if (P.x > .0 && P.x < .1 && P.y > -.045) c = mix(c, vec3(.86), line(mod(P.x + 1., .017) - .0085, .0017) * side(.017 - abs(P.z - .002)) * .8); rough = .5; }
      if (part < 3.) { c *= 1. - seam * .6; c *= .93 + .1 * nz(P * 420.) * (1. - smoothstep(.0008, .003, length(fwidth(P)))); }
      else rough = .62;
      gSheen = part < 1.5 ? 1. : 0.; diffuseColor.rgb = c * mix(.42, 1., sky);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
      if (part < 2.7) { vec3 dx = dFdx(P), dy = dFdy(P); float px = length(abs(dx) + abs(dy)), k = 1. - smoothstep(.006, .02, px); if (k > 0.) { float h0 = cloth(P, part), hx = cloth(P + dx, part) - h0, hy = cloth(P + dy, part) - h0; vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection; vec3 g = sign(det) * (hx * r1 + hy * r2) * k; normal = normalize(abs(det) * normal + g); } }`)
      .replace('#include <opaque_fragment>', 'if (gSheen > 0.) { float e = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.); outgoingLight += diffuseColor.rgb * e * .1; }\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'suit' + (badge ? 1 : 0); return m;
}
const flat = (g, A, B) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), b = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a.set(A, i * 3); b.set(B, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('color2', new THREE.BufferAttribute(b, 3)); return g; };
export function dress(level, A, B) { const from = levels[level], g = new THREE.BufferGeometry(); for (const k of Object.keys(from.attributes)) g.setAttribute(k, from.attributes[k]); g.setIndex(from.index); return flat(g, A, B); }
// Anything that isn't cloth but is drawn with it: it keeps its own colour
export function plainPart(g) { const n = g.attributes.position.count, r = new Float32Array(n * 4); for (let i = 0; i < n; i++) r[i * 4 + 3] = 9; const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) o.setAttribute(k, g.attributes[k]); o.setAttribute('rest', new THREE.BufferAttribute(r, 4)); o.setAttribute('color2', g.attributes.color); let ix = g.index; if (!ix) { const a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i; ix = new THREE.BufferAttribute(a, 1); } o.setIndex(ix); return o; }
// A posed body as a shape that no longer moves
export function frozen(level, bones, root, A, B) {
  const from = levels[level], { position: P, normal: N, skinIndex: S, skinWeight: W, rest } = from.attributes, n = P.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), mats = bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, INVERSE[i]).elements);
  for (let i = 0; i < n; i++) { const x = P.array[i * 3], y = P.array[i * 3 + 1], z = P.array[i * 3 + 2], a = N.array[i * 3], b = N.array[i * 3 + 1], c = N.array[i * 3 + 2]; for (let q = 0; q < 4; q++) { const w = W.array[i * 4 + q] / 255; if (!w) continue; const e = mats[S.array[i * 4 + q]]; for (let k = 0; k < 3; k++) { pos[i * 3 + k] += w * (e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k]); nor[i * 3 + k] += w * (e[k] * a + e[4 + k] * b + e[8 + k] * c); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('rest', rest); g.setIndex(from.index); g.normalizeNormals?.(); return flat(g, A, B);
}
export { makeSkeleton, INVERSE, halfway };

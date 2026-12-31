// The driver's-seat view: drawn as its own layer after motion blur, so it stays sharp at any speed.
// Car space: x forward, y up, z to the driver's right.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft, join, box, rod } from './car.js';
import { TEAMS, logo, mark } from './brands.js';

const V = (...a) => new THREE.Vector3(...a);
export const EYE = V(-0.02, 0.85, 0);
const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); f(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData = { g, c }; return t; };
const BARE = '#26282c'; // carbon before its photo is laid over it
// Lays a material over any shape in the cockpit, seen straight from the side that each spot faces most. One look at one picture: red and green lean the surface, blue lightens it.
// size: metres one picture covers. light, bump, gloss: how much of the photo's shade, relief and shine to use. wear: smudges in the gloss. print: leave lettering and labels alone
function lay(mat, pic, smudge, { size = 0.12, light = 1, bump = 0.5, gloss = 0.2, wear = 0, print = false, two = null, seam = 0x888888 }) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { cP: { value: pic }, cS: { value: smudge }, cK: { value: new THREE.Vector4(1 / size, light, bump, gloss) }, cW: { value: wear }, cTwo: { value: new THREE.Color(two ?? 0) }, cSeam: { value: new THREE.Color(seam) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vL, vO; ${two == null ? '' : 'attribute float mark; varying float vK;'}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vO = normal;' + (two == null ? '' : ' vK = mark;'));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL, vO; uniform sampler2D cP, cS; uniform vec4 cK; uniform float cW; uniform vec3 cTwo, cSeam; uniform mat3 normalMatrix; ${two == null ? '' : 'varying float vK;'}
      vec2 side(vec3 p, vec3 n) { return n.x > max(n.y, n.z) ? p.zy : n.y > n.z ? p.xz : p.xy; }`)
      .replace('#include <map_fragment>', `#include <map_fragment>\nvec3 cn = abs(vO); vec2 cu = side(vL, cn), cx = side(dFdx(vL), cn), cy = side(dFdy(vL), cn); vec3 cT = textureGrad(cP, cu * cK.x, cx * cK.x, cy * cK.x).rgb * 2. - 1.; float only = ${print ? '1. - smoothstep(.045, .11, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)))' : '1.'};
        ${two == null ? '' : 'float ck = fwidth(vK) + .00001; diffuseColor.rgb = mix(cTwo, diffuseColor.rgb, smoothstep(-ck, ck, vK)); diffuseColor.rgb *= 1. - .55 * smoothstep(.0007 + ck, .0003, abs(vK)); diffuseColor.rgb = mix(diffuseColor.rgb, cSeam, .9 * smoothstep(.0005 + ck, .0002, abs(vK - .0024)) * step(.4, fract((vL.y + vL.z * .8) * 300.)) * (1. - smoothstep(.0008, .002, ck)));'}
        cT *= only; diffuseColor.rgb *= max(.1, 1. + cT.b * cK.y); ${wear ? 'float cw = textureGrad(cS, cu * 3.1, cx * 3.1, cy * 3.1).r * cW; diffuseColor.rgb += cw * .012;' : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - cT.b * cK.w, .05, 1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec2 l = cT.rg * cK.z; normal = normalize(normal + normalMatrix * (cn.x > max(cn.y, cn.z) ? vec3(0., l.y, l.x) : cn.y > cn.z ? vec3(l.x, 0., l.y) : vec3(l, 0.))); }')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${wear ? '#ifdef USE_CLEARCOAT\nmaterial.clearcoatRoughness = min(1., material.clearcoatRoughness + cw * .4);\n#else\nmaterial.roughness = min(1., material.roughness + cw * .4);\n#endif' : ''}`);
  };
  mat.customProgramCacheKey = () => `lay${+print}${+!!wear}${+(two != null)}`; return mat;
}

// The driver's own hands, sleeves and legs: public/driver.bin, made by tools/driver.mjs. They arrive once the game is up
let pieces = null; export async function loadDriver() {
  const buf = await (await fetch('driver.bin')).arrayBuffer(); let o = 8; const take = (T, n) => { const a = new T(buf, o, n); o += Math.ceil(a.byteLength / 4) * 4; return a; }, out = {};
  for (const name of ['hand', 'cuff', 'sleeve', 'leg']) { const [n, m] = take(Uint32Array, 2), P = take(Int16Array, n * 3), I = take(Uint16Array, m), K = take(Int8Array, n * 4), S = take(Uint8Array, n), flip = name === 'leg' ? 2 : 0;
    out[name] = [1, -1].map((s) => { const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), mark = new Float32Array(n), col = new Float32Array(n * 3), idx = new Uint16Array(m); for (let i = 0; i < n; i++) { for (let q = 0; q < 3; q++) { const e = q === flip ? s : 1; pos[i * 3 + q] = (P[i * 3 + q] / 32000) * e; nor[i * 3 + q] = (K[i * 4 + q] / 127) * e; } mark[i] = K[i * 4 + 3] / 8000; col.fill((0.15 + 0.85 * (S[i] / 255) ** 1.3) * (flip ? 0.45 : 1), i * 3, i * 3 + 3); }
      for (let i = 0; i < m; i += 3) idx.set(s > 0 ? [I[i], I[i + 1], I[i + 2]] : [I[i], I[i + 2], I[i + 1]], i); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('mark', new THREE.BufferAttribute(mark, 1)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g; }); }
  pieces = out;
}

export function buildCockpit(env, sunDir, team = TEAMS[0], avatar = null, pics, phone = false) {
  const [main, second, accent] = team.trio, [A, B, C, D, E] = team.backers, css = (c) => '#' + c.toString(16).padStart(6, '0'), cream = css(accent), glow = (c) => ((c >> 16) * 0.3 + ((c >> 8) & 255) * 0.55 + (c & 255) * 0.15) / 255, onDark = glow(accent) > 0.45 ? cream : '#f4f1ea', onBody = Math.abs(glow(accent) - glow(main)) > 0.3 ? cream : glow(main) > 0.5 ? '#15171b' : '#f4f1ea';
  const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
  scene.environment = env; scene.environmentIntensity = 1;
  scene.add(new THREE.HemisphereLight(0xbcd0ff, 0x3a3630, 0.35));
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.002; Object.assign(sun.shadow.camera, { left: -0.8, right: 0.8, top: 0.8, bottom: -0.8, near: 0.5, far: 8 }); scene.add(sun, sun.target);
  const std = (o) => new THREE.MeshStandardMaterial(o), phys = ({ clearcoat = 0, clearcoatRoughness, ...o }) => (phone ? std({ ...o, roughness: clearcoat ? Math.min(o.roughness, 0.3) : o.roughness }) : new THREE.MeshPhysicalMaterial({ ...o, clearcoat, clearcoatRoughness: clearcoatRoughness ?? 0 })); // phones get one layer of shine instead of two
  const over = (mat, name, o) => lay(mat, pics[name], pics.smudge, o), twill = { size: 0.045, light: 0.9, bump: 0.55, gloss: 0.15, wear: 1 }; // twenty threads across one picture
  const paint = phys({ color: main, roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03 }), trim = phys({ color: accent, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 });
  const carbon = over(phys({ color: BARE, roughness: 0.42, metalness: 0.5, clearcoat: 0.8, clearcoatRoughness: 0.1 }), 'carbon', twill), matte = over(std({ color: 0x0d0e10, roughness: 0.88 }), 'rubber', { bump: 0.4 }), rubber = over(std({ color: 0x202024, roughness: 0.7 }), 'rubber', { size: 0.09, light: 1.2, bump: 0.9 });
  const metal = std({ color: 0x9aa0a8, roughness: 0.3, metalness: 1 }), suede = over(std({ color: 0x1f1f23, roughness: 0.98 }), 'suede', { light: 1.6, bump: 0.8, gloss: 0 });
  const put = (g, m, p = root) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; p.add(o); return o; }, both = (f) => [f(1), f(-1)];

  // ---- the painted body round the opening: one skin from the inner walls, over a rounded rim, out onto the car ----
  const CX = 0.08, RIM = [[0.86, 0.5], [0.9, 0.56], [0.945, 0.66], [0.968, 0.705], [0.984, 0.726], [1, 0.7345], [1.022, 0.737], [1.06, 0.7355], [1.14, 0.729], [1.28, 0.714], [1.5, 0.684], [1.8, 0.632], [2.1, 0.56]];
  const skinAt = (a, k, out = 0) => { // a: angle round the opening, 0 straight ahead. k: 1 on the rim, less inside, more outside
    const c = Math.cos(a), s = Math.sin(a), p = 2 / 2.7, ahead = c > 0, x = CX + Math.sign(c) * Math.abs(c) ** p * (ahead ? 0.55 : 0.62) * (k > 1 ? 1 + (k - 1) * (ahead ? 1.05 : 0.2) : k), z = Math.sign(s) * Math.abs(s) ** p * 0.268 * (k > 1 ? 1 + (k - 1) * 0.95 : k);
    let i = 0; while (i < RIM.length - 2 && RIM[i + 1][0] < k) i++; const [k0, y0] = RIM[i], [k1, y1] = RIM[i + 1], t = (k - k0) / (k1 - k0); return V(x, y0 + (y1 - y0) * t + 0.026 * Math.max(0, c) ** 2 * Math.min(1, k) + out, z); };
  const grid = (nu, nv, f) => { const pos = [], uv = [], idx = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const q = f(i / nu, j / nv); pos.push(q.x, q.y, q.z); uv.push(i / nu, j / nv); if (i < nu && j < nv) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
  const steps = (k0, k1, n) => { const l = RIM.map((r) => r[0]).filter((k) => k > k0 && k < k1), o = [k0]; for (const k of [...l, k1]) { const a = o[o.length - 1]; for (let i = 1; i <= n; i++) o.push(a + ((k - a) * i) / n); } return o; }, turnA = (u) => (u - 0.5) * 4.6;
  const band = (k0, k1, n) => { const K = steps(k0, k1, n); return grid(84, K.length - 1, (u, v) => skinAt(turnA(u), K[Math.round(v * (K.length - 1))])); };
  put(band(0.9, 2.1, 2), Object.assign(paint, { side: THREE.DoubleSide })); put(band(0.86, 0.9, 1), carbon);
  // Lettering: down the outside of each shoulder and along the inside walls, always the right way up for the driver
  const sign = (id, w, h, ink, f) => { const t = cv(1024, Math.round((1024 * h) / w), (g, W, H) => { g.textBaseline = 'middle'; g.textAlign = 'center'; logo(g, id, W / 2, H / 2, W * 0.96, H * 0.86, { ink }); }), o = new THREE.Mesh(grid(18, 4, f), std({ map: t, transparent: true, roughness: 0.35, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); o.receiveShadow = true; root.add(o); };
  const angleAt = (x) => { let a = 0.02, b = 2.3; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; skinAt(m, 1).x > x ? (a = m) : (b = m); } return a; };
  for (const s of [-1, 1]) { // u runs from left to right as the driver reads it, v from the bottom of the letters up
    const along = (x0, x1, k0, k1) => (u, v) => { const x = s < 0 ? x0 + (x1 - x0) * u : x1 + (x0 - x1) * u, q = skinAt(s * angleAt(x), k0 + (k1 - k0) * v, 0); q.y += 0.0012; q.z -= s * (k1 < 1 ? 0.0012 : 0); return q; };
    sign(s < 0 ? A : E, 0.24, 0.05, onBody, s < 0 ? along(0.21, 0.45, 0.938, 0.964) : along(0.24, 0.47, 0.938, 0.964)); }
  for (const s of [-1, 1]) put(grid(48, 1, (u, v) => skinAt(s * (0.55 + u * 1.5), 1.052 + v * 0.018, 0.0009)), trim); // pinstripe
  // Inside: carbon walls, bulkhead, floor, and the padding beside the driver's head
  put(join(both((s) => loft([[0.62, 0.5, s * 0.232, 0.008, 0.12, 4], [0.3, 0.5, s * 0.24, 0.008, 0.125, 4], [-0.4, 0.5, s * 0.24, 0.008, 0.125, 4]]))), carbon); put(new THREE.PlaneGeometry(0.46, 0.3).rotateY(-Math.PI / 2).translate(0.555, 0.47, 0), carbon);
  put(join(both((s) => loft([[0.06, 0.71, s * 0.236, 0.016, 0.03, 2.4], [-0.1, 0.745, s * 0.226, 0.032, 0.05, 2.4], [-0.45, 0.76, s * 0.215, 0.042, 0.065, 2.4]]))), suede);
  put(box(1.3, 0.02, 0.56, 0.15, 0.36, 0), matte); put(new THREE.CylinderGeometry(0.019, 0.026, 0.3, 18).rotateZ(1.2).translate(0.56, 0.62, 0), matte); // steering column
  put(join(both((s) => [0.46, 0.2, -0.06].map((x) => new THREE.CylinderGeometry(0.0052, 0.0052, 0.004, 14).translate(0, 0, 0).applyMatrix4(new THREE.Matrix4().setPosition(skinAt(s * angleAt(x), 1.09, 0.001))))).flat()), metal);

  // ---- halo: a flattened hoop that spreads into its pillar ----
  const curve = new THREE.CatmullRomCurve3([[-0.48, 0.81, -0.35], [-0.08, 0.955, -0.365], [0.28, 0.992, -0.305], [0.52, 1.0, -0.16], [0.59, 1.0, 0], [0.52, 1.0, 0.16], [0.28, 0.992, 0.305], [-0.08, 0.955, 0.365], [-0.48, 0.81, 0.35]].map((p) => V(...p)));
  const gloss = over(phys({ color: 0x17181c, roughness: 0.36, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }), 'carbon', { ...twill, size: 0.055, light: 0.6 }), UPV = V(0, 1, 0);
  put(grid(96, 22, (u, v) => { const p = curve.getPointAt(u), t = curve.getTangentAt(u), side = V().crossVectors(t, UPV).normalize(), up = V().crossVectors(side, t).normalize(), a = v * 6.28319, c = Math.cos(a), s = Math.sin(a), e = 2 / 2.5; return p.addScaledVector(side, Math.sign(c) * Math.abs(c) ** e * 0.031).addScaledVector(up, Math.sign(s) * Math.abs(s) ** e * 0.041); }), gloss).name = 'halo';
  const post = []; { const mix3 = (a, b, t) => a + (b - a) * t, wide = (t) => 0.0128 + 0.105 * Math.exp(-t * 15) + 0.02 * Math.exp(-t * 5.5), pillar = (t0, t1, n, grow = 0) => grid(n, 18, (u, v) => { const t = mix3(t0, t1, u), a = v * 6.28319, c = Math.cos(a), s = Math.sin(a), e = 2 / 2.6; return V(mix3(0.588, 0.86, t ** 1.05) + Math.sign(s) * Math.abs(s) ** e * (mix3(0.026, 0.036, t) + grow), mix3(0.985, 0.735, t), Math.sign(c) * Math.abs(c) ** e * (wide(t) + grow)); });
    post.push(put(pillar(0, 0.72, 40), gloss), put(pillar(0.7, 1, 8, 0.0014), paint)); put(loft([[0.9, 0.755, 0, 0.02, 0.03, 3], [0.84, 0.76, 0, 0.026, 0.036, 3], [0.8, 0.752, 0, 0.024, 0.03, 3]]), paint);
    put(new THREE.CylinderGeometry(0.0105, 0.0105, 0.012, 20).rotateZ(Math.PI / 2).translate(0.785, 0.765, 0), matte); put(new THREE.SphereGeometry(0.0078, 16, 10).translate(0.7805, 0.765, 0), phys({ color: 0x05060a, roughness: 0.04, clearcoat: 1 })); } // forward camera
  for (const [id, u0, u1] of [[C, 0.285, 0.415], [D, 0.585, 0.715]]) { // sponsors on the inner face, either side of the mirror
    const t = cv(1024, 192, (g) => { g.textBaseline = 'middle'; g.textAlign = 'center'; logo(g, id, 512, 98, 960, 150, { ink: onDark }); });
    const o = new THREE.Mesh(grid(24, 2, (u, v) => { const w = u0 + (u1 - u0) * u, p = curve.getPointAt(w), tn = curve.getTangentAt(w), inn = V().crossVectors(UPV, tn).normalize(); if (inn.dot(V(EYE.x - p.x, 0, EYE.z - p.z)) < 0) inn.negate(); return p.addScaledVector(inn, 0.0325).add(V(0, (v - 0.5) * 0.044 - 0.004, 0)); }), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, color: 0x9a9a9a, depthWrite: false })); root.add(o); }

  // ---- mirrors ----
  const rt = new THREE.WebGLRenderTarget(1024, 280, { type: THREE.HalfFloatType, samples: 0 }), rear = new THREE.PerspectiveCamera(17, 1024 / 280, 0.5, 9000);
  for (const s of [-1, 1]) {
    const m = new THREE.Group(); m.position.set(0.74, 0.765, s * 0.535); m.rotation.y = s * 0.42; root.add(m); // glass faces back towards the driver
    put(loft([[0.05, 0, 0, 0.07, 0.02, 3], [0.02, 0, 0, 0.098, 0.036, 3.6], [-0.012, 0, 0, 0.104, 0.041, 4]]), paint, m);
    put(box(0.05, 0.007, 0.235, 0.005, 0.052, 0), carbon, m); put(join([rod([0, 0.04, -0.08], [0, 0.052, -0.08], 0.005), rod([0, 0.04, 0.08], [0, 0.052, 0.08], 0.005)]), carbon, m);
    put(loft([[-0.0125, 0, 0, 0.099, 0.0365, 4], [-0.0145, 0, 0, 0.099, 0.0365, 4]]), matte, m);
    const g = new THREE.PlaneGeometry(0.186, 0.064, 1, 1).rotateY(-Math.PI / 2).translate(-0.0155, 0, 0), u = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < u.count; i++) { const x = (P.getZ(i) / 0.186 + 0.5) * 0.5 + (s > 0 ? 0.5 : 0); u.setX(i, 1 - x); } // mirrored, each side shows its own half
    const glass = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xd4dbe0 })); m.add(glass);
    put(join([rod([0.72, 0.735, s * 0.47], [0.62, 0.655, s * 0.38], 0.009), rod([0.76, 0.735, s * 0.49], [0.72, 0.62, s * 0.4], 0.008)]), carbon);
  }

  { // Rear-view mirror, set into the middle of the halo: one wide picture of everything behind
    const m = new THREE.Group(); m.position.set(0.506, 0.99, 0); m.rotation.z = -0.24; root.add(m); const W = 0.2, H = 0.0547;
    const frame = (w, h, r) => { const q = new THREE.Shape(); q.moveTo(-w + r, -h); q.lineTo(w - r, -h); q.quadraticCurveTo(w, -h, w, -h + r); q.lineTo(w, h - r); q.quadraticCurveTo(w, h, w - r, h); q.lineTo(-w + r, h); q.quadraticCurveTo(-w, h, -w, h - r); q.lineTo(-w, -h + r); q.quadraticCurveTo(-w, -h, -w + r, -h); return q; };
    put(new THREE.ExtrudeGeometry(frame(W / 2 + 0.005, H / 2 + 0.005, 0.014), { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 3 }).rotateY(-Math.PI / 2).translate(0.013, 0, 0), carbon, m);
    const g = new THREE.ShapeGeometry(frame(W / 2, H / 2, 0.01), 8).rotateY(-Math.PI / 2), u = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, 0.5 - P.getZ(i) / W, P.getY(i) / H + 0.5);
    const glass = new THREE.Mesh(g.translate(-0.0045, 0, 0), new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xdfe6ea })); glass.name = 'mirror'; m.add(glass);
  }

  // ---- steering wheel (its own space: x right, y up, z towards the driver) ----
  const tilt = 0.4, mount = new THREE.Group(), wheel = new THREE.Group(); mount.matrixAutoUpdate = false;
  mount.matrix.makeBasis(V(0, 0, 1), V(Math.sin(tilt), Math.cos(tilt), 0), V(-Math.cos(tilt), Math.sin(tilt), 0)).setPosition(0.425, 0.676, 0); root.add(mount); mount.add(wheel);
  put(new THREE.CylinderGeometry(0.024, 0.03, 0.09, 20).rotateX(Math.PI / 2).translate(0, 0, -0.06), metal, mount);
  const sh = new THREE.Shape(); { const R = [[0.07, 0.08], [0.108, 0.073], [0.136, 0.056], [0.142, 0.03], [0.128, 0.011], [0.101, 0.001], [0.091, -0.012], [0.088, -0.06], [0.068, -0.098], [0.032, -0.111]], P = [...R, ...R.map(([x, y]) => [-x, y]).reverse()], r = 0.32; P.forEach((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], s = [p[0] + (a[0] - p[0]) * r, p[1] + (a[1] - p[1]) * r], e = [p[0] + (b[0] - p[0]) * r, p[1] + (b[1] - p[1]) * r]; i ? sh.lineTo(...s) : sh.moveTo(...s); sh.quadraticCurveTo(p[0], p[1], ...e); }); sh.closePath(); }
  put(new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: true, bevelSize: 0.0035, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 6 }).translate(0, 0, -0.014), carbon, wheel);
  // Every printed cap and dial is a cell of one picture, so all of them are drawn in one go
  const CAPS = [[-0.1165, 0.0505, 0.0118, '#1f9d57', 'N', '#04150b'], [0.1165, 0.0505, 0.0118, '#ef5a24', 'P', '#170602'], [-0.0875, 0.0625, 0.0068, '#f4f1ea', 'R', '#c22318'], [0.0875, 0.0625, 0.0068, '#f2c51f', 'OT', '#1a1503'], [-0.0905, 0.0425, 0.0068, '#2f6fd6', 'T', '#fff'], [0.0905, 0.0425, 0.0068, '#5b46c9', 'D', '#fff'], [-0.111, 0.0265, 0.0068, '#d9382b', '−', '#fff'], [0.111, 0.0265, 0.0068, '#2fae5a', '+', '#04150b'], [-0.083, 0.0215, 0.0074, '#1c7f74', 'OK', '#eafff5'], [0.083, 0.0215, 0.0074, '#f4f1ea', 'OIL', '#c22318']];
  const rainbow = ['#e33d2c', '#f08a1d', '#f2c51f', '#2fae5a', '#2f6fd6', '#7a4fd0', '#f4f1ea', '#e33d2c', '#f08a1d', '#f2c51f', '#2fae5a', '#2f6fd6'], DIALS = [[0, -0.036, 0.0208, rainbow, 'BIAS'], [-0.046, -0.033, 0.0148, ['#1a1b1f', '#c9302a', '#1a1b1f', '#2f6fd6'], 'MAP'], [0.046, -0.033, 0.0148, ['#f4f1ea', '#c9302a', '#f4f1ea', '#8d97a3'], 'MODE'], [-0.0575, -0.0685, 0.0162, ['#ef8c1f', '#f2b542'], 'DIFF'], [0.0575, -0.0685, 0.0162, ['#2a8f3f', '#2f6fd6', '#7a4fd0'], 'ENG'], [0, -0.0835, 0.0152, ['#f4f1ea', '#e33d2c', '#f4f1ea', '#f2c51f', '#f4f1ea', '#2fae5a'], 'BRK']];
  const atlas = cv(1024, 1024, (g) => { g.fillStyle = '#0a0b0d'; g.fillRect(0, 0, 1024, 1024); g.textAlign = 'center'; g.textBaseline = 'middle'; const cell = (i) => [(i % 4) * 256 + 128, (i >> 2) * 256 + 128];
    CAPS.forEach(([, , , c, l, ink], i) => { const [x, y] = cell(i); g.fillStyle = '#0c0d10'; g.beginPath(); g.arc(x, y, 126, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(x, y, 104, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 5; g.beginPath(); g.arc(x, y, 92, 0, 7); g.stroke(); g.fillStyle = ink; g.font = `900 ${l.length > 2 ? 82 : l.length > 1 ? 104 : 150}px Arial, sans-serif`; g.fillText(l, x, y + 8); });
    DIALS.forEach(([, , , cols, l], i) => { const [x, y] = cell(10 + i), n = 12; for (let k = 0; k < n; k++) { const a = (k / n) * 6.28319 - 1.5708; g.fillStyle = cols[k % cols.length]; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 125, a - 0.2619, a + 0.2719); g.fill(); g.save(); g.translate(x + Math.cos(a) * 100, y + Math.sin(a) * 100); g.rotate(a + 1.5708); g.fillStyle = /1a1b1f|c9302a|2f6fd6|7a4fd0|e33d2c|2a8f3f/.test(cols[k % cols.length]) ? '#fff' : '#111'; g.font = '900 40px Arial, sans-serif'; g.fillText(l === 'MODE' ? 'QRSWDECLFXPT'[k] : String(k + 1), 0, 3); g.restore(); } g.strokeStyle = '#0a0b0d'; g.lineWidth = 6; g.beginPath(); g.arc(x, y, 74, 0, 7); g.stroke(); if (!i) { g.fillStyle = css(second); g.beginPath(); g.arc(x, y, 72, 0, 7); g.fill(); mark(g, team.id, x, y, 88, Math.abs(glow(accent) - glow(second)) > 0.25 ? cream : glow(second) > 0.5 ? '#15171b' : '#f4f1ea', css(second)); } else { g.fillStyle = '#0e0f12'; g.beginPath(); g.arc(x, y, 72, 0, 7); g.fill(); } }); });
  const disc = (i, x, y, z, r, n = 32) => { const g = new THREE.CircleGeometry(r, n), u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, ((i % 4) + u.getX(k)) / 4, 1 - ((i >> 2) + 1 - u.getY(k)) / 4); return g.translate(x, y, z); }, capM = phys({ map: atlas, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.12 }), ribs = (r, h, n) => { const g = new THREE.CylinderGeometry(r, r * 1.06, h, n * 2, 1).toNonIndexed(), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const k = Math.round((Math.atan2(P.getZ(i), P.getX(i)) / 6.28319) * n * 2), q = k & 1 ? 0.93 : 1; P.setX(i, P.getX(i) * q); P.setZ(i, P.getZ(i) * q); } g.computeVertexNormals(); return g; };
  const cyl = (r0, r1, h, x, y, z, n = 28) => new THREE.CylinderGeometry(r0, r1, h, n).rotateX(Math.PI / 2).translate(x, y, z);
  put(mergeGeometries([...CAPS.map(([x, y, r], i) => disc(i, x, y, 0.0212, r * 0.93)), ...DIALS.map(([x, y, r], i) => disc(10 + i, x, y, 0.0168, r, 48))]), capM, wheel);
  put(join([...CAPS.map(([x, y, r]) => cyl(r * 0.94, r, 0.0088, x, y, 0.0167)), ...DIALS.map(([x, y, r]) => cyl(r, r * 1.02, 0.0042, x, y, 0.0146, 40)), ...DIALS.slice(1).map(([x, y, r]) => ribs(r * 0.56, 0.0105, 14).rotateX(Math.PI / 2).translate(x, y, 0.0215))]), rubber, wheel);
  DIALS.slice(1).forEach(([x, y, r], i) => { const a = [0.5, -0.7, 0.9, -0.35, 0.15][i], turned = (g, z) => g.rotateZ(a).translate(x, y, z); put(turned(new THREE.BoxGeometry(r * 0.34, r * 1.12, 0.007), 0.029), matte, wheel); put(turned(new THREE.BoxGeometry(r * 0.08, r * 0.52, 0.0008).translate(0, r * 0.28, 0), 0.0329), std({ color: 0xf4f1ea, roughness: 0.6 }), wheel); });
  // Brass thumbwheels, toggles, screws and little lamps
  const brass = std({ color: 0xc08a35, roughness: 0.3, metalness: 1 }), wheelie = (x, y, tiltZ) => [0, 1].map((k) => ribs(0.0068, 0.0062, 9).rotateZ(Math.PI / 2).translate((k - 0.5) * 0.0078, 0, 0).rotateZ(tiltZ).translate(x + (k - 0.5) * 0.0, y, 0.0125));
  put(join([...wheelie(-0.0775, -0.0175, 1.5708), ...wheelie(0.0775, -0.0175, 1.5708)]), brass, wheel);
  put(join([[-0.0275, -0.0635], [0.0275, -0.0635], [-0.071, -0.043], [0.071, -0.043], [-0.024, -0.101], [0.024, -0.101], [-0.127, 0.036], [0.127, 0.036], [-0.1, 0.0745], [0.1, 0.0745]].map(([x, y]) => cyl(0.0021, 0.0024, 0.003, x, y, 0.0135, 12))), metal, wheel);
  put(join([-0.0275, 0.0275].flatMap((x) => [cyl(0.0042, 0.0046, 0.005, x, -0.0755, 0.0145, 16), new THREE.CylinderGeometry(0.0013, 0.0019, 0.013, 10).rotateX(Math.PI / 2 - 0.5).translate(x, -0.0725, 0.0215)])), metal, wheel);
  { const g = new THREE.SphereGeometry(0.0021, 10, 6).scale(1, 1, 0.6); for (const [c, l] of [[0xe8e6df, [[-0.0705, 0.059], [-0.0705, 0.05], [-0.0705, 0.041], [0.0705, 0.059], [0.0705, 0.05], [0.0705, 0.041]]], [0x2fae5a, [[-0.103, 0.0635], [0.0745, 0.009]]], [0xe33d2c, [[0.103, 0.0635]]], [0x2f6fd6, [[-0.0745, 0.009], [-0.1, 0.0525]]], [0xf2c51f, [[0.1, 0.0525]]]]) put(join(l.map(([x, y]) => g.clone().translate(x, y, 0.0132))), phys({ color: c, roughness: 0.25, clearcoat: 1 }), wheel); }
  { const S = 6400, W = 0.292, H = 0.2, w = Math.round(W * S), h = Math.round(H * S), tx = (x) => (x + W / 2) * S, ty = (y) => (0.085 - y) * S;
    const face = cv(w, h, (g) => { g.fillStyle = BARE; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e9e6de'; const say = (t, x, y, s = 26) => { g.font = `700 ${s}px Arial, sans-serif`; g.fillText(t, tx(x), ty(y)); };
      say('PIT', 0.1035, 0.0385, 22); say('REV', -0.0875, 0.0525, 20); say('BOOST', 0.0875, 0.0525, 20); say('TALK', -0.0905, 0.0325, 20); say('DRINK', 0.0905, 0.0325, 20); say('MAP', -0.0675, -0.0265, 30); say('MODE', 0.0675, -0.0265, 28); say('DIFF', -0.0335, -0.0545, 26); say('ENG', 0.0335, -0.0545, 26); say('BIAS', -0.026, -0.0165, 26); say('BRK', -0.0205, -0.0935, 24); say('P', -0.0275, -0.0855, 24); say('S', 0.0275, -0.0855, 24);
      g.strokeStyle = 'rgba(233,230,222,.35)'; g.lineWidth = 3; for (const [x, y, r] of DIALS) { g.beginPath(); g.arc(tx(x), ty(y), (r + 0.0016) * S, 0, 7); g.stroke(); } });
    const g = new THREE.ShapeGeometry(sh, 8), u = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, P.getX(i) / W + 0.5, 1 - (0.085 - P.getY(i)) / H); g.translate(0, 0, 0.0125); const o = put(g, over(phys({ map: face, roughness: 0.42, metalness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.12 }), 'carbon', { ...twill, size: 0.036, print: true }), wheel); o.castShadow = false; }
  { const q = new THREE.Shape(), w = 0.0655, h = 0.0405, r = 0.006; q.moveTo(-w + r, -h); q.lineTo(w - r, -h); q.quadraticCurveTo(w, -h, w, -h + r); q.lineTo(w, h - r); q.quadraticCurveTo(w, h, w - r, h); q.lineTo(-w + r, h); q.quadraticCurveTo(-w, h, -w, h - r); q.lineTo(-w, -h + r); q.quadraticCurveTo(-w, -h, -w + r, -h); put(new THREE.ExtrudeGeometry(q, { depth: 0.004, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2 }).translate(0, 0.0325, 0.0118), matte, wheel); }
  const shot = cv(768, 416, () => {}), screen = new THREE.Mesh(new THREE.PlaneGeometry(0.122, 0.066).translate(0, 0.0295, 0.0173), over(std({ color: 0x030304, roughness: 0.1, emissive: 0xd8d8d8, emissiveMap: shot, envMapIntensity: 0.5 }), 'rubber', { light: 0, bump: 0, gloss: 0, wear: 0.35 })); wheel.add(screen);
  const leds = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0028, 10, 6).scale(1, 1, 0.6), new THREE.MeshBasicMaterial(), 15), lm = new THREE.Matrix4(), lc = new THREE.Color(); for (let i = 0; i < 15; i++) { leds.setMatrixAt(i, lm.makeTranslation((i - 7) * 0.0078, 0.0676, 0.0176)); leds.setColorAt(i, lc.setRGB(0.02, 0.02, 0.02)); } leds.frustumCulled = false; wheel.add(leds);
  // Rubber grips and shift paddles
  const grip = (s) => new THREE.CatmullRomCurve3([[0.13, 0.05, -0.006], [0.1385, 0.032, -0.003], [0.141, 0.008, 0.0], [0.1395, -0.022, 0.001], [0.1295, -0.056, 0], [0.105, -0.077, -0.003], [0.082, -0.078, -0.005]].map(([x, y, z]) => V(s * x, y, z)));
  put(join(both((s) => new THREE.TubeGeometry(grip(s), 48, 0.0148, 16))), rubber, wheel);
  put(join(both((s) => box(0.05, 0.05, 0.003, s * 0.106, 0.0, -0.034, 0, 0))), carbon, wheel);

  // ---- the driver ----
  const suitC = avatar ? avatar.suit[0] : main, gloveC = avatar ? avatar.suit[1] : second, wrists = [], arms = [], worn = (o, name, how) => over(std({ vertexColors: true, ...o }), name, how);
  for (const s of [-1, 1]) { const w = new THREE.Object3D(); w.position.set(s * 0.166, -0.07, 0.054); wheel.add(w); wrists.push(w); const arm = new THREE.Group(); root.add(arm); arms.push({ arm, elbow: V(0.0, 0.5, s * 0.275) }); }
  // On an upright phone the pillar would hide the car ahead, so there it is see-through, as it is for two eyes
  let glassy = null, faint = null; const seeThrough = (on) => { if (glassy === on) return; glassy = on; faint ||= std({ color: 0x14161a, roughness: 0.6, transparent: true, opacity: 0.3, depthWrite: false }); post.forEach((o, i) => { o.material = on ? faint : i ? paint : gloss; o.castShadow = !on; }); };
  let dressed = false; function wear() { // puts the sculpted pieces on as soon as they are here
    if (dressed || !pieces) return; dressed = true; const cloth = { size: 0.085, light: 0.75, bump: 0.9, gloss: 0 };
    const glove = worn({ color: 0x4b4a49, roughness: 0.95 }, 'cloth', { ...cloth, two: 0x26272c, seam: gloveC }), cuff = worn({ color: 0x4b4a49, roughness: 0.95 }, 'cloth', cloth), suit = worn({ color: suitC, roughness: 0.93 }, 'cloth', { ...cloth, size: 0.12, light: 0.5 });
    [-1, 1].forEach((s, k) => { const q = s > 0 ? 0 : 1; put(pieces.hand[q], glove, wheel); put(pieces.cuff[q], cuff, arms[k].arm); put(pieces.sleeve[q], suit, arms[k].arm); put(pieces.leg[q], suit);
      put(new THREE.TorusGeometry(0.0445, 0.0015, 6, 48).scale(1.02, 0.96, 1).rotateX(Math.PI / 2).translate(0, 0.1535, 0), std({ color: gloveC, roughness: 0.8 }), arms[k].arm);
      const tag = cv(256, 96, (g) => { g.fillStyle = css(gloveC); g.fillRect(0, 0, 256, 96); g.translate(256, 96); g.rotate(Math.PI); g.textBaseline = 'middle'; g.textAlign = 'center'; logo(g, C, 128, 48, 220, 56, { ink: glow(gloveC) > 0.5 ? '#15171b' : '#f4f1ea' }); }); put(new THREE.CylinderGeometry(0.0462, 0.0442, 0.022, 20, 1, true, -0.55, 1.1).translate(0, 0.118, 0), over(std({ map: tag, roughness: 0.85, side: THREE.DoubleSide }), 'cloth', cloth), arms[k].arm).castShadow = false; });
  }

  // ---- live parts ----
  let turn = 0, lastDraw = 0, lastRpm = -1; const head = { x: 0, y: 0, roll: 0, yaw: 0 }, a = V(), b = V(), d = V(), q = new THREE.Quaternion(), upY = V(0, 1, 0), face = V(), m3 = new THREE.Matrix4();
  function drawScreen(i) {
    const { g } = shot.userData, W = 768, H = 416, say = (t, x, y, size, col = '#f4f1ea', align = 'left', w = 800) => { g.textAlign = align; g.fillStyle = col; g.font = `${w} ${size}px "Arial Narrow", Arial, sans-serif`; g.fillText(t, x, y); }; g.fillStyle = '#04050700'; g.fillStyle = '#040507'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle';
    if (i.rpm > 0.96) { g.fillStyle = '#2a5fc4'; g.fillRect(274, 14, 220, 226); } say(i.gear, 384, 134, 250, '#fff', 'center', 900);
    say(i.kmh, 22, 58, 84); say('KM/H', 24, 112, 24, '#8d97a3'); say(i.lap, 22, 172, 50); say('LAP', 24, 212, 24, '#8d97a3');
    say(i.delta || '-', W - 22, 58, 66, i.up ? '#5ee08a' : i.delta ? '#ff7d62' : '#8d97a3', 'right'); say('DELTA', W - 24, 112, 24, '#8d97a3', 'right'); say(i.rival || '-', W - 22, 172, 50, '#f2b542', 'right'); say('RIVAL', W - 24, 212, 24, '#8d97a3', 'right');
    const bar = (x, y, w, h, v, c, l, right) => { g.fillStyle = '#171b21'; g.fillRect(x, y, w, h); g.fillStyle = c; g.fillRect(right ? x + w * (1 - v) : x, y, w * v, h); say(l, right ? x + w - 12 : x + 12, y + h / 2 + 2, h * 0.62, v > 0.16 ? '#0a0b0d' : '#c9d0d8', right ? 'right' : 'left', 900); };
    bar(22, 262, W - 44, 58, i.ers, i.boost ? '#fff3c4' : '#f2c51f', 'BOOST'); bar(22, 340, 354, 50, Math.max(0, -i.pedal), '#e8402e', 'BRAKE', true); bar(392, 340, 354, 50, Math.max(0, i.pedal), '#38c172', 'GAS'); shot.needsUpdate = true;
  }
  return {
    scene, root, rt, rear, wear, seeThrough,
    reset() { head.x = head.y = head.roll = head.yaw = 0; turn = 0; },
    // c: car state; g: sideways and forwards push in m/s²; i: what the screen shows
    update(dt, now, c, g, i) {
      const e = 1 - Math.exp(-dt * 14); turn += (c.steer * 1.05 - turn) * e; wheel.rotation.z = -turn;
      const h = 1 - Math.exp(-dt * 6), rough = (c.off ? 0.006 : 0.0009) * Math.min(1, c.vx / 40) + (i.kerb ? 0.0028 : 0);
      head.x += (-g.side * 0.0011 - head.x) * h; head.y += (-g.fwd * 0.0007 - head.y) * h; head.roll += (g.side * 0.0011 - head.roll) * h; head.yaw += (c.steer * 0.075 - head.yaw) * h;
      head.jx = Math.sin(now * 0.073) * rough; head.jy = Math.sin(now * 0.097 + 1) * rough;
      wheel.position.set(head.jy * 0.4, head.jx * 0.4, 0); root.updateMatrixWorld(); sun.target.position.set(0.3, 0.7, 0).applyMatrix4(root.matrixWorld); sun.position.copy(sun.target.position).addScaledVector(sunDir, 4); sun.target.updateMatrixWorld();
      arms.forEach(({ arm, elbow }, k) => { root.worldToLocal(wrists[k].getWorldPosition(a)); b.copy(elbow); d.copy(b).sub(a).normalize(); arm.position.copy(a); face.copy(EYE).sub(a); face.addScaledVector(d, -face.dot(d)).normalize(); const side = upY.clone().crossVectors(d, face); m3.makeBasis(side, d, face); arm.quaternion.setFromRotationMatrix(m3); });
      if (Math.abs(i.rpm - lastRpm) > 0.01) { lastRpm = i.rpm; const lit = Math.round(((i.rpm - 0.72) / 0.26) * 15), flash = i.rpm > 0.985; for (let k = 0; k < 15; k++) { if (k < lit) k < 5 ? lc.setRGB(0.02, 1.15, 0.12) : k < 10 ? lc.setRGB(1.7, 0.02, 0.01) : lc.setRGB(0.03, 0.14, 2.3); else lc.setRGB(0.025, 0.025, 0.03); if (flash) lc.setRGB(0.12, 0.3, 3.2); leds.setColorAt(k, lc); } leds.instanceColor.needsUpdate = true; }
      if (now - lastDraw > 66) { lastDraw = now; drawScreen(i); }
    },
    head,
  };
}

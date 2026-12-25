// The driver's-seat view: drawn as its own layer after motion blur, so it stays sharp at any speed.
// Car space: x forward, y up, z to the driver's right.
import * as THREE from 'three';
import { loft, join, box, rod } from './car.js';
import { TEAMS, logo, mark } from './brands.js';

const V = (...a) => new THREE.Vector3(...a);
export const EYE = V(-0.02, 0.85, 0);
const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); f(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData = { g, c }; return t; };
const weave = (g, w, h, s = 6) => { g.fillStyle = '#15171a'; g.fillRect(0, 0, w, h); for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) { const k = (x + y) % 4 < 2; g.fillStyle = k ? '#212429' : '#0f1113'; g.fillRect(x * s, y * s, s, s); } };

export function buildCockpit(env, sunDir, team = TEAMS[0], avatar = null) {
  const [main, second, accent] = team.trio, [A, B, C, D, E] = team.backers, css = (c) => '#' + c.toString(16).padStart(6, '0'), cream = css(accent);
  const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
  scene.environment = env; scene.environmentIntensity = 1;
  scene.add(new THREE.HemisphereLight(0xbcd0ff, 0x3a3630, 0.35));
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.002; Object.assign(sun.shadow.camera, { left: -0.8, right: 0.8, top: 0.8, bottom: -0.8, near: 0.5, far: 8 }); scene.add(sun, sun.target);
  const std = (o) => new THREE.MeshStandardMaterial(o), phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const cw = cv(256, 256, (g, w, h) => weave(g, w, h, 8)); cw.wrapS = cw.wrapT = THREE.RepeatWrapping;
  const paint = phys({ color: main, roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03 }), trim = phys({ color: accent, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 });
  const carbon = phys({ color: 0x17191c, roughness: 0.42, metalness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.18 }), matte = std({ color: 0x0d0e10, roughness: 0.92 }), rubber = std({ color: 0x141416, roughness: 0.78 });
  const metal = std({ color: 0x9aa0a8, roughness: 0.3, metalness: 1 }), suede = std({ color: 0x1b1b1e, roughness: 1 });
  const put = (g, m, p = root) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; p.add(o); return o; }, both = (f) => [f(1), f(-1)];

  // ---- tub: scuttle, side walls, padding ----
  put(loft([[0.74, 0.48, 0, 0.345, 0.236, 3.4], [0.62, 0.48, 0, 0.36, 0.246, 3.4], [0.53, 0.47, 0, 0.362, 0.244, 3.4]]), carbon);
  put(join(both((s) => loft([[0.7, 0.59, s * 0.325, 0.05, 0.115, 3], [0.4, 0.6, s * 0.335, 0.052, 0.12, 3], [0.05, 0.615, s * 0.34, 0.056, 0.125, 3], [-0.5, 0.63, s * 0.34, 0.06, 0.13, 3]]))), paint);
  put(join(both((s) => loft([[0.6, 0.6, s * 0.288, 0.012, 0.112, 4], [0.3, 0.61, s * 0.294, 0.014, 0.118, 4], [-0.4, 0.635, s * 0.29, 0.02, 0.125, 4]]))), carbon);
  put(join(both((s) => loft([[0.2, 0.7, s * 0.275, 0.022, 0.035, 2.4], [0, 0.735, s * 0.262, 0.036, 0.055, 2.4], [-0.4, 0.75, s * 0.25, 0.045, 0.07, 2.4]]))), suede);
  put(box(1.1, 0.02, 0.62, 0.05, 0.36, 0), matte);
  // Inner walls: carbon panels with seams, rivets, switches and labels
  for (const s of [-1, 1]) {
    const t = cv(2048, 512, (g, w, h) => { weave(g, w, h, 11); const sh = g.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, 'rgba(255,255,255,.10)'); sh.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = sh; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#050607'; g.lineWidth = 7; for (const x of [560, 1330]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 50, h); g.stroke(); } g.beginPath(); g.moveTo(0, 60); g.lineTo(w, 60); g.stroke();
      for (let x = 50; x < w; x += 128) { g.fillStyle = '#07080a'; g.beginPath(); g.arc(x, 30, 11, 0, 7); g.fill(); g.fillStyle = '#8c9299'; g.beginPath(); g.arc(x - 1, 28, 7, 0, 7); g.fill(); }
      g.textBaseline = 'middle'; g.textAlign = 'center'; const X = (x) => (s > 0 ? x : w - x); // same distance from the driver on both sides
      g.fillStyle = '#e23a2a'; g.fillRect(X(1560) - 90, 120, 180, 84); g.fillStyle = '#fff'; g.font = '900 58px Arial, sans-serif'; g.fillText(s > 0 ? 'FIRE' : 'RADIO', X(1560), 164, 160); g.fillStyle = '#ffd21a'; g.fillRect(X(1140) - 90, 120, 180, 84); g.fillStyle = '#14161a'; g.fillText('NO LIFT', X(1140), 164, 160); logo(g, A, X(1350), 335, 560, 100, { ink: 'rgba(255,241,220,.85)' }); logo(g, E, X(760), 335, 330, 80, { ink: 'rgba(255,241,220,.6)' }); });
    const p = new THREE.PlaneGeometry(0.92, 0.222); if (s > 0) p.rotateY(Math.PI); p.translate(0.07, 0.605, s * 0.27); put(p, phys({ map: t, roughness: 0.45, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.2 }));
    put(join([0.36, 0.31].map((x) => new THREE.CylinderGeometry(0.011, 0.013, 0.012, 16).rotateX(Math.PI / 2).translate(x, 0.565, s * 0.264))), metal);
    put(join([0.36, 0.31].map((x) => rod([x, 0.565, s * 0.262], [x + 0.004, 0.578, s * 0.24], 0.0035))), trim);
  }
  { const m = phys({ map: cw, roughness: 0.5, metalness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.3 }); cw.repeat.set(3, 1.5); put(new THREE.PlaneGeometry(0.56, 0.32).rotateY(-Math.PI / 2).translate(0.505, 0.52, 0), m); }
  put(join(both((s) => [0.5, 0.36, 0.22].map((x) => new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 10).translate(x, 0.724, s * 0.312))).flat()), metal);
  // A thin aerial and airflow sensor on the scuttle
  put(join([rod([0.95, 0.66, 0], [0.95, 0.8, 0], 0.003), rod([0.9, 0.66, 0], [0.99, 0.66, 0], 0.006)]), matte);

  // ---- halo ----
  const curve = new THREE.CatmullRomCurve3([[-0.45, 0.8, -0.34], [-0.05, 0.95, -0.35], [0.3, 0.985, -0.285], [0.52, 0.985, -0.14], [0.575, 0.982, 0], [0.52, 0.985, 0.14], [0.3, 0.985, 0.285], [-0.05, 0.95, 0.35], [-0.45, 0.8, 0.34]].map((p) => V(...p)));
  { const n = 72, m = 14, pos = [], idx = [], uv = []; for (let i = 0; i <= n; i++) { const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n), side = V().crossVectors(t, V(0, 1, 0)).normalize(), up = V().crossVectors(side, t).normalize(); for (let j = 0; j < m; j++) { const a = (j / m) * 6.28319, q = p.clone().addScaledVector(side, Math.cos(a) * 0.036).addScaledVector(up, Math.sin(a) * 0.029); pos.push(q.x, q.y, q.z); uv.push(i / 4, j / m); if (i < n) { const k = i * m + j, k2 = i * m + ((j + 1) % m); idx.push(k, k + m, k2, k2, k + m, k2 + m); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const h = put(g, phys({ color: 0x14161b, roughness: 0.34, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, side: THREE.DoubleSide })); h.name = 'halo'; }
  { // Lettering that follows the inside of the halo
    const t = cv(2048, 96, (g, w, h) => { g.clearRect(0, 0, w, h); g.textBaseline = 'middle'; g.textAlign = 'center'; logo(g, C, 585, 50, 300, 52, { ink: cream }); logo(g, team.id, 1024, 50, 390, 52, { ink: cream }); logo(g, D, 1465, 50, 300, 52, { ink: cream }); g.fillStyle = css(second); g.fillRect(770, 28, 9, 44); g.fillRect(786, 28, 9, 44); g.fillRect(1250, 28, 9, 44); g.fillRect(1266, 28, 9, 44); });
    const n = 60, pos = [], uv = [], idx = []; for (let i = 0; i <= n; i++) { const u = 0.22 + (0.56 * i) / n, p = curve.getPointAt(u), tn = curve.getTangentAt(u), inn = V().crossVectors(V(0, 1, 0), tn).normalize(); if (inn.dot(V(EYE.x - p.x, 0, EYE.z - p.z)) < 0) inn.negate(); for (const [k, y] of [[0, -0.021], [1, 0.021]]) { pos.push(p.x + inn.x * 0.0385, p.y + y - 0.004, p.z + inn.z * 0.0385); uv.push(i / n, k); } if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, color: 0xb8b8b8, depthWrite: false })); root.add(o); }
  const strut = new THREE.Mesh(rod([0.585, 0.965, 0], [0.88, 0.69, 0], 0.017), std({ color: 0x101215, roughness: 0.6, transparent: true, opacity: 0.3, depthWrite: false })); root.add(strut); // see-through, as both eyes would see round it

  // ---- mirrors ----
  const rt = new THREE.WebGLRenderTarget(1024, 280, { type: THREE.HalfFloatType, samples: 0 }), rear = new THREE.PerspectiveCamera(17, 1024 / 280, 0.5, 9000);
  for (const s of [-1, 1]) {
    const m = new THREE.Group(); m.position.set(0.74, 0.765, s * 0.535); m.rotation.y = s * 0.42; root.add(m); // glass faces back towards the driver
    put(loft([[0.05, 0, 0, 0.07, 0.02, 3], [0.02, 0, 0, 0.098, 0.036, 3.6], [-0.012, 0, 0, 0.104, 0.041, 4]]), paint, m);
    put(box(0.05, 0.007, 0.235, 0.005, 0.052, 0), carbon, m); put(join([rod([0, 0.04, -0.08], [0, 0.052, -0.08], 0.005), rod([0, 0.04, 0.08], [0, 0.052, 0.08], 0.005)]), carbon, m);
    put(loft([[-0.0125, 0, 0, 0.099, 0.0365, 4], [-0.0145, 0, 0, 0.099, 0.0365, 4]]), matte, m);
    const g = new THREE.PlaneGeometry(0.186, 0.064, 1, 1).rotateY(-Math.PI / 2).translate(-0.0155, 0, 0), u = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < u.count; i++) { const x = (P.getZ(i) / 0.186 + 0.5) * 0.5 + (s > 0 ? 0.5 : 0); u.setX(i, 1 - x); } // mirrored, each side shows its own half
    const glass = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xd4dbe0 })); m.add(glass);
    put(join([rod([0.72, 0.735, s * 0.47], [0.62, 0.66, s * 0.36], 0.009), rod([0.76, 0.735, s * 0.49], [0.72, 0.62, s * 0.36], 0.008)]), carbon);
  }

  { // Rear-view mirror in the middle, hung under the halo: one wide picture of everything behind
    const m = new THREE.Group(); m.position.set(0.5, 0.921, 0); m.rotation.z = -0.1; root.add(m); const W = 0.24, H = 0.0656;
    const frame = (w, h, r) => { const q = new THREE.Shape(); q.moveTo(-w + r, -h); q.lineTo(w - r, -h); q.quadraticCurveTo(w, -h, w, -h + r); q.lineTo(w, h - r); q.quadraticCurveTo(w, h, w - r, h); q.lineTo(-w + r, h); q.quadraticCurveTo(-w, h, -w, h - r); q.lineTo(-w, -h + r); q.quadraticCurveTo(-w, -h, -w + r, -h); return q; };
    put(new THREE.ExtrudeGeometry(frame(W / 2 + 0.005, H / 2 + 0.005, 0.014), { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 3 }).rotateY(-Math.PI / 2).translate(0.013, 0, 0), carbon, m);
    const g = new THREE.ShapeGeometry(frame(W / 2, H / 2, 0.01), 8).rotateY(-Math.PI / 2), u = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, 0.5 - P.getZ(i) / W, P.getY(i) / H + 0.5);
    const glass = new THREE.Mesh(g.translate(-0.0045, 0, 0), new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xdfe6ea })); glass.name = 'mirror'; m.add(glass); put(join([rod([0.012, 0.03, -0.05], [0.05, 0.05, -0.05], 0.005), rod([0.012, 0.03, 0.05], [0.05, 0.05, 0.05], 0.005)]), carbon, m);
  }

  // ---- steering wheel (its own space: x right, y up, z towards the driver) ----
  const tilt = 0.4, mount = new THREE.Group(), wheel = new THREE.Group(); mount.matrixAutoUpdate = false;
  mount.matrix.makeBasis(V(0, 0, 1), V(Math.sin(tilt), Math.cos(tilt), 0), V(-Math.cos(tilt), Math.sin(tilt), 0)).setPosition(0.425, 0.64, 0); root.add(mount); mount.add(wheel);
  put(new THREE.CylinderGeometry(0.024, 0.03, 0.09, 20).rotateX(Math.PI / 2).translate(0, 0, -0.06), metal, mount);
  const sh = new THREE.Shape(); { const P = [[-0.098, 0.07], [0.098, 0.07], [0.124, 0.05], [0.124, -0.028], [0.09, -0.06], [0.052, -0.088], [-0.052, -0.088], [-0.09, -0.06], [-0.124, -0.028], [-0.124, 0.05]], r = 0.3; P.forEach((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], s = [p[0] + (a[0] - p[0]) * r, p[1] + (a[1] - p[1]) * r], e = [p[0] + (b[0] - p[0]) * r, p[1] + (b[1] - p[1]) * r]; i ? sh.lineTo(...s) : sh.moveTo(...s); sh.quadraticCurveTo(p[0], p[1], ...e); }); sh.closePath(); }
  put(new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 6 }).translate(0, 0, -0.012), carbon, wheel);
  const BTN = [[-0.103, 0.044, 0x2fae5a, 'N'], [-0.078, 0.052, 0xe7c21f, 'PIT'], [-0.103, 0.015, 0xe23a2a, 'R'], [-0.076, 0.022, 0x2f74d8, 'TALK'], [-0.098, -0.014, 0xf4f1ea, '−'], [0.103, 0.044, 0xe23a2a, 'OT'], [0.078, 0.052, 0x2f74d8, 'DRINK'], [0.103, 0.015, 0xe7c21f, 'MARK'], [0.076, 0.022, 0x2fae5a, 'OK'], [0.098, -0.014, 0xf4f1ea, '+']], KNOB = [[-0.047, 0xc9302a, 'BIAS'], [0, 0xd9ac1c, 'MAP'], [0.047, 0x2a5fc4, 'MODE']];
  { const S = 6400, W = 0.256, H = 0.168, w = Math.round(W * S), h = Math.round(H * S), tx = (x) => (x + W / 2) * S, ty = (y) => (0.074 - y) * S;
    const face = cv(w, h, (g) => { weave(g, w, h, 9); g.textAlign = 'center'; g.fillStyle = '#e9e6de';
      for (const [x, y, , l] of BTN) { g.font = '700 38px Arial, sans-serif'; if (l.length > 1) g.fillText(l, tx(x), ty(y - 0.0165)); }
      for (const [x, , l] of KNOB) { g.font = '700 40px Arial, sans-serif'; g.fillText(l, tx(x), ty(-0.0355)); g.strokeStyle = '#e9e6de'; g.lineWidth = 4; for (let i = 0; i < 9; i++) { const a = Math.PI * (0.8 + (i * 1.4) / 8); g.beginPath(); g.moveTo(tx(x) + Math.cos(a) * 92, ty(-0.058) + Math.sin(a) * 92); g.lineTo(tx(x) + Math.cos(a) * 108, ty(-0.058) + Math.sin(a) * 108); g.stroke(); } } });
    const g = new THREE.ShapeGeometry(sh, 8), u = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, P.getX(i) / W + 0.5, 1 - (0.074 - P.getY(i)) / H); g.translate(0, 0, 0.0125); const o = put(g, phys({ map: face, roughness: 0.45, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.2 }), wheel); o.castShadow = false; }
  for (const [x, y, c] of BTN) { put(new THREE.CylinderGeometry(0.0092, 0.0098, 0.006, 20).rotateX(Math.PI / 2).translate(x, y, 0.0145), rubber, wheel); put(new THREE.CylinderGeometry(0.0064, 0.007, 0.007, 20).rotateX(Math.PI / 2).translate(x, y, 0.0185), phys({ color: c, roughness: 0.35, clearcoat: 1 }), wheel); }
  for (const [x, c] of KNOB) { put(new THREE.CylinderGeometry(0.0105, 0.0125, 0.012, 24).rotateX(Math.PI / 2).translate(x, -0.058, 0.0185), phys({ color: c, roughness: 0.4, clearcoat: 0.6 }), wheel); put(box(0.0026, 0.017, 0.003, x, -0.055, 0.0255, 0, 0.35), trim, wheel); }
  put(new THREE.BoxGeometry(0.124, 0.074, 0.006).translate(0, 0.018, 0.0145), matte, wheel);
  const shot = cv(620, 360, () => {}), screen = new THREE.Mesh(new THREE.PlaneGeometry(0.114, 0.066).translate(0, 0.018, 0.0181), new THREE.MeshBasicMaterial({ map: shot, color: 0xd8d8d8 })); wheel.add(screen);
  const leds = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0031, 10, 6).scale(1, 1, 0.6), new THREE.MeshBasicMaterial(), 15), lm = new THREE.Matrix4(), lc = new THREE.Color(); for (let i = 0; i < 15; i++) { leds.setMatrixAt(i, lm.makeTranslation((i - 7) * 0.0092, 0.0665 - Math.abs(i - 7) ** 2 * 0.00004, 0.0145)); leds.setColorAt(i, lc.setRGB(0.02, 0.02, 0.02)); } leds.frustumCulled = false; wheel.add(leds);
  // Rubber grips and shift paddles
  const grip = (s) => new THREE.CatmullRomCurve3([[0.108, 0.066, -0.002], [0.132, 0.058, 0], [0.146, 0.025, 0.003], [0.146, -0.022, 0.003], [0.132, -0.062, 0], [0.104, -0.078, -0.002]].map(([x, y, z]) => V(s * x, y, z)));
  put(join(both((s) => new THREE.TubeGeometry(grip(s), 40, 0.0155, 14).scale(1, 1, 1.15)).concat(both((s) => new THREE.SphereGeometry(0.0155, 14, 10).scale(1, 1, 1.15).translate(s * 0.108, 0.066, -0.0023)), both((s) => new THREE.SphereGeometry(0.0155, 14, 10).scale(1, 1, 1.15).translate(s * 0.104, -0.078, -0.0023)))), rubber, wheel);
  put(join(both((s) => new THREE.TubeGeometry(grip(s), 40, 0.0016, 5).translate(-s * 0.0148, 0, 0.006))), std({ color: 0xc9302a, roughness: 0.8 }), wheel);
  put(join(both((s) => box(0.052, 0.055, 0.003, s * 0.105, 0.018, -0.034, 0, 0))), carbon, wheel);

  // ---- hands and arms ----
  const cloth = cv(256, 256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { const v = ((x + y) / 4) % 2 ? 150 : 100; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 3, 3); } }); cloth.colorSpace = THREE.NoColorSpace; cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping; cloth.repeat.set(4, 5);
  const patch = cv(256, 256, (g, w, h) => { g.fillStyle = '#17181b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f4f1ea'; g.lineWidth = 6; g.setLineDash([12, 9]); g.strokeRect(16, 16, w - 32, h - 32); g.setLineDash([]); mark(g, team.id, 128, 126, 140, cream, '#17181b'); });
  const glove = std({ color: avatar ? avatar.suit[1] : second, roughness: 0.86 }), gloveD = std({ color: 0x17181b, roughness: 0.9 }), stitch = std({ color: accent, roughness: 0.8 }), suit = std({ color: avatar ? avatar.suit[0] : main, roughness: 0.95, bumpMap: cloth, bumpScale: 0.6 }), patchM = std({ map: patch, roughness: 0.85 });
  const cap = (a, b, r) => { const A = V(...a), B = V(...b), d = B.clone().sub(A), g = new THREE.CapsuleGeometry(r, d.length(), 5, 12); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); };
  const wrists = [], arms = [];
  for (const s of [-1, 1]) {
    const X = (x) => s * x, red = [], dark = [];
    for (let f = 0; f < 4; f++) { // fingers curl round the grip; the knuckles sit on the outside
      const y = 0.036 - f * 0.0215, r = f === 3 ? 0.0098 : 0.0112, cx = 0.1455 - Math.abs(f - 1.5) * 0.0015, R = 0.0285, pt = (a) => [X(cx + Math.cos(a) * R), y - (a > 1 ? 0.002 : 0), 0.003 + Math.sin(a) * R * 1.1];
      const A = [1.05, 0.2, -0.75, -1.7, -2.6]; for (let k = 0; k < 4; k++) (k < 2 ? red : dark).push(cap(pt(A[k]), pt(A[k + 1]), r - k * 0.0006));
    }
    red.push(new THREE.SphereGeometry(1, 22, 14).scale(0.0235, 0.048, 0.02).rotateZ(s * 0.06).translate(X(0.158), 0.0, 0.0285)); // back of the hand
    red.push(new THREE.SphereGeometry(1, 20, 12).scale(0.025, 0.034, 0.021).translate(X(0.156), -0.037, 0.037), cap([X(0.158), -0.012, 0.031], [X(0.162), -0.07, 0.049], 0.0235));
    { const o = put(new THREE.SphereGeometry(1, 16, 14, (s > 0 ? 1.95 : 1.19) - 0.55, 1.1, 0.72, 0.92).scale(0.0243, 0.049, 0.0208).rotateZ(s * 0.06).translate(X(0.158), 0.0, 0.0287), patchM, wheel); o.castShadow = false; }
    dark.push(cap([X(0.149), -0.012, 0.035], [X(0.1325), 0.018, 0.034], 0.0125), cap([X(0.1325), 0.018, 0.034], [X(0.121), 0.041, 0.0275], 0.0108)); // thumb over the front
    put(join(red), glove, wheel); put(join(dark), gloveD, wheel);
    put(join([0, 1, 2, 3].map((f) => new THREE.SphereGeometry(0.0076, 10, 8).scale(1, 0.8, 0.5).translate(X(0.171), 0.034 - f * 0.0205, 0.0215))), gloveD, wheel); // knuckle pads
    const w = new THREE.Object3D(); w.position.set(X(0.162), -0.064, 0.048); wheel.add(w); wrists.push(w);
    const arm = new THREE.Group(); root.add(arm); arms.push({ arm, elbow: V(0.02, 0.5, s * 0.285) });
    // Arm is modelled along +y from wrist (0) to elbow (1)
    put(new THREE.LatheGeometry([[0.0, -0.03], [0.026, -0.024], [0.0305, 0.0], [0.031, 0.05], [0.0345, 0.11], [0.0375, 0.118]].map((p) => new THREE.Vector2(...p)), 24), glove, arm);
    put(new THREE.LatheGeometry([[0.0322, 0.03], [0.0332, 0.033], [0.034, 0.056], [0.033, 0.06]].map((p) => new THREE.Vector2(...p)), 24), gloveD, arm);
    put(join([0.028, 0.0625, 0.113].map((y) => new THREE.TorusGeometry(y > 0.1 ? 0.0368 : 0.0335, 0.0011, 5, 40).rotateX(Math.PI / 2).translate(0, y, 0))), stitch, arm);
    const folds = []; for (let i = 0; i <= 26; i++) { const t = i / 26; folds.push(new THREE.Vector2(0.036 + t * 0.021 + Math.sin(i * 1.9) * 0.0016 * (1 - t * 0.5), 0.1 + t * 0.34)); } put(new THREE.LatheGeometry(folds, 24), suit, arm);
    const tag = cv(256, 96, (g) => { g.fillStyle = '#17181b'; g.fillRect(0, 0, 256, 96); g.translate(256, 96); g.rotate(Math.PI); logo(g, C, 128, 46, 210, 50, { ink: cream }); });
    put(new THREE.CylinderGeometry(0.0346, 0.0338, 0.022, 20, 1, true, -0.55, 1.1).translate(0, 0.0445, 0), std({ map: tag, roughness: 0.8, side: THREE.DoubleSide }), arm).castShadow = false;
  }

  // ---- live parts ----
  let turn = 0, lastDraw = 0, lastRpm = -1; const head = { x: 0, y: 0, roll: 0, yaw: 0 }, a = V(), b = V(), d = V(), q = new THREE.Quaternion(), upY = V(0, 1, 0), face = V(), m3 = new THREE.Matrix4();
  function drawScreen(i) {
    const { g } = shot.userData, W = 620, H = 360; g.fillStyle = '#05070a'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle';
    const cell = (x, y, w, h, label, val, col = '#f4f1ea', size = 50) => { g.strokeStyle = '#2a3038'; g.lineWidth = 3; g.strokeRect(x, y, w, h); g.textAlign = 'center'; g.fillStyle = '#8d97a3'; g.font = '700 22px Arial, sans-serif'; g.fillText(label, x + w / 2, y + 20); g.fillStyle = col; g.font = `800 ${size}px "Arial Narrow", Arial, sans-serif`; g.fillText(val, x + w / 2, y + 26 + (h - 24) / 2, w - 12); };
    cell(6, 6, 186, 108, 'KM/H', i.kmh, '#f4f1ea', 74); cell(6, 120, 186, 108, 'LAP', i.lap, '#f4f1ea', 44); cell(428, 6, 186, 108, 'DELTA', i.delta || '-', i.up ? '#5ee08a' : i.delta ? '#ff7d62' : '#8d97a3', 56); cell(428, 120, 186, 108, 'RIVAL', i.rival || '-', '#f2b542', 40);
    g.fillStyle = i.rpm > 0.96 ? '#2a5fc4' : '#0c1016'; g.fillRect(200, 6, 220, 222); g.fillStyle = '#fff'; g.font = '900 218px Arial, sans-serif'; g.textAlign = 'center'; g.fillText(i.gear, 310, 128);
    const bar = (y, v, c, l) => { g.fillStyle = '#1a1f26'; g.fillRect(110, y, 504, 34); g.fillStyle = c; g.fillRect(110, y, 504 * v, 34); g.fillStyle = '#c9d0d8'; g.font = '700 24px Arial, sans-serif'; g.textAlign = 'left'; g.fillText(l, 10, y + 18); };
    bar(240, i.ers, i.boost ? '#ffd21a' : '#49b6ff', 'BOOST'); bar(280, Math.max(0, i.pedal), '#38c172', 'GAS'); bar(320, Math.max(0, -i.pedal), '#e23a2a', 'BRAKE'); shot.needsUpdate = true;
  }
  return {
    scene, root, rt, rear,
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

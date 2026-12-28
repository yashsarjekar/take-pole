// People: drivers, pit crews and marshals. One sculpted body on a skeleton (body.js), so they can sit, stand, kneel and cheer.
// They face +x, y is up, z is to their right. All sizes in metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft, helmetTex } from './car.js';
import { SKINS, HAIRC, OWN_HAIR, OWN_HAIRC } from '/shared/look.js';
import { faceTexture, faceSrc } from './face.js';
import { headFrom, faceMaterial } from './head.js';
import { drawnHead, styledHair } from './portrait.js';
import { makeSkeleton, INVERSE, halfway, bodyReady, hasBody, dress, frozen, plainPart, suitMaterial } from './body.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), C = new THREE.Color();
// Every shape carries two colours and a signed distance to the seam between them, so the border stays sharp however few triangles there are
const paint = (g, col, col2 = null, zone = null) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); const P = g.attributes.position, n = P.count, a = new Float32Array(n * 3), b = new Float32Array(n * 3), z = new Float32Array(n), one = C.set(col).toArray(), two = C.set(col2 ?? col).toArray(); for (let i = 0; i < n; i++) { a.set(one, i * 3); b.set(two, i * 3); z[i] = zone ? zone(P.getX(i), P.getY(i), P.getZ(i)) : -1; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('color2', new THREE.BufferAttribute(b, 3)); g.setAttribute('zone', new THREE.BufferAttribute(z, 1)); return g; };
export const fabric = (o) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o }); m.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute vec3 color2; attribute float zone; varying vec3 vC2; varying float vZone;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvC2 = color2; vZone = zone;'); sh.fragmentShader = 'varying vec3 vC2; varying float vZone;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{ float w = fwidth(vZone) + 1e-5; diffuseColor.rgb = mix(diffuseColor.rgb, vC2, smoothstep(-w, w, vZone)); }'); }; m.customProgramCacheKey = () => 'fabric'; return m; };
const ball = (r, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, a = 20, b = 14) => new THREE.SphereGeometry(r, a, b).scale(sx, sy, sz).translate(x, y, z);
const tube = (pts, n = 14) => new THREE.LatheGeometry((pts[0][1] > pts.at(-1)[1] ? [...pts].reverse() : pts).map(([r, y]) => new THREE.Vector2(r, y)), n); // rounded limb along the y axis; points must run upwards or the shape comes out inside out
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const dark = (c, k) => C.set(c).multiplyScalar(k).getHex();

const SKULL = [[0.125, -0.0, 0, 0.012, 0.012], [0.105, 0.0, 0, 0.055, 0.062], [0.06, 0, 0, 0.076, 0.09], [0, -0.002, 0, 0.079, 0.095, 2.3], [-0.055, -0.012, 0, 0.069, 0.08, 2.4], [-0.095, -0.03, 0, 0.05, 0.055, 2.4], [-0.118, -0.045, 0, 0.022, 0.03]];
// photo: eyes, brows and mouth come from the player's picture instead. own: the head itself was modelled on them too, so only ears, neck and hair are needed
function headGeo(a, photo = false, own = null) {
  const skin = own ? own.skin : SKINS[a.skin], hair = a.hairC === OWN_HAIRC ? own?.hair?.colour ?? HAIRC[0] : HAIRC[a.hairC], p = [], add = (g, c) => p.push(paint(g, c));
  if (!own) add(loft(SKULL, 28).rotateZ(Math.PI / 2), skin);
  add(own ? tube([[0.056, -0.2], [0.053, -0.13], [0.056, -0.075], [0.05, -0.01]], 24).translate(-0.024, 0, 0) : tube([[0.05, -0.2], [0.048, -0.12], [0.05, -0.06]]).translate(-0.02, 0, 0), dark(skin, 0.92));
  for (const s of [-1, 1]) { if (own) { const [x, y, z] = own.ears[s > 0 ? 1 : 0], put = (g) => g.rotateZ(0.12).rotateY(s * 0.32).translate(x, y, z + s * 0.004); add(put(ball(0.03, 0, 0, 0, 0.56, 1, 0.16)), dark(skin, 0.86)); add(put(new THREE.TorusGeometry(0.0225, 0.0042, 8, 22, 4.6).rotateZ(-1.1).scale(0.72, 1.28, 1).translate(0, 0, s * 0.004)), skin); add(put(ball(0.0085, 0.002, -0.026, s * 0.002, 0.9, 1, 0.5)), skin); } else add(ball(0.02, -0.005, -0.005, s * 0.082, 0.75, 1.25, 0.4), skin); if (photo) continue; add(ball(0.0145, 0.0862, 0.016, s * 0.031, 0.62, 0.86, 1.2, 16, 10), 0xf4f1ec); add(ball(0.0076, 0.0939, 0.016, s * 0.0305, 0.42, 1, 1, 14, 8), [0x4a2f1c, 0x2f5478, 0x3b5a36][(a.skin + a.hairC) % 3]); add(ball(0.0038, 0.0966, 0.0162, s * 0.0305, 0.4, 1, 1, 10, 6), 0x050505); add(new THREE.CapsuleGeometry(0.0038, 0.022, 3, 8).rotateX(Math.PI / 2 + s * 0.04).translate(0.0925, 0.0445, s * 0.033), dark(hair, 0.85)); add(ball(0.016, 0.0832, 0.0268, s * 0.031, 0.7, 0.42, 1.2, 14, 8), dark(skin, 0.94)); add(ball(0.0065, 0.098, -0.024, s * 0.0095, 1, 0.8, 0.8, 10, 6), dark(skin, 0.96)); }
  if (!photo) add(loft([[0.03, -0.09, 0, 0.0075, 0.007], [0, -0.099, 0, 0.0088, 0.013], [-0.018, -0.1045, 0, 0.0115, 0.0145], [-0.029, -0.096, 0, 0.011, 0.01]], 16).rotateZ(Math.PI / 2), skin);
  if (!photo) add(new THREE.TorusGeometry(0.03, 0.0036, 6, 14, 1.0).rotateZ(-Math.PI / 2 - 0.5).rotateY(-Math.PI / 2).scale(1, 1, 1).translate(0.0915, -0.026, 0), dark(skin, 0.55));
  const bare = p.length; // Hair follows the skull, a little outside it
  const cap = (k, from, cut) => { const g = new THREE.SphereGeometry(1, 96, 30, 0, 6.2832, 0, cut); { const q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), f = Math.atan2(z, x), t = Math.min(1, Math.hypot(x, z) * 1.4), w = 1.025 + t * (0.02 * Math.sin(f * 16 + y * 5) + 0.014 * Math.sin(f * 29 - y * 9) + 0.02 * Math.sin(f * 5 + 1)), low = i >= q.count - 97 ? (own ? 0.4 : 1) * (0.05 * Math.sin(f * 13) + 0.04 * Math.sin(f * 23 + 1)) : 0; q.setXYZ(i, x * w, y * w + low, z * w); } g.computeVertexNormals(); } g.rotateZ(from).scale(0.1 * k, 0.128 * k, 0.084 * k).translate(-0.006, 0.004, 0); return g; };
  let h = a.hair !== OWN_HAIR ? a.hair : own?.hair ? 6 : 0; // their own hair is a mesh of its own, see hair.js
  if (own?.p) { if (h === 4 && a.hair !== OWN_HAIR) add(ball(0.043, -0.088, 0.075, 0), hair); } else if (h === 6) { if (!own) add(cap(1.0, 0.42, 1.45), dark(skin, 0.72)); } else add(cap(h === 2 ? 1.08 : 1.1, 0.46, h === 3 || h === 4 ? 1.75 : 1.6), hair);
  if (own?.p) h = 6;
  if (h === 1) add(ball(0.05, 0.034, 0.108, 0.014, 1.15, 0.46, 1.25), hair);
  if (h === 2) for (let i = 0; i < 46; i++) { const y = 1 - (i + 0.5) / 34, q = Math.sqrt(Math.max(0, 1 - y * y)), t = i * 2.4, x = Math.cos(t) * q; if (y < -0.2 || (x > 0.55 && y < 0.55)) continue; add(ball(0.024, x * 0.1 - 0.008, y * 0.125 + 0.01, Math.sin(t) * q * 0.086, 1, 1, 1, 8, 6), i % 3 ? hair : dark(hair, 1.25)); }
  if (h === 3) add(loft([[0.05, 0.05, 0, 0.082, 0.05, 2.6], [-0.05, 0.062, 0, 0.092, 0.045, 2.8], [-0.16, 0.06, 0, 0.098, 0.034, 3], [-0.24, 0.055, 0, 0.07, 0.022, 3]], 20).rotateZ(Math.PI / 2), hair);
  if (h === 4) add(ball(0.045, -0.085, 0.09, 0), hair);
  if (h === 5) for (let i = 0; i < 26; i++) { const t = i * 2.4, r = 0.02 + (i / 26) * 0.066, g = new THREE.ConeGeometry(0.017, 0.062, 6).translate(0, 0.03, 0).rotateZ(-Math.cos(t) * r * 9).rotateX(Math.sin(t) * r * 9); add(g.translate(Math.cos(t) * r - 0.01, 0.118 - r * r * 5, Math.sin(t) * r * 0.9), hair); }
  if (own && p.length === bare) return mergeGeometries(p); if (own) { const { at, r, old, oldR } = own.cap; for (const g of p.slice(bare)) g.translate(-old[0], -old[1], -old[2]).scale(r[0] / oldR[0], r[1] / oldR[1], r[2] / oldR[2]).translate(...at); return mergeGeometries(p); } // a beard is in the photo already
  if (a.beard === 1) add(loft([[-0.03, -0.006, 0, 0.0765, 0.0905, 2.4], [-0.056, -0.014, 0, 0.0705, 0.0815, 2.4], [-0.095, -0.031, 0, 0.0512, 0.0562, 2.4], [-0.119, -0.046, 0, 0.022, 0.03]], 24).rotateZ(Math.PI / 2), C.set(skin).lerp(new THREE.Color(hair), 0.35).getHex());
  if (a.beard > 1) add(new THREE.CapsuleGeometry(0.0075, 0.036, 3, 8).rotateX(Math.PI / 2).translate(0.0965, -0.041, 0), hair);
  if (a.beard === 3) add(loft([[-0.02, -0.004, 0, 0.0805, 0.085, 2.4], [-0.06, -0.016, 0, 0.076, 0.0855, 2.4], [-0.1, -0.034, 0, 0.056, 0.062, 2.4], [-0.132, -0.048, 0, 0.026, 0.034]], 24).rotateZ(Math.PI / 2), hair);
  return mergeGeometries(p);
}
// A ball pressed into the shape of a helmet: narrower than it is long, flat underneath, with a chin that comes forward
const helm = (g) => { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { let x = P.getX(i), y = P.getY(i), z = P.getZ(i); const r = 0.134, low = Math.max(0, -y / r), front = Math.max(0, x / r); z *= 0.93 - low * low * 0.13; x = x * (1.06 - low * low * 0.1) + front * low * 0.034; y = y < -0.075 ? -0.075 - (-0.075 - y) * 0.62 : y; x -= Math.max(0, y / r - 0.55) * 0.02; P.setXYZ(i, x, y, z); } g.computeVertexNormals(); return g; };
const rgb = (c) => new THREE.Color(c).toArray(), plainSuit = suitMaterial();
// opts.helmet: wearing it. Returns joints that poses turn.
export function buildPerson(a, { helmet = false, badge = null, scale = 1, face = null, plain = false, level = 0 } = {}) { // plain: only the shape is wanted, as in a pit crew, so skip the head under the helmet and its paint
  const [A, B] = a.suit.map(rgb), group = new THREE.Group(), { root, list, joint: J } = makeSkeleton(), skinM = fabric({ roughness: 0.6 }), suitM = badge ? suitMaterial({ badge }) : plainSuit; group.add(root); root.scale.setScalar(scale); let gone = false, body = null;
  const wearBody = () => { if (gone || plain) return; body = new THREE.SkinnedMesh(dress(level, A, B), suitM); body.bind(new THREE.Skeleton(list, INVERSE), new THREE.Matrix4()); body.castShadow = body.receiveShadow = true; body.frustumCulled = false; root.add(body); }; if (hasBody()) wearBody(); else if (!plain) bodyReady().then(wearBody).catch(() => {});
  const own = plain || face ? null : drawnHead(a), neck = J.neck, head = new THREE.Mesh(plain ? new THREE.BufferGeometry() : headGeo(a, !!own, own), skinM); if (own) { const m = new THREE.Mesh(own.geo.clone(), faceMaterial(own.map, own.skin)); m.userData.look = own.look; m.castShadow = m.receiveShadow = true; head.add(m, styledHair(a.hair, HAIRC[a.hairC] ?? HAIRC[0], own, level ? 0.5 : 1)); } head.castShadow = head.receiveShadow = true; J.skull.add(head);
  const lid = new THREE.Group(); { const shell = new THREE.Mesh(helm(new THREE.SphereGeometry(0.134, plain ? 20 : 40, plain ? 14 : 28).scale(1, 1.03, 1)), new THREE.MeshPhysicalMaterial({ map: plain ? null : helmetTex(a.helmet, a.helmetC), roughness: 0.22, clearcoat: 1 })), visor = new THREE.Mesh(helm(new THREE.SphereGeometry(0.1368, plain ? 16 : 28, plain ? 6 : 10, Math.PI - 1.15, 2.3, 1.15, 0.5).scale(1, 1.03, 1)), new THREE.MeshPhysicalMaterial({ color: 0x0b1018, roughness: 0.04, metalness: 0.9, clearcoat: 1 })); shell.castShadow = true; lid.add(shell, visor); lid.position.y = 0.012; J.skull.add(lid); }
  const sides = [[-1, 'L'], [1, 'R']], arms = sides.map(([s, k]) => ({ s, cl: J['cl' + k], sh: J['sh' + k], el: J['el' + k], ha: J['ha' + k], f1: J['f1' + k], f2: J['f2' + k], th: J['th' + k] })), legs = sides.map(([s, k]) => ({ s, hp: J['hp' + k], kn: J['kn' + k], an: J['an' + k], to: J['to' + k] }));
  const P = { group, root, list, J, hips: J.hips, spine: J.spine, chest: J.chest, neck, arms, legs, head, lid, suit: [A, B], bend: () => halfway(list), wear(on) { lid.visible = on; head.visible = !on; }, dispose() { gone = true; body?.skeleton.dispose(); group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material !== plainSuit) o.material.dispose(); } }); } };
  if (face) headFrom(faceSrc(face)).then((h) => { if (gone) return; if (!h) return flat(); head.geometry.dispose(); head.geometry = headGeo(a, true, h); const m = new THREE.Mesh(h.geo.clone(), faceMaterial(h.map, h.skin)); m.castShadow = m.receiveShadow = true; head.add(m); if (h.hair && a.hair === OWN_HAIR) head.add(h.hair.mesh(a.hairC === OWN_HAIRC ? null : HAIRC[a.hairC])); else head.add(styledHair(a.hair, a.hairC === OWN_HAIRC ? h.hair?.colour ?? HAIRC[0] : HAIRC[a.hairC], h)); }).catch(() => {}); // no picture: the drawn face stays
  const flat = () => faceTexture(face, SKINS[a.skin]).then((t) => { if (gone) return; head.geometry.dispose(); head.geometry = headGeo(a, true); const m = new THREE.Mesh(maskGeo(), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.62 })); m.receiveShadow = true; head.add(m); }).catch(() => {});
  P.wear(helmet); P.pose = (p, k = 1) => setPose(P, p, k); P.pose(POSES.stand); return P;
}
// The front of the head, just above the skin, with the picture laid on it from straight ahead
function maskGeo() {
  const g = mergeGeometries([loft(SKULL.map(([y, c, z, w, d, ...p]) => [y, c, z, w + 0.0012, d + 0.0012, ...p]), 56), loft([[0.034, -0.0915, 0, 0.0075, 0.005], [0, -0.0985, 0, 0.0095, 0.0115], [-0.018, -0.103, 0, 0.0125, 0.0125], [-0.031, -0.094, 0, 0.012, 0.006]], 20)].map((q) => { q = q.rotateZ(Math.PI / 2); q = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; })), P = g.attributes.position, N = g.attributes.normal, p = [], n = [], uv = [];
  for (let i = 0; i < P.count; i += 3) { if (N.getX(i) + N.getX(i + 1) + N.getX(i + 2) < 0.3) continue; for (let j = i; j < i + 3; j++) { p.push(P.getX(j), P.getY(j), P.getZ(j)); n.push(N.getX(j), N.getY(j), N.getZ(j)); uv.push(0.5 - P.getZ(j) / 0.17, (P.getY(j) + 0.125) / 0.225); } }
  const o = new THREE.BufferGeometry(); for (const [k, v, s] of [['position', p, 3], ['normal', n, 3], ['uv', uv, 2]]) o.setAttribute(k, new THREE.Float32BufferAttribute(v, s)); return o;
}
// Angles in radians. arm: [forward/up, out to the side, elbow, twist], leg: [forward, out, knee, foot]
export const POSES = {
  stand: { y: 0.938, lean: -0.02, nod: 0.02, arm: [[0.1, 0.13, 0.3], [0.06, 0.13, 0.26]], leg: [[0.05, 0.05, -0.08], [-0.01, 0.07, -0.02]] },
  sit: { y: 0.2, lean: 0.42, nod: -0.35, arm: [[0.95, 0.1, 0.9], [0.95, 0.1, 0.9]], leg: [[1.42, 0.05, -0.35], [1.42, 0.05, -0.35]] },
  cheer: { y: 0.932, lean: 0.1, nod: 0.2, grip: 1.3, arm: [[2.7, -0.28, 0.45], [2.6, -0.3, 0.6]], leg: [[0.1, 0.12, -0.14], [-0.02, 0.14, -0.05]] },
  fist: { y: 0.935, lean: 0.06, nod: 0.12, grip: 1.35, arm: [[2.75, -0.16, 0.5], [0.35, 0.22, 1.5]], leg: [[0.12, 0.1, -0.16], [-0.04, 0.12, -0.04]] },
  crouch: { y: 0.6, lean: -0.55, nod: 0.35, arm: [[0.7, 0.3, 0.5], [0.7, 0.3, 0.5]], leg: [[1.2, 0.2, -1.72], [1.0, 0.2, -1.62]] },
  hold: { y: 0.938, lean: 0.03, nod: -0.12, grip: 0.7, arm: [[0.42, -0.12, 1.5], [0.42, -0.12, 1.5]], leg: [[0.05, 0.07, -0.08], [-0.01, 0.08, -0.02]] },
  lift: { y: 0.935, lean: 0.12, nod: 0.35, grip: 0.8, arm: [[2.72, 0.04, 0.42], [2.72, 0.04, 0.42]], leg: [[0.08, 0.1, -0.1], [-0.03, 0.12, -0.03]] },
  clap: { y: 0.938, lean: -0.02, nod: 0.05, grip: 0.2, arm: [[0.62, -0.2, 1.5], [0.62, -0.2, 1.42]], leg: [[0.06, 0.08, -0.1], [-0.01, 0.09, -0.02]] },
  kneel: { y: 0.52, lean: -0.42, nod: 0.1, grip: 1.1, arm: [[1.2, 0.02, 0.35], [1.15, 0.05, 0.4]], leg: [[1.45, 0.12, -1.45], [-0.05, 0.1, -1.55]] },
  carry: { y: 0.93, lean: -0.05, nod: 0, grip: 0.7, arm: [[0.8, -0.05, 0.75], [0.8, -0.05, 0.75]], leg: [[0.1, 0.1, -0.14], [-0.05, 0.1, -0.05]] },
  jack: { y: 0.84, lean: -0.35, nod: 0.2, grip: 1.2, arm: [[0.7, -0.05, 0.3], [0.7, -0.05, 0.3]], leg: [[0.55, 0.08, -0.7], [-0.15, 0.08, -0.4]] },
};
// Both feet on the ground: the straighter leg sets the height of the hips, the other knee bends to match
for (const [name, p] of Object.entries(POSES)) { if (name === 'sit' || name === 'kneel') continue; const down = ([f, o, k]) => (0.41 * Math.cos(f) + 0.4 * Math.cos(f + k)) * Math.cos(o), h = Math.min(...p.leg.map(down)); p.y = 0.129 + h; p.leg = p.leg.map(([f, o, k]) => [f, o, Math.min(0, -f - Math.acos(Math.max(-1, Math.min(1, (h / Math.cos(o) - 0.41 * Math.cos(f)) / 0.4))))]); }
const E1 = new THREE.Euler(), Q1 = new THREE.Quaternion(), turnTo = (j, x, y, z, t) => { Q1.setFromEuler(E1.set(x, y, z)); if (t >= 1) j.quaternion.copy(Q1); else j.quaternion.slerp(Q1, t); };
// grip: how far the fingers are curled. twist: turns the palms. t: how far to go towards the pose, 1 is all the way
function setPose(P, p, t) {
  const { hips, spine, chest, neck, J } = P, grip = p.grip ?? 0.45, twist = p.twist ?? 0.35; hips.position.lerp(Q0.set(0, p.y, 0), t); turnTo(hips, 0, 0, 0, t); turnTo(spine, 0, 0, p.lean * 0.45, t); turnTo(chest, 0, 0, p.lean * 0.55, t); turnTo(neck, 0, 0, p.nod * 0.5, t); turnTo(J.skull, 0, 0, p.nod * 0.5, t);
  P.arms.forEach(({ cl, sh, el, ha, f1, f2, th, s }, i) => { const [f, o, e] = p.arm[i]; turnTo(cl, -s * (Math.max(0, f - 1.1) * 0.24 + Math.max(0, o - 0.5) * 0.2), 0, 0, t); turnTo(sh, -s * o, 0, f, t); turnTo(el, 0, 0, e, t); turnTo(ha, 0, s * twist, 0.05, t); turnTo(f1, s * grip, 0, 0, t); turnTo(f2, s * grip * 1.3, 0, 0, t); turnTo(th, s * grip * 0.3, 0, -grip * 0.25, t); });
  P.legs.forEach(({ hp, kn, an, to, s }, i) => { const [f, o, k] = p.leg[i]; turnTo(hp, -s * o, -s * 0.14, f, t); turnTo(kn, 0, 0, k, t); turnTo(an, s * o, 0, -(f + k) * 0.9, t); turnTo(to, 0, 0, 0, t); });
  P.bend();
}
const Q0 = new THREE.Vector3();
// Nobody stands perfectly still: breathing, weight moving from foot to foot, the head looking about. Call after pose()
export function alive(P, t, k = 1) { const w = Math.sin(t * 0.7) * k, b = Math.sin(t * 1.9) * k; P.hips.position.z += w * 0.014; P.hips.rotateX(w * 0.03); P.spine.rotateX(-w * 0.045); P.chest.rotateZ(b * 0.012); P.neck.rotateX(w * 0.02); P.neck.rotateY(Math.sin(t * 0.43 + 1) * 0.12 * k); for (const l of P.legs) { l.hp.rotateX(-w * 0.045); l.an.rotateX(w * 0.015); } for (const a of P.arms) { a.cl.rotateX(-a.s * b * 0.012); a.el.rotateZ(b * 0.02); } P.bend(); }
export const blend = (a, b, k) => { const m = (x, y) => (Array.isArray(x) ? x.map((q, i) => m(q, y[i])) : x + (y - x) * k); return Object.fromEntries(Object.keys(a).map((q) => [q, m(a[q], b[q])])); };
// A painted face as coloured points, for figures too small to carry a picture
function tinted(o) { const g = o.geometry.clone().applyMatrix4(o.matrixWorld), { uv, real } = g.attributes, n = uv.count, c = new Float32Array(n * 3), skin = o.material.userData.skin; for (let i = 0; i < n; i++) { const [r, q, b] = o.userData.look(uv.getX(i), 1 - uv.getY(i)); C.setRGB(r / 255, q / 255, b / 255, THREE.SRGBColorSpace).lerp(skin, 1 - real.getX(i)); c.set([C.r, C.g, C.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }
function combed(o) { const { keep, tones } = o.userData.locks, g = o.geometry.clone().applyMatrix4(o.matrixWorld), n = keep.length, c = new Float32Array(n * 3), ix = g.index.array, on = []; for (let i = 0; i < n; i++) { const k = Math.abs(Math.sin((i % 60) * 12.9 + Math.floor(i / 60) * 0.4)), t = tones[0].map((v, q) => (v + (tones[1][q] - v) * k) / 255); C.setRGB(...t, THREE.SRGBColorSpace); c.set([C.r, C.g, C.b], i * 3); } for (let i = 0; i < ix.length; i += 3) if (keep[ix[i]] + keep[ix[i + 1]] + keep[ix[i + 2]] > -0.9) on.push(ix[i], ix[i + 2], ix[i + 1]); g.setIndex(on); { const q = g.attributes.normal.array; for (let i = 0; i < q.length; i++) q[i] = -q[i]; } // the strands are drawn from both sides, this shape only from outside
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }
// Freezes a posed person into one shape, for crews of many people
export function bake(P, level = 1) {
  P.group.updateMatrixWorld(true); const l = [frozen(level, P.list, P.root, ...P.suit)]; if (P.head.visible) P.head.traverse((o) => { if (o.userData.look) l.push(plainPart(tinted(o))); else if (o.userData.locks) l.push(plainPart(combed(o))); else if (o.isMesh && o.geometry.attributes.color) l.push(plainPart(o.geometry.clone().applyMatrix4(o.matrixWorld))); });
  if (P.lid.visible) P.lid.children.forEach((o, i) => l.push(plainPart(paint(o.geometry.clone().applyMatrix4(o.matrixWorld), i ? 0x0b1018 : P.lidC)))); return mergeGeometries(l); }

const metal = (c, r) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 1, roughness: r, clearcoat: 1, clearcoatRoughness: 0.05 });
export function buildTrophy(place = 1) {
  const g = new THREE.Group(), m = metal([0xffc23a, 0xd7dde2, 0xc9824a][place - 1], 0.16), k = place === 1 ? 1 : 0.78, put = (geo, mat = m) => { const o = new THREE.Mesh(geo, mat); o.castShadow = true; g.add(o); };
  put(new THREE.LatheGeometry([[0, 0.12], [0.055, 0.12], [0.03, 0.15], [0.018, 0.2], [0.022, 0.235], [0.05, 0.26], [0.085, 0.32], [0.105, 0.4], [0.112, 0.47], [0.118, 0.475], [0.105, 0.47], [0.095, 0.4], [0.0, 0.3]].map((p) => new THREE.Vector2(...p)), 36));
  for (const s of [-1, 1]) put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0.44, s * 0.108), V(0, 0.47, s * 0.17), V(0, 0.4, s * 0.195), V(0, 0.32, s * 0.15), V(0, 0.29, s * 0.072)]), 24, 0.0075, 8));
  put(new THREE.CylinderGeometry(0.07, 0.085, 0.12, 6).translate(0, 0.06, 0), new THREE.MeshPhysicalMaterial({ color: 0x15110f, roughness: 0.25, clearcoat: 1 })); g.scale.setScalar(k); return g;
}

// ---------- pit crews ----------
// Twelve people per stop: two at each wheel, one on each jack, one to release the car and one steadying it.
// The shape is made once, in pure red, green and blue standing for the team's three colours, and then only recoloured for each team.
const crews = new Map(), shapes = {};
function crewGeo(team, busy) {
  const key = team.id + busy; if (crews.has(key)) return crews.get(key); const g = recolour((shapes[busy] ||= crewShape(busy)), team.trio); crews.set(key, g); return g;
}
function recolour(from, colours) {
  const g = new THREE.BufferGeometry(), trio = colours.map((c) => C.set(c).toArray());
  for (const k of ['position', 'normal', 'rest']) g.setAttribute(k, from.attributes[k]); g.setIndex(from.index);
  for (const k of ['color', 'color2']) { const a = from.attributes[k].array.slice(); for (let i = 0; i < a.length; i += 3) { const x = a[i], y = a[i + 1], z = a[i + 2], j = !y && !z && x ? 0 : !x && !z && y ? 1 : !x && !y && z ? 2 : -1; if (j < 0) continue; const m = x + y + z; for (let c = 0; c < 3; c++) a[i + c] = trio[j][c] * m; } g.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  g.boundingSphere = from.boundingSphere || (from.computeBoundingSphere(), from.boundingSphere); return g;
}
// The winner's crew: nine people cheering (k = 0) or clapping (k = 1), each their own shape so they can bounce
const party = [null, null], partyM = plainSuit;
function* partyParts(k) { const l = []; for (let i = 0; i < 9; i++) { const look = { skin: (i * 3 + 1) % 8, hair: [0, 2, 1, 3, 6, 5, 4, 0, 2][i], hairC: [0, 0, 1, 2, 0, 1, 3, 0, 1][i], beard: [1, 0, 3, 0, 2, 0, 0, 3, 1][i], helmet: 0, helmetC: [0, 0, 0], suit: [0xff0000, 0x00ff00], code: 'C' + i }; drawnHead(look); yield; const p = buildPerson(look, { level: 1 }); yield; const r = (n) => Math.sin(i * 12.9 + n * 7.7 + k * 3) * 0.5, b = k ? POSES.clap : [POSES.cheer, POSES.fist, POSES.cheer, POSES.clap][i % 4], loose = (l) => l.map(([f, o, e], n) => [f + r(n) * (f > 2 ? 0.55 : 0.15), o + r(n + 2) * (f > 2 ? 0.4 : 0.06), Math.max(0.1, e + r(n + 4) * (f > 2 ? 1.1 : 0.2))]); p.pose({ ...b, lean: b.lean + r(9) * 0.16, nod: b.nod + r(8) * 0.2, arm: loose(b.arm) }); alive(p, i * 2.7, 2); l.push(bake(p)); p.dispose(); yield; } return l; }
const partyOf = (k) => { if (party[k]) return party[k]; const g = partyParts(k); let s; while (!(s = g.next()).done); return (party[k] = s.value); };
export function cheering(team, k) { const o = new THREE.Group(); if (!hasBody()) return o; for (const g of partyOf(k)) { const q = new THREE.Mesh(recolour(g, team.trio), partyM); q.castShadow = q.receiveShadow = true; o.add(q); } return o; }
function* crewParts(busy) {
  const [A, B, D] = [0xff0000, 0x00ff00, 0x0000ff], l = [], rnd = (n) => ((n * 7919) % 97) / 97;
  const man = (n, pose, x, z, face, tool) => { const P = buildPerson({ skin: (n * 3) % 8, hair: 0, hairC: 0, beard: 0, helmet: 0, helmetC: [D, B, A], suit: [A, B] }, { helmet: true, plain: true, scale: 0.97 + rnd(n) * 0.06 }); P.lidC = n % 2 ? B : D; P.pose(pose); P.group.position.set(x, 0, z); P.group.rotation.y = -face; if (tool) tool.forEach((g) => l.push(plainPart(g.rotateY(-face).translate(x, 0, z)))); l.push(bake(P)); P.dispose(); };
  const gun = () => [paint(box(0.34, 0.09, 0.09, 0.62, 0.42, 0.02), 0x2b2e33), paint(new THREE.CylinderGeometry(0.045, 0.05, 0.14, 12).rotateZ(Math.PI / 2).translate(0.83, 0.42, 0.02), 0xb8bdc4), paint(box(0.06, 0.16, 0.05, 0.52, 0.32, 0.02), 0xd02b20)], tyre = (y, x) => [paint(new THREE.TorusGeometry(0.255, 0.105, 10, 22).scale(1, 1, 1.5).rotateY(Math.PI / 2).translate(x, y, 0), 0x17171a), paint(new THREE.CylinderGeometry(0.19, 0.19, 0.2, 16).rotateZ(Math.PI / 2).translate(x, y, 0), 0x3a3e45)];
  let n = 1;
  for (const [x, z] of [[1.75, 1], [1.75, -1], [-1.6, 1], [-1.6, -1]]) { const s = z, f = -s * Math.PI / 2;
    if (busy) { yield; man(n++, POSES.kneel, x, s * 1.95, f, gun()); yield; man(n++, POSES.carry, x + 0.85, s * 1.85, f - s * 0.45, tyre(0.95, 0.42)); } else { yield; man(n++, POSES.crouch, x, s * 2.35, f, gun()); yield; man(n++, POSES.carry, x + 0.9, s * 2.5, f, tyre(0.95, 0.42)); } }
  const jack = (d) => [paint(box(1.05, 0.05, 0.07, 0.75, 0.62, 0).rotateZ(-0.42).translate(0.1, 0.12, 0), 0xd9dde0), paint(box(0.35, 0.1, 0.55, 1.12, 0.12, 0), 0xc9202a), ...[-0.24, 0.24].map((z) => paint(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12).rotateX(Math.PI / 2).translate(1.0, 0.07, z), 0x17171a))];
  man(n++, POSES.jack, busy ? 4.05 : 4.3, busy ? 0 : 1.7, Math.PI, busy ? jack() : null); yield; man(n++, POSES.jack, busy ? -4.05 : -4.7, busy ? 0 : 1.7, 0, busy ? jack() : null);
  man(n++, busy ? POSES.fist : POSES.stand, 3.1, 1.95, Math.PI + 0.4); yield; man(n++, busy ? POSES.crouch : POSES.stand, 0.1, 1.7, -Math.PI / 2);
  return mergeGeometries(l);
}
const crewShape = (busy) => { const g = crewParts(busy); let s; while (!(s = g.next()).done); return s.value; };
export function makeCrews(scene, count = 3) {
  let making = null; // the figures are put together in the background, a person at a time
  const m = plainSuit, pool = Array.from({ length: count }, () => { const o = new THREE.Mesh(new THREE.BufferGeometry(), m); o.castShadow = o.receiveShadow = true; o.visible = false; scene.add(o); return o; });
  // stops: [{ team, x, y, z, turn, busy }], nearest first
  return { show(stops) { pool.forEach((o, i) => { const s = stops[i]; o.visible = !!s && hasBody(); if (!o.visible) return; o.geometry = crewGeo(s.team, s.busy); o.position.set(s.x, s.y + (s.busy ? Math.sin(performance.now() * 0.03 + i) * 0.006 : 0), s.z); o.rotation.y = s.turn; }); }, async warm(team) { await making; if (!hasBody()) return; crewGeo(team, true); crewGeo(team, false); },
    prepare(pause) { making = (async () => { await bodyReady().catch(() => {}); if (!hasBody()) return; for (const b of [true, false]) { if (shapes[b]) continue; const g = crewParts(b); let s; while (!(s = g.next()).done) await pause(); shapes[b] ||= s.value; } for (const k of [0, 1]) { if (party[k]) continue; const g = partyParts(k); let s; while (!(s = g.next()).done) await pause(); party[k] ||= s.value; } })(); return making; } };
}
// A marshal with the chequered flag beside the finish line
export function makeFlag(scene, pos, turn) { let man = null; const make = () => (man ||= flagMan(scene, pos, turn)); return { make, update(on, now) { if (on || man) make().update(on, now); } }; } // made when there is time, not while the game opens
function flagMan(scene, pos, turn) {
  const P = buildPerson({ skin: 3, hair: 0, hairC: 1, beard: 2, helmet: 0, helmetC: [0, 0, 0], suit: [0xf26a14, 0xf4f1e8] }), g = new THREE.Group(); P.pose({ ...POSES.stand, grip: 1.3, arm: [[2.2, 0.2, 0.55], [0.1, 0.15, 0.3]] }); g.add(P.group);
  const c = document.createElement('canvas'); c.width = 160; c.height = 128; const x = c.getContext('2d'); for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#f4f4f2' : '#111214'; x.fillRect(i * 16, j * 16, 16, 16); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const hand = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 8).translate(0, 0.62, 0), metal(0xcfd3d8, 0.3)), geo = new THREE.PlaneGeometry(1.15, 0.85, 16, 6).translate(0.58, 0.85, 0), rest = geo.attributes.position.array.slice(), cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.85 })); cloth.castShadow = true; hand.add(pole, cloth); hand.position.set(0.42, 1.78, -0.22); g.add(hand);
  g.position.copy(pos); g.rotation.y = turn; g.visible = false; scene.add(g);
  return { group: g, update(on, now) { g.visible = on; if (!on) return; const s = now * 0.001; hand.rotation.x = Math.sin(s * 5.2) * 0.95; hand.rotation.z = -0.25 + Math.sin(s * 10.4) * 0.12; const [arm] = P.arms; arm.sh.rotation.x = Math.sin(s * 5.2) * 0.35 + 0.15; P.bend(); g.updateMatrixWorld(true); g.worldToLocal(arm.ha.localToWorld(hand.position.set(0, -0.085, 0.012))); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(rest[i * 3] * 6 - s * 14) * 0.1 * rest[i * 3]); p.needsUpdate = true; geo.computeVertexNormals(); } };
}

// Cars for a full grid. One detailed car is built and shaded once, melted into a handful of pieces, and shared:
// each car on the grid only adds its own paint, helmet and tyres. Far away, an even simpler version takes over.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sharp } from './fx.js';
import { TEAMS, logo } from './brands.js';
import { buildCar, bakeShade, copyShade, livery, liveryPrints, helmetTex, sidewall, rubberMaps, markShape, underTex, GLOSS } from './car.js';
import { SKINS, HAIR, HAIRC, HELMET, cleanAvatar } from '/shared/look.js';
import { TYRES } from '/shared/race.js';

const css = (c) => '#' + c.toString(16).padStart(6, '0');
const pic = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t; };
const NUMS = [4, 31, 12, 58, 7, 23, 19, 40, 88, 3, 61, 27, 14, 70, 9, 52, 36, 21, 45, 66, 11, 81];
// Everything that decides how a car on the grid looks. g: an entry of the race grid.
export function dressing(g) {
  const base = TEAMS[g.team], own = g.car, n = g.box ?? g.team * 2;
  return { id: base.id, trio: own ? own.trio : base.trio, backers: own ? TEAMS[own.brand].backers : base.backers, num: own ? own.num : g.num || NUMS[n % 22], paint: own?.paint || 0, finish: own?.finish || 0, rim: own?.rim ?? 0x2a2d33, helmet: [faceOf(g).helmet, faceOf(g).helmetC] };
}
// The computer drivers have faces and helmets too: always the same ones, worked out from their number
export function faceOf(g) {
  if (g.avatar) return g.avatar; const n = +(String(g.id).match(/^ai(\d+)$/)?.[1] ?? 3), t = TEAMS[g.team].trio;
  return cleanAvatar({ skin: (n * 5 + 2) % SKINS.length, hair: (n * 3 + 1) % HAIR.length, hairC: (n * 7) % (HAIRC.length - 1), beard: [0, 1, 0, 3, 0, 2, 1][n % 7], helmet: (n * 2 + 1) % HELMET.length, helmetC: n & 1 ? [t[1], t[0], t[2]] : [t[2], t[1], t[0]], suit: [t[0], t[1]], code: g.code }, g.name);
}
const strip = (g, extra) => { g = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', ...extra].includes(k)) g.deleteAttribute(k); return g; };
const RUBBER = new THREE.Color(0x37363a);
function melt(root, skin) { // skin: wheels keep their place on the rubber picture // → { body, solid, helmet, wheels: [{ geo, at, front }] }
  root.updateMatrixWorld(true); const body = [], solid = [], wheels = [], c = new THREE.Color(); let helmet = null;
  const tint = (g, col) => { const n = g.attributes.position.count, had = g.attributes.color, k = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const s = had ? had.getX(i) : 1; k.set([col.r * s, col.g * s, col.b * s], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(k, 3)); return g; };
  const visit = (o, into, inv) => { if (!o.visible) return; if (o.isMesh) { const part = o.material.userData.part, M = inv ? inv.clone().multiply(o.matrixWorld) : o.matrixWorld;
    if (part === 'paint' || part === 'accent') { const g = strip(o.geometry, []).applyMatrix4(M), n = g.attributes.position.count; if (!g.attributes.color) tint(g, c.set(0xffffff)); g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(n).fill(part === 'accent' ? 1 : 0), 1)); body.push(g); }
    else if (part === 'helmet') { helmet = o.geometry.clone().applyMatrix4(M); } else if (!part) { const rub = o.material.userData.rubber, uv = skin && inv, g = strip(o.geometry, uv ? ['uv'] : []).applyMatrix4(M); if (uv && !rub) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(0.985), 2)); into.push(tint(g, rub && !uv ? c.copy(RUBBER) : c.copy(o.material.color))); } }
  for (const k of o.children) { if (k.children.some((q) => q.userData.spin)) { const hub = k, list = [], spin = k.children.find((q) => q.userData.spin), I = hub.matrixWorld.clone().invert(); for (const q of hub.children) visit(q, q === spin ? list : solid, q === spin ? I : null); wheels.push({ geo: mergeGeometries(list), at: hub.position.clone(), front: hub.position.x > 0 }); } else visit(k, into, inv); } };
  visit(root, solid, null); return { body: mergeGeometries(body), solid: mergeGeometries(solid), helmet, wheels };
}
export function makeFleet(renderer, scene, model) {
  const T0 = { ...TEAMS[0], num: '' }, nearCar = buildCar({ team: T0, detail: 0.1 }); copyShade(model, nearCar.group); const N = melt(nearCar.group, true);
  const farCar = buildCar({ team: T0, detail: 0.1, coarse: true }); scene.add(farCar.group); bakeShade(renderer, farCar.group, 'far', { views: 20 }); scene.remove(farCar.group); const F = melt(farCar.group);
  { const g = strip(F.helmet, []); g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1)); if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); F.body = mergeGeometries([F.body, g]); F.solid = mergeGeometries([F.solid, ...F.wheels.map((w) => w.geo.clone().translate(w.at.x, w.at.y, w.at.z))]); }
  const solidM = sharp(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.25 })), rubberM = sharp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 })), wheelM = sharp(new THREE.MeshStandardMaterial({ vertexColors: true, ...rubberMaps() }));
  const rings = mergeGeometries(N.wheels.map((w) => { return markShape(w.front ? 0.31 : 0.39, Math.sign(w.at.z), 32).translate(w.at.x, w.at.y, w.at.z); }));
  const ringM = TYRES.map((t) => sharp(new THREE.MeshStandardMaterial({ map: sidewall(t.color), alphaTest: 0.4, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -2 })));
  const shade = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, map: underTex() }), shadeG = new THREE.PlaneGeometry(6.4, 2.7).rotateX(-Math.PI / 2).translate(0, 0.022, 0);
  const glow = [0x18110f, 0xff2010].map((c, i) => sharp(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i ? 5 : 1) }))), lampG = new THREE.BoxGeometry(0.03, 0.1, 0.07).translate(-2.42, 0.34, 0), wingG = new THREE.PlaneGeometry(0.62, 0.155).rotateY(-Math.PI / 2).translate(-2.79, 1.1, 0), paints = new Map();
  // Paint is kept between races, so a new race starts quickly
  function paint(look) { const key = JSON.stringify([look.id, look.trio, look.backers, look.num, look.paint, look.finish]); let p = paints.get(key); if (p) return p;
    const body = livery(sharp(new THREE.MeshPhysicalMaterial({ vertexColors: true, ...GLOSS[look.finish] })), look.trio, liveryPrints(pic2, look, 0.42), look.paint, true), far = livery(sharp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 })), look.trio, null, look.paint, true);
    const wing = sharp(new THREE.MeshStandardMaterial({ map: pic(512, 128, (g) => logo(g, look.id, 256, 64, 470, 95, { ink: css(look.trio[0]) })), alphaTest: 0.4, roughness: 0.4, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 })); paints.set(key, (p = { body, far, wing })); return p; }
  const pic2 = (w, h, f) => pic(Math.round(w), Math.round(h), f), helmM = new Map(), eye = new THREE.Vector3();
  return {
    build(look) {
      const group = new THREE.Group(), near = new THREE.Group(), p = paint(look), hk = look.helmet[0] + ':' + look.helmet[1]; let hm = helmM.get(hk); if (!hm) helmM.set(hk, (hm = sharp(new THREE.MeshPhysicalMaterial({ map: helmetTex(...look.helmet), roughness: 0.25, clearcoat: 1 }))));
      const put = (g, m, to = near, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = shadow; to.add(o); return o; };
      put(N.body, p.body); put(N.solid, solidM); const helmet = put(N.helmet, hm), ring = put(rings, ringM[1], near, false); put(wingG, p.wing, near, false); const lamp = put(lampG, glow[0], near, false);
      const wheels = N.wheels.map((w) => { const hub = new THREE.Group(), o = put(w.geo, wheelM, hub); hub.position.copy(w.at); near.add(hub); return { hub, o, front: w.front }; });
      const far = new THREE.Group(); put(F.body, p.far, far); put(F.solid, rubberM, far); put(shadeG, shade, group, false); group.add(near, far); far.visible = false;
      return { group, near, helmet, setTyre(k) { ring.material = ringM[k]; }, seated(on) { helmet.visible = on; },
        update(dt, v, steer, brake, boost, cam, limit = 55) { const d = cam ? eye.copy(cam).distanceTo(group.position) : 0, close = d < limit; near.visible = close; far.visible = !close; far.children[0].castShadow = d < 110; far.children[1].castShadow = d < 110; if (close) for (const w of wheels) { w.o.rotation.z -= (v / 0.36) * dt; if (w.front) w.hub.rotation.y = -steer * 0.3; } lamp.material = glow[boost ? 1 : 0]; } };
    },
    tris: () => ({ near: (N.body.attributes.position.count + N.solid.attributes.position.count) / 3, far: (F.body.attributes.position.count + F.solid.attributes.position.count) / 3 }),
  };
}

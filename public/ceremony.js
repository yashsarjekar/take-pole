// After the flag: the winner parks by the garages, climbs out, and all three get their trophies.
import * as THREE from 'three';
import { TRACK as T, PIT } from '/shared/track.js';
import { TEAMS, BRANDS, logo } from './brands.js';
import { buildPerson, buildTrophy, POSES, blend, bake, fabric } from './people.js';
import { faceOf, dressing } from './fleet.js';
import { at } from './world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const css = (c) => '#' + c.toString(16).padStart(6, '0');
const board = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
export const badgeOf = (g) => board(256, 96, (x) => { const t = dressing(g); x.clearRect(0, 0, 256, 96); logo(x, t.id, 128, 48, 236, 70, { ink: css(t.trio[2]) }); });
// Suits: your own colours if you made a driver, otherwise the team's
export const suited = (g) => { const f = faceOf(g); return { ...f, suit: g.avatar && g.ownAvatar !== false ? f.suit : TEAMS[g.team].trio.slice(0, 2) }; };

export const LENGTH = 21;
// top: up to three race entries in finishing order. fleet: builds the cars.
export function makeCeremony(scene, fleet, top) {
  const base = Math.round((PIT.first + PIT.length / 2 + 6) / T.ds), root = new THREE.Group(), origin = at(base, PIT.box + 0.2), right = V(T.tx[base], 0, T.ty[base]), away = V(-T.ty[base], 0, T.tx[base]);
  // Local axes: x towards the track, z along the pit lane, so everybody faces the grandstand
  root.matrixAutoUpdate = false; root.matrix.makeBasis(away.clone().negate(), V(0, 1, 0), right).setPosition(origin); scene.add(root); root.updateMatrixWorld(true);
  const world = (x, y, z) => V(x, y, z).applyMatrix4(root.matrix), junk = [], mesh = (g, m, x = 0, y = 0, z = 0, to = root) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); junk.push(o); return o; };
  const lead = dressing(top[0]);
  // Podium: three steps and a wall behind them
  const pod = new THREE.Group(); pod.position.set(-1.6, 0, 4.4); root.add(pod); const steps = [[0, 0.95], [1.45, 0.62], [-1.45, 0.42]];
  steps.forEach(([z, h], i) => { const face = new THREE.MeshStandardMaterial({ roughness: 0.4, map: board(256, 256, (g) => { g.fillStyle = '#10141d'; g.fillRect(0, 0, 256, 256); g.fillStyle = ['#ffc23a', '#d7dde2', '#c9824a'][i]; g.font = 'italic 900 200px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i + 1, 120, 138); }) }), side = new THREE.MeshStandardMaterial({ color: 0x1a1f2a, roughness: 0.5 }), topM = new THREE.MeshStandardMaterial({ color: 0xd9dcdf, roughness: 0.7 }); mesh(new THREE.BoxGeometry(1.25, h, 1.4), [face, side, topM, side, side, side], 0, h / 2, z, pod); });
  mesh(new THREE.BoxGeometry(0.12, 3.5, 6.4), new THREE.MeshStandardMaterial({ roughness: 0.55, map: board(1536, 840, (g, w, h) => { g.fillStyle = '#10141d'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff4a26'; g.fillRect(0, h - 26, w, 26); const ids = ['takepole', ...Object.keys(BRANDS).slice(1, 12)]; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) logo(g, ids[(r * 3 + c * 5) % 12], 192 + c * 384, 110 + r * 195, 280, 90, { ink: r % 2 ? '#f5f1e8' : '#ffb21a', cut: '#10141d' }); }) }), -0.95, 1.75, 0, pod);
  // The winning car and the number 1 board it stops at
  const car = fleet.build(lead); root.add(car.group); car.setTyre(top[0].endTyre ?? 1); mesh(new THREE.BoxGeometry(0.08, 0.8, 0.7), new THREE.MeshStandardMaterial({ roughness: 0.5, map: board(128, 128, (g) => { g.fillStyle = '#ffc23a'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#10141d'; g.font = 'italic 900 110px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1', 60, 70); }) }), 0.9, 0.55, 0.1);
  // Drivers. The winner starts in the car; the other two are already waiting by the podium.
  const people = top.slice(0, 3).map((g, i) => { const p = buildPerson(suited(g), { helmet: true, badge: badgeOf(g), face: g.face }); root.add(p.group); if (i) { p.wear(false); p.group.position.set(-1.6, steps[i][1], 4.4 + steps[i][0]); } return p; }), hero = people[0];
  const cups = top.slice(0, 3).map((_, i) => { const c = buildTrophy(i + 1); root.add(c); return c; });
  // The winner's crew cheering beside the car, in two frozen poses that swap
  const crowd = [POSES.cheer, POSES.clap].map((pose) => { const list = []; for (let i = 0; i < 9; i++) { const p = buildPerson({ ...faceOf({ id: 'ai' + (i * 5 + 1), team: top[0].team }), suit: [lead.trio[0], lead.trio[1]] }); p.pose(i % 3 === 1 && pose === POSES.cheer ? POSES.fist : pose); p.group.position.set(-3.1 - (i % 2) * 0.6, 0, -4.9 + i * 0.62); p.group.rotation.y = 0.25; list.push(bake(p)); p.dispose(); } const o = new THREE.Group(); const m = fabric({ roughness: 0.8 }); list.forEach((g, i) => { const q = new THREE.Mesh(g, m); q.castShadow = true; q.userData.k = i; o.add(q); junk.push(q); }); root.add(o); return o; });
  // Confetti
  const CN = 520, bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.055, 0.032), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CN), seed = Array.from({ length: CN }, () => [Math.random(), Math.random(), Math.random(), Math.random()]), col = new THREE.Color(); bits.frustumCulled = false; bits.visible = false; seed.forEach((s, i) => bits.setColorAt(i, col.set([lead.trio[0], lead.trio[1], 0xffc23a, 0xffffff, 0xff4a26][i % 5]))); root.add(bits);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), one = V(1, 1, 1), h = V(), tmp = V(); let t = 0;
  // Where the car is: rolls in along the pit lane (local z rises) and stops at the board
  const carZ = () => -2.6 - 26 * (1 - ease(0, 3.4, t)) ** 1.6;
  const cam = { pos: V(), look: V(), fov: 40, cut: false }; let shot = -1;
  return {
    top, get t() { return t; }, get done() { return t > LENGTH; }, cam, skip() { t = LENGTH + 1; },
    update(dt) {
      const t0 = t; t += dt; const z = carZ(), v = Math.max(0, -(this.z - z || 0) / Math.max(dt, 1e-3)); this.z = z;
      car.group.position.set(0, 0, z); car.group.rotation.y = -Math.PI / 2; car.update(dt, t < 3.4 ? v : 0, 0, 0, false, null); car.seated(false);
      // Hero: sit → stand up in the car → arms up → jump down → walk → podium
      const G = hero.group, S = POSES;
      if (t < 4) { G.position.set(0, 0.42, z - 0.12); G.rotation.y = -Math.PI / 2; hero.pose(S.sit); }
      else if (t < 7.6) { const k = ease(4, 5.2, t); G.position.set(0, 0.42 + 0.28 * k, z - 0.12); hero.pose(blend(S.sit, t < 5.4 ? S.stand : S.cheer, t < 5.4 ? k : 1), t < 5.4 ? 1 : 1 - Math.exp(-dt * 7)); if (t > 5.6) hero.spine.rotation.x = Math.sin(t * 9) * 0.06; }
      else if (t < 8.7) { const k = ease(7.6, 8.5, t); hero.spine.rotation.x = 0; G.position.set(1.55 * k, 0.7 * (1 - k) + 1.6 * k * (1 - k), z - 0.12); G.rotation.y = -Math.PI / 2 * (1 - k); hero.pose(k < 0.75 ? blend(S.stand, S.crouch, 0.35) : S.stand, 0.2); }
      else if (t < 10.4) { G.position.set(1.55, 0, z - 0.12); G.rotation.y = 0; hero.pose(t < 9.7 ? S.fist : S.stand, 1 - Math.exp(-dt * 8)); }
      else { if (t0 < 10.4) { hero.wear(false); hero.pose(S.hold); } const lift = t > 14 ? 1 : 0; G.position.set(-1.6, steps[0][1] + (lift ? Math.abs(Math.sin(t * 5.2)) * 0.05 * (1 - ease(17, 20, t)) : 0), 4.4); G.rotation.y = 0; hero.pose(lift ? S.lift : S.hold, 1 - Math.exp(-dt * 7)); }
      people.slice(1).forEach((p, i) => p.pose(t < 11.5 + i * 0.4 ? S.stand : S.hold, 1 - Math.exp(-dt * 6)));
      // Trophies sit between the hands
      root.updateMatrixWorld(); const inv = root.matrixWorld.clone().invert();
      people.forEach((p, i) => { const c = cups[i]; c.visible = t > (i ? 12 : 10.4); if (!c.visible) return; p.arms[0].ha.getWorldPosition(h); p.arms[1].ha.getWorldPosition(tmp); h.add(tmp).multiplyScalar(0.5).applyMatrix4(inv); c.position.copy(h).add(tmp.set(i ? 0.03 : 0.01, i === 0 && t > 14 ? -0.02 : -0.3, 0)); });
      crowd.forEach((g, i) => { g.visible = i === (t < 12 ? 0 : 1); g.children.forEach((q) => (q.position.y = Math.max(0, Math.sin(t * 6 + q.userData.k * 1.9)) * (i ? 0.02 : 0.09))); });
      bits.visible = t > 14; if (bits.visible) { const u = t - 14; seed.forEach(([a, b, c, d], i) => { const up = 2.2 + b * 3.4, fall = 0.55 + c * 0.5, y = 2.4 + up * (1 - Math.exp(-u * 1.9)) - fall * u * 1.05 + (d - 0.5); E.set(u * (3 + a * 6), u * (2 + c * 5), i); M.compose(h.set(-2.4 + a * 5.5 + Math.sin(u * 2 + i) * 0.18, Math.max(0.02, y), 4.4 + (d - 0.5) * 9 * (0.3 + 0.7 * (1 - Math.exp(-u * 2.2)))), Q.setFromEuler(E), one); bits.setMatrixAt(i, M); }); bits.instanceMatrix.needsUpdate = true; }
      // Cameras
      const s = t < 4 ? 0 : t < 7.6 ? 1 : t < 10.4 ? 2 : t < 14 ? 3 : 4; cam.cut = s !== shot; shot = s;
      if (s === 0) { cam.pos.copy(world(4.2, 0.75, 1.8)); cam.look.copy(world(0, 0.6, Math.max(z, -12))); cam.fov = 42; }
      if (s === 1) { const k = ease(4, 7.6, t); cam.pos.copy(world(4.6 - k * 0.5, 1.35 + k * 0.25, 0.4 + k * 0.7)); cam.look.copy(world(0, 1.25 + k * 0.25, -2.7)); cam.fov = 44 - k * 6; }
      if (s === 2) { cam.pos.copy(world(6.3, 1.5, -0.3)); cam.look.copy(world(1.1, 1.05, -2.7)); cam.fov = 36; }
      if (s === 3) { const k = ease(10.4, 14, t); cam.pos.copy(world(4.9 - k * 0.8, 1.75, 4.4 - 2.6 + k * 1.8)); cam.look.copy(world(-1.6, 1.72, 4.4)); cam.fov = 42 - k * 9; }
      if (s === 4) { const k = ease(14, LENGTH, t); cam.pos.copy(world(4.3 + k * 1.5, 1.5 + k * 0.7, 4.4 + 1.6 * Math.cos(k * 2))); cam.look.copy(world(-1.6, 2.15 - k * 0.2, 4.4)); cam.fov = 44; }
      return cam;
    },
    end() { scene.remove(root); people.forEach((p) => p.dispose()); for (const o of junk) { o.geometry.dispose(); for (const m of [].concat(o.material)) { m.map?.dispose(); m.dispose(); } } },
  };
}

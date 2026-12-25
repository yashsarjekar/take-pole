// Ten team garages under the pit building: open bays, team walls, lights and signs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BRANDS, TEAMS, logo, mark } from './brands.js';

export const GARAGE = { height: 4.2, depth: 6 };
const sheet = (rows, wide, high, W, H, draw) => { // one row per team, drawn in metres
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), rh = H / rows;
  for (let i = 0; i < rows; i++) { g.save(); g.beginPath(); g.rect(0, i * rh, W, rh); g.clip(); g.translate(0, i * rh); g.scale(W / wide, rh / high); draw(g, i); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
};
const pane = (w, h, x, y, z, row, rows) => { const g = new THREE.PlaneGeometry(w, h).translate(x, y, z), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - (row + 1 - (u.getY(i) * 0.98 + 0.01)) / rows); return g; };

// a → b runs along the front of the building in the driving direction, with the track on the left
export function buildGarages(scene, a, b) {
  const len = a.distanceTo(b), t = b.clone().sub(a).normalize(), basis = new THREE.Matrix4().makeBasis(t.clone().negate(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(t.z, 0, -t.x)).setPosition(b);
  const n = TEAMS.length, W = len / n, H = GARAGE.height, D = GARAGE.depth, solid = [], signs = [], backs = [], lamps = [], c = new THREE.Color();
  const box = (hex, w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), k = new Float32Array(g.attributes.position.count * 3); c.set(hex); for (let i = 0; i < k.length; i += 3) k.set([c.r, c.g, c.b], i); g.setAttribute('color', new THREE.BufferAttribute(k, 3)); g.deleteAttribute('uv'); solid.push(g); };
  TEAMS.forEach(({ id }, i) => {
    const { bg, ink } = BRANDS[id], x = len - (i + 0.5) * W, bay = (W - 0.5) / 3; // our own garage is the first one after the start line
    box('#d5d8da', W, 0.12, D, x, 0.02, -D / 2); box(ink, W - 0.6, 0.02, 0.14, x, 0.09, -0.35); // floor and team line
    box(bg, 0.5, H, D + 0.25, x - W / 2, H / 2, -D / 2 + 0.12); // wall between two teams
    for (const s of [-0.5, 0.5]) { box(bg, 0.42, H, 0.42, x + s * bay, H / 2, -0.1); box(ink, 0.43, 0.16, 0.43, x + s * bay, 1.62, -0.1); }
    box(bg, W, 1.02, 0.5, x, 3.78, 0.24); signs.push(pane(W, 1.0, x, 3.78, 0.5, i, n)); backs.push(pane(W - 0.5, H - 0.5, x, (H - 0.5) / 2 + 0.05, -D + 0.15, i, n));
    for (let k = -1; k <= 1; k++) {
      for (const z of [-1.4, -3.6]) lamps.push(new THREE.BoxGeometry(bay * 0.72, 0.07, 0.16).translate(x + k * bay, H - 0.12, z));
      box('#24272c', bay * 0.62, 0.95, 0.6, x + k * bay, 0.55, -D + 0.6); box(ink, bay * 0.62, 0.07, 0.62, x + k * bay, 1.06, -D + 0.6); // tool cabinets
      for (const q of [-1, 1]) for (let j = 0; j < 3; j++) { const g = new THREE.CylinderGeometry(0.34, 0.34, 0.33, 14).translate(x + k * bay + q * bay * 0.4, 0.26 + j * 0.345, -2.4), m = new Float32Array(g.attributes.position.count * 3); c.set(j === 1 ? bg : '#1b1c1f'); for (let v = 0; v < m.length; v += 3) m.set([c.r, c.g, c.b], v); g.setAttribute('color', new THREE.BufferAttribute(m, 3)); g.deleteAttribute('uv'); solid.push(g); } // tyre stacks
    }
  });
  box(BRANDS[TEAMS[0].id].bg, 0.5, H, D + 0.25, len + 0.2, H / 2, -D / 2 + 0.12);

  const signT = sheet(n, W, 1, 2048, 1024, (g, i) => { const { id, backers } = TEAMS[i], b = BRANDS[id]; g.fillStyle = b.bg; g.fillRect(0, 0, W, 1); g.fillStyle = b.ink; g.fillRect(0, 0.93, W, 0.07);
    logo(g, id, W / 2, 0.48, W * 0.36, 0.62, { cut: b.bg }); logo(g, backers[0], W * 0.15, 0.48, W * 0.18, 0.42, { ink: b.ink, cut: b.bg }); logo(g, backers[1], W * 0.85, 0.48, W * 0.18, 0.42, { ink: b.ink, cut: b.bg }); });
  const backT = sheet(n, W - 0.5, H - 0.5, 2048, 2048, (g, i) => { const { id, backers } = TEAMS[i], b = BRANDS[id], w = W - 0.5, h = H - 0.5, bay = w / 3;
    g.fillStyle = '#eceef0'; g.fillRect(0, 0, w, h); g.fillStyle = b.bg; g.fillRect(0, 0, w, 2.35); g.fillStyle = b.ink; g.fillRect(0, 2.35, w, 0.07);
    for (let k = 0; k < 3; k++) { const x = (k + 0.5) * bay; if (k === 1) logo(g, id, x, 1.25, bay * 0.8, 1.3, { cut: b.bg, stack: true }); else { mark(g, id, x - bay * 0.27, 1.25, 1.35, b.ink, b.bg); logo(g, backers[k ? 1 : 0], x + bay * 0.17, 0.8, bay * 0.46, 0.5, { ink: b.ink, cut: b.bg });
      for (const q of [0, 1]) { const sx = x + bay * (-0.05 + q * 0.23), sy = 1.3; g.fillStyle = '#0a0d12'; g.fillRect(sx, sy, bay * 0.21, 0.8); g.strokeStyle = q ? '#58e08a' : '#5cc3ff'; g.lineWidth = 0.035; g.beginPath(); for (let p = 0; p <= 14; p++) g.lineTo(sx + 0.08 + (p / 14) * (bay * 0.21 - 0.16), sy + 0.42 + Math.sin(p * 1.3 + i + q * 2) * 0.17 * Math.cos(p * 0.6 + i)); g.stroke(); } } // telemetry screens
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect((k + 1) * bay - 0.02, 0, 0.04, h); } });
  const add = (l, m, shadow = true) => { const o = new THREE.Mesh(mergeGeometries(l), m); o.applyMatrix4(basis); o.receiveShadow = shadow; o.castShadow = shadow; scene.add(o); return o; };
  // Far bays are beyond the reach of live shadows, so their shade is built in, with a soft glow from the ceiling lights
  const lit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }); lit.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vIn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIn = position.z;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vIn;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat deep = smoothstep(.05, -1.6, vIn); diffuseColor.rgb *= 1. - .68 * deep;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * .3 * deep;'); };
  add(solid, lit); add(signs, new THREE.MeshStandardMaterial({ map: signT, emissiveMap: signT, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.5 }), false).receiveShadow = true;
  add(backs, new THREE.MeshStandardMaterial({ color: new THREE.Color(0.32, 0.32, 0.34), map: backT, emissiveMap: backT, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.6 }), false); add(lamps, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.3, 2.4) }), false);
}

// Trackside barrier panels: 8 m each, every sponsor in two colour schemes, plus our own name and a few bare ones
export function wallPanels() {
  const ids = Object.keys(BRANDS).slice(0, 13), cells = 28, W = 2048, H = 2380, cw = W / 2, ch = H / 14, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < cells; i++) {
    const id = ids[i >> 1], b = BRANDS[id], flip = i % 2, bg = !id ? (flip ? '#c9cdd0' : '#e6e6e2') : flip ? b.ink : b.bg, ink = flip ? b?.bg : b?.ink; g.save(); g.translate((i % 2) * cw, (i >> 1) * ch); g.beginPath(); g.rect(0, 0, cw, ch); g.clip();
    g.fillStyle = bg; g.fillRect(0, 0, cw, ch); if (id) logo(g, id, cw / 2, ch / 2 - 4, cw * 0.8, ch * 0.62, { ink, cut: bg }); else { g.fillStyle = flip ? '#d2452a' : '#2b3a8c'; for (let x = 0; x < 4; x++) g.fillRect(x * 256, 0, 128, ch * 0.24); }
    const d = g.createLinearGradient(0, 0, 0, ch); d.addColorStop(0, 'rgba(255,255,255,.10)'); d.addColorStop(0.5, 'rgba(0,0,0,0)'); d.addColorStop(1, 'rgba(30,24,16,.42)'); g.fillStyle = d; g.fillRect(0, 0, cw, ch); // road dirt
    for (let k = 0; k < 46; k++) { g.fillStyle = `rgba(25,20,15,${0.04 + r() * 0.12})`; g.fillRect(r() * cw, ch * (0.35 + r() * 0.65), 20 + r() * 130, 1 + r() * 2.5); }
    g.fillStyle = 'rgba(0,0,0,.45)'; for (const x of [0, cw / 2 - 1, cw - 3]) g.fillRect(x, 0, 3, ch); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, cw, 4); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  // Sponsors book stretches of wall, so the same panel repeats a few times before the next one starts
  const plan = (count, seed) => { s = seed; const out = [0, 0, 0, 0, 0]; let last = 0; // our own name at the start line
    while (out.length < count) { let k; do k = r() < 0.06 ? 26 + ((r() * 2) | 0) : (r() * 26) | 0; while (k >> 1 === last); last = k >> 1; const run = 3 + ((r() * 4) | 0); for (let j = 0; j < run && out.length < count; j++) out.push(k); } return out; };
  const cell = (k) => ({ u0: (k % 2) / 2 + 0.0008, u1: (k % 2) / 2 + 0.4992, v0: 1 - ((k >> 1) + 0.985) / 14, v1: 1 - ((k >> 1) + 0.015) / 14 });
  return { map: t, plan, cell };
}

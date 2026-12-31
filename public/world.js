import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TRACK as T, PIT } from '/shared/track.js';
import { LINE, speeds } from '/shared/line.js';
import { makeClouds, CLOUDS } from './clouds.js';
import { buildGarages, wallPanels, GARAGE } from './pits.js';

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
function tex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}
export const at = (i, lat, y = 0) => { i = ((i % T.N) + T.N) % T.N; return new THREE.Vector3(T.x[i] - T.ty[i] * lat, y + T.z[i], T.y[i] + T.tx[i] * lat); };

// Strip of road-like surface between two lateral offsets.
function ribbon(a, b, ya, yb, metres, mask) {
  const pos = [], uv = [], nor = [], idx = [];
  for (let i = 0; i <= T.N; i++) {
    const A = at(i, typeof a === 'function' ? a(i % T.N) : a, ya), B = at(i, typeof b === 'function' ? b(i % T.N) : b, yb), v = (i * T.ds) / metres;
    pos.push(A.x, A.y, A.z, B.x, B.y, B.z); uv.push(0, v, 1, v); nor.push(0, 1, 0, 0, 1, 0);
    if (i < T.N && (!mask || mask(i))) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
const speckle = (g, w, h, n, f) => { for (let i = 0; i < n; i++) { g.fillStyle = f(); g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 3); } };

// Breaks up tiling: samples in world space and layers large-scale variation on top
const NOISE = 'float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); } float fbm(vec2 p){ return vn(p)*.5 + vn(p*2.3+7.)*.3 + vn(p*5.1+3.)*.2; }';
export const WET = { value: 0 }; // 0 dry, 1 soaked: shared by every surface
function natural(mat, key, body, { photo = {}, normal = '', rough = '', last = '', shine = '' } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = WET; let decl = 'uniform float uWet;\n'; for (const k in photo) { sh.uniforms[k] = { value: photo[k] }; decl += `uniform sampler2D ${k};\n`; }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\n' + decl + NOISE).replace('#include <map_fragment>', body.includes('MAP') ? body.replace('MAP', '#include <map_fragment>\n') : body)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough).replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + last).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + shine)
      // Flat ground: the photo's normal map is applied directly in world space
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (normal && `{ vec3 nt = ${normal}; normal = normalize((viewMatrix * vec4(nt.x, max(nt.z, .2), nt.y, 0.)).xyz); }`));
  };
  mat.customProgramCacheKey = () => key; return mat;
}
// Photographed walls, roofs and bark. uv is in metres, and one picture covers `metres` of it. The photo is evened out to a quarter grey, so the
// material's own colour is the paint. keep: how much of the photo's own tints stay. deep: how strong its light and dark is. shine: how rough at most and at least
function clad(mat, key, set, metres, { keep = 0.4, deep = 1, bump = 1, shine = [0.6, 0.95], mask = '', stains = true, more = '' } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { cP: { value: set.photo }, cD: { value: set.detail } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec2 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz; vM = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec2 vM; uniform sampler2D cP, cD;\n' + NOISE)
      .replace('#include <map_fragment>', `#include <map_fragment>\nvec2 cm = vM / ${metres.toFixed(3)}; float only = 1.; ${mask} vec3 cd = texture2D(cD, cm).rgb, cp = texture2D(cP, cm).rgb * 4.; cp = max(mix(vec3(dot(cp, vec3(.3, .55, .15))), cp, ${keep.toFixed(2)}), vec3(.02)); diffuseColor.rgb *= mix(vec3(1.), pow(cp, vec3(${deep.toFixed(2)})), only);
        ${stains ? 'vec2 cs = vec2(vWp.x + vWp.z, vWp.y); diffuseColor.rgb *= mix(1., (.8 + .36 * fbm(cs * vec2(.21, .33))) * (.88 + .22 * fbm(cs * vec2(1.7, .16))), only);' : ''} ${more}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, mix(${shine[1].toFixed(2)}, ${shine[0].toFixed(2)}, cd.b), only);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), a = cross(q1, normal), b = cross(normal, q0); vec2 s0 = dFdx(vM), s1 = dFdy(vM), l = (cd.rg * 2. - 1.) * ${bump.toFixed(2)} * only; vec3 t = a * s0.x + b * s1.x, u = a * s0.y + b * s1.y; float d = max(dot(t, t), dot(u, u)); if (d > 0.) { d = inversesqrt(d); normal = normalize(t * d * l.x + u * d * l.y + normal * sqrt(max(.1, 1. - dot(l, l)))); } }`);
  };
  mat.customProgramCacheKey = () => key; return mat;
}
// A box whose uv is in metres; `from` moves the picture along, so boxes side by side do not repeat each other
function metric(w, h, d, from = 0) { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, S = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < u.count; i++) { const [a, b] = S[i >> 2]; u.setXY(i, u.getX(i) * a + from, u.getY(i) * b + from * 0.37); } return g; }
// Panes of coated glass in thin frames. Every pane leans a hair differently, so each one mirrors its own piece of sky, and some blinds are down
const PANES = `vec2 gp = vec2(vM.x / 1.6, vM.y), gf = fract(gp); float gid = hh(vec2(floor(gp.x), floor(vWp.y * .4))), gw = fwidth(gp.x) + .001, bar = 1. - smoothstep(.03, .03 + gw, min(gf.x, 1. - gf.x)); bar *= 1. - smoothstep(.25, .8, gw);
  float blind = step(.72, gid) * step(fract(gid * 37.) * 1.6 + .25, vM.y); diffuseColor.rgb = mix(mix(diffuseColor.rgb * (.7 + .5 * fract(gid * 91.)), vec3(.42, .41, .38), blind * .75), vec3(.05, .055, .06), bar);`;

// Photo-scanned turf. Its colour is pulled from autumn brown towards mown green; the detail is the photo's.
const TURF = `vec2 w = vWp.xz; vec3 pc = mix(texture2D(map, w * .31).rgb, texture2D(map, w.yx * .083 + .37).rgb, .38); float f = fbm(w * .045), f2 = fbm(w * .35);
  vec3 det = mix(vec3(dot(pc, vec3(.2126,.7152,.0722)) / .235), pc / vec3(.309,.227,.102), .3);
  diffuseColor.rgb *= vec3(.105,.142,.04) * det * mix(vec3(.84, .96, .8), vec3(1.4, 1.14, .8), smoothstep(.42, .74, f)) * (.78 + f2 * .44);`;

const CLAD = ['plaster', 'metal', 'concrete', 'bark', 'paint', 'tiles'], CAB = ['carbon', 'rubber', 'suede', 'leather', 'cloth', 'smudge'];
export async function loadPhotos() {
  const L = new THREE.TextureLoader(), get = async (n, srgb, repeat = true) => { const t = await L.loadAsync(`textures/${n === 'sky' ? n : 'small/' + n}.jpg`); t.userData.name = n; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; } return t; };
  const [sky, tar, tarN, tarR, turf, turfN, turfR, info] = await Promise.all([get('sky', false, false), get('asphalt', true), get('asphalt-n'), get('asphalt-r'), get('grass', true), get('grass-n'), get('grass-r'), fetch('textures/sky.json').then((r) => r.json())]);
  // Buildings and the cockpit start in plain paint; their photos come once the game is up
  const flat = (n, c, srgb) => { const t = tex(canvas(1, 1, (g) => { g.fillStyle = c; g.fillRect(0, 0, 1, 1); }), { srgb }); t.userData.name = n; t.anisotropy = 8; return t; }, clad = Object.fromEntries(CLAD.map((n) => [n, { photo: flat('clad/' + n, 'rgb(137,137,137)', true), detail: flat(`clad/${n}-d`, 'rgb(128,128,160)', false) }]));
  const cab = Object.fromEntries(CAB.map((n) => [n, flat('cab/' + n, n === 'smudge' ? '#000' : 'rgb(128,128,128)', false)]));
  sky.wrapS = THREE.RepeatWrapping; sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter;
  return { sky, tar, tarN, tarR, turf, turfN, turfR, info, clad, cab };
}

// The full pictures are fifty times bigger. They replace the small ones after the game has started, one at a time
export async function sharpen(ph, pause, phone) {
  for (const t of [...CAB.map((n) => ph.cab[n]), ph.tarN, ph.tar, ...CLAD.flatMap((n) => [ph.clad[n].photo, ph.clad[n].detail]), ph.turf, ph.turfN, ph.tarR, ph.turfR]) { const n = t.userData.name, img = new Image(); img.src = `textures/${n}${phone && /^clad\/\w+$/.test(n) ? '-s' : ''}.jpg`; try { await img.decode(); } catch { continue; } await pause(); t.dispose(); t.image = img; t.needsUpdate = true; }
}

export function buildWorld(scene, renderer, geo, ph, phone) {
  // Photographed sky. It is turned so its real sun sits where the game's sun shines from.
  const el = ph.info.sunElev * Math.PI / 180, az = Math.atan2(0.6, -0.66), GAIN = 2;
  const sunDir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  const haze = new THREE.Vector3(...ph.info.horizon.map((c) => c * GAIN)), clouds = makeClouds(renderer, sunDir, haze, phone);
  // The ball goes wherever the camera goes, so nobody can drive far enough to see past its edge
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4500, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { map: { value: ph.sky }, turn: { value: ph.info.sunU - az / (2 * Math.PI) }, uWet: WET, gain: { value: ph.info.range * GAIN }, cA: clouds.out.a, cB: clouds.out.b, cMix: clouds.out.mixed, cShow: clouds.out.show, haze: { value: haze }, sun: { value: sunDir } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }',
    fragmentShader: CLOUDS + 'varying vec3 vD; uniform sampler2D map; uniform vec3 haze, sun; uniform float turn, gain, uWet; void main(){ vec3 d = normalize(vD); vec3 c = texture2D(map, vec2(atan(d.z, d.x) * .15915494 + turn, clamp(asin(d.y) * .63661977, .004, .998))).rgb; c *= c; c *= vec3(.93, 1.07, .98) * gain; if (cShow > 0.) { vec4 k = clouds(d); float up = max(d.y, 0.), s = max(dot(d, sun), 0.); vec3 b = mix(haze, vec3(.2, .42, .98), pow(up, .42)) * (1. - .25 * up); b += vec3(1., .86, .66) * (.5 * pow(s, 9.) + 1.6 * pow(s, 90.) + 60. * smoothstep(.99985, .99995, s)); c = mix(c, b * (1. - k.a) + k.rgb, cShow); } vec3 g = mix(vec3(.5, .54, .59), vec3(.3, .33, .38), smoothstep(.0, .9, d.y)) * (.8 + .5 * smoothstep(.1, 1.4, dot(c, vec3(.33)))); gl_FragColor = vec4(mix(c, g, min(1., uWet * 1.15)), 1.); }' }));
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
  es.add(sky); const eg = new THREE.Mesh(new THREE.CircleGeometry(900, 40).rotateX(-Math.PI / 2).translate(0, -6, 0), new THREE.MeshBasicMaterial({ color: 0x3a3f2c })), er = new THREE.Mesh(new THREE.PlaneGeometry(60, 1800).rotateX(-Math.PI / 2).translate(0, -5.5, 0), new THREE.MeshBasicMaterial({ color: 0x33343a })); es.add(eg, er);
  scene.environment = pm.fromScene(es, 0, 1, 10000).texture;
  // In the rain everything mirrors a grey sky instead. Made ahead of time by greyDay(), once the game is up
  const bright = scene.environment, skyMat = sky.material; let dull = null; const greyDay = () => { const s = new THREE.Scene(), was = WET.value; s.add(new THREE.Mesh(sky.geometry, skyMat), eg.clone(), er.clone()); WET.value = 1; dull = pm.fromScene(s, 0, 1, 10000).texture; WET.value = was; };
  scene.environmentIntensity = 0.85;
  sky.frustumCulled = false; scene.add(sky);
  scene.fog = new THREE.Fog(new THREE.Color().setRGB(...ph.info.horizon.map((c) => c * GAIN)), 420, 5200);
  const hemi = new THREE.HemisphereLight(0xa9c4ff, 0x5b5138, 0.3), earth = new THREE.Color().setRGB(0.95, 1.02, 0.56); hemi.groundColor.copy(earth); scene.add(hemi); // earth: sunlight thrown back up by grass and asphalt
  const sun = new THREE.DirectionalLight(0xfff0dc, 4.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 100, far: 300 });
  sun.shadow.bias = -0.00008; sun.shadow.normalBias = 0.018; // small, or shadows start away from the things that cast them
  scene.add(sun, sun.target);

  // Ground
  const turf = (o) => natural(new THREE.MeshStandardMaterial({ map: ph.turf, roughness: 1, ...o }), 'turf', TURF, { photo: { tN: ph.turfN, tR: ph.turfR }, normal: '(texture2D(tN, vWp.xz * .31).xyz * 2. - 1.) * vec3(.8, .8, 1.)', rough: 'roughnessFactor = .55 + .45 * texture2D(tR, vWp.xz * .31).g;' });
  const g0 = new THREE.PlaneGeometry(6000, 6000); g0.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(g0, turf({ color: 0xe4e4e4 }));
  ground.position.y = -0.25; ground.receiveShadow = true; scene.add(ground);

  const corner = new Float32Array(T.N);
  for (let i = 0; i < T.N; i++) { let m = 0; for (let j = -14; j <= 14; j++) m = Math.max(m, Math.abs(T.k[(i + j + T.N) % T.N])); corner[i] = m; }
  const isCorner = (i) => corner[i] > 1 / 190;
  const add = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = shadow; scene.add(m); return m; };

  add(ribbon((i) => -T.wl[i] - 1, (i) => T.wo[i] + 1, -0.1, -0.1, 26), turf({ side: THREE.DoubleSide }));
  const paint = tex(canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#33455a'; g.fillRect(0, 0, w, h); g.fillStyle = '#b5563c';
    for (let i = -1; i < 2; i++) { g.beginPath(); g.moveTo(0, i * h + 40); g.lineTo(w, i * h + 170); g.lineTo(w, i * h + 226); g.lineTo(0, i * h + 96); g.fill(); }
    speckle(g, w, h, 9000, () => `rgba(20,20,24,${rnd() * 0.35})`);
  }));
  const pm1 = natural(new THREE.MeshStandardMaterial({ map: paint, roughness: 0.92, side: THREE.DoubleSide }), 'paint', 'MAP float pf = fbm(vWp.xz * .9), pg = vn(vWp.xz * 60.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09,.09,.095), smoothstep(.5,.78,pf) * .55) * (.78 + pg * .3);');
  add(ribbon((i) => -Math.min(T.hw[i] + 8.5, T.wl[i] - 0.4), (i) => -T.hw[i] - 0.3, -0.04, -0.02, 14, isCorner), pm1);
  add(ribbon((i) => T.hw[i] + 0.3, (i) => Math.min(T.hw[i] + 8.5, T.wr[i] - 0.4), -0.02, -0.04, 14, isCorner), pm1);

  // Asphalt: grain, rubbered line, seams, white edge lines
  const W = 1024, H = 1024;
  const asphaltC = canvas(W, H, (g) => {
    g.fillStyle = '#4b4b50'; g.fillRect(0, 0, W, H);
    const gr = g.createLinearGradient(0, 0, W, 0);
    for (const [p, a] of [[0, 0], [0.2, 0.05], [0.36, 0.42], [0.5, 0.26], [0.64, 0.42], [0.8, 0.05], [1, 0]]) gr.addColorStop(p, `rgba(12,12,15,${a})`);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(15,15,18,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
    g.fillStyle = '#eceae4'; g.fillRect(14, 0, 20, H); g.fillRect(W - 34, 0, 20, H);
  });
  // Grain comes from scanned race track asphalt
  const tarry = `vec2 tw = vWp.xz; vec3 tp = mix(texture2D(tP, tw * .5).rgb, texture2D(tP, tw.yx * .193 + .4).rgb, .35) / .25; float tl = dot(tp, vec3(.333)), crack = smoothstep(.86, .55, tl);
    tp = max(mix(vec3(tl), tp, .5), vec3(.5)); float tf = fbm(tw * .11); diffuseColor.rgb *= mix(tp, vec3(1.), .45 * smoothstep(.4, .7, diffuseColor.r)) * (.76 + tf * .48); diffuseColor.rgb *= 1. - .45 * uWet;`;
  add(ribbon((i) => -T.hw[i] - 0.3, (i) => T.hw[i] + 0.3, 0, 0, 16), natural(new THREE.MeshStandardMaterial({ map: tex(asphaltC), roughness: 0.9, side: THREE.DoubleSide }), 'tar', 'MAP' + tarry, { photo: { tP: ph.tar, tN: ph.tarN, tR: ph.tarR }, normal: '(texture2D(tN, vWp.xz * .5).xyz * 2. - 1.) * vec3(vec2(.8 * (1. - crack) * (1. - .85 * uWet)), 1.)', rough: 'roughnessFactor = clamp(.62 + .36 * texture2D(tR, vWp.xz * .5).g, 0., 1.); roughnessFactor = mix(roughnessFactor, .07 + .3 * smoothstep(.35, .7, fbm(vWp.xz * .21)), uWet);', last: 'gl_FragColor.a = 1. - .4 * uWet;', shine: 'reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, vec3(dot(reflectedLight.indirectSpecular, vec3(.25, .55, .2))), min(1., uWet * 3.));' })); // the alpha tells light.js how much this road reflects

  // Kerbs
  const kt = tex(canvas(8, 64, (g) => { g.fillStyle = '#f1efe9'; g.fillRect(0, 0, 8, 32); g.fillStyle = '#c8211b'; g.fillRect(0, 32, 8, 32); }));
  const km = natural(new THREE.MeshStandardMaterial({ map: kt, roughness: 0.6, side: THREE.DoubleSide }), 'kerb', 'MAP float kd = fbm(vWp.xz * 1.3), kf = fbm(vWp.zx * 7.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035,.033,.032), smoothstep(.38,.8,kd) * .7 * (.55 + kf * .8)); diffuseColor.rgb *= .72 + kf * .4;');
  const kerb = (i) => corner[i] > 1 / 240;
  add(ribbon((i) => -T.hw[i] - 1.4, (i) => -T.hw[i] - 0.2, 0.09, 0.02, 3.2, kerb), km);
  add(ribbon((i) => T.hw[i] + 0.2, (i) => T.hw[i] + 1.4, 0.02, 0.09, 3.2, kerb), km);

  // Rubber laid down in braking zones
  const skid = tex(canvas(512, 512, (g, w, h) => { for (const c of [0.36, 0.43, 0.56, 0.63]) for (let i = 0; i < 9; i++) { const x = (c + (rnd() - 0.5) * 0.05) * w; const y = rnd() * h, l = 90 + rnd() * 330, gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgba(8,8,10,0)'); gr.addColorStop(0.4, `rgba(8,8,10,${0.16 + rnd() * 0.3})`); gr.addColorStop(1, 'rgba(8,8,10,0)'); g.fillStyle = gr; for (const o of [-h, 0, h]) { g.save(); g.translate(0, o); g.fillRect(x, y, 7 + rnd() * 6, l); g.restore(); } } }));
  const turns = []; for (let i = 0; i < T.N; i++) if (Math.abs(T.k[i]) > 1 / 95 && (!turns.length || (i - turns.at(-1)) * T.ds > 160)) turns.push(i);
  const brake = new Uint8Array(T.N); for (const c of turns) for (let j = -70; j < 25; j++) brake[(c + j + T.N) % T.N] = 1;
  add(ribbon((i) => -T.hw[i], (i) => T.hw[i], 0.012, 0.012, 46, (i) => brake[i]), new THREE.MeshStandardMaterial({ map: skid, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));

  // Real grass blades on the verges, drawn only close to the camera
  const near = [];
  { const pos = [], nor = [], col = [], c3 = new THREE.Color();
    for (let b = 0; b < 16; b++) { const a = b * 2.4, r = 0.05 + (b % 5) * 0.07, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.032 + (b % 4) * 0.011, w = 0.006, lx = Math.cos(a * 1.7) * 0.035, lz = Math.sin(a * 1.7) * 0.035, px = -Math.sin(a) * w, pz = Math.cos(a) * w; pos.push(x - px, 0, z - pz, x + px, 0, z + pz, x + lx, h, z + lz); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0); for (const l of [0.17, 0.17, 0.225]) { c3.setHSL(0.21 + (b % 3) * 0.015, 0.34, l); col.push(c3.r, c3.g, c3.b); } }
    const bg = new THREE.BufferGeometry(); for (const [k, a] of [['position', pos], ['normal', nor], ['color', col]]) bg.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
    const bm = natural(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), 'blade', 'MAP', { normal: 'vec3(0., 0., 1.)' }), q0 = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(), tint = new THREE.Color(), step = 25;
    for (let s0 = 0; s0 < T.N; s0 += step) { const n = 3000, im = new THREE.InstancedMesh(bg, bm, n), m4 = new THREE.Matrix4();
      for (let j = 0; j < n; j++) { const i = (s0 + Math.floor(rnd() * step)) % T.N, sd = rnd() < 0.5 ? -1 : 1, lim = sd > 0 ? T.wr[i] : T.wl[i], from = T.hw[i] + (isCorner(i) ? 8.9 : 0.5), lat = from + (lim - from) * rnd() ** 1.35; if (lim <= from) { im.setMatrixAt(j, m4.makeScale(0, 0, 0)); continue; } const p = at(i, sd * lat, -0.1); p.x += T.tx[i] * (rnd() - 0.5) * 2; p.z += T.ty[i] * (rnd() - 0.5) * 2; const k = 0.8 + rnd() * 0.7; im.setMatrixAt(j, m4.compose(p, q0.setFromAxisAngle(Y, rnd() * 6.3), sc.set(k * 1.7, k, k * 1.7))); im.setColorAt(j, tint.setRGB(0.8 + rnd() * 0.5, 0.85 + rnd() * 0.3, 0.7 + rnd() * 0.3)); }
      im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); near.push(im); } }

  // Racing line painted on the road: green = go, amber = lift, red = brake (compared with the car's speed now)
  const gg = ribbon((i) => LINE.lat[i] - 0.42, (i) => LINE.lat[i] + 0.42, 0.03, 0.03, 4), safe = speeds(0.74, 0.66), sv = new Float32Array((T.N + 1) * 2);
  for (let i = 0; i <= T.N; i++) sv[i * 2] = sv[i * 2 + 1] = safe[i % T.N]; gg.setAttribute('safe', new THREE.BufferAttribute(sv, 1));
  const guide = new THREE.Mesh(gg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { v: { value: 0 }, car: { value: new THREE.Vector2() }, dir: { value: new THREE.Vector2(1, 0) } },
    vertexShader: 'attribute float safe; varying float vS; varying vec2 vUv; varying vec2 vP; void main(){ vS = safe; vUv = uv; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying float vS; varying vec2 vUv, vP; uniform float v; uniform vec2 car, dir; void main(){ float d = dot(vP - car, dir); if (d < 4. || distance(vP, car) > d * 1.6 + 12.) discard; float reach = d / max(v, 20.);
      float over = v - vS; vec3 c = mix(vec3(.05,.75,.22), vec3(1.,.62,.05), smoothstep(-7., 0., over)); c = mix(c, vec3(1.,.07,.03), smoothstep(0., 7., over));
      float x = abs(vUv.x - .5) * 2., chev = smoothstep(.62, .56, fract(vUv.y + x * .16)); float a = chev * smoothstep(1., .8, x) * smoothstep(2.6, 1.8, reach) * smoothstep(5., 16., d) * .62; if (a < .01) discard; gl_FragColor = vec4(c, a); }` })); guide.frustumCulled = false; guide.visible = false; scene.add(guide);

  // A bridge where the circuit crosses itself: solid sides on the ramps, a deck edge over the road below
  if (T.z.some((z) => z > 1)) for (const side of [-1, 1]) { const off = (i) => (side > 0 ? T.wr[i] : -T.wl[i]) + side * 1.02, g = ribbon(off, off, 0, 0, 8, (i) => T.z[i] > 0.05), P = g.attributes.position, nn = g.attributes.normal; for (let i = 0; i <= T.N; i++) { const z = T.z[i % T.N]; P.setY(i * 2, z > 4.8 ? z - 1.3 : -0.3); P.setY(i * 2 + 1, z); for (const q of [0, 1]) nn.setXYZ(i * 2 + q, -T.ty[i % T.N] * side, 0, T.tx[i % T.N] * side); } add(g, new THREE.MeshStandardMaterial({ color: 0xa8a59c, roughness: 0.9, side: THREE.DoubleSide })).castShadow = true; }

  // Brake marker boards before the big stops
  for (const [m, label] of [[150, '150'], [100, '100'], [50, '50']]) { const bt = tex(canvas(128, 160, (g) => { g.fillStyle = '#f3f1ea'; g.fillRect(0, 0, 128, 160); g.fillStyle = '#111'; g.fillRect(0, 0, 128, 12); g.font = '900 58px Arial, sans-serif'; g.textAlign = 'center'; g.fillText(label, 64, 104, 116); }), { repeat: false }), bmt = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.6 });
    for (const c of turns) { const i = (c - Math.round((m + 8) / T.ds) + T.N) % T.N, sd = T.k[c] > 0 ? -1 : 1, b = new THREE.Mesh(new THREE.BoxGeometry(1, 1.25, 0.06), bmt); b.position.copy(at(i, sd * (T.hw[i] + 3.2), 0.95)); b.rotation.y = Math.atan2(-T.tx[i], -T.ty[i]); b.castShadow = true; scene.add(b); } }

  // Barriers and catch fencing
  function wall(side, extra, y0, y1, metres, mat, flip, mask) {
    const off = side > 0 ? (i) => T.wr[i] + extra : (i) => -T.wl[i] - extra;
    const g = ribbon(off, off, y0, y1, 1, mask), p = g.attributes.uv, nn = g.attributes.normal;
    for (let i = 0; i <= T.N; i++) { const v = ((flip ? -1 : 1) * i * T.ds) / metres; p.setXY(i * 2, v, 0); p.setXY(i * 2 + 1, v, 1); const s = -side, k = i % T.N; nn.setXYZ(i * 2, -T.ty[k] * s, 0, T.tx[k] * s); nn.setXYZ(i * 2 + 1, -T.ty[k] * s, 0, T.tx[k] * s); }
    return add(g, mat);
  }
  // Metres past the finish line for each step of the track, and the parts of the right-hand side that belong to the pits
  const mOf = (i) => { const m = i * T.ds; return m > T.length / 2 ? m - T.length : m; }, open = (i) => { const m = mOf(i); return (m > PIT.taper - 4 && m < PIT.wall0) || (m > PIT.wall1 && m < PIT.wall1 + 29); }, pits = (i) => { const m = mOf(i); return m >= PIT.taper - 4 && m <= PIT.wall1 + 29; };
  const ads = wallPanels(), am = new THREE.MeshStandardMaterial({ map: ads.map, roughness: 0.55, side: THREE.DoubleSide });
  am.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif (dot(vNormal, vViewPosition) < 0.) diffuseColor.rgb = vec3(.36, .36, .35); // plain backs'); };
  for (const [side, outer] of [[-1, 0], [1, 0], [1, 1]]) { // each panel is four track steps (8 m) long. Beside the pits there are two lines: the pit wall, and the barrier behind
    const pos = [], uv = [], nor = [], idx = [], plan = ads.plan(Math.ceil(T.N / 4), side > 0 ? 4211 : 977);
    for (let i = 0; i < T.N; i++) { if (side > 0 && (outer ? !pits(i) || (mOf(i) > PIT.first - 4 && mOf(i) < PIT.first + PIT.length + 3) : open(i))) continue; const c = ads.cell(plan[i >> 2]), o = pos.length / 3;
      for (const j of [0, 1]) { const k = (i + j) % T.N, f = ((i % 4) + j) / 4, u = c.u0 + (c.u1 - c.u0) * (side > 0 ? 1 - f : f), lat = side > 0 ? (outer ? T.wo : T.wr)[k] + 1.1 : -T.wl[k] - 1.1; for (const [y, v] of [[-0.1, c.v0], [1.1, c.v1]]) { const p = at(k, lat, y); pos.push(p.x, p.y, p.z); uv.push(u, v); nor.push(T.ty[k] * side, 0, -T.tx[k] * side); } }
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); add(g, am).castShadow = true;
  }
  const ft = tex(canvas(64, 64, (g) => { g.strokeStyle = 'rgba(190,198,208,.75)'; g.lineWidth = 1.6; for (let i = 0; i <= 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.moveTo(0, i); g.lineTo(64, i); g.stroke(); } }));
  ft.repeat.set(1, 3);
  const fm = new THREE.MeshStandardMaterial({ map: ft, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.5, metalness: 0.4 });
  wall(-1, 1.4, 1.1, 4.2, 1.2, fm); wall(1, 1.4, 1.1, 4.2, 1.2, fm, false, (i) => !pits(i));
  const posts = [], M4 = new THREE.Matrix4();
  for (let i = 0; i < T.N; i += 4) { if (!pits(i)) posts.push(at(i, T.wr[i] + 1.5, 2.1)); posts.push(at(i, -T.wl[i] - 1.5, 2.1)); }
  const pi = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 4.4, 0.1), new THREE.MeshStandardMaterial({ color: 0x8d949c, metalness: 0.6, roughness: 0.5 }), posts.length);
  posts.forEach((p, i) => pi.setMatrixAt(i, M4.makeTranslation(p.x, p.y, p.z))); scene.add(pi);

  // Trees
  // Trees: several leafy lobes on real branches. Cards show twigs with gaps, and are shaded darker towards the inside.
  const leafC = canvas(512, 512, (g) => {
    const leaf = (x, y, a, l, c) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.45, -l * 0.34, l, 0); g.quadraticCurveTo(l * 0.45, l * 0.34, 0, 0); g.fill(); g.restore(); };
    for (let b = 0; b < 34; b++) {
      let a = rnd() * 6.283, x = 256 + Math.cos(a) * rnd() * 60, y = 256 + Math.sin(a) * rnd() * 60; const n = 9 + rnd() * 7, dark = b < 14 ? -9 : 0;
      for (let i = 0; i < n; i++) { const nx = x + Math.cos(a) * 15, ny = y + Math.sin(a) * 15; if (Math.hypot(nx - 256, ny - 256) > 226) break; g.strokeStyle = '#3d3220'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (rnd() - 0.5) * 0.7;
        for (const s of [-1, 1, 0]) leaf(x, y, a + s * (0.7 + rnd() * 0.5), 20 + rnd() * 14, `hsl(${76 + rnd() * 26},${34 + rnd() * 22}%,${25 + dark + rnd() * 15}%)`); }
    }
  });
  const leafT = tex(leafC, { repeat: false }); leafT.anisotropy = 4;
  const tm = new THREE.MeshStandardMaterial({ map: leafT, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.5, vertexColors: true }), bark = clad(new THREE.MeshStandardMaterial({ color: 0x6b5c48, roughness: 1 }), 'bark', ph.clad.bark, 1, { keep: 0.75, bump: 1.4, shine: [0.8, 1], stains: false });
  // Sunlight glowing through the leaves when looking towards the sun
  tm.onBeforeCompile = (sh) => { sh.uniforms.sunV = { value: sunDir }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 sunV;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nvec3 sv = normalize((viewMatrix * vec4(sunV, 0.)).xyz); totalEmissiveRadiance += diffuseColor.rgb * vec3(1.1, 1.25, .5) * (.12 + .9 * pow(max(dot(normalize(-vViewPosition), sv), 0.), 3.)) * vColor.g;'); };
  const crown = (lobes, cards, size) => {
    const parts = [], cy = lobes.reduce((a, l) => a + l[1], 0) / lobes.length, d = new THREE.Vector3(), low = Math.min(...lobes.map((l) => l[1] - l[3])), high = Math.max(...lobes.map((l) => l[1] + l[3]));
    for (const [lx, ly, lz, rad] of lobes) for (let i = 0; i < cards; i++) {
      const v = 1 - (2 * (i + 0.5)) / cards, a = i * 2.39996 + lx, q = Math.sqrt(1 - v * v), k = rad * (0.55 + rnd() * 0.45), sz = size * (0.75 + rnd() * 0.6);
      const g = new THREE.PlaneGeometry(sz, sz).rotateZ(rnd() * 6.3).rotateX((rnd() - 0.5) * 1.9).rotateY(-a + Math.PI / 2 + (rnd() - 0.5) * 1.7).translate(lx + Math.cos(a) * q * k, ly + v * k * 0.85, lz + Math.sin(a) * q * k), P = g.attributes.position, N = g.attributes.normal, C = new Float32Array(12);
      for (let j = 0; j < 4; j++) { d.set(P.getX(j) - lx, (P.getY(j) - ly) + 0.3 * rad, P.getZ(j) - lz); const out = Math.min(1, d.length() / (rad * 1.25)); d.normalize(); N.setXYZ(j, d.x + (P.getX(j)) * 0.12, d.y + (P.getY(j) - cy) * 0.12, d.z + (P.getZ(j)) * 0.12); const h = (P.getY(j) - low) / (high - low), c = Math.min(1.15, (0.3 + 0.7 * out * out) * (0.55 + 0.6 * h)); C.set([c, c, c * 0.94], j * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(C, 3)); parts.push(g);
    } return mergeGeometries(parts);
  };
  const ring = (n, r, y, rad, j = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283 + j; return [Math.cos(a) * r * (0.8 + rnd() * 0.4), y + (rnd() - 0.5) * 0.8, Math.sin(a) * r * (0.8 + rnd() * 0.4), rad * (0.8 + rnd() * 0.4)]; });
  const grain = (g, round, long) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * round, u.getY(i) * long); return g; };
  const limb = (x, y, z, r0) => { const e = new THREE.Vector3(x, y, z), b = new THREE.Vector3(0, y * 0.42, 0), dir = e.clone().sub(b), g = grain(new THREE.CylinderGeometry(r0 * 0.35, r0, dir.length(), 5), 1, dir.length()); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())); return g.translate((x) / 2, (y + b.y) / 2, z / 2); };
  const shapes = [[...ring(5, 1.55, 4.7, 1.25), ...ring(4, 1.0, 6.3, 1.2, 0.5), [0.1, 7.6, 0, 1.05]], [...ring(3, 0.55, 4, 0.95), ...ring(3, 0.6, 5.9, 1.0, 1), ...ring(2, 0.35, 7.7, 0.9), [0, 9.1, 0, 0.7]], [...ring(4, 1.9, 4.4, 1.35, 0.3), [0.7, 5.9, 0.4, 1.4], [-0.7, 6.3, -0.5, 1.25]]];
  const kinds = shapes.map((l, i) => crown(l, i === 1 ? 9 : 11, i === 1 ? 1.35 : 1.75));
  const woods = shapes.map((l) => mergeGeometries([grain(new THREE.CylinderGeometry(0.1, 0.24, 5, 9), 1, 3.6).translate(0, 2.2, 0), ...l.slice(0, 6).map(([x, y, z]) => limb(x, y, z, 0.09))]));
  // Real woodland, split into cells so off-screen trees are never drawn
  const cells = new Map(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), lod = [];
  for (let i = 0; i < geo.trees.length; i += 2) { const x = geo.trees[i], z = geo.trees[i + 1], k = Math.floor(x / 160) + ',' + Math.floor(z / 160) + ',' + (rnd() < 0.45 ? 0 : rnd() < 0.5 ? 1 : 2); (cells.get(k) || cells.set(k, []).get(k)).push([x, z]); }
  for (const [k, spots] of cells) {
    const im = new THREE.InstancedMesh(kinds[+k.at(-1)], tm, spots.length);
    spots.forEach(([x, z], i) => { const s = 1.5 + rnd() * 1.1; im.setMatrixAt(i, M4.compose(new THREE.Vector3(x, -0.3, z), q.setFromAxisAngle(up, rnd() * 7), new THREE.Vector3(s, s * (0.95 + rnd() * 0.45), s))); });
    { const tc = new THREE.Color(); for (let i = 0; i < spots.length; i++) im.setColorAt(i, tc.setRGB(0.82 + rnd() * 0.42, 0.86 + rnd() * 0.28, 0.72 + rnd() * 0.3)); }
    im.castShadow = true; im.computeBoundingSphere(); scene.add(im); lod.push(im);
    const tr = new THREE.InstancedMesh(woods[+k.at(-1)], bark, spots.length); tr.instanceMatrix = im.instanceMatrix; tr.computeBoundingSphere(); scene.add(tr); lod.push(tr);
  }

  // Hills on the horizon
  const hill = new THREE.PlaneGeometry(1, 1, 220, 5), hp = hill.attributes.position;
  for (let i = 0; i < hp.count; i++) { const a = (hp.getX(i) + 0.5) * Math.PI * 2, v = hp.getY(i) + 0.5, r = 2100 + v * 900, h = (95 + 60 * Math.sin(a * 5 + 1) + 42 * Math.sin(a * 11) + 18 * Math.sin(a * 27 + 2) + 8 * Math.sin(a * 61)) * Math.pow(v, 0.8); hp.setXYZ(i, Math.cos(a) * r + 620, h - 4, Math.sin(a) * r - 600); }
  hill.computeVertexNormals();
  scene.add(new THREE.Mesh(hill, new THREE.MeshStandardMaterial({ color: 0x55633f, roughness: 1, side: THREE.DoubleSide })));

  // Real building footprints. Anything inside the barrier line is nudged outwards.
  const blank = tex(canvas(4, 4, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 4); })), conc = clad(new THREE.MeshStandardMaterial({ color: 0xa09d95, roughness: 0.9 }), 'conc', ph.clad.concrete, 2.7, { deep: 1.5, bump: 1.6, more: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09,.1,.06), smoothstep(1.2, 0., vWp.y) * .3 * fbm(cs * vec2(2.6, .22)));' }), ribbed = clad(new THREE.MeshStandardMaterial({ color: 0xb9bdbf, roughness: 0.5 }), 'ribbed', ph.clad.metal, 7, { keep: 0.25, deep: 0.8, bump: 1.2, shine: [0.35, 0.7] }), ribbedDark = clad(new THREE.MeshStandardMaterial({ color: 0x77828a, roughness: 0.5 }), 'ribbed', ph.clad.metal, 7, { keep: 0.25, deep: 0.8, bump: 1.2, shine: [0.35, 0.7] }), steel = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.45, metalness: 0.6 }), white = clad(new THREE.MeshStandardMaterial({ color: 0xd9d6cd, roughness: 0.5 }), 'render', ph.clad.plaster, 3.2, { keep: 0.3, deep: 0.42, bump: 0.8, shine: [0.55, 0.9] });
  const nearest = (x, z) => { let b = 0, m = 1e12; for (let i = 0; i < T.N; i += 2) { const a = T.x[i] - x, c = T.y[i] - z, d = a * a + c * c; if (d < m) { m = d; b = i; } } return { i: b, d: Math.sqrt(m), lat: (x - T.x[b]) * -T.ty[b] + (z - T.y[b]) * T.tx[b] }; };
  const place = (flat) => {
    const p = []; for (let i = 0; i < flat.length; i += 2) p.push([flat[i], flat[i + 1]]);
    let push = 0, nx = 0, nz = 0;
    for (const [x, z] of p) { const n = nearest(x, z), sg = Math.sign(n.lat) || 1, need = (sg > 0 ? T.wo[n.i] : T.wl[n.i]) + 3 - Math.abs(n.lat); if (n.d < 40 && need > push) { push = need; nx = -T.ty[n.i] * sg; nz = T.tx[n.i] * sg; } }
    return p.map(([x, z]) => [x + nx * push, z + nz * push]);
  };
  const seats = [], steps = [], roofs = [], cols = [], sheets = [], crowds = [];
  for (const flat of geo.stands) {
    const p = place(flat); let best = 0, ux = 1, uz = 0;
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; ux = (b[0] - a[0]) / l; uz = (b[1] - a[1]) / l; } });
    const U = p.map(([x, z]) => x * ux + z * uz), V = p.map(([x, z]) => -x * uz + z * ux), u0 = Math.min(...U), u1 = Math.max(...U), v0 = Math.min(...V), v1 = Math.max(...V);
    const len = u1 - u0, dep = v1 - v0, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, cx = cu * ux - cv * uz, cz = cu * uz + cv * ux;
    const n = nearest(cx, cz), front = (T.x[n.i] - cx) * -uz + (T.y[n.i] - cz) * ux > 0 ? 1 : -1; // which long side faces the track
    const basis = new THREE.Matrix4().makeRotationY(-Math.atan2(uz, ux)).setPosition(cx, 0, cz), rows = Math.max(3, Math.min(16, Math.floor(dep / 1.15))), rd = dep / rows, rise = 0.62, h0 = 1.2;
    crowds.push({ x: cx, z: cz, ux, uz, half: len / 2, deep: dep / 2, size: Math.min(1, 0.45 + (len * rows) / 1400) });
    const put = (list, w, h, d, x, y, z, rx = 0) => list.push(metric(w, h, d, list.length * 1.31).rotateX(rx).translate(x, y, z).applyMatrix4(basis));
    for (let r = 0; r < rows; r++) {
      const z = front * (dep / 2 - (r + 0.5) * rd), y = h0 + r * rise; put(steps, len, 0.7, rd, 0, y, z);
      const v = new THREE.Vector3(); for (let k = 0; k < len / 0.72; k++) if (rnd() < 0.8) seats.push(v.set(-len / 2 + 0.4 + k * 0.72, y + 0.75 + rnd() * 0.14, z).applyMatrix4(basis).toArray().concat(-Math.atan2(uz, ux) + (front > 0 ? 0 : Math.PI)));
    }
    const top = h0 + rows * rise; put(sheets, len, top, 0.3, 0, top / 2, -front * dep / 2);
    if (len * dep > 700) { put(roofs, len + 1, 0.3, dep + 1.5, 0, top + 5, 0, front * -0.05); for (let k = 0; k <= Math.floor(len / 18); k++) put(cols, 0.4, top + 5, 0.4, -len / 2 + 0.5 + k * 18, (top + 5) / 2, -front * (dep / 2 - 0.4));
      for (let k = 0; k <= Math.floor(len / 6); k++) put(cols, 0.18, 0.42, dep + 1, -len / 2 + 0.5 + k * 6, top + 4.64, 0, front * -0.05); for (const q of [-0.38, 0, 0.38]) put(cols, len + 0.6, 0.16, 0.14, 0, top + 4.78 + q * dep * 0.05 * front, q * dep); }
  }
  for (const [list, mat] of [[steps, conc], [roofs, ribbed], [sheets, ribbedDark], [cols, steel]]) if (list.length) add(mergeGeometries(list), mat).castShadow = true;
  // Crowd, chunked so distant stands are culled
  const cm = new THREE.MeshStandardMaterial({ roughness: 0.95 }), col = new THREE.Color();
  const torso = mergeGeometries([new THREE.CapsuleGeometry(0.17, 0.26, 1, 5).scale(1.15, 1, 0.75).translate(0, 0, 0), new THREE.BoxGeometry(0.36, 0.14, 0.42).translate(0, -0.26, 0.12), new THREE.CylinderGeometry(0.045, 0.045, 0.4, 3, 1, true).rotateZ(0.35).translate(0.24, 0.02, 0.05), new THREE.CylinderGeometry(0.045, 0.045, 0.4, 3, 1, true).rotateZ(-0.35).translate(-0.24, 0.02, 0.05)].map((g) => { const f = g.toNonIndexed(); f.deleteAttribute('uv'); return f; })), headG = new THREE.OctahedronGeometry(0.12, 1).scale(0.9, 1.12, 1).translate(0, 0.42, 0);
  // Same people from far away: a few triangles each, swapped in once they are only pixels tall
  const torsoFar = new THREE.CylinderGeometry(0.17, 0.2, 0.62, 4, 1, true).scale(1.2, 1, 0.85).translate(0, -0.02, 0.02), headFar = new THREE.OctahedronGeometry(0.13, 0).scale(0.95, 1.12, 1).translate(0, 0.42, 0);
  const shirts = [[0.01, 0.75, 0.3], [0.01, 0.7, 0.36], [0, 0, 0.75], [0, 0, 0.08], [0.6, 0.45, 0.22], [0.58, 0.3, 0.45], [0.12, 0.7, 0.45], [0.08, 0.2, 0.5], [0, 0, 0.35]], skins = [0xc99473, 0xe0b08e, 0x8a5a3c, 0xb27c58, 0x5a3a28, 0x2a1c14, 0x3a2a1c];
  for (let o = 0; o < seats.length; o += 420) {
    const part = seats.slice(o, o + 420), im = new THREE.InstancedMesh(torso, cm, part.length), hd = new THREE.InstancedMesh(headG, cm, part.length), qy = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sv = new THREE.Vector3();
    part.forEach(([x, y, z, ry], i) => { const k = 0.9 + rnd() * 0.22; M4.compose(v.set(x, y, z), qy.setFromAxisAngle(Y, ry + (rnd() - 0.5) * 0.7), sv.set(k, k, k)); im.setMatrixAt(i, M4); hd.setMatrixAt(i, M4); const c = shirts[(rnd() * rnd() * 9) | 0]; im.setColorAt(i, col.setHSL(c[0], c[1], Math.max(0.02, c[2] + (rnd() - 0.5) * 0.1))); hd.setColorAt(i, col.setHex(skins[(rnd() * 7) | 0])); });
    for (const m of [im, hd]) { m.computeBoundingSphere(); scene.add(m); lod.push(m); m.userData.far = m === hd ? 190 : 420; m.userData.fine = 26; } // heads are less than a dot further away
    im.userData.geo = [torso, torsoFar]; hd.userData.geo = [headG, headFar];
  }
  const walls = [], tiles = [], pit = [], glassB = [];
  const extrude = (p, h, y = -0.3) => new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0);
  for (const [h, isPit, flat] of geo.buildings) { const p = place(flat);
    if (isPit) { // open garages along the side facing the track; the floors above rest on them
      const near = p.map(([x, z]) => { const n = nearest(x, z); return { x, z, n, front: Math.abs(n.lat) < 32 }; }), F = near.filter((q) => q.front).sort((a, b) => a.n.i - b.n.i), [a, b] = [F[0], F.at(-1)];
      pit.push(extrude(p, h - GARAGE.height, GARAGE.height), extrude(near.map(({ x, z, n, front }) => (front ? [x - T.ty[n.i] * GARAGE.depth, z + T.tx[n.i] * GARAGE.depth] : [x, z])), GARAGE.height + 0.3));
      buildGarages(scene, new THREE.Vector3(a.x, 0, a.z), new THREE.Vector3(b.x, 0, b.z)); p.front = near.map((q) => q.front);
    } else walls.push(extrude(p, h + 0.3));
    if (isPit) p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 6) return; for (const [y, hh] of [[1.7, 3.2], [5.9, 2], [9.4, 1.7]]) if (y > 3 || !(p.front[i] && p.front[(i + 1) % p.length])) glassB.push(metric(l - 1.2, hh, 0.3).rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2)); });
    else tiles.push(extrude(p, 0.35, h)); }
  const facade = tex(canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#d3bf98'; g.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${90 + rnd() * 70},${75 + rnd() * 50},50,${rnd() * 0.05})`; g.fillRect(rnd() * w, rnd() * h, 10 + rnd() * 60, 20 + rnd() * 160); } speckle(g, w, h, 9000, () => `rgba(60,45,30,${rnd() * 0.12})`);
    for (const x of [90, 346]) { g.fillStyle = '#ece2cc'; g.fillRect(x - 8, 148, 92, 216); g.fillStyle = '#1a2027'; g.fillRect(x, 156, 76, 200); const gl = g.createLinearGradient(x, 156, x + 76, 356); gl.addColorStop(0, 'rgba(150,180,205,.55)'); gl.addColorStop(0.5, 'rgba(60,75,90,.2)'); g.fillStyle = gl; g.fillRect(x, 156, 76, 200); g.fillStyle = '#e8e2d4'; g.fillRect(x + 35, 156, 6, 200); g.fillRect(x, 246, 76, 6); g.fillStyle = '#44563c'; for (const q of [x - 46, x + 84]) { g.fillRect(q, 150, 38, 212); g.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 156; y < 356; y += 9) g.fillRect(q + 3, y, 32, 3); g.fillStyle = '#44563c'; } g.fillStyle = 'rgba(70,55,35,.25)'; g.fillRect(x - 6, 364, 88, 26); }
  })); facade.repeat.set(1 / 6.4, 1 / 3.2);
  add(mergeGeometries(walls), clad(new THREE.MeshStandardMaterial({ map: facade, roughness: 0.92 }), 'facade', ph.clad.paint, 2.4, { keep: 0.5, deep: 1.6, bump: 1.6, mask: 'only = smoothstep(.12, .4, diffuseColor.g);' })).castShadow = true;
  add(mergeGeometries(tiles), clad(new THREE.MeshStandardMaterial({ color: 0xa0532f, roughness: 0.9 }), 'tiles', ph.clad.tiles, 2.5, { keep: 0.35, deep: 0.8, bump: 1.3, stains: false }));
  const glass = clad(new THREE.MeshStandardMaterial({ color: 0x72787c, roughness: 0.08, metalness: 0.9 }), 'glass', ph.clad.plaster, 3, { stains: false, mask: 'only = 0.;', more: PANES });
  if (pit.length) { add(mergeGeometries(pit), white).castShadow = true; add(mergeGeometries(glassB), glass); }

  // The old banked oval, lifted onto a bridge where it crosses the circuit
  const oldTar = new THREE.MeshStandardMaterial({ color: 0x8b877e, roughness: 0.95, side: THREE.DoubleSide }), bankG = [];
  for (const [banked, flat] of geo.banking) {
    const pts = []; for (let i = 0; i + 3 < flat.length; i += 2) { const dx = flat[i + 2] - flat[i], dz = flat[i + 3] - flat[i + 1], n = Math.max(1, Math.round(Math.hypot(dx, dz) / 5)); for (let k = 0; k < n; k++) pts.push([flat[i] + (dx * k) / n, flat[i + 1] + (dz * k) / n]); }
    pts.push(flat.slice(-2));
    const info = pts.map(([x, z], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, n = nearest(x, z); return { x, z, dx, dz, d: n.d, cross: Math.abs(dx * T.ty[n.i] - dz * T.tx[n.i]) }; });
    const over = info.map((p, i) => (p.d < 24 && p.cross > 0.35 ? i : -1)).filter((i) => i >= 0);
    let turn = 0; for (let i = 2; i < info.length; i++) turn += info[i - 1].dx * info[i].dz - info[i - 1].dz * info[i].dx;
    const out = turn > 0 ? -1 : 1, pos = [], ix = []; let run = 0;
    info.forEach((p, i) => {
      const gap = Math.min(...over.map((o) => Math.abs(o - i) * 5), 1e9), t = Math.max(0, Math.min(1, 1 - (gap - 10) / 110)), y = 0.05 + 6.6 * t * t * (3 - 2 * t), tilt = banked ? 4.2 : 0.02;
      if (p.d < 26 && p.cross <= 0.35) { run = 0; return; }
      const nx = -p.dz * out, nz = p.dx * out, o = pos.length / 3;
      pos.push(p.x - nx * 5, y, p.z - nz * 5, p.x + nx * 1.5, y + tilt * 0.35, p.z + nz * 1.5, p.x + nx * 5, y + tilt, p.z + nz * 5, p.x + nx * 5.3, y > 5.2 ? y - 0.9 : -0.3, p.z + nz * 5.3, p.x - nx * 5, y > 5.2 ? y - 0.9 : -0.3, p.z - nz * 5);
      if (run++) for (let k = 0; k < 5; k++) { const a = o - 5 + k, b = o - 5 + ((k + 1) % 5); ix.push(a, b, a + 5, b, b + 5, a + 5); }
    });
    if (!ix.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); const f = g.toNonIndexed(); f.computeVertexNormals(); bankG.push(f);
  }
  if (bankG.length) add(mergeGeometries(bankG), oldTar).castShadow = true;

  // Start gantry + start line
  const grid = new THREE.Group(); grid.position.set(T.x[0], 0, T.y[0]); grid.rotation.y = -Math.atan2(T.ty[0], T.tx[0]); scene.add(grid);
  const gw = Math.min(T.wo[0], T.wl[0]) - 1, gan = []; for (const z of [-gw, gw]) gan.push(new THREE.BoxGeometry(0.8, 9, 0.8).translate(4, 4.4, z)); gan.push(new THREE.BoxGeometry(1.2, 1.7, gw * 2 + 1).translate(4, 8.4, 0));
  const gm = new THREE.Mesh(mergeGeometries(gan), steel); gm.castShadow = true; grid.add(gm);
  const chk = tex(canvas(256, 768, (g) => { for (let y = 0; y < 24; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#f4f4f2' : '#0e0f11'; g.fillRect(x * 32, y * 32, 32, 32); } for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(60,60,62,${rnd() * 0.25})`; g.fillRect(rnd() * 256, rnd() * 768, 12 + rnd() * 60, 1.5); } g.fillStyle = '#f4f4f2'; g.fillRect(236, 0, 20, 768); }));
  const lm = new THREE.Mesh(new THREE.PlaneGeometry(4.4, T.hw[0] * 2 + 2).rotateX(-Math.PI / 2).translate(-2.2, 0.02, 0), natural(new THREE.MeshStandardMaterial({ map: chk, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4 }), 'line', 'MAP diffuseColor.rgb *= 1. - .3 * uWet;', { rough: 'roughnessFactor = mix(roughnessFactor, .12, uWet);', last: 'gl_FragColor.a = 1. - .34 * uWet;' })); lm.receiveShadow = true; grid.add(lm);
  { // Banner over the line, seen by every car arriving to finish
    const W = gw * 2 - 0.8, bt = tex(canvas(2048, 128, (g) => { g.fillStyle = '#0e0f11'; g.fillRect(0, 0, 2048, 128); for (let x = 0; x < 64; x++) for (let y = 0; y < 4; y++) if (x < 20 || x > 43) { g.fillStyle = (x + y) % 2 ? '#f4f4f2' : '#0e0f11'; g.fillRect(x * 32, y * 32, 32, 32); } g.fillStyle = '#ff4a26'; g.fillRect(640, 0, 768, 128); g.fillStyle = '#fff'; g.font = 'italic 900 112px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FINISH', 1024, 68); }), { repeat: false });
    const b = new THREE.Mesh(new THREE.PlaneGeometry(W, W / 16).rotateY(-Math.PI / 2).translate(3.36, 6.6, 0), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.6, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.25 })); grid.add(b); const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, W / 16 + 0.1, W + 0.1).translate(3.44, 6.6, 0), steel); back.castShadow = true; grid.add(back); }
  // ---- pit lane: surface, limit line, boxes and entry markings ----
  { const idx = (m) => ((Math.round(m / T.ds) % T.N) + T.N) % T.N, sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const mid = (m) => { const h = T.hw[idx(m)]; return m < 0 ? h - 1 + (PIT.lane - h + 1) * sm(PIT.entry + 4, PIT.wall0 - 4, m) : m > PIT.wall1 ? PIT.lane + (h - 2 - PIT.lane) * sm(PIT.wall1 + 4, PIT.exit, m) : PIT.lane; };
    const half = 2.3, last = PIT.first + PIT.length + 3, on = (i) => { const m = mOf(i); return m > PIT.entry && m < PIT.exit; }, inner = (i) => { const m = mOf(i); return m > PIT.wall0 && m < PIT.wall1 ? T.wr[i] + 1.3 : Math.max(T.hw[i] + 0.2, mid(m) - half); }, outerL = (i) => { const m = mOf(i); return m > PIT.first - 6 && m < last ? 26.2 : Math.max(T.hw[i] + 0.21, mid(m) + half); };
    const lane = add(ribbon(inner, outerL, 0.004, 0.004, 16, on), natural(new THREE.MeshStandardMaterial({ color: 0x5a5b60, map: blank, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }), 'pitlane', 'MAP' + tarry, { photo: { tP: ph.tar, tN: ph.tarN, tR: ph.tarR }, normal: '(texture2D(tN, vWp.xz * .5).xyz * 2. - 1.) * vec3(.5, .5, 1.)', rough: 'roughnessFactor = clamp(.6 + .36 * texture2D(tR, vWp.xz * .5).g, 0., 1.); roughnessFactor = mix(roughnessFactor, .12, uWet);' }));
    const paintM = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 }), line = (o, w, a, b, c) => add(ribbon((i) => o(i) - w / 2, (i) => o(i) + w / 2, 0.012, 0.012, 1, (i) => mOf(i) > a && mOf(i) < b), paintM(c));
    line((i) => inner(i) + 0.25, 0.14, PIT.entry + 12, PIT.exit - 12, 0xf1efe9); line(() => PIT.lane + 2.2, 0.14, PIT.first - 6, last, 0xf1efe9); line((i) => outerL(i) - 0.25, 0.14, PIT.entry + 12, PIT.first - 8, 0xf1efe9); line((i) => outerL(i) - 0.25, 0.14, last + 3, PIT.exit - 12, 0xf1efe9);
    const marks = [], mark = (m, lat, w, h) => { const i = idx(m), p = at(i, lat, 0.014); marks.push(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2).rotateY(-Math.atan2(T.ty[i], T.tx[i])).translate(p.x, p.y, p.z)); };
    for (let b = 0; b < 22; b++) { const m = PIT.first + ((b >> 1) + 0.5) * (PIT.length / 11) + (b & 1 ? 5 : -5); for (const s of [-1, 1]) { mark(m + s * 3, PIT.box, 0.1, 2.6); mark(m, PIT.box + s * 1.3, 6.1, 0.1); mark(m + 1.75 * (s > 0 ? 1 : -0.914), PIT.box, 0.12, 2.6); } }
    mark(PIT.wall0 - 2, PIT.lane, 0.4, 4.4); mark(PIT.wall1 + 3, PIT.lane, 0.4, 4.4); add(mergeGeometries(marks), paintM(0xf1c21a)); void lane;
    // Speed limit boards and tyres stacked at the nose of the pit wall
    const lt = tex(canvas(128, 128, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.strokeStyle = '#d5231c'; g.lineWidth = 14; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.stroke(); g.fillStyle = '#111'; g.font = '900 62px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('80', 64, 86); }), { repeat: false });
    for (const lat of [PIT.lane - 3, PIT.lane + 3]) { const i = idx(PIT.wall0 - 3), s = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshStandardMaterial({ map: lt, roughness: 0.6, side: THREE.DoubleSide })), p = at(i, lat, 1.7); s.position.copy(p); s.rotation.y = Math.atan2(-T.tx[i], -T.ty[i]); scene.add(s); const q = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.7, 8), steel); q.position.set(p.x, 0.85, p.z); scene.add(q); }
    const stack = []; for (let a = 0; a < 5; a++) for (let y = 0; y < 3; y++) { const p = at(idx(PIT.wall0 - 1.5 + (a % 2) * 0.7), T.wr[idx(PIT.wall0)] + 0.3 + a * 0.45, 0.16 + y * 0.32); stack.push(new THREE.TorusGeometry(0.23, 0.12, 8, 16).rotateX(Math.PI / 2).translate(p.x, p.y, p.z)); } add(mergeGeometries(stack), new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.9 })).castShadow = true;
  }
  const lights = [];
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 20).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x250505, emissive: 0xff1a0a, emissiveIntensity: 0 })); m.position.set(3.3, 8.4, -4 + i * 2); grid.add(m); lights.push(m); }

  // The throne board: shows whoever holds #1 right now
  const kc = canvas(1024, 512, () => {}), kTex = tex(kc, { repeat: false });
  const setKing = (name, time, tag = 'World No. 1') => {
    const g = kc.getContext('2d'); g.fillStyle = '#0a0d14'; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#ffb21a'; g.fillRect(0, 0, 1024, 14); g.fillRect(0, 498, 1024, 14);
    g.textAlign = 'center'; g.font = '700 54px Arial, sans-serif'; g.fillText(tag === 'World No. 1' ? 'WORLD No. 1' : tag.toUpperCase(), 512, 100);
    g.fillStyle = '#fff'; g.font = 'italic 900 128px Arial, sans-serif'; g.fillText(name.toUpperCase(), 512, 270, 940);
    g.fillStyle = '#ff5a36'; g.font = '700 104px Menlo, Consolas, monospace'; g.fillText(time, 512, 420); kTex.needsUpdate = true;
  };
  const board = (metres, side) => { const i = Math.round(metres / T.ds) % T.N, p = at(i, side > 0 ? T.wo[i] + 7 : -T.wl[i] - 7), ry = Math.atan2(-T.tx[i], -T.ty[i]) + side * 0.35; const grp = new THREE.Group(); const s = new THREE.Mesh(new THREE.PlaneGeometry(20, 10), new THREE.MeshBasicMaterial({ map: kTex, toneMapped: true })); s.position.set(0, 11, 0.32); const f = new THREE.Mesh(new THREE.BoxGeometry(21, 11, 0.6), steel); f.position.y = 11; f.castShadow = true; grp.add(s, f); for (const k of [-7, 7]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8, 0.7), steel); p.position.set(k, 2, -0.3); grp.add(p); } grp.position.copy(p); grp.rotation.y = ry; scene.add(grp); };
  board(560, -1); board(1960, 1); board(3700, -1); board(5000, -1);

  // Rain: streaks that hang around the camera and lean with its speed
  const RN = 2600, rp = new Float32Array(RN * 6), re = new Float32Array(RN * 2); for (let i = 0; i < RN; i++) { const x = rnd(), y = rnd(), z = rnd(); rp.set([x, y, z, x, y, z], i * 6); re[i * 2 + 1] = 1; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('tip', new THREE.BufferAttribute(re, 1));
  const rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { off: { value: new THREE.Vector3() }, lean: { value: new THREE.Vector3(0, -1, 0) }, a: { value: 0 } }, vertexShader: 'attribute float tip; uniform vec3 off, lean; varying float vA; void main(){ vec3 b = vec3(26., 14., 26.), p = fract(position + off / b) * b - b * .5; p += lean * tip; vec4 v = viewMatrix * vec4(cameraPosition + p, 1.); vA = smoothstep(.6, 2., -v.z) * (1. - smoothstep(9., 14., -v.z)); gl_Position = projectionMatrix * v; }', fragmentShader: 'varying float vA; uniform float a; void main(){ gl_FragColor = vec4(vec3(.62, .68, .74), a * vA); }' });
  const rain = new THREE.LineSegments(rg, rm); rain.frustumCulled = false; rain.visible = false; scene.add(rain); const drop = new THREE.Vector3(), was = new THREE.Vector3(), fogC = scene.fog.color.clone(), grey = new THREE.Color(0.42, 0.455, 0.5);
  // w: how wet the road is. cam: camera position, so the streaks can lean into its movement
  const weather = (w, cam, dt) => {
    WET.value = Math.min(1, w * 1.18); if (w > 0.3 && !dull) greyDay(); scene.environment = w > 0.3 ? dull : bright; const k = Math.min(1, w * 1.6); sun.intensity = 4.6 * (1 - 0.78 * k); hemi.intensity = 0.3 + 0.35 * k; hemi.groundColor.copy(earth).multiplyScalar(1 - 0.75 * k); scene.environmentIntensity = 0.85 - 0.18 * k; scene.fog.color.copy(fogC).lerp(grey, k); scene.fog.near = 420 - 390 * k; scene.fog.far = 5200 - 4200 * k;
    rain.visible = w > 0.01; if (!rain.visible) return; rm.uniforms.a.value = 0.16 + 0.34 * w; drop.copy(cam).sub(was); if (dt > 0 && drop.length() < 8) rm.uniforms.lean.value.set(drop.x / dt, 0, drop.z / dt).multiplyScalar(-0.016).add(new THREE.Vector3(0.03, -0.42, 0.02)).multiplyScalar(0.9); was.copy(cam); const o = rm.uniforms.off.value; o.y -= dt * 11; o.x = -cam.x; o.z = -cam.z; o.y = ((o.y % 1400) + 1400) % 1400; };
  // How close the listener is to the people in the stands: near 0..1, and which side they are on (right = the listener's right-hand direction)
  const crowd = { near: 0, pan: 0 }, hearCrowd = (p, right) => { let all = 0, side = 0; for (const s of crowds) { const dx = s.x - p.x, dz = s.z - p.z; if (Math.abs(dx) > 260 || Math.abs(dz) > 260) continue; const a = -(dx * s.ux + dz * s.uz), k = Math.max(-s.half, Math.min(s.half, a)), ex = dx + s.ux * k, ez = dz + s.uz * k, d = Math.hypot(ex, ez) || 1, g = s.size / (1 + (Math.max(0, d - s.deep) / 26) ** 1.7); all += g; side += (g * (ex * right.x + ez * right.z)) / d; } crowd.near = 1 - Math.exp(-all * 1.35); crowd.pan = all > 0.01 ? side / all : 0; return crowd; };
  return { sun, sunDir, clouds, hearCrowd, greyDay, setKing, guide, weather, gantry: grid, cull: (p, far) => {
    for (const m of lod) { const d = m.boundingSphere.center.distanceTo(p) - m.boundingSphere.radius, u = m.userData; m.visible = d < (u.far || far); u.small = d < 240; if (u.geo) m.geometry = u.geo[d < (u.fine || 45) ? 0 : 1]; }
    for (const m of near) m.visible = m.boundingSphere.center.distanceTo(p) - m.boundingSphere.radius < 45;
  },
  // A lighter circuit for the mirrors: no grass blades, simple crowd, nothing far away
  lite(on) { for (const m of near) { if (on) { m.userData.was = m.visible; m.visible = false; } else m.visible = m.userData.was; } for (const m of lod) { const u = m.userData; if (on) { u.was = m.visible; u.full = m.geometry; m.visible = m.visible && u.small; if (u.geo) m.geometry = u.geo[1]; } else { m.visible = u.was; m.geometry = u.full; } } }, setLights: (n) => lights.forEach((l, i) => (l.material.emissiveIntensity = i < n ? 6 : 0)) };
}

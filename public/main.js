import * as THREE from 'three';
import { played, reached, waited } from './count.js';
import { Picture, makeParticles } from './fx.js';
import { Light } from './light.js';
import { TRACK as T, PIT } from '/shared/track.js';
import { CIRCUITS } from '/shared/circuits.js';
import { RESPAWN, PITTING, TYRES, WEATHER, nextTyre, wetness, callIt, order, metres, boxAt, canPit } from '/shared/race.js';
import { PACES, field } from '/shared/ai.js';
import { cleanAvatar, cleanCar } from '/shared/look.js';
import { connect, LocalRace } from './net.js';
import { makeVoice } from './voice.js';
import { TEAMS, BRANDS } from './brands.js';
import { scenery } from './scenery.js';
import { newCar, step, lapMs, TICK, MAX_TICKS } from '/shared/sim.js';
import { makeDriver, dequantize } from '/shared/policy.js';
import { makeAssist, LEVELS } from '/shared/assist.js';
import { buildWorld, loadPhotos, sharpen, at } from './world.js';
import { buildCar, bakeShade, copyShade, loadShade, made } from './car.js';
import { buildCockpit, loadDriver, EYE } from './cockpit.js';
import { makeAudio, gearFor, revsFor } from './audio.js';
import { makeFleet, dressing } from './fleet.js';
import { makeCrews, makeFlag } from './people.js';
import { makeCeremony, CEREMONY } from './ceremony.js';
import { makeGarage } from './garage.js';
import { VIEWS, aim, place as placeCam, shotSpace, Director, Inset } from './tv.js';
import { Tower, Telemetry, dataScreen, phone, tyreCard, caption, hideCaption, colourOf } from './broadcast.js';
import { makeRadio } from './radio.js';
import { corners } from './corners.js';

const $ = (id) => document.getElementById(id);
const fmt = (ms) => { const m = Math.floor(ms / 60000), s = ((ms % 60000) / 1000).toFixed(3).padStart(6, '0'); return `${m}:${s}`; };
const ago = (ms) => { const m = Math.floor(ms / 60000); if (m < 1) return 'less than a minute'; if (m < 60) return `${m} min`; const h = Math.floor(m / 60); return h < 48 ? `${h} h ${m % 60} min` : `${Math.floor(h / 24)} days`; };
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function api(path, data) {
  const r = await fetch('/api/' + path, { method: data ? 'POST' : 'GET', headers: { 'x-token': localStorage.token || '', 'content-type': 'application/json' }, body: data && JSON.stringify(data) });
  const j = await r.json().catch(() => ({ error: 'Server did not answer' }));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong'), { status: r.status });
  return j;
}

// ---------- scene ----------
// alpha false: car paint writes alpha 0 as a mark for the motion blur, and on a see-through canvas that shows the page behind instead of the car
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), context: $('view').getContext('webgl2', { alpha: false, antialias: false, stencil: false, powerPreference: 'high-performance' }) });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, 0.3, 6000);
const early = { drivers: fetch('/models/drivers.json').then((r) => r.json()), state: api('state?track=' + T.id) }; for (const p of Object.values(early)) p.catch(() => {}); // asked for now, needed further down
const [geo, photos] = await Promise.all([T.id === 'monza' ? fetch('surroundings.json').then((r) => r.json()) : scenery(T), loadPhotos(), loadShade()]);
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); requestAnimationFrame(() => c.port2.postMessage(0)); setTimeout(r, 80); }); // lets the page draw and answer a tap between two heavy steps
await breathe();
const small3d = matchMedia('(pointer: coarse)').matches; // phones and tablets get lighter versions of the clouds and reflections, and no bounced light
const world = buildWorld(scene, renderer, geo, photos, small3d); await breathe();
const picture = new Picture(renderer, scene, camera), blur = picture.blur; const light = (picture.light = new Light(renderer, camera, world.sunDir, small3d));
let pit, me3, myTeam = '', inSeat = false; const seatCam = picture.seatCam = new THREE.PerspectiveCamera(62, 1, 0.03, 20);
let quality = Math.min(devicePixelRatio, 1.5), lift = quality; let gap = 0; const least = Math.min(1, devicePixelRatio * 0.8); // lift: the most we will try to climb back to
// The shadow picture moves in whole dots only, so the edges of shadows stand still while you drive
const across = new THREE.Vector3(-world.sunDir.z, 0, world.sunDir.x).normalize(), along = new THREE.Vector3().crossVectors(world.sunDir, across), dot = 104 / 2048, steady = (p) => { const a = p.dot(across), b = p.dot(along); p.addScaledVector(across, Math.round(a / dot) * dot - a).addScaledVector(along, Math.round(b / dot) * dot - b); };
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(quality); renderer.setSize(w, h, false); picture.setSize(w, h, quality); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const ghost3 = buildCar({ ghost: true }); scene.add(ghost3.group);
// Builds your own car and cockpit. g: { team, car, avatar, ownAvatar } as on the race grid
function dress(g) {
  const look = dressing({ box: 0, ...g }), key = JSON.stringify([look, g.ownAvatar && g.avatar]); if (key === myTeam) return; myTeam = key; const old = me3, team = { ...look }; if (old) scene.remove(old.group);
  me3 = buildCar({ team }); scene.add(me3.group); old ? copyShade(old.group, me3.group) : bakeShade(renderer, me3.group, 'near'); if (old) discard(old.group);
  const cab = pit; pit = buildCockpit(scene.environment, world.sunDir, team, g.ownAvatar ? g.avatar : null, photos.cab, small3d); if (inSeat) picture.seat = pit.scene; if (cab) { discard(cab.scene); cab.rt.dispose(); }
  pit.update(0.016, 100, { steer: 0, vx: 0, off: false }, { side: 0, fwd: 0 }, { rpm: 0.45, kmh: 0, gear: 1, lap: '', ers: 1, pedal: 0 }); bakeShade(renderer, pit.root, 'seat', { views: 40, half: 0.95, centre: [0.25, 0.7, 0], lift: 0.004, bias: 0.0009, floor: 0.3 }); pit.wear(); inSeat = null;
}
function discard(root) { root.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); for (const m of [].concat(o.material)) { if (!m.map?.userData.shared) m.map?.dispose(); m.emissiveMap?.dispose(); m.prints?.forEach((t) => t.dispose()); m.dispose(); } }); }
// Your saved look: from your account, or from this device if you are not logged in
const localLook = () => { try { return JSON.parse(localStorage.look || 'null'); } catch { return null; } };
function mine() { const l = me ? { avatar: me.avatar, car: me.car, own: me.ownAvatar } : { ...localLook() }, name = me?.name || 'You'; return { id: 'me', name, avatar: cleanAvatar(l.avatar, me ? name : 'YOU'), ownAvatar: me ? !!l.own : !!l.avatar, face: me ? me.face : l.face || null, car: cleanCar(l.car), team: Math.max(0, Math.min(10, +localStorage.team || 0)) }; }
let me = null; dress(mine()); await breathe(); ghost3.group.visible = false; const parts = makeParticles(scene);
const audio = makeAudio(), fleet = makeFleet(renderer, scene, me3.group), crews = makeCrews(scene), flagMan = makeFlag(scene, at(3, T.wr[3] + 1.9, 1.05), Math.atan2(-T.ty[3], -T.tx[3]) * -1), radio = makeRadio(audio, caption);

// ---------- drivers and ghosts ----------
const bots = Object.fromEntries((await early.drivers).map((d) => { const q = new Int8Array(unb64(d.weights).buffer); return [d.name, { ...d, make: () => makeDriver(d.sizes, dequantize(d.sizes, q, d.scales)) }]; }));
const slot = (k) => (T.id === 'monza' ? k : k + ':' + T.id); // each circuit remembers its own best lap
function trace(next) { // re-simulate a whole lap into arrays for drawing
  const c = newCar(), f = { x: [], y: [], hx: [], hy: [], v: [], st: [], dist: [], start: 0, ms: 0 };
  while (!c.done && c.tick < MAX_TICKS) { const a = next(c); if (!a) break; f.x.push(c.x); f.y.push(c.y); f.hx.push(c.hx); f.hy.push(c.hy); f.v.push(c.vx); f.st.push(c.steer); f.dist.push(c.dist); step(c, a[0], a[1], a[2]); }
  f.start = c.startT; f.ms = c.done ? lapMs(c) : 0; return f;
}
const traceBytes = (u) => trace((c) => { const o = c.tick * 3; return o < u.length ? [(u[o] << 24) >> 24, (u[o + 1] << 24) >> 24, u[o + 2]] : null; });
const cache = {};
const HELP = ['easy', 'mid', 'off'], help = () => (HELP.includes(localStorage.help) ? localStorage.help : 'easy'); let guide = localStorage.guide !== 'no';
async function rival(kind) {
  if (kind === 'king') { const id = state.king.lap; if (cache.kingId !== id) { const g = await api('ghost/' + id); cache.king = { name: g.name, ...traceBytes(unb64(g.data)) }; cache.kingId = id; } return cache.king; }
  if (kind === 'self') { const d = localStorage[slot('bestLap')]; return d ? { name: 'Your best', ...traceBytes(unb64(d)) } : null; }
  if (kind === 'none' || !bots[kind]) return null;
  return (cache[kind] ??= { name: kind, ...trace(bots[kind].make()) });
}

const CAMS = ['seat', 'chase', 'roof', 'nose'], CAMNAMES = { seat: "Driver's seat", chase: 'Behind', roof: 'Roof', nose: 'Nose' };
// ---------- input ----------
const keys = new Set(), touch = new Set();
const map = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'g', KeyW: 'g', ArrowDown: 'b', KeyS: 'b', Space: 'e', ShiftLeft: 'e', ShiftRight: 'e' };
const isTouch = matchMedia('(pointer: coarse)').matches, iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// Opened from its own icon on the home screen, where it already fills the screen
const asApp = navigator.standalone === true || matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches;
// Full screen covers the whole page, so menus and pop-ups still show. iPhones do not offer it to web pages, so there the button explains the home screen way.
const page = document.documentElement, fullNow = () => !!(document.fullscreenElement || document.webkitFullscreenElement), canFull = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
let tipT;
async function fullScreen() {
  clearTimeout(tipT); $('tip').hidden = true; if (!canFull) return void homeScreen();
  if (!fullNow()) tipT = setTimeout(() => { if (fullNow()) return; if (isTouch) return void homeScreen(); $('tip').textContent = `This browser did not allow full screen. Press ${/Mac/.test(navigator.platform) ? 'Control + Command + F' : 'F11'} instead.`; $('tip').hidden = false; tipT = setTimeout(() => ($('tip').hidden = true), 6000); }, 1500);
  try {
    if (fullNow()) return void (await (document.exitFullscreen || document.webkitExitFullscreen).call(document));
    await (page.requestFullscreen || page.webkitRequestFullscreen).call(page, { navigationUI: 'hide' });
    if (isTouch) await screen.orientation?.lock?.('landscape').catch(() => {}); // phones that allow it turn sideways
  } catch { /* the browser said no: the tip explains what to do */ }
}
// Phones that refuse full screen (every iPhone, and pages opened inside WhatsApp or Instagram) can still have it from a home screen icon
function homeScreen() {
  if ($('dlg').open || mode !== 'menu') { $('tip').textContent = 'For full screen, go back to the menu and tap the full screen button there.'; $('tip').hidden = false; tipT = setTimeout(() => ($('tip').hidden = true), 5000); return; }
  ask('Play in full screen', iPhone ? [['p', 'Apple does not let web pages hide the address bar on an iPhone, in any browser. Opened from the home screen, the game has no address bar:'], ['ul', ['Tap the Share button (a square with an arrow pointing up). In Safari it may be behind the three dots. In Chrome it is beside the web address.', 'Scroll down, choose Add to Home Screen, then Add. If you see Open as Web App, leave it on.', 'Close this page and open Take Pole from its new icon.', 'Log in there once.']], ['p', 'Race links always open in the browser. To join a friend in full screen, open the icon and type the race code instead.']]
    : [['p', 'This browser did not allow full screen. Two ways to get it:'], ['ul', ['If you opened the link inside another app, such as WhatsApp or Instagram, open it in Chrome and tap the button again.', 'Or open the Chrome menu (three dots), choose Add to home screen, and start the game from its icon.']]], [['ok', 'Got it', true]]);
}
// Shown once before the first drive on a phone, and any time from the menu
async function teach(always) {
  if (!isTouch || (!always && localStorage.taught) || $('dlg').open) return;
  localStorage.taught = 1;
  await ask('How to drive', [['ul', ['Turn your phone sideways for the best view.', 'The car speeds up by itself. You only steer and brake.', '◀ ▶ (left thumb): hold to steer.', 'Brake (right thumb): hold before a corner, let go to speed up again.', 'Boost (right thumb): hold on the straights for extra speed. You get about 6 seconds of it each lap.']], ['p', 'With Driving help on Full, the car also helps you steer and brake.']], [['ok', 'Got it', true]]);
}
$('teach').onclick = () => teach(true); $('fsHow').hidden = !iPhone || asApp || canFull; $('fsHow').onclick = homeScreen;
function fullLook() { const t = fullNow() ? 'Leave full screen (F)' : 'Full screen (F)'; $('full').title = t; $('full').setAttribute('aria-label', t); page.classList.toggle('full', fullNow()); }
$('full').hidden = !(canFull || isTouch) || (asApp && isTouch); $('fKey').hidden = !canFull; fullLook();
$('full').onclick = () => { fullScreen(); $('full').blur(); }; // blur, or Space (boost) would press it again
for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, fullLook);
addEventListener('keydown', (e) => {
  if (e.code === 'KeyF' && canFull && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target.tagName === 'INPUT' && /text|password|email/.test(e.target.type))) fullScreen();
  if (e.target.tagName === 'INPUT' && /text|password|email|number|color/.test(e.target.type) || $('dlg').open || mode === 'menu' || mode === 'garage') return;
  if (mode === 'podium') { if (!e.repeat && /Space|Enter|Escape/.test(e.code)) show?.skip(); return; }
  if (watching() && !e.repeat && !e.metaKey && !e.ctrlKey && tvKey(e.code)) return void e.preventDefault();
  if (map[e.code]) { keys.add(map[e.code]); e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'KeyC') { cam = CAMS[(CAMS.indexOf(cam) + 1) % 4]; localStorage.cam = cam; blur.cut(); }
  if (e.code === 'KeyM') audio.toggle();
  if (e.code === 'KeyL') { guide = !guide; localStorage.guide = guide ? 'yes' : 'no'; }
  if (race && !e.metaKey && !e.ctrlKey && !e.altKey) { if (e.code === 'KeyV') micSwitch(); if (e.code === 'KeyT') { e.preventDefault(); $('sayF').hidden = false; $('sayIn').focus(); } }
  if (race && e.code === 'KeyG') race.tower.flip();
  if (race && !watching() && !e.metaKey && !e.ctrlKey) { if (e.code === 'KeyP') callPit(); if (e.code === 'KeyQ') pickTyre(); if (e.code === 'KeyI') $('tele').hidden = !$('tele').hidden; }
  if (e.code === 'KeyR' && race) keys.add('p');
  if (e.code === 'KeyR' && run && !run.challenge) startRun(false);
  if (e.code === 'Escape') leave();
});
addEventListener('keyup', (e) => { if (map[e.code]) keys.delete(map[e.code]); if (e.code === 'KeyR') keys.delete('p'); });
addEventListener('blur', () => keys.clear());
if (isTouch) { document.body.classList.add('touch'); $('touch').hidden = false; for (const b of $('touch').children) { const k = b.dataset.k; b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); touch.add(k); }; b.onpointerup = b.onpointercancel = () => touch.delete(k); } }
let steerS = 0, assist = makeAssist();
function readInput() {
  const has = (k) => keys.has(k) || touch.has(k);
  let want = (has('r') ? 1 : 0) - (has('l') ? 1 : 0), pedal = has('b') ? -1 : has('g') || isTouch ? 1 : 0, boost = has('e') ? 1 : 0;
  const pad = [...(navigator.getGamepads?.() || [])].find((p) => p && p.mapping === 'standard');
  let analog = false;
  if (pad) { const a = pad.axes[0]; if (Math.abs(a) > 0.08) { want = Math.sign(a) * ((Math.abs(a) - 0.08) / 0.92) ** 1.4; analog = true; } const g = pad.buttons[7].value, b = pad.buttons[6].value; if (b > 0.03) pedal = -b; else if (g > 0.03) pedal = g; if (pad.buttons[0].pressed) boost = 1; }
  if (lesson) { if (want) learnt('lr'); if (pedal < 0) learnt('b'); else if (pedal > 0 && !isTouch) learnt('g'); if (boost) learnt('e'); }
  // Keyboard steering ramps in, and returns to centre faster
  if (analog) steerS = want; else { const r = (want === 0 || want * steerS < 0 ? 7 : 3.4) / TICK; steerS += Math.max(-r, Math.min(r, want - steerS)); }
  const [s, p] = assist(sim, steerS, pedal, help());
  return [Math.round(s * 127), Math.round(p * 127), p < 0 ? 0 : boost];
}

// ---------- game state ----------
let state, mode = 'menu', cam = CAMS.includes(localStorage.cam) ? localStorage.cam : isTouch && innerHeight > innerWidth ? 'chase' : 'seat', run = null, sim, prev, drv, ghost = null, acc = 0, ghostPtr = 0, countEnd = 0, cool = false, shownCount = -1;
let show = null; // the podium scene, while it plays
const watch = location.hash === '#watch'; // the AI drives your car; laps are never submitted
const snap = (c) => ({ x: c.x, y: c.y, hx: c.hx, hy: c.hy });
let net = null, room = null, voice = null, speakers = new Set(), race = null, others = [], shakeT = 0;
// THE MACHINE only ever learned Monza, so elsewhere a simple follow-the-road driver takes the wheel
const pilot = () => (T.id === 'monza' ? bots.ACE.make() : (c) => {
  const k = (c.idx + Math.round(Math.max(12, c.vx * 0.4) / T.ds)) % T.N, dx = T.x[k] - c.x, dy = T.y[k] - c.y, e = (c.hx * dy - c.hy * dx) / Math.hypot(dx, dy); let bend = 1e-4;
  for (let m = 0; m < c.vx * 1.6; m += 4) bend = Math.max(bend, Math.abs(T.k[(c.idx + Math.round(m / T.ds)) % T.N]));
  return [Math.round(Math.max(-1, Math.min(1, e * 2)) * 127), c.vx < Math.min(90, Math.sqrt(16 / bend)) ? 127 : -90, 0];
});
function demo() { sim = newCar(); prev = snap(sim); drv = pilot(); ghost = null; run = null; cool = false; }

// In a phone held upright the steering wheel would fill half the screen, so unless the player chose a camera the view is from behind the car
const ownView = () => { if (!isTouch || localStorage.cam) return; const c = innerHeight > innerWidth ? 'chase' : 'seat'; if (c !== cam) { cam = c; camPos = null; blur.cut(); for (const i of document.querySelectorAll('input[name=cam]')) i.checked = i.value === cam; } };
addEventListener('resize', ownView);

async function refresh() {
  const first = early.state; early.state = null; state = await (first || api('state?track=' + T.id));
  me = localStorage.token ? await api('me').catch((e) => { if (e.status === 401) delete localStorage.token; return null; }) : null;
  { const q = T.id === 'monza' ? state.king : state.board[0]; world.setKing(q ? q.name : 'TAKE POLE', q ? fmt(q.ms) : 'No time yet', T.id === 'monza' ? 'World No. 1' : 'Fastest here'); } if (!race) dress(mine()); draw();
}
function draw() {
  $('kTag').textContent = T.id === 'monza' ? 'World No. 1' : 'World No. 1, decided at Monza'; $('kName').textContent = state.king.name; $('kTime').textContent = fmt(state.king.ms);
  $('kHeld').textContent = (state.king.bot ? 'An AI driver. No human has beaten it yet. ' : '') + 'Held for ' + ago(state.king.held);
  $('join').hidden = !!me; $('acct').hidden = !me; if (me) { $('setpw').textContent = me.locked ? 'Change password' : 'Set a password'; $('logout').hidden = !me.locked; $('setmail').textContent = me.email ? 'Change email' : 'Add email'; }
  $('codeF').hidden = !me; $('invite').hidden = !!me || !raceCode(); $('invite').textContent = 'You have been invited to a race. Log in or create an account to join.';
  const home = T.id === 'monza', tb = me?.bests[T.id];
  { const o = settings(); $('gridSay').textContent = !localStorage.raced ? 'One lap alone first' : `${o.size} cars, ${o.laps} lap${o.laps === 1 ? '' : 's'}`; } $('tracks').hidden = CIRCUITS.length < 2; radios($('tracks'), 'track', CIRCUITS.map((c) => [c.id, c.name]), T.id, goTrack);
  const s = $('status'), b = (t) => Object.assign(document.createElement('b'), { textContent: t });
  if (!me) s.textContent = 'An account keeps your records and lets you race friends.';
  else if (!me.locked) s.replaceChildren(b(me.name), ', set a password so you can log in on any device and never lose your record.');
  else if (!home) s.replaceChildren(b(me.name), tb ? ', your best here is ' : ', set your first lap here.', tb ? b(fmt(tb)) : '', tb ? '.' : '');
  else if (me.king) s.replaceChildren(b(me.name), ', you are No. 1. Now hold it.');
  else if (me.best == null) s.replaceChildren(b(me.name), `, set a clean lap under ${fmt(me.gate)} to earn a shot at No. 1.`);
  else if (!me.qualified) s.replaceChildren(b(me.name), ', your best is ', b(fmt(me.best)), `. Get under ${fmt(me.gate)} to qualify.`);
  else s.replaceChildren(b(me.name), ', you qualified with ', b(fmt(me.best)), me.best < state.king.ms ? '. That beats No. 1. Do it again in a challenge run to take the spot.' : `. You need to find ${((me.best - state.king.ms + 1) / 1000).toFixed(3)}s.`);
  const c = $('chal'); c.hidden = !home; c.disabled = !me || me.king || !me.qualified;
  c.replaceChildren(me?.king ? 'You hold No. 1' : 'Challenge No. 1', Object.assign(document.createElement('small'), { textContent: me?.king ? '' : !me ? 'log in first' : !me.qualified ? 'qualify first' : 'free' }));
  const opts = [...(home ? [['king', `No. 1 (${state.king.name})`]] : []), ...Object.values(home ? bots : {}).reverse().map((d) => [d.name, `${d.name[0] + d.name.slice(1).toLowerCase()} AI ${fmt(d.ms)}`]), ...(localStorage[slot('bestLap')] ? [['self', 'Your best']] : []), ['none', 'Nobody']];
  const pick = localStorage.rival && opts.some(([k]) => k === localStorage.rival) ? localStorage.rival : home ? 'ROOKIE' : 'none';
  $('rivals').replaceChildren($('rivals').firstElementChild, ...opts.map(([k, t]) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name: 'rival', value: k, checked: k === pick }); i.onchange = () => (localStorage.rival = k); l.append(i, t); return l; }));
  $('help').replaceChildren($('help').firstElementChild, ...HELP.map((k) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name: 'help', value: k, checked: k === help() }); i.onchange = () => { localStorage.help = k; $('helpText').textContent = LEVELS[k].about + '.'; }; l.append(i, LEVELS[k].name); return l; }));
  $('helpText').textContent = LEVELS[help()].about + '.';
  $('cams').replaceChildren($('cams').firstElementChild, ...CAMS.map((k) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name: 'cam', value: k, checked: k === cam }); i.onchange = () => { cam = k; localStorage.cam = k; }; l.append(i, CAMNAMES[k]); return l; }));
  list();
}
let tab = 'board';
function list() {
  const rows = tab === 'board' ? state.board.map((r, i) => [i + 1, r.name, fmt(r.ms), r.king ? 'Current No. 1' : '']) : state.reigns.map((r, i) => [i === 0 ? '★' : '', r.name, fmt(r.ms), 'Held ' + ago(r.held)]);
  $('rows').replaceChildren(...(rows.length ? rows.map(([a, n, t, sub]) => { const li = document.createElement('li'); if (me && n === me.name) li.className = 'me'; const x = document.createElement('span'), y = document.createElement('span'), z = document.createElement('span'); x.textContent = a; y.textContent = n; z.textContent = t; z.className = 'num'; if (sub) y.append(Object.assign(document.createElement('small'), { textContent: sub })); li.append(x, y, z); return li; }) : [Object.assign(document.createElement('li'), { className: '', innerHTML: '<span class="none"></span><span class="none">No laps yet. Yours could be first.</span>' })]));
}
for (const t of document.querySelectorAll('[role=tab]')) t.onclick = () => { tab = t.dataset.t; for (const o of document.querySelectorAll('[role=tab]')) o.setAttribute('aria-selected', o === t); list(); };

function ask(title, body, btns) {
  const d = $('dlg'); d.querySelector('h2').textContent = title;
  d.querySelector('.body').replaceChildren(...body.map(([tag, text, cls]) => { const e = document.createElement(tag); if (Array.isArray(text)) e.append(...text.map((t) => Object.assign(document.createElement('li'), { textContent: t }))); else e.textContent = text; if (cls) e.className = cls; return e; }));
  if (d.open) d.close();
  return new Promise((ok) => {
    const end = (v) => { d.onclose = null; if (d.open) d.close(); ok(v); };
    d.querySelector('.btns').replaceChildren(...btns.map(([v, t, hot]) => { const b = Object.assign(document.createElement('button'), { textContent: t }); if (hot) b.className = 'hot'; b.onclick = () => end(v); return b; }));
    d.onclose = () => ok(null); d.showModal();
  });
}
const fail = (e) => ask('That did not work', [['p', e.message]], [['ok', 'OK', true]]);

// ---------- counts for the player test ----------
// This browser remembers its own first day and what it has reported. The server only adds one to a total, so nobody can be followed.
const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const seen = (() => { try { const s = JSON.parse(localStorage.seen); if (s.day) return s; } catch { /* first visit */ } return { day: dayOf(new Date()) }; })();
function tally(what) { if (seen[what]) return; seen[what] = 1; localStorage.seen = JSON.stringify(seen); api('count', { what, day: seen.day }).catch(() => { delete seen[what]; localStorage.seen = JSON.stringify(seen); }); }
tally('start'); { const d = new Date(); d.setDate(d.getDate() - 1); if (dayOf(d) === seen.day) tally('back'); }

// ---------- runs ----------
function radios(box, name, opts, now, change, off = false) { box.replaceChildren(box.firstElementChild, ...opts.map(([k, t, css, no]) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name, value: k, checked: k === now, disabled: off || !!no }); i.onchange = () => change(k); l.append(i); if (css) { const w = document.createElement('i'); w.className = 'sw'; w.style.background = css; l.append(w); } l.append(t); return l; })); }
function goTrack(id) { if (id === T.id) return; localStorage.track = id; const u = new URL(location.href); u.searchParams.set('track', id); location.replace(u); }
async function startRun(challenge) {
  audio.start();
  try {
    let att = null; const g = await rival(challenge ? 'king' : document.querySelector('[name=rival]:checked')?.value || 'ROOKIE');
    if (challenge) { att = await api('attempt', {}); }
    ghost = g; run = { challenge, attempt: att?.attempt, bytes: new Uint8Array(MAX_TICKS * 3), n: 0 };
  } catch (e) { await fail(e); return menu(); }
  turned = false; sim = newCar(); prev = snap(sim); drv = watch ? pilot() : null; cool = false; steerS = 0; assist = makeAssist(); ghostPtr = 0; acc = 0; camPos = null; shownCount = -1; blur.cut(); parts.clear();
  mode = 'count'; countEnd = performance.now() + 3000; if (!watch) reached('began');
  $('menu').hidden = true; $('hud').hidden = false; $('flag').hidden = true; $('delta').textContent = '';
  $('target').hidden = !ghost; if (ghost) { $('tName').textContent = ghost.name; $('tTime').textContent = fmt(ghost.ms); }
  $('mode').textContent = challenge ? 'Challenge run for No. 1' : watch ? 'AI driving. Laps are not saved.' : '';
}
function menu() { endRace(); $('setup').hidden = true; mode = 'menu'; keys.clear(); touch.clear(); $('hud').hidden = true; $('count').hidden = true; $('menu').hidden = false; ghost3.group.visible = false; demo(); refresh().catch(() => {}); }
async function leave() {
  if (race && watching() && !net) return menu();
  if (race?.first) { const a = await ask('Leave your first lap?', [['p', 'You can also go straight to a race against other cars.']], [['stay', 'Keep driving', true], ['race', 'Race other cars'], ['go', 'Menu']]); if (a === 'race') soloRace(false); else if (a === 'go') menu(); return; }
  if (race) { const a = await ask('Leave the race?', [['p', !net ? 'This race will not count.' : 'Your friends will carry on without you.']], [['stay', 'Keep driving', true], ['go', 'Leave']]); if (a === 'go') net ? quitRoom() : menu(); return; }
  if (mode === 'podium') return show?.skip();
  if (run?.challenge && !cool) { const m = mode; mode = 'pause'; const a = await ask('Give up this run?', [['p', 'This lap will not count. You can try again as often as you like.']], [['stay', 'Keep driving', true], ['go', 'Give up']]); if (a !== 'go') { mode = m; if (m === 'count') countEnd = performance.now() + 3000; return; } }
  menu();
}
async function finish() {
  const r = run, ms = lapMs(sim), valid = sim.valid, bytes = r.bytes.slice(0, r.n * 3), g = ghost;
  sim = { ...sim, done: false, startT: -1, dist: sim.dist - T.length * 2 }; drv = pilot(); cool = true; $('flag').hidden = true;
  if (watch) { await ask('AI lap', [['p', fmt(ms), 'big num'], ['p', 'The AI drove this one, so it is not saved.']], [['ok', 'OK', true]]); return menu(); }
  tally('lap'); reached('onelap'); if (!valid) return after('Lap deleted', [['p', 'All four wheels left the track, so this lap does not count.']]);
  let body = [['p', fmt(ms), 'big num']], title = 'Lap complete';
  try {
    if (r.challenge) {
      const o = await api('challenge', { attempt: r.attempt, data: b64(bytes) }); me = o.me;
      if (o.won) { title = 'You are No. 1'; body.push(['p', `You beat the old time by ${(-o.gap / 1000).toFixed(3)}s. Your name is on every board at the circuit until someone takes it from you.`]); }
      else { title = 'Not this time'; body.push(['p', `${(o.gap / 1000).toFixed(3)}s short of No. 1.`]); }
      saveBest(ms, bytes); if (o.won) await refresh();
    } else {
      const pb = saveBest(ms, bytes), was = me?.qualified;
      if (me) { const o = await api('practice', { data: b64(bytes), track: T.id }); me = o.me; if (!was && me.qualified && !me.king) { title = 'You qualified'; body.push(['p', 'You are quick enough to challenge No. 1.']); } }
      else body.push(['p', 'Log in or create an account from the menu to put laps on the board.']);
      if (pb) body.push(['p', 'New personal best.']);
      if (g) body.push(['p', `${(Math.abs(ms - g.ms) / 1000).toFixed(3)}s ${ms < g.ms ? 'faster' : 'slower'} than ${g.name}.`]);
    }
  } catch (e) { body.push(['p', e.message]); }
  after(title, body);
}
function saveBest(ms, bytes) { if (localStorage[slot('bestMs')] && ms >= +localStorage[slot('bestMs')]) return false; localStorage[slot('bestMs')] = ms; localStorage[slot('bestLap')] = b64(bytes); return true; }
async function after(title, body) {
  const c = run?.challenge, more = !c || !me?.king;
  const a = await ask(title, body, [...(more ? [['again', c ? 'Try again' : 'Go again', true]] : []), ['menu', 'Menu', !more]]);
  a === 'again' ? startRun(c) : menu();
}
$('go').onclick = async () => { await teach(); played('practice'); startRun(false); };
$('quit').onclick = leave;
$('chal').onclick = async () => {
  const a = await ask('Challenge No. 1', [['p', `Beat ${fmt(state.king.ms)} and you replace ${state.king.name}.`], ['ul', ['It is free. Try as often as you like.', 'Only a clean lap counts, and it must be faster: a tie stays with the holder.', 'You win the No. 1 spot. There is no cash prize.']]], [['go', 'Start the run', true], ['no', 'Not now']]);
  if (a === 'go') { played('challenge'); startRun(true); }
};
let joinAs = localStorage.known ? 'login' : 'player'; // somebody who has had an account here sees Log in first
function joinLook() {
  const fresh = joinAs === 'player'; for (const b of $('joinTabs').children) b.setAttribute('aria-pressed', b.dataset.as === joinAs);
  $('mailBox').hidden = $('mail').disabled = !fresh; $('pass').autocomplete = fresh ? 'new-password' : 'current-password'; $('joinGo').textContent = fresh ? 'Create account' : 'Log in'; $('joinErr').hidden = true;
}
for (const b of $('joinTabs').children) b.onclick = () => { joinAs = b.dataset.as; joinLook(); }; joinLook();
$('join').onsubmit = async (e) => {
  e.preventDefault(); const what = joinAs, err = $('joinErr'), bs = [...$('join').querySelectorAll('button')]; err.hidden = true; bs.forEach((b) => (b.disabled = true));
  try {
    const p = await api(what, { name: $('name').value, password: $('pass').value, ...(what === 'player' && { email: $('mail').value }) }); localStorage.token = p.token; $('pass').value = $('mail').value = ''; localStorage.known = 1; joinAs = 'login'; joinLook();
    const d = localStorage[slot('bestLap')]; if (what === 'player' && d) await api('practice', { data: d, track: T.id }).catch(() => {}); // a lap driven before signing up still counts
    await refresh(); if (raceCode()) openRoom(raceCode());
  } catch (x) { err.textContent = x.message; err.hidden = false; } finally { bs.forEach((b) => (b.disabled = false)); }
};
$('logout').onclick = async () => { try { await api('logout', {}); delete localStorage.token; for (const k of Object.keys(localStorage)) if (/^best(Ms|Lap)/.test(k)) delete localStorage[k]; await refresh(); } catch (e) { fail(e); } };
$('delme').onclick = async () => {
  const got = {}, p = ask('Delete your account?', [['p', `This deletes ${me.name} for good. It cannot be undone.`], ['ul', ['Your log-in and email', 'Your lap times and records' + (me.king ? ', and your place as No. 1' : ''), 'Your driver, your car and your face picture']]], [['ok', 'Delete for good', true], ['no', 'Keep my account']]);
  const l = document.createElement('label'), i = Object.assign(document.createElement('input'), me.locked ? { type: 'password', autocomplete: 'current-password', maxLength: 200 } : { type: 'text', autocomplete: 'off', maxLength: 16 }), yes = $('dlg').querySelector('.hot'); yes.disabled = true;
  i.oninput = () => { got.v = i.value; yes.disabled = me.locked ? !i.value : i.value.trim() !== me.name; }; i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); yes.click(); } }; l.append(me.locked ? 'Your password' : `Type ${me.name} to confirm`, i); $('dlg').querySelector('.body').append(l);
  if ((await p) !== 'ok') return;
  try { await api('remove', { password: got.v }); for (const k of Object.keys(localStorage)) if (/^(best(Ms|Lap)|token$|known$|look$)/.test(k)) delete localStorage[k]; joinAs = 'player'; joinLook(); await refresh(); ask('Account deleted', [['p', 'Your account and everything in it are gone. You can still practise and race the grid without one.']], [['ok', 'OK', true]]); } catch (e) { fail(e); }
};
$('setmail').onclick = async () => {
  const got = {}, p = ask(me.email ? 'Change email' : 'Add email', [['p', (me.email ? `Now: ${me.email}. ` : '') + 'For your account only. Other players never see it.']], [['ok', 'Save', true], ['no', 'Cancel']]);
  for (const [k, t, type, ac] of [['email', 'Email', 'email', 'email'], ...(me.locked ? [['password', 'Your password', 'password', 'current-password']] : [])]) { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type, autocomplete: ac, maxLength: 254 }); i.oninput = () => (got[k] = i.value); i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('dlg').querySelector('.hot').click(); } }; l.append(t, i); $('dlg').querySelector('.body').append(l); }
  if ((await p) !== 'ok') return; try { me = await api('email', got); draw(); } catch (e) { fail(e); }
};
$('setpw').onclick = async () => {
  const f = [...(me.locked ? [['old', 'Current password', 'current-password']] : []), ['password', 'New password (at least 8 characters)', 'new-password']], got = {};
  const p = ask(me.locked ? 'Change password' : 'Set a password', [['p', me.locked ? 'Other devices will be signed out.' : `You will log in as ${me.name}. There is no email reset yet, so keep it somewhere safe.`]], [['ok', 'Save', true], ['no', 'Cancel']]);
  for (const [k, t, ac] of f) { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'password', autocomplete: ac, maxLength: 200 }); i.oninput = () => (got[k] = i.value); i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('dlg').querySelector('.hot').click(); } }; l.append(t, i); $('dlg').querySelector('.body').append(l); }
  if ((await p) !== 'ok') return; try { me = await api('password', got); draw(); } catch (e) { fail(e); }
};

// ---------- racing friends ----------
const raceCode = () => location.hash.match(/^#race=([A-Za-z0-9]{6})$/)?.[1].toUpperCase();
const setHash = (h) => history.replaceState(null, '', location.pathname + location.search + h);
function openRoom(code) {
  if (net) return; audio.start(); $('menu').hidden = true; $('lobby').hidden = false; $('lobMsg').textContent = 'Connecting…'; $('lobGo').disabled = true;
  $('chat').replaceChildren(); $('feed').firstElementChild.replaceChildren(); micSay('');
  voice = makeVoice({ send: (m) => net?.send(m), ice: state.ice || [], onchange: micLook, context: () => audio.ctx, tell: micSay });
  net = connect(localStorage.token, code, T.id, {
    room(r) { room = r; if (r.track !== T.id) { if (voice.on) sessionStorage.mic = r.code; voice.close(); setHash('#race=' + r.code); net.close(); return goTrack(r.track); } setHash('#race=' + r.code); if (r.phase !== 'race' && race) { const g = race.grid, res = r.result, seen = race.me >= 0 || watching(); endRace(); mode = 'menu'; demo(); refresh().catch(() => {}); if (res && seen) podium(res.slice(0, 3).filter((q) => !q.out).map((q) => g.find((x) => x.id === q.id)).filter(Boolean), () => { mode = 'menu'; if (net) lobby(); }); } if (!race && mode !== 'podium') lobby(); voice.room(r); micLook(); if (sessionStorage.mic) { const again = sessionStorage.mic === r.code; delete sessionStorage.mic; if (again) micSwitch(); } },
    sig(m) { voice?.signal(m); }, v(m) { voice?.hear(m.from, m.x); }, say(m) { chatLine(m, true); }, log(m) { $('chat').replaceChildren(); m.a.forEach((l) => chatLine(l)); },
    go(g) { show?.end(); startRace(g); }, s(m) { if (race && (race.me < 0 || m.c[race.me])) { race.correct(m); sim = race.car || sim; } },
    err(e) { if (e.fatal) { quitRoom(true); fail(new Error(e.m)); } else $('lobMsg').textContent = e.m; },
    lost() { net = null; hangUp(); const c = raceCode(); endRace(); menu(); if (c) ask('Connection lost', [['p', 'The link to the race dropped.']], [['again', 'Rejoin', true], ['no', 'Menu']]).then((a) => (a === 'again' ? openRoom(c) : setHash(''))); },
  });
}
function quitRoom(quiet) { hangUp(); net?.[quiet ? 'close' : 'leave'](); net = room = null; setHash(''); $('lobby').hidden = true; menu(); }
function lobby() {
  const host = room.host === room.you, mine = room.players.find((p) => p.id === room.you), local = /^(localhost|127\.|\[::1\])/.test(location.host), base = local ? state.nearby?.[0] : location.origin, wait = room.phase === 'race';
  $('lobby').hidden = false; $('menu').hidden = true; $('hud').hidden = true;
  $('link').value = `${base || location.origin}/#race=${room.code}`; $('lobCode').lastElementChild.textContent = room.code; $('lobNote').hidden = !(local && !base); $('lobNote').textContent = 'This link only opens on this computer for now. To race someone on the same Wi-Fi, stop the game and start it with "npm run lan".';
  $('lobCars').replaceChildren(...room.players.map((p) => { const li = document.createElement('li'), w = document.createElement('i'), n = document.createElement('b'), s = document.createElement('span'); w.className = 'sw'; w.style.background = hex(TEAMS[p.team].trio[0]); n.textContent = p.name + (p.id === room.you ? ' (you)' : ''); s.textContent = [p.wins ? `${p.wins} win${p.wins > 1 ? 's' : ''}` : '', !p.on ? 'left' : p.id === room.host ? 'host' : p.ready ? 'ready' : 'not ready', p.mic ? 'mic on' : ''].filter(Boolean).join(' · '); if (p.ready) s.className = 'up'; li.dataset.id = p.id; li.append(w, n, s); if (p.id !== room.you && p.on) { const q = document.createElement('button'); q.type = 'button'; q.className = 'mute'; q.textContent = voice?.muted(p.id) ? 'Unmute' : 'Mute'; q.setAttribute('aria-label', q.textContent + ' ' + p.name); q.onclick = () => { voice.mute(p.id); lobby(); }; li.append(q); } return li; }));
  $('lobTracks').hidden = CIRCUITS.length < 2; radios($('lobTracks'), 'ltrack', CIRCUITS.map((c) => [c.id, c.name]), room.track, (track) => net.send({ t: 'set', track }), !host || wait);
  radios($('lobLaps'), 'laps', [1, 2, 3, 5, 10, 15].map((n) => [n, String(n)]), room.laps, (laps) => net.send({ t: 'set', laps }), !host || wait);
  radios($('lobFill'), 'fill', [[0, 'Only us'], [10, '10'], [16, '16'], [22, '22']], room.fill, (fill) => net.send({ t: 'set', fill }), !host || wait); radios($('lobPace'), 'lpace', Object.entries(PACES).map(([k, v]) => [k, v.name]), room.pace, (pace) => net.send({ t: 'set', pace }), !host || wait || !room.fill);
  radios($('lobWeather'), 'lweather', Object.entries(WEATHER), room.weather, (weather) => net.send({ t: 'set', weather }), !host || wait); radios($('lobTyre'), 'ltyre', TYRES.map((t, i) => [i, t.name, hex(t.color)]), mine.tyre >= 0 ? mine.tyre : room.weather === 'rain' ? 4 : 1, (tyre) => net.send({ t: 'tyre', tyre }), wait);
  const taken = (i) => room.players.filter((p) => p !== mine && p.team === i).length > 1; radios($('lobTeam'), 'team', TEAMS.map((t, i) => [i, BRANDS[t.id].name, hex(t.trio[0]), taken(i)]), mine.team, (team) => net.send({ t: 'team', team }), wait);
  const guests = room.players.filter((p) => p.on && p.id !== room.host); if (host && guests.length) tally('invite'); const ok = (guests.length || room.fill > 1) && guests.every((p) => p.ready), g = $('lobGo'); g.hidden = wait; g.disabled = host && !ok; g.textContent = host ? 'Start race' : mine.ready ? 'Not ready' : "I'm ready"; g.onclick = () => net.send(host ? { t: 'start' } : { t: 'ready', on: !mine.ready });
  $('lobMsg').textContent = wait ? 'A race is on.' : !guests.length ? (room.fill > 1 ? 'Send the link to friends, or start now against computer drivers.' : 'Waiting for a friend to open the link.') : host ? (ok ? 'Everyone is ready.' : 'Waiting for everyone to be ready.') : mine.ready ? 'Waiting for the host to start.' : 'Press ready when you are set.';
  const res = $('lobRes'); res.hidden = !room.result; if (room.result) { const top = room.result[0].ms; res.replaceChildren(...room.result.slice(0, 22).map((q, i) => { const li = document.createElement('li'), n = document.createElement('b'), t = document.createElement('span'); if (q.id === room.you) li.className = 'me'; n.textContent = `${i + 1}. ${q.name}`; t.className = 'num'; t.textContent = q.out ? 'did not finish' : i ? '+' + ((q.ms - top) / 1000).toFixed(3) : fmt(q.ms); const s = document.createElement('small'); s.textContent = q.best ? 'best lap ' + fmt(q.best) : ''; li.append(n, t, s); return li; })); }
  $('lobT').textContent = room.result ? (room.result[0].id === room.you && !room.result[0].out ? 'You won' : `${room.result[0].name} won`) : 'Race friends';
}
// ---------- talking to each other ----------
function hangUp() { voice?.close(); voice = null; speakers = new Set(); audio.duck(false); }
function micSay(t) { $('micMsg').textContent = t; $('micMsg').hidden = !t; if (t && race) { $('tip').textContent = t; $('tip').hidden = false; clearTimeout(tipT); tipT = setTimeout(() => ($('tip').hidden = true), 7000); } }
async function micSwitch() { if (voice) micSay(await voice.mic()); }
function micLook() {
  const on = !!voice?.on, t = on ? 'Turn microphone off' : 'Turn microphone on'; $('lobMic').lastElementChild.textContent = t; $('mic').title = t + ' (V)'; $('mic').setAttribute('aria-label', t);
  for (const b of [$('lobMic'), $('mic')]) { b.classList.toggle('live', on); b.setAttribute('aria-pressed', on); }
}
$('lobMic').onclick = micSwitch; $('mic').onclick = () => { micSwitch(); $('mic').blur(); };
function chatLine(m, fresh) {
  const mk = () => { const li = document.createElement('li'), n = document.createElement('b'); n.textContent = m.name; if (m.id === room?.you) li.className = 'me'; li.append(n, ' ' + m.x); return li; };
  const c = $('chat'); c.append(mk()); while (c.children.length > 40) c.firstChild.remove(); c.scrollTop = c.scrollHeight;
  if (fresh && race) { const f = $('feed').firstElementChild, li = mk(); f.append(li); while (f.children.length > 4) f.firstChild.remove(); setTimeout(() => li.remove(), 9000); }
}
const sayIt = (i) => { const x = i.value.trim(); if (x) net?.send({ t: 'say', x }); i.value = ''; };
$('chatF').onsubmit = (e) => { e.preventDefault(); sayIt($('chatIn')); };
const sayEnd = () => { $('sayF').hidden = true; $('sayIn').value = ''; $('sayIn').blur(); };
$('sayF').onsubmit = (e) => { e.preventDefault(); sayIt($('sayIn')); sayEnd(); };
$('sayIn').onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); sayEnd(); } }; $('sayIn').onblur = () => ($('sayF').hidden = true);
// Several times a second: show who is speaking, and turn the engines down so they can be heard
setInterval(() => {
  if (!voice) return; speakers = voice.talking(); audio.duck(speakers.size > 0);
  for (const li of $('lobCars').children) li.classList.toggle('talk', speakers.has(li.dataset.id) || (voice.speaking && li.dataset.id === room?.you)); $('mic').classList.toggle('loud', voice.speaking); $('lobMic').classList.toggle('loud', voice.speaking); others.forEach((o, i) => o && race && o.tag.classList.toggle('talk', speakers.has(race.grid[i].id)));
}, 120);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
function startRace(g) {
  endRace(); $('setup').hidden = true; race = new LocalRace(g, T, net); race.first = !!g.first; turned = false; const tv = race.me < 0; sim = race.car || race.cars[0]; prev = snap(sim); run = null; ghost = null; drv = null; cool = false; steerS = 0; assist = makeAssist(); camPos = null; shownCount = -1; blur.cut(); parts.clear();
  if (!tv) { reached('began'); const q = g.grid[g.slot]; dress(q); me3.setTyre(TYRES[sim.tyre].color); want = false; next = g.weather === 'rain' ? 4 : g.laps > 6 ? 2 : 1; } gearNow = 0; me3.group.visible = !tv;
  others = g.grid.map((d, i) => { if (i === g.slot) return null; const car = fleet.build(dressing(d)), tag = document.createElement('div'); tag.textContent = d.pace ? d.code : d.name; tag.style.borderColor = colourOf(d); $('tags').append(tag); scene.add(car.group); return { car, tag, tyre: -1 }; });
  race.tower = new Tower(race, (i) => { if (watching()) follow(i); }); race.tele = new Telemetry(); race.story = { pos: [], pit: [], wear: [], stop: [], last: false, rain: false, over: 0 }; race.rows = race.timing.rows(race.cars); for (const t of new Set(g.grid.map((d) => d.team))) soon(() => race && crews.warm(TEAMS[t]));
  mode = 'race'; document.body.classList.add('racing'); document.body.classList.toggle('watching', tv); $('lobby').hidden = true; $('menu').hidden = true; $('hud').hidden = false; $('flag').hidden = true; $('delta').textContent = ''; $('target').hidden = true; $('tower').hidden = race.first; $('tyres').hidden = tv || race.first; $('tele').hidden = !tv; $('tvBar').hidden = !tv; $('mode').textContent = isTouch || tv ? '' : race.first ? 'R back on the track' : `P pit stop, Q choose tyres, I telemetry, R back on the track${net ? ', V microphone, T message' : ''}`; $('mic').hidden = !net; $('feed').hidden = !net; $('feed').firstElementChild.replaceChildren(); sayEnd(); micLook();
  if (tv) { tvKind = 'tv'; director = new Director(); director.car = race.rows[0].i; filmed = -1; tvLook(); }
}
function endRace() { document.body.classList.remove('racing', 'watching'); coachOff(); if (!race) return; race = null; for (const o of others) if (o) { scene.remove(o.car.group); o.tag.remove(); } others = []; setMulti(false); hideCaption(); radio.stop(); crews.show([]); flagMan.update(false); me3.group.visible = true; me3.group.position.y = 0; me3.setTyre(0xe8352b); for (const k of ['tower', 'tyres', 'tele', 'tvBar', 'mic', 'feed', 'count', 'hud']) $(k).hidden = true; audio.rivals([], false); world.setLights(0); camera.clearViewOffset(); dress(mine()); }
const soon = (f) => (window.requestIdleCallback || ((g) => setTimeout(g, 60)))(f);

// ---------- racing the computer ----------
const pref = (k, d, ok) => { const v = localStorage['set' + k]; return v != null && ok(v) ? v : d; };
const settings = () => ({ laps: +pref('Laps', 3, (v) => +v >= 1 && +v <= 15), pace: pref('Pace', 'rookie', (v) => v in PACES), size: +pref('Size', 22, (v) => ['10', '16', '22'].includes(v)), weather: pref('Weather', 'dry', (v) => v in WEATHER), tyre: +pref('Tyre', 0, (v) => +v >= 0 && +v <= 4) });
function openSetup() {
  mode = 'menu'; const o = settings(), set = (k) => (v) => { localStorage['set' + k] = v; if (k === 'Weather') localStorage.setTyre = v === 'rain' ? 4 : 0; openSetup(); }; $('menu').hidden = true; $('setup').hidden = false; audio.start();
  radios($('setTracks'), 'strack', CIRCUITS.map((c) => [c.id, c.name]), T.id, (id) => { sessionStorage.setup = '1'; goTrack(id); }); radios($('setLaps'), 'slaps', [1, 2, 3, 5, 10, 15].map((n) => [n, String(n)]), o.laps, set('Laps')); radios($('setPace'), 'space', Object.entries(PACES).map(([k, v]) => [k, v.name]), o.pace, set('Pace')); radios($('setSize'), 'ssize', [10, 16, 22].map((n) => [n, String(n)]), o.size, set('Size')); radios($('setWeather'), 'sweather', Object.entries(WEATHER), o.weather, set('Weather')); radios($('setTyre'), 'styre', TYRES.map((t, i) => [i, t.name, hex(t.color)]), o.tyre, set('Tyre'));
  $('setNote').textContent = o.laps < 5 ? 'In a short race most drivers never stop. From 5 laps on, tyres wear out and pit stops matter.' : 'Tyres will not last the whole race. Press P to come into the pits and Q to choose the next set.';
}
function soloRace(tv) {
  const o = settings(), rules = { laps: o.laps, weather: o.weather }, you = mine(), seed = 1 + Math.floor(Math.random() * 1e6), grid = field(tv ? o.size : o.size - 1, tv ? [] : [you], o.pace, rules, seed); let slot = -1;
  if (!tv) { slot = Math.floor(o.size * 0.55); grid.splice(slot, 0, { ...you, code: you.avatar.code, box: you.team * 2, tyre: o.tyre, pace: 0 }); }
  const rookie = !tv && !localStorage.raced; if (!tv) { played('grid'); localStorage.raced = localStorage.taught = 1; } audio.start(); startRace({ grid, slot, laps: o.laps, weather: o.weather, in: 5200 }); if (rookie) coach();
}
// One tap from the menu or the start screen to the grid, with the settings used last. Somebody who has never raced here first gets one lap alone
function quickRace() { localStorage.raced ? soloRace(false) : firstLap(); }
function firstLap() {
  const you = mine(); localStorage.taught = 1; played('first'); audio.start(); startRace({ first: true, grid: [{ ...you, code: you.avatar.code, box: you.team * 2, tyre: 0, pace: 0 }], slot: 0, laps: 1, weather: 'dry', in: 5200 }); coach('Your first lap: just you and the track');
}
async function firstOver() {
  const ms = race.car.last, split = race.split, o = settings(); localStorage.raced = 1; endRace(); demo(); mode = 'menu';
  const a = await ask('First lap done', [['p', fmt(ms), 'big num'], ...(split ? [['p', `Your first two corners took ${split} seconds.`]] : []), ['p', `Next: a race against ${o.size - 1} other cars, ${o.laps} lap${o.laps === 1 ? '' : 's'}.`]], [['race', `Race ${o.size - 1} cars`, true], ['again', 'One more lap alone'], ['menu', 'Menu']]);
  a === 'race' ? soloRace(false) : a === 'again' ? firstLap() : menu();
}
// How to drive, on the screen while you drive. Each line stays until you have used that control, or until the second corner is behind you
let lesson = null;
function coach(title) {
  const lines = isTouch ? [['auto', 'The car speeds up by itself'], ['lr', '◀ ▶ to steer'], ['b', 'Brake before corners'], ['e', 'Boost on the straights']] : [['g', '↑ to go'], ['lr', '← → to steer'], ['b', '↓ to brake before corners'], ['e', 'Space for boost on the straights']], line = (t) => Object.assign(document.createElement('span'), { textContent: t });
  lesson = new Map(lines.map(([k, t]) => [k, line(t)])); $('coach').replaceChildren(...(title ? [Object.assign(document.createElement('b'), { textContent: title })] : []), ...lesson.values()); $('coach').hidden = false;
}
function learnt(k) { for (const q of [k, 'auto']) { const e = lesson?.get(q); if (!e) continue; lesson.delete(q); e.className = 'ok'; setTimeout(() => e.remove(), 900); } if (lesson && !lesson.size) { lesson = null; setTimeout(() => { if (!lesson) coachOff(); }, 900); } }
function coachOff() { lesson = null; $('coach').hidden = true; }
// The second corner: counted for the owner, and on a first lap worth a full boost
const TURN2 = corners(T)[1]; let turned = false;
function secondCorner(c) {
  if (turned || watch || watching() || cool || !(mode === 'race' || mode === 'drive') || c.startT < 0 || (c.dist < TURN2 && !c.lap)) return; turned = true; reached('corner2'); if (race) coachOff();
  if (race?.first) { race.split = ((c.tick - c.startT) / TICK).toFixed(1); c.ers = 1; audio.cheer(1); note(`Two corners in ${race.split} s. Full boost: hold ${isTouch ? 'Boost' : 'Space'}`); }
}
$('gridBtn').onclick = quickRace; $('setBtn').onclick = async () => { await teach(); openSetup(); }; $('setGo').onclick = () => soloRace(false); $('setWatch').onclick = () => soloRace(true); $('setOut').onclick = menu;
let want = false, next = 1;
const callPit = () => { if (race?.car && race.car.lap < race.laps - 1) want = !want; }, pickTyre = () => { next = (next + 1) % 5; };
$('pitBtn').onclick = () => { callPit(); $('pitBtn').blur(); }; $('tyPick').onclick = () => { pickTyre(); $('tyPick').blur(); };

// ---------- after the flag ----------
function podium(top, then) {
  if (!top.length) return then(); for (const id of ['hud', 'menu', 'lobby']) $(id).hidden = true; mode = 'podium'; hideCaption(); show = makeCeremony(scene, fleet, top); const old = show.end; const light = renderer.toneMappingExposure; renderer.toneMappingExposure = light * 1.35; show.end = () => { old(); renderer.toneMappingExposure = light; show = null; $('podium').hidden = true; blur.cut(); }; show.then = then;
  $('podium').hidden = false; $('poTag').textContent = 'Winner'; $('poName').textContent = top[0].name; $('poTeam').textContent = top.slice(1).map((g, i) => `${i + 2}. ${g.name}`).join('   ');
}
$('poSkip').onclick = () => show?.skip();
function soloOver() {
  const { grid, cars, me: i } = race, tv = i < 0; callIt(cars, race.laps); const o = order(cars), top = o.slice(0, 3).map((k) => ({ ...grid[k], endTyre: cars[k].tyre })), first = cars[o[0]].fin, rows = o.map((k, n) => { const c = cars[k]; return [`${n + 1}`, grid[k].name, n ? '+' + ((c.fin - first) / TICK).toFixed(3) : fmt(Math.round((first * 1000) / TICK)), `${c.stops} stop${c.stops === 1 ? '' : 's'}`, k === i]; }), at = o.indexOf(i) + 1;
  endRace(); demo();
  podium(top, async () => { mode = 'menu'; const p = ask(tv ? `${top[0].name} won` : at === 1 ? 'You won' : `You finished P${at}`, [], [['again', tv ? 'Watch another' : 'Race again', true], ['set', 'Settings'], ['menu', 'Menu']]); const l = document.createElement('ol'); l.className = 'results'; for (const [n, name, t, st, you] of rows) { const li = document.createElement('li'); if (you) li.className = 'me'; for (const x of [n, name, st, t]) li.append(Object.assign(document.createElement('span'), { textContent: x })); l.append(li); } $('dlg').querySelector('.body').append(l); l.querySelector('.me')?.scrollIntoView({ block: 'center' }); const a = await p; a === 'again' ? soloRace(tv) : a === 'set' ? openSetup() : menu(); });
}

// ---------- broadcast ----------
const watching = () => !!race && race.me < 0; let tvKind = 'tv', director = new Director(), filmed = -1, tvMem = {}, insets = null; const tvOut = shotSpace();
function follow(i) { director.car = i; director.until = performance.now() + 1e9; if (tvKind === 'tv') tvKind = 'onboard'; tvLook(); }
function tvLook() { $('tvViews').replaceChildren(...Object.entries(VIEWS).map(([k, t], n) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: t, title: `${t} (${n + 1})` }); b.setAttribute('aria-pressed', k === tvKind); b.onclick = () => { setView(k); b.blur(); }; return b; })); $('tvMulti').setAttribute('aria-pressed', !$('multi').hidden); $('tvRadio').setAttribute('aria-pressed', radio.on); }
function setView(k) { tvKind = k; director.until = k === 'tv' ? 0 : performance.now() + 1e9; tvLook(); }
function hop(d) { const o = race.rows.map((r) => r.i), k = o.indexOf(director.car); follow(o[(k + d + o.length) % o.length]); }
function setMulti(on) { $('multi').hidden = !on; document.body.classList.toggle('multi', on); if (on) insets ??= [new Inset(renderer), new Inset(renderer)]; else camera.clearViewOffset(); tvLook(); }
function tvKey(code) { const n = /^Digit([1-6])$/.exec(code); if (n) setView(Object.keys(VIEWS)[n[1] - 1]); else if (code === 'ArrowLeft' || code === 'ArrowUp') hop(-1); else if (code === 'ArrowRight' || code === 'ArrowDown') hop(1); else if (code === 'KeyX') setMulti($('multi').hidden); else return false; return true; }
$('tvPrev').onclick = () => hop(-1); $('tvNext').onclick = () => hop(1); $('tvMulti').onclick = () => { setMulti($('multi').hidden); $('tvMulti').blur(); }; $('tvRadio').onclick = () => { radio.toggle(); tvLook(); $('tvRadio').blur(); };
// Follows what is happening, so the director and the team radio have something to react to
function tellStory(now) {
  const { cars, grid, rows, laps, story: S, rules } = race, tv = watching(), mineOnly = (i) => tv || i === race.me || Math.abs((rows.find((q) => q.i === i)?.pos || 99) - (rows.find((q) => q.i === race.me)?.pos || 0)) < 2, talk = (k, i, f) => !race.first && mineOnly(i) && !(net && !grid[i].pace) && radio.say(k, i, grid[i], f, now);
  for (const r of rows) { const { i } = r, c = cars[i], was = S.pos[i]; if (race.tick > 700 && was && r.pos < was && !c.pit && !c.fin) { const victim = rows[r.pos]; if (victim && !cars[victim.i].pit && r.pos < 15) { director.tell('pass', i, 3, `${grid[i].code} takes P${r.pos}`); if (r.pos < 11 || i === race.me) talk(Math.random() < 0.7 ? 'pass' : 'chase', i, { pos: r.pos, gap: Math.max(0.3, r.toNext || 0.8).toFixed(1) }); } } S.pos[i] = r.pos;
    if (c.pit && !S.pit[i]) { director.tell('pit', i, 5, `${grid[i].code} comes in`); talk('box', i, { tyre: TYRES[c.next].name }); } if (c.pit === 2 && !S.stop[i]) S.stop[i] = c.pitT / TICK; if (c.pit === 3 && S.pit[i] === 2) { talk('out', i, { stop: S.stop[i].toFixed(1) }); if (i === race.me) { want = false; note(`Stop: ${S.stop[i].toFixed(1)} seconds`); } S.stop[i] = 0; } S.pit[i] = c.pit; if (c.wear > 0.82 && !S.wear[i]) { S.wear[i] = 1; talk('worn', i); } if (c.wear < 0.1) S.wear[i] = 0; if (c.fin && !S['f' + i]) { S['f' + i] = 1; if (r.pos === 1) talk('win', i); else if (i === race.me || r.pos < 4) talk('end', i, { pos: r.pos }); } }
  if (race.me >= 0 && cars[race.me]?.lap > 0) { tally('lap'); reached('onelap'); }
  const L = cars[rows[0].i]; if (!S.last && laps > 1 && L.lap >= laps - 1) { S.last = true; note('Final lap'); talk('last', tv ? rows[0].i : race.me, { pos: rows.find((q) => q.i === race.me)?.pos || 1 }); } if (!S.rain && rules.weather === 'shower' && wetness(rules, race.tick, T) > 0.03) { S.rain = true; note('Rain is starting. Intermediates will be quicker'); talk('rain', tv ? rows[2 % rows.length].i : race.me); }
}
let noteT = 0; const note = (t) => { const f = $('flag'); f.hidden = false; f.textContent = t; noteT = performance.now() + 4000; };

// ---------- my driver and car ----------
let garage = null, garageShut;
$('garBtn').onclick = () => {
  audio.start(); garage ??= makeGarage(renderer, scene.environment, () => me3.group, discard); const now = mine(); mode = 'garage'; $('menu').hidden = true; { const q = quality; quality = Math.min(devicePixelRatio, Math.max(q, 1.5)); resize(); garageShut = () => { quality = q; resize(); garage.close(); }; }
  garage.open({ ...now, saved: now.ownAvatar || !!now.car, guest: !me }, async (l) => { try { localStorage.team = l.team; if (me) { me = await api('look', { avatar: l.avatar, car: l.car }); if (l.face !== now.face) me = await api('face', { data: l.face }); } else localStorage.look = JSON.stringify({ avatar: l.avatar, car: l.car, face: l.face }); garageShut(); menu(); } catch (e) { $('garMsg').textContent = e.message; } }, () => { garageShut(); menu(); });
};
let stopsDone = 0;
const raceInput = () => { if (race?.car && race.car.stops !== stopsDone) { if (race.car.stops > stopsDone) want = false; stopsDone = race.car.stops; } const a = readInput(), more = (want ? PITTING : 0) | nextTyre(next); return keys.has('p') ? [0, 0, RESPAWN | more] : [a[0], a[1], a[2] | more]; };
// Sparks, dust and noise where bodywork meets something hard
function impact(c, v, mine) {
  if (v > 3 && race) director.tell('crash', race.cars.indexOf(c), v > 6 ? 6 : 3, 'Contact');
  const d = sim ? Math.hypot(c.x - sim.x, c.y - sim.y) : 0; audio.crash(mine ? v : v / (1 + d / 12)); if (v > 9) audio.cheer(0.6); if (mine) shakeT = Math.min(1, shakeT + v / 18);
  const wall = c.wall ? Math.sign(c.lat) : 0, sx = c.x - T.ty[c.idx] * wall * 1.2, sz = c.y + T.tx[c.idx] * wall * 1.2, wx = c.hx * c.vx - c.hy * c.vy, wz = c.hy * c.vx + c.hx * c.vy, R = Math.random;
  for (let i = 0; i < Math.min(26, 4 + v * 1.6); i++) parts.emit(sx + (R() - 0.5) * 2, height(c.s) + 0.2 + R() * 0.5, sz + (R() - 0.5) * 2, wx * (0.3 + R() * 0.6) + (R() - 0.5) * 9, 1 + R() * 5, wz * (0.3 + R() * 0.6) + (R() - 0.5) * 9, 0.03 + R() * 0.04, 0, 0.3 + R() * 0.6, [9, 4.2, 1.1], 1, 9);
  if (v > 4) for (let i = 0; i < 6; i++) parts.emit(sx, height(c.s) + 0.4, sz, wx * 0.2 + (R() - 0.5) * 4, 1 + R() * 2, wz * 0.2 + (R() - 0.5) * 4, 0.7, 3.2, 1.3, [0.45, 0.44, 0.43], 0.35);
}
// A race code typed by hand, or a whole link pasted: links never open in the home screen version of the game
$('codeF').onsubmit = (e) => {
  e.preventDefault(); const v = $('codeIn').value.trim(), c = (v.match(/#race=([A-Za-z0-9]{6})(?![A-Za-z0-9])/) || v.replace(/[\s-]/g, '').match(/^([A-Za-z0-9]{6})$/))?.[1]; $('codeErr').hidden = !!c;
  if (!c) return void ($('codeErr').textContent = 'A race code has 6 letters and numbers. Your friend sees it under Race friends.'); $('codeIn').value = ''; $('codeIn').blur(); openRoom(c.toUpperCase());
};
$('friends').onclick = () => (me ? openRoom(null) : ($('joinErr').textContent = 'Log in or create an account first, so your friends know who they are racing.', $('joinErr').hidden = false, $('name').focus()));
$('lobOut').onclick = () => quitRoom();
$('copy').onclick = async () => { const i = $('link'); try { await navigator.clipboard.writeText(i.value); } catch { i.focus(); i.select(); document.execCommand('copy'); } $('copy').textContent = 'Copied'; setTimeout(() => ($('copy').textContent = 'Copy link'), 1600); };
$('cred').onclick = (e) => { e.preventDefault(); ask('Credits', [['p', 'Circuit shape and widths: TUMFTM racetrack-database (LGPL-3.0). Monza buildings and woodland: © OpenStreetMap contributors (ODbL). Sky, asphalt and grass photos: Poly Haven (CC0). 3D engine: three.js (MIT). Face finder: Google MediaPipe (Apache-2.0).'], ['p', 'An independent game. Not affiliated with Formula 1, the FIA or any circuit.']], [['ok', 'Close', true]]); };

// ---------- HUD ----------
const mc = $('map').getContext('2d'), mb = { x0: Math.min(...T.x), x1: Math.max(...T.x), y0: Math.min(...T.y), y1: Math.max(...T.y) };
$('map').width = 340; $('map').height = 440;
const ms = Math.min(300 / (mb.x1 - mb.x0), 400 / (mb.y1 - mb.y0)), mp = (x, y) => [20 + (x - mb.x0) * ms, 20 + (y - mb.y0) * ms];
const mapBg = document.createElement('canvas'); mapBg.width = 340; mapBg.height = 440;
{ const g = mapBg.getContext('2d'); g.lineJoin = 'round'; for (const [w, c] of [[13, 'rgba(8,10,15,.75)'], [6, '#f5f1e8']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (let i = 0; i < T.N; i += 4) g.lineTo(...mp(T.x[i], T.y[i])); g.closePath(); g.stroke(); } }
const wheelInfo = { rpm: 0.45, kmh: 0, gear: 1, lap: '0:00.000', ers: 1, pedal: 0 };
let gearNow = 0;
function hud(c) {
  const kmh = Math.round(Math.abs(c.vx) * 3.6), g = (gearNow = gearFor(c.vx, gearNow)), rpm = c.vx < 4 ? 0.12 + 0.6 * Math.max(0, c.pedal) : revsFor(c.vx, g, c.pedal);
  Object.assign(wheelInfo, { rpm, kmh, gear: g, ers: c.ers, boost: c.boosting, pedal: c.pedal, kerb: Math.abs(c.lat) > T.hw[c.idx] - 0.7 && !c.off, lap: c.startT < 0 || cool ? '0:00.0' : fmt(Math.max(0, ((c.tick - c.startT) * 1000) / TICK)).slice(0, -2), rival: race?.first ? '' : race ? `P${place}/${race.grid.length}` : ghost ? fmt(ghost.ms).slice(0, -2) : '', delta: cool ? '' : $('delta').textContent, up: $('delta').textContent[0] === '−' });
  if (!$('hud').hidden) {
    $('spd').textContent = kmh; $('gear').textContent = g; $('revs').style.clipPath = `inset(0 ${100 - rpm * 100}% 0 0 round 4px)`; $('ers').firstChild.style.transform = `scaleX(${c.ers})`;
    if (!cool) {
      $('lap').textContent = fmt(c.startT < 0 ? 0 : Math.max(0, ((c.tick - c.startT) * 1000) / TICK));
      if (ghost && c.startT >= 0 && c.dist > 5) { while (ghostPtr < ghost.dist.length - 1 && ghost.dist[ghostPtr] < c.dist) ghostPtr++; const d = (c.tick - c.startT - (ghostPtr - ghost.start)) / TICK, e = $('delta'); if (c.tick % 6 === 0) { e.textContent = (d > 0 ? '+' : '−') + Math.abs(d).toFixed(2); e.className = 'num ' + (d > 0 ? 'down' : 'up'); } }
      const bad = !race && c.startT >= 0 && !c.valid; if (!race) $('flag').hidden = !bad; if (bad) $('flag').textContent = run?.challenge ? 'Lap deleted' : 'Lap deleted: off track. R to restart';
    }
    mc.clearRect(0, 0, 340, 440); mc.drawImage(mapBg, 0, 0);
    const dot = (x, y, col, r) => { mc.fillStyle = col; mc.beginPath(); mc.arc(...mp(x, y), r, 0, 7); mc.fill(); };
    if (ghost && !cool) { const i = Math.min(c.tick, ghost.x.length - 1); dot(ghost.x[i], ghost.y[i], '#49b6ff', 9); }
    if (race) raceHud(c, dot);
    dot(c.x, c.y, '#ff4a26', 11);
  }
  const live = mode === 'drive' || mode === 'count' || mode === 'race', still = mode === 'count';
  audio.update({ live, far: watching() && tvOut.kind !== 'onboard', rpm: still ? 0.12 : rpm, gear: g, pedal: still ? 0 : c.pedal, v: still ? 0 : c.vx, slip: c.slip, off: c.off, kerb: wheelInfo.kerb, wall: c.wall, inside: inSeat });
}
let place = 1;
const tagV = new THREE.Vector3(), side = new THREE.Vector3();
function raceHud(c, dot) {
  const o = order(race.cars), lead = o[0], was = place; place = o.indexOf(race.me) + 1; if (place && place < was && race.tick > 300 && !watching()) audio.cheer(place === 1 ? 1 : 0.75);
  race.cars.forEach((q, i) => q && i !== race.me && dot(q.x, q.y, colourOf(race.grid[i]), watching() && i === filmed ? 15 : 9)); const now = performance.now();
  if (frames % 5 === 0) { race.rows = race.timing.rows(race.cars); race.tower.draw(race.rows, watching() ? filmed : -1, speakers, now); if (race.tick > 0) tellStory(now); if (!$('multi').hidden) dataScreen(race, race.rows, filmed); if (race.car) tyreCard(race.car, race, want, next); }
  if (!$('tele').hidden) { const i = watching() ? filmed : race.me, q = race.cars[i]; if (q) race.tele.draw(i, q, race.grid[i], race.rows.find((w) => w.i === i), 1 / 60); }
  if (frames % 6 || watching()) { if (watching() && now > noteT) $('flag').hidden = true; return; }
  const f = $('flag'); if (c.fin && !race.cheered) { race.cheered = true; audio.cheer(1); } if (c.fin) { f.hidden = false; f.textContent = race.first ? 'First lap done' : `Finished P${place}`; } else if (c.vx < 2 && race.tick > 300 && !lesson?.has('g') && !keys.has('g') && !c.pit) { f.hidden = false; f.textContent = 'Stuck? Hold R'; } else if (now > noteT) f.hidden = true;
}
function drawRivals(dt, f) {
  let near = []; mist = 0; camera.updateMatrixWorld(); side.setFromMatrixColumn(camera.matrixWorld, 0); const E = camera.position, tv = watching(), wet = wetness(race.rules, race.tick, T), stops = [], small = phone();
  race.cars.forEach((c, i) => {
    const o = others[i]; if (c?.pit) { const m = metres(c), b = boxAt(c.box); if (c.pit === 2 || (c.pit === 1 && b - m < 130) || (c.pit === 3 && m - b < 45)) { const k = ((Math.round(b / T.ds) % T.N) + T.N) % T.N, p = at(k, PIT.box), off = b - Math.round(b / T.ds) * T.ds; stops.push({ team: TEAMS[race.grid[i].team], x: p.x + T.tx[k] * off, y: p.y, z: p.z + T.ty[k] * off, turn: -Math.atan2(T.ty[k], T.tx[k]), busy: c.pit === 2 && c.pitT > 8, d: (p.x - E.x) ** 2 + (p.z - E.z) ** 2 }); } }
    if (!o) { if (c && i === race.me) { if (race.shownTyre !== c.tyre) me3.setTyre(TYRES[(race.shownTyre = c.tyre)].color); if (c.pit === 2) me3.group.position.y += 0.07; } return; }
    o.car.group.visible = !!c; if (!c) { o.tag.hidden = true; return; } if (o.tyre !== c.tyre) o.car.setTyre((o.tyre = c.tyre));
    const p = race.at(i, f); pose(o.car.group, p.x, p.y, p.hx, p.hy, c, c.s - ((1 - f) * c.vx) / TICK); if (c.pit === 2 && c.pitT > 8) o.car.group.position.y += 0.07; o.car.update(dt, c.vx, c.steer, -c.pedal, c.boosting || (wet > 0.1 && frames % 16 < 8), E, tv ? 70 : 48);
    const dx = p.x - E.x, dz = p.y - E.z, d = Math.hypot(dx, dz) || 1; tagV.set(p.x, 1.75 + o.car.group.position.y, p.y).project(camera);
    const show = tagV.z < 1 && d > 4 && d < (tv ? 120 : small ? 45 : 75) && tagV.x > -1.05 && tagV.x < ($('multi').hidden ? 1.05 : 0.34) && !c.pit && !(tv && (i === filmed && tvOut.kind === 'onboard')); o.tag.hidden = !show; if (show) { o.tag.style.transform = `translate(-50%,-100%) translate(${((tagV.x + 1) / 2) * innerWidth}px,${((1 - tagV.y) / 2) * innerHeight}px)`; o.tag.style.opacity = Math.min(1, ((tv ? 130 : 85) - d) / 40); }
    if (wet > 0.05 && c.vx > 28 && d < 140 && Math.random() < 0.55) for (const s of [-0.8, 0.8]) parts.emit(p.x - p.hx * 2.2 - p.hy * s, o.car.group.position.y + 0.3, p.y - p.hy * 2.2 + p.hx * s, p.hx * c.vx * 0.45, 1.6 + Math.random() * 2.2, p.hy * c.vx * 0.45, 0.7, 4.5, 0.75, [0.62, 0.65, 0.7], 0.13 * Math.min(1, wet * 2));
    if (d > 260 || (tv && i === filmed && tvOut.kind === 'onboard')) return; const v = Math.abs(c.vx), g = (o.gear = gearFor(v, o.gear)), rx = (c.hx * c.vx - c.hy * c.vy) - ear.x, rz = (c.hy * c.vx + c.hx * c.vy) - ear.z;
    if (wet > 0.05) mist += (wet * Math.min(1, v / 65)) / (1 + (d / 9) ** 1.6);
    near.push({ id: i, rpm: v < 4 ? 0.12 + 0.6 * Math.max(0, c.pedal) : revsFor(v, g, c.pedal), pedal: Math.max(0, c.pedal), dist: d, pan: (dx * side.x + dz * side.z) / d, toward: -(rx * dx + rz * dz) / d });
  });
  audio.rivals(near.sort((a, b) => a.dist - b.dist).slice(0, 5), true); crews.show(stops.sort((a, b) => a.d - b.d).filter((q) => q.d < 260 ** 2).slice(0, 3)); const L = race.cars[race.rows[0].i]; flagMan.update(!!L && L.lap >= race.laps - 1 && (L.fin || L.dist > T.length * 0.8), performance.now());
}
// ---------- the world you hear ----------
let mist = 0; // water thrown up by the cars around us
const heard = new Map(), partyT = [[0.1, 0.45], [3.4, 0.6], [6.0, 1], [11.8, 0.85], [CEREMONY.cut, 0.7], [CEREMONY.lift, 1], [CEREMONY.lift + 2.6, 0.85]]; let partyAt = 0;
function surround(c, dt) {
  const live = mode === 'drive' || mode === 'count' || mode === 'race', party = mode === 'podium' && !!show, tv = watching() && tvOut.kind !== 'onboard'; if (!live && !party) { heard.clear(); return audio.world(null, dt); }
  camera.updateMatrixWorld(); side.setFromMatrixColumn(camera.matrixWorld, 0); const p = world.hearCrowd(camera.position, side), wet = picture.wet || 0, v = Math.abs(mode === 'count' || party ? 0 : c.vx);
  if (party) { const was = partyAt; partyAt = show.t; for (const [t, k] of partyT) if (was < t && partyAt >= t) { audio.cheer(k); if (t === CEREMONY.lift) audio.pit('cannon', 0.55); } } else partyAt = 0;
  const last = race && race.rows?.[0] && race.cars[race.rows[0].i]?.lap >= race.laps - 1;
  audio.world({ near: party ? 1 : p.near, pan: party ? p.pan * 0.4 : p.pan, base: party ? 0.5 : race ? (last ? 0.42 : 0.26) : 0.12, rain: wet, wash: (tv ? 0 : wet * Math.min(1, v / 60) * 0.55) + (race && live ? mist : 0), v: tv ? 0 : v, inside: inSeat, party: party ? 1 : 0 }, dt);
  if (race && live) race.cars.forEach((q, i) => { // pit stops: up on the jacks, four guns, new tyres, four guns, down
    if (!q || q.pit !== 2) return void heard.delete(i); let h = heard.get(i), mine = i === race.me && !watching(); if (!h) heard.set(i, (h = { all: q.pitT, done: 0 })); const e = 1 - (q.pitT - 8) / Math.max(1, h.all - 8);
    const d = Math.hypot(q.x - camera.position.x, q.y - camera.position.z), vol = mine ? 1 : 1 / (1 + (d / 9) ** 1.5), at = d > 1.5 ? ((q.x - camera.position.x) * side.x + (q.y - camera.position.z) * side.z) / d : 0; if (vol < 0.03) return;
    while (h.done < STOP.length && e >= STOP[h.done][0]) { const [, what, k, off] = STOP[h.done++]; audio.pit(what, k * vol * 1.7, mine ? off : at + off * 0.2); }
  });
}
// When each noise comes, as a share of the stop; what; how loud; left or right
const STOP = [[0, 'jackUp', 0.55, 0], [0.03, 'gunOff', 0.5, -0.6], [0.05, 'gunOff', 0.42, 0.55], [0.08, 'gunOff', 0.36, 0.7], [0.1, 'gunOff', 0.32, -0.75], [0.4, 'thump', 0.5, -0.5], [0.45, 'thump', 0.42, 0.55], [0.5, 'gunOn', 0.52, -0.6], [0.53, 'gunOn', 0.44, 0.55], [0.57, 'gunOn', 0.36, 0.7], [0.61, 'gunOn', 0.32, -0.75], [0.985, 'jackDown', 0.8, 0]];

const ear = { x: 0, z: 0 }; // how fast the listener is moving

// ---------- loop ----------
// Height of the road `s` metres round the lap (only Suzuka's bridge is not flat)
const height = (s) => { const q = (((s / T.ds) % T.N) + T.N) % T.N, i = Math.floor(q), f = q - i; return T.z[i] * (1 - f) + T.z[(i + 1) % T.N] * f; };
function pose(o, x, y, hx, hy, c, s = 0) { const h = height(s); o.position.set(x, h, y); o.rotation.order = 'YZX'; o.rotation.y = -Math.atan2(hy, hx); o.rotation.z = Math.atan((height(s + 2) - height(s - 2)) / 4) * (c ? Math.sign(hx * T.tx[c.idx] + hy * T.ty[c.idx]) : 1); if (c) { o.position.y = h + (c.off && c.vx > 4 ? Math.sin(performance.now() * 0.07) * 0.025 : 0); } }
let prevV = 0, gFwd = 0, camPos = null, camDir = new THREE.Vector3(), last = performance.now(), slowFrames = 0, took = 0, trial = null, hold = 0, frames = 0, shot = 0, shotT = 0, fovS = 62;
const filmPos = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), look = new THREE.Vector3();
function tick() {
  prev = snap(sim);
  let a;
  if (drv) a = drv(sim); else a = readInput();
  if (mode === 'drive' && !cool && run) { const o = run.n * 3; if (o + 3 > run.bytes.length) { sim.valid = false; sim.done = true; } else { run.bytes[o] = a[0] & 255; run.bytes[o + 1] = a[1] & 255; run.bytes[o + 2] = a[2]; run.n++; } }
  step(sim, a[0], a[1], a[2]); if (sim.hit > 0.6 && mode === 'drive') impact(sim, sim.hit, true);
  if (sim.done) { if (mode === 'drive' && run && !cool) finish(); else { sim = { ...sim, done: false, startT: -1, dist: sim.dist - T.length * 2 }; } }
  else if (mode === 'drive' && run?.challenge && !cool && sim.startT >= 0 && !sim.valid) finish();
  else if (cool || mode === 'menu') { if (sim.vx < 3 && sim.tick % 240 === 239) demo(); }
}
function frame(now) {
  requestAnimationFrame(frame); requestAnimationFrame(() => (window.TP_SHOWN = performance.now()));
  if (mode === 'menu' && now - last < 30) return; // the menu's background needs no more than 30 pictures a second
  gap = now - last; const dt = Math.min(0.1, gap / 1000); last = now;
  if (mode === 'garage') { audio.update({ live: false, v: 0, pedal: 0 }); audio.world(null, dt); return garage.draw(dt, now, picture); }
  if (mode === 'count') { const n = Math.ceil((countEnd - now) / 1000); world.setLights(n > 0 ? (4 - n) + 2 : 0); if (n !== shownCount) { shownCount = n; $('count').hidden = n <= 0; $('count').textContent = n; if (n <= 0) audio.cheer(0.7); audio.beep(n > 0 ? 440 : 880, n > 0 ? 0.16 : 0.45); } if (n <= 0) { mode = 'drive'; acc = 0; } }
  if (mode === 'drive' || mode === 'menu') { acc += dt; let k = 0; while (acc >= 1 / TICK && k++ < 8) { acc -= 1 / TICK; tick(); } if (k >= 8) acc = 0; }
  if (race) {
    const left = -race.clock(now) / TICK, n = Math.ceil(left); if (n !== shownCount) { shownCount = n; world.setLights(n > 0 && n <= 5 ? 6 - n : 0); $('count').hidden = n <= 0; $('count').textContent = n > 3 ? 'Get ready' : n; $('count').classList.toggle('words', n > 3); if (n === 0) audio.cheer(1); if (n >= 0 && n <= 3) audio.beep(n > 0 ? 440 : 880, n > 0 ? 0.16 : 0.45); }
    race.advance(now, raceInput, (i, v) => impact(race.cars[i], v, i === race.me)); race.settle(dt); if (watching()) { if (tvKind === 'tv') director.pick(now, race, race.rows); if (!race.cars[director.car]) director.car = race.rows[0].i; filmed = director.car; } const who = watching() ? filmed : race.me; sim = race.cars[who] || sim; prev = race.prev[who] || prev;
    if (!net && race.tick > 60) { const S = race.story, me1 = race.car, done = me1 ? me1.fin : race.rows.slice(0, 3).every((q) => race.cars[q.i].fin); if (done && !S.over) S.over = now + (me1 ? 4200 : 9000); if (S.over && now > S.over) race.first ? firstOver() : soloOver(); }
  }
  const f = race ? Math.max(0, Math.min(1, race.clock(now) - race.tick)) : mode === 'count' || mode === 'pause' ? 1 : acc * TICK, L = (a, b) => a + (b - a) * f;
  const at0 = race && race.cars[watching() ? filmed : race.me] ? race.at(watching() ? filmed : race.me, f) : null, x = at0 ? at0.x : L(prev.x, sim.x), y = at0 ? at0.y : L(prev.y, sim.y), hx = at0 ? at0.hx : L(prev.hx, sim.hx), hy = at0 ? at0.hy : L(prev.hy, sim.hy);
  const along = sim.s - ((1 - f) * sim.vx) / TICK, up = height(along);
  pose(me3.group, x, y, hx, hy, sim, along); me3.update(dt, mode === 'count' ? 0 : sim.vx, sim.steer, -sim.pedal, sim.boosting);
  if (ghost && !cool && mode !== 'menu') {
    const i = Math.min(sim.tick, ghost.x.length - 2), j = i + 1, h = mode === 'drive' && sim.tick > 0 ? f : 0, i0 = Math.max(0, i - 1), G = (a) => a[i0] + (a[Math.max(0, j - 1)] - a[i0]) * h;
    pose(ghost3.group, G(ghost.x), G(ghost.y), G(ghost.hx), G(ghost.hy), null, G(ghost.dist)); ghost3.update(dt, ghost.v[i], ghost.st[i], 0, false);
    const d = ghost3.group.position.distanceTo(me3.group.position); ghost3.group.visible = d > 3.2 && sim.tick < ghost.x.length;
  } else ghost3.group.visible = false;

  // camera
  const cockpit = mode !== 'menu' && mode !== 'podium' && cam === 'seat' && !watching(); if (inSeat !== cockpit) { inSeat = cockpit; me3.inside(inSeat); picture.seat = inSeat ? pit.scene : null; pit.reset(); blur.cut(); document.body.classList.toggle('seat', inSeat); }
  const v = sim.vx, dirx = hx, diry = hy; let fov = 62;
  ear.x = hx * sim.vx - hy * sim.vy; ear.z = hy * sim.vx + hx * sim.vy; if (watching()) me3.group.visible = false;
  if (mode === 'podium' && show) {
    const c = show.update(dt); if (c.cut) blur.cut(); me3.group.visible = false; camera.position.copy(c.pos); camera.up.set(0, 1, 0); camera.lookAt(c.look); fov = fovS = c.fov; camera.up.set(0, 1, 0);
    if (show.done) { const then = show.then; show.end(); me3.group.visible = true; then(); return; }
  } else if (watching()) {
    const c = race.cars[filmed], kind = tvKind === 'tv' ? director.kind : tvKind; filmPos.set(x, up, y); aim(kind, { pos: filmPos, hx, hy, c, i: filmed }, tvMem, dt, tvOut); tvOut.kind = kind; if (tvOut.cut) blur.cut(); if (kind !== 'onboard') ear.x = ear.z = 0; placeCam(camera, tvOut); fov = fovS = tvOut.fov;
    if (!$('multi').hidden) camera.setViewOffset(innerWidth, innerHeight, innerWidth * 0.15, 0, innerWidth, innerHeight);
  } else if (mode === 'menu') {
    shotT -= dt; if (shotT <= 0) { blur.cut(); shot = (shot + 1) % 3; shotT = 9; camPos = null; }
    if (shot === 0) { A.set(x + dirx * 7 - diry * 3.4, 1.0, y + diry * 7 + dirx * 3.4); look.set(x, 0.5, y); fov = 44; camera.position.copy(A); }
    else if (shot === 1) { if (!camPos) { const i = sim.idx + 110; camPos = at(i, -(T.wl[((i % T.N) + T.N) % T.N] - 2), 2.6); } camera.position.copy(camPos); look.set(x, 0.6, y); fov = Math.max(9, 62 - camPos.distanceTo(look) * 0.24); }
    else { A.set(x - dirx * 9 + diry * 5, 3.4, y - diry * 9 - dirx * 5); camera.position.copy(A); look.set(x + dirx * 6, 0.6, y + diry * 6); fov = 55; }
    camera.lookAt(look);
  } else if (inSeat) {
    const still = mode !== 'drive' && mode !== 'race'; if (dt > 0) gFwd += ((still ? 0 : Math.max(-60, Math.min(30, (v - prevV) / dt))) - gFwd) * Math.min(1, dt * 8); prevV = v;
    pit.root.position.copy(me3.group.position); pit.root.rotation.copy(me3.group.rotation);
    pit.update(dt, now, still ? { ...sim, vx: 0 } : sim, { side: still ? 0 : v * sim.r, fwd: gFwd }, wheelInfo);
    const h = pit.head; camera.position.set(EYE.x + h.y + 0, EYE.y + h.jy - Math.abs(h.y) * 0.15, EYE.z + h.x + h.jx * 0.5).applyMatrix4(pit.root.matrixWorld);
    look.set(EYE.x + 10, EYE.y - 0.95 + h.y * 9, EYE.z + h.yaw * 10).applyMatrix4(pit.root.matrixWorld); fov = 60 + v * 0.06; camera.lookAt(look); camera.rotateZ(-h.roll);
  } else if (cam === 'chase') {
    camDir.lerp(B.set(dirx, 0, diry), camPos ? 1 - Math.exp(-dt * 7) : 1).normalize(); camPos = camPos || new THREE.Vector3();
    const back = 5.6 + v * 0.013; camera.position.set(x - camDir.x * back, 1.95, y - camDir.z * back);
    look.set(x + camDir.x * 9, 0.75, y + camDir.z * 9); fov = 60 + v * 0.2; camera.lookAt(look);
  } else {
    const on = cam === 'roof'; camera.position.set(x - dirx * (on ? 0.45 : -0.95), on ? 1.22 : 0.93, y - diry * (on ? 0.45 : -0.95)); look.set(x + dirx * 20, on ? 0.5 : 0.75, y + diry * 20); fov = 74 + v * 0.1; camera.lookAt(look);
  }
  const free = watching() || mode === 'podium'; if (mode !== 'menu' && !inSeat && !free) { const sh = (v / 90) ** 3 * 0.006 + (sim.off ? 0.03 : 0); camera.position.y += Math.sin(now * 0.061) * sh; camera.position.x += Math.sin(now * 0.047) * sh; }
  if (!inSeat && !free && !(mode === 'menu' && shot === 1)) camera.position.y += up;
  if (shakeT > 0.01) { const k = shakeT * shakeT * 0.09; camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k; camera.rotateZ((Math.random() - 0.5) * k * 0.5); shakeT *= Math.exp(-dt * 4.5); }
  fovS += (fov - fovS) * (mode === 'menu' ? 1 : Math.min(1, dt * 5)); camera.fov = fovS; camera.updateProjectionMatrix();
  if (mode === 'podium' || (watching() && tvOut.kind !== 'onboard')) world.sun.target.position.copy(mode === 'podium' ? camera.position : filmPos).setY(0); else world.sun.target.position.set(x + dirx * 22, 0, y + diry * 22); steady(world.sun.target.position); world.sun.position.copy(world.sun.target.position).addScaledVector(world.sunDir, 200);
  if (frames % 15 === 0) world.cull(camera.position, 750);
  picture.wet = race ? wetness(race.rules, race.tick, T) : 0; world.weather(picture.wet, camera.position, dt); world.clouds.update(dt, picture.wet);
  if (mode !== 'count' && mode !== 'pause' && mode !== 'podium') {
    const wx = dirx * v, wz = diry * v, back = (o, s) => [x - dirx * o - diry * s, y - diry * o + dirx * s], R = Math.random;
    for (const s of [-0.8, 0.8]) {
      const [px, pz] = back(1.6, s);
      if (sim.off && v > 6) parts.emit(px, up + 0.15, pz, wx * 0.35 + (R() - 0.5) * 3, 1 + R() * 2, wz * 0.35 + (R() - 0.5) * 3, 0.5, 2.6, 0.9, [0.36, 0.3, 0.19], 0.3);
      else if (sim.slip > 0.2 && v > 14) parts.emit(px, up + 0.12, pz, wx * 0.4 + (R() - 0.5), 0.5 + R(), wz * 0.4 + (R() - 0.5), 0.4, 2.2, 0.8, [0.75, 0.75, 0.77], Math.min(0.3, (sim.slip - 0.2) * 1.4));
    }
    if (v > 74 && R() < 0.1) for (let i = 0; i < 6; i++) { const [px, pz] = back(1.9, (R() - 0.5) * 0.9); parts.emit(px, up + 0.06, pz, wx * (0.6 + R() * 0.25), 1 + R() * 2.6, wz * (0.6 + R() * 0.25), 0.035 + R() * 0.03, 0, 0.35 + R() * 0.3, [9, 4.2, 1.1], 1, 9); }
  }
  if (race) drawRivals(dt, f);
  parts.update(dt, innerHeight * quality * 0.9);
  world.guide.visible = guide && mode !== 'menu' && !cool && !watch && !free && !(race && sim.pit); world.guide.material.uniforms.v.value = v; world.guide.material.uniforms.car.value.set(x, y); world.guide.material.uniforms.dir.value.set(dirx, diry);
  secondCorner(sim); hud(sim); surround(sim, dt);
  if (inSeat) {
    camera.updateMatrixWorld(); seatCam.position.copy(camera.position); seatCam.quaternion.copy(camera.quaternion); seatCam.fov = camera.fov; seatCam.aspect = camera.aspect; pit.seeThrough(camera.aspect < 0.9); seatCam.updateProjectionMatrix();
    if (frames % 2 === 0 && world.sun.shadow.map) { // mirrors refresh every other frame, reusing the shadows already drawn
      A.set(-2.95, 0.98, 0).applyMatrix4(pit.root.matrixWorld); pit.rear.position.copy(A); pit.rear.lookAt(look.set(-40, 0.2, 0).applyMatrix4(pit.root.matrixWorld));
      renderer.shadowMap.autoUpdate = false; world.guide.visible = false; me3.group.visible = false; world.lite(true); renderer.setRenderTarget(pit.rt); renderer.render(scene, pit.rear); renderer.setRenderTarget(null); world.lite(false); me3.group.visible = true; world.guide.visible = guide && !cool && !watch && !(race && sim.pit); renderer.shadowMap.autoUpdate = true;
    }
  }
  const mv = watching() && !$('multi').hidden && race.cars[filmed]; // two extra on-board pictures: the car being filmed and its nearest rival
  if (mv) { const k = race.rows.findIndex((q) => q.i === filmed), r2 = race.rows[k > 0 ? k - 1 : 1]?.i ?? filmed, j = frames % 2, i = j ? r2 : filmed, c = race.cars[i], p = race.at(i, f); filmPos.set(p.x, height(c.s), p.y); renderer.shadowMap.autoUpdate = false; world.lite(true); insets[j].shoot(scene, 'onboard', { pos: filmPos, hx: p.hx, hy: p.hy, c, i }, dt * 2); world.lite(false); renderer.shadowMap.autoUpdate = true; const l = $(j ? 'mv2' : 'mv1').firstElementChild, t = `P${race.rows.findIndex((q) => q.i === i) + 1} ${race.grid[i].name}`; if (l.textContent !== t) l.textContent = t; }
  picture.render(dt, (now % 1000) / 1000);
  if (mv) { insets[0].show($('mv1').getBoundingClientRect()); insets[1].show($('mv2').getBoundingClientRect()); }
  // Drop resolution on slow machines, but take it back if that did not help (battery saver caps the speed whatever we draw)
  if (gap > 500) return; // the tab was hidden or the computer slept: says nothing about speed
  frames++; took += dt; if (dt > 0.024) slowFrames++; const size = quality;
  if (frames % 120 === 0 && mode !== 'menu' && document.visibilityState === 'visible') {
    const avg = took / 120;
    if (trial && avg > trial.avg * 0.93) { quality = trial.quality; hold = frames + 1800; trial = null; resize(); }
    else if (slowFrames > 15 && light.bounce > 0 && frames > 240) light.bounce = 0; // the bounced light goes before the sharpness does
    else if (slowFrames > 15 && quality > least && frames > hold) { trial = { avg, quality }; lift = quality * 0.93; quality = Math.max(least, quality * 0.82); resize(); }
    else if (slowFrames > 40 && !picture.lite && quality <= least) picture.setLite(true);
    else { trial = null; if (slowFrames < 3 && frames % 600 === 0 && quality < lift) { quality = Math.min(lift, quality * 1.12); resize(); } }
  }
  if (quality !== size) picture.render(0, 0); // a new size blanks the screen, so draw again at once
  if (frames % 120 === 0) { slowFrames = 0; took = 0; }
}
demo(); await refresh();
// The game is up. A newcomer who has not tapped anything keeps the simple start screen, now with the circuit moving behind it; everyone else goes on
function enter() {
  const p = window.TP_PICK, own = $('load').classList.contains('auto'); if (!p && !own && window.TP_NEW) { $('load').classList.add('up'); $('loadMsg').textContent = `Six real circuits. 22 cars. ${isTouch ? 'Hold the phone sideways for the best view.' : 'Nothing to install.'}`; return; }
  $('load').remove(); $('menu').hidden = false; if (raceCode() && me) openRoom(raceCode()); else if (sessionStorage.setup) { delete sessionStorage.setup; openSetup(); } else if (p === 'race') quickRace();
}
// The graphics card prepares its programs side by side while the start screen is still up. Otherwise the first picture would freeze the page
async function warmUp() {
  const all = [me3.group, ghost3.group], was = all.map((g) => g.visible); all.forEach((g) => (g.visible = true)); renderer.setRenderTarget(picture.raw);
  const jobs = [renderer.compileAsync(scene, camera), renderer.compileAsync(pit.scene, seatCam)]; renderer.setRenderTarget(null); all.forEach((g, i) => (g.visible = was[i])); await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 6000))]).catch(() => {});
}
if (!new URLSearchParams(location.search).has('cold')) await warmUp();
window.TP_GO = enter; reached('ready'); waited(performance.now()); enter();
loadDriver().then(() => { pit.wear(); return renderer.compileAsync(pit.scene, seatCam); }).catch(() => {}); // your own hands
crews.prepare(breathe).then(() => light.compile()).then(() => world.clouds.compile()).then(breathe).then(() => world.greyDay()).then(breathe).then(() => flagMan.make()).then(() => sharpen(photos, breathe, small3d)); // what can wait until now
window.__tp = { scene, made, world, light, get show() { return show; }, soloRace, follow, setView, setMulti, get director() { return director; }, get garage() { return garage; }, fleet, skip(n) { for (let k = 0; k < n && race; k++) race.t0 -= 1000 / TICK * 11, race.advance(performance.now(), raceInput, () => {}); }, get pit() { return pit; }, camera, audio, get race() { return race; }, get room() { return room; }, get voice() { return voice; }, get speakers() { return speakers; }, renderer, picture, get sim() { return sim; }, get mode() { return mode; }, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, quality }) };
requestAnimationFrame(frame); requestAnimationFrame(() => (window.TP_SHOWN = performance.now()));

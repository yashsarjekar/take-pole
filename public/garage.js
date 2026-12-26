// "My driver and car": change how you and your car look, with a live 3D preview.
import * as THREE from 'three';
import { SKINS, HAIR, HAIRC, OWN_HAIR, OWN_HAIRC, BEARD, HELMET, PAINT, FINISH, cleanAvatar, cleanCar } from '/shared/look.js';
import { TEAMS, BRANDS } from './brands.js';
import { buildCar, copyShade } from './car.js';
import { buildPerson, POSES, blend } from './people.js';
import { dressing } from './fleet.js';
import { badgeOf } from './ceremony.js';
import { pickFace, faceSrc } from './face.js';
import { headFrom } from './head.js';

const $ = (id) => document.getElementById(id), hex = (c) => '#' + c.toString(16).padStart(6, '0'), num = (s) => parseInt(s.slice(1), 16);
const HEAD = new THREE.Vector3(), SWATCH = [0x5a0c9e, 0x7a1228, 0xc4106f, 0xd5231c, 0xf26a14, 0xffc61a, 0x347a18, 0x0b6b5a, 0x1f7fc4, 0x14245c, 0x6b3f22, 0x14161a, 0x7b828a, 0xf5f1e8];
export function makeGarage(renderer, env, model, discard) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 0.1, 60); scene.environment = env; scene.environmentIntensity = 0.55; scene.background = new THREE.Color(0x11151d); scene.fog = new THREE.Fog(0x11151d, 9, 24);
  const floorC = document.createElement('canvas'); floorC.width = floorC.height = 512; { const g = floorC.getContext('2d'), r = g.createRadialGradient(256, 256, 20, 256, 256, 256); r.addColorStop(0, '#6f7580'); r.addColorStop(0.55, '#343a45'); r.addColorStop(1, '#11151d'); g.fillStyle = r; g.fillRect(0, 0, 512, 512); } const ft = new THREE.CanvasTexture(floorC); ft.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(13, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.42, metalness: 0.1, fog: false })); floor.receiveShadow = true; scene.add(floor);
  const key = new THREE.SpotLight(0xfff1df, 260, 30, 0.7, 0.6); key.position.set(4, 8, 5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; const rim = new THREE.SpotLight(0x9fc2ff, 80, 30, 0.8, 0.8); rim.position.set(-6, 5, -5); scene.add(key, key.target, rim, rim.target);
  const table = new THREE.Group(); scene.add(table); let car, man, tab = 'driver', spin = 0.6, drag = null, look, draft, timer, wave = 0, zoom = 0, close = 0, near = 0, turn = 0; const at = new THREE.Vector3(), to = new THREE.Vector3();
  const entry = () => ({ team: draft.team, car: draft.own ? draft.car : null, avatar: draft.avatar, box: draft.team * 2 });
  function rebuild(what) {
    if (what !== 'car') { if (man) { scene.remove(man.group); man.dispose(); } man = buildPerson(draft.avatar, { helmet: tab === 'driver' && draft.lid, badge: badgeOf(entry()), face: draft.face }); man.group.position.set(0.4, 0, 2.15); man.group.rotation.y = -Math.PI / 2 + 0.25; scene.add(man.group); }
    if (what !== 'man') { if (car) { table.remove(car.group); discard(car.group); } car = buildCar({ team: dressing(entry()), detail: 0.8 }); table.add(car.group); copyShade(model(), car.group); }
  }
  const later = (what) => { clearTimeout(timer); timer = setTimeout(() => { rebuild(what); form(); }, 60); };
  // ---- the form ----
  const field = (title, ...kids) => { const f = document.createElement('fieldset'), l = document.createElement('legend'); l.textContent = title; f.append(l, ...kids); return f; };
  const choice = (name, items, now, set) => items.map(([v, text, col]) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name: 'g-' + name, checked: v === now }); i.onchange = () => set(v); l.append(i); if (col != null) { const s = document.createElement('i'); s.className = 'sw'; s.style.background = hex(col); l.append(s); l.classList.add('dot'); l.title = text; i.setAttribute('aria-label', text); } else l.append(text); return l; });
  const colour = (label, now, set) => { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'color', value: hex(now) }); l.className = 'pick'; i.oninput = () => set(num(i.value)); i.onchange = () => { set(num(i.value)); form(); }; l.append(i, label); return l; };
  const quick = (set) => SWATCH.map((c) => { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'chip' }); b.style.background = hex(c); b.setAttribute('aria-label', 'Use colour ' + hex(c)); b.onclick = () => set(c); return b; });
  let part = { helmet: 0, suit: 0, car: 0 };
  const colours = (id, names, list, redo) => { const f = field(id === 'car' ? 'Colours' : id === 'suit' ? 'Suit colours' : 'Helmet colours'); f.append(...names.map((n, i) => { const c = colour(n, list[i], (v) => { list[i] = v; part[id] = i; later(redo); }); c.classList.toggle('sel', part[id] === i); c.addEventListener('pointerdown', () => { part[id] = i; f.querySelectorAll('.pick').forEach((q, j) => q.classList.toggle('sel', j === i)); }); return c; })); const row = document.createElement('div'); row.className = 'chips'; row.append(...quick((c) => { list[part[id]] = c; later(redo); })); f.append(row); return f; };
  const photo = () => { const btn = (t, f) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: t }); b.onclick = f; return b; }, f = field('Face from your photo'); if (draft.face) f.append(Object.assign(document.createElement('img'), { src: faceSrc(draft.face), alt: 'Your driver\'s face', className: 'mug' }));
    f.append(btn(draft.face ? 'Change photo' : 'Add my photo', async () => { const r = await pickFace(); if (!r) return; draft.face = r.data; draft.avatar.skin = r.skin; if (r.style) { draft.avatar.hair = OWN_HAIR; draft.avatar.hairC = OWN_HAIRC; } else if (r.hairC != null) draft.avatar.hairC = r.hairC; else draft.avatar.hair = 6; close = 12; draft.lid = false; rebuild('man'); form(); })); if (draft.face) f.append(btn('Remove', () => { draft.face = null; if (draft.avatar.hair === OWN_HAIR) draft.avatar.hair = 0; if (draft.avatar.hairC === OWN_HAIRC) draft.avatar.hairC = 0; rebuild('man'); form(); })); return f; };
  let hairOf = null, hairIs = null; // whose hairstyle was looked up, and its colour if their picture has one
  const ownHair = () => { if (hairOf !== draft.face) { const f = (hairOf = draft.face); hairIs = null; if (f) headFrom(faceSrc(f)).then((h) => { if (hairOf === f && h?.hair) { hairIs = h.hair.colour; form(); } }).catch(() => {}); } return hairIs; };
  function form() {
    const mineC = ownHair();
    const a = draft.avatar, c = draft.car, box = $('garForm'), top = box.scrollTop; for (const b of $('garTabs').children) b.setAttribute('aria-selected', b.dataset.g === tab);
    if (tab === 'driver') { const code = Object.assign(document.createElement('input'), { type: 'text', maxLength: 3, value: a.code, spellcheck: false }); code.setAttribute('aria-label', 'Three-letter code'); code.className = 'code'; code.oninput = () => { code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.value.length === 3) a.code = code.value; };
      const set = (k) => (v) => { a[k] = v; if (k !== 'helmet') draft.lid = false; else draft.lid = true; close = /skin|hair|beard/.test(k) ? 6 : 0; later('man'); };
      box.replaceChildren(field('Code on the timing screen', code), photo(), field('Skin', ...choice('skin', SKINS.map((v, i) => [i, 'Skin tone ' + (i + 1), v]), a.skin, set('skin'))), field('Hair', ...choice('hair', [...(mineC != null ? [[OWN_HAIR, 'Like my photo']] : []), ...HAIR.map((n, i) => [i, n])], a.hair, set('hair'))), field('Hair colour', ...choice('hairC', [...(mineC != null ? [[OWN_HAIRC, 'Colour in my photo', mineC]] : []), ...HAIRC.map((v, i) => [i, 'Hair colour ' + (i + 1), v])], a.hairC, set('hairC'))), field('Beard', ...choice('beard', BEARD.map((n, i) => [i, n]), a.beard, set('beard'))), field('Helmet', ...choice('helmet', HELMET.map((n, i) => [i, n]), a.helmet, set('helmet'))), colours('helmet', ['Main', 'Second', 'Line'], a.helmetC, 'man'), colours('suit', ['Main', 'Second'], a.suit, 'man'), field('Show', ...choice('lid', [[false, 'Face'], [true, 'Helmet']], draft.lid, (v) => { draft.lid = v; later('man'); }))); }
    else { const n = Object.assign(document.createElement('input'), { type: 'number', min: 1, max: 99, value: c.num }); n.setAttribute('aria-label', 'Car number'); n.className = 'code'; n.oninput = () => { const v = Math.round(+n.value); if (v >= 1 && v <= 99) { c.num = v; clearTimeout(timer); timer = setTimeout(() => rebuild('car'), 300); } };
      const which = field('Car', ...choice('own', [[true, 'My own design'], [false, 'Team colours']], draft.own, (v) => { draft.own = v; later('car'); })), set = (k) => (v) => { c[k] = v; later('car'); };
      box.replaceChildren(which, ...(draft.own ? [colours('car', ['Body', 'Second', 'Line'], c.trio, 'car'), field('Paint', ...choice('paint', PAINT.map((t, i) => [i, t]), c.paint, set('paint'))), field('Finish', ...choice('finish', FINISH.map((t, i) => [i, t]), c.finish, set('finish'))), field('Wheel colour', colour('Rims', c.rim, set('rim'))), field('Number', n), field('Sponsors', ...choice('brand', TEAMS.map((t, i) => [i, BRANDS[t.id].name]), c.brand, set('brand')))] : [field('Team', ...choice('team', TEAMS.map((t, i) => [i, BRANDS[t.id].name]), draft.team, (v) => { draft.team = v; later('car'); }))])); }
    box.scrollTop = top;
  }
  for (const b of $('garTabs').children) b.onclick = () => { tab = b.dataset.g; draft.lid = false; rebuild('man'); form(); };
  const v = $('garView'); v.onpointerdown = (e) => { drag = e.clientX; v.setPointerCapture(e.pointerId); }; v.onpointermove = (e) => { if (drag == null) return; const d = (e.clientX - drag) * 0.008; if (tab === 'driver') { turn += d; if (close > 0) close = Math.max(close, 5); } else spin += d; drag = e.clientX; }; v.onpointerup = v.onpointercancel = () => (drag = null);
  return {
    // now: { avatar, car, team, name }. save gets the finished design.
    open(now, save, close) { look = now; draft = { avatar: cleanAvatar(structuredClone(now.avatar), now.name), car: cleanCar(structuredClone(now.car)) || cleanCar({ trio: TEAMS[now.team].trio, brand: now.team }), own: !!now.car || !now.saved, team: now.team, lid: false, face: now.face || null }; rebuild(); form(); $('garage').hidden = false; $('garMsg').textContent = now.guest ? 'Without an account this is kept on this device only. Log in to use it in races with friends.' : ''; $('garSave').onclick = () => save({ avatar: draft.avatar, car: draft.own ? draft.car : null, team: draft.team, face: draft.face }); $('garShut').onclick = close; },
    close() { $('garage').hidden = true; clearTimeout(timer); },
    draw(dt, now, picture) {
      if (drag == null) { spin += dt * 0.12; close -= dt; if (close <= 0) turn *= Math.exp(-dt * 1.5); } wave += dt; near += ((tab === 'driver' && close > 0 && !draft.lid ? 1 : 0) - near) * Math.min(1, dt * 4); table.rotation.y = spin; const w = innerWidth, h = innerHeight, wide = w > 900; zoom += ((tab === 'driver' ? 1 : 0) - zoom) * Math.min(1, dt * 4);
      cam.aspect = w / h; at.set(0.6 - 0.2 * zoom, 1.5 + 0.12 * zoom, 8.6 - 3.0 * zoom); to.set(0.25 + 0.15 * zoom, 0.6 + 0.38 * zoom, 0.3 + 1.7 * zoom); if (w / h < 1.2) at.z += 3.4 - 1.6 * zoom; at.lerp(HEAD.set(0.5, 1.74, w / h < 1.2 ? 4.3 : 3.55), near); to.lerp(HEAD.set(0.42, 1.68, 2.15), near); cam.position.copy(at); cam.lookAt(to); if (wide) cam.setViewOffset(w, h, w * 0.15, 0, w, h); else cam.setViewOffset(w, h, 0, h * 0.2, w, h); cam.updateProjectionMatrix();
      if (man) { const b = Math.sin(wave * 1.6) * 0.02; man.pose(blend(POSES.stand, wave % 9 > 6.6 && near < 0.3 ? POSES.fist : POSES.stand, 1), 1 - Math.exp(-dt * 6)); man.spine.rotation.x = b; man.neck.rotation.y = Math.sin(wave * 0.7) * 0.25 * (1 - near * 0.7); man.group.rotation.y = -Math.PI / 2 + 0.25 + turn; }
      if (car) car.update(dt, 0, Math.sin(now * 0.0006) * 0.5, 0, false); picture.still(scene, cam, (now % 1000) / 1000);
    },
  };
}

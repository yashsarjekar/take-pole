// The player's own face: choosing a photo, and the older flat face pictures. Measuring and modelling are in head.js.
// Everything happens in this browser; the photo itself is never sent anywhere.
import * as THREE from 'three';
import { SKINS, HAIRC } from '/shared/look.js';
const W = 240, H = 320, $ = (id) => document.getElementById(id);
export const faceSrc = (f) => (typeof f !== 'string' ? null : /^[0-9a-f]{24}$/.test(f) ? '/api/face/' + f : f.startsWith('data:image/jpeg;base64,') ? f : null);
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// Average colour of both cheeks
function cheeks(d) { const s = [0, 0, 0]; let n = 0; for (let y = 160; y < 186; y++) for (const x0 of [62, 154]) for (let x = x0; x < x0 + 24; x++) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) s[c] += d[i + c]; n++; } return s.map((v) => v / n); }
const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

const nearest = (list, c) => list.reduce((b, s, i) => { const d = rgb(s).reduce((t, v, k) => t + (v - c[k]) ** 2, 0); return d < b[1] ? [i, d] : b; }, [0, 1e9])[0];

// Drawn face → texture for the head: tinted towards the head's skin colour and faded out at the edge, so there is no visible border
const ready = new Map();
export function faceTexture(face, skin) {
  const src = faceSrc(face), key = src + skin; if (!src) return Promise.reject(new Error('no face')); if (ready.has(key)) return ready.get(key); if (ready.size > 30) { const k = ready.keys().next().value; ready.get(k).then((t) => t.dispose(), () => {}); ready.delete(k); }
  const p = (async () => { const img = new Image(); img.src = src; await img.decode(); if (img.naturalWidth !== W || img.naturalHeight !== H) throw new Error('size'); const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); const im = g.getImageData(0, 0, W, H), d = im.data, m = cheeks(d), s = rgb(skin), k = s.map((v, i) => clamp(v / Math.max(12, m[i]), 0.5, 2)), st = s[0] + s[1] + s[2] + 1, sr = s[0] / st, sg = s[1] / st;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = (y * W + x) * 4, r = Math.hypot((x / W - 0.5) / 0.43, (y / H - 0.52) / 0.485), e = clamp((r - 0.72) / 0.26, 0, 1), tint = 0.75 + 0.25 * e; for (let i = 0; i < 3; i++) d[q + i] *= 1 + (k[i] - 1) * tint; const n = d[q] + d[q + 1] + d[q + 2] + 1, off = Math.hypot(d[q] / n - sr, d[q + 1] / n - sg), bg = clamp((off - 0.035) / 0.05, 0, 1) * clamp((r - 0.5) / 0.15, 0, 1); d[q + 3] = 255 * (1 - e * e * (3 - 2 * e)) * (1 - bg); } // bg: whatever is behind the face, seen past the jaw
    g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })(); ready.set(key, p); p.catch(() => ready.delete(key)); return p;
}

// The window where the player picks a photo. Gives { data, skin, hairC, style } or null; style: their own hairstyle is in the data.
let open = null;
export function pickFace() {
  if (open) return open; const pic = $('facePic'), g = pic.getContext('2d'), out = $('faceOut').getContext('2d'), CW = pic.width, CH = pic.height; let cam = null, video = null, raf = 0, made = null, turn = 0;
  const say = (t = '', bad = false) => { $('faceErr').textContent = bad ? t : ''; $('faceSay').textContent = bad ? '' : t; };
  // Whole picture, as large as fits; mirrored while it is the live camera, as in a mirror
  const show = (src, w, h, spots) => { const k = (video ? Math.max : Math.min)(CW / w, CH / h), x = (CW - w * k) / 2, y = (CH - h * k) / 2; g.save(); g.fillStyle = '#181d27'; g.fillRect(0, 0, CW, CH); if (video) { g.translate(CW, 0); g.scale(-1, 1); } g.drawImage(src, x, y, w * k, h * k); g.restore(); if (spots) { g.fillStyle = 'rgba(255,178,26,.85)'; for (const p of spots) g.fillRect(x + p.x * w * k - 0.6, y + p.y * h * k - 0.6, 1.3, 1.3); } };
  const clear = () => { made = null; $('faceOk').disabled = true; out.clearRect(0, 0, 150, 200); }, stopCam = () => { cancelAnimationFrame(raf); cam?.getTracks().forEach((t) => t.stop()); cam = video = null; $('faceCam').textContent = 'Use the camera'; };
  const use = async (c) => { const mine = ++turn; clear(); show(c, c.width, c.height); say('Measuring your face. The first time takes a few seconds.'); await new Promise((r) => setTimeout(r, 60));
    try { const m = await (await import('./head.js')).measure(c); if (mine !== turn || !open) return; show(c, c.width, c.height, m.spots); out.drawImage(m.portrait, 0, 0, 150, 200); made = m; $('faceOk').disabled = false; say('Found 478 points on your face' + (m.style ? ', and your hairstyle.' : '. No hair found, so your driver gets a shaved head.') + (m.turned > 18 ? ' Your head is turned a little; a straight look gives a better likeness.' : '')); } catch (e) { if (mine === turn && open) say(e.message, true); } };
  open = new Promise((done) => {
    const end = (r) => { turn++; stopCam(); clear(); say(); $('face').hidden = true; g.clearRect(0, 0, CW, CH); $('faceIn').value = ''; removeEventListener('keydown', esc, true); open = null; done(r); }, esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(null); } };
    addEventListener('keydown', esc, true); say(); clear(); g.fillStyle = '#181d27'; g.fillRect(0, 0, CW, CH); $('faceCam').hidden = !navigator.mediaDevices?.getUserMedia; $('face').hidden = false; $('faceFile').focus();
    $('faceFile').onclick = () => $('faceIn').click();
    $('faceIn').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; let c; try { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(b.width, b.height)); c = canvas(Math.round(b.width * k), Math.round(b.height * k)); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close(); } catch { return say('This picture cannot be opened. Try a JPG or PNG photo.', true); } if (!open) return; stopCam(); use(c); };
    $('faceCam').onclick = async () => { say(); if (video) { if (!video.videoWidth) return; const c = canvas(video.videoWidth, video.videoHeight); c.getContext('2d').drawImage(video, 0, 0); stopCam(); return use(c); }
      try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } }, audio: false }); if (!open) return s.getTracks().forEach((t) => t.stop()); turn++; clear(); cam = s; const v = document.createElement('video'); v.playsInline = v.muted = true; v.srcObject = s; await v.play(); if (!cam) return; video = v; $('faceCam').textContent = 'Take the photo'; const loop = () => { if (!video) return; if (v.videoWidth) show(v, v.videoWidth, v.videoHeight); raf = requestAnimationFrame(loop); }; loop(); } catch { stopCam(); say('The camera is not available. Allow it in your browser, or choose a photo instead.', true); } };
    $('faceNo').onclick = () => end(null); $('faceOk').onclick = () => { if (made) end({ data: made.data, skin: nearest(SKINS, made.skin), hairC: made.hair ? nearest(HAIRC, made.hair) : null, style: made.style }); };
  });
  return open;
}

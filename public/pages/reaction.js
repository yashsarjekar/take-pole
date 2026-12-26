// Lights out: five lights a second apart, a random hold, then all off. The clock starts when the dark lights are really on the screen.
import { played } from '/count.js';
const $ = (id) => document.getElementById(id), box = $('test'), lights = [...box.querySelectorAll('i')], KEY = 'react', EARLY = 100;
let mode = 'idle', timer = 0, out = 0, last = null, times = []; try { times = JSON.parse(localStorage[KEY] || '[]').filter((n) => n >= EARLY && n < 5000).slice(-200); } catch { /* start empty */ }
let best = times.length ? Math.min(...times) : null;
const show = (cls, a, b) => { box.className = cls; $('say').textContent = a; $('sub').textContent = b; }, ms = (n) => (n == null ? '-' : Math.round(n) + ' ms');
function marks() { const five = times.slice(-5); $('last').textContent = ms(last); $('best').textContent = ms(best); $('avg').textContent = five.length === 5 ? ms(five.reduce((a, b) => a + b, 0) / 5) : `${5 - five.length} more to go`; $('share').hidden = best == null; }
const word = (n) => (n < 200 ? 'As quick as the front row.' : n < 250 ? 'Faster than most people.' : n < 300 ? 'A normal, solid start.' : 'You lost a place or two.');
function start() {
  mode = 'lights'; lights.forEach((l) => l.classList.remove('on')); show('', 'Wait for lights out', ' '); let n = 0; played('reaction');
  const next = () => { lights[n++].classList.add('on'); timer = n < 5 ? setTimeout(next, 1000) : setTimeout(go, 400 + Math.random() * 2600); }; timer = setTimeout(next, 700);
}
function go() { requestAnimationFrame(() => { lights.forEach((l) => l.classList.remove('on')); mode = 'out'; out = Infinity; requestAnimationFrame((t) => { out = t; show('', 'Go!', ' '); }); }); }
function press(at) {
  if (mode === 'idle') return start(); if (mode === 'rest') return;
  clearTimeout(timer); const t = mode === 'out' ? at - out : -1; mode = 'rest'; setTimeout(() => (mode = 'idle'), 450); // so a second tap does not start again by accident
  if (t < EARLY) { lights.forEach((l) => l.classList.remove('on')); return show('bad', 'Jump start', 'Too early. Tap to try again.'); }
  last = t; times.push(t); times = times.slice(-200); const record = best == null || t < best; if (record) best = t; try { localStorage[KEY] = JSON.stringify(times.map(Math.round)); } catch { /* not kept */ }
  show('done', Math.round(t) + ' ms', `${record && times.length > 1 ? 'Your best yet. ' : ''}${word(t)} Tap to go again.`); marks();
}
box.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); box.focus({ preventScroll: true, focusVisible: false }); press(e.timeStamp); });
addEventListener('keydown', (e) => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; const other = e.target.closest?.('a,button') && e.target !== box; if ((e.code === 'Space' || (e.code === 'Enter' && e.target === box)) && !other) { e.preventDefault(); press(e.timeStamp); } });
box.addEventListener('click', (e) => { if (e.detail === 0 && e.pointerType !== 'mouse' && e.isTrusted && mode === 'idle') press(e.timeStamp); }); // screen readers send only this
document.addEventListener('visibilitychange', () => { if (document.hidden && mode !== 'idle') { clearTimeout(timer); mode = 'idle'; lights.forEach((l) => l.classList.remove('on')); show('', 'Tap to start', 'or press the space bar'); } });
$('share').onclick = async () => { const text = `My lights-out reaction time is ${Math.round(best)} ms. Can you beat it?`, url = location.origin + location.pathname; try { if (navigator.share) await navigator.share({ text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); $('share').textContent = 'Copied'; setTimeout(() => ($('share').textContent = 'Share my time'), 2000); } } catch { /* closed the share window */ } };
if (matchMedia("(pointer: coarse)").matches) $("sub").textContent = " ";
marks();

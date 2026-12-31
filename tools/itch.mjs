// Makes the copy of the game for itch.io: npm run itch. It writes build/itch/ and build/take-pole-itch.zip and changes nothing in the game itself.
// itch.io keeps the files at an address of its own, so paths may not start with a slash, and everything the server decides is asked from HOME.
// Every change below must fit exactly once: if the game's code has moved on, this stops instead of making a broken copy.
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), HOME = (process.env.HOME_URL || 'https://takepole.tech').replace(/\/+$/, '');
const OUT = path.resolve(process.env.OUT || path.join(ROOT, 'build')), DIR = path.join(OUT, 'itch'), ZIP = path.join(OUT, 'take-pole-itch.zip');
const from = (...p) => path.join(ROOT, ...p), to = (...p) => path.join(DIR, ...p);
const once = (name, text, pairs) => { for (const [a, b] of pairs) { const n = text.split(a).length - 1; if (n !== 1) throw new Error(`${name}: expected once, found ${n} times: ${String(a).slice(0, 80)}`); text = text.replace(a, () => b); } return text; };

const EDITS = {
  'main.js': [
    ["fetch('/api/' + path", `fetch('${HOME}/api/' + path`], ["fetch('/models/drivers.json')", "fetch('models/drivers.json')"],
    ["local = /^(localhost|127\\.|\\[::1\\])/.test(location.host), base = local ? state.nearby?.[0] : location.origin", `local = false, base = '${HOME}'`], // friends get a link to the site, where they can join at once
    ['function homeScreen() {', "function homeScreen() {\n  if (mode === 'menu' && !$('dlg').open) return void ask('Play in full screen', [['p', 'The game cannot fill the screen of this device from here. Open takepole.tech in your browser instead: it shows how.']], [['ok', 'Got it', true]]);"],
  ],
  'count.js': [["fetch('/api/' + path", `fetch('${HOME}/api/' + path`]],
  'net.js': [["`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/race`", `'${HOME.replace(/^http/, 'ws')}/race'`]],
  'face.js': [["'/api/face/' + f", `'${HOME}/api/face/' + f`]],
  'audio.js': [["new Worker('/ambient.js'", "new Worker('ambient.js'"]],
  'voice.js': [["addModule('/voice-worklet.js')", "addModule('voice-worklet.js')"]],
};
// itch.io shows many games from one address, so they share the browser's storage. This keeps our notes apart from theirs, and keeps the log-in
// where no other game can read it: in the name of our own frame, which survives a reload (a new circuit) and is gone when the page is closed.
// It also lets the game run where the browser gives a page inside another page no storage at all.
const STORE = `(function () {
  var P = 'takepole:', T = 'takepole-login:';
  function box(kind) {
    var real = null, o = Object.create(null), i, k; try { real = window[kind]; for (i = 0; i < real.length; i++) { k = real.key(i); if (k.indexOf(P) === 0) o[k.slice(P.length)] = real.getItem(k); } } catch (e) { real = null; }
    var lock = kind === 'localStorage'; if (lock && window.name.indexOf(T) === 0) o.token = window.name.slice(T.length);
    return new Proxy(o, {
      set: function (o, k, v) { v = String(v); o[k] = v; if (lock && k === 'token') window.name = T + v; else try { real.setItem(P + k, v); } catch (e) { /* kept in memory only */ } return true; },
      deleteProperty: function (o, k) { delete o[k]; if (lock && k === 'token') window.name = ''; else try { real.removeItem(P + k); } catch (e) { /* nothing stored */ } return true; },
    });
  }
  ['localStorage', 'sessionStorage'].forEach(function (kind) { var b = box(kind); Object.defineProperty(window, kind, { configurable: true, get: function () { return b; } }); });
})();
`;

// On a computer itch.io lays its own buttons (Follow, Add To Collection, Related games) over the right edge of the window, 200 px wide, and so over ours.
// What does not fit beside the game is kept free inside it. In full screen, and on phones, those buttons are not there.
const ROOM = `(function () {
  function fit() {
    var full = document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches || innerHeight >= screen.height - 2, free = (outerWidth - innerWidth) / 2;
    var need = window === window.top || full || matchMedia('(pointer: coarse)').matches || innerWidth < 900 ? 0 : Math.max(0, Math.min(200, 200 - free));
    document.documentElement.style.setProperty('--itch', Math.round(need) + 'px');
  }
  fit(); addEventListener('resize', fit); document.addEventListener('fullscreenchange', fit);
})();
`;
const ROOM_CSS = `
#full, #quit, #mic, #tyres, #multi { translate: calc(-1 * var(--itch, 0px)) 0; }
#menu { padding-right: calc(clamp(1rem, 3.5vw, 3rem) + var(--itch, 0px)); }
`;

await rm(DIR, { recursive: true, force: true }); await rm(ZIP, { force: true }); await mkdir(DIR, { recursive: true });
const SKIP = new Set(['pages', 'manifest.json', 'share.jpg', 'icon-180.png', 'icon-192.png', 'icon-512.png', '.DS_Store']);
for (const f of await readdir(from('public'))) if (!SKIP.has(f)) await cp(from('public', f), to(f), { recursive: true });
await cp(from('shared'), to('shared'), { recursive: true }); await mkdir(to('models')); await cp(from('models/drivers.json'), to('models/drivers.json'));
for (const f of ['vision_bundle.mjs', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm']) await cp(from('node_modules/@mediapipe/tasks-vision', f), to('face', f.replace('.mjs', '.js'))); // not every host knows that .mjs is a program
for (const f of await readdir(DIR)) if (f.endsWith('.js')) {
  let text = await readFile(to(f), 'utf8'); if (EDITS[f]) text = once(f, text, EDITS[f]);
  await writeFile(to(f), text.replace(/(['"])\/(shared|face)\//g, (_, q, d) => `${q}./${d}/`).replace(/(['"])\/ai\//g, '$1./ai/').replaceAll('vision_bundle.mjs', 'vision_bundle.js'));
}
await writeFile(to('storage.js'), STORE); await writeFile(to('room.js'), ROOM); await writeFile(to('style.css'), (await readFile(to('style.css'), 'utf8')) + ROOM_CSS);

// Every program file, found by following the imports. three.js brings hundreds of files; only the ones in use are copied
const seen = new Set();
async function follow(url) {
  if (seen.has(url)) return; seen.add(url); const src = url.startsWith('three/') ? from('node_modules/three/build', url.slice(6)) : url.startsWith('addons/') ? from('node_modules/three/examples/jsm', url.slice(7)) : null;
  if (src) await cp(src, to(url)); const text = await readFile(to(url), 'utf8');
  for (const [, t] of text.matchAll(/^(?:import|export)\s(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/gm)) await follow(t === 'three' ? 'three/three.module.js' : t.startsWith('three/addons/') ? 'addons/' + t.slice(13) : new URL(t, 'http://x/' + url).pathname.slice(1));
}
await follow('main.js'); await follow('count.js');

let page = await readFile(from('public/index.html'), 'utf8');
page = page.replace(/<link rel="canonical"[^>]*>\n/, `<link rel="canonical" href="${HOME}/">\n`).replace(/<meta (?:property="og:|name="twitter:)[^>]*>\n/g, '').replace(/<script type="application\/ld\+json">.*?<\/script>\n/s, '').replace(/<link rel="(?:apple-touch-icon|manifest)"[^>]*>\n/g, '');
page = once('index.html', page, [
  ['<html lang="en">', '<html lang="en" data-page="itch">'],
  // The page may talk to our server only, the same rule the site has: the face finder would otherwise report its use to Google. itch.io's own script may tell itch.io where the game is shown
  ['<meta charset="utf-8">\n', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="connect-src 'self' ${HOME} ${HOME.replace(/^http/, 'ws')} https://itch.io/html-callback data: blob:">\n<script src="storage.js"></script>\n<script src="room.js"></script>\n`],
  ['"three":"/three/three.module.js","three/addons/":"/addons/"', '"three":"./three/three.module.js","three/addons/":"./addons/"'],
  ['{{modules}}', [...seen].map((u) => `<link rel="modulepreload" href="${u}">`).join('')],
]).replace(/href="\/([a-z0-9-]+)"/g, `href="${HOME}/$1" target="_blank" rel="noopener"`);
await writeFile(to('index.html'), page);

// Nothing may still point at the root of the site, or at a file that is not there
const all = []; const walk = async (d) => { for (const f of await readdir(d, { withFileTypes: true })) if (f.isDirectory()) await walk(path.join(d, f.name)); else if (f.name !== '.DS_Store') all.push(path.join(d, f.name)); }; await walk(DIR);
for (const f of all) { const rel = path.relative(DIR, f); if (!/\.(js|html|css)$/.test(f) || /^(three|addons|face)\//.test(rel)) continue; const bad = (await readFile(f, 'utf8')).match(/['"`(]\/(?:api|shared|models|three|addons|face|ai|ambient|voice|textures)\b[^'"`)]*|\{\{\w+\}\}/); if (bad) throw new Error(`${rel} still points at ${bad[0]}`); }
let size = 0; for (const f of all) size += (await stat(f)).size;
if (all.length > 1000 || size > 500e6) throw new Error('Too big for itch.io: at most 1,000 files and 500 MB'); // its rules in December 2026
execFileSync('zip', ['-q', '-r', '-X', ZIP, '.', '-x', '*.DS_Store'], { cwd: DIR });
console.log(`${all.length} files, ${(size / 1e6).toFixed(1)} MB. Upload ${path.relative(process.cwd(), ZIP)} (${((await stat(ZIP)).size / 1e6).toFixed(1)} MB). It plays on ${HOME}`);

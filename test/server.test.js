// Full journey over real HTTP on a throwaway database.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lap } from './helper.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 4197, U = `http://127.0.0.1:${PORT}`;
test('sign up, qualify, challenge; attacks are refused', async (t) => {
  const p = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, PORT, DB: path.join(mkdtempSync(path.join(tmpdir(), 'tp-')), 'db.json') } });
  t.after(() => p.kill());
  await new Promise((ok, no) => { p.stdout.once('data', ok); p.stderr.on('data', (d) => no(new Error(String(d)))); });
  const fetch = (u, o = {}) => globalThis.fetch(u, { signal: AbortSignal.timeout(5000), ...o });
  const post = async (u, b, tok) => { const r = await fetch(U + '/api/' + u, { method: 'POST', headers: { 'x-token': tok || '' }, body: JSON.stringify(b) }); return [r.status, await r.json()]; };
  const st = await (await fetch(U + '/api/state')).json();
  assert.equal(st.king.bot, true); assert.equal(st.price, undefined);
  const [s1, me] = await post('player', { name: 'Tester', password: 'correct horse', email: ' Tester@Example.com ' }); assert.equal(s1, 200);
  for (const email of [undefined, 'a@b', 'a b@c.com', 'x@y.com<script>']) assert.equal((await post('player', { name: 'NoMail', password: 'correct horse', email }))[0], 400);
  for (const u of ['checkout', 'rematch']) assert.equal((await post(u, {}, me.token))[0], 404, 'nothing is for sale');
  assert.equal((await post('count', { what: 'start', day: new Date().toISOString().slice(0, 10) }))[0], 200); assert.equal((await post('count', { what: 'start', day: 'x' }))[0], 400);
  const slow = lap(11).toString('base64');
  const [s2, r] = await post('practice', { data: slow }, me.token); assert.equal(s2, 200); assert.ok(r.ms > 0);
  assert.equal((await post('practice', { data: slow, ms: 1 }, me.token))[1].ms, r.ms, 'client-sent times are ignored');
  assert.equal((await post('practice', { data: 'AAAA' }, me.token))[0], 422);
  assert.equal((await post('attempt', {}, me.token))[0], 403, 'not qualified yet');
  assert.equal((await post('practice', { data: slow }, 'forged'))[0], 401);
  assert.equal((await post('practice', { data: 'A'.repeat(200000) }, me.token))[0], 413);
  for (const u of ['/..%2fpackage.json', '/../data/db.json', '/shared/..%2f..%2fdata%2fdb.json', '/data/db.json', '/models/teacher.json']) assert.equal((await fetch(U + u)).status, 404, u);
  for (let i = 0; i < 6; i++) { await post('practice', { data: 'A'.repeat(200000) }, me.token); assert.equal((await fetch(U + '/api/state')).status, 200, 'server still answers after an oversized upload'); }
  const home = await fetch(U + '/'); assert.equal(home.status, 200); assert.match(home.headers.get('content-security-policy'), /connect-src 'self'/, 'pages may not contact anyone else');
  for (const u of ['/face/vision_bundle.mjs', '/face/wasm/vision_wasm_internal.wasm', '/ai/face_landmarker.task']) assert.equal((await fetch(U + u)).status, 200, u); assert.equal((await fetch(U + '/three/three.module.js')).status, 200);
  const page = await (await fetch(U + '/')).text(), listed = [...page.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]); assert.ok(listed.length > 30 && listed.includes('/main.js') && listed.includes('/three/three.core.js') && ['/clouds.js', '/light.js', '/body.js', '/skeleton.js', '/climb.js', '/portrait.js'].every((f) => listed.includes(f)) && !page.includes('{{'), 'the page lists the program files'); assert.ok(page.indexOf('type="importmap"') > 0 && page.indexOf('type="importmap"') < page.indexOf('rel="modulepreload"'), 'the import map comes first, or the game cannot start when files are already cached');
  for (const u of [...listed, '/start.jpg', '/shade.json', '/body.bin', '/driver.bin', ...['asphalt', 'asphalt-n', 'asphalt-r', 'grass', 'grass-n', 'grass-r'].map((n) => `/textures/small/${n}.jpg`), ...['plaster', 'metal', 'concrete', 'bark', 'paint', 'tiles'].flatMap((n) => ['', '-s', '-d'].map((k) => `/textures/clad/${n}${k}.jpg`)), ...['carbon', 'rubber', 'suede', 'leather', 'cloth', 'smudge'].map((n) => `/textures/cab/${n}.jpg`)]) assert.equal((await fetch(U + u)).status, 200, u);
  for (const what of ['first', 'ready', 'began', 'corner2', 'onelap', 'wait3']) assert.equal((await post('played', { what }))[0], 200); assert.equal((await post('played', { what: 'anything' }))[0], 400);
});
test('the copy on itch.io may use the server, other sites may not', async (t) => {
  const P = 4196, u = `http://127.0.0.1:${P}`, p = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: { ...process.env, PORT: P, DB: path.join(mkdtempSync(path.join(tmpdir(), 'tp-')), 'db.json') } }); t.after(() => p.kill());
  await new Promise((ok, no) => { p.stdout.once('data', ok); p.stderr.on('data', (d) => no(new Error(String(d)))); });
  const ask = (origin, method = 'GET', at = '/api/state') => fetch(u + at, { method, headers: { origin }, signal: AbortSignal.timeout(5000) });
  const socket = (origin) => new Promise((ok) => { const r = http.request(u + '/race', { headers: { origin, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' } }); r.on('upgrade', (m, s) => { s.destroy(); ok(101); }); r.on('response', (m) => { m.resume(); ok(m.statusCode); }); r.on('error', () => ok(0)); r.end(); });
  for (const good of ['https://html-classic.itch.zone', 'https://html.itch.zone']) {
    assert.equal((await ask(good)).headers.get('access-control-allow-origin'), good); const pre = await ask(good, 'OPTIONS', '/api/practice'); assert.equal(pre.status, 204); assert.match(pre.headers.get('access-control-allow-headers'), /x-token/); assert.equal(await socket(good), 101);
    assert.equal((await ask(good, 'GET', '/')).headers.get('access-control-allow-origin'), null, 'only the game server part is shared');
  }
  for (const bad of ['https://evil.com', 'https://itch.zone.evil.com', 'https://evil.com/.itch.zone', 'http://html.itch.zone', 'https://evilitch.zone', 'null']) { assert.equal((await ask(bad)).headers.get('access-control-allow-origin'), null, bad); assert.equal((await ask(bad, 'OPTIONS')).status, 404, bad); assert.equal(await socket(bad), 400, bad); }
  const seen = await fetch(u + '/api/visit', { method: 'POST', body: JSON.stringify({ page: 'itch', opened: true }) }); assert.equal(seen.status, 200);
});

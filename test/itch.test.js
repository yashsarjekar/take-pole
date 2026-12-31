// The itch.io copy can still be made from the game as it is now, and nothing in it points at the root of a site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = mkdtempSync(path.join(tmpdir(), 'tp-itch-'));
test('the itch.io copy is complete and keeps the log-in to itself', () => {
  assert.match(execFileSync(process.execPath, ['tools/itch.mjs'], { cwd: ROOT, env: { ...process.env, OUT } }).toString(), /plays on https:\/\/takepole\.tech/); assert.ok(existsSync(path.join(OUT, 'take-pole-itch.zip')));
  const at = (f) => path.join(OUT, 'itch', f), page = readFileSync(at('index.html'), 'utf8'); for (const [, f] of page.matchAll(/(?:src|href)="(?!https?:|#)([^"]+)"/g)) assert.ok(existsSync(at(f)), f);
  assert.ok(page.indexOf('storage.js') < page.indexOf('boot.js') && page.includes("connect-src 'self' https://takepole.tech wss://takepole.tech https://itch.io/html-callback data: blob:"));
  assert.ok(page.includes('room.js') && readFileSync(at('style.css'), 'utf8').includes('--itch') && !readFileSync(path.join(ROOT, 'public/style.css'), 'utf8').includes('--itch'), 'only the copy leaves room for the buttons of itch.io');
  const kept = new Map([['other', '1'], ['takepole:track', 'spa']]), real = { get length() { return kept.size; }, key: (i) => [...kept.keys()][i], getItem: (k) => kept.get(k), setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }, window = { name: '', localStorage: real, sessionStorage: real }; vm.runInNewContext(readFileSync(at('storage.js'), 'utf8'), { window, Object, Proxy, String });
  const s = window.localStorage; assert.equal(s.track, 'spa'); assert.equal(s.other, undefined); s.token = 'secret'; s.help = 'easy'; assert.equal(s.token, 'secret'); assert.ok(![...kept.values()].includes('secret')); assert.match(window.name, /secret/); assert.equal(kept.get('takepole:help'), 'easy'); delete s.token; assert.equal(window.name, ''); assert.equal(s.token, undefined); assert.deepEqual(Object.keys(s).sort(), ['help', 'track']);
});

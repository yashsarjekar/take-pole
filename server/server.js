import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { Game, GameError, lockPassword, cleanEmail } from './game.js';
import { Rooms } from './rooms.js';
import { PgStore } from './store.js';
import { acceptSocket } from './ws.js';
import { CIRCUITS } from '../shared/circuits.js';
import { loadTrack } from '../shared/track.js';
import { MAX_TICKS, BYTES_PER_TICK } from '../shared/sim.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 4180);
const HOSTED = process.env.HOSTED === '1'; // on a web host such as Railway, behind its proxy (the Dockerfile sets it)
const LAN = process.env.LAN === '1'; // lets other devices on the same Wi-Fi join (npm run lan)
const HOST = process.env.HOST || (LAN || HOSTED ? '0.0.0.0' : '127.0.0.1'); // only this computer, unless told otherwise
// Behind the proxy every connection comes from the proxy, which writes the player's own address in X-Real-IP. Anywhere else that header could be faked.
const addressOf = (req) => (HOSTED && req.headers['x-real-ip']) || req.socket.remoteAddress;
// Helps two players' browsers find each other for voice. Some mobile and office networks also need a paid relay (TURN), given here.
const ICE = process.env.VOICE_ICE ? JSON.parse(process.env.VOICE_ICE) : [{ urls: 'stun:stun.cloudflare.com:3478' }];
const nearby = () => (LAN ? Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map((a) => `http://${a.address}:${PORT}`) : []);
const house = JSON.parse(readFileSync(path.join(ROOT, 'models/house.json')));
const HOUSE = { name: house.name, bytes: Buffer.from(house.data, 'base64') };
// Records live in Postgres. DATABASE_URL says where (Railway sets it); without it, the one on this computer is used.
// DB=some/file.json keeps them in a file instead, for quick tests.
let store = null, db = null, game = null, rooms = null;
const track = (id) => { if (id != null && !CIRCUITS.some((c) => c.id === id)) throw new GameError('No such circuit', 404); return loadTrack(id ?? 'monza'); };

// Pages people can find with a search engine. The address of the site is written into them: SITE if set, otherwise the domain Railway has for this service
const PAGES = { '/': 'index.html', '/f1-reaction-test': 'pages/reaction.html', '/race-with-friends': 'pages/friends.html', '/racing-words': 'pages/words.html', '/circuits': 'pages/circuits.html' };
const SITE = (process.env.SITE || (process.env.RAILWAY_PUBLIC_DOMAIN ? 'https://' + process.env.RAILWAY_PUBLIC_DOMAIN : `http://localhost:${PORT}`)).replace(/\/+$/, '');
// The copy of the game on itch.io (tools/itch.mjs) runs on their address and plays on this server. PARTNERS adds more addresses, for tests.
const PARTNERS = (process.env.PARTNERS || '').split(',').filter(Boolean), partner = (origin) => !!origin && (/^https:\/\/[a-z0-9-]+\.itch\.zone$/.test(origin) || PARTNERS.includes(origin));
const TEXTS = {
  '/robots.txt': ['text/plain; charset=utf-8', `User-agent: *\nAllow: /api/state\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`],
  '/sitemap.xml': ['application/xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(PAGES).map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`],
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };
const MOUNTS = [['/shared/', 'shared'], ['/three/', 'node_modules/three/build'], ['/addons/', 'node_modules/three/examples/jsm'], ['/models/drivers.json', 'models/drivers.json'], ['/face/', 'node_modules/@mediapipe/tasks-vision'], ['/', 'public']];
const MAX_BODY = Math.ceil((MAX_TICKS * BYTES_PER_TICK * 4) / 3) + 2048;

// Files are kept in memory, squeezed once, and read again when they change. The tag lets a browser skip what it already has.
const files = new Map(), squeeze = promisify(gzip), tight = promisify(brotliCompress); let squeezing = Promise.resolve();
// Every program file the game needs, found by following the imports. The page lists them, so they arrive side by side instead of one after another.
async function modules(url = '/main.js', seen = new Set()) {
  if (seen.has(url)) return seen; seen.add(url); const [pre, dir] = MOUNTS.find(([m]) => url.startsWith(m)), text = await readFile(path.join(ROOT, dir, url.slice(pre.length)), 'utf8');
  for (const [, to] of text.matchAll(/^(?:import|export)\s(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/gm)) await modules(to === 'three' ? '/three/three.module.js' : to.startsWith('three/addons/') ? '/addons/' + to.slice(13) : new URL(to, 'http://x' + url).pathname, seen);
  return seen;
}
async function load(file) {
  const s = await stat(file); if (!s.isFile()) throw new Error('not a file'); const tag = `"${s.size.toString(36)}-${Math.round(s.mtimeMs).toString(36)}"`, old = files.get(file); if (old?.tag === tag) return old;
  let data = await readFile(file); if (file.endsWith('.html')) { let text = data.toString().replaceAll('{{site}}', SITE); if (text.includes('{{modules}}')) text = text.replace('{{modules}}', [...await modules()].map((u) => `<link rel="modulepreload" href="${u}">`).join('')); data = Buffer.from(text); } const zip = data.length > 1000 && /\.(html|m?js|css|json|svg|wasm|bin)$/.test(file) ? await squeeze(data, { level: 6 }) : null, f = { tag, data, zip, br: null }; files.set(file, f);
  if (zip && data.length < 3e6) squeezing = squeezing.then(async () => { f.br = await tight(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } }); }).catch(() => {}); // a fifth smaller, but slow to make: gzip is sent until it is there
  return f;
}
const hits = new Map();
setInterval(() => hits.clear(), 60e3).unref();
function limit(ip, key, max) {
  const k = ip + key, n = (hits.get(k) || 0) + 1;
  hits.set(k, n);
  if (n > max) throw new GameError('Too many requests, wait a minute', 429);
}
async function body(req) {
  let size = 0; const parts = [];
  for await (const c of req) {
    size += c.length;
    if (size <= MAX_BODY) parts.push(c);
    else if (size > MAX_BODY * 20) break; // hostile stream: give up and drop the connection
  }
  // Oversized bodies are drained first; replying early would leave a broken keep-alive socket behind.
  if (size > MAX_BODY) throw new GameError('Too large', 413);
  try { return JSON.parse(Buffer.concat(parts).toString() || '{}'); } catch { throw new GameError('Bad JSON'); }
}
const lapBytes = (s) => { if (typeof s !== 'string') throw new GameError('Missing lap data'); return Buffer.from(s, 'base64'); };

const POST = {
  '/api/player': [5, async (t, b) => { const e = cleanEmail(b.email); return game.register(b.name, await lockPassword(b.password), e); }],
  '/api/email': [5, (t, b) => game.setEmail(t, b.email, b.password)],
  '/api/login': [10, (t, b) => game.login(b.name, b.password)],
  '/api/logout': [10, (t) => game.logout(t)],
  '/api/password': [5, (t, b) => game.setPassword(t, b.password, b.old)],
  '/api/remove': [5, async (t, b) => { const { id } = await game.remove(t, b.password); rooms.forget([id]); return {}; }],
  '/api/look': [40, (t, b) => game.look(t, b)],
  '/api/face': [10, (t, b) => game.setFace(t, b.data ?? null)],
  '/api/practice': [30, async (t, b) => game.practice(t, lapBytes(b.data), await track(b.track))],
  '/api/count': [60, (t, b) => game.count(b.what, String(b.day))],
  '/api/visit': [60, (t, b) => { if (b.page !== 'itch' && !Object.hasOwn(PAGES, b.page)) throw new GameError('Nothing to count'); return game.visit(b.page, b); }],
  '/api/played': [60, (t, b) => game.played(b.what)],
  '/api/attempt': [20, (t) => game.startAttempt(t)],
  '/api/challenge': [20, (t, b) => game.finishAttempt(t, b.attempt, lapBytes(b.data))],
};
const server = http.createServer(async (req, res) => {
  const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
  try {
    const url = new URL(req.url, 'http://x'), p = url.pathname, token = req.headers['x-token'], ip = addressOf(req);
    if (p.startsWith('/api/') && partner(req.headers.origin)) { res.setHeader('access-control-allow-origin', req.headers.origin); res.setHeader('vary', 'origin'); } // log-ins travel in a header, never in cookies, so this gives another site nothing it could misuse
    if (p === '/health') return send(200, { ok: true });
    if (!game) { if (p.startsWith('/api/')) throw new GameError('The game is restarting. Try again in a moment', 503); res.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '3' }); return res.end('<!doctype html><meta http-equiv="refresh" content="3"><title>Take Pole</title><p>Take Pole is starting. This page will open by itself.'); }
    if (p.startsWith('/api/')) {
      if (req.method === 'OPTIONS' && partner(req.headers.origin)) { res.writeHead(204, { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'x-token, content-type', 'access-control-max-age': '7200' }); return res.end(); }
      if (req.method === 'POST' && Object.hasOwn(POST, p)) {
        const [max, fn] = POST[p]; limit(ip, p, max);
        const out = await fn(token, await body(req)); await game.saved(); return send(200, out); // answered only once it is safely stored
      }
      if (req.method === 'GET' && p === '/api/state') return send(200, { ...game.state((await track(url.searchParams.get('track'))).id), nearby: nearby(), ice: ICE });
      if (req.method === 'GET' && p === '/api/me') return send(200, game.me(token));
      if (req.method === 'GET' && p.startsWith('/api/ghost/')) return send(200, game.ghost(p.slice(11)));
      if (req.method === 'GET' && p.startsWith('/api/face/')) { const pic = game.face(p.slice(10)); res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' }); return res.end(pic); }
      throw new GameError('Not found', 404);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new GameError('Not allowed', 405);
    if (HOSTED && req.headers['x-forwarded-host'] === 'www.' + new URL(SITE).host) { res.writeHead(301, { location: SITE + p + url.search }); return res.end(); }
    if (Object.hasOwn(TEXTS, p)) { const [type, text] = TEXTS[p]; res.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=3600', 'x-content-type-options': 'nosniff' }); return res.end(req.method === 'HEAD' ? undefined : text); }
    if (p.length > 1 && p.endsWith('/') && Object.hasOwn(PAGES, p.slice(0, -1))) { res.writeHead(301, { location: p.slice(0, -1) + url.search }); return res.end(); }
    const [pre, dir] = Object.hasOwn(PAGES, p) ? ['/', 'public'] : MOUNTS.find(([m]) => p.startsWith(m));
    const base = path.join(ROOT, dir), rel = Object.hasOwn(PAGES, p) ? PAGES[p] : decodeURIComponent(p.slice(pre.length));
    const file = path.join(base, rel);
    if (file !== base && !file.startsWith(base + path.sep)) throw new GameError('Not found', 404);
    const f = await load(file).catch(() => { throw new GameError('Not found', 404); }), takes = req.headers['accept-encoding'] || '', zip = f.br && /\bbr\b/.test(takes) ? 'br' : f.zip && /\bgzip\b/.test(takes) ? 'gzip' : '', data = zip === 'br' ? f.br : zip ? f.zip : f.data;
    const same = req.headers['if-none-match'] === f.tag; res.writeHead(same ? 304 : 200, { etag: f.tag, vary: 'accept-encoding', ...(zip && { 'content-encoding': zip }), ...(!same && { 'content-length': data.length }), 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': pre === '/three/' || pre === '/addons/' || pre === '/face/' || file.endsWith('.jpg') ? 'max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff',
      'content-security-policy': "connect-src 'self' data: blob:" }); // pages may talk to this server only: the face finder would otherwise report its use to Google
    res.end(same || req.method === 'HEAD' ? undefined : data);
  } catch (e) {
    if (!(e instanceof GameError)) console.error(e);
    if (!res.headersSent) send(e.status || 500, { error: e instanceof GameError ? e.message : 'Server error' });
  }
});
const links = new Map(); // open connections per address
server.on('upgrade', (req, sock, head) => {
  const ip = addressOf(req), n = links.get(ip) || 0;
  if (req.url !== '/race' || n >= 24 || !rooms) return void sock.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
  const ws = acceptSocket(req, sock, head, HOSTED && req.headers['x-forwarded-host'], partner); if (!ws) return;
  links.set(ip, n + 1); sock.on('close', () => { const k = links.get(ip) - 1; k > 0 ? links.set(ip, k) : links.delete(ip); }); rooms.connect(ws);
});
// Opens the records once the address is taken. On a web host the new version starts while the old one still runs and holds the records,
// so it answers the host's health check straight away and waits for the old one to finish.
async function open() {
  if (!process.env.DB) for (let i = 0; ; i++) {
    store = new PgStore(process.env.DATABASE_URL || 'postgresql://localhost/takepole', process.env.DB_SCHEMA);
    try { db = await store.open(process.env.DB_SCHEMA ? null : path.join(ROOT, 'data/db.json')); break; } catch (e) {
      if (HOSTED && i < 60) { if (i % 5 === 0) console.log(e.code === 'BUSY' ? 'Waiting for the old version to stop' : 'Waiting for the database: ' + (e.message || e.code)); store.guard?.release(true); await store.pool.end().catch(() => {}); await new Promise((r) => setTimeout(r, 2000)); continue; }
      console.error(e.code === 'BUSY' ? e.message + '. Stop it first (Ctrl + C in its window).' : `Could not reach the Postgres database: ${e.message || e.code}\nOn this Mac, start it with:  brew services start postgresql@14\nand make sure the database exists:  createdb takepole`); process.exit(1);
    }
  }
  game = new Game({ file: process.env.DB, store, db, house: HOUSE }); await game.saved(); rooms = new Rooms({ game, tracks: CIRCUITS, load: track });
  // Notice players deleted with a database app while the game is on
  if (store) setInterval(async () => { try { const gone = await store.missing(game.db); if (gone.length) { game.forget(gone); rooms.forget(gone); console.log(`${gone.length} deleted player(s) removed from the game`); } } catch (e) { console.error('Could not check for deleted players:', e.message); } }, 5000).unref();
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { setTimeout(() => process.exit(0), 4000).unref(); if (game) await store?.close(); process.exit(0); });
server.on('error', (e) => { if (e.code !== 'EADDRINUSE') throw e; console.error(`Take Pole is already running. Open http://localhost:${PORT}\nTo restart it, press Ctrl + C in the window where it runs, then try again.`); process.exit(1); });
server.listen(PORT, HOST, async () => { await open(); console.log(`Take Pole on http://localhost:${PORT}`); modules().then(async (l) => { for (const u of l) { const [pre, dir] = MOUNTS.find(([m]) => u.startsWith(m)); await load(path.join(ROOT, dir, u.slice(pre.length))); } }).catch((e) => console.error('Could not prepare the files:', e.message)); for (const u of nearby()) console.log(`On the same Wi-Fi: ${u}`); });

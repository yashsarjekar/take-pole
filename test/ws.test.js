import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { acceptSocket } from '../server/ws.js';
test('messages of every length get through, and far too long ones do not', async (t) => {
  const server = http.createServer(); server.on('upgrade', (req, sock, head) => { const ws = acceptSocket(req, sock, head); if (ws) ws.onmessage = (m) => ws.send({ n: m.x.length }); }); await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); t.after(() => { server.closeAllConnections(); server.close(); });
  const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/`); await new Promise((ok) => (ws.onopen = ok)); let got = 0, closed = false, all; const every = new Promise((ok) => (all = ok)), shut = new Promise((ok) => (ws.onclose = () => { closed = true; ok(); all(); }));
  const sizes = [...Array(300).keys(), 4000, 8000]; ws.onmessage = (e) => { assert.equal(JSON.parse(e.data).n, sizes[got++]); if (got === sizes.length) all(); };
  for (const n of sizes) ws.send(JSON.stringify({ x: 'a'.repeat(n) })); await every; assert.equal(closed, false, `closed after ${got} messages`); assert.equal(got, sizes.length);
  ws.send(JSON.stringify({ x: 'a'.repeat(9000) })); await shut; assert.equal(closed, true);
});

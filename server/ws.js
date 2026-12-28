// Just enough of the WebSocket protocol (RFC 6455) for small JSON messages. No packages needed.
import { createHash } from 'node:crypto';
const MAX = 8192;
// host: the address players typed, when a proxy in front may have changed the Host header
// partner(origin): other sites that may show the game
export function acceptSocket(req, sock, head, host, partner) {
  const key = req.headers['sec-websocket-key'], origin = req.headers.origin;
  let same = false; try { same = !origin || !!partner?.(origin) || [req.headers.host, host].includes(new URL(origin).host); } catch { /* bad origin */ }
  if (!same || !key || req.headers['sec-websocket-version'] !== '13' || String(req.headers.upgrade).toLowerCase() !== 'websocket') { sock.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); return null; }
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  sock.setNoDelay(true); sock.setTimeout(0);
  let buf = head?.length ? Buffer.from(head) : Buffer.alloc(0), open = true, missed = 0, count = 0; const ws = { onmessage() {}, onclose() {} };
  const frame = (op, data) => { const n = data.length, h = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : null; if (h && open && !sock.destroyed) sock.write(Buffer.concat([h, data])); };
  const shut = () => { if (!open) return; open = false; clearInterval(beat); sock.destroy(); ws.onclose(); };
  // A stuck receiver must not make the server hoard memory: state updates are simply skipped for it
  ws.send = (o, skippable) => { if (skippable && sock.writableLength > 65536) return; frame(1, Buffer.from(JSON.stringify(o))); };
  ws.close = () => { frame(8, Buffer.alloc(0)); shut(); };
  const beat = setInterval(() => { if (++missed > 3) return shut(); count = 0; /* about 45 s: a slow computer can freeze for a while as 22 cars load */ frame(9, Buffer.alloc(0)); }, 15e3); beat.unref();
  const read = () => {
    while (open && buf.length >= 2) {
      const fin = buf[0] & 128, op = buf[0] & 15, masked = buf[1] & 128; let n = buf[1] & 127, o = 2; if (n === 127) return shut(); // the mark for a huge message. Checked before the real length is read, which may well be 127
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; }
      if (n > MAX || !masked || !fin || (op !== 1 && op < 8)) return shut();
      if (buf.length < o + 4 + n) return;
      const m = buf.subarray(o, o + 4), d = Buffer.from(buf.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) d[i] ^= m[i & 3];
      buf = buf.subarray(o + 4 + n); missed = 0;
      if (op === 8) return shut(); if (op === 9) { frame(10, d); continue; } if (op !== 1) continue;
      if (++count > 15 * 150) return shut(); // far more than a game ever sends
      let msg; try { msg = JSON.parse(d.toString()); } catch { return shut(); }
      if (msg && typeof msg === 'object') ws.onmessage(msg);
    }
  };
  sock.on('data', (d) => { buf = buf.length ? Buffer.concat([buf, d]) : d; if (buf.length > MAX * 8) return shut(); read(); });
  sock.on('error', shut); sock.on('close', shut); sock.on('end', shut);
  queueMicrotask(read); return ws;
}

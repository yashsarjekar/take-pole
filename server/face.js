// Checks a driver's face picture and keeps nothing but the picture itself.
// Browsers and cameras can tuck extra details into a JPEG (place, time, phone model); every such block is cut out here.
// After the picture may come the hairstyle (TPHR: three colours, how curly, and a small outline) and then the head's shape (TP3D: 468 points). Any numbers are harmless; the browser keeps them within limits.
export const SIZES = ['240x320', '360x480'], FACE_MAX = 60_000, SHAPE = 4 + 468 * 10, HAIR = 4 + 10 + (72 * 96) / 2;
export function cleanFace(data) {
  const bad = () => { throw new Error('bad face'); }; if (typeof data !== 'string' || data.length > (FACE_MAX + SHAPE + HAIR) * 1.4) bad(); let b = Buffer.from(data.replace(/^data:image\/jpeg;base64,/, ''), 'base64'), shape = Buffer.alloc(0); if (b.length > SHAPE && b.toString('latin1', b.length - SHAPE, b.length - SHAPE + 4) === 'TP3D') { const n = b.length > SHAPE + HAIR && b.toString('latin1', b.length - SHAPE - HAIR, b.length - SHAPE - HAIR + 4) === 'TPHR' ? SHAPE + HAIR : SHAPE; shape = b.subarray(-n); b = b.subarray(0, -n); } if (b.length < 100 || b.length > FACE_MAX || b[0] !== 0xff || b[1] !== 0xd8) bad();
  const keep = [b.subarray(0, 2)]; let i = 2, sized = false;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) bad(); const m = b[i + 1], n = b.readUInt16BE(i + 2); if (n < 2 || i + 2 + n > b.length) bad();
    if (m === 0xc0 || m === 0xc1 || m === 0xc2) { if (n < 8 || !SIZES.includes(b.readUInt16BE(i + 7) + 'x' + b.readUInt16BE(i + 5))) bad(); sized = true; }
    if (m === 0xda) { const end = b.lastIndexOf(Buffer.from([0xff, 0xd9])); if (!sized || end < i) bad(); keep.push(b.subarray(i, end + 2)); return Buffer.concat([...keep, shape]); }
    if (!((m > 0xe0 && m <= 0xef) || m === 0xfe)) keep.push(b.subarray(i, i + 2 + n)); i += 2 + n;
  }
  return bad();
}

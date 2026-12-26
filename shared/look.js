// What a driver and their car look like. The server cleans every design with this, so nobody can store junk.
export const SKINS = [0xf6d7bd, 0xeabf98, 0xd9a273, 0xbf8453, 0x99623a, 0x774726, 0x55311b, 0x3a2115];
export const HAIR = ['Short', 'Side part', 'Curly', 'Long', 'Bun', 'Spiky', 'Shaved'];
export const HAIRC = [0x15100d, 0x3b2416, 0x6b3f1f, 0xa8672c, 0xd8b064, 0x9b2f1a, 0x9a9a9a, 0x2f5fd0];
export const BEARD = ['None', 'Stubble', 'Moustache', 'Full'];
export const HELMET = ['Band', 'Halves', 'Stripes', 'Flame', 'Plain'];
export const PAINT = ['Blade', 'Split', 'Stripes', 'Fade'];
export const FINISH = ['Gloss', 'Matte', 'Metallic'];
export const OWN_HAIR = HAIR.length, OWN_HAIRC = HAIRC.length; // the style and colour measured in the player's photo
const int = (v, n, d) => (Number.isInteger(v) && v >= 0 && v < n ? v : d);
const col = (v, d) => int(v, 0x1000000, d);
const cols = (a, d) => d.map((x, i) => col(Array.isArray(a) ? a[i] : null, x));
// Three letters for the timing tower, made from the name unless the driver picks their own
export function codeOf(name) { const s = String(name).normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, ''); return (s + 'XXX').slice(0, 3); }
export function cleanAvatar(a, name = '') {
  a = a && typeof a === 'object' ? a : {}; const code = String(a.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return { skin: int(a.skin, SKINS.length, 2), hair: int(a.hair, HAIR.length + 1, 0), hairC: int(a.hairC, HAIRC.length + 1, 0), beard: int(a.beard, BEARD.length, 0), helmet: int(a.helmet, HELMET.length, 0), helmetC: cols(a.helmetC, [0xffb21a, 0x1a1c22, 0xffffff]), suit: cols(a.suit, [0x5b2bd0, 0xff7a1a]), code: code.length === 3 ? code : codeOf(name) };
}
// null means "use one of the ten teams"
export function cleanCar(c) {
  if (!c || typeof c !== 'object') return null;
  return { trio: cols(c.trio, [0x5b2bd0, 0xff6a1a, 0xffffff]), paint: int(c.paint, PAINT.length, 0), finish: int(c.finish, FINISH.length, 0), rim: col(c.rim, 0x2a2d33), brand: int(c.brand, 11, 0), num: Number.isInteger(c.num) && c.num >= 1 && c.num <= 99 ? c.num : 7 };
}

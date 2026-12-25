// Every team and sponsor in the game. All invented: no real company or racing team is shown anywhere.
// A mark is drawn in a box from -50 to 50 with g.fillStyle = ink; `cut` is the colour behind it.
const poly = (g, ...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); };
const ringed = (g, x, y, r, w, a = 0, b = 6.2832) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
const ngon = (g, n, r, rot = 0) => poly(g, ...Array.from({ length: n }, (_, i) => { const a = rot + (i / n) * 6.2832; return [Math.cos(a) * r, Math.sin(a) * r]; }));
const cutOut = (g, cut, f) => { const s = [g.fillStyle, g.strokeStyle, g.globalCompositeOperation]; if (cut) g.fillStyle = g.strokeStyle = cut; else g.globalCompositeOperation = 'destination-out'; f(); [g.fillStyle, g.strokeStyle, g.globalCompositeOperation] = s; };

const SANS = 'Arial, sans-serif', WIDE = '"Avenir Next", "Segoe UI", Arial, sans-serif', GEO = 'Futura, "Century Gothic", "Trebuchet MS", sans-serif', SERIF = 'Didot, "Bodoni MT", Georgia, serif', SLAB = 'Rockwell, "Roboto Slab", Georgia, serif', COND = '"Avenir Next Condensed", "Arial Narrow", Impact, sans-serif';
const B = (name, bg, ink, font, spacing, mark) => ({ name, bg, ink, font, spacing, mark });

export const BRANDS = {
  takepole: B('TAKE POLE', '#5b17a8', '#fff4e6', `italic 900 100px ${SANS}`, 0, (g) => { for (const [x, h] of [[-46, 34], [-14, 60], [18, 92]]) poly(g, [x, 46], [x + 23, 46], [x + 23 + h * 0.12, 46 - h], [x + h * 0.12, 46 - h]); }),
  // sponsors
  tavrosk: B('TAVROSK', '#f2b90f', '#17181b', `900 100px ${SANS}`, 0.02, (g, cut) => { g.beginPath(); g.moveTo(-50, -36); g.bezierCurveTo(-44, 0, -24, 2, 0, 2); g.bezierCurveTo(24, 2, 44, 0, 50, -36); g.bezierCurveTo(52, 14, 30, 24, 16, 26); g.lineTo(0, 48); g.lineTo(-16, 26); g.bezierCurveTo(-30, 24, -52, 14, -50, -36); g.fill(); }), // tyres
  volterrix: B('VOLTERRIX', '#0e7a4b', '#e9ff5c', `italic 800 100px ${WIDE}`, 0.01, (g) => poly(g, [14, -50], [-34, 10], [-4, 10], [-16, 50], [36, -14], [6, -14])), // batteries
  zuneska: B('zuneska', '#5a2d16', '#ffe2b8', `700 112px ${SERIF}`, 0, (g, cut) => { g.save(); g.rotate(0.6); g.beginPath(); g.ellipse(0, 0, 33, 48, 0, 0, 6.2832); g.fill(); cutOut(g, cut, () => { g.lineWidth = 8; g.beginPath(); g.moveTo(4, -52); g.bezierCurveTo(-26, -18, 26, 18, -4, 52); g.stroke(); }); g.restore(); }), // coffee
  orbantis: B('ORBANTIS', '#101a3a', '#dfe9ff', `500 92px ${GEO}`, 0.12, (g, cut) => { disc(g, 0, 0, 27); g.save(); g.rotate(-0.45); g.scale(1, 0.34); cutOut(g, cut, () => ringed(g, 0, 0, 45, 19, 0.05, 3.09)); ringed(g, 0, 0, 45, 9, -0.35, 3.49); g.restore(); }), // satellites
  grindevar: B('GRINDEVAR', '#e9e6dd', '#b3261e', `800 96px ${SLAB}`, 0.01, (g, cut) => { for (let i = 0; i < 8; i++) { g.save(); g.rotate(i * 0.7854); g.fillRect(-9, -50, 18, 24); g.restore(); } disc(g, 0, 0, 37); cutOut(g, cut, () => { disc(g, 0, 0, 17); }); }), // gearboxes
  zephrona: B('Zephrona', '#0a8fb5', '#ffffff', `italic 600 104px ${WIDE}`, 0, (g) => { for (const [y, w] of [[-34, 96], [-6, 74], [22, 48]]) { g.beginPath(); g.moveTo(50, y - 10); g.quadraticCurveTo(50 - w * 0.4, y + 16, 50 - w, y + 18); g.quadraticCurveTo(50 - w * 0.55, y + 4, 50 - w * 0.4, y - 8); g.closePath(); g.fill(); } }), // airline
  hexaloon: B('hexaloon', '#e8f0ee', '#0b5f66', `600 104px ${GEO}`, 0, (g, cut) => { ngon(g, 6, 50, 0.5236); cutOut(g, cut, () => ngon(g, 6, 33, 0.5236)); ngon(g, 6, 19, 0.5236); }), // cloud
  pombarra: B('Pombarra!', '#ff7a8a', '#fff9ec', `italic 900 100px ${SLAB}`, 0, (g, cut) => { disc(g, -2, 6, 42); cutOut(g, cut, () => { ringed(g, -2, 6, 34, 5); for (let i = 0; i < 4; i++) { g.save(); g.translate(-2, 6); g.rotate(i * 0.7854); g.fillRect(-2.2, -34, 4.4, 68); g.restore(); } }); g.beginPath(); g.moveTo(6, -36); g.quadraticCurveTo(18, -58, 46, -46); g.quadraticCurveTo(34, -28, 6, -36); g.fill(); }), // soda
  oskarune: B('OSKARUNE', '#efe7d6', '#2b2622', `400 90px ${SERIF}`, 0.2, (g) => { ringed(g, 0, 0, 42, 7); g.lineWidth = 6; g.beginPath(); g.moveTo(0, -30); g.lineTo(0, 3); g.lineTo(20, 15); g.stroke(); g.fillRect(-6, -52, 12, 9); }), // watches
  drumlark: B('drumlark', '#191a1f', '#ff6f3c', `800 104px ${WIDE}`, -0.02, (g) => { [36, 72, 98, 58, 28].forEach((h, i) => { g.beginPath(); g.roundRect(-48 + i * 21, -h / 2, 13, h, 6); g.fill(); }); }), // headphones
  okturra: B('OKTURRA', '#1f4d3a', '#f3e3b3', `500 94px ${SERIF}`, 0.08, (g, cut) => { ngon(g, 8, 50, 0.3927); cutOut(g, cut, () => { ngon(g, 8, 38, 0.3927); }); for (let i = 0; i < 8; i++) { g.save(); g.rotate(i * 0.7854); poly(g, [0, -32], [7, -10], [-7, -10]); g.restore(); } disc(g, 0, 0, 12); }), // bank
  dravink: B('DRAVINK', '#d9dde0', '#1d3fbf', `italic 900 104px ${COND}`, 0.04, (g) => { for (const x of [-48, -12]) poly(g, [x, -42], [x + 24, -42], [x + 60, 0], [x + 24, 42], [x, 42], [x + 34, 0]); }), // tools
  // teams
  korvantis: B('KORVANTIS', '#d9b98a', '#5a1220', `900 100px ${COND}`, 0.05, (g) => { poly(g, [-44, -48], [-20, -48], [-20, 48], [-44, 48]); poly(g, [-12, -4], [28, -48], [50, -48], [6, 4]); poly(g, [-12, 8], [4, 8], [50, 48], [24, 48]); }),
  helvarra: B('HELVARRA', '#8fd0f5', '#3d2318', `700 94px ${GEO}`, 0.06, (g, cut) => { g.beginPath(); g.moveTo(-42, -46); g.lineTo(42, -46); g.lineTo(42, 2); g.quadraticCurveTo(36, 36, 0, 50); g.quadraticCurveTo(-36, 36, -42, 2); g.closePath(); g.fill(); cutOut(g, cut, () => { poly(g, [-42, 6], [42, -36], [42, -16], [-40, 25]); }); }),
  kitsurano: B('KITSURANO', '#b4532a', '#f6ecd9', `800 98px ${WIDE}`, 0.03, (g, cut) => { poly(g, [-48, -48], [-18, -20], [18, -20], [48, -48], [42, 8], [0, 48], [-42, 8]); cutOut(g, cut, () => { poly(g, [-28, 0], [-8, 9], [-22, 13]); poly(g, [28, 0], [8, 9], [22, 13]); }); }),
  monteviro: B('Monteviro', '#a3e4c5', '#4b1438', `italic 700 106px ${SERIF}`, 0, (g, cut) => { poly(g, [-50, 40], [-8, -44], [14, 0], [24, -16], [50, 40]); cutOut(g, cut, () => poly(g, [-8, -30], [2, -8], [-6, -14], [-12, -4], [-18, -11])); }),
  solcassa: B('SOLCASSA', '#ffc61a', '#00606e', `900 98px ${GEO}`, 0.02, (g) => { g.beginPath(); g.arc(0, 26, 25, Math.PI, 0); g.fill(); for (let i = 0; i < 7; i++) { g.save(); g.translate(0, 26); g.rotate(-1.5708 + i * 0.5236); poly(g, [-6, -33], [6, -33], [0, -66]); g.restore(); } g.fillRect(-50, 32, 100, 9); }),
  thornavik: B('THORNAVIK', '#e3e9ec', '#c4106f', `800 96px ${COND}`, 0.1, (g) => { poly(g, [0, -50], [40, -8], [26, 4], [8, -16], [8, 50], [-8, 50], [-8, -16], [-26, 4], [-40, -8]); }),
  brunnakar: B('BRUNNAKAR', '#6b3f22', '#f8bccb', `900 94px ${SLAB}`, 0, (g) => { poly(g, [-40, -46], [24, -46], [44, -26], [24, -5], [-40, -5]); poly(g, [-40, 5], [30, 5], [50, 26], [30, 46], [-40, 46]); }),
  caldorane: B('Caldorane', '#0f3f3d', '#ffb02e', `italic 800 102px ${WIDE}`, 0, (g, cut) => { g.beginPath(); g.moveTo(4, -50); g.bezierCurveTo(10, -18, 40, -8, 36, 20); g.bezierCurveTo(32, 48, -30, 58, -36, 18); g.bezierCurveTo(-38, 0, -22, -10, -18, -26); g.bezierCurveTo(-8, -16, -6, -10, -4, -4); g.bezierCurveTo(6, -18, 6, -34, 4, -50); g.fill(); cutOut(g, cut, () => { g.beginPath(); g.moveTo(3, 8); g.bezierCurveTo(16, 22, 16, 40, 0, 40); g.bezierCurveTo(-16, 40, -14, 24, 3, 8); g.fill(); }); }),
  rakkoda: B('RAKKODA', '#b9a8ff', '#1f3d12', `900 100px ${GEO}`, 0.03, (g) => { for (const [x, y] of [[0, -27], [27, 0], [0, 27], [-27, 0]]) poly(g, [x, y - 23], [x + 23, y], [x, y + 23], [x - 23, y]); }),
  ironwren: B('IRONWREN', '#f1f2f0', '#b3161f', `italic 900 98px ${WIDE}`, 0.02, (g) => { poly(g, [-50, -14], [-18, -30], [6, -10], [50, -46], [22, 14], [-4, 26], [-14, 48], [-20, 18], [-34, 2]); }),
};
export const SPONSORS = ['tavrosk', 'volterrix', 'zuneska', 'orbantis', 'grindevar', 'zephrona', 'hexaloon', 'pombarra', 'oskarune', 'drumlark', 'okturra', 'dravink'];
// Our team first. `trio` is the car's body colour, its second colour and its pinstripe; `backers` sponsor that team.
export const TEAMS = [
  { id: 'takepole', trio: [0x5a0c9e, 0xff6a14, 0xfff1dc], backers: ['volterrix', 'orbantis', 'drumlark', 'tavrosk', 'zuneska'] },
  { id: 'korvantis', trio: [0x7a1228, 0xc98a3c, 0xfff1dc], backers: ['grindevar', 'okturra', 'oskarune', 'tavrosk', 'zuneska'] },
  { id: 'helvarra', trio: [0x1f7fc4, 0x3d2318, 0xf3f9ff], backers: ['zephrona', 'zuneska', 'hexaloon', 'tavrosk', 'dravink'] },
  { id: 'kitsurano', trio: [0x1d2b33, 0xc24a14, 0xf6ecd9], backers: ['dravink', 'pombarra', 'volterrix', 'tavrosk', 'drumlark'] },
  { id: 'monteviro', trio: [0x4b1438, 0x1f9c74, 0xeafff5], backers: ['oskarune', 'hexaloon', 'okturra', 'tavrosk', 'pombarra'] },
  { id: 'solcassa', trio: [0x006472, 0xe39c00, 0xfffbe8], backers: ['zephrona', 'orbantis', 'grindevar', 'tavrosk', 'hexaloon'] },
  { id: 'thornavik', trio: [0xc4106f, 0x262c31, 0xffffff], backers: ['orbantis', 'drumlark', 'dravink', 'tavrosk', 'volterrix'] },
  { id: 'brunnakar', trio: [0x4d2814, 0xe2688a, 0xfff0f3], backers: ['zuneska', 'grindevar', 'pombarra', 'tavrosk', 'oskarune'] },
  { id: 'caldorane', trio: [0x0b3a38, 0xe58a08, 0xfff3d8], backers: ['okturra', 'volterrix', 'zephrona', 'tavrosk', 'orbantis'] },
  { id: 'rakkoda', trio: [0x347a18, 0x7f68e6, 0xf6ffe9], backers: ['hexaloon', 'dravink', 'drumlark', 'tavrosk', 'okturra'] },
  { id: 'ironwren', trio: [0xc9ced3, 0xb3161f, 0x15171b], backers: ['dravink', 'grindevar', 'orbantis', 'tavrosk', 'volterrix'] },
];

export function mark(g, id, x, y, size, ink, cut) { g.save(); g.translate(x, y); g.scale(size / 100, size / 100); g.fillStyle = g.strokeStyle = ink || BRANDS[id].ink; g.lineJoin = 'round'; g.lineCap = 'round'; BRANDS[id].mark(g, cut); g.restore(); }
// Mark and name side by side (or stacked), scaled to fit a box. No `cut` = the background shows through the mark.
export function logo(g, id, x, y, w, h, { ink, cut, stack = false, markOnly = false, textOnly = false } = {}) {
  const b = BRANDS[id]; ink = ink || b.ink; if (markOnly) return mark(g, id, x, y, Math.min(w, h), ink, cut);
  g.save(); g.translate(x, y); g.font = b.font; g.letterSpacing = `${Math.round(b.spacing * 100)}px`; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = ink;
  const m = g.measureText(b.name), tw = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, up = m.actualBoundingBoxAscent, dn = m.actualBoundingBoxDescent, th = up + dn, cap = th, ms = textOnly ? 0 : stack ? cap * 1.7 : cap * 1.3, gap = textOnly ? 0 : cap * 0.34;
  const W = stack ? Math.max(tw, ms) : ms + gap + tw, H = stack ? ms + gap + th : Math.max(ms, th), k = Math.min(w / W, h / H); g.scale(k, k);
  if (stack) g.fillText(b.name, -tw / 2 + m.actualBoundingBoxLeft, H / 2 - dn); else g.fillText(b.name, -W / 2 + ms + gap + m.actualBoundingBoxLeft, (up - dn) / 2);
  g.letterSpacing = '0px'; if (ms) mark(g, id, stack ? 0 : -W / 2 + ms / 2, stack ? -H / 2 + ms / 2 : 0, ms, ink, cut); g.restore();
}

// Packs MediaPipe's canonical_face_model.obj (Apache-2.0) into public/facemesh.js: 468 points and 898 triangles.
// node tools/face-mesh.mjs canonical_face_model.obj
import { readFileSync, writeFileSync } from 'node:fs';
const v = [], f = []; for (const l of readFileSync(process.argv[2], 'utf8').split('\n')) { const p = l.trim().split(/\s+/); if (p[0] === 'v') v.push(...p.slice(1, 4).map((x) => Math.round(+x * 1000))); if (p[0] === 'f') f.push(...p.slice(1, 4).map((x) => parseInt(x) - 1)); }
if (v.length !== 1404 || f.length !== 2694) throw new Error('not the expected model');
const b64 = (a) => Buffer.from(Int16Array.from(a).buffer).toString('base64');
writeFileSync(new URL('../public/facemesh.js', import.meta.url), `// Made by tools/face-mesh.mjs from MediaPipe's canonical face model, Apache-2.0. Points in thousandths of a centimetre.
const un = (s) => new Int16Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
export const POINTS = un('${b64(v)}'), TRIS = un('${b64(f)}');
`);

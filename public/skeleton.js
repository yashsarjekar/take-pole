// The skeleton everybody in the game shares. They face +x, y is up, z is to their right. Metres.
// Used by the game and by tools/body.mjs, which sculpts the body around it.
import * as THREE from 'three';

// name, parent, place on the parent, and how it was turned when the body was sculpted (arms and legs a little apart, so nothing sticks together)
const SPLAY = 0.75, STEP = 0.1, both = (f) => [1, -1].flatMap((s) => f(s, s > 0 ? 'R' : 'L'));
export const BONES = [
  ['hips', null, [0, 0.94, 0]], ['spine', 'hips', [0, 0.05, 0]], ['chest', 'spine', [-0.005, 0.17, 0]], ['neck', 'chest', [-0.012, 0.35, 0]], ['skull', 'neck', [0.022, 0.15, 0]],
  ...both((s, k) => [
    ['cl' + k, 'chest', [0, 0.27, s * 0.03]], ['sh' + k, 'cl' + k, [0.005, -0.03, s * 0.155], [-s * SPLAY, 0, 0]], ['el' + k, 'sh' + k, [0, -0.285, 0], [0, 0, 0.18]], ['ha' + k, 'el' + k, [0, -0.265, 0]],
    ['f1' + k, 'ha' + k, [0, -0.092, 0]], ['f2' + k, 'f1' + k, [0, -0.04, 0]], ['th' + k, 'ha' + k, [0.026, -0.034, -s * 0.01]],
    ['hp' + k, 'hips', [0, -0.06, s * 0.09], [-s * STEP, 0, 0]], ['kn' + k, 'hp' + k, [0, -0.41, 0]], ['an' + k, 'kn' + k, [0, -0.4, 0], [s * STEP, 0, 0]], ['to' + k, 'an' + k, [0.115, -0.045, 0]],
  ]),
  // Helpers that turn half as far as their joint: they keep shoulders, elbows, hips and knees round when they bend
  ...both((s, k) => [['shH' + k, 'cl' + k, [0.005, -0.03, s * 0.155], [-s * SPLAY, 0, 0]], ['elH' + k, 'sh' + k, [0, -0.285, 0], [0, 0, 0.18]], ['hpH' + k, 'hips', [0, -0.06, s * 0.09], [-s * STEP, 0, 0]], ['knH' + k, 'hp' + k, [0, -0.41, 0]], ['haH' + k, 'el' + k, [0, -0.265, 0]]]),
];
export const INDEX = Object.fromEntries(BONES.map(([n], i) => [n, i]));
const HELP = both((s, k) => ['sh', 'el', 'hp', 'kn', 'ha'].map((j) => [INDEX[j + 'H' + k], INDEX[j + k]]));
export function makeSkeleton() {
  const root = new THREE.Group(), list = []; for (const [name, up, at, turn] of BONES) { const b = new THREE.Bone(); b.name = name; b.position.set(...at); if (turn) b.rotation.set(...turn); (up ? list[INDEX[up]] : root).add(b); list.push(b); }
  return { root, list, joint: Object.fromEntries(list.map((b) => [b.name, b])) };
}
const first = makeSkeleton(); first.root.updateMatrixWorld(true);
export const REST = first.list.map((b) => b.matrixWorld.clone()), INVERSE = REST.map((m) => m.clone().invert()), RESTQ = first.list.map((b) => b.quaternion.clone());
// Call after posing
export function halfway(list) { for (const [h, j] of HELP) list[h].quaternion.copy(RESTQ[j]).slerp(list[j].quaternion, 0.5); }

// Bends an arm or leg so its end reaches a point. a: shoulder or hip, b: elbow or knee, both in the space of a's parent. pole: where the elbow or knee points.
const D = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function reach(a, b, l1, l2, target, pole, knee) {
  D.copy(target).sub(a.position); const d = clamp(D.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9995); D.normalize();
  const A = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), B = Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  X.copy(pole).addScaledVector(D, -pole.dot(D)); if (X.lengthSq() < 1e-6) X.set(knee ? 1 : -1, 0, 0); X.normalize();
  Y.copy(D).multiplyScalar(Math.cos(A)).addScaledVector(X, Math.sin(A)); // along the upper bone
  X.addScaledVector(Y, -X.dot(Y)).normalize(); if (!knee) X.negate(); Y.negate(); Z.crossVectors(X, Y); M.makeBasis(X, Y, Z); a.quaternion.setFromRotationMatrix(M); b.rotation.set(0, 0, knee ? -B : B);
}

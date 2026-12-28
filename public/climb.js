// How a driver gets out of the car: hands on the halo, push up, stand on the seat, cheer, one leg over the halo onto the side of the car, then the other, turn and step down.
// Everything is in the car's own space (x forward, z to the driver's right, metres), so hands and feet stay on what they touch. Times are seconds since the car rolled into view.
import * as THREE from 'three';
import { reach, halfway } from './skeleton.js';
import { POSES } from './people.js';

// Smooth way through a list of [time, ...values]. Two equal values in a row mean "stay still", and it never swings past a value
function track(...keys) {
  const T = keys.map((k) => k[0]), V = keys.map((k) => k.slice(1)), n = T.length, dim = V[0].length, out = new Array(dim), D = V.map((_, i) => V[0].map((__, k) => { if (!i || i === n - 1) return 0; const a = (V[i][k] - V[i - 1][k]) / (T[i] - T[i - 1]), b = (V[i + 1][k] - V[i][k]) / (T[i + 1] - T[i]); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); }));
  return (t) => { let i = 0; while (i < n - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], u = Math.max(0, Math.min(1, (t - T[i]) / h)), u2 = u * u, u3 = u2 * u; for (let k = 0; k < dim; k++) out[k] = V[i][k] * (2 * u3 - 3 * u2 + 1) + V[i + 1][k] * (3 * u2 - 2 * u3) + h * (D[i][k] * (u3 - 2 * u2 + u) + D[i + 1][k] * (u3 - u2)); return out; };
}
export const OUT = 12.6; // by then the driver stands beside the car
const hip = track([4.15, 0.6, 0.35, 0], [4.8, 0.4, 0.42, 0], [5.45, 0.1, 0.8, 0], [6.05, 0.06, 1.12, 0], [7.6, 0.06, 1.12, 0], [8.05, 0.05, 1.1, 0.05], [8.5, 0.02, 1.14, -0.02], [8.95, 0.0, 1.2, -0.24], [9.4, 0.0, 1.4, -0.52], [9.9, 0.05, 1.38, -0.62], [10.35, 0.07, 1.16, -0.76], [10.8, 0.08, 0.92, -1.02], [11.1, 0.08, 0.8, -1.16], [11.75, 0.08, 0.932, -1.24]);
const yaw = track([7.8, 0], [8.7, 0.3], [9.4, 0.85], [10.2, 1.3], [11.2, 1.57]);
const lean = track([4.15, 0.88], [4.8, 0.42], [5.45, -0.24], [6.05, -0.04], [7.6, 0.04], [8.05, -0.22], [8.6, -0.34], [9.4, -0.24], [9.9, -0.26], [10.35, -0.5], [10.8, -0.4], [11.1, -0.48], [11.75, 0]);
const tilt = track([7.6, 0], [8.4, 0.14], [9.1, -0.1], [9.6, -0.14], [10.1, 0], [10.6, 0.08], [11.4, 0]); // sideways, away from the leg in the air
const twist = track([4.2, 0], [7.6, 0], [8.4, 0.18], [9.2, -0.1], [10.2, -0.22], [11.3, 0]);
const gaze = track([0, -0.75, 0], [3.6, -0.75, 0], [4.2, -0.6, 0.25], [5.4, 0.15, 0], [6.2, 0.22, 0], [7.4, 0.12, 0.3], [8.2, -0.5, 0.45], [9.0, -0.55, 0.3], [10.2, -0.62, 0], [11.0, -0.35, 0], [11.7, 0.08, 0]);
const feet = [
  track([4.1, 1.36, 0.44, -0.09, 0, 0.3], [4.85, 0.42, 0.36, -0.1, 0, 0], [5.3, 0.2, 0.33, -0.1, 0, 0], [7.95, 0.2, 0.33, -0.1, 0, 0], [8.25, 0.0, 0.76, -0.2, 0.1, -0.5], [8.55, -0.17, 1.02, -0.4, 0.4, -0.35], [8.9, -0.12, 0.69, -0.6, 0.65, 0], [10.1, -0.12, 0.69, -0.6, 0.65, 0], [10.4, -0.06, 0.62, -0.96, 1.2, -0.35], [10.8, -0.02, 0.075, -1.16, 1.68, 0], [11, -0.02, 0.07, -1.16, 1.68, 0]),
  track([4.1, 1.36, 0.44, 0.09, 0, 0.3], [4.85, 0.42, 0.36, 0.1, 0, 0], [5.3, 0.2, 0.33, 0.1, 0, 0], [8.55, 0.2, 0.33, 0.1, 0, 0], [8.95, 0.17, 0.5, 0.06, 0.12, -0.7], [9.28, 0.08, 0.82, -0.04, 0.3, -0.6], [9.52, 0.02, 1.08, -0.34, 0.7, -0.4], [9.88, 0.17, 0.69, -0.62, 1.15, 0], [10.62, 0.17, 0.69, -0.62, 1.15, 0], [10.9, 0.18, 0.52, -1.02, 1.35, -0.5], [11.25, 0.18, 0.075, -1.27, 1.46, 0], [11.4, 0.18, 0.07, -1.27, 1.46, 0]),
];
// wrist, how firmly it is held there (0 = the arm hangs or waves freely), finger curl
const hands = [
  track([3.45, 0.42, 0.66, -0.13, 1, 1.2], [3.95, 0.4, 0.86, -0.16, 1, 0.3], [4.4, 0.4, 1.035, -0.19, 1, 0.9], [5.7, 0.4, 1.035, -0.19, 1, 0.9], [6.2, 0.35, 1.2, -0.3, 0, 0.6], [9.3, -0.3, 1.1, -0.4, 0, 0.5]),
  track([3.5, 0.42, 0.66, 0.13, 1, 1.2], [4.0, 0.4, 0.86, 0.16, 1, 0.3], [4.45, 0.4, 1.035, 0.19, 1, 0.9], [5.75, 0.4, 1.035, 0.19, 1, 0.9], [6.25, 0.35, 1.2, 0.3, 0, 0.6], [7.8, 0.4, 1.2, 0.2, 0, 0.4], [8.15, 0.39, 1.035, 0.17, 1, 0.9], [9.1, 0.39, 1.035, 0.17, 1, 0.9], [9.45, 0.4, 1.25, -0.2, 0, 0.5], [9.65, 0.34, 1.18, -0.3, 0, 0.4], [10.12, 0.22, 1.03, -0.31, 1, 0.9], [10.42, 0.22, 1.03, -0.31, 1, 0.9], [10.95, 0.35, 1.05, -0.75, 0, 0.5]),
];
const FREE = [[5.9, { arm: [[0.5, 0.4, 0.9], [0.5, 0.4, 0.9]], grip: 0.5 }], [6.45, { arm: POSES.cheer.arm, grip: 1.35 }], [7.35, { arm: POSES.cheer.arm, grip: 1.35 }], [7.95, { arm: [[0.45, 0.65, 0.7], [0.5, 0.45, 0.7]], grip: 0.4 }], [9.0, { arm: [[0.3, 0.95, 0.5], [0.4, 0.5, 0.7]], grip: 0.4 }], [9.9, { arm: [[0.25, 0.7, 0.6], [0.45, 0.6, 0.6]], grip: 0.4 }], [10.9, { arm: [[0.35, 0.75, 0.7], [0.4, 0.75, 0.7]], grip: 0.4 }], [11.7, { arm: POSES.stand.arm, grip: 0.45 }]];

const v = new THREE.Vector3(), pole = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), inv = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), a0 = new THREE.Quaternion(), b0 = new THREE.Quaternion(), c0 = new THREE.Quaternion(), clamp = (x) => Math.max(0, Math.min(1, x)), s3 = (x) => x * x * (3 - 2 * x);
const own = (j) => j.matrixWorld; // P.group must be the car's space when this runs; its own place in the world is taken out below
// Puts the driver where they are t seconds in. P.group should sit exactly where the car does
export function climb(P, t) {
  const { hips, spine, chest, neck, J, group } = P, h = hip(t), y = yaw(t)[0], l = lean(t)[0], s = tilt(t)[0], w = twist(t)[0];
  hips.position.set(h[0], h[1], h[2]); hips.quaternion.setFromEuler(e.set(s * 0.5, y - w * 0.5, l * 0.45, 'YXZ')); spine.quaternion.setFromEuler(e.set(-s * 0.7, w * 0.8, l * 0.25, 'YXZ')); chest.quaternion.setFromEuler(e.set(-s * 0.5, w * 0.7, l * 0.3, 'YXZ'));
  const g = gaze(t); neck.quaternion.setFromEuler(e.set(0, g[1] * 0.5, g[0] * 0.5, 'YXZ')); J.skull.quaternion.setFromEuler(e.set(0, g[1] * 0.5, g[0] * 0.5, 'YXZ'));
  let i = 0; while (i < FREE.length - 2 && t > FREE[i + 1][0]) i++; const [ta, A] = FREE[i], [tb, B] = FREE[i + 1], k = s3(clamp((t - ta) / (tb - ta))), pump = t > 6.3 && t < 7.5 ? Math.sin((t - 6.3) * 10.5) * 0.16 * Math.min(1, (7.5 - t) * 4) : 0;
  group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert(); const space = (j) => m.multiplyMatrices(inv, own(j)); // joint → car
  P.legs.forEach(({ hp, kn, an, to, s: sd }, n) => { const f = feet[n](t), fy = f[3], fp = f[4]; space(hips).decompose(X, up, Z); v.set(f[0], f[1], f[2]).applyMatrix4(m.invert()); const py = (fy + y) / 2 - sd * 0.22 * clamp((t - 5) * 2); pole.set(Math.cos(py), 0.25, -Math.sin(py)).applyQuaternion(up.invert()); reach(hp, kn, 0.41, 0.4, v, pole, true); hp.updateMatrixWorld(true);
    space(kn).decompose(X, up, Z); an.quaternion.copy(up.invert()).multiply(q.setFromEuler(e.set(0, fy, fp, 'YXZ'))); to.quaternion.setFromEuler(e.set(0, 0, Math.max(0, -fp) * 0.5)); });
  P.arms.forEach(({ cl, sh, el, ha, f1, f2, th, s: sd }, n) => { const d = hands[n](t), hold = s3(clamp(d[3])), [fa, oa, ea] = A.arm[n], [fb, ob, eb] = B.arm[n], f = fa + (fb - fa) * k + pump, o = oa + (ob - oa) * k, el0 = ea + (eb - ea) * k - pump * 1.2, grip = hold * d[4] + (1 - hold) * (A.grip + (B.grip - A.grip) * k);
    cl.quaternion.setFromEuler(e.set(-sd * Math.max(0, f - 1.1) * 0.24 * (1 - hold), 0, 0, 'XYZ')); sh.quaternion.setFromEuler(e.set(-sd * o, 0, f, 'XYZ')); el.quaternion.setFromEuler(e.set(0, 0, el0)); ha.quaternion.setFromEuler(e.set(0, sd * 0.35, 0.05));
    if (hold > 0.001) { a0.copy(sh.quaternion); b0.copy(el.quaternion); c0.copy(ha.quaternion); cl.updateMatrixWorld(true); space(cl).decompose(X, up, Z); v.set(d[0], d[1], d[2]).applyMatrix4(m.invert()); pole.set(-0.75, -0.35, sd * 0.75).applyAxisAngle(Y.set(0, 1, 0), y).applyQuaternion(up.invert()); reach(sh, el, 0.285, 0.265, v, pole, false); q.copy(sh.quaternion); sh.quaternion.copy(a0).slerp(q, hold); q.copy(el.quaternion); el.quaternion.copy(b0).slerp(q, hold); sh.updateMatrixWorld(true);
      // Palm on the tube, fingers over its outside
      const wheel = clamp((4.15 - t) * 2); Y.set(-0.35 - 0.5 * wheel, 0.45 - 0.2 * wheel, -sd * 0.8 * (1 - wheel)); if (t > 9.5) Y.set(0.1, 0.45, 0.85); Y.normalize(); Z.set(0, 1, 0).multiplyScalar(sd); if (wheel > 0) Z.lerp(v.set(0, 0.2, 1), wheel); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z); m.makeBasis(X, Y, Z); q.setFromRotationMatrix(m); space(el).decompose(X, up, Z); q.premultiply(up.invert()); ha.quaternion.copy(c0).slerp(q, hold); }
    f1.quaternion.setFromEuler(e.set(sd * grip, 0, 0)); f2.quaternion.setFromEuler(e.set(sd * grip * 1.3, 0, 0)); th.quaternion.setFromEuler(e.set(sd * grip * 0.3, 0, -grip * 0.25)); });
  halfway(P.list);
}

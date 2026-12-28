// Light worked out from the finished picture and its depth: ground light bouncing onto things nearby, soft darkening in corners, small shadows right where
// things touch the ground, and mirror images on wet asphalt. Everything is done at less than half size and laid over the full picture at the end.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const COMMON = `varying vec2 vUv; uniform sampler2D tC, tD; uniform mat4 P, iP, V, iV; uniform vec2 px;
  vec3 at(vec2 u, float z){ vec4 p = iP * vec4(vec3(u, z) * 2. - 1., 1.); return p.xyz / p.w; }
  float dep(vec2 u){ return textureLod(tD, u, 0.).x; } float far(float z){ return P[3][2] / (z * 2. - 1. + P[2][2]); } /* metres in front of the camera */
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;
const BOUNCE = `uniform vec3 sun; uniform float dry;
  void main(){ float z = dep(vUv); if (z < .1 || z > .99999) { gl_FragColor = vec4(0., 0., 0., 1.); return; } vec3 p = at(vUv, z); float dist = -p.z; if (dist > 140.) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
    vec2 ex = vec2(px.x, 0.), ey = vec2(0., px.y); float zl = dep(vUv - ex), zr = dep(vUv + ex), zd = dep(vUv - ey), zu = dep(vUv + ey);
    vec3 dx = abs(zl - z) < abs(zr - z) ? p - at(vUv - ex, zl) : at(vUv + ex, zr) - p, dy = abs(zd - z) < abs(zu - z) ? p - at(vUv - ey, zd) : at(vUv + ey, zu) - p, n = normalize(cross(dx, dy));
    vec2 cell = mod(floor(gl_FragCoord.xy), 4.); float a0 = (cell.x + cell.y * 4. + .5) / 16., j = fract((cell.x * 4. + cell.y) / 16. + .53 * a0), ao = 0.; vec3 gi = vec3(0.); float rad = clamp(1.6 * P[1][1] * .5 / dist, 4. * px.y, .22);
    for (int s = 0; s < 4; s++) { float a = (float(s) + a0) * 1.5707963; vec2 dir = vec2(cos(a) * px.x / px.y, sin(a)) * rad; float top = .08; for (int i = 0; i < 4; i++) { float r = (float(i) + .25 + j * .75) / 4.; vec2 u = vUv + dir * r * r; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) break; float q = dep(u); if (q < .1 || q > .99999) continue;
        vec3 v = at(u, q) - p; float l = length(v), fall = clamp(1. - l / 2.6, 0., 1.), c = dot(n, v) / max(l, .001); if (c * fall > top) { gi += min(textureLod(tC, u, 0.).rgb, 3.) * (c * fall - top); top = c * fall; } } ao += top - .08; }
    float shade = 1.; if (dist < 45. && dry > .2 && dot(n, sun) > .12) { float L = min(.55, .1 + dist * .03), h = 0.; for (int i = 0; i < 7; i++) { vec3 q = p + n * .012 * (1. + dist * .12) + sun * L * (float(i) + j) / 7.; vec4 c = P * vec4(q, 1.); vec2 u = c.xy / c.w * .5 + .5; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) break; float w = dep(u); if (w < .1) continue; float g = -q.z - far(w); if (g > .012 + dist * .0012 && g < .32) { h = 1. - float(i) / 9.; break; } } shade = 1. - h * .5 * dry * smoothstep(45., 25., dist); }
    float fade = smoothstep(140., 70., dist); gl_FragColor = vec4(gi * .25 * fade, mix(1., clamp(1. - ao * .25 * 1.25, .25, 1.), fade) * shade); }`;
const SMOOTH = `uniform sampler2D tG; void main(){ float d = far(dep(vUv)), w = 0.; vec4 s = vec4(0.); for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) { vec2 u = vUv + (vec2(x, y) + .5) * px; float k = exp(-abs(far(dep(u)) - d) * 14. / (1. + d * .12)) + .0001; s += textureLod(tG, u, 0.) * k; w += k; } gl_FragColor = s / w; }`;
// Wet asphalt marks its pixels in the picture's alpha (see world.js), so only the road reflects
const MIRROR = `uniform float time;
  float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); } float fbm(vec2 p){ return vn(p)*.5 + vn(p*2.3+7.)*.3 + vn(p*5.1+3.)*.2; }
  void main(){ gl_FragColor = vec4(0.); float a = textureLod(tC, vUv, 0.).a, z = dep(vUv); if (a < .59 || a > .995 || z < .1) return; vec3 p = at(vUv, z), v = normalize(p); if (-p.z > 220.) return; vec2 w = (iV * vec4(p, 1.)).xz;
    float puddle = 1. - smoothstep(.35, .7, fbm(w * .21)), j = ign(gl_FragCoord.xy), rough = mix(.055, .012, puddle); vec2 rip = (vec2(vn(w * 7. + time * 3.), vn(w * 7. + 31. - time * 3.)) - .5) * .02;
    vec3 up = normalize((V * vec4(rip.x, 1., rip.y, 0.)).xyz), side = normalize(cross(v, up)), n = normalize(up + cross(side, up) * (j - .5) * rough * 2.), r = reflect(v, n); if (r.z > .2) return; float F = .06 + .94 * pow(1. - clamp(-dot(v, up), 0., 1.), 3.6);
    float t = .12 + .1 * j, st = .16, was = 0.; vec2 u; bool hit = false; for (int i = 0; i < STEPS; i++) { vec3 q = p + r * t; vec4 c = P * vec4(q, 1.); if (c.w <= 0.) break; u = c.xy / c.w * .5 + .5; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) break; float s = dep(u), g = -q.z - far(s); if (s > .1 && g > 0. && g < st * 1.6 + .6 && s < .99999) { hit = true; break; } was = t; t += st; st *= GROW; }
    if (!hit) return; float lo = was, hi = t; for (int i = 0; i < 5; i++) { float m = (lo + hi) * .5; vec3 q = p + r * m; vec4 c = P * vec4(q, 1.); u = c.xy / c.w * .5 + .5; if (-q.z - far(dep(u)) > 0.) hi = m; else lo = m; }
    vec2 e = smoothstep(vec2(0.), vec2(.09), u) * smoothstep(vec2(0.), vec2(.09), 1. - u); float k = e.x * e.y * smoothstep(110., 40., t) * F * mix(.5, 1., puddle) * min(1., (1. - a) / .4); gl_FragColor = vec4(min(textureLod(tC, u, 0.).rgb, 6.) * k, k); }`;
const LAY = `uniform sampler2D tG, tR; uniform float bounce, mirror; void main(){ vec4 c = textureLod(tC, vUv, 0.); float z = dep(vUv); gl_FragColor = c; if (z < .1 || z > .99999) return;
    if (bounce > 0.) { vec4 g = textureLod(tG, vUv, 0.); c.rgb = c.rgb * mix(1., g.a, bounce) + g.rgb * bounce * c.rgb / (c.rgb + .55); }
    if (mirror > 0. && c.a > .59) { vec4 r = vec4(0.); for (int i = -3; i <= 3; i++) r += textureLod(tR, vUv + vec2((abs(float(i)) - 1.5) * .5, float(i)) * px, 0.) * (1. - abs(float(i)) * .2); r /= 4.6; c.rgb = c.rgb * (1. - .8 * clamp(r.a, 0., 1.)) + r.rgb * 1.15; }
    gl_FragColor = c; }`;

export class Light {
  constructor(renderer, camera, sunDir, phone) {
    Object.assign(this, { renderer, camera, sunDir, phone, bounce: phone ? 0 : 1, ready: false, w: 4, h: 4 }); const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.g = rt(); this.g2 = rt(); this.r = rt(); this.out = rt(); const base = { tC: { value: null }, tD: { value: null }, P: { value: null }, iP: { value: null }, V: { value: null }, iV: { value: null }, px: { value: new THREE.Vector2() } }; this.base = base; this.full = { value: new THREE.Vector2() };
    const q = (frag, u = {}, defines = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { ...base, ...u }, defines, vertexShader: VS, fragmentShader: COMMON + frag, depthTest: false, depthWrite: false, blending: THREE.NoBlending }));
    this.u = { sun: { value: new THREE.Vector3() }, dry: { value: 1 }, time: { value: 0 }, tG: { value: null }, tR: { value: this.r.texture }, bounce: { value: 1 }, mirror: { value: 0 } }; const { sun, dry, time, tG, tR, bounce, mirror } = this.u;
    this.qB = q(BOUNCE, { sun, dry }); this.qS = q(SMOOTH, { tG: { value: this.g.texture } }); this.qM = q(MIRROR, { time }, phone ? { STEPS: 20, GROW: '1.34' } : { STEPS: 34, GROW: '1.17' }); this.qL = q(LAY, { tG: { value: this.g2.texture }, tR, bounce, mirror });
  }
  async compile() { const c = new THREE.Camera(); for (const q of [this.qM, this.qL, ...(this.phone ? [] : [this.qB, this.qS])]) { const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), q.material)); await this.renderer.compileAsync(s, c); } this.ready = true; }
  setSize(x, y) { const w = Math.ceil(x * 0.42), h = Math.ceil(y * 0.42); this.g.setSize(w, h); this.g2.setSize(w, h); this.r.setSize(w, h); this.out.setSize(x, y); this.base.px.value.set(1 / w, 1 / h); }
  // Returns the picture to go on with: the same one if there is nothing to add
  render(raw, wet, now) {
    const mirror = wet > 0.04, bounce = this.bounce > 0; if (!this.ready || (!mirror && !bounce)) return raw.texture;
    const b = this.base, c = this.camera, r = this.renderer, go = (q, t) => { r.setRenderTarget(t); q.render(r); }; b.tC.value = raw.texture; b.tD.value = raw.depthTexture; b.P.value = c.projectionMatrix; b.iP.value = c.projectionMatrixInverse; b.V.value = c.matrixWorldInverse; b.iV.value = c.matrixWorld;
    this.u.sun.value.copy(this.sunDir).transformDirection(c.matrixWorldInverse); this.u.dry.value = Math.max(0, 1 - wet * 1.6); this.u.time.value = now; this.u.bounce.value = this.bounce; this.u.mirror.value = mirror ? 1 : 0;
    if (bounce) { go(this.qB, this.g); go(this.qS, this.g2); } if (mirror) go(this.qM, this.r); go(this.qL, this.out); return this.out.texture;
  }
}

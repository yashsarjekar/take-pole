// Volumetric clouds. Rays are marched through a real layer of cloud 1.4 to 3.4 km up, with sunlight worked out inside it. That is far too much work
// for every pixel of every frame, so the result is kept on a picture of the whole sky, which is redrawn a small tile at a time and faded from one state to the next.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
// A block of seamless 3D noise: billowy shapes in red, three sizes of cells in green, blue and alpha
const NOISE = `varying vec2 vUv; uniform float z;
  vec3 h3(vec3 p, float n){ p = mod(p, n); p = vec3(dot(p, vec3(127.1,311.7,74.7)), dot(p, vec3(269.5,183.3,246.1)), dot(p, vec3(113.5,271.9,124.6))); return fract(sin(p) * 43758.5453); }
  float gn(vec3 p, float n){ vec3 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.); float r = 0.; for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, (k >> 1) & 1, k >> 2), w = mix(1. - u, u, o); r += dot(h3(i + o, n) * 2. - 1., f - o) * w.x * w.y * w.z; } return r; }
  float cell(vec3 p, float n){ p *= n; vec3 i = floor(p), f = fract(p); float d = 9.; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int k = -1; k < 2; k++) { vec3 o = vec3(x, y, k), q = o + h3(i + o, n) - f; d = min(d, dot(q, q)); } return 1. - min(1., d); }
  void main(){ vec3 p = vec3(vUv, z); float a = .5, s = 0., n = 4.; for (int i = 0; i < 5; i++) { s += a * gn(p * n, n); a *= .55; n *= 2.; }
    float w4 = cell(p, 4.), w8 = cell(p, 8.), w16 = cell(p, 16.), w = w4 * .625 + w8 * .25 + w16 * .125, b = clamp(s * .9 + .5, 0., 1.); gl_FragColor = vec4(clamp(mix(b, w, .5) * 1.12 - .06, 0., 1.), w8, w16, cell(p, 26.)); }`;
const MARCH = `precision highp sampler3D; varying vec2 vUv; uniform sampler3D n; uniform vec3 sun, haze; uniform float time, cover; uniform vec2 size;
  const float R = 6360000., LOW = 1400., TOP = 3400.;
  float remap(float v, float a, float b){ return clamp((v - a) / (b - a), 0., 1.); }
  float dens(vec3 p, float h, bool fine){ vec3 q = p + vec3(time * 14., 0., time * 6.); float wide = texture(n, vec3(q.xz / 41000., .21)).r, near = texture(n, vec3(q.zx / 17000., .63)).r, c = clamp(cover + (wide * .6 + near * .4 - .5) * 1.5 * (1. - cover * .6), 0., 1.);
    float shape = smoothstep(0., .1, h) * smoothstep(1., .25 + .3 * near, h), b = texture(n, q / vec3(5200., 4600., 5200.)).r, d = remap(b * shape, 1. - c * .82, 1.) ; if (d <= 0. || !fine) return d;
    vec3 e = texture(n, q / 1500. + b * .2).gba, e2 = texture(n, q / 420.).gba; float f = dot(e, vec3(.5, .3, .2)) * .7 + dot(e2, vec3(.5, .3, .2)) * .3; return remap(d, mix(f, 1. - f, clamp(h * 6., 0., 1.)) * .5, 1.); }
  float hg(float c, float g){ return (1. - g * g) / (12.566 * pow(1. + g * g - 2. * g * c, 1.5)); }
  void main(){ float y = vUv.y * vUv.y, az = vUv.x * 6.2831853, r = sqrt(1. - y * y); vec3 d = vec3(cos(az) * r, y, sin(az) * r);
    float a = 2. * LOW / (y + sqrt(y * y + 2. * LOW / R)), b = min(2. * TOP / (y + sqrt(y * y + 2. * TOP / R)), a + 26000.), ds = (b - a) / float(STEPS), j = fract(52.9829189 * fract(dot(floor(vUv * size), vec2(.06711056, .00583715)))), t = a + ds * j, T = 1., far = 0., sumW = 0.; vec3 L = vec3(0.);
    float c = dot(d, sun), ph = mix(hg(c, .78), hg(c, -.18), .55) + .035; vec3 S = vec3(4.6, 4.3, 3.9) * 5.2;
    for (int i = 0; i < STEPS; i++) { vec3 p = d * t; float H = t * y + t * t * r * r / (2. * R), h = (H - LOW) / (TOP - LOW); p.y = H; float k = dens(p, h, true);
      if (k > .002) { float o = 0., l = 60.; vec3 q = p; for (int m = 0; m < 4; m++) { q += sun * l; o += dens(q, (q.y - LOW) / (TOP - LOW), m < 1) * l; l *= 2.; }
        float x = k * .034, lit = exp(-o * .017) * .7 + exp(-o * .0035) * .3, edge = 1. - .62 * exp(-k * 9.), w = T * (1. - exp(-x * ds)); vec3 amb = mix(vec3(.52, .57, .62), vec3(.85, 1., 1.25), clamp(h * 1.2, 0., 1.)); L += w * (S * lit * edge * ph + amb * (.45 + .55 * h)); far += w * t; sumW += w; T *= exp(-x * ds); if (T < .012) break; }
      t += ds; }
    float A = 1. - T, f = exp(-(sumW > 0. ? far / sumW : a) / 30000.); f = mix(1., f, .92); gl_FragColor = vec4(mix(haze * A, L, f) , A); }`;

export function makeClouds(renderer, sunDir, haze, phone) {
  const W = phone ? 1024 : 2048, H = phone ? 320 : 640, TX = 16, TY = 10, N = phone ? 48 : 80, rts = [0, 1, 2].map(() => { const t = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter }); t.texture.wrapS = THREE.RepeatWrapping; t.scissorTest = true; return t; });
  const box = new THREE.WebGL3DRenderTarget(N, N, N, { depthBuffer: false }); Object.assign(box.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const noise = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { z: { value: 0 } }, vertexShader: VS, fragmentShader: NOISE, depthTest: false, depthWrite: false }));
  const u = { n: { value: box.texture }, sun: { value: sunDir }, haze: { value: haze }, time: { value: 0 }, cover: { value: 0.33 }, size: { value: new THREE.Vector2(W, H) } }, march = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, defines: { STEPS: phone ? 36 : 52 }, vertexShader: VS, fragmentShader: MARCH, depthTest: false, depthWrite: false }));
  const out = { a: { value: rts[0].texture }, b: { value: rts[1].texture }, mixed: { value: 0 }, show: { value: 0 } }; let slice = 0, tile = 0, turn = 0, clock = 40, ready = false;
  return { out, ready: () => ready, compile: async () => { const c = new THREE.Camera(); for (const q of [noise, march]) { const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), q.material)); await renderer.compileAsync(s, c); } ready = true; },
    // A little of the work each frame. wet: how wet the road is; more rain, more cloud
    update(dt, wet, all) {
      if (!ready) return; clock += dt; const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false;
      if (slice < N) { for (let k = 0; k < (all ? N : 4) && slice < N; k++, slice++) { noise.material.uniforms.z.value = (slice + 0.5) / N; renderer.setRenderTarget(box, slice); noise.render(renderer); } renderer.setRenderTarget(old); renderer.autoClear = ac; return; }
      do { const rt = rts[(turn + 2) % 3]; if (!tile) { u.time.value = clock + (TX * TY) / 60; u.cover.value = 0.33 + 0.6 * Math.min(1, wet * 1.5); }
        const k = (tile * 67) % (TX * TY); rt.scissor.set((k % TX) * W / TX, Math.floor(k / TX) * H / TY, W / TX, H / TY); renderer.setRenderTarget(rt); march.render(renderer);
        if (++tile === TX * TY) { tile = 0; turn++; out.a.value = rts[turn % 3].texture; out.b.value = rts[(turn + 1) % 3].texture; } } while (all && turn < 3);
      out.mixed.value = tile / (TX * TY); if (turn >= 2) out.show.value = Math.min(1, out.show.value + (all ? 1 : dt / 2.5));
      renderer.setRenderTarget(old); renderer.autoClear = ac; } };
}
// For the sky's own shader: d is the direction looked at
export const CLOUDS = 'uniform sampler2D cA, cB; uniform float cMix, cShow; vec4 clouds(vec3 d){ float el = max(d.y, 0.); vec2 q = vec2(fract(atan(d.z, d.x) * .15915494), clamp(sqrt(el), .002, .998)); return mix(textureLod(cA, q, 0.), textureLod(cB, q, 0.), cMix); }';

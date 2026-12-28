import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
// Per-pixel motion blur from depth reprojection. The player car writes alpha 0 so it stays sharp.
export class MotionBlur extends Pass {
  constructor(camera) {
    super(); this.camera = camera; this.prev = null; this.shutter = 0.006; this.vp = new THREE.Matrix4();
    this.u = { tDiffuse: { value: null }, tDepth: { value: null }, inv: { value: new THREE.Matrix4() }, last: { value: new THREE.Matrix4() }, k: { value: 0 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, depthTest: false, depthWrite: false, fragmentShader: `
      varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform mat4 inv, last; uniform float k;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        float z = texture2D(tDepth, vUv).x; if (k <= 0. || c.a < .5 || z < .1) { // below .1 is the cockpit, see Picture
          gl_FragColor = vec4(c.rgb, 1.); return; }
        vec4 w = inv * vec4(vec3(vUv, z) * 2. - 1., 1.); w /= w.w;
        vec4 q = last * w; vec2 vel = (vUv - (q.xy / q.w * .5 + .5)) * k; float l = length(vel); if (l > .045) vel *= .045 / l;
        if (q.w <= 0. || l < .0006) { gl_FragColor = vec4(c.rgb, 1.); return; }
        vec3 sum = min(c.rgb, 12.); float n = 1., j = h(gl_FragCoord.xy) - .5;
        for (int i = -4; i <= 4; i++) { if (i == 0) continue; vec2 at = clamp(vUv + vel * (float(i) + j) / 8., .001, .999); vec4 s = texture2D(tDiffuse, at); float g = step(.5, s.a) * step(.1, texture2D(tDepth, at).x); /* never smear the car or cockpit into the road */ sum += min(s.rgb, 12.) * g; n += g; }
        gl_FragColor = vec4(sum / n, 1.);
      }` }));
  }
  cut() { this.prev = null; }
  render(renderer, write, read, dt, tex = read.texture) {
    this.vp.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.u.tDiffuse.value = tex; this.u.tDepth.value = read.depthTexture;
    this.u.inv.value.copy(this.vp).invert(); this.u.last.value.copy(this.prev || this.vp);
    this.u.k.value = this.prev && dt > 0 ? Math.min(1.2, this.shutter / dt) : 0;
    (this.prev ||= new THREE.Matrix4()).copy(this.vp);
    renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
}
// The whole picture: scene, cockpit, motion blur, glow, then tone and finish in one last step.
// Edges are smoothed once, in the first buffer only, and the glow is worked out at half size: that is most of the cost on a laptop.
export class Picture {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera, seat: null, seatCam: null, light: null, wet: 0, lite: false, pr: 1, w: 4, h: 4 });
    this.raw = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2, depthTexture: new THREE.DepthTexture(4, 4) }); this.mid = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.blur = new MotionBlur(camera); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.1, 0.5, 3.5);
    this.u = { tDiffuse: { value: null }, t: { value: 0 }, px: { value: new THREE.Vector2() }, crisp: { value: 0 }, toneMappingExposure: { value: 1 } };
    this.end = new FullScreenQuad(new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: 'in vec3 position; in vec2 uv; out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; in vec2 vUv; out vec4 col; uniform sampler2D tDiffuse; uniform float t, crisp; uniform vec2 px;
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + t) * 43758.5453); }
      vec3 tone(vec3 c){ return sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.)).rgb; }
      void main(){
        vec2 d = vUv - .5; float r = dot(d, d); vec3 c = tone(texture(tDiffuse, vUv).rgb);
        if (crisp > 0.) { vec3 a = tone(texture(tDiffuse, vUv + vec2(px.x, 0.)).rgb), b = tone(texture(tDiffuse, vUv - vec2(px.x, 0.)).rgb), e = tone(texture(tDiffuse, vUv + vec2(0., px.y)).rgb), f = tone(texture(tDiffuse, vUv - vec2(0., px.y)).rgb);
          vec3 lo = min(c, min(min(a, b), min(e, f))), hi = max(c, max(max(a, b), max(e, f))); c = clamp(c + (c * 4. - a - b - e - f) * crisp, lo - .035, hi + .035); } // a little past its neighbours, never enough for a halo
        float l = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(l), c, .92); c = mix(c, c * c * (3. - 2. * c), .28);
        c += mix(vec3(-.008,.002,.014), vec3(.016,.006,-.012), smoothstep(.1,.8,l)); c *= 1. - r * .5; c += (h(gl_FragCoord.xy) - .5) * .01; col = vec4(c, 1.); }` }));
  }
  setSize(w, h, pr) { Object.assign(this, { w, h, pr }); const x = Math.floor(w * pr), y = Math.floor(h * pr); this.raw.setSize(x, y); this.mid.setSize(x, y); this.light?.setSize(x, y); this.bloom.setSize(Math.ceil(x / 2), Math.ceil(y / 2)); this.u.px.value.set(1 / x, 1 / y); }
  // lite: for computers that are still slow at the smallest size
  setLite(on) { if (this.lite === on) return; this.lite = on; this.raw.samples = on ? 0 : 2; this.raw.dispose(); }
  finish(tex, now, crisp) { const r = this.renderer; this.u.tDiffuse.value = tex; this.u.t.value = now; this.u.crisp.value = crisp; this.u.toneMappingExposure.value = r.toneMappingExposure; r.setRenderTarget(null); this.end.render(r); }
  render(dt, now = 0) {
    const r = this.renderer; r.setRenderTarget(this.raw); r.render(this.scene, this.camera);
    // The cockpit gets its own slice of depth right in front of the world, so it never clips into the track and the blur can tell it apart
    if (this.seat) { const a = r.autoClear, g = r.getContext(); r.autoClear = false; g.depthRange(0, 0.09); r.render(this.seat, this.seatCam); g.depthRange(0, 1); r.autoClear = a; }
    this.blur.render(r, this.mid, this.raw, dt, this.light && !this.lite ? this.light.render(this.raw, this.wet, (performance.now() / 1000) % 1000) : undefined); if (!this.lite) this.bloom.render(r, null, this.mid, dt, false); this.finish(this.mid.texture, now, this.pr < devicePixelRatio ? 0.34 : 0.2);
  }
  // A scene without movement effects, such as the garage
  still(scene, cam, now) { const r = this.renderer; r.setRenderTarget(this.raw); r.render(scene, cam); this.finish(this.raw.texture, now, 0.2); }
}
// Marks a material's pixels as "do not blur"
export function sharp(mat) { mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a = 0.;'); }; mat.customProgramCacheKey = () => 'sharp'; return mat; }

// Soft particles: dust on grass, tyre smoke, sparks
export function makeParticles(scene) {
  const N = 700, P = new Float32Array(N * 3), C = new Float32Array(N * 4), S = new Float32Array(N), live = Array.from({ length: N }, () => ({ life: 0 }));
  const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', P, 3], ['col', C, 4], ['size', S, 1]]) g.setAttribute(k, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 700 } }, vertexShader: 'attribute vec4 col; attribute float size; uniform float h; varying vec4 vC; void main(){ vC = col; vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; gl_PointSize = min(420., size * h / max(.4, -p.z)); }', fragmentShader: 'varying vec4 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = vC.a * smoothstep(1., .1, r); if (a < .004) discard; gl_FragColor = vec4(vC.rgb, a); }' });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts); let head = 0;
  return {
    emit(x, y, z, vx, vy, vz, size, grow, life, rgb, a, grav = 0) { live[head] = { x, y, z, vx, vy, vz, size, grow, life, t: life, rgb, a, grav }; head = (head + 1) % N; },
    clear() { for (const p of live) p.life = 0; },
    update(dt, hpx) {
      m.uniforms.h.value = hpx;
      live.forEach((p, i) => { if (p.life <= 0) { S[i] = 0; C[i * 4 + 3] = 0; return; } p.life -= dt; const d = Math.exp(-dt * (p.grav ? 0.3 : 1.8)); p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.grav * dt; p.x += p.vx * dt; p.y = Math.max(0.03, p.y + p.vy * dt); p.z += p.vz * dt; p.size += p.grow * dt; P.set([p.x, p.y, p.z], i * 3); C.set([...p.rgb, p.a * Math.max(0, p.life / p.t)], i * 4); S[i] = p.size; });
      for (const k in g.attributes) g.attributes[k].needsUpdate = true;
    },
  };
}

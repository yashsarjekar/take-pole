// Everything you hear. The car comes from engine.js, the world around it from ambient.js; this file mixes them live. No recordings are used.
import { RPMS, engineLoop, blend, crashSound, popSound, shiftSound, scrapeLoop, roomTail } from './engine.js';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const REV = { idle: 4200, max: 12200 };
// Eight gears; the number is the speed (m/s) at which each one reaches the limiter. The engine turns in step with the wheels,
// so changing up drops the revs by exactly the difference between the two ratios.
export const TOP = [0, 21, 30, 39.5, 49, 59, 69.5, 80.5, 97];
export function gearFor(v, now = 0) { v = Math.abs(v); let g = Math.min(8, Math.max(1, now || 1)); if (!now) { while (g < 8 && v > TOP[g] * 0.985) g++; return g; } if (g < 8 && v > TOP[g] * 0.985) return g + 1; if (g > 1 && v < TOP[g - 1] * 0.9) return g - 1; return g; }
export function revsFor(v, g, gas = 0) { const real = (Math.abs(v) / TOP[g]) * REV.max, slip = g === 1 ? 5200 + 4600 * Math.max(0, gas) : 0; return Math.max(0.1, Math.min(1, (Math.max(real, slip, REV.idle) - REV.idle) / (REV.max - REV.idle))); }

export function makeAudio() {
  let ctx, on = localStorage.mute !== '1', n, B, lastGear = 0, cutT = 0, upT = -9, lastPedal = 0, popT = 0, hush = 0, revs = REV.idle, others = new Map(), W = {}, heat = 0, seenT = 0, quiet = false;
  const buf = (x) => { const b = ctx.createBuffer(1, x.length, ctx.sampleRate); b.copyToChannel(x, 0); return b; };
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filt = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const loop = (b, to, rate = 1, at = 0) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(at); return s; };
  const set = (p, x, k = 0.03) => p.setTargetAtTime(x, ctx.currentTime, k);
  // An engine is every loop running together in step; only the volumes change, so blends never flutter
  function engine(to, sets) {
    const at = ctx.currentTime + 0.03, v = sets.map((s) => s.map((l) => { const g = gain(0, to), src = loop(l.buffer, g, 0.5, at); return { g, src, rpm: l.rpm }; }));
    return { play(rpm, mix, k = 0.02) { const b = blend(rpm); v.forEach((s, j) => s.forEach((l, i) => { set(l.src.playbackRate, rpm / l.rpm, k); set(l.g.gain, b[i] * mix[j], 0.025); })); }, stop() { for (const s of v) for (const l of s) l.src.stop(); } };
  }
  function start() {
    if (ctx) return void ctx.resume();
    ctx = window.TP_AUDIO || new (window.AudioContext || window.webkitAudioContext)(); ctx.resume();
    const sr = ctx.sampleRate, L = [1, 0].map((load) => RPMS.map((r) => { const o = engineLoop(sr, r, load); return { buffer: buf(o.data), rpm: o.rpm }; }));
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.16; const roof = ctx.createWaveShaper(); roof.curve = Float32Array.from({ length: 2049 }, (_, i) => { const v = ((i - 1024) / 1024) * 2, m = Math.abs(v); return Math.sign(v) * (m < 0.7 ? m : 0.7 + 0.28 * Math.tanh((m - 0.7) / 0.28)); }); roof.oversample = '2x'; roof.connect(ctx.destination); // the loudest peaks are rounded off instead of cut
    const main = gain(1, gain(0.5, roof)); comp.connect(main);
    const out = gain(0, comp), rev = ctx.createConvolver(), rb = ctx.createBuffer(2, roomTail(sr, 0).length, sr); rb.copyToChannel(roomTail(sr, 0), 0); rb.copyToChannel(roomTail(sr, 1), 1); rev.buffer = rb;
    const wet = gain(0.16, out), space = gain(1, rev); rev.connect(wet);
    const tone = filt('highshelf', 2600, 0.7, out), body = filt('peaking', 150, 0.9, tone); tone.gain.value = 0; body.gain.value = 0; tone.connect(space);
    const eng = gain(0, body), cut = gain(1, eng);
    const noise = ctx.createBuffer(1, sr * 3, sr), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const hiss = (type, f, q, to = out) => { const g = gain(0, to), b = filt(type, f, q, g); loop(noise, b); return { g: g.gain, f: b.frequency }; };
    const hum = (type, to) => { const g = gain(0, to), o = ctx.createOscillator(); o.type = type; o.connect(g); o.start(); return { g: g.gain, f: o.frequency }; };
    const squeal = gain(0, filt('bandpass', 1050, 1.6, out)), sq = [820, 1010, 1330].map((f, i) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const w = ctx.createOscillator(), wg = gain(26, o.frequency); w.frequency.value = 7 + i * 4.3; w.connect(wg); w.start(); o.connect(gain(0.2, squeal)); o.start(); return o; });
    const kerb = gain(0, filt('lowpass', 420, 2, out)), ks = hum('sawtooth', kerb); ks.g.value = 0.9;
    B = { L, out, noise, crash: [buf(crashSound(sr, 0)), buf(crashSound(sr, 1))], pops: [1, 2, 3, 4].map((k) => buf(popSound(sr, k))), up: [1, 2, 3].map((k) => buf(shiftSound(sr, true, k))), down: [1, 2, 3].map((k) => buf(shiftSound(sr, false, k))) };
    n = { main, out, tone, body, eng, cut, me: engine(cut, L), whine: hum('triangle', tone), turbo: hum('sine', tone), breath: hiss('bandpass', 3600, 0.8, tone), wind: hiss('bandpass', 480, 0.4), air: hiss('highpass', 2400, 0.5), skid: hiss('bandpass', 1500, 1.2), squeal, sq, dirt: hiss('lowpass', 210, 1.2), kerb, ks, scrape: gain(0, out) }; loop(buf(scrapeLoop(sr)), n.scrape);
    // The world around the car. Its sounds are made on another thread and join in as they arrive
    const pan = () => (ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain()), all = gain(0, comp), helmet = filt('lowpass', 15000, 0.4, all), side = pan(), air = filt('lowpass', 5000, 0.4, side); side.connect(helmet);
    const part = (to) => gain(0, to); n.w = { all, helmet, side, air, murmur: part(air), roar: part(air), applause: part(helmet), rain: part(helmet), patter: part(helmet), washF: filt('peaking', 900, 0.7, helmet) }; n.w.washF.gain.value = 5; n.w.wash = part(n.w.washF);
    const got = ({ name, sr: rate, chans }) => { const b = ctx.createBuffer(chans.length, chans[0].length, rate); chans.forEach((c, i) => b.copyToChannel(c, i)); if (name in n.w) loop(b, n.w[name]); else (W[name] ||= []).push(b); };
    const slowly = async () => { const { everything } = await import('./ambient.js'); for (const [name, rate, chans] of everything()) { got({ name, sr: rate, chans }); await new Promise((r) => setTimeout(r, 60)); } };
    try { const w = new Worker('/ambient.js', { type: 'module' }); let any = false; w.onmessage = (e) => { any = true; if (e.data) got(e.data); }; w.onerror = () => { if (!any) { any = true; slowly().catch(() => {}); } }; w.postMessage(1); } catch { slowly().catch(() => {}); } // older browsers: a piece at a time
    document.addEventListener('visibilitychange', () => { quiet = document.hidden; if (quiet) for (const g of [n.out, all]) { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); } }); // nothing keeps playing behind another tab
  }
  const shot = (b, vol, rate = 1, pan = 0, to = B.out) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g); if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(to); } else g.connect(to); s.start(); };
  return {
    start, get ready() { return !!ctx; }, get ctx() { return ctx; }, get out() { return n?.out; },
    duck(quiet) { if (n) set(n.main.gain, quiet ? 0.32 : 1, quiet ? 0.08 : 0.4); }, // makes room for a friend's voice
    toggle() { on = !on; localStorage.mute = on ? '0' : '1'; return on; },
    beep(f, t = 0.16) { if (!ctx || !on) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0.16, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t); o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + t); },
    // speed = change of speed in the hit (m/s)
    crash(speed, pan = 0) { if (!ctx || !on || speed < 0.6) return; const t = ctx.currentTime; if (t < hush && speed < 8) return; hush = t + 0.12; const big = speed > 7; shot(B.crash[big ? 1 : 0], clamp(speed / (big ? 26 : 7), 0.18, big ? 1.5 : 0.9), 0.88 + Math.random() * 0.24, pan); },
    // s: { live, far (heard from the trackside: only the other engines), rpm 0..1, gear, pedal, v, slip, off, kerb, wall, boost, inside }
    update(s) {
      if (!ctx) return;
      const t = ctx.currentTime, v = Math.abs(s.v), th = Math.max(0, s.pedal); set(n.out.gain, s.live && on && !quiet ? 0.8 : 0, 0.08); if (!s.live) { lastGear = 0; return; }
      const want = REV.idle + clamp(s.rpm, 0, 1) * (REV.max - REV.idle);
      if (lastGear && s.gear !== lastGear && v > 4 && !s.far) {
        const G = n.cut.gain, one = (l) => l[(Math.random() * 3) | 0], hard = 0.55 + 0.45 * th; G.cancelScheduledValues(t); G.setValueAtTime(1, t);
        if (s.gear > lastGear) { // torque off, silence for an instant, then it hits back harder than before
          upT = t; G.linearRampToValueAtTime(0.03, t + 0.005); G.setValueAtTime(0.03, t + 0.036); G.linearRampToValueAtTime(1.3, t + 0.043); G.setTargetAtTime(1, t + 0.05, 0.045); shot(one(B.up), 0.95 * hard, 0.94 + Math.random() * 0.12, 0, n.tone);
        } else { cutT = t + 0.1; G.linearRampToValueAtTime(0.35, t + 0.008); G.linearRampToValueAtTime(1.18, t + 0.034); G.setTargetAtTime(1, t + 0.06, 0.05); shot(one(B.down), 0.8, 0.94 + Math.random() * 0.12, 0, n.tone); if (Math.random() < 0.6) setTimeout(() => ctx && shot(B.pops[(Math.random() * 4) | 0], 0.3 + Math.random() * 0.25, 0.75 + Math.random() * 0.3, 0, n.tone), 90 + Math.random() * 70); }
      } lastGear = s.gear;
      // The pitch steps with the gear instead of sliding, and the driveline shudders for a moment after the new gear bites
      const blip = t < cutT ? 1 : 0, age = t - upT, jump = Math.abs(want - revs) > 700; revs += (want + blip * 900 - revs) * (jump ? 0.75 : 0.45); if (age > 0.03 && age < 0.4) revs *= 1 + 0.011 * Math.exp(-(age - 0.03) / 0.07) * Math.sin((age - 0.03) * 150);
      const load = Math.max(th, blip * 0.8), shake = 1 + Math.sin(t * 61) * 0.0012 + Math.sin(t * 23.7) * 0.0015;
      n.me.play(revs * shake, [0.95 * Math.sqrt(load), 0.75 * Math.sqrt(1 - load * 0.92)], age < 0.12 || blip ? 0.006 : 0.02);
      set(n.eng.gain, s.far ? 0 : 0.5 + 0.22 * s.rpm + 0.16 * load, 0.04); if (s.far) { for (const g of [n.whine.g, n.turbo.g, n.breath.g, n.wind.g, n.air.g, n.skid.g, n.squeal.gain, n.dirt.g, n.kerb.gain, n.scrape.gain]) set(g, 0, 0.05); return; } set(n.tone.gain, s.inside ? -3 : 3); set(n.body.gain, s.inside ? 6 : 2);
      if (lastPedal > 0.6 && th < 0.1 && s.rpm > 0.45) popT = t + 0.7; lastPedal = th; // lifting off leaves fuel to crackle in the exhaust
      if (t < popT && Math.random() < 0.16) shot(B.pops[(Math.random() * 4) | 0], 0.12 + Math.random() * 0.32, 0.8 + Math.random() * 0.5, 0, n.tone);
      set(n.whine.f, 60 + v * 31); set(n.whine.g, 0.012 + 0.02 * (v / 90) * (s.pedal < 0 ? 1.7 : 1)); set(n.turbo.f, 3800 + revs * 0.42 + load * 900, 0.12); set(n.turbo.g, 0.004 + 0.01 * load, 0.1); set(n.breath.g, 0.02 + 0.07 * load * s.rpm);
      const q = clamp(v / 92, 0, 1.1); set(n.wind.g, 0.42 * q * q, 0.1); set(n.wind.f, 260 + 620 * q, 0.1); set(n.air.g, (s.inside ? 0.05 : 0.09) * q * q, 0.1);
      const sl = v > 7 && !s.off ? clamp((s.slip - 0.13) * 2.6, 0, 1) : 0, lock = s.pedal < -0.85 && v > 25 && !s.off ? 0.12 : 0; set(n.skid.g, 0.34 * sl + lock * 0.6, 0.05); set(n.squeal.gain, 0.17 * sl + lock * 0.35, 0.06); n.sq.forEach((o, i) => set(o.detune, sl * 160 - (s.pedal < 0 ? 120 : 0), 0.08));
      set(n.dirt.g, s.off ? clamp(v / 14, 0, 1) * 1.1 : 0, 0.05); set(n.ks.f, clamp(v / 0.9, 8, 110)); set(n.kerb.gain, s.kerb && v > 6 ? 0.5 : 0, 0.02); set(n.scrape.gain, s.wall && v > 2 ? clamp(v / 32, 0.15, 0.8) : 0, 0.03);
    },
    // Something worth shouting about: 0..1
    cheer(k) { heat = Math.max(heat, k); },
    // Sounds of a pit stop. vol 0..1, pan -1..1
    pit(what, vol, pan = 0) { if (!ctx || !on || quiet || !W[what] || vol < 0.02) return; const l = W[what]; shot(l[(Math.random() * l.length) | 0], vol, 0.93 + Math.random() * 0.14, clamp(pan, -0.95, 0.95), n.w.all); },
    // s: null for silence, or { near (grandstands) 0..1, pan, base (how lively the crowd is anyway) 0..1, rain 0..1, wash (water off the tyres) 0..1, v, inside, party (podium) 0..1 }
    world(s, dt) {
      if (!ctx) return; const w = n.w, t = ctx.currentTime; set(w.all.gain, s && on && !quiet ? 0.8 : 0, 0.12); if (!s) { heat = 0; return; }
      heat *= Math.exp(-dt / 3.2); const hot = clamp(Math.max(heat, s.base), 0, 1), q = clamp(s.v / 92, 0, 1), ears = 1 - (s.inside ? 0.45 : 0.25) * q; // wind and engine drown the crowd at speed
      set(w.helmet.frequency, s.inside ? 4200 : 15000, 0.1); if (w.side.pan) set(w.side.pan, clamp(s.pan, -0.8, 0.8), 0.08); set(w.air.frequency, 1300 + 7000 * s.near ** 1.3, 0.1);
      set(w.murmur.gain, s.near * 0.55 * (1 - hot * 0.7) * ears * (1 - s.party), 0.12); set(w.roar.gain, s.near * (0.18 + 1.4 * hot ** 1.1) * ears, hot > 0.5 ? 0.22 : 0.5); set(w.applause.gain, s.party * 0.24 * (0.45 + 0.55 * hot), 0.3);
      set(w.rain.gain, s.rain * (s.inside ? 0.34 : 0.5), 0.3); set(w.patter.gain, s.rain * (s.inside ? 1.5 : 0.25) * (0.55 + 0.45 * q), 0.3); set(w.wash.gain, clamp(s.wash, 0, 1) * 0.95, 0.09); set(w.washF.frequency, 700 + 1500 * q, 0.15);
      const loud = s.near * ears * hot; if (t > seenT && loud > 0.12 && W.cheer) { seenT = t + (0.35 + Math.random() * 1.9) / (0.4 + hot); const k = Math.random(), l = k < 0.62 ? W.cheer : k < 0.9 ? W.whistle : W.horn; if (l) shot(l[(Math.random() * l.length) | 0], loud * (l === W.cheer ? 0.34 : l === W.horn ? 0.1 : 0.07) * (0.4 + Math.random() * 0.6), 0.88 + Math.random() * 0.26, clamp(s.pan + (Math.random() - 0.5) * 1.1, -0.9, 0.9), w.helmet); }
    },
    // Rival cars: list of { id, rpm 0..1, pedal, dist, pan -1..1, toward m/s }
    rivals(list, live) {
      if (!ctx) return; const seen = new Set();
      if (live && on) for (const r of list) { let o = others.get(r.id); seen.add(r.id);
        if (!o) { const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); p.connect(n.out); const lp = filt('lowpass', 6000, 0.5, p), g = gain(0, lp), e = engine(g, [B.L[0]]); o = { p, lp, g, e }; others.set(r.id, o); }
        const near = 1 / (1 + (r.dist / 7) ** 1.35); set(o.g.gain, 0.75 * near * (0.5 + 0.5 * r.pedal), 0.05); set(o.lp.frequency, clamp(9000 - r.dist * 60, 900, 9000), 0.08); if (o.p.pan) set(o.p.pan, clamp(r.pan, -0.9, 0.9), 0.05);
        o.e.play((REV.idle + r.rpm * (REV.max - REV.idle)) * clamp(343 / (343 - r.toward), 0.7, 1.4), [1], 0.04); }
      for (const [k, o] of others) if (!seen.has(k)) { o.e.stop(); o.g.disconnect(); o.p.disconnect(); others.delete(k); }
    },
  };
}

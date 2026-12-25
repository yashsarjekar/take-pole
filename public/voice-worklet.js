// Runs on the browser's sound thread. "mic" cuts the microphone into 40 ms pieces at 16 kHz; "ear" plays such pieces back.
const RATE = 16000, FRAME = 640;
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.f = new Float32Array(FRAME); this.n = 0; this.at = 0; this.last = 0; this.live = true; this.port.onmessage = () => (this.live = false); }
  process([[x]]) {
    if (x) { const step = sampleRate / RATE; while (this.at < x.length) { const i = Math.floor(this.at), a = i ? x[i - 1] : this.last; this.f[this.n++] = a + (x[i] - a) * (this.at - i); if (this.n === FRAME) { this.port.postMessage(this.f); this.f = new Float32Array(FRAME); this.n = 0; } this.at += step; } this.at -= x.length; this.last = x[x.length - 1]; }
    return this.live;
  }
});
registerProcessor('ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.q = []; this.at = 0; this.last = 0; this.going = false; this.idle = 0; this.live = true; this.port.onmessage = (e) => { if (!e.data) { this.live = false; return; } this.q.push(e.data); if (this.q.length > 12) this.q.splice(0, this.q.length - 4); }; } // too far behind: jump ahead
  process(_, [out]) {
    const o = out[0], step = RATE / sampleRate; this.idle += o.length;
    if (!this.going && (this.q.length >= 3 || (this.q.length && this.idle > sampleRate * 0.12))) this.going = true; // waits about 0.1 s first, so uneven delivery is not heard
    if (!this.q.length) { this.going = false; this.idle = 0; }
    for (let k = 0; k < o.length; k++) {
      if (!this.going) { this.last *= 0.99; o[k] = this.last; continue; }
      const f = this.q[0], i = Math.floor(this.at), b = i + 1 < FRAME ? f[i + 1] : this.q[1] ? this.q[1][0] : f[i]; o[k] = this.last = f[i] + (b - f[i]) * (this.at - i);
      this.at += step; if (this.at >= FRAME) { this.at -= FRAME; this.q.shift(); if (!this.q.length) { this.going = false; this.idle = 0; } }
    }
    for (let c = 1; c < out.length; c++) out[c].set(o); return this.live;
  }
});

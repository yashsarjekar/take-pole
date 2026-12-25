// Talking to each other while racing. Sound goes straight from player to player (WebRTC); our server only
// introduces them. Nobody is connected until someone in the room switches a microphone on. Some networks, mobile ones
// above all, refuse such direct links: then the sound travels through our server with the race data instead.
import { pack, unpack, toText, toBytes, loud } from './codec.js';
const PATIENCE = 2500; // how long a direct link may take before our server helps
export function makeVoice({ send, ice, onchange, context, tell }) {
  const peers = new Map(), muted = new Set(), ears = new Map(), since = new Map(); let me = '', people = [], stream = null, track = null, busy = false, closed = false, cap = null, level = 0, spoke = -1e9, peak = 0, onAt = 0, firstAt = 0, quiet = 99, step = 0, before = null, warned = false, begged = false;
  const now = () => performance.now();
  const sig = (p, d) => send({ t: 'sig', to: p.id, sid: p.sid, d });
  // Browsers may refuse to play sound until the player taps. On a phone only the end of a tap counts, so keep trying on each one
  const TAPS = ['pointerup', 'touchend', 'click', 'keydown'], beg = () => { if (!begged && !closed) { begged = true; tell('Tap the screen once to hear your friends.'); } };
  const play = (p) => p.el.play().then(() => { if (begged) { begged = false; tell(''); } }).catch((e) => e.name === 'NotAllowedError' && beg());
  const unlock = () => { const c = context(); if (c && c.state !== 'running') c.resume().then(() => { if (begged && ![...peers.values()].some((p) => p.el.srcObject && p.el.paused)) { begged = false; tell(''); } }).catch(() => {}); for (const p of peers.values()) if (p.el.srcObject && p.el.paused) play(p); };
  for (const t of TAPS) addEventListener(t, unlock, true);
  // iPhones: the silent switch would also silence friends whose voice comes through our server
  const session = (type) => { try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch { /* not offered */ } };
  // ----- the way through our server -----
  const ready = async () => { const c = context(); if (!c?.audioWorklet) return null; await (c.voiceReady ||= c.audioWorklet.addModule('/voice-worklet.js')); return c; };
  const direct = (id) => { const p = peers.get(id), s = p?.pc.connectionState; return s === 'connected' || (s === 'disconnected' && now() - p.lost < 2000); };
  const helped = () => people.filter((q) => q.id !== me && q.on && !direct(q.id) && now() - Math.max(firstAt, since.get(q.id)?.t || 0) > PATIENCE).map((q) => q.id);
  function heardMe(f) {
    if (!track) return; level = loud(f); peak = Math.max(peak, level); if (level > 0.012) spoke = now();
    if (!warned && peak < 0.0002 && now() - onAt > 5000) { warned = true; tell('No sound is coming from your microphone. Check that no call or other app is using it, then switch it off and on.'); }
    quiet = level > 0.003 ? 0 : quiet + 1; const to = quiet > 12 ? [] : helped(), was = before; before = f; if (!to.length) { step = 0; return; } // silence is not sent
    for (const g of quiet === 0 && !step && was ? [was, f] : [f]) { const p = pack(g, step); step = p.at || 1; send({ t: 'v', to, x: toText(p.bytes) }); }
  }
  async function listen(s) {
    const c = await ready().catch(() => null); if (!c || stream !== s) return; if (c.state !== 'running') c.resume().catch(() => {});
    const src = c.createMediaStreamSource(s), a = c.createBiquadFilter(), b = c.createBiquadFilter(), n = new AudioWorkletNode(c, 'mic'); a.frequency.value = b.frequency.value = 6800; src.connect(a); a.connect(b); b.connect(n); n.connect(c.destination); // stays silent, but keeps it running
    n.port.onmessage = (e) => heardMe(e.data); cap = { src, n };
  }
  function deaf() { if (cap) { cap.src.disconnect(); cap.n.port.onmessage = null; cap.n.port.postMessage(0); cap.n.disconnect(); cap = null; } level = 0; before = null; step = 0; }
  function shutEar(id) { const e = ears.get(id); ears.delete(id); if (e?.n) { e.n.port.postMessage(0); e.n.disconnect(); } }
  function hear(from, x) {
    let e = ears.get(from); if (closed || muted.has(from)) return;
    if (!e) { e = { n: null, heard: -1e9 }; ears.set(from, e); ready().then((c) => { if (!c || closed || ears.get(from) !== e) return; const n = new AudioWorkletNode(c, 'ear', { numberOfInputs: 0 }), f = c.createBiquadFilter(); f.frequency.value = 7000; n.connect(f); f.connect(c.destination); e.n = n; }).catch(() => {}); }
    const f = unpack(toBytes(x)); if (loud(f) > 0.012) e.heard = now(); if (e.n) { if (context().state !== 'running') beg(); e.n.port.postMessage(f); }
  }
  // ----- the direct way -----
  function drop(p) { peers.delete(p.id); p.pc.onconnectionstatechange = null; p.pc.close(); p.el.srcObject = null; }
  function make(id, sid) {
    const pc = new RTCPeerConnection({ iceServers: ice }), el = new Audio(), p = { id, sid, pc, el, tx: null, work: Promise.resolve(), tries: 0, heard: -1e9, lost: 0 }; el.autoplay = true; el.muted = muted.has(id); peers.set(id, p);
    pc.onicecandidate = (e) => e.candidate && sig(p, { c: e.candidate.toJSON() });
    pc.ontrack = (e) => { p.rx = e.receiver; el.srcObject = new MediaStream([e.track]); play(p); };
    pc.onconnectionstatechange = () => { p.lost = now(); if (pc.connectionState === 'failed' && me > id && p.tries++ < 3) offer(p, true); onchange(); };
    return p;
  }
  const then = (p, f) => (p.work = p.work.then(() => peers.get(p.id) === p && f()).catch((e) => console.warn('voice', e.message)));
  const offer = (p, again) => then(p, async () => {
    if (!p.tx) { p.tx = p.pc.addTransceiver('audio', { direction: 'sendrecv' }); await p.tx.sender.replaceTrack(track); }
    await p.pc.setLocalDescription(await p.pc.createOffer({ iceRestart: !!again })); sig(p, { sdp: p.pc.localDescription.toJSON() });
  });
  // One side always makes the call, so both never ring each other at the same moment
  function sync() {
    for (const q of people) if (since.get(q.id)?.sid !== q.sid) { since.set(q.id, { sid: q.sid, t: now() }); shutEar(q.id); } for (const id of [...ears.keys()]) if (!people.find((q) => q.id === id)?.on) shutEar(id);
    if (!track && !busy) session(people.some((q) => q.id !== me && q.mic) ? 'playback' : 'auto');
    const mine = people.find((q) => q.id === me)?.mic;
    for (const p of [...peers.values()]) { const q = people.find((x) => x.id === p.id); if (!q?.on || q.sid !== p.sid) drop(p); }
    if (self.RTCPeerConnection) for (const q of people) if (q.id !== me && q.on && (q.mic || mine) && !peers.has(q.id) && me > q.id) offer(make(q.id, q.sid));
  }
  function hush() { deaf(); track = null; stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); stream = null; for (const p of peers.values()) p.tx?.sender.replaceTrack(null).catch(() => {}); send({ t: 'mic', on: false }); onchange(); }
  return {
    get on() { return !!track; },
    room(r) { if (closed) return; me = r.you; people = r.players; sync(); },
    hear,
    signal(m) {
      if (closed || !self.RTCPeerConnection) return; let p = peers.get(m.from); const { sdp, c } = m.d;
      if (sdp?.type === 'offer' && p?.sid !== m.sid) { if (p) drop(p); p = make(m.from, m.sid); }
      if (!p || p.sid !== m.sid) return;
      then(p, async () => {
        if (c) return p.pc.addIceCandidate(c);
        await p.pc.setRemoteDescription(sdp); if (sdp.type !== 'offer') return;
        p.tx = p.pc.getTransceivers()[0]; p.tx.direction = 'sendrecv'; await p.tx.sender.replaceTrack(track);
        await p.pc.setLocalDescription(await p.pc.createAnswer()); sig(p, { sdp: p.pc.localDescription.toJSON() });
      });
    },
    // Switches the microphone. Gives back a message for the player if it could not be done.
    async mic() {
      if (busy || closed) return ''; if (track) { hush(); return ''; }
      if (!navigator.mediaDevices?.getUserMedia) return isSecureContext ? 'This browser cannot use a microphone.' : 'Browsers only allow the microphone on a secure (https) address. On this Wi-Fi link you can listen and send messages.';
      busy = true; session('auto'); // an iPhone picks the right setting for a microphone itself
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (closed) { s.getTracks().forEach((t) => t.stop()); return ''; }
        stream = s; track = s.getAudioTracks()[0]; track.onended = hush; onAt = now(); firstAt ||= onAt; peak = 0; quiet = 99; warned = false; listen(s); send({ t: 'mic', on: true }); await Promise.allSettled([...peers.values()].map((p) => p.tx?.sender.replaceTrack(track))); onchange(); return '';
      } catch (e) { return e.name === 'NotAllowedError' ? (navigator.maxTouchPoints ? 'The microphone is blocked. Allow it for this site in your browser settings. If you opened the link inside another app such as WhatsApp, open it in Safari or Chrome instead.' : 'The microphone is blocked. Allow it from the icon beside the web address, then try again.') : e.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone could not be started.'; } finally { busy = false; }
    },
    muted: (id) => muted.has(id),
    mute(id) { muted.has(id) ? muted.delete(id) : muted.add(id); const p = peers.get(id); if (p) p.el.muted = muted.has(id); if (muted.has(id)) shutEar(id); onchange(); },
    linked: (id) => peers.get(id)?.pc.connectionState === 'connected',
    get speaking() { return !!track && now() - spoke < 400; }, // this player
    route: (id) => (direct(id) ? 'direct' : ears.has(id) || helped().includes(id) ? 'server' : 'none'),
    // Who is speaking right now (held briefly, so gaps between words do not flicker)
    talking() { const o = new Set(); for (const p of peers.values()) { const s = !muted.has(p.id) && p.rx?.getSynchronizationSources?.()[0]; if (s && s.audioLevel > 0.012) p.heard = performance.now(); if (performance.now() - p.heard < 600 && !muted.has(p.id) && people.find((q) => q.id === p.id)?.mic) o.add(p.id); } for (const [id, e] of ears) if (now() - e.heard < 600) o.add(id); return o; },
    close() { closed = true; for (const t of TAPS) removeEventListener(t, unlock, true); deaf(); for (const id of [...ears.keys()]) shutEar(id); session('auto'); track = null; stream?.getTracks().forEach((t) => t.stop()); stream = null; for (const p of [...peers.values()]) drop(p); },
  };
}

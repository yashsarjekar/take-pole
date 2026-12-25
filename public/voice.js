// Talking to each other while racing. Sound goes straight from player to player (WebRTC); our server only
// introduces them. Nobody is connected until someone in the room switches a microphone on.
export function makeVoice({ send, ice, onchange }) {
  const peers = new Map(), muted = new Set(); let me = '', people = [], stream = null, track = null, busy = false, closed = false;
  const sig = (p, d) => send({ t: 'sig', to: p.id, sid: p.sid, d });
  const play = (p) => p.el.play().catch(() => { const again = () => p.el.play().catch(() => {}); addEventListener('pointerdown', again, { once: true }); addEventListener('keydown', again, { once: true }); }); // some browsers want a click first
  function drop(p) { peers.delete(p.id); p.pc.onconnectionstatechange = null; p.pc.close(); p.el.srcObject = null; }
  function make(id, sid) {
    const pc = new RTCPeerConnection({ iceServers: ice }), el = new Audio(), p = { id, sid, pc, el, tx: null, work: Promise.resolve(), tries: 0, heard: -1e9 }; el.autoplay = true; el.muted = muted.has(id); peers.set(id, p);
    pc.onicecandidate = (e) => e.candidate && sig(p, { c: e.candidate.toJSON() });
    pc.ontrack = (e) => { p.rx = e.receiver; el.srcObject = new MediaStream([e.track]); play(p); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' && me > id && p.tries++ < 3) offer(p, true); onchange(); };
    return p;
  }
  const then = (p, f) => (p.work = p.work.then(() => peers.get(p.id) === p && f()).catch((e) => console.warn('voice', e.message)));
  const offer = (p, again) => then(p, async () => {
    if (!p.tx) { p.tx = p.pc.addTransceiver('audio', { direction: 'sendrecv' }); await p.tx.sender.replaceTrack(track); }
    await p.pc.setLocalDescription(await p.pc.createOffer({ iceRestart: !!again })); sig(p, { sdp: p.pc.localDescription.toJSON() });
  });
  // One side always makes the call, so both never ring each other at the same moment
  function sync() {
    const mine = people.find((q) => q.id === me)?.mic;
    for (const p of [...peers.values()]) { const q = people.find((x) => x.id === p.id); if (!q?.on || q.sid !== p.sid) drop(p); }
    for (const q of people) if (q.id !== me && q.on && (q.mic || mine) && !peers.has(q.id) && me > q.id) offer(make(q.id, q.sid));
  }
  function hush() { track = null; stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); stream = null; for (const p of peers.values()) p.tx?.sender.replaceTrack(null).catch(() => {}); send({ t: 'mic', on: false }); onchange(); }
  return {
    get on() { return !!track; },
    room(r) { if (closed || !self.RTCPeerConnection) return; me = r.you; people = r.players; sync(); },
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
      busy = true;
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (closed) { s.getTracks().forEach((t) => t.stop()); return ''; }
        stream = s; track = s.getAudioTracks()[0]; track.onended = hush; for (const p of peers.values()) await p.tx?.sender.replaceTrack(track); send({ t: 'mic', on: true }); onchange(); return '';
      } catch (e) { return e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it from the icon beside the web address, then try again.' : e.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone could not be started.'; } finally { busy = false; }
    },
    muted: (id) => muted.has(id),
    mute(id) { muted.has(id) ? muted.delete(id) : muted.add(id); const p = peers.get(id); if (p) p.el.muted = muted.has(id); onchange(); },
    linked: (id) => peers.get(id)?.pc.connectionState === 'connected',
    // Who is speaking right now (held briefly, so gaps between words do not flicker)
    talking() { const o = new Set(); for (const p of peers.values()) { const s = !muted.has(p.id) && p.rx?.getSynchronizationSources?.()[0]; if (s && s.audioLevel > 0.012) p.heard = performance.now(); if (performance.now() - p.heard < 600 && !muted.has(p.id) && people.find((q) => q.id === p.id)?.mic) o.add(p.id); } return o; },
    close() { closed = true; track = null; stream?.getTracks().forEach((t) => t.stop()); stream = null; for (const p of [...peers.values()]) drop(p); },
  };
}

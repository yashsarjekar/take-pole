// Team radio. In a race against the computer the drivers and engineers are voiced by the speech built into the browser,
// with a radio click before and after. Between friends, real voices come through the voice chat instead.
const LINES = {
  box: ['Box, box. Box this lap.', 'Box now, box now. {tyre} tyres ready.', 'Okay, we are boxing. Box, box.'],
  out: ['Good stop. {stop} seconds. Head down now.', 'Nice stop, boys. Tyres are cold, careful.', 'Release was good. Push now.'],
  pass: ['Yes! Got them! P {pos}.', 'That is P {pos}. Great move.', 'See you later! P {pos}.'],
  lost: ['Ah, come on! Lost the place.', 'He just dived in, I had no room.', 'I will get that back.'],
  hit: ['Contact! Contact! I think the car is okay.', 'What is he doing? He hit me!', 'Big hit. Check the front wing.'],
  worn: ['These tyres are gone, mate. No grip at all.', 'I am sliding everywhere.'],
  rain: ['It is raining here. Raining harder now.', 'Rain on the visor. We need to talk tyres.'],
  chase: ['Gap ahead is {gap}. You can catch them.', 'You are in the slipstream, use the boost.'],
  last: ['Last lap. Last lap. Bring it home.', 'Final lap, P {pos}. Everything you have got.'],
  win: ['Yes! Yes! We won it! Thank you, everyone, what a car!', 'P 1! Get in there! Unbelievable!'],
  end: ['P {pos} at the flag. Good job today.', 'That is the flag. P {pos}. Thank you, guys.'],
};
const WHO = { box: 'pit', out: 'pit', chase: 'pit', last: 'pit' };
export function makeRadio(audio, show) {
  let voices = [], free = 0, lastFor = new Map(); const synth = window.speechSynthesis; const load = () => { voices = (synth?.getVoices() || []).filter((v) => /^en/i.test(v.lang) && !/bells|bubbles|jester|organ|trinoids|whisper|wobble|zarvox|bad news|good news|bahh|boing|cellos|superstar|albert|fred|junior|ralph|kathy|grandma|grandpa|rocko|shelley|sandy|flo|eddy|reed/i.test(v.name)); }; load(); synth?.addEventListener?.('voiceschanged', load);
  const click = () => { const ctx = audio.ctx; if (!ctx || localStorage.mute === '1') return; const n = Math.round(ctx.sampleRate * 0.09), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 5) * 0.5; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.9; g.gain.value = 0.35; s.connect(f); f.connect(g); g.connect(ctx.destination); s.start(); };
  let spoken = localStorage.radio !== 'no';
  return {
    get on() { return spoken; }, toggle() { spoken = !spoken; localStorage.radio = spoken ? 'yes' : 'no'; if (!spoken) synth?.cancel(); return spoken; },
    // g: whose radio. heard: is this the car being watched?
    say(kind, i, g, facts = {}, now = performance.now()) {
      if (now < free || now - (lastFor.get(i + kind) || -1e9) < 25e3) return false; const l = LINES[kind]; if (!l) return false; lastFor.set(i + kind, now); const text = l[Math.floor(Math.random() * l.length)].replace(/\{(\w+)\}/g, (_, k) => facts[k] ?? ''); free = now + 4200; show({ g, text, from: WHO[kind] === 'pit' ? 'Pit wall' : g.name });
      if (!spoken || localStorage.mute === '1' || !synth) return true; click(); const u = new SpeechSynthesisUtterance(text.replace(/P (\d)/g, 'P $1')); const seat = WHO[kind] === 'pit' ? 40 : i; if (voices.length) u.voice = voices[seat % voices.length]; u.rate = 1.12; u.pitch = 0.85 + ((seat * 7) % 5) * 0.08; u.volume = 0.9; audio.duck(true); u.onend = u.onerror = () => { audio.duck(false); click(); }; synth.cancel(); synth.speak(u); return true;
    },
    stop() { synth?.cancel(); audio.duck(false); lastFor.clear(); free = 0; },
  };
}

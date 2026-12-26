// node tools/pages.mjs: writes the pages around the game (public/pages/*.html). Change the words here, not there.
import { writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; const D = fileURLToPath(new URL('../', import.meta.url)), R = D + 'shared/'; const { CIRCUITS } = await import(R + 'circuits.js'), { loadTrack } = await import(R + 'track.js');
const NAV = [['/f1-reaction-test', 'Reaction test'], ['/race-with-friends', 'Race friends'], ['/circuits', 'Circuits'], ['/racing-words', 'Racing words']];
const page = (file, url, title, about, body, script = '') => writeFileSync(D + 'public/pages/' + file, `<!doctype html>
<html lang="en" data-page="${url}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${about}">
<link rel="canonical" href="{{site}}${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Take Pole">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:url" content="{{site}}${url}">
<meta property="og:image" content="{{site}}/share.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0b0e14">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-180.png">
<link rel="stylesheet" href="/pages/page.css">
<script type="module" src="/count.js"></script>
</head>
<body>
<header class="top"><a class="logo" href="/">TAKE POLE</a><nav aria-label="Pages">${NAV.map(([u, t]) => `<a href="${u}"${u === url ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav></header>
<main>
${body.trim()}
</main>
<footer class="foot"><p>Take Pole is a free, independent racing game. It is unofficial and has no link to Formula 1, its teams, its drivers or the circuits. F1 and Formula 1 are trademarks of Formula One Licensing BV.</p></footer>
${script}</body>
</html>
`);

page('reaction.html', '/f1-reaction-test', 'F1-Style Reaction Test: Lights Out and Go | Take Pole', 'Five red lights, then lights out. Test your reaction time in milliseconds, free, on phone or computer. See how you compare with an F1 driver.', `
<div class="hero"><h1>F1-style reaction test</h1>
<p class="lead">Five red lights come on, one by one. The moment they all go out, tap. That is how a Grand Prix starts, and your time is in milliseconds.</p></div>
<button id="test" type="button" aria-describedby="how"><span class="gantry" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span id="say">Tap to start</span><span id="sub">or press the space bar</span></button>
<ul class="marks" aria-live="polite"><li>Last <b id="last">-</b></li><li>Your best <b id="best">-</b></li><li>Average of last 5 <b id="avg">-</b></li></ul>
<div class="go"><button id="share" class="plain" type="button" hidden>Share my time</button><a class="play" href="/">Now use it in a race</a><span>Free, in this browser.</span></div>
<p id="how">Wait for the lights to go <em>out</em>. Tap too early and it is a jump start. The wait after the fifth light is different every time, so you cannot count it.</p>

<h2>What is a good reaction time?</h2>
<p>Most people take about 250 milliseconds, a quarter of a second, to react to something they see. Formula 1 drivers usually get away in about 200 milliseconds, after years of practice at exactly this.</p>
<div class="wide"><table><thead><tr><th>Your time</th><th>What it means</th></tr></thead><tbody class="num">
<tr><td>Under 100 ms</td><td>A lucky guess. Nobody sees and reacts that fast, so it counts as a jump start here.</td></tr>
<tr><td>100 to 199 ms</td><td>As quick as the front row of a Grand Prix.</td></tr>
<tr><td>200 to 249 ms</td><td>Faster than most people. A good start.</td></tr>
<tr><td>250 to 299 ms</td><td>Normal for a rested adult.</td></tr>
<tr><td>300 ms and over</td><td>You lost a place or two. Try again when you are not tired.</td></tr></tbody></table></div>

<h2>How the start lights work</h2>
<p>At a real race the cars stop on the grid and five pairs of red lights come on, one second apart. The officials hold them for a moment, then switch all of them off together. There is no green light. Lights out is the signal to go.</p>
<p>The drivers never know how long the hold will be. Move early and you get a penalty, so guessing costs more than it wins.</p>

<h2>How to get a faster time</h2>
<ul><li>Watch the whole row of lights, not one of them.</li><li>Rest your finger on the screen or key before the fifth light.</li><li>Take five tries and look at your average. One good time can be luck.</li><li>Use a wired mouse or a keyboard if you can. Screens, wireless mice and touch panels each add some milliseconds, so compare times on the same device.</li></ul>
<p>In Take Pole a quick start is worth places straight away: you begin in the middle of a 22-car grid. <a href="/">Race the grid</a>, or <a href="/race-with-friends">challenge your friends</a>.</p>`, `<script type="module" src="/pages/reaction.js"></script>\n`);

page('friends.html', '/race-with-friends', 'Racing Game to Play with Friends Online, Free | Take Pole', 'Race your friends online in F1-style cars. Send a link or a six-letter code, talk while you drive, up to 22 cars. Free, no download, phone or computer.', `
<div class="hero"><h1>Race your friends online</h1>
<p class="lead">Take Pole is a free multiplayer racing game that runs in the browser. Send a link, and you are on the same grid a minute later, on phones, laptops or both.</p>
<div class="go"><a class="play" href="/">Start a race</a><span>Free. Nothing to install.</span></div></div>
<img class="shot" src="/pages/race.jpg" width="1200" height="675" alt="Three F1-style cars crossing the finish line at Monza in Take Pole">

<h2>How to start a race with friends</h2>
<ol><li>Open the game and create an account. It takes a driver name, an email and a password.</li><li>Press <strong>Race friends</strong>. You get your own room.</li><li>Send the link, or read out the six-letter code. Your friends type it on the menu, under "Got a race code from a friend?"</li><li>Pick the circuit, the laps and the weather. When everyone is ready, start.</li></ol>

<h2>What you can do in a race</h2>
<ul><li><strong>Up to 22 cars.</strong> Two friends are enough. Computer drivers can fill the other places, at four speeds.</li><li><strong>Talk while you drive.</strong> Turn on your microphone in the room, or type messages.</li><li><strong>Six real circuits</strong>, from 1 to 15 laps. <a href="/circuits">See them all</a>.</li><li><strong>Rain, tyres and pit stops.</strong> In a longer race the right stop at the right time wins it.</li><li><strong>Driving help</strong> for whoever is new, so a first-timer can race somebody who plays every day.</li><li><strong>Your own driver.</strong> Give them your face and hair from a photo, paint the car, and see who stands on the podium.</li></ul>

<h2>Questions</h2>
<h3>Can we play on phones?</h3><p>Yes. Phone, tablet and computer players race together. On a phone, hold it sideways: the car speeds up by itself and you steer, brake and boost with buttons.</p>
<h3>Do my friends need an account?</h3><p>Yes, to join a race, so everybody has a name and a record of wins. Practising and racing the computer needs no account.</p>
<h3>Is it a co-op racing game?</h3><p>Everyone races for themselves, but up to two players can pick the same team and drive the same colours.</p>
<h3>Is it really free?</h3><p>Yes. There is nothing to buy, and no download.</p>
<h3>What makes a racing game good with friends?</h3><p>Getting in quickly matters most. If someone has to install 80 GB first, the evening is over. After that: close racing between people of different skill, and a way to talk. Take Pole was built around those three.</p>
<p>Not sure who is quickest? Settle it with the <a href="/f1-reaction-test">reaction test</a> first.</p>`);

const tyre = (c, n) => `<span class="dot" style="border-color:${c}"></span>${n}`;
page('words.html', '/racing-words', 'Pole Position, Slipstream and F1 Tyres Explained | Take Pole', 'What pole position means and why it is called that, how a slipstream works, what dirty air is, and what the F1 tyre colours mean. In plain words.', `
<div class="hero"><h1>Racing words, explained</h1>
<p class="lead">The words you hear on every Grand Prix weekend, in plain language, with drawings.</p>
<ul class="toc"><li><a href="#pole-position">Pole position</a></li><li><a href="#slipstream">Slipstream</a></li><li><a href="#dirty-air">Dirty air</a></li><li><a href="#racing-line">Racing line and apex</a></li><li><a href="#tyres">Tyres</a></li><li><a href="#pit-stop">Pit stop and undercut</a></li></ul></div>

<h2 id="pole-position">What is pole position?</h2>
<p>Pole position is first place on the starting grid. In Formula 1 it goes to the driver with the fastest lap in qualifying, usually the day before the race. "On pole" means the same thing.</p>
<svg class="draw" viewBox="0 0 640 170" role="img" aria-label="A starting grid seen from above, with the first place marked"><path d="M0 20H640M0 150H640" stroke="#f5f1e8" stroke-opacity=".35" stroke-width="3"/><path d="M560 20V150" stroke="#f5f1e8" stroke-width="8" stroke-dasharray="10 10"/>${[0, 1, 2, 3, 4].map((i) => { const x = 455 - i * 88, y = i % 2 ? 97 : 40; return `<rect x="${x}" y="${y}" width="72" height="28" rx="7" fill="${i ? '#3a4252' : '#ffb21a'}"/><text x="${x + 36}" y="${y + 20}" text-anchor="middle" style="fill:${i ? '#f5f1e8' : '#140300'}">${i + 1}</text>`; }).join('')}<text x="576" y="90">Start</text></svg>
<h3>Why is it called pole position?</h3>
<p>The word comes from horse racing. The inside of the track was marked with poles, and the horse that started next to the pole had the shortest way round. Motor racing kept the word for the best starting place.</p>
<h3>Why does it matter?</h3>
<p>The driver on pole has clear road ahead, clean air for the car, and the first choice of line into the first corner. On narrow circuits where passing is hard, pole often decides the race. In Take Pole you qualify at Monza and then challenge the <a href="/">World No. 1</a> for the spot.</p>

<h2 id="slipstream">What is a slipstream?</h2>
<p>A fast car pushes the air aside and leaves a pocket of swirling, low-pressure air behind it. A car that follows closely has less air to push through, so it goes faster on the straight with the same power. Drivers also call it a tow.</p>
<svg class="draw" viewBox="0 0 640 150" role="img" aria-label="Two cars from above. The car behind drives in the disturbed air of the car ahead"><path d="M640 38C560 38 545 32 470 42C400 52 330 40 90 56M640 112C560 112 545 118 470 108C400 98 330 110 90 94M640 20H60M640 130H60" fill="none" stroke="#49b6ff" stroke-opacity=".55" stroke-width="3"/><path d="M400 62C340 52 330 82 280 70M400 88C340 98 330 72 280 84" fill="none" stroke="#49b6ff" stroke-opacity=".3" stroke-width="3" stroke-dasharray="6 8"/><rect x="410" y="60" width="84" height="30" rx="8" fill="#3a4252"/><rect x="180" y="60" width="84" height="30" rx="8" fill="#ff4a26"/><text x="452" y="146" text-anchor="middle">cuts through the air</text><text x="222" y="146" text-anchor="middle">gets a tow</text></svg>
<h3>Is slipstream good or bad?</h3>
<p>Good on the straights, bad in the corners. On a straight it helps you catch and pass. In a corner the same broken air gives your wings less to work with, so the car slides more. That second half is called dirty air.</p>
<p>To use it: stay close out of the corner, sit right behind the car ahead on the straight, then pull out late and brake on the inside. It works in our game too, best on the long straights of <a href="/circuits#monza">Monza</a> and <a href="/circuits#spa">Spa</a>.</p>

<h2 id="dirty-air">What is dirty air?</h2>
<p>Dirty air is the turbulence behind a racing car. Wings need smooth air to press the car onto the road. In dirty air they press less, so the car behind has less grip and its tyres slide and overheat. It is why a faster car can be stuck behind a slower one for many laps. Clean air is the opposite: nobody in front.</p>

<h2 id="racing-line">What are the racing line and the apex?</h2>
<p>The racing line is the quickest way round the circuit. For most corners that means starting wide, touching the inside, and letting the car run wide again. This makes the bend as gentle as possible, so you carry more speed.</p>
<p>The apex is the point where you are closest to the inside of the corner. Reaching it a little late usually gives a better exit, and a better exit is worth more than a brave entry because the straight comes next. In Take Pole, press L to paint the line on the road.</p>

<h2 id="tyres">What do the F1 tyre colours mean?</h2>
<p>The stripe on the side shows which tyre a car is using. Softer rubber grips better and wears out sooner.</p>
<div class="wide"><table><thead><tr><th>Tyre</th><th>Grip and life</th><th>When to use it</th></tr></thead><tbody>
<tr><td>${tyre('#e8342d', 'Soft, red')}</td><td>Most grip, shortest life</td><td>Qualifying and short runs</td></tr><tr><td>${tyre('#f5c518', 'Medium, yellow')}</td><td>In between</td><td>Most of a normal race</td></tr><tr><td>${tyre('#f5f1e8', 'Hard, white')}</td><td>Least grip, longest life</td><td>Long runs and hot days</td></tr><tr><td>${tyre('#2fae4e', 'Intermediate, green')}</td><td>Light tread</td><td>A damp or drying road</td></tr><tr><td>${tyre('#2b7de0', 'Wet, blue')}</td><td>Deep tread that pumps water away</td><td>Heavy rain</td></tr></tbody></table></div>
<p>In a dry Formula 1 race every driver must use at least two different dry tyres, so at least one stop is normal. Our game uses the same five colours.</p>
<img class="shot" src="/pages/rain.jpg" width="1200" height="675" loading="lazy" alt="F1-style cars on blue-marked wet tyres in heavy rain at Spa in Take Pole">

<h2 id="pit-stop">What are a pit stop and an undercut?</h2>
<p>A pit stop is a visit to the garage for new tyres. The crew needs only two to three seconds. Driving slowly through the pit lane costs far more, often around 20 seconds in total, so choosing the right lap matters.</p>
<p>An undercut is stopping <em>before</em> the car you want to pass. For a lap or two you have fresh tyres and they do not. If you gain enough, you are ahead when they come out of their own stop. Staying out longer to gain time instead is called an overcut.</p>
<div class="go"><a class="play" href="/">Try it in a race</a><span>Pick five laps or more, and tyre choice starts to matter.</span></div>`);

const INFO = {
  monza: ['Italy', '5.793', 11, 1950, 'The fastest circuit on the calendar. Long straights, three chicanes, and the car on its limit through Lesmo, Ascari and the long last corner.', 'Brake hard in a straight line for the first chicane: from about 340 km/h almost to walking pace. Then keep the kerbs small. A clean exit from the last corner is worth more than anything else, because the main straight follows.', 'This is where our World No. 1 is decided.'],
  silverstone: ['Great Britain', '5.891', 18, 1950, 'Home of the first World Championship race. Wide, fast and flowing, on an old airfield.', 'Maggots, Becketts and Chapel are one long rhythm of left and right. Be patient in the first part, so the car is straight for the run down to Stowe.', ''],
  spa: ['Belgium', '7.004', 19, 1950, 'The longest lap here, through the forest of the Ardennes, where it can rain on one half of the circuit and be dry on the other.', 'Get a good exit from La Source, the hairpin at the start. It gives you speed through Eau Rouge and Raidillon and all the way up the Kemmel straight, the best place to use a slipstream.', ''],
  suzuka: ['Japan', '5.807', 18, 1987, 'The only figure-of-eight circuit in Formula 1: the road crosses over itself on a bridge.', 'The Esses in the first part are all rhythm. Lift a little in the first one, or you will be wide in all the others. Later, 130R is a very fast left that rewards a calm hand.', ''],
  interlagos: ['Brazil', '4.309', 15, 1973, 'Short, up and down, and run anticlockwise, so most corners go left. Races here are rarely quiet.', 'The first corner, the Senna S, drops away as you turn. Stay inside for the first part so you are ready for the second. The climb after the last real corner, Junção, is one long run to the line.', 'In our game this circuit is flat.'],
  yasmarina: ['Abu Dhabi', '5.554', 21, 2009, 'Built from nothing on an island, with a pit exit that goes under the track. Take Pole uses the layout raced until 2020.', 'Two long straights with a chicane between them are made for passing. The last part, around the hotel, is slow and tight, so look after your rear tyres until then.', ''],
};
const laps = []; for (const c of CIRCUITS) { const T = await loadTrack(c.id), P = []; for (let i = 0; i < T.N; i += 10) P.push([T.x[i], -T.y[i]]); const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, k = 400 / Math.max(w, h), q = ([x, y]) => `${((x - x0) * k).toFixed(1)} ${((y - y0) * k).toFixed(1)}`, nx = -T.ty[0], ny = T.tx[0], s = [[T.x[0] + nx * 16 / k, -(T.y[0] + ny * 16 / k)], [T.x[0] - nx * 16 / k, -(T.y[0] - ny * 16 / k)]].map((p) => q(p).split(' '));
  const [land, km, turns, year, what, tip, note] = INFO[c.id]; if (Math.abs(T.length / 1000 - km) > 0.03) throw new Error(c.id + ' length');
  laps.push(`<section class="lap" id="${c.id}"><svg viewBox="-8 -8 ${(w * k + 16).toFixed(0)} ${(h * k + 16).toFixed(0)}" role="img" aria-label="Map of ${c.name}"><path d="M${P.map(q).join('L')}Z"/><line x1="${s[0][0]}" y1="${s[0][1]}" x2="${s[1][0]}" y2="${s[1][1]}"/></svg>
<div><h2>${c.name}</h2><dl><div><dt>Country</dt><dd>${land}</dd></div><div><dt>Lap</dt><dd>${km} km</dd></div><div><dt>Corners</dt><dd>${turns}</dd></div><div><dt>First Grand Prix</dt><dd>${year}</dd></div></dl>
<p>${what} ${note}</p><p><strong>How to be quick:</strong> ${tip}</p><h3>Fastest laps in Take Pole</h3><ol class="best" data-track="${c.id}"><li>Loading</li></ol><div class="go"><a class="play" href="/?track=${c.id}">Drive ${c.name}</a></div></div></section>`.replace(/ <\/p>/g, '</p>')); }
page('circuits.html', '/circuits', 'Race Monza, Silverstone, Spa and Suzuka Online | Take Pole', 'Drive six real Grand Prix circuit layouts free in your browser: Monza, Silverstone, Spa, Suzuka, Interlagos and Yas Marina. Maps, tips and live lap times.', `
<div class="hero"><h1>Six real circuits, free to drive</h1>
<p class="lead">Every corner is where it is in real life, taken from map data. Pick one, set a lap, and see if your name makes the list.</p>
<ul class="toc">${CIRCUITS.map((c) => `<li><a href="#${c.id}">${c.name}</a></li>`).join('')}</ul></div>
${laps.join('\n')}
<h2>Racing here with friends</h2><p>All six circuits work for practice, for a race against the computer and for a <a href="/race-with-friends">race with friends</a>, dry or in the rain. New to the words? Read what <a href="/racing-words">slipstream, apex and undercut</a> mean.</p>`, `<script type="module">
for (const box of document.querySelectorAll('.best')) {
  const say = (t) => box.replaceChildren(Object.assign(document.createElement('li'), { textContent: t }));
  fetch('/api/state?track=' + box.dataset.track).then((r) => (r.ok ? r.json() : Promise.reject())).then(({ board }) => { if (!board.length) return say('No laps yet. Yours could be first.');
    box.replaceChildren(...board.slice(0, 3).map((b) => { const li = document.createElement('li'), t = document.createElement('span'); t.textContent = Math.floor(b.ms / 60000) + ':' + ((b.ms % 60000) / 1000).toFixed(3).padStart(6, '0'); li.append(b.name, t); return li; })); }).catch(() => say('Lap times are not available right now.'));
}
</script>
`);

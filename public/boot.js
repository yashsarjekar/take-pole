// Which circuit this page shows: a link can name it, otherwise the last one used
try { window.TP_TRACK = new URLSearchParams(location.search).get('track') || localStorage.track || 'monza'; } catch (e) { window.TP_TRACK = 'monza'; }
// Runs before the game: if it cannot start, say why and what to do instead of loading forever.
(function () {
  var shown = false;
  // The start screen can be used straight away: what was tapped is remembered and happens as soon as the game is ready (main.js sets TP_GO)
  try { window.TP_NEW = !localStorage.seen && !localStorage.token; } catch (e) { window.TP_NEW = true; }
  var auto = /^#(race=|watch)/.test(location.hash); try { auto = auto || sessionStorage.setup; } catch (e) { /* private window */ }
  var load = document.getElementById('load'), say = document.getElementById('loadMsg'); if (auto) { load.classList.add('auto'); if (/^#race=/.test(location.hash)) say.textContent = 'Opening your friend\u2019s race\u2026'; }
  function pick(what, words) { return function () {
    window.TP_PICK = what; document.getElementById('raceNow').disabled = what === 'race'; say.textContent = words;
    try { var A = window.AudioContext || window.webkitAudioContext; if (A && !window.TP_AUDIO) { window.TP_AUDIO = new A(); window.TP_AUDIO.resume(); } } catch (e) { /* no sound */ } // phones allow sound only from a tap
    if (window.TP_GO) setTimeout(window.TP_GO, 30); }; }
  document.getElementById('raceNow').onclick = pick('race', 'Taking you to the grid\u2026'); document.getElementById('allOpts').onclick = pick('menu', 'Opening the menu\u2026');
  function aboutIn(box) { var move = function () { var about = document.getElementById('about'); if (about) box.appendChild(about); }; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', move); else move(); } // what the game is, and pages that work without 3D
  function stop(title, lines) {
    var box = document.getElementById('load'); if (shown || !box) return; shown = true;
    box.className = 'stopped'; box.textContent = ''; box.setAttribute('role', 'alert');
    var h = document.createElement('b'); h.textContent = title; box.appendChild(h);
    lines.forEach(function (t) { var p = document.createElement('span'); p.textContent = t; box.appendChild(p); });
    var b = document.createElement('button'); b.textContent = 'Try again'; b.onclick = function () { location.reload(); }; box.appendChild(b);
    aboutIn(box);
  }
  // ---- Is the graphics card really being used? ----
  // A web page is not allowed to switch this setting on by itself, so we work out which browser this is and show the exact steps.
  function steps() {
    var ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), phone = /Android/.test(ua), mac = /Mac/.test(ua) && !ios;
    var page = function (name, url, what) { return { name: name, url: url, list: ['Open a new tab and paste this address: ' + url, 'Turn on "' + (what || 'Use graphics acceleration when available') + '"', 'Press Relaunch, then come back to this page'] }; };
    if (ios) return { name: 'iPhone or iPad', list: ['Open Settings, then Privacy & Security, then Lockdown Mode. If it is on, it blocks 3D: turn it off for this site or play on another device', 'Update to the latest iOS', 'Close other apps and open this page again'] };
    if (phone) return { name: /Firefox/.test(ua) ? 'Firefox on Android' : 'your phone', list: ['Turn off Battery Saver', 'Update your browser in the Play Store', 'Open this page again'] };
    if (/Edg\//.test(ua)) return page('Microsoft Edge', 'edge://settings/system');
    if (/OPR\//.test(ua)) return page('Opera', 'opera://settings/system');
    if (/Vivaldi/.test(ua)) return page('Vivaldi', 'vivaldi://settings/webpages', 'Use Hardware Acceleration When Available');
    if (navigator.brave) return page('Brave', 'brave://settings/system');
    if (/Firefox\//.test(ua)) return { name: 'Firefox', url: 'about:preferences#general', list: ['Open a new tab and paste this address: about:preferences#general', 'Scroll down to Performance and untick "Use recommended performance settings"', 'Tick "Use hardware acceleration when available"', 'Restart Firefox, then come back to this page'] };
    if (/Chrome\//.test(ua)) return page('Chrome', 'chrome://settings/system');
    if (/Safari\//.test(ua) && mac) return { name: 'Safari', list: ['Safari always uses the graphics card, so there is no switch for it', 'Update macOS in System Settings, General, Software Update', 'If Lockdown Mode is on (System Settings, Privacy & Security), turn it off for this site', 'Restart Safari, or open this page in Chrome'] };
    return { name: 'your browser', list: ['Open your browser settings and search for "acceleration"', 'Turn on hardware or graphics acceleration', 'Restart the browser, then come back to this page'] };
  }
  function graphics(none) {
    var how = steps(), box = document.createElement('div'), add = function (tag, text, to) { var e = document.createElement(tag); if (text) e.textContent = text; (to || box).appendChild(e); return e; };
    shown = none; box.id = 'gpu'; box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-labelledby', 'gpuT'); var card = add('div');
    add('h2', none ? 'Turn on graphics to play' : 'Graphics acceleration is off', card).id = 'gpuT';
    add('p', none ? 'Your browser is not letting this page draw in 3D, so the game cannot start.' : 'Your browser would have to draw the game without the graphics card. It would be slow and jerky.', card);
    add('p', 'How to turn it on in ' + how.name + ':', card).className = 'how'; var ol = add('ol', '', card); how.list.forEach(function (t) { add('li', t, ol); });
    var row = add('div', '', card); row.className = 'btns'; var b;
    if (how.url) { b = add('button', 'Copy address', row); b.className = 'hot'; b.onclick = function () { var me = this, ok = function () { me.textContent = 'Copied. Paste it in a new tab'; }, old = function () { var i = add('textarea', how.url, card); i.select(); try { document.execCommand('copy'); ok(); } catch (e) { me.textContent = how.url; } i.remove(); }; if (navigator.clipboard && isSecureContext) navigator.clipboard.writeText(how.url).then(ok, old); else old(); }; }
    b = add('button', 'Check again', row); b.onclick = function () { location.reload(); };
    if (!none) { b = add('button', 'Play anyway', row); b.onclick = function () { try { sessionStorage.slowOk = '1'; } catch (e) { /* private window */ } var about = document.getElementById('about'); if (about) document.getElementById('menu').appendChild(about); box.remove(); start(); }; }
    document.body.appendChild(box); if (none) document.getElementById('load').remove(); aboutIn(box);
  }
  window.TP_GPU = function () { // 'none', 'software' or 'ok', with the name the browser gives the graphics card
    var gl = null, name = '', strict = null; try { gl = document.createElement('canvas').getContext('webgl2'); } catch (e) { /* treated as none */ }
    if (!gl) return { state: 'none', name: '' };
    try { var x = gl.getExtension('WEBGL_debug_renderer_info'); name = String((x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''); } catch (e) { /* hidden by the browser */ }
    var slow = /swiftshader|llvmpipe|softpipe|software|basic render|gdi generic|apple software|warp/i.test(name);
    if (!slow) { try { strict = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); slow = !strict; } catch (e) { /* cannot tell */ } }
    [gl, strict].forEach(function (g) { var l = g && g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); });
    return { state: slow ? 'software' : 'ok', name: name };
  };
  var gpu = window.TP_GPU(), told = false; window.TP_3D = gpu.state; try { told = sessionStorage.slowOk === '1'; } catch (e) { /* private window */ }
  // The game itself loads only where it can run. Without a graphics card it would freeze the page for half a minute, also for Google's page checker
  var begun = false;
  function start() { if (begun) return; begun = true; var s = document.createElement('script'); s.type = 'module'; s.src = 'main.js'; s.onerror = function () { failed({ message: '' }); }; document.body.appendChild(s); }
  if (gpu.state === 'none') graphics(true); else if (gpu.state === 'software' && !told) graphics(false);
  window.TP_READY = function () { if (gpu.state === 'ok' || (gpu.state === 'software' && told)) start(); }; // called at the end of the page
  function failed(e) { if (window.TP_GO || !document.getElementById('load')) return; stop('The game could not start', ['Something went wrong while loading. Check your connection and try again.', String((e.reason && e.reason.message) || e.message || '').slice(0, 160)]); }
  addEventListener('error', failed); addEventListener('unhandledrejection', failed);
})();

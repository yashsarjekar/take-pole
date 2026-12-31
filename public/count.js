// Counts visits and games for the owner: the server only adds one to a total for the day, so nobody can be followed.
const post = (path, data) => fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), keepalive: true }).catch(() => {});
export const played = (what) => post('played', { what });
// How far a visit gets, once per tab: ready (the game has loaded), began (first drive), corner2 (past the second corner), onelap (first full lap)
export function reached(what) { try { if (sessionStorage['got:' + what]) return; sessionStorage['got:' + what] = 1; played(what); } catch { /* storage switched off: not counted */ } }
export function waited(ms) { reached(ms < 3e3 ? 'wait3' : ms < 6e3 ? 'wait6' : ms < 12e3 ? 'wait12' : 'wait99'); }
try {
  const page = document.documentElement.dataset.page || '/', day = new Date().toDateString(), key = 'been:' + page;
  if (!sessionStorage[key]) { // once per page and tab, so reloading or changing circuit is not a new visit
    const opened = !Object.keys(sessionStorage).some((k) => k.startsWith('been:')), today = localStorage.lastDay !== day, fresh = !localStorage.lastDay && !localStorage.seen;
    sessionStorage[key] = 1; localStorage.lastDay = day; post('visit', { page, opened, today, fresh });
    if (page === '/') { if (matchMedia('(pointer: coarse)').matches) reached('touch'); if (window.TP_3D && window.TP_3D !== 'ok') reached('no3d'); }
  }
} catch { /* storage switched off: not counted */ }

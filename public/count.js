// Counts visits and games for the owner: the server only adds one to a total for the day, so nobody can be followed.
const post = (path, data) => fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), keepalive: true }).catch(() => {});
export const played = (what) => post('played', { what });
try {
  const page = document.documentElement.dataset.page || '/', day = new Date().toDateString(), key = 'been:' + page;
  if (!sessionStorage[key]) { // once per page and tab, so reloading or changing circuit is not a new visit
    const opened = !Object.keys(sessionStorage).some((k) => k.startsWith('been:')), today = localStorage.lastDay !== day, fresh = !localStorage.lastDay && !localStorage.seen;
    sessionStorage[key] = 1; localStorage.lastDay = day; post('visit', { page, opened, today, fresh });
  }
} catch { /* storage switched off: not counted */ }

// npm run stats: visits, games and how the player test is going. Only reads the database, so the game can stay on.
// npm run stats:live does the same for the game on the web.
import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_PUBLIC_URL || process.env.DATABASE_URL || 'postgresql://localhost/takepole', options: `-c search_path=${process.env.DB_SCHEMA || 'public'}` }); await c.connect();
const meta = Object.fromEntries((await c.query('select key, value from meta')).rows.map((r) => [r.key, r.value]));
const [p] = (await c.query('select count(*)::int accounts, coalesce(sum(races),0)::int races, count(*) filter (where best_ms is not null or exists (select 1 from records r where r.player = players.id))::int timed, count(*) filter (where races > 0)::int raced from players where not bot')).rows; await c.end();
const row = (w, ...x) => console.log(x.map((v, i) => String(v).padEnd(w[i] ?? w.at(-1))).join('')), n = (v) => v || 0;
const daily = Object.entries(meta.daily ?? {}).sort(), start = Object.entries(meta.stats ?? {}).sort(), sum = (l, k) => l.reduce((t, [, d]) => t + n(d[k]), 0);

console.log('\nSO FAR');
const W = [34, 10]; row(W, 'Browsers that opened the game', sum(start, 'start')); row(W, 'Accounts', p.accounts); row(W, 'Accounts with a clean lap', p.timed); row(W, 'Accounts that raced friends', p.raced); row(W, 'Finishes in friend races', p.races); row(W, 'Challenge runs for No. 1', n(meta.challenges));
if (daily.length) { row(W, 'Visits since ' + daily[0][0], sum(daily, 'visits')); row(W, 'Games since ' + daily[0][0], ['practice', 'first', 'grid', 'friends', 'alone', 'challenge'].reduce((t, k) => t + sum(daily, k), 0)); }

console.log('\nEACH DAY (days change at midnight UTC, 5:30 am in India)');
if (!daily.length) console.log('Nothing counted yet.'); else {
  const D = [12, 9, 9, 9, 11, 11, 11, 11, 11, 12, 11]; row(D, 'Day', 'Visits', 'People', 'New', 'First lap', 'Practice', 'Grid race', 'Friends', 'No. 1 run', 'Reaction', 'Accounts');
  const show = (name, l) => row(D, name, sum(l, 'visits'), sum(l, 'people'), sum(l, 'fresh'), sum(l, 'first'), sum(l, 'practice'), sum(l, 'grid') + sum(l, 'alone'), sum(l, 'friends'), sum(l, 'challenge'), sum(l, 'reaction'), `+${sum(l, 'joined')} -${sum(l, 'left')}`);
  for (const d of daily.slice(-30)) show(d[0], [d]); show('All', daily);
  const F = [12, 13, 16, 16, 17, 18, 14, 13], part = (l, k, of) => { const a = sum(l, k), b = sum(l, of); return b ? `${a} (${Math.round((a / b) * 100)}%)` : String(a); }, had = daily.filter(([, d]) => 'ready' in d);
  for (const [, d] of daily) d.opened = n(d['page:/']) + n(d['page:itch']); // on the site and on itch.io
  if (had.length) { console.log('\nWHERE PEOPLE LEAVE (each step as a share of the visits to the game)'); row(F, 'Day', 'Opened', 'Game loaded', 'Began driving', 'Second corner', 'Finished a lap', 'On a phone', 'No 3D'); const line = (name, l) => row(F, name, sum(l, 'opened'), ...['ready', 'began', 'corner2', 'onelap', 'touch', 'no3d'].map((k) => part(l, k, 'opened'))); for (const d of had.slice(-14)) line(d[0], [d]); line('All', had);
    const w = ['wait3', 'wait6', 'wait12', 'wait99'], all = w.reduce((t, k) => t + sum(had, k), 0); console.log(`Waiting for the game to load: ${['under 3 s', '3 to 6 s', '6 to 12 s', 'longer'].map((t, i) => `${t} ${all ? Math.round((sum(had, w[i]) / all) * 100) : 0}%`).join(', ')}`); }
  console.log('\nPAGES'); const pages = {}; for (const [, d] of daily) for (const [k, v] of Object.entries(d)) if (k.startsWith('page:')) pages[k.slice(5)] = n(pages[k.slice(5)]) + v; for (const [k, v] of Object.entries(pages).sort((a, b) => b[1] - a[1])) row(W, k === '/' ? '/ (the game)' : k === 'itch' ? 'itch.io (the game)' : k, v);
}

console.log('\nNEW PLAYERS, BY THE DAY THEY FIRST CAME');
const pc = (a, of) => (of ? `${n(a)} (${Math.round((n(a) / of) * 100)}%)` : '-'), P = [17], old = (d) => Date.now() - Date.parse(d + 'T00:00:00Z') > 2.5 * 864e5; // the next day has to be over everywhere before its return count is final
if (!start.length) console.log('Nobody counted yet.'); else {
  row(P, 'First visit', 'New players', 'Finished a lap', 'Back next day', 'Friend joined'); for (const [d, s] of start) row(P, d, s.start, pc(s.lap, s.start), old(d) ? pc(s.back, s.start) : `${s.back} so far`, pc(s.invite, s.start));
  const all = sum(start, 'start'), done = start.filter(([d]) => old(d)); row(P, 'All', all, pc(sum(start, 'lap'), all), done.length ? pc(sum(done, 'back'), sum(done, 'start')) : 'too early', pc(sum(start, 'invite'), all)); row(P, 'Good sign', '', '70% or more', '25% or more', '15% or more');
}
console.log('');

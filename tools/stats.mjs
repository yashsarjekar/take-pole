// npm run stats: how the player test is going. Reads the database only, so the game can stay on.
import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL || 'postgresql://localhost/takepole', options: `-c search_path=${process.env.DB_SCHEMA || 'public'}` }); await c.connect();
const days = Object.entries((await c.query("select value from meta where key = 'stats'")).rows[0]?.value ?? {}).sort(); await c.end();
if (!days.length) { console.log('Nobody counted yet.'); process.exit(); }
const pc = (n, of) => (of ? `${n} (${Math.round((n / of) * 100)}%)` : '-'), line = (...x) => console.log(x.map((v) => String(v).padEnd(17)).join(''));
line('First visit', 'New players', 'Finished a lap', 'Back next day', 'Friend joined');
// The next day has to be over everywhere before its return count is final
const old = (d) => Date.now() - Date.parse(d + 'T00:00:00Z') > 2.5 * 864e5, sum = { start: 0, lap: 0, back: 0, invite: 0, asked: 0 };
for (const [d, s] of days) { line(d, s.start, pc(s.lap, s.start), old(d) ? pc(s.back, s.start) : `${s.back} so far`, pc(s.invite, s.start)); for (const k of ['start', 'lap', 'invite']) sum[k] += s[k]; if (old(d)) { sum.back += s.back; sum.asked += s.start; } }
line('All', sum.start, pc(sum.lap, sum.start), sum.asked ? pc(sum.back, sum.asked) : 'too early', pc(sum.invite, sum.start)); line('Good sign', '', '70% or more', '25% or more', '15% or more');

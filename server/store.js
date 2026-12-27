// Keeps the game's records in Postgres. The game works from memory and every change is written through here
// in order, inside a transaction, before the player gets an answer.
import { existsSync, readFileSync } from 'node:fs';
import pg from 'pg';

export const TABLES = `
create table if not exists players (
  id text primary key, name text not null, bot boolean not null default false, password text, legacy_token text,
  avatar jsonb, car jsonb, best_ms integer, best_lap text, races integer not null default 0, wins integer not null default 0,
  podiums integer not null default 0, rematch text, created_at timestamptz not null default now());
create unique index if not exists players_name on players (lower(name));
create table if not exists sessions (token_hash text primary key, player text not null references players on delete cascade, seq bigserial);
create index if not exists sessions_player on sessions (player);
create table if not exists laps (id text primary key, player text not null references players on delete cascade, ms integer not null, official boolean not null, at timestamptz not null, inputs bytea not null);
create table if not exists records (player text not null references players on delete cascade, circuit text not null, ms integer not null, lap text not null, primary key (player, circuit));
create table if not exists tickets (id text primary key, player text not null references players, ref text not null unique, kind text not null, runs_left integer not null check (runs_left >= 0), at timestamptz not null);
create table if not exists attempts (id text primary key, player text not null references players, at timestamptz not null, used boolean not null);
create table if not exists reigns (n integer primary key, player text not null references players, lap text not null, ms integer not null, from_at timestamptz not null, to_at timestamptz);
alter table players add column if not exists face text;
alter table players add column if not exists email text;
create table if not exists faces (id text primary key, player text not null references players on delete cascade, at timestamptz not null, picture bytea not null);
create table if not exists meta (key text primary key, value jsonb not null);`;
// tickets and players.rematch are left from when a challenge cost $1. Nothing writes them now.
export const blank = () => ({ players: {}, laps: {}, attempts: {}, faces: {}, reigns: [], challenges: 0, stats: {}, daily: {} });
const when = (ms) => (ms == null ? null : new Date(ms)), ms = (d) => (d == null ? null : d.getTime());

export class PgStore {
  constructor(url, schema = 'public') { this.schema = schema; this.pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 5000, options: `-c search_path=${schema}` }); this.pool.on('error', (e) => console.error('Postgres:', e.message)); this.queue = Promise.resolve(); this.dirty = new Map(); this.stored = new Set(); }
  // Connects, builds the tables if needed, brings an old db.json across once, and returns everything
  async open(oldFile) {
    this.guard = await this.pool.connect(); // held for as long as the game runs: two servers must never share one set of records
    for (let i = 0; ; i++) { const { rows } = await this.guard.query('select pg_try_advisory_lock(hashtext($1)) ok', ['takepole:' + this.schema]); if (rows[0].ok) break; if (i > 20) throw Object.assign(new Error('Another copy of the game is already using this database'), { code: 'BUSY' }); await new Promise((r) => setTimeout(r, 500)); }
    this.guard.on('error', (e) => { console.error('Lost the database connection:', e.message); process.exit(1); }); // the host restarts us with a clean view
    if (this.schema !== 'public') await this.guard.query(`create schema if not exists ${this.schema}`);
    await this.guard.query(TABLES);
    const empty = !(await this.guard.query('select 1 from players union all select 1 from meta limit 1')).rowCount; // meta is filled by the first save, so deleting every player later does not bring the old file back
    if (empty && oldFile && existsSync(oldFile)) { const old = JSON.parse(readFileSync(oldFile, 'utf8')); this.all(old); this.save(old); await this.flushed(); console.log(`Copied ${Object.keys(old.players).length} players and ${Object.keys(old.laps).length} laps from ${oldFile} into Postgres. The old file is kept as a backup.`); }
    const n = (await this.guard.query('select n from reigns order by n')).rows; // close gaps left by rows deleted by hand
    if (n.some((r, i) => r.n !== i)) { await this.guard.query('update reigns set n = -1 - n'); await this.guard.query('update reigns r set n = q.i from (select n, row_number() over (order by n desc) - 1 i from reigns) q where q.n = r.n'); }
    return this.load();
  }
  async load() {
    const q = async (t) => (await this.pool.query(t)).rows, db = blank();
    for (const r of await q('select * from players')) db.players[r.id] = JSON.parse(JSON.stringify({ id: r.id, name: r.name, bot: r.bot || undefined, lock: r.password ?? undefined, token: r.legacy_token ?? undefined, avatar: r.avatar ?? undefined, car: r.car ?? undefined, face: r.face ?? undefined, email: r.email ?? undefined, best: r.best_ms ?? undefined, bestLap: r.best_lap ?? undefined, races: r.races, wins: r.wins, podiums: r.podiums, at: ms(r.created_at) }));
    for (const r of await q('select * from sessions order by seq')) (db.players[r.player].sessions ??= []).push(r.token_hash);
    for (const r of await q('select * from records')) (db.players[r.player].bests ??= {})[r.circuit] = { ms: r.ms, lap: r.lap };
    for (const r of await q('select * from laps')) db.laps[r.id] = { player: r.player, ms: r.ms, official: r.official, at: ms(r.at), data: r.inputs.toString('base64') };
    for (const r of await q('select * from faces')) db.faces[r.id] = { player: r.player, at: ms(r.at), data: r.picture.toString('base64') };
    for (const r of await q('select * from attempts')) db.attempts[r.id] = { player: r.player, at: ms(r.at), used: r.used };
    db.reigns = (await q('select * from reigns order by n')).map((r) => ({ player: r.player, lap: r.lap, ms: r.ms, from: ms(r.from_at), to: ms(r.to_at) }));
    this.stored = new Set(Object.keys(db.players)); db.challenges = (await q("select value from meta where key = 'challenges'"))[0]?.value ?? 0; db.stats = (await q("select value from meta where key = 'stats'"))[0]?.value ?? {}; db.daily = (await q("select value from meta where key = 'daily'"))[0]?.value ?? {}; return db;
  }
  // Players the game knows but the database no longer has. Skips a turn if anything is being saved, so a new player is never mistaken for a deleted one.
  async missing(db) {
    const mark = this.queue; await mark; if (this.queue !== mark) return []; const known = Object.keys(db.players);
    const have = new Set((await this.pool.query('select id from players')).rows.map((r) => r.id)); return this.queue === mark ? known.filter((k) => !have.has(k)).map((k) => (this.stored.delete(k), k)) : [];
  }
  touch(kind, id) { this.dirty.set(kind + ':' + id, [kind, id]); }
  all(db) { for (const k of ['players', 'laps', 'attempts', 'faces']) for (const id of Object.keys(db[k] || {})) this.touch(k, id); db.reigns.forEach((_, i) => this.touch('reigns', i)); }
  // Turns the changed things into statements straight away, so later changes cannot leak into this batch
  save(db) {
    let who = null; const jobs = [], add = (o, text, values) => jobs.push([o, text, values, who]), order = { players: 0, laps: 1, reigns: 2, attempts: 2, faces: 2 };
    for (const [kind, id] of this.dirty.values()) {
      who = null; // whose change this is, see write
      if (kind === 'stats' || kind === 'daily') { add(5, 'insert into meta (key,value) values ($1,$2) on conflict (key) do update set value=$2', [kind, JSON.stringify(db[kind])]); continue; }
      if (kind === 'gone') { for (const t of ['reigns', 'attempts', 'tickets']) add(1.6, `delete from ${t} where player=$1`, [id]); add(1.7, 'delete from players where id=$1', [id]); continue; } // log-ins, laps, records and faces go with the player
      if (kind === 'reigns' && id === 'all') { add(1.5, 'delete from reigns', []); db.reigns.forEach((r, i) => { who = r.player; add(2, 'insert into reigns (n,player,lap,ms,from_at,to_at) values ($1,$2,$3,$4,$5,$6) on conflict (n) do update set to_at=$6', [i, r.player, r.lap, r.ms, when(r.from), when(r.to)]); }); continue; }
      const o = order[kind], r = db[kind][id]; if (!r && kind === 'players') continue; // deleted a moment ago
      who = kind === 'players' ? id : r?.player ?? null;
      if (kind === 'players') {
        add(0, `insert into players (id,name,bot,password,legacy_token,avatar,car,best_ms,best_lap,races,wins,podiums,created_at,face,email) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,coalesce($13,now()),$14,$15)
          on conflict (id) do update set name=$2,password=$4,legacy_token=$5,avatar=$6,car=$7,best_ms=$8,best_lap=$9,races=$10,wins=$11,podiums=$12,face=$14,email=$15`, [r.id, r.name, !!r.bot, r.lock ?? null, r.token ?? null, r.avatar ?? null, r.car ?? null, r.best ?? null, r.bestLap ?? null, r.races || 0, r.wins || 0, r.podiums || 0, when(r.at), r.face ?? null, r.email ?? null]);
        add(3, 'delete from sessions where player=$1 and not (token_hash = any($2))', [id, r.sessions || []]); for (const s of r.sessions || []) add(3, 'insert into sessions (token_hash,player) values ($1,$2) on conflict do nothing', [s, id]);
        for (const [c, b] of Object.entries(r.bests || {})) add(3, 'insert into records (player,circuit,ms,lap) values ($1,$2,$3,$4) on conflict (player,circuit) do update set ms=$3,lap=$4', [id, c, b.ms, b.lap]);
      } else if (kind === 'laps') r ? add(o, 'insert into laps (id,player,ms,official,at,inputs) values ($1,$2,$3,$4,$5,$6) on conflict (id) do nothing', [id, r.player, r.ms, r.official, when(r.at), Buffer.from(r.data, 'base64')]) : add(4, 'delete from laps where id=$1', [id]);
      else if (kind === 'faces') r ? add(o, 'insert into faces (id,player,at,picture) values ($1,$2,$3,$4) on conflict (id) do nothing', [id, r.player, when(r.at), Buffer.from(r.data, 'base64')]) : add(4, 'delete from faces where id=$1', [id]);
      else if (kind === 'attempts') r ? add(o, 'insert into attempts (id,player,at,used) values ($1,$2,$3,$4) on conflict (id) do update set used=$4', [id, r.player, when(r.at), r.used]) : add(4, 'delete from attempts where id=$1', [id]);
      else if (kind === 'reigns') add(o, 'insert into reigns (n,player,lap,ms,from_at,to_at) values ($1,$2,$3,$4,$5,$6) on conflict (n) do update set to_at=$6', [id, r.player, r.lap, r.ms, when(r.from), when(r.to)]);
    }
    who = null; add(5, "insert into meta (key,value) values ('challenges',$1) on conflict (key) do update set value=$1", [JSON.stringify(db.challenges)]); this.dirty.clear();
    jobs.sort((a, b) => a[0] - b[0]); this.queue = this.queue.then(() => this.write(jobs));
  }
  // Nothing is written for a player who was stored before and is now gone: somebody deleted them, and saving would bring them back
  async write(jobs) {
    const ids = [...new Set(jobs.map((j) => j[3]).filter(Boolean))];
    for (let i = 0; ; i++) {
      let c; try { c = await this.pool.connect(); await c.query('begin'); const have = new Set((await c.query('select id from players where id = any($1) for key share', [ids])).rows.map((r) => r.id)), gone = new Set(ids.filter((k) => this.stored.has(k) && !have.has(k)));
        for (const [, text, values, who] of jobs) if (!gone.has(who)) await c.query(text, values); await c.query('commit'); c.release(); for (const k of ids) if (!gone.has(k)) this.stored.add(k); return; } catch (e) {
        if (c) { await c.query('rollback').catch(() => {}); c.release(e); } console.error('Could not save, trying again:', e.message);
        if (/^(22|23|42)/.test(e.code || '')) { console.error('This change cannot be stored; stopping so records stay correct.'); process.exit(1); } // memory and database would disagree
        await new Promise((r) => setTimeout(r, Math.min(5000, 200 * 2 ** i)));
      }
    }
  }
  flushed() { return this.queue; }
  async close() { await this.queue; this.guard?.release(true); await this.pool.end(); }
}

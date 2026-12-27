// Everything in the records database as one squeezed file, and back again. Only reads when saving, so the game can stay on.
// npm run backup copies the live records to the backups folder on this computer. Logins in progress are left out: after a restore, players log in again.
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { TABLES } from './store.js';
const NAMES = ['players', 'laps', 'records', 'tickets', 'attempts', 'reigns', 'faces', 'meta']; // players first: the others point to them
const open = async (url, schema) => { const c = new pg.Client({ connectionString: url, options: `-c search_path=${schema}` }); await c.connect(); return c; };
export async function dump(url, schema = 'public') {
  const c = await open(url, schema); try {
    await c.query('begin transaction isolation level repeatable read read only'); const tables = {}; // one moment in time, even while people play
    for (const t of NAMES) tables[t] = (await c.query(`select row_to_json(t) r from ${t} t`)).rows.map((x) => x.r);
    await c.query('commit'); return await promisify(gzip)(JSON.stringify({ game: 'take-pole', version: 1, at: new Date().toISOString(), tables }));
  } finally { await c.end(); }
}
export async function read(file) { const d = JSON.parse(await promisify(gunzip)(file)); if (d.game !== 'take-pole' || d.version !== 1 || NAMES.some((t) => !Array.isArray(d.tables[t]))) throw new Error('This is not a Take Pole backup'); return d; }
export const counts = (d) => Object.fromEntries(NAMES.map((t) => [t, d.tables[t].length]));
// Refuses to touch a database that already has players
export async function restore(file, url, schema = 'public') {
  const d = await read(file), c = await open(url, schema); try {
    if (schema !== 'public') await c.query(`create schema if not exists ${schema}`); await c.query(TABLES);
    if ((await c.query('select 1 from players limit 1')).rowCount) throw new Error('That database already has players in it. A backup can only go into an empty one');
    await c.query('begin'); for (const t of NAMES) await c.query(`insert into ${t} select * from json_populate_recordset(null::${t}, $1)`, [JSON.stringify(d.tables[t])]); await c.query('commit'); return counts(d);
  } finally { await c.end(); }
}
// Run on the web host by npm run backup: prints the file as text between two marks, with a checksum
if (process.argv[2] === 'print') { const f = await dump(process.env.DATABASE_URL || 'postgresql://localhost/takepole', process.env.DB_SCHEMA || 'public'); console.log(`BACKUP-START ${createHash('sha256').update(f).digest('hex')}\n${f.toString('base64').replace(/.{1,2000}/g, '$&\n')}BACKUP-END`); }

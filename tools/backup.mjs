// npm run backup: saves the live records (accounts, laps, faces, counts) in the backups folder on this computer. Nothing on the web is changed.
// npm run backup -- restore <file>: puts one into the EMPTY database named by DATABASE_URL.
// The files hold players' email addresses, so they stay out of GitHub and only your user can open them.
import { spawnSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { counts, read, restore } from '../server/backup.mjs';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../backups'), [what, file] = process.argv.slice(2), tell = (n) => `${n.players} players, ${n.laps} laps, ${n.records} records, ${n.faces} faces`;
if (what === 'restore') {
  if (!file || !existsSync(file) || !process.env.DATABASE_URL) { console.error('Use: DATABASE_URL=... npm run backup -- restore backups/<file>'); process.exit(1); }
  try { console.log('Restored ' + tell(await restore(readFileSync(file), process.env.DATABASE_URL, process.env.DB_SCHEMA))); } catch (e) { console.error(e.message); process.exit(1); }
} else {
  const [cmd, ...args] = process.env.BACKUP_FROM === 'local' ? [process.execPath, 'server/backup.mjs', 'print'] : ['railway', 'ssh', '--service', 'take-pole', 'node', 'server/backup.mjs', 'print'];
  const r = spawnSync(cmd, args, { cwd: path.join(DIR, '..'), encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['inherit', 'pipe', 'inherit'] }), m = /BACKUP-START ([0-9a-f]{64})([\s\S]*?)BACKUP-END/.exec(r.stdout || '');
  const f = m && Buffer.from(m[2].replace(/[^A-Za-z0-9+/=]/g, ''), 'base64'); if (!m || createHash('sha256').update(f).digest('hex') !== m[1]) { console.error('The backup did not arrive complete, so nothing was saved. Try again.'); process.exit(1); }
  const d = await read(f); mkdirSync(DIR, { recursive: true, mode: 0o700 }); const to = path.join(DIR, `take-pole-${d.at.slice(0, 16).replace(/[:T]/g, '-')}.json.gz`); writeFileSync(to, f, { mode: 0o600 }); chmodSync(to, 0o600);
  console.log(`Saved ${tell(counts(d))}\nto backups/${path.basename(to)} (${Math.max(1, Math.round(f.length / 1024))} KB)`);
}

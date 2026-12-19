// SPDX-License-Identifier: AGPL-3.0-only
// Backup and restore of a TV's block list. The TV encrypts before sending and never sends the restore code, so this
// only stores, returns and deletes an unreadable blob. All POST, so the id stays out of URLs and request logs.
import { json, sha256, num, rateKey, wideKey, budgets, limits, slowDown, readWrite, COUNTER_ROWS } from './common.mjs';

// Billed rows for one stored backup (the table and its key), or for the 30-day note.
const BACKUP_ROWS = 2;

const ID = /^[0-9a-f]{64}$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
export const MAX_DATA = 28000;

export const BACKUP_LIMITS = (env) => ({ savesNetworkDaily: num(env.BACKUP_WRITE_DAILY, 60), readsNetworkDaily: num(env.BACKUP_READ_DAILY, 30),
  deletesNetworkDaily: num(env.BACKUP_DELETE_DAILY, 20), newNetworkDaily: num(env.BACKUP_NEW_NETWORK_DAILY, 3), newDaily: num(env.BACKUP_NEW_DAILY, 100),
  maxStored: num(env.BACKUP_MAX_STORED, 15000) });
// A backup neither saved nor restored for this long is deleted by the daily run: 397 days, never less than 13 months.
export const BACKUP_KEEP_MS = 397 * 86400000;
// A restore is noted at most this often per backup, so reading costs a write only once in a long while.
const READ_NOTE_MS = 30 * 86400000;

// The daily run's statements for the backups database.
export const pruneBackups = (env, now) => [
  // `updated` is in milliseconds. A row holding anything smaller (seconds, from some older writer) is left alone, not
  // taken for a very old backup and deleted.
  env.BACKUPS.prepare('DELETE FROM backups WHERE updated >= 1000000000000 AND updated < ? AND id_hash NOT IN (SELECT id_hash FROM backup_reads WHERE ts >= ?)').bind(now - BACKUP_KEEP_MS, now - BACKUP_KEEP_MS),
  env.BACKUPS.prepare('DELETE FROM backup_reads WHERE ts < ? OR id_hash NOT IN (SELECT id_hash FROM backups)').bind(now - BACKUP_KEEP_MS)];

// action: 'save' | 'get' | 'delete'. Limits are read first, then counted with take() (a guarded batch): a refused
// request writes nothing.
export async function backup(request, env, now, action) {
  const { body, refused } = await readWrite(request, action === 'save' ? MAX_DATA + 200 : 200);
  if (refused) return refused;
  const { id, data } = body;
  if (typeof id !== 'string' || !ID.test(id)) return json({ error: 'bad id' }, 400);
  if (action === 'save') {
    if (typeof data === 'string' && data.length > MAX_DATA) return json({ error: 'too large' }, 413);
    if (typeof data !== 'string' || !B64.test(data)) return json({ error: 'bad data' }, 400);
  }
  const L = BACKUP_LIMITS(env);
  const ip = await rateKey(request, env, now);
  const key = await sha256('backup:' + id);
  // Deleting has its own count, so a day's saving cannot stop someone removing their backup.
  const [prefix, limit] = action === 'save' ? ['bw:', L.savesNetworkDaily] : action === 'get' ? ['br:', L.readsNetworkDaily] : ['bd:', L.deletesNetworkDaily];
  // The backups database has a quarter of the public write budget to itself (its counters live in it), with the same
  // shares for one network and one allocation. Deleting is outside it: nobody's flood stops a family removing its backup.
  const wk = await wideKey(request, env, now);
  const spend = (rows) => budgets(env, rows, ip, wk, 4);
  if (action === 'get') {
    let gate = null, counted = false;
    try { gate = await limits(env, [[prefix + ip, limit], ...spend(COUNTER_ROWS)], now, env.BACKUPS); counted = gate.ok && await gate.take(); }
    catch (e) { gate = null; /* a full database must not stop anyone getting their list back */ }
    // Over the caller's own limit: refused. Only the day's budget spent: answered, not counted, nothing written.
    if (gate && !counted && !/^(w:all|wb:|wb48:)/.test(gate.key || '')) return slowDown(now, 'day', gate.key);
    const row = await env.BACKUPS.prepare('SELECT b.data, b.updated, r.ts AS read FROM backups b LEFT JOIN backup_reads r ON r.id_hash = b.id_hash WHERE b.id_hash = ?').bind(key).first();
    // The 30-day note is a statement of its own, written only by a counted request.
    if (row && counted && Math.max(row.updated, row.read || 0) < now - READ_NOTE_MS) {
      try { await env.BACKUPS.prepare('INSERT INTO backup_reads (id_hash, ts) VALUES (?, ?) ON CONFLICT(id_hash) DO UPDATE SET ts = excluded.ts').bind(key, now).run(); } catch (e) { /* the read still answers */ }
    }
    return row ? json({ ok: true, data: row.data, updated: row.updated }, 200, { 'cache-control': 'no-store' })
      : json({ error: 'not found' }, 404);
  }
  if (action === 'delete') {
    const gate = await limits(env, [[prefix + ip, limit]], now, env.BACKUPS);
    if (!gate.ok || !(await gate.take())) return slowDown(now, 'day', gate.key || 'bd');
    await env.BACKUPS.batch([env.BACKUPS.prepare('DELETE FROM backups WHERE id_hash = ?').bind(key),
      env.BACKUPS.prepare('DELETE FROM backup_reads WHERE id_hash = ?').bind(key)]);
    return json({ ok: true });
  }
  // New backups are also limited per allocation (an IPv6 /48, an IPv4 /24: one customer's many networks count once)
  // and for the service as a whole, so nobody can fill the database in a day.
  const known = await env.BACKUPS.prepare('SELECT b.updated, b.data = ? AS same, r.ts AS read FROM backups b LEFT JOIN backup_reads r ON r.id_hash = b.id_hash WHERE b.id_hash = ?').bind(data, key).first();
  const fresh = known ? 0 : 1;
  const gate = await limits(env, [[prefix + ip, limit, 'day', 1], ['bnn:' + wk, L.newNetworkDaily, 'day', fresh], ['bn:all', L.newDaily, 'day', fresh],
    ...spend(COUNTER_ROWS + BACKUP_ROWS + 2 * COUNTER_ROWS * fresh)], now, env.BACKUPS);
  if (!gate.ok) return slowDown(now, 'day', gate.key);
  // Counted first, in a batch of its own: a parallel burst cannot start more new backups than the limits allow, and
  // when the store is full the tries run into their own limits before they cost a count of the whole table each time.
  if (!(await gate.take())) return slowDown(now, 'day', gate.key);
  if (fresh) {
    const stored = await env.BACKUPS.prepare('SELECT COUNT(*) AS n FROM backups').first();
    if (stored && stored.n >= L.maxStored) {
      // The owner is told in History, once a day at most (the main database: a failure there must not change this answer).
      try {
        await env.DB.prepare("INSERT INTO audit (ts, actor, action, type, id, reason) SELECT ?, 'service', 'limit reached', 'service', 'backups', 'backups are full' WHERE NOT EXISTS " +
          "(SELECT 1 FROM audit WHERE actor = 'service' AND action = 'limit reached' AND id = 'backups' AND ts > ?)").bind(now, now - 86400000).run();
      } catch (e) { /* no main database in this deployment, or it is busy */ }
      return json({ error: 'backups are full' }, 503, { 'retry-after': '86400' });
    }
  }
  if (known && known.same) {
    // Nothing changed, so the data is not written again. The backup still counts as in use (so a family whose list never
    // changes does not lose it after 13 months): noted at most once in 30 days, the same note a restore leaves.
    if (Math.max(known.updated, known.read || 0) < now - READ_NOTE_MS) {
      await env.BACKUPS.prepare('INSERT INTO backup_reads (id_hash, ts) VALUES (?, ?) ON CONFLICT(id_hash) DO UPDATE SET ts = excluded.ts').bind(key, now).run();
    }
    return json({ ok: true });
  }
  await env.BACKUPS.batch([env.BACKUPS.prepare('INSERT INTO backups (id_hash, data, updated) VALUES (?, ?, ?) ' +
    'ON CONFLICT(id_hash) DO UPDATE SET data = excluded.data, updated = excluded.updated').bind(key, data, now)]);
  return json({ ok: true });
}

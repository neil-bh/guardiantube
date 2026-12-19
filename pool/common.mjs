// SPDX-License-Identifier: AGPL-3.0-only
// Constants and helpers shared by the service's modules.
export const CATEGORIES = ['low_quality_synthetic', 'adult_themes', 'violence_horror', 'adult_humour_language', 'dangerous_behaviour'];
// What people are shown. The ids above are what is stored and published, and do not change.
export const CATEGORY_NAMES = { low_quality_synthetic: 'Low-quality AI videos', adult_themes: 'Sexual & adult themes',
  violence_horror: 'Violence & horror', adult_humour_language: 'Bad language & crude humour', dangerous_behaviour: 'Dangerous stunts' };
// On a tie the more serious category wins: crude humour is the one the 13-and-over preset lets through.
export const TIE_ORDER = ['adult_themes', 'violence_horror', 'dangerous_behaviour', 'low_quality_synthetic', 'adult_humour_language'];
export const UC = /^UC[0-9A-Za-z_-]{22}$/;
export const VID = /^[0-9A-Za-z_-]{11}$/;
export const HEX32 = /^[0-9a-f]{32}$/;
export const DAY_MS = 86400000;
export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization', 'access-control-max-age': '86400', 'access-control-expose-headers': 'retry-after, etag' };

export const validSubject = (type, id) => typeof id === 'string' &&
  (type === 'channel' ? UC.test(id) : type === 'video' ? VID.test(id) : false);

// On every answer that is not a page: nothing may be loaded or framed from it, and it is only ever fetched over https.
export const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'" };
export const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json', ...SAFE, ...CORS, ...extra } });

export async function sha256(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const num = (value, fallback) => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : fallback; };
export const day = (now) => new Date(now).toISOString().slice(0, 10);

// One household, one network: an IPv6 address counts as its /64, or a single home would have billions of them.
export function network(address) {
  if (!address.includes(':') || address.includes('.')) return address;
  const [head, tail] = address.toLowerCase().split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const all = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
// The allocation a network sits in: an IPv6 /48 (what a provider hands one customer, who can make 65,536 /64s from
// it) or an IPv4 /24. Limits that one customer must not multiply are counted on this as well as on the network.
export function allocation(address) {
  if (!address.includes(':') || address.includes('.')) {
    const v4 = address.includes(':') ? address.slice(address.lastIndexOf(':') + 1) : address;
    const parts = v4.split('.');
    return parts.length === 4 ? parts.slice(0, 3).join('.') + '.0/24' : address;
  }
  const net = network(address);
  return net.replace(/::\/64$/, '').split(':').slice(0, 3).join(':') + '::/48';
}
const allocationOf = (request) => allocation(request.headers.get('cf-connecting-ip') || 'unknown');
const networkOf = (request) => network(request.headers.get('cf-connecting-ip') || 'unknown');
// The household hash kept with a report. It has to be the same from day to day: "how many different households
// reported this" is counted over the year a report is kept. It is used for nothing else.
export const ipHash = (request, env) => sha256('ip:' + networkOf(request) + ':' + (env.SALT || ''));
// The key every counter and sign-in limit uses instead: it includes the UTC day, so counter rows cannot be joined to
// reports, to each other across days, or (in the backups database) to a household.
export const rateKey = (request, env, now) => sha256('rate:' + day(now) + ':' + networkOf(request) + ':' + (env.SALT || ''));
// The key for sign-in tries: no day in it, so the 15-minute window does not start afresh at midnight UTC. Its rows
// live for 15 minutes only.
export const signInKey = (request, env) => sha256('signin:' + networkOf(request) + ':' + (env.SALT || ''));
// The coarser household hash kept with a new report: an IPv6 /48 (one customer's 65,536 /64s are one household), an
// IPv4 address as it is (a /24 holds many unrelated families). "How many households" is counted on this where it is set.
// For IPv4 it is the very same value as ipHash, so an old row (ip_hash only) and a new row from one address are one household.
export const netHash = (request, env) => {
  const address = request.headers.get('cf-connecting-ip') || 'unknown';
  const v6 = address.includes(':') && !address.includes('.');
  return v6 ? sha256('net:' + allocation(address) + ':' + (env.SALT || '')) : ipHash(request, env);
};
// The allocation (/48, /24) for today's counters and for sign-in tries.
export const wideKey = (request, env, now) => sha256('rate48:' + day(now) + ':' + allocationOf(request) + ':' + (env.SALT || ''));
export const signInWideKey = (request, env) => sha256('signin48:' + allocationOf(request) + ':' + (env.SALT || ''));
// What the public routes may write to the database in one UTC day, in BILLED rows: D1 bills a row for the table and
// one more for each index it touches, and the free plan allows 100,000 a day for the whole account. So what is drawn is
// weighted (the callers do it): 2 for a counter (its row and its key), 3 for a report row (the table, its key, its
// index), 2 for a backup. That is an upper estimate of what the request writes; what the daily tidy-up deletes later
// is not in it. Budgets: reports 30,000, backups a quarter of that again in their own database, accounts 5,000.
// When it is spent the public writes answer 429 until midnight UTC; sign-in, moderation and reading the list do not
// draw on it. A check for limits(): [key, limit, window, n].
export const WRITE_BUDGET = 30000, COUNTER_ROWS = 2, REPORT_ROWS = 3;
export const budget = (env, rows) => ['w:all', num(env.WRITE_BUDGET_DAILY, WRITE_BUDGET), 'day', rows];
// The budget with the two shares that keep one source from spending it for everybody: one network (a fifth: 6,000,
// which is 300 reports a day from one home at up to 20 billed rows each) and one allocation (a quarter). rk and wk are
// rateKey and wideKey; share divides it all (the backups database has a quarter).
// The three counters are rows too (2 each), so they are in the count. Nothing to write means nothing is drawn.
export const budgets = (env, rows, rk, wk, share = 1) => {
  if (!rows) return [];
  const all = Math.floor(num(env.WRITE_BUDGET_DAILY, WRITE_BUDGET) / share), n = rows + 3 * COUNTER_ROWS;
  return [['wb:' + rk, Math.max(1, Math.floor(all / 5)), 'day', n], ['wb48:' + wk, Math.max(1, Math.floor(all / 4)), 'day', n], ['w:all', all, 'day', n]];
};
// The routes that need no sign-in but write to the accounts side (a password request, an application, a sign-in try)
// have a small daily allowance of their own, apart from the reports' budget, so that neither flood can spend the
// other's; and in it one network has a tenth and one allocation a fifth, so no single source can close sign-in for
// everybody. `rows` is the billed weight of the whole request, these three counters included.
export const ADMIN_WRITE_BUDGET = 5000;
export const adminBudgets = (env, rows, rk, wk) => {
  const all = num(env.ADMIN_WRITE_BUDGET_DAILY, ADMIN_WRITE_BUDGET);
  return [['wa:' + rk, Math.max(rows, Math.floor(all / 10)), 'day', rows], ['wa48:' + wk, Math.max(rows, Math.floor(all / 5)), 'day', rows], ['w:admin', all, 'day', rows]];
};
// Without a real secret salt the network hashes could be turned back into addresses, so the public writes refuse to run.
export const configured = (env) => typeof env.SALT === 'string' && env.SALT.length >= 16;

const windowOf = (now, window) => (window === 'hour' ? new Date(now).toISOString().slice(0, 13) : day(now));

// Rate limits that cost nothing when they refuse. Every counter is READ first, in one statement; nothing is written
// unless every limit passes, and then the caller counts with take() (below) before it does the work.
// checks: [key, limit, window = 'day', n = 1], most important first (the network before the install, so a flood from
// one address is refused on its first check). Returns { ok, window and key (of the limit that refused), take }.
// Read-then-write is not atomic on D1, so a parallel burst would all pass the read. `take()` closes that: ONE batch,
// which D1 runs as one transaction. First a guard per limit: it tries to insert a row with n NULL when the counter plus
// this request would pass the limit, and rate.n is NOT NULL, so the batch fails and is rolled back with nothing
// written. Then the counts. So a refused request writes no row at all (a burst of a thousand costs what its few
// accepted requests cost), and no burst gets more work done than the limit allows. Callers run take() BEFORE the work
// and answer 429 without doing the work when it says false. There is no
// other way to count: an unguarded form would let a burst write rows that no limit stops.
export async function limits(env, checks, now, db = env.DB) {
  const live = checks.filter((c) => (c[3] === undefined ? 1 : c[3]) > 0);
  if (!live.length) return { ok: true, take: async () => true };
  const binds = [];
  for (const [key, , window] of live) binds.push(windowOf(now, window), key);
  const rows = (await db.prepare('SELECT day, key, n FROM rate WHERE ' + live.map(() => '(day = ? AND key = ?)').join(' OR ')).bind(...binds).all()).results;
  const used = {};
  for (const r of rows) used[r.day + ' ' + r.key] = r.n;
  for (const [key, limit, window, n = 1] of live) {
    if ((used[windowOf(now, window) + ' ' + key] || 0) + n > limit) return { ok: false, window: window || 'day', key, take: async () => false };
  }
  const count = () => live.map(([key, , window, n = 1]) => db.prepare(
    'INSERT INTO rate (day, key, n) VALUES (?, ?, ?) ON CONFLICT(day, key) DO UPDATE SET n = n + ?').bind(windowOf(now, window), key, n, n));
  const guards = () => live.map(([key, limit, window, n = 1]) => db.prepare(
    "INSERT INTO rate (day, key, n) SELECT 'guard', 'guard', NULL WHERE COALESCE((SELECT n FROM rate WHERE day = ? AND key = ?), 0) + ? > ?").bind(windowOf(now, window), key, n, limit));
  const gate = { ok: true };
  gate.take = async () => {
    let failed;
    try { await db.batch([...guards(), ...count()]); return true; } catch (e) { failed = e; }
    // The batch failed, so nothing was written. Whether that was a guard is not judged by the wording of the error
    // alone: the counters are read once more (only here, on this path). A limit reached: refused, and the read names
    // it for the 429's `limit`. No limit reached: a real failure, passed on (whatever its wording).
    const again = (await db.prepare('SELECT day, key, n FROM rate WHERE ' + live.map(() => '(day = ? AND key = ?)').join(' OR ')).bind(...binds).all()).results;
    const now2 = {};
    for (const r of again) now2[r.day + ' ' + r.key] = r.n;
    const reached = live.find(([key, limit, window, n = 1]) => (now2[windowOf(now, window) + ' ' + key] || 0) + n > limit);
    if (!reached) throw failed;
    const over = reached;
    gate.window = over[2] || 'day'; gate.key = over[0];
    return false;
  };
  return gate;
}

// One limit, counted at once when it passes; false (and nothing written) when it is used up.
export async function allow(env, key, limit, now, window = 'day', n = 1) {
  return allowAll(env, [[key, limit]], now, window, n);
}

// Every limit must pass or the request is refused and nothing is written.
export async function allowAll(env, checks, now, window = 'day', n = 1) {
  const gate = await limits(env, checks.map(([key, limit]) => [key, limit, window, n]), now);
  if (!gate.ok) return false;
  return gate.take();
}

// A short, stable name for the limit that refused, from the front of its counter key: never the hash after the colon.
const LIMIT_NAMES = { h: 'reports_network', u: 'reports_install', wh: 'word_reports_network', wu: 'word_reports_install', ns: 'new_subjects_network',
  ns48: 'new_subjects_allocation', 'ns:all': 'new_subjects_service', nw: 'new_word_videos_network', 'nw:all': 'new_word_videos_service', wb: 'write_budget_network',
  wb48: 'write_budget_allocation', 'w:all': 'write_budget_service', bw: 'backup_saves_network', br: 'backup_reads_network', bd: 'backup_deletes_network',
  bnn: 'backup_new_allocation', 'bn:all': 'backup_new_service', d: 'disputes_network', 'd:all': 'disputes_service', 'w:admin': 'write_budget_accounts', wa: 'write_budget_accounts_network', wa48: 'write_budget_accounts_allocation' };
export const limitName = (key) => {
  const k = String(key || '');
  return LIMIT_NAMES[k] || LIMIT_NAMES[k.split(':')[0]] || (/^[a-z_]+$/.test(k) ? k : 'limit');
};
// The 429 answer: how many seconds until the window (this hour, or today in UTC) starts again, and which limit it was
// (`key`: the counter key that refused, or a plain name).
export function slowDown(now, window = 'day', key = '') {
  const span = window === 'hour' ? 3600000 : DAY_MS;
  const retryAfter = Math.max(1, Math.ceil((span - (now % span)) / 1000));
  return json({ error: 'slow down', retryAfter, limit: limitName(key) }, 429, { 'retry-after': String(retryAfter) });
}
// A second layer under the edge cache, which may do nothing on some addresses: the last value built (the list, the
// statistics, the transparency figures), kept in this isolate for ten minutes, per database. Used only where the
// runtime has an edge cache at all (a Worker), so a plain run of the modules always reads the database.
// forgetMemo(name) drops that name for every database: a decision shows on the list at once in the isolate that made it.
export const MEMO_MS = 600000;
const memos = new WeakMap(), epochs = {};
const slot = (env) => {
  const db = env && env.DB;
  if (typeof caches === 'undefined' || !db || typeof db !== 'object') return null;
  if (!memos.has(db)) memos.set(db, {});
  return memos.get(db);
};
export const remembered = (env, name, now) => {
  const m = slot(env), hit = m && m[name];
  return hit && hit.epoch === (epochs[name] || 0) && now >= hit.at && now - hit.at < MEMO_MS ? hit.value : undefined;
};
export const remember = (env, name, now, value) => { const m = slot(env); if (m) m[name] = { at: now, value, epoch: epochs[name] || 0 }; return value; };
export const epochOf = (name) => epochs[name] || 0;
export const forgetMemo = (name) => { epochs[name] = (epochs[name] || 0) + 1; };
// The operator's published source address, or '' when it is not a plain https address (the same test the pages use).
export const sourceOf = (env) => { const v = String((env && env.SOURCE_URL) || '').trim(); return /^https:\/\/[^\s"'<>]+$/.test(v) ? v : ''; };

// A browser sends Origin; only the TV app's page (youtube.com) and our own pages may write. A plain-text body
// needs no preflight, so the content type is checked here rather than relying on CORS.
function writeRefused(request) {
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return json({ error: 'json only' }, 415);
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin && !/^https:\/\/([a-z0-9-]+\.)*youtube\.com$/.test(origin)) {
    return json({ error: 'origin not allowed' }, 403);
  }
  return null;
}

// The request body as text, or null when it is longer than `limit` bytes. A declared length over the limit is refused
// before anything is read, and the stream is cut off at the limit, so a huge body is never held or parsed.
export async function readText(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) return null;
  const reader = request.body && request.body.getReader ? request.body.getReader() : null;
  if (!reader) return '';
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { try { await reader.cancel(); } catch (e) { /* already closed */ } return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}

// A JSON object body of at most `limit` bytes: {body} or {refused: Response} (413 too large, 400 bad json).
export async function readJson(request, limit, extra = {}) {
  let text;
  try { text = await readText(request, limit); } catch (e) { text = ''; }
  if (text === null) return { refused: json({ error: 'too large' }, 413, extra) };
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
    return { body };
  } catch (e) {
    return { refused: json({ error: 'bad json' }, 400, extra) };
  }
}

// The checked body of a public write: {body} or {refused: Response}.
export async function readWrite(request, limit) {
  const refused = writeRefused(request);
  return refused ? { refused } : readJson(request, limit);
}

// One audit row (append only). `actor` is 'owner', 'owner (token)' or a reviewer's username. `reason` is a short code
// (or, for a restore, the state gone back to); extra: { before: the label as it stood, as JSON; note; evidence: JSON }.
export const auditRow = (env, now, actor, action, type, id, category, reason, extra = {}) => env.DB.prepare(
  'INSERT INTO audit (ts, actor, action, type, id, category, reason, "before", note, evidence) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .bind(now, actor, action, type || null, id || null, category || null, reason || null,
    extra.before === undefined ? null : extra.before, extra.note || null, extra.evidence || null);

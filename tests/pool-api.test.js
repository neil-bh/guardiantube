// SPDX-License-Identifier: AGPL-3.0-only
// GuardianSupportBlock: the public contract (every documented endpoint answers as documented), and the
// regressions from the December 2026 review: no database writes on a refused request, sign-in that cannot be locked
// from outside, undo from the server's own record, reason codes, limits per reviewer, sizes, headers.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const sql = (file) => fs.readFileSync(__dirname + '/../pool/' + file, 'utf8');
// The D1 stand-in counts every statement that is run and is not a SELECT: what the free plan's daily write allowance counts.
// It also counts round trips (`calls`: a batch is one), hands back RETURNING rows from a batch as D1 does, and with
// `yields` on it gives way before every round trip, so requests sent together really interleave (a batch stays atomic).
function d1(db) {
  // reword: a failed batch throws an error that says nothing of the cause. down: every batch fails before it runs.
  const self = { raw: db, writes: 0, rows: 0, calls: 0, yields: false, reword: false, down: false };
  const exec = (q, args) => {
    const select = /^\s*SELECT/i.test(q);
    if (!select) self.writes++;
    if (select || /\bRETURNING\b/i.test(q)) { const rows = db.prepare(q).all(...args).map((r) => ({ ...r })); if (!select) self.rows += rows.length; return { success: true, results: rows, meta: { changes: select ? 0 : rows.length } }; }
    const r = db.prepare(q).run(...args);
    self.rows += Number(r.changes);   // rows really written: what the free plan's daily allowance counts
    return { success: true, results: [], meta: { changes: Number(r.changes) } };
  };
  const trip = async () => { if (self.yields) await new Promise((r) => setImmediate(r)); self.calls++; };
  const ops = (q, args) => ({
    exec: () => exec(q, args),
    run: async () => { await trip(); return exec(q, args); },
    all: async () => { await trip(); return exec(q, args); },
    first: async () => { await trip(); const r = db.prepare(q).get(...args); return r ? { ...r } : null; } });
  self.prepare = (q) => ({ ...ops(q, []), bind: (...args) => ops(q, args) });
  self.batch = async (list) => {
    await trip();
    if (self.down) throw new Error('D1_ERROR: the database is not available');
    const rows = self.rows;
    db.exec('BEGIN');
    try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); self.rows = rows; throw self.reword ? new Error('D1_ERROR: batch failed (code 7500)') : e; }
  };
  return self;
}
function fresh() {
  const db = new DatabaseSync(':memory:');
  for (const f of ['schema.sql', 'migrations/0002_subjects.sql', 'migrations/after/0003_drop_v1.sql', 'migrations/0004_review.sql', 'migrations/0005_round2.sql', 'migrations/0006_round3.sql']) db.exec(sql(f));
  return d1(db);
}
function backups() { const db = new DatabaseSync(':memory:'); db.exec(sql('backups-schema.sql')); return d1(db); }

const ID = (c) => 'UC' + c.repeat(22);
const V = (c) => c.repeat(11);
const hex = (n) => n.toString(16).padStart(32, '0');
const TOKEN = 'admin-secret';
const env = (over = {}) => ({ DB: fresh(), SALT: 'a-test-salt-of-24-chars!', ADMIN_TOKEN: TOKEN, ...over });
const auth = { authorization: 'Bearer ' + TOKEN };
const mine = { 'x-gsb': '1' };
const load = () => import('../pool/worker.mjs');
const raw = async (e, method, url, body, headers = {}) => (await load()).default.fetch(new Request(url, {
  method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), e, {});
const call = (e, method, path, body, headers) => raw(e, method, 'https://pool.test' + path, body, headers);
const get = async (e, path) => (await call(e, 'GET', path, undefined, auth)).json();
const send = (e, n, body, ip = '1.1.1.' + n) => call(e, 'POST', '/api/v1/report', { user: hex(n), category: 'violence_horror', vote: 1, ...body }, { 'cf-connecting-ip': ip });
// A signed-in page always says which decision it was shown (`expect`); the helper does the same, as the page would.
const labelTs = (e, id) => { const r = e.DB.raw.prepare('SELECT ts FROM labels WHERE id = ?').get(id); return r ? r.ts : null; };
const decide = (e, body, headers = auth) => call(e, 'POST', '/admin/decide', headers !== auth && body.decision !== 'restore' && body.expect === undefined && labelTs(e, body.id) !== null
  ? { ...body, expect: labelTs(e, body.id) } : body, headers);
const count = (e, table) => e.DB.raw.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;
const cookieFrom = (res) => res.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('__Host-gsb='));
const PW = 'correct horse battery';
async function moderator(e, username, ip) {
  const made = await (await call(e, 'POST', '/admin/moderators/create', { username, displayName: username.toUpperCase() }, auth)).json();
  const token = new URL(made.link).hash.replace(/^#?(token=)?/, '') || new URL(made.link).searchParams.get('token');
  assert.equal((await call(e, 'POST', '/admin/reset', { token, password: PW }, mine)).status, 200);
  const res = await call(e, 'POST', '/admin/login', { username, password: PW }, { ...mine, 'cf-connecting-ip': ip });
  assert.equal(res.status, 200);
  return { id: made.id, headers: { cookie: cookieFrom(res), ...mine } };
}

// ---------- the contract ----------

test('the API description is valid, and every path in it is served as it says', async () => {
  const e = env({ PUBLIC_DISPUTES: '1', BACKUPS: backups() });
  for (const path of ['/openapi.json', '/api/v1/openapi.json']) {
    const res = await call(e, 'GET', path);
    assert.deepEqual([res.status, res.headers.get('content-type').split(';')[0], res.headers.get('access-control-allow-origin')], [200, 'application/json', '*'], path);
  }
  const doc = await (await call(e, 'GET', '/openapi.json')).json();
  const { VERSION_INFO, REASONS } = await import('../pool/public.mjs');
  assert.match(doc.openapi, /^3\.1\./);
  assert.deepEqual([doc.info.version, doc.servers[0].url], [VERSION_INFO.service, 'https://pool.test']);
  assert.ok(Object.keys(doc.paths).length >= 13);
  for (const [path, methods] of Object.entries(doc.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      assert.ok(op.operationId && op.summary && op.responses, path + ' is described');
      const res = await call(e, method.toUpperCase(), path, method === 'post' ? {} : undefined);
      assert.notEqual(res.status, 404, method + ' ' + path + ' is routed');
      assert.notEqual(res.status, 405, method + ' ' + path);
      assert.ok(res.status < 500, method + ' ' + path + ' ' + res.status);
      assert.ok(Object.keys(op.responses).includes(String(res.status)), method + ' ' + path + ' answered ' + res.status + ', which the description does not list');
      // Another method on the same path is refused with the list of the ones that work.
      const other = await call(e, method === 'post' ? 'GET' : 'POST', path, method === 'post' ? undefined : {});
      assert.equal(other.status, 405, 'wrong method on ' + path);
      assert.match(other.headers.get('allow'), method === 'post' ? /POST/ : /GET, HEAD/);
    }
  }
  assert.ok(Object.keys(REASONS).length >= 4 && Object.values(REASONS).every((t) => typeof t === 'string' && t.length > 3));
  assert.doesNotMatch(JSON.stringify(doc), /admin-secret|a-test-salt/);
});

test('the list: the manifest hash is the hash of the body served, schema 1, ETag and 304, HEAD, exports', async () => {
  const e = env();
  await decide(e, { type: 'channel', id: ID('a'), decision: 'approve', category: 'violence_horror', evidence: [V('a')] });
  await decide(e, { type: 'video', id: V('v'), decision: 'approve', category: 'adult_themes' });
  const m = await call(e, 'GET', '/list/manifest.json'), manifest = await m.json();
  const r = await call(e, 'GET', '/list/rules-v1.json'), body = await r.text(), rules = JSON.parse(body);
  assert.deepEqual([m.status, r.status, m.headers.get('access-control-allow-origin'), r.headers.get('content-type').split(';')[0]], [200, 200, '*', 'application/json']);
  assert.equal(manifest.sha256, crypto.createHash('sha256').update(body).digest('hex'), 'the TV checks this before it trusts the file');
  assert.deepEqual([rules.schema, manifest.version, manifest.file, manifest.channels, manifest.videos], [1, rules.version, 'rules-v1.json', 1, 1]);
  assert.deepEqual(rules.channels, { [ID('a')]: { action: 'block', categories: ['violence_horror'] } });
  assert.deepEqual(rules.videos, { [V('v')]: { action: 'block', categories: ['adult_themes'] } });
  assert.deepEqual([rules.licence, manifest.licence, typeof rules.attribution], ['CC BY-SA 4.0', 'CC BY-SA 4.0', 'string']);
  // Unchanged since last time: 304 with no body.
  const etag = r.headers.get('etag');
  assert.match(etag, /^"[0-9a-f]{16,64}"$/);
  const again = await call(e, 'GET', '/list/rules-v1.json', undefined, { 'if-none-match': etag });
  assert.deepEqual([again.status, await again.text()], [304, '']);
  assert.equal((await call(e, 'GET', '/list/rules-v1.json', undefined, { 'if-none-match': '"other"' })).status, 200);
  // HEAD is GET without the body.
  for (const path of ['/list/manifest.json', '/list/rules-v1.json', '/api/v1/status', '/', '/openapi.json']) {
    const head = await call(e, 'HEAD', path);
    assert.deepEqual([head.status, await head.text()], [200, ''], 'HEAD ' + path);
  }
  // The same entries as a download, with the licence in the file.
  const j = await call(e, 'GET', '/list/export.json'), exported = await j.json();
  assert.match(j.headers.get('content-disposition'), /^attachment; filename="[\w.-]+\.json"$/);
  assert.equal(exported.licence, 'CC BY-SA 4.0');
  assert.deepEqual([exported.schema, exported.version, exported.channels, exported.videos], [1, rules.version, rules.channels, rules.videos]);
  const c = await call(e, 'GET', '/list/export.csv'), csv = await c.text();
  assert.match(c.headers.get('content-type'), /^text\/csv/);
  const lines = csv.split('\n').filter((l) => l && !l.startsWith('#'));
  assert.deepEqual(lines, ['type,id,action,categories', 'channel,' + ID('a') + ',block,violence_horror', 'video,' + V('v') + ',block,adult_themes']);
  assert.match(csv, /^# licence: CC BY-SA 4\.0/m);
});

test('status and transparency: counts only, no names, cached', async () => {
  const e = env();
  await send(e, 1, { video: V('v') });
  await decide(e, { type: 'video', id: V('v'), decision: 'approve', category: 'adult_themes' });
  await decide(e, { type: 'video', id: V('w'), decision: 'reject', reason: 'not_unsuitable' });
  await decide(e, { type: 'video', id: V('v'), decision: 'clear', reason: 'mistake' });
  const s = await (await call(e, 'GET', '/api/v1/status')).json();
  assert.deepEqual([s.ok, s.api, typeof s.service, typeof s.time, s.list.videos], [true, 'v1', 'string', 'string', 0]);
  const res = await call(e, 'GET', '/api/v1/transparency'), t = await res.json();
  assert.deepEqual([res.status, res.headers.get('access-control-allow-origin')], [200, '*']);
  assert.match(res.headers.get('cache-control'), /max-age=\d+/);
  assert.equal(typeof t.generated, 'string');
  assert.doesNotMatch(JSON.stringify(t), /owner|token|vvvvvvvvvvv|wwwwwwwwwww/, 'no names and no IDs');
  assert.ok(JSON.stringify(t).includes('mistake') || JSON.stringify(t).includes('removed'), 'what was taken off, and why, is counted');
});

test('the small files every site has: security.txt, robots.txt, sitemap.xml, the icon; an unknown address is a 404 page', async () => {
  const e = env({ CONTACT: 'mailto:security@example.org' });
  const sec = await call(e, 'GET', '/.well-known/security.txt'), text = await sec.text();
  assert.match(sec.headers.get('content-type'), /^text\/plain/);
  assert.match(text, /^Contact: mailto:security@example\.org$/m);
  assert.match(text, /^Expires: \d{4}-\d\d-\d\dT/m);
  assert.match(await (await call(e, 'GET', '/robots.txt')).text(), /User-agent: \*[\s\S]*Disallow: \/admin\/[\s\S]*Sitemap: https:\/\/pool\.test\/sitemap\.xml/);
  const map = await call(e, 'GET', '/sitemap.xml'), xml = await map.text();
  assert.match(map.headers.get('content-type'), /xml/);
  assert.ok(xml.includes('<loc>https://pool.test/</loc>') && xml.includes('<loc>https://pool.test/privacy</loc>') && !xml.includes('/moderate') && !xml.includes('/admin'));
  const icon = await call(e, 'GET', '/favicon.svg');
  assert.deepEqual([icon.status, icon.headers.get('content-type')], [200, 'image/svg+xml']);
  assert.match(await icon.text(), /^<svg /);
  const ico = await call(e, 'GET', '/favicon.ico');
  assert.deepEqual([ico.status, ico.headers.get('location')], [301, '/favicon.svg']);
  const lost = await call(e, 'GET', '/no-such-page', undefined, { accept: 'text/html,*/*' });
  assert.equal(lost.status, 404);
  assert.match(lost.headers.get('content-type'), /^text\/html/);
  assert.match(await lost.text(), /<!doctype html>/i);
  const api = await call(e, 'GET', '/api/v1/no-such-thing');
  assert.deepEqual([api.status, api.headers.get('content-type').split(';')[0]], [404, 'application/json'], 'a program gets JSON');
  assert.equal((await call(e, 'GET', '/no-such-page')).headers.get('content-type').split(';')[0], 'application/json', 'so does anything that did not ask for a page');
});

test('every answer carries the safety headers; admin answers are never shared with other sites or stored', async () => {
  const e = env();
  for (const [method, path, headers] of [['GET', '/'], ['GET', '/api/v1/status'], ['GET', '/list/manifest.json'], ['POST', '/api/v1/report'], ['GET', '/admin/pending', auth],
    ['GET', '/admin/pending'], ['GET', '/admin/session'], ['GET', '/no-such-page'], ['GET', '/assets/style.css'], ['OPTIONS', '/api/v1/report'], ['PUT', '/api/v1/report']]) {
    const res = await call(e, method, path, method === 'POST' ? {} : undefined, headers), where = method + ' ' + path;
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', where);
    const page = /^text\/(html|css|javascript)/.test(res.headers.get('content-type') || '');
    assert.match(res.headers.get('referrer-policy'), page ? /^(no-referrer|same-origin)$/ : /^no-referrer$/, where);
    assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains', where);
    const csp = res.headers.get('content-security-policy');
    if (page) assert.match(csp, /default-src 'none'; script-src 'self'/, where + ': a page keeps the strict page policy');
    else assert.equal(csp, "default-src 'none'; frame-ancestors 'none'", where);
    if (path.startsWith('/admin/')) {
      assert.equal(res.headers.get('access-control-allow-origin'), null, where);
      assert.match(res.headers.get('cache-control'), /no-store/, where);
    }
  }
  // Plain http is sent to https (a GET), or refused (anything that carries data).
  const plain = await raw(e, 'GET', 'http://pool.test/list/manifest.json?x=1');
  assert.deepEqual([plain.status, plain.headers.get('location')], [301, 'https://pool.test/list/manifest.json?x=1']);
  const post = await raw(e, 'POST', 'http://pool.test/api/v1/report', { user: hex(1), video: V('v'), category: 'violence_horror', vote: 1 });
  assert.equal(post.status, 400);
  assert.equal(count(e, 'concerns'), 0);
  assert.equal((await raw(e, 'GET', 'http://localhost:8787/api/v1/status')).status, 200, 'local development is not redirected');
});

test('a service with no salt (or a short one) refuses public writes instead of storing weak hashes', async () => {
  for (const SALT of [undefined, '', 'short', 15]) {
    const e = env({ SALT, PUBLIC_DISPUTES: '1', BACKUPS: backups() });
    for (const path of ['/api/v1/report', '/api/v1/disputes', '/api/v1/backup', '/api/v1/apply']) {
      const res = await call(e, 'POST', path, { user: hex(1), video: V('v'), category: 'violence_horror', vote: 1 });
      assert.deepEqual([res.status, await res.json()], [503, { error: 'not configured' }], path + ' with salt ' + SALT);
    }
    assert.equal(e.DB.writes + e.BACKUPS.writes, 0);
    assert.equal((await call(e, 'GET', '/list/manifest.json')).status, 200, 'reading the list still works');
  }
});

// ---------- writes and limits ----------

test('a refused report costs no database write; an accepted one is one batch of a known size', async () => {
  const e = env({ USER_DAILY: '3', HOUSEHOLD_DAILY: '5' });
  // Rows really written (the guards of a counted batch are statements that write no row).
  const cost = async (f) => { const before = e.DB.rows; const res = await f(); return [res.status, e.DB.rows - before]; };
  // New subject: two counters, its three "new subject" counters, the three write-budget counters (network, allocation, service), the report itself.
  const first = await cost(() => send(e, 1, { video: V('a') }));
  assert.equal(first[0], 200);
  assert.ok(first[1] <= 9, 'a first report of a new video: ' + first[1] + ' writes');
  // Known subject, another install on the same network: two counters, the three budget counters and the report.
  const second = await cost(() => send(e, 2, { video: V('a') }, '1.1.1.1'));
  assert.deepEqual(second, [200, 6]);
  // The same install saying the same again: accepted, nothing written, nothing counted (not a row, not a limit, not the budget).
  const counters = () => JSON.stringify(e.DB.raw.prepare('SELECT key, n FROM rate ORDER BY key').all());
  const was = counters();
  for (let i = 0; i < 50; i++) assert.deepEqual(await cost(() => send(e, 2, { video: V('a') }, '1.1.1.1')), [200, 0], 'sent again');
  assert.equal(counters(), was);
  // Past the install's limit, and past the network's: nothing is written at all, however often it is tried.
  await send(e, 2, { video: V('b') }, '1.1.1.1');
  await send(e, 2, { video: V('c') }, '1.1.1.1');
  for (let i = 0; i < 20; i++) assert.deepEqual(await cost(() => send(e, 2, { video: 'x' + String(i).padStart(10, '0') }, '1.1.1.1')), [429, 0], 'the install is over its limit');
  await send(e, 3, { video: V('a') }, '1.1.1.1');
  for (let i = 0; i < 20; i++) assert.deepEqual(await cost(() => send(e, 50 + i, { video: V('a') }, '1.1.1.1')), [429, 0], 'the network is over its limit, whatever install it claims');
  const refused = await send(e, 99, { video: V('a') }, '1.1.1.1');
  assert.ok(Number(refused.headers.get('retry-after')) >= 1);
  assert.deepEqual(Object.keys(await refused.json()).sort(), ['error', 'limit', 'retryAfter'], 'the 429 keeps its shape for the TV (limit was added: the TV reads the header and ignores fields it does not know)');
  // Malformed and oversized bodies write nothing either.
  for (const body of ['{', '[]', JSON.stringify({ user: 'x' }), JSON.stringify({ user: hex(7), video: V('q'), category: 'violence_horror', vote: 1, pad: 'x'.repeat(5000) })]) {
    const [status, writes] = await cost(() => call(e, 'POST', '/api/v1/report', body, { 'cf-connecting-ip': '7.7.7.7' }));
    assert.ok(status === 400 || status === 413, 'refused: ' + status);
    assert.equal(writes, 0);
  }
});

test('one network cannot fill the review queue with new subjects; word-hidden extras are skipped, not failed', async () => {
  const e = env({ NEW_SUBJECTS_DAILY: '3', NEW_WORD_SUBJECTS_DAILY: '4' });
  const codes = [];
  for (const c of 'abcde') codes.push((await send(e, 'abcde'.indexOf(c) + 1, { video: V(c) }, '4.4.4.4')).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429], 'the fourth never-seen video from one network waits until tomorrow');
  assert.equal((await send(e, 9, { video: V('a') }, '4.4.4.4')).status, 200, 'a video already known is still accepted');
  assert.equal((await send(e, 1, { video: V('z') }, '5.5.5.5')).status, 200, 'another network is not affected');
  const words = (from, n) => call(e, 'POST', '/api/v1/report', { user: hex(1), reports: Array.from({ length: n }, (_, k) => ({ kind: 'word', video: String(from + k).padStart(11, 'w'), vote: 1 })) }, { 'cf-connecting-ip': '6.6.6.6' });
  assert.deepEqual(await (await words(0, 4)).json(), { ok: true, accepted: 4 });
  // Over the allowance: the videos nobody has seen are left out of this request, the known ones are still counted.
  const over = await words(2, 5), out = await over.json();
  assert.deepEqual([over.status, out], [200, { ok: true, accepted: 5, skipped: 3 }], 'accepted is how many were dealt with: what the TV sent');
  assert.equal(count(e, 'word_hits'), 4);
});

test('backups: a network may start three a day, a refused request writes nothing, and 429 says when to come back', async () => {
  const e = env({ BACKUPS: backups() });
  const blob = (n) => ({ id: crypto.createHash('sha256').update('id' + n).digest('hex'), auth: crypto.createHash('sha256').update('auth' + n).digest('hex'), data: Buffer.from('x'.repeat(100)).toString('base64') });
  const save = (n, ip = '3.3.3.3') => call(e, 'POST', '/api/v1/backup', blob(n), { 'cf-connecting-ip': ip });
  const codes = [];
  for (let n = 1; n <= 4; n++) codes.push((await save(n)).status);
  if (codes[0] !== 200) { assert.fail('backup body shape differs from this test: ' + codes + ' ' + JSON.stringify(await (await save(9, '2.2.2.2')).json())); }
  assert.deepEqual(codes, [200, 200, 200, 429]);
  const before = e.BACKUPS.writes;
  const refused = await save(5);
  assert.equal(refused.status, 429);
  assert.ok(Number(refused.headers.get('retry-after')) >= 1);
  assert.equal(e.BACKUPS.writes, before, 'nothing written for a refused backup');
  assert.equal((await save(1)).status, 200, 'saving over your own backup is not a new one');
});

// ---------- sign-in ----------

test('sign-in: __Host- cookie, the old cookie is cleared on sign-out, an oversized body is refused, the token is never echoed', async () => {
  const e = env();
  const res = await call(e, 'POST', '/admin/login', { token: TOKEN }, mine);
  const set = res.headers.getSetCookie().join('\n');
  assert.match(set, /^__Host-gsb=[0-9a-f]{64}; Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=\d+$/m);
  assert.doesNotMatch(await res.text(), /admin-secret/);
  const cookie = cookieFrom(res);
  const me = await (await call(e, 'GET', '/admin/session', undefined, { cookie })).json();
  assert.deepEqual([me.signedIn, me.role, typeof me.waiting.disputes, typeof me.waiting.applications, typeof me.waiting.resetRequests], [true, 'owner', 'number', 'number', 'number']);
  assert.equal(e.DB.raw.prepare('SELECT via FROM sessions').get().via, 'token', 'a session made with the token is marked');
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, { cookie: cookie.replace('__Host-gsb=', 'gsb=') })).status, 401, 'the old cookie name is not accepted');
  const out = await call(e, 'POST', '/admin/logout', {}, { cookie, ...mine });
  const cleared = out.headers.getSetCookie();
  assert.ok(cleared.some((c) => /^__Host-gsb=;.*Max-Age=0/.test(c)) && cleared.some((c) => /^gsb=;.*Max-Age=0/.test(c)), 'both names are cleared');
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, { cookie })).status, 401);
  // Too large, not JSON, wrong: nothing echoes what was sent.
  const big = await call(e, 'POST', '/admin/login', { token: 'x'.repeat(5000) }, mine);
  assert.equal(big.status, 413);
  for (const body of ['{', '[1]', JSON.stringify({ token: 'guess-<script>' })]) {
    const r = await call(e, 'POST', '/admin/login', body, { ...mine, 'cf-connecting-ip': '2.2.2.' + body.length });
    assert.ok([400, 401].includes(r.status));
    assert.doesNotMatch(await r.text(), /guess|script/);
  }
  // The owner can end every owner session at once (after a token may have leaked).
  const a = cookieFrom(await call(e, 'POST', '/admin/login', { token: TOKEN }, { ...mine, 'cf-connecting-ip': '2.3.4.5' }));
  assert.equal((await call(e, 'POST', '/admin/sessions/clear', {}, auth)).status, 200);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, { cookie: a })).status, 401);
  assert.equal((await get(e, '/admin/log?group=accounts')).items[0].action, 'sessions cleared');
});

// ---------- reviewers ----------

test('a reviewer can undo only their own recent decision, only while it is still the latest; never with a label of their own making', async () => {
  const e = env();
  const sam = await moderator(e, 'sam', '9.1.1.1'), kim = await moderator(e, 'kim', '9.1.1.2');
  const s = { type: 'video', id: V('v') };
  const a = await (await decide(e, { ...s, decision: 'approve', category: 'adult_themes' }, sam.headers)).json();
  // The forged "earlier label" from the review: publish anything, in any category, back-dated.
  const forged = await decide(e, { type: 'video', id: V('x'), decision: 'restore', to: { state: 'published', category: 'violence_horror', ts: 1000, evidence: [] } }, sam.headers);
  assert.equal(forged.status, 400);
  assert.equal(count(e, 'labels'), 1);
  // Kim cannot undo Sam's decision; Sam can.
  assert.equal((await decide(e, { decision: 'restore', audit: a.audit }, kim.headers)).status, 403);
  assert.equal((await decide(e, { decision: 'restore', audit: a.audit }, sam.headers)).status, 200);
  assert.equal(count(e, 'labels'), 0);
  // Somebody decided after: Sam's older decision can no longer be undone by Sam (the owner still can).
  const b = await (await decide(e, { ...s, decision: 'approve', category: 'adult_themes' }, sam.headers)).json();
  assert.equal((await decide(e, { ...s, decision: 'approve', category: 'violence_horror', reason: 'wrong_category' }, kim.headers)).status, 200);
  const late = await decide(e, { decision: 'restore', audit: b.audit }, sam.headers);
  assert.deepEqual([late.status, (await late.json()).by], [409, 'kim']);
  // An old decision is the owner's to undo.
  const c = await (await decide(e, { type: 'video', id: V('o'), decision: 'approve', category: 'adult_themes' }, sam.headers)).json();
  e.DB.raw.prepare('UPDATE audit SET ts = ts - 25 * 3600000 WHERE n = ?').run(c.audit);
  assert.equal((await decide(e, { decision: 'restore', audit: c.audit }, sam.headers)).status, 403);
  assert.equal((await decide(e, { decision: 'restore', audit: c.audit }, auth)).status, 200);
  // History tells the page which rows it may offer Undo on.
  const rows = (await (await call(e, 'GET', '/admin/log?group=decisions', undefined, sam.headers)).json()).items;
  assert.ok(rows.every((r) => typeof r.undoable === 'boolean' && typeof r.canUndo === 'boolean'));
  assert.ok(rows.filter((r) => r.actor === 'kim').every((r) => r.canUndo === false));
});

test('decisions need a reason code where it matters, and each reviewer has an hourly and a daily limit; the owner has none', async () => {
  const e = env({ MOD_DECISIONS_HOURLY: '5', MOD_UNLIST_DAILY: '2' });
  const sam = await moderator(e, 'sam', '9.1.1.1');
  const { REASONS } = await import('../pool/public.mjs');
  for (const c of 'abc') await decide(e, { type: 'video', id: V(c), decision: 'approve', category: 'adult_themes' });
  // Reason codes.
  for (const reason of [undefined, '', 'because', 'constructor', '__proto__', 5]) {
    assert.equal((await decide(e, { type: 'video', id: V('r'), decision: 'reject', reason }, sam.headers)).status, 400, 'reject with reason ' + reason);
    assert.equal((await decide(e, { type: 'video', id: V('a'), decision: 'clear', reason }, sam.headers)).status, 400, 'un-list with reason ' + reason);
  }
  assert.equal((await decide(e, { type: 'video', id: V('r'), decision: 'reject', reason: Object.keys(REASONS)[0], note: 'x'.repeat(301) }, sam.headers)).status, 400);
  assert.equal(count(e, 'audit'), 3 + 3, 'refused decisions log nothing (three rows are the account: made, invite accepted, signed in)');
  // Two un-listings a day.
  assert.equal((await decide(e, { type: 'video', id: V('a'), decision: 'clear', reason: 'mistake' }, sam.headers)).status, 200);
  assert.equal((await decide(e, { type: 'video', id: V('b'), decision: 'clear', reason: 'mistake' }, sam.headers)).status, 200);
  const third = await decide(e, { type: 'video', id: V('c'), decision: 'clear', reason: 'mistake' }, sam.headers);
  assert.equal(third.status, 429);
  assert.ok(Number(third.headers.get('retry-after')) >= 1);
  assert.match((await third.json()).error, /^limit reached/);
  assert.ok((await rules(e)).videos[V('c')], 'still listed');
  // Five decisions an hour (two used above).
  const codes = [];
  for (const c of 'defgh') codes.push((await decide(e, { type: 'video', id: V(c), decision: 'approve', category: 'adult_themes' }, sam.headers)).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  assert.equal(e.DB.raw.prepare("SELECT COUNT(*) AS n FROM audit WHERE action = 'limit reached'").get().n, 1, 'one note in History per hour, not one per try');
  // The owner is not limited, and can put everything a reviewer did back in one go.
  for (const c of 'jklmnp') assert.equal((await decide(e, { type: 'video', id: V(c), decision: 'approve', category: 'adult_themes' })).status, 200);
  assert.equal((await call(e, 'POST', '/admin/revert', { actor: 'sam', since: new Date(Date.now() - 3600000).toISOString() }, sam.headers)).status, 403, 'owner only');
  const dry = await (await call(e, 'POST', '/admin/revert', { actor: 'sam', since: new Date(Date.now() - 3600000).toISOString(), dryRun: true }, auth)).json();
  assert.ok(dry.reverted.length >= 5 && dry.dryRun === true, JSON.stringify(dry).slice(0, 300));
  assert.ok((await rules(e)).videos[V('d')], 'a dry run changes nothing');
  const done = await (await call(e, 'POST', '/admin/revert', { actor: 'sam', since: new Date(Date.now() - 3600000).toISOString() }, auth)).json();
  assert.deepEqual([done.reverted.length, done.more], [dry.reverted.length, false]);
  const now = await rules(e);
  assert.ok(now.videos[V('a')] && now.videos[V('b')] && !now.videos[V('d')] && now.videos[V('j')], 'sam\'s un-listings and listings are undone; the owner\'s stay');
  // Pausing an account says how much there is to look over.
  const paused = await (await call(e, 'POST', '/admin/moderators/status', { id: sam.id, status: 'suspended', reason: 'mass un-listing' }, auth)).json();
  assert.deepEqual([paused.ok, paused.username, typeof paused.decisions7d], [true, 'sam', 'number']);
  assert.equal((await call(e, 'POST', '/admin/moderators/status', { id: sam.id, status: 'suspended' }, auth)).status, 400, 'a pause needs a reason');
});
const rules = async (e) => (await call(e, 'GET', '/list/rules-v1.json')).json();

test('History and the queue refuse odd parameters instead of failing', async () => {
  const e = env();
  await decide(e, { type: 'video', id: V('v'), decision: 'approve', category: 'adult_themes' });
  for (const q of ['group=constructor', 'group=__proto__', 'group=toString', 'group=nope']) assert.equal((await call(e, 'GET', '/admin/log?' + q, undefined, auth)).status, 400, q);
  for (const q of ['offset=1e400', 'offset=-1', 'offset=abc', 'limit=1e400', 'offset=9007199254740993', 'id=' + 'x'.repeat(500)]) {
    const res = await call(e, 'GET', '/admin/log?' + q, undefined, auth);
    assert.ok(res.status === 200 || res.status === 400, q + ' gave ' + res.status);
  }
  for (const q of ['sort=constructor', 'offset=1e400', 'kind=__proto__']) assert.ok((await call(e, 'GET', '/admin/pending?' + q, undefined, auth)).status < 500, q);
  const one = await get(e, '/admin/log?id=' + V('v'));
  assert.deepEqual(one.items.map((i) => [i.action, i.id]), [['approve', V('v')]]);
  assert.ok(Array.isArray(one.groups));
  // An error never repeats what was sent.
  const res = await call(e, 'GET', '/admin/log?group=<script>alert(1)</script>', undefined, auth);
  assert.doesNotMatch(await res.text(), /script/);
  // Bodies over the limit are refused before they are parsed.
  assert.equal((await decide(e, { type: 'video', id: V('v'), decision: 'approve', category: 'adult_themes', pad: 'x'.repeat(70000) })).status, 413);
});

// ---------- the sign-off review (18 Dec 2026) ----------

test('a parallel burst cannot get more done than a limit allows (bound: the limit itself, no overshoot)', async () => {
  // 200 requests at once from one address, ten never-seen videos each, against 30 new subjects a day.
  const e = env({ NEW_SUBJECTS_DAILY: '30', HOUSEHOLD_DAILY: '100000', BACKUPS: backups() });
  e.DB.yields = true; e.BACKUPS.yields = true;
  const vid = (r, k) => (String(r).padStart(4, 'r') + String(k).padStart(7, 'k'));
  const burst = await Promise.all(Array.from({ length: 200 }, (_, r) => call(e, 'POST', '/api/v1/report',
    { user: hex(r + 1), reports: Array.from({ length: 10 }, (_, k) => ({ video: vid(r, k), category: 'violence_horror', vote: 1 })) }, { 'cf-connecting-ip': '4.4.4.4' })));
  const codes = burst.map((r) => r.status);
  assert.equal(codes.filter((c) => c === 200).length, 3, 'three requests of ten fit in thirty');
  assert.equal(codes.filter((c) => c === 429).length, 197);
  assert.equal(e.DB.raw.prepare('SELECT COUNT(DISTINCT id) AS n FROM concerns').get().n, 30, 'exactly the limit is stored, not 2,000');
  // 60 un-listings at once by one reviewer, against 40 a day (and 120 decisions an hour).
  const sam = await moderator(e, 'sam', '9.1.1.1');
  e.DB.yields = false;
  for (let i = 0; i < 60; i++) await decide(e, { type: 'video', id: String(i).padStart(11, 'u'), decision: 'approve', category: 'adult_themes' });
  e.DB.yields = true;
  const un = await Promise.all(Array.from({ length: 60 }, (_, i) => decide(e, { type: 'video', id: String(i).padStart(11, 'u'), decision: 'clear', reason: 'mistake' }, sam.headers)));
  assert.equal(un.filter((r) => r.status === 200).length, 40);
  assert.equal(un.filter((r) => r.status === 429).length, 20);
  assert.equal(Object.keys((await rules(e)).videos).length, 20, 'twenty are still listed');
  // 20 new backups at once from one address, against 3 a day.
  const save = (n) => call(e, 'POST', '/api/v1/backup', { id: crypto.createHash('sha256').update('b' + n).digest('hex'), data: 'eA==' }, { 'cf-connecting-ip': '3.3.3.3' });
  const saved = await Promise.all(Array.from({ length: 20 }, (_, n) => save(n)));
  assert.equal(saved.filter((r) => r.status === 200).length, 3);
  assert.equal(e.BACKUPS.raw.prepare('SELECT COUNT(*) AS n FROM backups').get().n, 3);
});

test('the TV\'s own word batch is accepted: kind, vote and category once at the top, reports: [{video}]', async () => {
  // The body exactly as clients/tizen/pool.js builds it.
  const tv = (videos, ip = '6.6.6.6') => call(e, 'POST', '/api/v1/report', { user: hex(1), kind: 'word', vote: 1, category: '', client: 'guardiantube', version: '0.22.3',
    reports: videos.map((video) => ({ video })) }, { 'cf-connecting-ip': ip, origin: 'https://www.youtube.com' });
  const src = fs.readFileSync(__dirname + '/../clients/tizen/pool.js', 'utf8');
  assert.match(src, /post\(\{ user: user, kind: 'word', vote: 1, category: '', client: 'guardiantube', version: version,\s*reports: st\.items\.map\(function \(r\) \{ return \{ video: r\.video \}; \}\) \}\)/, 'this test copies that body: update both together');
  assert.match(src, /j\.accepted !== st\.items\.length/);
  const e = env({ NEW_WORD_SUBJECTS_DAILY: '12' });
  const ids = (from, n) => Array.from({ length: n }, (_, k) => String(from + k).padStart(11, 'w'));
  const first = await tv(ids(0, 10));
  assert.deepEqual([first.status, await first.json()], [200, { ok: true, accepted: 10 }]);
  assert.equal(count(e, 'word_hits'), 10);
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM word_hits WHERE user_hash IS NOT NULL').get().n, 10);
  // Over the new-video allowance: still 200 and accepted === sent, so the TV does not send the batch again for ever.
  const over = await tv(ids(5, 10)), out = await over.json();
  assert.deepEqual([over.status, out], [200, { ok: true, accepted: 10, skipped: 5 }]);
  assert.equal(count(e, 'word_hits'), 10);
  // An item may still carry its own fields, and a block batch is unchanged.
  assert.equal((await call(e, 'POST', '/api/v1/report', { user: hex(2), reports: [{ kind: 'word', video: V('a'), vote: 1 }, { video: V('b'), category: 'adult_themes', vote: 1 }] })).status, 200);
  assert.equal((await call(e, 'POST', '/api/v1/report', { user: hex(2), kind: 'word', vote: 1, reports: [{ video: V('c'), channel: ID('a') }] })).status, 400);
  assert.equal((await call(e, 'POST', '/api/v1/report', { user: hex(2), kind: 'nonsense', vote: 1, reports: [{ video: V('c') }] })).status, 400);
});

test('reverting 700 decisions of one reviewer takes a handful of database round trips, never one per entry', async () => {
  const e = env({ MOD_DECISIONS_HOURLY: '100000' });
  const sam = await moderator(e, 'sam', '9.1.1.1');
  const ins = e.DB.raw.prepare("INSERT INTO labels (type, id, state, category, evidence, decided_by, ts) VALUES ('video', ?, 'published', 'adult_themes', '[]', 'sam', ?)");
  const log = e.DB.raw.prepare("INSERT INTO audit (ts, actor, action, type, id, category, \"before\") VALUES (?, 'sam', 'approve', 'video', ?, 'adult_themes', 'null')");
  const now = Date.now();
  for (let i = 0; i < 700; i++) { const id = String(i).padStart(11, 'm'); ins.run(id, now); log.run(now, id); }
  const body = { actor: 'sam', since: new Date(now - 60000).toISOString() };
  const trips = async (b) => { const before = e.DB.calls; const res = await call(e, 'POST', '/admin/revert', b, auth); return [res.status, e.DB.calls - before, await res.json()]; };
  const [s1, c1, dry] = await trips({ ...body, dryRun: true });
  assert.deepEqual([s1, dry.reverted.length], [200, 700]);
  assert.ok(c1 < 15, 'dry run: ' + c1 + ' round trips');
  let left = 700, rounds = 0;
  for (;;) {
    const [status, calls, out] = await trips(body);
    assert.equal(status, 200);
    assert.ok(calls < 15, 'a round of 40: ' + calls + ' round trips');
    left -= out.reverted.length; rounds++;
    if (!out.more) break;
    assert.ok(rounds < 30);
  }
  assert.deepEqual([left, rounds, count(e, 'labels')], [0, 18, 0]);
});

test('the slow sign-in path has a ceiling for the whole service, and midnight does not hand out extra tries', async () => {
  const { hashPassword } = await import('../pool/password.mjs');
  const e = env({ ADMIN_PASSWORD_HASH: await hashPassword(PW, 10000) });
  const from = (ip) => ({ ...mine, 'cf-connecting-ip': ip });
  // The ordinary path is used up: the service-wide count is a counter per five minutes, the last three added up.
  const five = (t) => new Date(Math.floor(t / 300000) * 300000).toISOString().slice(0, 16);
  e.DB.raw.prepare("INSERT INTO rate (day, key, n) VALUES (?, 'login:all', 120), (?, 'login:all', 80)").run(five(Date.now() - 300000), five(Date.now() - 600000));
  const codes = [];
  for (let n = 0; n < 30; n++) for (let i = 0; i < 2; i++) codes.push((await call(e, 'POST', '/admin/login', { password: 'wrong' }, from('7.7.' + n + '.1'))).status);
  assert.deepEqual([codes.filter((c) => c === 401).length, codes.filter((c) => c === 429).length], [40, 20], '40 slow tries in all, however many networks');
  assert.equal((await call(e, 'POST', '/admin/login', { password: PW }, from('8.8.8.8'))).status, 429, 'cookie sign-in waits');
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, auth)).status, 200, 'the bearer token is not a sign-in and still works');
  // The key for sign-in tries has no day in it.
  const f = env({ ADMIN_PASSWORD_HASH: e.ADMIN_PASSWORD_HASH });
  const { login } = await import('../pool/session.mjs');
  const at = (ms) => login(new Request('https://pool.test/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', ...from('5.5.5.5') }, body: JSON.stringify({ password: 'wrong' }) }), f, ms);
  const midnight = Date.UTC(2026, 11, 19);
  const tries = [];
  for (let i = 0; i < 10; i++) tries.push((await at(midnight - 60000 + i)).status);
  tries.push((await at(midnight + 1000)).status);
  assert.deepEqual(tries, [...Array(10).fill(401), 429], 'the eleventh try just after midnight UTC is still refused');
});

test('after an upheld dispute no reviewer can list the entry again for 90 days: only the owner; the disputer is told if it is', async () => {
  const e = env({ PUBLIC_DISPUTES: '1' });
  const sam = await moderator(e, 'sam', '9.1.1.1'), kim = await moderator(e, 'kim', '9.1.1.2');
  const s = { type: 'video', id: V('v') };
  const listed = await (await decide(e, { ...s, decision: 'approve', category: 'adult_themes' }, sam.headers)).json();
  const ref = (await (await call(e, 'POST', '/api/v1/disputes', { ...s, grounds: 'It is a nursery rhyme.' })).json()).ref;
  const n = (await get(e, '/admin/disputes')).items[0].n;
  assert.equal((await call(e, 'POST', '/admin/dispute', { n, outcome: 'upheld', reason: 'mistake' }, auth)).status, 200);
  const state = async () => (await call(e, 'GET', '/api/v1/disputes/status?ref=' + ref)).json();
  assert.equal((await state()).relisted, undefined, 'not listed again: the field is absent');
  for (const who of [sam, kim]) {
    const again = await decide(e, { ...s, decision: 'approve', category: 'adult_themes' }, who.headers);
    assert.deepEqual([again.status, (await again.json()).code], [403, 'dispute_upheld'], 'neither the lister nor a colleague');
  }
  // Undoing the removal would list it again too: the same answer.
  const undo = await decide(e, { decision: 'restore', audit: listed.audit + 1 }, sam.headers);
  assert.notEqual(undo.status, 200);
  assert.deepEqual((await rules(e)).videos, {});
  assert.equal((await decide(e, { type: 'video', id: V('w'), decision: 'approve', category: 'adult_themes' }, sam.headers)).status, 200, 'other entries are not affected');
  // The owner may, and the person who disputed it can see that it happened.
  assert.equal((await decide(e, { ...s, decision: 'approve', category: 'adult_themes', expect: labelTs(e, V('v')) })).status, 200);
  assert.deepEqual([(await state()).state, (await state()).relisted], ['upheld', true]);
  // After 90 days it is an ordinary decision again.
  await decide(e, { ...s, decision: 'clear', reason: 'mistake' });
  e.DB.raw.prepare('UPDATE disputes SET decided_ts = decided_ts - 91 * 86400000').run();
  assert.equal((await decide(e, { ...s, decision: 'approve', category: 'adult_themes' }, kim.headers)).status, 200);
});

test('a wrong method on an unknown address is 404 without building a page; on a page it is 405', async () => {
  const e = env();
  const pages = await import('../pool/pages.mjs');
  for (const path of ['/', '/privacy', '/moderate', '/assets/style.css', '/list/manifest.json']) {
    const res = await call(e, 'POST', path, {});
    assert.deepEqual([res.status, res.headers.get('allow')], [405, 'GET, HEAD, OPTIONS'], path);
  }
  for (const path of ['/nope', '/assets-x', '/wp-login.php']) assert.equal((await call(e, 'POST', path, {})).status, 404, path);
  assert.ok(pages.PUBLIC_PATHS.includes('/privacy'));
  assert.doesNotMatch(fs.readFileSync(__dirname + '/../pool/worker.mjs', 'utf8').split('async function route')[1].split('\n}')[0].split("method === 'GET'")[1], /pages\.page\(/);
});

test('the backup tidy-up never takes a time in seconds for a very old backup', async () => {
  const e = env({ BACKUPS: backups() });
  const now = Date.now(), ins = e.BACKUPS.raw.prepare('INSERT INTO backups (id_hash, data, updated) VALUES (?, ?, ?)');
  ins.run('seconds', 'x', Math.floor(now / 1000));       // written by something that counted seconds
  ins.run('recent', 'x', now - 30 * 86400000);
  ins.run('old', 'x', now - 400 * 86400000);
  ins.run('old-but-read', 'x', now - 400 * 86400000);
  e.BACKUPS.raw.prepare('INSERT INTO backup_reads (id_hash, ts) VALUES (?, ?)').run('old-but-read', now - 86400000);
  await (await load()).prune(e, now);
  assert.deepEqual(e.BACKUPS.raw.prepare('SELECT id_hash FROM backups ORDER BY id_hash').all().map((r) => r.id_hash), ['old-but-read', 'recent', 'seconds']);
});

// ---------- round 2 (18 Dec 2026) ----------

test('a sustained flood, from one address or from fifty, stays inside the write budget (counted in rows written)', async () => {
  // One address, 20 installs, the same ten videos over and over: after the first time nothing new is stored.
  const e = env({ BACKUPS: backups() });
  const ten = (kind) => Array.from({ length: 10 }, (_, k) => (kind ? { kind, video: String(k).padStart(11, 'f'), vote: 1 } : { video: String(k).padStart(11, 'f'), category: 'violence_horror', vote: 1 }));
  for (let i = 0; i < 400; i++) {
    await call(e, 'POST', '/api/v1/report', { user: hex(1 + (i % 20)), reports: ten(i % 2 ? 'word' : undefined) }, { 'cf-connecting-ip': '4.4.4.4' });
  }
  const { LIMITS } = await import('../pool/report.mjs');
  const L = LIMITS({});
  // Bound: the address's own daily and hourly allowances, a handful of rows for each accepted request.
  const most = (L.networkDaily / 10 + L.wordNetworkHourly / 10) * (10 + 10 + 6);
  assert.ok(e.DB.rows <= most, e.DB.rows + ' rows written by one address in 400 requests (bound ' + most + ')');
  // (Reports sent again are not counted, so the other ten installs still get theirs in, up to the address's allowance.)
  for (let i = 0; i < 200; i++) await call(e, 'POST', '/api/v1/report', { user: hex(1 + (i % 20)), reports: ten() }, { 'cf-connecting-ip': '4.4.4.4' });
  assert.ok(e.DB.rows <= most);
  const before = e.DB.rows;
  for (let i = 0; i < 200; i++) await call(e, 'POST', '/api/v1/report', { user: hex(1 + (i % 20)), reports: ten() }, { 'cf-connecting-ip': '4.4.4.4' });
  assert.equal(e.DB.rows, before, 'all of it said before, or past its allowance: the address writes nothing at all');
  // The same report again is not a write: only its counters are (word hit and block report alike).
  const g = env();
  const cost = async (body) => { const b = g.DB.rows; await call(g, 'POST', '/api/v1/report', { user: hex(7), ...body }, { 'cf-connecting-ip': '4.4.4.5' }); return g.DB.rows - b; };
  await cost({ reports: ten('word') }); await cost({ reports: ten() });
  assert.ok(await cost({ reports: ten('word') }) <= 5, 'ten word hits sent again: counters only');
  assert.ok(await cost({ reports: ten() }) <= 5, 'ten block reports sent again unchanged: counters only');
  // Fifty addresses, each well inside its own allowance, new videos every time: the whole-service budget stops it.
  const f = env({ WRITE_BUDGET_DAILY: '600', NEW_SUBJECTS_TOTAL_DAILY: '100000', NEW_SUBJECTS_DAILY: '100000', BACKUPS: backups() });
  const sam = await moderator(f, 'sam', '9.1.1.1');
  const start = f.DB.rows;
  let stopped = null;
  for (let round = 0; round < 6 && !stopped; round++) {
    for (let a = 0; a < 50 && !stopped; a++) {
      const res = await call(f, 'POST', '/api/v1/report', { user: hex(1000 + a), video: 'x' + String(round * 50 + a).padStart(10, '0'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '20.' + a + '.1.1' });
      if (res.status === 429) stopped = res;
    }
  }
  assert.ok(stopped, 'the flood is refused');
  assert.ok(f.DB.rows - start <= 600, (f.DB.rows - start) + ' rows written against a budget of 600');
  const secondsToMidnight = Math.ceil((86400000 - (Date.now() % 86400000)) / 1000);
  assert.ok(Math.abs(Number(stopped.headers.get('retry-after')) - secondsToMidnight) <= 2, 'Retry-After is the next UTC midnight');
  const spent = f.DB.rows;
  for (let a = 0; a < 50; a++) assert.equal((await call(f, 'POST', '/api/v1/report', { user: hex(2000 + a), video: 'y' + String(a).padStart(10, '0'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '21.' + a + '.1.1' })).status, 429);
  assert.equal(f.DB.rows, spent, 'and then writes nothing');
  // Reading the list, signing in and moderating do not draw on it.
  assert.equal((await call(f, 'GET', '/list/manifest.json')).status, 200);
  assert.equal((await call(f, 'POST', '/admin/login', { username: 'sam', password: PW }, { ...mine, 'cf-connecting-ip': '9.1.1.9' })).status, 200);
  assert.equal((await decide(f, { type: 'video', id: 'x0000000000', decision: 'approve', category: 'violence_horror' }, sam.headers)).status, 200);
  // Sign-in: five rows per try, none when refused.
  const h = env();
  const tries = [];
  for (let i = 0; i < 14; i++) { const b = h.DB.rows; await call(h, 'POST', '/admin/login', { username: 'sam', password: 'wrong' }, { ...mine, 'cf-connecting-ip': '6.6.6.6' }); tries.push(h.DB.rows - b); }
  assert.ok(tries.slice(0, 10).every((n) => n === 5), 'a counted try: its one row and four counters (the service count, the three shares of the accounts allowance): ' + tries);
  assert.deepEqual(tries.slice(10), [0, 0, 0, 0], 'a refused try writes nothing');
});

test('one address in a parallel burst cannot use up what the whole service shares', async () => {
  const e = env({ HOUSEHOLD_DAILY: '100000', NEW_SUBJECTS_TOTAL_DAILY: '100000' });
  e.DB.yields = true;
  const vid = (r, k) => (String(r).padStart(4, 'q') + String(k).padStart(7, 'k'));
  const burst = await Promise.all(Array.from({ length: 220 }, (_, r) => call(e, 'POST', '/api/v1/report',
    { user: hex(r + 1), reports: Array.from({ length: 10 }, (_, k) => ({ video: vid(r, k), category: 'violence_horror', vote: 1 })) }, { 'cf-connecting-ip': '4.4.4.4' })));
  assert.equal(burst.filter((r) => r.status === 200).length, 3, 'thirty new subjects a day for one network: three requests of ten');
  const shared = e.DB.raw.prepare("SELECT n FROM rate WHERE key = 'ns:all'").get();
  assert.ok(shared.n <= 30, 'the shared counter moved by ' + shared.n + ', never more than the address\'s own allowance of 30');
  // So another address still gets its reports in straight after.
  e.DB.yields = false;
  assert.equal((await send(e, 999, { video: V('z') }, '8.8.8.8')).status, 200);
  // One customer's many IPv6 networks share one allowance for never-seen subjects (their /48), and count as one household.
  const f = env({ NEW_SUBJECTS_WIDE_DAILY: '40' });
  let ok = 0;
  for (let n = 0; n < 8; n++) {
    const res = await call(f, 'POST', '/api/v1/report', { user: hex(n + 1), reports: Array.from({ length: 10 }, (_, k) => ({ video: vid(n, k), category: 'violence_horror', vote: 1 })) }, { 'cf-connecting-ip': '2001:db8:1:' + n + '::1' });
    if (res.status === 200) ok++;
  }
  assert.equal(ok, 4, 'eight /64s of one /48: forty new subjects between them');
  for (let n = 0; n < 5; n++) await call(f, 'POST', '/api/v1/report', { user: hex(50 + n), video: vid(0, 0), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '2001:db8:1:' + (100 + n) + '::1' });
  await call(f, 'POST', '/api/v1/report', { user: hex(60), video: vid(0, 0), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '2001:db8:2::1' });
  const item = (await get(f, '/admin/pending?size=200')).items.find((i) => i.id === vid(0, 0));
  assert.deepEqual([item.up, item.households], [7, 2], 'seven installs, two households (two /48s)');
  // A row from before the migration has no /48 hash: it counts by its /64 hash, as it always did.
  f.DB.raw.prepare('UPDATE concerns SET net_hash = NULL WHERE id = ?').run(vid(0, 0));
  assert.equal((await get(f, '/admin/pending?size=200')).items.find((i) => i.id === vid(0, 0)).households, 7);
});

test('a signed-in page must say which decision it saw; moving a listed entry to another category needs a reason and counts as taking it off', async () => {
  const e = env({ MOD_UNLIST_DAILY: '1' });
  const sam = await moderator(e, 'sam', '9.1.1.1');
  const s = { type: 'video', id: V('v') };
  const post = (body, headers = sam.headers) => call(e, 'POST', '/admin/decide', body, headers);
  assert.equal((await post({ ...s, decision: 'approve', category: 'adult_themes' })).status, 200, 'nothing decided yet: no expect needed');
  const blind = await post({ ...s, decision: 'approve', category: 'adult_themes' });
  assert.deepEqual([blind.status, (await blind.json()).code], [400, 'expect_required']);
  assert.equal((await post({ ...s, decision: 'reject', reason: 'mistake' }, auth)).status, 200, 'the token (the tools) is not held to it');
  assert.equal((await post({ ...s, decision: 'approve', category: 'adult_themes' }, auth)).status, 200);
  const stale = await post({ ...s, decision: 'approve', category: 'adult_themes', expect: 5 });
  assert.equal(stale.status, 409);
  // Another category: a reason code, and one of the day's un-listings.
  const move = (extra) => post({ ...s, decision: 'approve', category: 'violence_horror', expect: labelTs(e, V('v')), ...extra });
  const none = await move({});
  assert.deepEqual([none.status, (await none.json()).reasons], [400, ['wrong_category', 'mistake', 'other']]);
  assert.equal((await move({ reason: 'not_unsuitable' })).status, 400);
  const short = await move({ reason: 'other', note: 'short' });
  assert.deepEqual([short.status, (await short.json()).code], [400, 'note_required']);
  assert.equal((await move({ reason: 'wrong_category' })).status, 200);
  const more = await post({ ...s, decision: 'approve', category: 'adult_themes', reason: 'wrong_category', expect: labelTs(e, V('v')) });
  assert.equal(more.status, 429, 'the second move today is over the un-listing limit of 1');
  assert.equal((await post({ ...s, decision: 'approve', category: 'violence_horror', note: 'same category, new note', expect: labelTs(e, V('v')) })).status, 200, 'the same category again is not a removal');
  // A removed label carries the removal's reason and note, not what was written when it was listed.
  await post({ ...s, decision: 'clear', reason: 'duplicate' }, auth);
  assert.deepEqual({ ...e.DB.raw.prepare('SELECT state, reason, note FROM labels WHERE id = ?').get(V('v')) }, { state: 'removed', reason: 'duplicate', note: null });
});

test('a reviewer lists a channel on evidence that was really reported, or with a note; and only so many a day', async () => {
  const e = env({ MOD_LIST_DAILY: '6', MOD_NEW_LIST_DAILY: '4', MOD_UNREPORTED_DAILY: '2' });
  const sam = await moderator(e, 'sam', '9.1.1.1');
  const C = 'UC' + 'c'.repeat(22);
  await call(e, 'POST', '/api/v1/report', { user: hex(1), channel: C, video: V('e'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '1.2.3.4' });
  const list = (body, headers = sam.headers) => decide(e, { type: 'channel', id: C, decision: 'approve', category: 'violence_horror', ...body }, headers);
  const bare = await list({});
  assert.deepEqual([bare.status, (await bare.json()).code], [400, 'evidence_required']);
  const made = await list({ evidence: [V('m')] });
  assert.deepEqual([made.status, (await made.json()).code], [400, 'bad_evidence']);
  assert.equal((await list({ note: 'too short' })).status, 400);
  // Three reported videos, or a note of 30 characters that is words: one video and a few letters is not enough.
  const one = await list({ evidence: [V('e')] });
  assert.deepEqual([one.status, (await one.json()).code], [400, 'evidence_required']);
  assert.equal((await list({ evidence: [V('e')], note: 'Twenty-nine characters long..' })).status, 400);
  for (const junk of ['a'.repeat(40), 'ab '.repeat(15), 'A a A a A a A a A a A a A a A a A a A a']) {
    const res = await list({ note: junk });
    assert.deepEqual([res.status, (await res.json()).code], [400, 'bad_note'], junk);
  }
  // A new account and a channel nobody has reported: the owner's to list, whatever the note says.
  const D = 'UC' + 'd'.repeat(22);
  const lone = await decide(e, { type: 'channel', id: D, decision: 'approve', category: 'violence_horror', note: 'Every upload is the same horror series, start to end.' }, sam.headers);
  assert.deepEqual([lone.status, await lone.json().then((j) => j.error)], [403, 'needs_owner']);
  assert.equal(count(e, 'labels'), 0);
  assert.equal((await list({ evidence: [V('e')], note: 'Every upload is the same horror series, start to end.' })).status, 200, 'reported by a family, with a note that says why');
  for (const v of 'xyz') await call(e, 'POST', '/api/v1/report', { user: hex(5), channel: 'UC' + 't'.repeat(22), video: V(v), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '1.2.3.5' });
  assert.equal((await decide(e, { type: 'channel', id: 'UC' + 't'.repeat(22), decision: 'approve', category: 'violence_horror', evidence: [V('x'), V('y'), V('z')] })).status, 200);
  e.DB.raw.prepare("DELETE FROM labels WHERE id = ?").run('UC' + 't'.repeat(22));
  e.DB.yields = false;
  assert.equal((await decide(e, { type: 'video', id: V('d'), decision: 'approve', category: 'violence_horror' }, sam.headers)).status, 200, 'a video nobody reported is still a reviewer\'s to list');
  assert.equal((await decide(e, { type: 'channel', id: 'UC' + 'o'.repeat(22), decision: 'approve', category: 'violence_horror', evidence: [V('m')] })).status, 200, 'the owner is not held to it');
  // Daily listing limits. Sam's account is new (under 14 days): 4 listings a day, 2 of them for entries nobody reported.
  // So far: channel C (reported) and video d (not reported).
  const vid = (i) => String(i).padStart(11, 'L');
  assert.equal((await decide(e, { type: 'video', id: vid(1), decision: 'approve', category: 'adult_themes' }, sam.headers)).status, 200);
  const third = await decide(e, { type: 'video', id: vid(2), decision: 'approve', category: 'adult_themes' }, sam.headers);
  assert.deepEqual([third.status, (await third.json()).error], [429, 'limit reached: entries listed today that nobody reported']);
  for (const i of [3, 4]) await send(e, i, { video: vid(i) });
  assert.equal((await decide(e, { type: 'video', id: vid(3), decision: 'approve', category: 'adult_themes' }, sam.headers)).status, 200, 'a reported one still fits');
  const fifth = await decide(e, { type: 'video', id: vid(4), decision: 'approve', category: 'adult_themes' }, sam.headers);
  assert.deepEqual([fifth.status, (await fifth.json()).error, Number(fifth.headers.get('retry-after')) > 0], [429, 'limit reached: entries listed today', true]);
  // An account older than 14 days has the full allowance (6 here).
  e.DB.raw.prepare("UPDATE moderators SET created = created - 15 * 86400000 WHERE username = 'sam'").run();
  assert.equal((await decide(e, { type: 'video', id: vid(4), decision: 'approve', category: 'adult_themes' }, sam.headers)).status, 200);
  // The owner has no such limit, and sees that somebody ran into one.
  for (let i = 10; i < 20; i++) assert.equal((await decide(e, { type: 'video', id: vid(i), decision: 'approve', category: 'adult_themes' })).status, 200);
  const { hashPassword } = await import('../pool/password.mjs');
  e.ADMIN_PASSWORD_HASH = await hashPassword(PW, 10000);
  const own = cookieFrom(await call(e, 'POST', '/admin/login', { password: PW }, { ...mine, 'cf-connecting-ip': '9.1.1.7' }));
  assert.equal((await (await call(e, 'GET', '/admin/session', undefined, { cookie: own })).json()).alerts, 1);
  assert.equal((await (await call(e, 'GET', '/admin/session', undefined, sam.headers)).json()).alerts, undefined, 'owner only');
});

test('sign-in tries are also counted per allocation (an IPv6 /48, an IPv4 /24), and need the secret salt', async () => {
  const { hashPassword } = await import('../pool/password.mjs');
  const e = env({ ADMIN_PASSWORD_HASH: await hashPassword(PW, 10000) });
  const codes = [];
  for (let n = 0; n < 5; n++) for (let i = 0; i < 8; i++) codes.push((await call(e, 'POST', '/admin/login', { password: 'wrong' }, { ...mine, 'cf-connecting-ip': '2001:db8:7:' + n + '::1' })).status);
  assert.deepEqual([codes.filter((c) => c === 401).length, codes.filter((c) => c === 429).length], [30, 10], 'five /64s of one /48 share thirty tries, not ten each');
  assert.equal((await call(e, 'POST', '/admin/login', { password: PW }, { ...mine, 'cf-connecting-ip': '2001:db8:8::1' })).status, 200, 'another /48 is not affected');
  const bare = env({ SALT: undefined, ADMIN_PASSWORD_HASH: e.ADMIN_PASSWORD_HASH });
  for (const path of ['/admin/login', '/admin/forgot']) {
    const res = await call(bare, 'POST', path, { username: 'sam', password: PW }, mine);
    assert.equal(res.status, 503, path + ' waits for the salt');
  }
  assert.equal(bare.DB.writes, 0);
});

test('backups: new ones are limited per allocation, an unchanged save stores nothing but keeps the backup in use, a full store tells the owner', async () => {
  const e = env({ BACKUPS: backups(), BACKUP_NEW_NETWORK_DAILY: '3' });
  const id = (n) => crypto.createHash('sha256').update('r2-' + n).digest('hex');
  const save = (n, ip, data = 'eA==') => call(e, 'POST', '/api/v1/backup', { id: id(n), data }, { 'cf-connecting-ip': ip });
  const codes = [];
  for (let n = 0; n < 5; n++) codes.push((await save(n, '2001:db8:9:' + n + '::1')).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429], 'five /64s of one /48: three new backups between them');
  // Unchanged: `updated` does not move, no data row is written; after a month it is noted as in use (once).
  const row = () => ({ ...e.BACKUPS.raw.prepare('SELECT b.updated, r.ts AS read FROM backups b LEFT JOIN backup_reads r ON r.id_hash = b.id_hash').all()[0] });
  const was = row();
  assert.equal((await save(0, '2001:db8:9::1')).status, 200);
  assert.deepEqual(row(), was);
  e.BACKUPS.raw.prepare('UPDATE backups SET updated = updated - 40 * 86400000').run();
  const old = row().updated;
  assert.equal((await save(0, '2001:db8:9::1')).status, 200);
  assert.equal(row().updated, old, 'still not rewritten');
  assert.ok(row().read > old, 'but noted as in use, so the daily run keeps it');
  const noted = row().read;
  assert.equal((await save(0, '2001:db8:9::1')).status, 200);
  assert.equal(row().read, noted, 'noted once, not on every save');
  // So a family whose list never changes keeps its backup past 397 days.
  e.BACKUPS.raw.prepare('UPDATE backups SET updated = ? WHERE id_hash = (SELECT id_hash FROM backup_reads)').run(Date.now() - 500 * 86400000);
  await (await load()).prune(e, Date.now());
  assert.equal(e.BACKUPS.raw.prepare('SELECT COUNT(*) AS n FROM backups WHERE id_hash IN (SELECT id_hash FROM backup_reads)').get().n, 1);
  assert.equal((await save(0, '2001:db8:9::1', 'eXk=')).status, 200, 'a changed list is stored');
  assert.ok(row().updated > old);
  // Full: 503, and one row in History a day.
  const f = env({ BACKUPS: backups(), BACKUP_MAX_STORED: '1' });
  const put = (n, ip) => call(f, 'POST', '/api/v1/backup', { id: id(n), data: 'eA==' }, { 'cf-connecting-ip': ip });
  assert.deepEqual([(await put(1, '30.1.1.1')).status, (await put(2, '30.2.1.1')).status, (await put(3, '30.3.1.1')).status], [200, 503, 503]);
  const log = (await get(f, '/admin/log')).items.filter((i) => i.action === 'limit reached');
  assert.deepEqual(log.map((i) => [i.actor, i.id, i.reason]), [['service', 'backups', 'backups are full']]);
});

test('History offers Undo only where it would work', async () => {
  const e = env();
  const sam = await moderator(e, 'sam', '9.1.1.1');
  const s = { type: 'video', id: V('h') };
  await decide(e, { ...s, decision: 'approve', category: 'adult_themes' }, sam.headers);
  await decide(e, { type: 'video', id: V('i'), decision: 'approve', category: 'adult_themes' }, sam.headers);
  await decide(e, { ...s, decision: 'clear', reason: 'mistake' });   // the owner decided after
  const rows = (await (await call(e, 'GET', '/admin/log?group=decisions', undefined, sam.headers)).json()).items;
  for (const r of rows.filter((x) => x.canUndo)) assert.equal((await decide(e, { decision: 'restore', audit: r.n }, sam.headers)).status, 200, 'offered, so it works');
  assert.deepEqual(rows.filter((x) => x.actor === 'sam').map((x) => [x.id, x.canUndo]), [[V('i'), true], [V('h'), false]]);
});

// ---------- round 2, security sign-off ----------

test('the write budget cannot be spent by one source: nothing stored draws nothing, and one network or allocation has a share', async () => {
  const w = (e, key = 'w:all') => (e.DB.raw.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM rate WHERE key LIKE ?').get(key) || { n: 0 }).n;
  // Word videos past the network's allowance are left out; such a request stores nothing and must cost nothing.
  const e = env({ WRITE_BUDGET_DAILY: '500', NEW_WORD_SUBJECTS_DAILY: '10' });
  let i = 0;
  const words = (n) => ({ user: hex(1), kind: 'word', vote: 1, reports: Array.from({ length: n }, () => ({ video: ('s' + (i++).toString(36)).padStart(11, 'Q') })) });
  await call(e, 'POST', '/api/v1/report', words(10), { 'cf-connecting-ip': '4.4.4.4' });
  const spent = w(e), rows = e.DB.rows;
  for (let k = 0; k < 2001; k++) {
    const res = await call(e, 'POST', '/api/v1/report', words(1), { 'cf-connecting-ip': '4.4.4.4' });
    if (k % 500 === 0) assert.deepEqual([res.status, (await res.json()).skipped], [200, 1]);
  }
  assert.deepEqual([w(e), e.DB.rows], [spent, rows], '2,001 requests that store nothing: the budget and the database are untouched');
  assert.equal((await send(e, 99, { video: V('z') }, '8.8.8.8')).status, 200, 'another family still gets its report in');
  // Fifty /64s of one /48, each inside its own limits: together no more than a fifth of the budget.
  const f = env({ WRITE_BUDGET_DAILY: '2000', NEW_SUBJECTS_WIDE_DAILY: '100000', NEW_SUBJECTS_TOTAL_DAILY: '100000' });
  const start = f.DB.rows;
  for (let round = 0; round < 4; round++) {
    for (let n = 0; n < 50; n++) await call(f, 'POST', '/api/v1/report', { user: hex(100 + n), video: ('a' + round + 'n' + n).padStart(11, 'P'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '2001:db8:5:' + n + '::1' });
  }
  assert.ok(f.DB.rows - start <= 500, (f.DB.rows - start) + ' rows from one /48 against a share of 500 (a quarter of 2,000)');
  assert.ok(w(f) <= 500 && w(f) >= f.DB.rows - start, 'what is counted (' + w(f) + ') is no less than what was written (' + (f.DB.rows - start) + ')');
  assert.equal((await send(f, 999, { video: V('y') }, '8.8.8.8')).status, 200, 'a family elsewhere still writes');
  // One network alone: a fifth.
  for (let k = 0; k < 60; k++) await send(f, 2000 + k, { video: V('y') }, '8.8.4.4');
  assert.ok(f.DB.raw.prepare("SELECT MAX(n) AS n FROM rate WHERE key LIKE 'wb:%'").get().n <= 400, 'no network counter is past its fifth');
  // Backups: the same shares of the backups database's quarter; deleting is outside the budget.
  const g = env({ BACKUPS: backups(), WRITE_BUDGET_DAILY: '800', BACKUP_NEW_NETWORK_DAILY: '1000', BACKUP_WRITE_DAILY: '1000' });
  const id = (n) => crypto.createHash('sha256').update('so-' + n).digest('hex');
  const codes = [];
  for (let n = 0; n < 30; n++) codes.push((await call(g, 'POST', '/api/v1/backup', { id: id(n), data: 'eA==' }, { 'cf-connecting-ip': '2001:db8:6:' + n + '::1' })).status);
  assert.ok(codes.includes(429) && g.BACKUPS.rows <= 40, g.BACKUPS.rows + ' rows from one /48 against a share of 40 (a fifth of 200)');
  assert.equal((await call(g, 'POST', '/api/v1/backup', { id: id(99), data: 'eA==' }, { 'cf-connecting-ip': '8.8.8.8' })).status, 200);
  assert.equal((await call(g, 'POST', '/api/v1/backup/delete', { id: id(0) }, { 'cf-connecting-ip': '2001:db8:6:0::1' })).status, 200, 'deleting still works with the share spent');
});

test('the password-link routes: a made-up link costs a read and no write; a real one is limited per network, allocation and service', async () => {
  const e = env();
  // Wrong shape, or the right shape and unknown: 410 every time, and not one row written (nothing is counted).
  const rows = e.DB.rows;
  for (const token of ['x'.repeat(43), 'not-even-hex', 'a'.repeat(64)]) {
    for (const path of ['/admin/reset-check', '/admin/reset']) {
      for (let i = 0; i < 40; i++) assert.equal((await call(e, 'POST', path, { token, password: PW }, { ...mine, 'cf-connecting-ip': '2001:db8:4:1::1' })).status, 410);
    }
  }
  assert.equal(e.DB.rows, rows, 'made-up links write nothing');
  const made = await (await call(e, 'POST', '/admin/moderators/create', { username: 'lin', displayName: 'Lin' }, auth)).json();
  const token = new URL(made.link).hash.replace(/^#?(token=)?/, '') || new URL(made.link).searchParams.get('token');
  const codes = [];
  for (let n = 0; n < 4; n++) for (let i = 0; i < 20; i++) codes.push((await call(e, 'POST', '/admin/reset-check', { token }, { ...mine, 'cf-connecting-ip': '2001:db8:4:' + n + '::1' })).status);
  assert.deepEqual([codes.filter((c) => c === 200).length, codes.filter((c) => c === 429).length], [60, 20], 'four /64s of one /48: sixty an hour between them (and for the service)');
  const before = e.DB.rows;
  for (let i = 0; i < 50; i++) assert.equal((await call(e, 'POST', '/admin/reset-check', { token }, { ...mine, 'cf-connecting-ip': '2001:db8:4:9::1' })).status, 429);
  assert.equal(e.DB.rows, before, 'a refused request writes nothing');
  // Using the link (here with a password that is refused, which does not use it up): 20 a network, 30 an hour for the service.
  const sets = [];
  for (let n = 0; n < 3; n++) for (let i = 0; i < 20; i++) sets.push((await call(e, 'POST', '/admin/reset', { token, password: 'short' }, { ...mine, 'cf-connecting-ip': '2001:db8:3:' + n + '::1' })).status);
  assert.deepEqual([sets.filter((c) => c === 400).length, sets.filter((c) => c === 429).length], [30, 30]);
  const bare = env({ SALT: undefined });
  for (const path of ['/admin/reset-check', '/admin/reset']) assert.equal((await call(bare, 'POST', path, { token: 'x'.repeat(43), password: PW }, mine)).status, 503, path);
  assert.equal(bare.DB.writes, 0);
});

test('two reviewers deciding the same entry at the same moment: one decision is written, the other is told', async () => {
  const e = env();
  const sam = await moderator(e, 'sam', '9.1.1.1'), kim = await moderator(e, 'kim', '9.1.1.2');
  e.DB.yields = true;
  for (let round = 0; round < 5; round++) {
    const s = { type: 'video', id: String(round).padStart(11, 'c') };
    const audits = count(e, 'audit');
    const both = await Promise.all([decide(e, { ...s, decision: 'approve', category: 'adult_themes' }, sam.headers), decide(e, { ...s, decision: 'reject', reason: 'duplicate' }, kim.headers)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], 'round ' + round);
    assert.equal(count(e, 'audit'), audits + 1, 'and one row in History, not two');
    const winner = both[0].status === 200 ? 'sam' : 'kim';
    assert.equal(e.DB.raw.prepare('SELECT decided_by FROM labels WHERE id = ?').get(s.id).decided_by, winner);
    // The same on an entry that already has a decision, both pages having seen the same one.
    const seen = labelTs(e, s.id);
    const again = await Promise.all([decide(e, { ...s, decision: 'clear', reason: 'mistake', expect: seen }, sam.headers), decide(e, { ...s, decision: 'reject', reason: 'duplicate', expect: seen }, kim.headers)]);
    assert.deepEqual(again.map((r) => r.status).sort(), [200, 409]);
  }
  assert.equal(e.DB.raw.prepare("SELECT COUNT(*) AS n FROM rate WHERE key = 'guard'").get().n, 0, 'the guard itself never leaves a row');
});

test('a reviewer\'s own report does not make an entry "reported", and an undo back to an earlier category is an un-listing', async () => {
  const e = env({ MOD_UNREPORTED_DAILY: '1', MOD_UNLIST_DAILY: '1' });
  const sam = await moderator(e, 'sam', '9.1.1.1');
  const from = (ip) => ({ ...sam.headers, 'cf-connecting-ip': ip });
  const C = 'UC' + 'k'.repeat(22);
  // Sam reports a channel and a video from home, then tries to use them as evidence and as "somebody reported it".
  await call(e, 'POST', '/api/v1/report', { user: hex(1), channel: C, video: V('e'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '9.1.1.1' });
  const own = await decide(e, { type: 'channel', id: C, decision: 'approve', category: 'violence_horror', evidence: [V('e')] }, from('9.1.1.1'));
  assert.deepEqual([own.status, (await own.json()).code], [400, 'bad_evidence']);
  for (const c of 'pq') await send(e, 2, { video: V(c) }, '9.1.1.1');
  assert.equal((await decide(e, { type: 'video', id: V('p'), decision: 'approve', category: 'adult_themes' }, from('9.1.1.1'))).status, 200);
  assert.equal((await decide(e, { type: 'video', id: V('q'), decision: 'approve', category: 'adult_themes' }, from('9.1.1.1'))).status, 429, 'both count as entries nobody (else) reported');
  // Reported by a family somewhere else: it counts.
  await call(e, 'POST', '/api/v1/report', { user: hex(3), channel: C, video: V('e'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '7.7.7.7' });
  await send(e, 3, { video: V('q') }, '7.7.7.7');
  assert.equal((await decide(e, { type: 'channel', id: C, decision: 'approve', category: 'violence_horror', evidence: [V('e')], note: 'Every upload is the same horror series, start to end.' }, from('9.1.1.1'))).status, 200);
  assert.equal((await decide(e, { type: 'video', id: V('q'), decision: 'approve', category: 'adult_themes' }, from('9.1.1.1'))).status, 200);
  // An old row and a new row from one IPv4 address are one household.
  await send(e, 4, { video: V('q') }, '7.7.7.7');
  const homes = async () => (await (await import('../pool/list.mjs')).tally(e))[V('q')].households;
  assert.equal(await homes(), 2, "Sam's address and the family's: three installs, two households");
  e.DB.raw.prepare('UPDATE concerns SET net_hash = NULL WHERE rowid = (SELECT MAX(rowid) FROM concerns WHERE id = ?)').run(V('q'));   // as a row from before the migration
  assert.equal(await homes(), 2, 'still two: for IPv4 the old hash and the new one are the same value');
  // Undo of a category move: back to the earlier category, counted as an un-listing (1 a day here).
  const moved = await (await decide(e, { type: 'video', id: V('q'), decision: 'approve', category: 'violence_horror', reason: 'wrong_category' }, from('9.1.1.1'))).json();
  const undo = await decide(e, { decision: 'restore', audit: moved.audit }, from('9.1.1.1'));
  assert.equal(undo.status, 429, 'the move used the one un-listing of the day; moving it back is another');
});

// ---------- round 3, developer review ----------

test('the API description names the operator and the source only when they are published and usable; a 429 says which limit', async () => {
  const doc = async (over) => (await call(env(over), 'GET', '/openapi.json')).json();
  const plain = await doc({});
  assert.deepEqual([plain.info.contact, plain.externalDocs], [undefined, undefined], 'nothing set: nothing added');
  assert.ok(plain.paths['/openapi.json'].get && plain.paths['/list/export.csv'].get.parameters[0].name === 'If-None-Match' && plain.paths['/list/export.csv'].get.responses['304']);
  assert.ok(plain.components.schemas.Error.properties.limit);
  const full = await doc({ OPERATOR: 'Example Families <b>', CONTACT: 'mailto:hello@example.org', SOURCE_URL: 'https://example.org/code' });
  assert.deepEqual([full.info.contact, full.externalDocs.url], [{ name: 'Example Families b', email: 'hello@example.org' }, 'https://example.org/code']);
  assert.deepEqual((await doc({ CONTACT: 'https://example.org/contact' })).info.contact, { url: 'https://example.org/contact' });
  // A source address that is not a plain https one is never sent anywhere.
  for (const bad of ['javascript:alert(1)', 'http://example.org', 'https://x.example/"><script>', 'not a url']) {
    const e = env({ SOURCE_URL: bad, CONTACT: bad });
    const d = await (await call(e, 'GET', '/openapi.json')).json();
    assert.deepEqual([d.externalDocs, d.info.contact], [undefined, undefined], bad);
    assert.equal((await (await call(e, 'GET', '/api/v1/status')).json()).source, null, bad);
    assert.doesNotMatch(await (await call(e, 'GET', '/list/export.json')).text(), /javascript:|script>|http:\/\/example|not a url/, bad);
  }
  assert.equal((await (await call(env({ SOURCE_URL: 'https://example.org/code' }), 'GET', '/api/v1/status')).json()).source, 'https://example.org/code');
  // 429: the name of the limit, never the counter's key.
  const e = env({ USER_DAILY: '1', BACKUPS: backups(), BACKUP_WRITE_DAILY: '1' });
  await send(e, 1, { video: V('a') });
  const over = await (await send(e, 1, { video: V('b') })).json();
  assert.deepEqual(Object.keys(over).sort(), ['error', 'limit', 'retryAfter']);
  assert.equal(over.limit, 'reports_install');
  const id = crypto.createHash('sha256').update('r3').digest('hex');
  await call(e, 'POST', '/api/v1/backup', { id, data: 'eA==' }, { 'cf-connecting-ip': '3.3.3.3' });
  assert.equal((await (await call(e, 'POST', '/api/v1/backup', { id, data: 'eXk=' }, { 'cf-connecting-ip': '3.3.3.3' })).json()).limit, 'backup_saves_network');
  const { limitName } = await import('../pool/common.mjs');
  for (const key of ['h:' + 'a'.repeat(64), 'ns48:' + 'b'.repeat(64), 'w:all', 'zz:' + 'c'.repeat(64), '1.2.3.4']) assert.match(limitName(key), /^[a-z0-9_]+$/);
  assert.equal(limitName('zz:' + 'c'.repeat(64)), 'limit', 'an unknown counter never shows its key');
});

// ---------- round 3, the community review: H1, M2, M3, M4, M5, M6 ----------

test('the owner is told of every channel a reviewer listed this week; a reviewer sees no report of their own', async () => {
  const { hashPassword } = await import('../pool/password.mjs');
  const e = env({ ADMIN_PASSWORD_HASH: await hashPassword(PW, 10000) });
  const old = await moderator(e, 'ola', '9.2.2.2');
  e.DB.raw.prepare("UPDATE moderators SET created = created - 20 * 86400000 WHERE username = 'ola'").run();
  const C = 'UC' + 'k'.repeat(22), note = 'Every upload is the same horror series, start to end.';
  // Past its first 14 days an account may list a channel nobody reported (with a real note); the owner hears of it.
  assert.equal((await decide(e, { type: 'channel', id: C, decision: 'approve', category: 'violence_horror', note }, old.headers)).status, 200);
  await decide(e, { type: 'channel', id: 'UC' + 'o'.repeat(22), decision: 'approve', category: 'violence_horror' });
  const hers = await (await call(e, 'GET', '/admin/session', undefined, old.headers)).json();
  assert.equal(hers.channelAlerts, undefined, 'the owner only');
  const session = await (await call(e, 'POST', '/admin/login', { password: PW }, { ...mine, 'cf-connecting-ip': '8.8.8.8' }));
  assert.equal(session.status, 200);
  const s = await (await call(e, 'GET', '/admin/session', undefined, { cookie: cookieFrom(session) })).json();
  assert.deepEqual([s.channelAlerts.count, s.channelAlerts.days, s.channelAlerts.items.map((i) => [i.id, i.by, i.category])], [1, 7, [[C, 'ola', 'violence_horror']]]);
  assert.equal(s.alerts, 0, 'the number the page already shows is unchanged');
  // Signed in with a password, turning an appeal down needs words (the token works as it did: next test).
  e.PUBLIC_DISPUTES = '1';
  assert.equal((await call(e, 'POST', '/api/v1/disputes', { type: 'channel', id: C, grounds: 'It is my channel.' }, { 'cf-connecting-ip': '5.5.5.5' })).status, 200);
  const dn = e.DB.raw.prepare('SELECT n FROM disputes').get().n, own = { cookie: cookieFrom(session), ...mine };
  const bare = await call(e, 'POST', '/admin/dispute', { n: dn, outcome: 'dismissed', reason: 'meets_category' }, own);
  assert.deepEqual([bare.status, (await bare.json()).code], [400, 'note_required']);
  assert.equal((await call(e, 'POST', '/admin/dispute', { n: dn, outcome: 'dismissed', reason: 'meets_category', note: 'Watched three uploads again.' }, own)).status, 200);
  // M4: what a reviewer reported from the network they are on is not in their own queue's counts or evidence.
  const Q = 'UC' + 'q'.repeat(22);
  await call(e, 'POST', '/api/v1/report', { user: hex(1), channel: Q, video: V('a'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '9.2.2.2' });
  await call(e, 'POST', '/api/v1/report', { user: hex(2), channel: Q, video: V('b'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '4.4.4.4' });
  const forOwner = (await get(e, '/admin/pending?kind=all')).items.find((i) => i.id === Q);
  const page = await (await call(e, 'GET', '/admin/pending?kind=all', undefined, { ...old.headers, 'cf-connecting-ip': '9.2.2.2' })).json();
  const forOla = page.items.find((i) => i.id === Q);
  assert.deepEqual([forOwner.up, forOwner.households, forOwner.ownReports, forOwner.evidence.length], [2, 2, undefined, 2]);
  assert.deepEqual([forOla.up, forOla.households, forOla.ownReports, forOla.evidence, page.ownReports], [1, 1, 1, [V('b')], 1]);
});

test('transparency: a walk-back is not a removal, a move is not a listing, reasons are split, and the oldest waits are shown', async () => {
  const e = env({ PUBLIC_DISPUTES: '1' });
  const read = async () => (await call(e, 'GET', '/api/v1/transparency?' + Math.random())).json();
  const empty = await read();
  assert.deepEqual([empty.oldestAppealDays, empty.oldestApplicationDays, empty.decisions.recategorised, empty.decisions.reverted], [null, null, 0, 0]);
  await decide(e, { type: 'video', id: V('v'), decision: 'approve', category: 'adult_themes' });
  await decide(e, { type: 'video', id: V('v'), decision: 'approve', category: 'violence_horror', reason: 'wrong_category' });
  await decide(e, { type: 'video', id: V('w'), decision: 'reject', reason: 'not_unsuitable' });
  assert.equal((await call(e, 'POST', '/api/v1/disputes', { type: 'video', id: V('v'), grounds: 'It is a cooking video.' }, { 'cf-connecting-ip': '5.5.5.5' })).status, 200);
  const n = e.DB.raw.prepare('SELECT n FROM disputes').get().n;
  // Signed in with a password, a dismissal needs words; the token keeps working as it did.
  assert.equal((await call(e, 'POST', '/admin/dispute', { n, outcome: 'dismissed', reason: 'meets_category' }, auth)).status, 200);
  assert.equal((await call(e, 'POST', '/api/v1/disputes', { type: 'video', id: V('v'), grounds: 'Please look again.' }, { 'cf-connecting-ip': '5.5.5.5' })).status, 200);
  e.DB.raw.prepare("UPDATE disputes SET ts = ts - 3 * 86400000 WHERE state = 'open'").run();
  e.DB.raw.prepare("INSERT INTO audit (ts, actor, action, type, id, reason) VALUES (?, 'owner', 'revert', 'video', ?, 'published')").run(Date.now(), V('z'));
  const t = await read();
  assert.deepEqual(t.decisions, { blocked: 1, notBlocked: 1, removed: 0, restored: 0, recategorised: 1, reverted: 1 });
  assert.deepEqual([t.byCategory.adult_themes, t.byCategory.violence_horror], [1, 0], 'the listing is counted once, where it was first put');
  assert.deepEqual([t.reasonsNotListed.not_unsuitable, t.reasonsKept.meets_category, t.reasons.not_unsuitable, t.reasons.meets_category], [1, 1, 1, 1]);
  assert.equal(t.reasonsNotListed.meets_category, undefined);
  assert.deepEqual([t.oldestAppealDays, t.oldestApplicationDays], [3, null]);
  const schema = (await (await call(e, 'GET', '/openapi.json')).json()).components.schemas.Transparency.properties;
  for (const k of Object.keys(t)) assert.ok(schema[k], 'in the schema: ' + k);
  for (const k of Object.keys(t.decisions)) assert.ok(schema.decisions.properties[k], 'in the schema: decisions.' + k);
});

test('a paused reviewer\'s contact goes after 90 days, and the log says so', async () => {
  const e = env();
  await moderator(e, 'pat', '9.3.3.3');
  await moderator(e, 'quin', '9.3.3.4');
  e.DB.raw.prepare("UPDATE moderators SET contact = 'someone@example.org'").run();
  for (const m of e.DB.raw.prepare('SELECT id FROM moderators').all()) {
    assert.equal((await call(e, 'POST', '/admin/moderators/status', { id: m.id, status: 'suspended', reason: 'Listed channels without looking.' }, auth)).status, 200);
  }
  e.DB.raw.prepare("UPDATE audit SET ts = ts - 91 * 86400000 WHERE action = 'moderator suspended' AND id = 'pat'").run();
  const { prune } = await load();
  await prune(e, Date.now());
  await prune(e, Date.now());
  assert.deepEqual(e.DB.raw.prepare('SELECT username, contact FROM moderators ORDER BY username').all().map((r) => [r.username, r.contact]), [['pat', null], ['quin', 'someone@example.org']]);
  assert.deepEqual(e.DB.raw.prepare("SELECT actor, id FROM audit WHERE action = 'moderator contact removed'").all().map((r) => [r.actor, r.id]), [['service', 'pat']]);
  assert.doesNotMatch(JSON.stringify(e.DB.raw.prepare('SELECT * FROM audit').all()), /someone@example/);
});

// ---------- round 3, the security review: M1 to M4, L1 ----------

test('a burst of a thousand parallel requests from one address writes only what its accepted requests cost', async () => {
  for (const body of [(i) => ({ video: V('a') }), (i) => ({ kind: 'word', category: undefined, video: String(i).padStart(11, 'w') })]) {
    const e = env({ BACKUPS: backups() });
    // One accepted request alone: what it writes, and how many trips to the database it takes.
    const calls = e.DB.calls, alone = e.DB.rows;
    assert.equal((await send(e, 9999, body(9999), '4.4.4.4')).status, 200);
    const perRequest = e.DB.rows - alone;
    assert.ok(e.DB.calls - calls <= 5, 'trips to the database for one accepted report (one fewer than when the counting was two batches): ' + (e.DB.calls - calls));
    e.DB.yields = true;
    const before = e.DB.rows;
    const codes = (await Promise.all(Array.from({ length: 1000 }, (_, i) => send(e, i, body(i), '1.1.1.1')))).map((r) => r.status);
    const accepted = codes.filter((c) => c === 200).length;
    assert.ok(accepted >= 1 && accepted <= 300, 'accepted: ' + accepted + ' (300 a day from one network, 60 new word videos)');
    assert.equal(accepted + codes.filter((c) => c === 429).length, 1000);
    assert.equal(codes.filter((c) => c !== 200 && c !== 429).length, 0);
    assert.ok(e.DB.rows - before <= accepted * perRequest, (e.DB.rows - before) + ' rows written for ' + accepted + ' accepted at ' + perRequest + ' each');
    // The budget counter saw every one of them.
    const all = e.DB.raw.prepare("SELECT n FROM rate WHERE key = 'w:all'").get().n;
    assert.ok(all >= e.DB.rows - before, 'w:all ' + all + ' covers the ' + (e.DB.rows - before) + ' rows');
    assert.equal(e.DB.raw.prepare("SELECT COUNT(*) AS n FROM rate WHERE key = 'guard'").get().n, 0);
  }
  // Backups: the same, on their own database.
  const e = env({ BACKUPS: backups() });
  e.BACKUPS.yields = true;
  const save = (i) => call(e, 'POST', '/api/v1/backup', { id: hex(i).repeat(2), data: 'x'.repeat(64) }, { 'cf-connecting-ip': '1.1.1.1' });
  const codes = (await Promise.all(Array.from({ length: 300 }, (_, i) => save(i)))).map((r) => r.status);
  const stored = e.BACKUPS.raw.prepare('SELECT COUNT(*) AS n FROM backups').get().n;
  assert.ok(stored >= 1 && e.BACKUPS.rows <= stored * 8, e.BACKUPS.rows + ' rows for ' + stored + ' stored (' + codes.filter((c) => c === 429).length + ' refused)');
});

test('the accounts side has a small daily write allowance of its own; spent, sign-in by cookie waits and the rest goes on', async () => {
  const { hashPassword } = await import('../pool/password.mjs');
  const e = env({ ADMIN_PASSWORD_HASH: await hashPassword(PW, 10000), ADMIN_WRITE_BUDGET_DAILY: '60' });
  const sam = await moderator(e, 'sam', '9.1.1.1');            // one sign-in: 15 billed rows of the 60
  const from = (ip) => ({ ...mine, 'cf-connecting-ip': ip });
  assert.equal((await call(e, 'POST', '/admin/forgot', { username: 'sam' }, from('3.3.1.1'))).status, 200);   // 18
  const application = { username: 'newone', displayName: 'New One', reason: 'I would like to help out.', conduct: true, adult: true };
  assert.equal((await call(e, 'POST', '/api/v1/apply', application, { 'cf-connecting-ip': '3.3.2.2' })).status, 200);   // 15: 48 of 60
  assert.ok(e.DB.raw.prepare("SELECT n FROM rate WHERE key = 'w:admin'").get().n === 48);
  const rows = e.DB.rows;
  for (const [path, body, headers] of [['/admin/forgot', { username: 'sam' }, from('3.3.3.3')], ['/api/v1/apply', { ...application, username: 'other' }, { 'cf-connecting-ip': '3.3.4.4' }],
    ['/admin/login', { password: PW }, from('3.3.5.5')], ['/admin/login', { username: 'sam', password: PW }, from('3.3.6.6')]]) {
    const res = await call(e, 'POST', path, body, headers);
    assert.deepEqual([res.status, (await res.json()).limit, Number(res.headers.get('retry-after')) >= 1], [429, 'write_budget_accounts', true], path);
  }
  assert.equal(e.DB.rows, rows, 'refused: nothing written');
  // The tools' token, a session that is already open, and the families' reports are not touched by it.
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, auth)).status, 200);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, sam.headers)).status, 200);
  assert.equal((await send(e, 1, { video: V('a') })).status, 200);
  // And the reports' budget being spent does not close the accounts side.
  const f = env({ ADMIN_PASSWORD_HASH: e.ADMIN_PASSWORD_HASH, WRITE_BUDGET_DAILY: '1' });
  assert.equal((await send(f, 1, { video: V('a') })).status, 429);
  assert.equal((await call(f, 'POST', '/admin/login', { password: PW }, from('3.3.3.7'))).status, 200);
});

test('one network or one allocation cannot spend the accounts allowance for everybody, by failing or by succeeding', async () => {
  const { hashPassword } = await import('../pool/password.mjs');
  // Allowance 300: one network 30 (two tries at 15), one allocation 60.
  const e = env({ ADMIN_PASSWORD_HASH: await hashPassword(PW, 10000), ADMIN_WRITE_BUDGET_DAILY: '300' });
  const from = (ip) => ({ ...mine, 'cf-connecting-ip': ip });
  const wrong = async (ip) => { const res = await call(e, 'POST', '/admin/login', { password: 'wrong' }, from(ip)); return [res.status, res.status === 429 ? (await res.json()).limit : '']; };
  assert.deepEqual([await wrong('2001:db8:9:1::1'), await wrong('2001:db8:9:1::1'), await wrong('2001:db8:9:1::1')], [[401, ''], [401, ''], [429, 'write_budget_accounts_network']]);
  assert.deepEqual([await wrong('2001:db8:9:2::1'), await wrong('2001:db8:9:2::1')], [[401, ''], [401, '']]);
  const rows = e.DB.rows;
  for (let n = 3; n < 40; n++) assert.deepEqual(await wrong('2001:db8:9:' + n + '::1'), [429, 'write_budget_accounts_allocation']);
  // Password requests and applications from that allocation are held by the same share.
  const res = await call(e, 'POST', '/admin/forgot', { username: 'sam' }, from('2001:db8:9:50::1'));
  assert.deepEqual([res.status, (await res.json()).limit], [429, 'write_budget_accounts_allocation']);
  assert.equal(e.DB.rows, rows, 'refused: nothing written');
  assert.equal(e.DB.raw.prepare("SELECT n FROM rate WHERE key = 'w:admin'").get().n, 60, 'a fifth of the allowance, and no more, from one /48');
  assert.equal((await call(e, 'POST', '/admin/login', { password: PW }, from('8.8.8.8'))).status, 200, 'everybody else signs in as before');
  // Password requests: 15 an hour for one allocation, whatever the number of /64s (5 each).
  const g = env();
  const asked = [];
  for (let n = 0; n < 6; n++) for (let i = 0; i < 4; i++) asked.push((await call(g, 'POST', '/admin/forgot', { username: 'sam' }, from('2001:db8:7:' + n + '::1'))).status);
  assert.deepEqual([asked.filter((c) => c === 200).length, asked.filter((c) => c === 429).length], [15, 9]);
  // Applications: 6 a day for one allocation.
  const application = (n) => ({ username: 'name' + n, displayName: 'Name ' + n, reason: 'I would like to help out.', conduct: true, adult: true });
  const applied = [];
  for (let n = 0; n < 9; n++) applied.push((await call(g, 'POST', '/api/v1/apply', application(n), { 'cf-connecting-ip': '2001:db8:6:' + n + '::1' })).status);
  assert.deepEqual([applied.filter((c) => c === 200).length, applied.filter((c) => c === 429).length], [6, 3]);
  // Signing in with the RIGHT password again and again: the network's share (a tenth of 5,000: 33 sign-ins) ends it,
  // the account keeps its newest five sessions, and another network is not affected.
  const h = env();
  const sam = await moderator(h, 'sam', '9.1.1.1');
  const codes = [];
  for (let i = 0; i < 40; i++) codes.push((await call(h, 'POST', '/admin/login', { username: 'sam', password: PW }, from('9.4.4.4'))).status);
  assert.deepEqual([codes.filter((c) => c === 200).length, codes.filter((c) => c === 429).length], [33, 7]);
  assert.equal(count(h, 'mod_sessions'), 5);
  assert.equal((await call(h, 'POST', '/admin/login', { username: 'sam', password: PW }, from('9.5.5.5'))).status, 200);
  assert.equal((await call(h, 'GET', '/admin/pending', undefined, sam.headers)).status, 401, 'the oldest session was one of those let go');
});

test('a refused sign-in try is cheap: one indexed read for an address over its limit, counters for the whole service', async () => {
  const e = env();
  const plan = (where) => e.DB.raw.prepare('EXPLAIN QUERY PLAN SELECT COUNT(*) FROM login_fails WHERE ts > 5 AND ' + where).all().map((r) => r.detail).join(' ');
  assert.match(plan("net_hash = 'x'"), /login_fails_net/);
  assert.match(plan("name_hash = 'x'"), /login_fails_name/);
  assert.match(plan("ip_hash = 'x'"), /login_fails_ip/);
  const wrong = (ip, username) => call(e, 'POST', '/admin/login', { username, password: 'wrong' }, { ...mine, 'cf-connecting-ip': ip });
  for (let i = 0; i < 10; i++) assert.equal((await wrong('6.6.6.6')).status, 400 /* no password set up */);
  const calls = e.DB.calls, rows = e.DB.rows, writes = e.DB.writes;
  assert.equal((await wrong('6.6.6.6')).status, 429);
  assert.deepEqual([e.DB.calls - calls, e.DB.rows - rows, e.DB.writes - writes], [1, 0, 0], 'one read, no statement that writes');
  // The service-wide counts are counters (ordinary and slow), not rows counted again on every try.
  const counters = Object.fromEntries(e.DB.raw.prepare("SELECT key, SUM(n) AS n FROM rate WHERE key LIKE 'login:%' OR key = 'w:admin' GROUP BY key").all().map((r) => [r.key, r.n]));
  assert.deepEqual(counters, { 'login:all': 10, 'w:admin': 150 }, 'each try is counted as 15 billed rows');
  // The whole service used up (counters of the last 15 minutes): another address is refused in at most 4 trips, and
  // it takes the slow path first (2 tries), which has its own counter.
  e.DB.raw.prepare("UPDATE rate SET n = 200 WHERE key = 'login:all'").run();
  assert.equal((await wrong('7.7.7.7')).status, 400);
  assert.equal((await wrong('7.7.7.7')).status, 400);
  const c2 = e.DB.calls, r2 = e.DB.rows;
  assert.equal((await wrong('7.7.7.7')).status, 429);
  assert.ok(e.DB.calls - c2 <= 4 && e.DB.rows === r2, 'refused in ' + (e.DB.calls - c2) + ' trips, nothing written');
  assert.equal(e.DB.raw.prepare("SELECT SUM(n) AS n FROM rate WHERE key = 'login:slow'").get().n, 2);
  // Counters older than 15 minutes no longer count.
  e.DB.raw.prepare("UPDATE rate SET day = '2026-01-01T00:00' WHERE key IN ('login:all', 'login:slow')").run();
  e.DB.raw.prepare('DELETE FROM login_fails').run();
  assert.equal((await wrong('7.7.7.7')).status, 400);
  assert.equal(e.DB.raw.prepare("SELECT slow FROM login_fails").get().slow, 0, 'the ordinary path again');
});

test('a word report from the reviewer\'s own allocation is not "reported by somebody else"', async () => {
  const e = env({ MOD_UNREPORTED_DAILY: '1' });
  const sam = await moderator(e, 'sam', '2001:db8:5:1::1');
  const word = (video, ip) => call(e, 'POST', '/api/v1/report', { user: hex(1), kind: 'word', video, vote: 1 }, { 'cf-connecting-ip': ip });
  for (const v of 'abc') assert.equal((await word(V(v), '2001:db8:5:2::1')).status, 200);    // another /64 of sam's own /48
  assert.equal((await word(V('z'), '2001:db8:77:1::1')).status, 200);                           // somebody else
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM word_hits WHERE net_hash IS NOT NULL').get().n, 4);
  const list = (v) => decide(e, { type: 'video', id: V(v), decision: 'approve', category: 'violence_horror' }, { ...sam.headers, 'cf-connecting-ip': '2001:db8:5:1::1' });
  assert.equal((await list('z')).status, 200, 'reported from elsewhere: not counted against the unreported allowance');
  assert.equal((await list('a')).status, 200, 'the one unreported listing of the day');
  const over = await list('b');
  assert.equal(over.status, 429, 'own-allocation word reports do not make an entry "reported"');
  const page = await (await call(e, 'GET', '/admin/pending?kind=all', undefined, { ...sam.headers, 'cf-connecting-ip': '2001:db8:5:1::1' })).json();
  assert.equal(page.items.find((i) => i.id === V('c')).ownReports, 1);
});

test('under the edge cache each isolate keeps the list, the statistics and the transparency figures for ten minutes', async () => {
  const stored = [];
  globalThis.caches = { default: { match: async () => undefined, put: async (k, v) => { stored.push(k.url); }, delete: async () => true } };   // an edge cache that does nothing
  try {
    const e = env();
    await decide(e, { type: 'video', id: V('a'), decision: 'approve', category: 'violence_horror' });
    const read = async (path) => { const c = e.DB.calls; const res = await call(e, 'GET', path); return [res.status, e.DB.calls - c, await res.text()]; };
    for (const path of ['/api/v1/transparency', '/list/rules-v1.json', '/list/manifest.json', '/stats']) {
      const first = await read(path), second = await read(path);
      assert.equal(first[0], 200, path);
      if (path !== '/list/manifest.json') assert.ok(first[1] >= 1, path + ' is built from the database once');
      assert.deepEqual([second[1], second[2] === first[2]], [0, true], path + ': the second request reads nothing');
    }
    // A decision still shows on the list at once.
    await decide(e, { type: 'video', id: V('b'), decision: 'approve', category: 'violence_horror' });
    assert.deepEqual(Object.keys(JSON.parse((await read('/list/rules-v1.json'))[2]).videos).sort(), [V('a'), V('b')]);
    // Another database (another deployment in the same process) has its own copy.
    const other = env();
    assert.deepEqual(JSON.parse(await (await call(other, 'GET', '/list/rules-v1.json')).text()).videos, {});
    // After ten minutes it is built again.
    const { cachedList } = await import('../pool/list.mjs');
    const c = e.DB.calls;
    await cachedList(e, 'https://pool.test', Date.now() + 601000);
    assert.ok(e.DB.calls > c);
  } finally { delete globalThis.caches; }
  // With no edge cache at all (a plain run of the modules) nothing is kept: every request reads the database.
  const plain = env();
  await call(plain, 'GET', '/api/v1/transparency');
  const c = plain.DB.calls;
  await call(plain, 'GET', '/api/v1/transparency');
  assert.ok(plain.DB.calls > c);
});

test('a refusal is recognised by reading again, not by the wording of the database error; a real failure is still a 500', async () => {
  const { hashPassword } = await import('../pool/password.mjs');
  const e = env({ ADMIN_PASSWORD_HASH: await hashPassword(PW, 10000), HOUSEHOLD_DAILY: '3' });
  const sam = await moderator(e, 'sam', '9.1.1.1'), kim = await moderator(e, 'kim', '9.1.1.2');
  e.DB.reword = true; e.DB.yields = true;
  // Rate limits: a parallel burst past the read, refused by the guard, whose error says nothing useful.
  let rows = e.DB.rows;
  const burst = await Promise.all(Array.from({ length: 30 }, (_, i) => send(e, i, { video: V('a') }, '1.1.1.1')));
  const codes = burst.map((r) => r.status);
  assert.deepEqual([codes.filter((c) => c === 200).length, codes.filter((c) => c === 429).length], [3, 27]);
  assert.equal((await burst[codes.indexOf(429)].json()).limit, 'reports_network');
  assert.ok(e.DB.rows - rows <= 3 * 9, 'the refused ones wrote nothing: ' + (e.DB.rows - rows));
  // Sign-in: parallel tries from one address; ten are let in (wrong password), the rest are refused.
  rows = e.DB.rows;
  const tries = (await Promise.all(Array.from({ length: 16 }, () => call(e, 'POST', '/admin/login', { password: 'wrong' }, { ...mine, 'cf-connecting-ip': '6.6.6.6' })))).map((r) => r.status);
  assert.deepEqual([tries.filter((c) => c === 401).length, tries.filter((c) => c === 429).length], [10, 6]);
  assert.equal(e.DB.rows - rows, 50, 'five rows for each try let in (its row and four counters), none for the others');
  // Two reviewers deciding the same entry at once: one is written, the other gets 409.
  const both = await Promise.all([sam, kim].map((m) => decide(e, { type: 'video', id: V('a'), decision: 'approve', category: 'violence_horror' }, m.headers)));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal(count(e, 'labels'), 1);
  // The extra read is on the refusal path only: an accepted report makes the same trips with or without the rewording.
  e.DB.yields = false;
  const trips = async (f) => { const c = f.DB.calls; assert.equal((await send(f, 77, { video: V('n') }, '2.2.2.2')).status, 200); return f.DB.calls - c; };
  const plain = env();
  assert.equal(await trips(e), await trips(plain));
  // A genuine failure (the batch never runs, no limit is reached, the label is unchanged) is not turned into a refusal.
  e.DB.down = true;
  rows = e.DB.rows;
  const failed = async (f) => { try { return (await f()).status; } catch (err) { return 500; } };
  assert.equal(await failed(() => send(e, 78, { video: V('o') }, '2.2.2.3')), 500);
  assert.equal(await failed(() => call(e, 'POST', '/admin/login', { password: 'wrong' }, { ...mine, 'cf-connecting-ip': '6.6.6.7' })), 500);
  assert.equal(await failed(() => decide(e, { type: 'video', id: V('p'), decision: 'approve', category: 'violence_horror' })), 500);
  assert.equal(e.DB.rows, rows, 'nothing written');
});

// ---------- round 4, the security sign-off: N1 to N3 and the lows ----------

test('a burst of restores writes only what the counted ones cost; the day\'s budget spent, a restore still answers', async () => {
  const e = env({ BACKUPS: backups() });
  const id = hex(1).repeat(2);
  assert.equal((await call(e, 'POST', '/api/v1/backup', { id, data: 'x'.repeat(64) }, { 'cf-connecting-ip': '5.5.5.5' })).status, 200);
  e.BACKUPS.yields = true;
  const rows = e.BACKUPS.rows;
  const get = (i, ip = '1.1.1.1') => call(e, 'POST', '/api/v1/backup/get', { id: i % 2 ? id : hex(i + 2).repeat(2) }, { 'cf-connecting-ip': ip });
  const codes = (await Promise.all(Array.from({ length: 1000 }, (_, i) => get(i)))).map((r) => r.status);
  const answered = codes.filter((c) => c === 200 || c === 404).length;
  assert.deepEqual([answered, codes.filter((c) => c === 429).length], [30, 970], '30 restores a day from one network');
  assert.ok(e.BACKUPS.rows - rows <= 30 * 4, (e.BACKUPS.rows - rows) + ' rows for 30 counted restores');
  assert.equal(e.BACKUPS.raw.prepare("SELECT MAX(n) AS n FROM rate WHERE key LIKE 'br:%'").get().n, 30);
  // Only the budget spent: answered, not counted, nothing written.
  e.BACKUPS.yields = false;
  e.BACKUPS.raw.prepare("UPDATE rate SET n = 1000000 WHERE key = 'w:all'").run();
  const before = e.BACKUPS.rows;
  const res = await get(1, '6.6.6.6');
  assert.deepEqual([res.status, (await res.json()).data, e.BACKUPS.rows - before], [200, 'x'.repeat(64), 0]);
  const { limits } = await import('../pool/common.mjs');
  assert.equal((await limits(e, [['k', 5]], Date.now())).writes, undefined, 'there is no unguarded way to count');
});

test('one home can send 300 real reports a day inside its share; what is counted is no less than what the database is billed', async () => {
  const e = env();
  // 270 channels the service already knows (a home may bring 30 new ones a day), reported by somebody else.
  const ch = (n) => 'UC' + String(n).padStart(22, 'h');
  const ins = e.DB.raw.prepare("INSERT INTO concerns (user_hash, type, id, category, vote, ip_hash, ts) VALUES ('someone', 'channel', ?, 'violence_horror', 1, 'elsewhere', ?)");
  for (let n = 30; n < 300; n++) ins.run(ch(n), Date.now());
  const codes = [];
  // Three installs, 100 each, one request per report (the dearest way), each a channel with its evidence video.
  for (let n = 0; n < 300; n++) codes.push((await call(e, 'POST', '/api/v1/report', { user: hex(1 + (n % 3)), channel: ch(n), video: String(n).padStart(11, 'v'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '4.4.4.4' })).status);
  assert.equal(codes.filter((c) => c === 200).length, 300, 'refused: ' + codes.filter((c) => c !== 200).length);
  const counted = e.DB.raw.prepare("SELECT n FROM rate WHERE key = 'w:all'").get().n;
  const { budgets } = await import('../pool/common.mjs');
  assert.ok(counted <= budgets(e, 1, '', '')[0][1], counted + ' counted, inside one network\'s share of ' + budgets(e, 1, '', '')[0][1]);
  // Billed: 3 for each report row (600 of them) and at most 2 for each counter statement (a new counter's row and key).
  const billed = 3 * 600 + 2 * (e.DB.rows - 600);
  assert.ok(counted >= billed, counted + ' counted against about ' + billed + ' billed');
  // The 301st is over the network's own daily limit, not the budget.
  const over = await call(e, 'POST', '/api/v1/report', { user: hex(9), channel: ch(1), video: V('z'), category: 'violence_horror', vote: 1 }, { 'cf-connecting-ip': '4.4.4.4' });
  assert.deepEqual([over.status, (await over.json()).limit], [429, 'reports_network']);
  // Said before: only what is new is stored. The same channel with another evidence video is one statement's worth.
  const f = env();
  const said = (video, extra = {}) => call(f, 'POST', '/api/v1/report', { user: hex(1), channel: ch(1), video, category: 'violence_horror', vote: 1, ...extra }, { 'cf-connecting-ip': '4.4.4.4' });
  await said(V('a'));
  const rows = f.DB.rows, drawn = () => f.DB.raw.prepare("SELECT n FROM rate WHERE key = 'w:all'").get().n, d0 = drawn();
  assert.equal((await said(V('a'))).status, 200);
  assert.deepEqual([f.DB.rows - rows, drawn() - d0], [0, 0]);
  assert.equal((await said(V('b'))).status, 200);
  assert.equal(count(f, 'concern_videos'), 2);
  assert.equal((await said(V('b'), { category: 'adult_themes' })).status, 200, 'a changed category is stored');
  assert.equal(f.DB.raw.prepare('SELECT category FROM concerns').get().category, 'adult_themes');
  // A withdrawal of nothing stores nothing; a real one does; and a day later the same report is stored again (it keeps the row from expiring).
  const b = f.DB.rows;
  await call(f, 'POST', '/api/v1/report', { user: hex(2), video: V('q'), vote: 0 }, { 'cf-connecting-ip': '4.4.4.4' });
  assert.equal(f.DB.rows, b);
  await said(V('b'), { category: 'adult_themes', vote: 0 });
  assert.deepEqual([count(f, 'concerns'), count(f, 'concern_videos')], [0, 0]);
  await said(V('a'));
  f.DB.raw.prepare('UPDATE concerns SET ts = ts - 2 * 86400000').run();
  f.DB.raw.prepare('UPDATE concern_videos SET ts = ts - 2 * 86400000').run();
  const old = f.DB.raw.prepare('SELECT ts FROM concerns').get().ts;
  await said(V('a'));
  assert.ok(f.DB.raw.prepare('SELECT ts FROM concerns').get().ts > old);
});

test('two reviewers settling one appeal at once: one is written; a "should not be blocked" vote is not a report; the spec names each operation once', async () => {
  const e = env({ PUBLIC_DISPUTES: '1', MOD_UNREPORTED_DAILY: '1' });
  const sam = await moderator(e, 'sam', '9.1.1.1'), kim = await moderator(e, 'kim', '9.1.1.2');
  await decide(e, { type: 'video', id: V('a'), decision: 'approve', category: 'violence_horror' });
  for (let round = 0; round < 5; round++) {
    e.DB.yields = false;
    if (round) await decide(e, { type: 'video', id: V('a'), decision: 'approve', category: 'violence_horror' });
    assert.equal((await call(e, 'POST', '/api/v1/disputes', { type: 'video', id: V('a'), grounds: 'It is a cooking video.' }, { 'cf-connecting-ip': '5.5.' + round + '.5' })).status, 200);
    const n = e.DB.raw.prepare("SELECT n FROM disputes WHERE state = 'open'").get().n, logged = count(e, 'audit');
    e.DB.yields = true;
    const both = await Promise.all([
      call(e, 'POST', '/admin/dispute', { n, outcome: 'upheld', reason: 'mistake' }, sam.headers),
      call(e, 'POST', '/admin/dispute', { n, outcome: 'dismissed', reason: 'meets_category', note: 'Watched it again, it fits.' }, kim.headers)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], 'round ' + round);
    const d = e.DB.raw.prepare('SELECT state FROM disputes WHERE n = ?').get(n), label = e.DB.raw.prepare('SELECT state FROM labels WHERE id = ?').get(V('a'));
    assert.equal(label.state === 'published', d.state === 'dismissed', 'the dispute and the entry agree');
    assert.equal(count(e, 'audit') - logged, 1, 'one line in the log');
    e.DB.raw.prepare("UPDATE disputes SET decided_ts = decided_ts - 100 * 86400000").run();
  }
  e.DB.yields = false;
  // A -1 vote from elsewhere does not make an entry "reported": the cap of one unreported listing a day holds.
  for (const v of 'pq') await call(e, 'POST', '/api/v1/report', { user: hex(5), video: V(v), vote: -1 }, { 'cf-connecting-ip': '7.7.7.7' });
  const list = (v) => decide(e, { type: 'video', id: V(v), decision: 'approve', category: 'violence_horror' }, { ...kim.headers, 'cf-connecting-ip': '9.1.1.2' });
  assert.deepEqual([(await list('p')).status, (await list('q')).status], [200, 429]);
  const spec = await (await call(e, 'GET', '/openapi.json')).json();
  const ids = Object.values(spec.paths).flatMap((p) => Object.values(p).map((o) => o.operationId)).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length, 'operationId is unique: ' + ids.filter((x, i) => ids.indexOf(x) !== i));
  assert.ok(spec.components.schemas.Error.properties.reopens && spec.components.schemas.Error.properties.retryAfterDays);
  assert.doesNotMatch(fs.readFileSync(require('node:path').join(__dirname, '../pool/report.mjs'), 'utf8'), /\?[0-9]/, 'plain ? binds only (numbered ones need a newer node:sqlite)');
});

test('a list build that a decision overtakes is not kept', async () => {
  globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => true } };
  try {
    const e = env();
    await decide(e, { type: 'video', id: V('a'), decision: 'approve', category: 'violence_horror' });
    await decide(e, { type: 'video', id: V('b'), decision: 'approve', category: 'violence_horror' });
    // The build has read the labels when a decision takes b off the list and asks for the list to be forgotten.
    const { cachedList, forgetList } = await import('../pool/list.mjs');
    const prepare = e.DB.prepare;
    let armed = true;
    e.DB.prepare = (q) => {
      const st = prepare(q);
      if (!armed || !/\blabels\b/.test(q)) return st;
      const late = (o) => ({ ...o, all: async () => { const r = await o.all(); if (armed) { armed = false; e.DB.raw.prepare("UPDATE labels SET state = 'removed' WHERE id = ?").run(V('b')); await forgetList('https://pool.test'); } return r; } });
      return { ...late(st), bind: (...args) => late(st.bind(...args)) };
    };
    const now = Date.now();
    const overtaken = await cachedList(e, 'https://pool.test', now);
    assert.equal(armed, false, 'the build was overtaken');
    assert.deepEqual(Object.keys(JSON.parse(overtaken.file).videos).sort(), [V('a'), V('b')], 'that build still answers with what it read');
    assert.deepEqual(Object.keys(JSON.parse((await cachedList(e, 'https://pool.test', now + 1000)).file).videos), [V('a')], 'but it was not kept: the next request sees the decision');
  } finally { delete globalThis.caches; }
});

test('the appeal status: an uphold that was undone reads as relisted; a dismissal carries the reviewer\'s note, as plain text', async () => {
  const e = env({ PUBLIC_DISPUTES: '1' });
  const file = async (id) => (await (await call(e, 'POST', '/api/v1/disputes', { type: 'video', id, grounds: 'It is a cooking video.' }, { 'cf-connecting-ip': '5.5.5.5' })).json()).ref;
  const status = async (ref) => (await call(e, 'GET', '/api/v1/disputes/status?ref=' + ref)).json();
  for (const v of 'ab') await decide(e, { type: 'video', id: V(v), decision: 'approve', category: 'violence_horror' });
  const a = await file(V('a')), b = await file(V('b'));
  const n = (id) => e.DB.raw.prepare('SELECT n FROM disputes WHERE id = ?').get(id).n;
  const listedAt = labelTs(e, V('a'));
  assert.equal((await call(e, 'POST', '/admin/dispute', { n: n(V('a')), outcome: 'upheld', reason: 'mistake' }, auth)).status, 200);
  assert.deepEqual([(await status(a)).state, (await status(a)).relisted, (await status(a)).note], ['upheld', undefined, undefined]);
  // The owner undoes the uphold: the label goes back as it was, with its old time (before the decision on the appeal).
  const audit = e.DB.raw.prepare("SELECT n FROM audit WHERE action = 'dispute upheld'").get().n;
  assert.equal((await decide(e, { decision: 'restore', audit })).status, 200);
  assert.ok(labelTs(e, V('a')) <= e.DB.raw.prepare('SELECT decided_ts FROM disputes WHERE id = ?').get(V('a')).decided_ts && labelTs(e, V('a')) === listedAt);
  assert.deepEqual([(await status(a)).state, (await status(a)).relisted], ['upheld', true]);
  const note = 'Watched it again:\n<b>it fits</b> the category. ' + 'x'.repeat(300);
  assert.equal((await call(e, 'POST', '/admin/dispute', { n: n(V('b')), outcome: 'dismissed', reason: 'meets_category', note: note.slice(0, 300) }, auth)).status, 200);
  const told = await status(b);
  assert.deepEqual([told.state, told.note, told.relisted], ['dismissed', note.slice(0, 300).replace('\n', ' '), undefined]);
  e.DB.raw.prepare('UPDATE disputes SET note = ? WHERE id = ?').run('y'.repeat(900), V('b'));
  assert.equal((await status(b)).note.length, 500);
  assert.ok((await (await call(e, 'GET', '/openapi.json')).json()).components.schemas.DisputeStatus.properties.note);
});

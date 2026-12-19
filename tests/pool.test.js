// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const sql = (file) => fs.readFileSync(__dirname + '/../pool/' + file, 'utf8');

// D1 stand-in: the same prepare/bind/run/all/first calls, over an in-memory SQLite.
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('schema.sql'));
  db.exec(sql('migrations/0002_subjects.sql'));
  db.exec(sql('migrations/0004_review.sql'));
  db.exec(sql('migrations/0005_round2.sql'));
  db.exec(sql('migrations/0006_round3.sql'));
  const ops = (sql, args) => ({
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; } });
  return { prepare: (sql) => ({ ...ops(sql, []), bind: (...args) => ops(sql, args) }),
    batch: async (list) => { db.exec('BEGIN'); try { for (const s of list) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}

const ID = (c) => 'UC' + c.repeat(22);
const hex = (n) => n.toString(16).padStart(32, '0');
const EV = ['aaaaaaaaaaa', 'bbbbbbbbbbb'];
let worker;
const env = () => ({ DB: fakeD1(), MIN_VOTES: '3', MIN_HOUSEHOLDS: '2', AUTO_PUBLISH: '1', USER_DAILY: '5', HOUSEHOLD_DAILY: '50', SALT: 'a-test-salt-of-24-chars!', ADMIN_TOKEN: 'admin-secret' });
const call = async (e, method, path, body, headers = {}) => {
  const mod = worker || (worker = await import('../pool/worker.mjs'));
  return mod.default.fetch(new Request('https://pool.test' + path, { method, headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body) }), e, {});
};
const vote = (e, n, channel, category = 'violence_horror', ip = '1.1.1.' + n) =>
  call(e, 'POST', '/api/v1/report', { user: hex(n), channel, category, vote: 1 }, { 'cf-connecting-ip': ip });
const channels = async (e) => (await (await call(e, 'GET', '/list/rules-v1.json')).json()).channels;

test('a channel is published only when enough installs on enough networks agree', async () => {
  const e = env();
  for (const n of [1, 2, 3]) assert.equal((await vote(e, n, ID('a'), 'violence_horror', '1.1.1.1')).status, 200);
  assert.deepEqual(await channels(e), {}, 'three installs but one network');
  await vote(e, 4, ID('a'), 'adult_themes', '9.9.9.9');
  assert.deepEqual(await channels(e), { [ID('a')]: { action: 'block', categories: ['violence_horror'] } });
});

test('one install is one vote, and may take it back', async () => {
  const e = env();
  for (let i = 0; i < 3; i++) await vote(e, 1, ID('b'), 'violence_horror', '6.6.6.1');
  await vote(e, 2, ID('b'), 'violence_horror', '6.6.6.2');
  assert.deepEqual(await channels(e), {}, 'three requests from one install are one vote');
  await vote(e, 3, ID('b'), 'violence_horror', '6.6.6.3');
  assert.ok((await channels(e))[ID('b')]);
  await call(e, 'POST', '/api/v1/report', { user: hex(3), channel: ID('b'), vote: 0 }, { 'cf-connecting-ip': '6.6.6.3' });
  assert.deepEqual(await channels(e), {});
});

test('reviewers can approve at once or reject for good', async () => {
  const e = env(), auth = { authorization: 'Bearer admin-secret' };
  assert.equal((await call(e, 'GET', '/admin/pending')).status, 401);
  assert.equal((await call(e, 'POST', '/admin/decide', { channel: ID('c'), decision: 'approve', category: 'adult_themes', evidence: EV }, auth)).status, 200);
  assert.deepEqual(await channels(e), { [ID('c')]: { action: 'block', categories: ['adult_themes'] } });
  for (let n = 1; n <= 4; n++) await vote(e, n, ID('d'), 'violence_horror', '5.5.5.' + n);
  assert.ok((await channels(e))[ID('d')]);
  await call(e, 'POST', '/admin/decide', { channel: ID('d'), decision: 'reject', reason: 'other' }, auth);
  assert.equal((await channels(e))[ID('d')], undefined);
  await call(e, 'POST', '/admin/decide', { channel: ID('d'), decision: 'clear', reason: 'mistake' }, auth);
  assert.ok((await channels(e))[ID('d')]);
  assert.equal((await call(e, 'POST', '/admin/decide', { channel: ID('c'), decision: 'approve' }, auth)).status, 400);
});

test('bad input is refused and nothing but the hashed install is kept', async () => {
  const e = env();
  const bad = [{ user: 'x', channel: ID('a'), category: 'adult_themes', vote: 1 }, { user: hex(1), channel: 'UCshort', category: 'adult_themes', vote: 1 },
    { user: hex(1), channel: ID('a'), category: 'nonsense', vote: 1 }, { user: hex(1), channel: ID('a'), category: 'adult_themes', vote: 7 }];
  for (const b of bad) assert.equal((await call(e, 'POST', '/api/v1/report', b)).status, 400);
  assert.equal((await call(e, 'POST', '/api/v1/report', 'x'.repeat(5000))).status, 413);
  await vote(e, 1, ID('a'));
  const row = await e.DB.prepare('SELECT * FROM concerns').bind().all();
  assert.deepEqual(Object.keys(row.results[0]).sort(), ['category', 'client', 'first_ts', 'id', 'ip_hash', 'net_hash', 'ts', 'type', 'user_hash', 'version', 'vote']);
  assert.ok(!JSON.stringify(row.results).includes(hex(1)) && !JSON.stringify(row.results).includes('1.1.1.1'));
});

test('writes are rate limited per install', async () => {
  const e = env();
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await call(e, 'POST', '/api/v1/report', { user: hex(1), channel: ID(String.fromCharCode(97 + i)), category: 'adult_themes', vote: 1 }, { 'cf-connecting-ip': '2.2.2.2' })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
});

test('the published files are what the TV checks: version matches and the SHA-256 is of the exact body', async () => {
  const e = env(), auth = { authorization: 'Bearer admin-secret' };
  await call(e, 'POST', '/admin/decide', { channel: ID('e'), decision: 'approve', category: 'low_quality_synthetic', evidence: EV }, auth);
  const manifest = await (await call(e, 'GET', '/list/manifest.json')).json();
  const text = await (await call(e, 'GET', '/list/rules-v1.json')).text();
  const mod = await import('../pool/worker.mjs');
  assert.equal(manifest.file, 'rules-v1.json');
  assert.equal(manifest.sha256, await mod.sha256(text));
  assert.equal(JSON.parse(text).version, manifest.version);
  // and the TV's own parser accepts it
  const YTG = require('../clients/tizen/loader.js');
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  const fetched = (u) => Promise.resolve({ ok: true, text: () => Promise.resolve(u.split('?')[0].endsWith('manifest.json') ? JSON.stringify(manifest) : text) });
  assert.equal(await YTG.updateList('https://pool.test/list/', { store, fetch: fetched, now: Date.now(), parse: JSON.parse }), 'updated');
  assert.equal(YTG.decide(ID('e'), YTG.loadRules(store, null, 1)), 'block');
});

test('votes alone publish nothing while automatic publishing is off', async () => {
  const e = env();
  delete e.AUTO_PUBLISH;
  for (let n = 1; n <= 9; n++) await vote(e, n, ID('f'), 'violence_horror', '7.7.7.' + n);
  assert.deepEqual(await channels(e), {});
});

test('other websites and non-JSON bodies cannot write', async () => {
  const e = env(), body = { user: hex(1), channel: ID('g'), category: 'adult_themes', vote: 1 };
  assert.equal((await call(e, 'POST', '/api/v1/report', body, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call(e, 'POST', '/api/v1/report', body, { origin: 'null' })).status, 403);
  assert.equal((await call(e, 'POST', '/api/v1/report', body, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await call(e, 'POST', '/api/v1/report', body, { origin: 'https://www.youtube.com' })).status, 200);
});

test('a tie between categories goes to the more serious one', async () => {
  const e = env();
  await vote(e, 1, ID('h'), 'adult_humour_language');
  await vote(e, 2, ID('h'), 'adult_themes');
  const mod = await import('../pool/worker.mjs');
  assert.equal((await mod.tally(e))[ID('h')].category, 'adult_themes');
});

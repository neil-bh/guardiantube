// SPDX-License-Identifier: AGPL-3.0-only
// GuardianSupportBlock: migration, video reports, reviewer tools, pages, tidy-up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');

const sql = (file) => fs.readFileSync(__dirname + '/../pool/' + file, 'utf8');
function d1(db) {
  const ops = (q, args) => ({
    run: async () => { const r = db.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    all: async () => ({ results: db.prepare(q).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(q).get(...args); return r ? { ...r } : null; } });
  return { raw: db, prepare: (q) => ({ ...ops(q, []), bind: (...args) => ops(q, args) }),
    batch: async (list) => { db.exec('BEGIN'); try { for (const s of list) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
function fresh() {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('schema.sql'));
  db.exec(sql('migrations/0002_subjects.sql'));
  db.exec(sql('migrations/after/0003_drop_v1.sql'));
  db.exec(sql('migrations/0004_review.sql'));
  db.exec(sql('migrations/0005_round2.sql'));
  db.exec(sql('migrations/0006_round3.sql'));
  return d1(db);
}

const ID = (c) => 'UC' + c.repeat(22);
const V = (c) => c.repeat(11);
const hex = (n) => n.toString(16).padStart(32, '0');
const env = (over = {}) => ({ DB: fresh(), SALT: 'a-test-salt-of-24-chars!', ADMIN_TOKEN: 'admin-secret', ...over });
const auth = { authorization: 'Bearer admin-secret' };
const load = () => import('../pool/worker.mjs');
const call = async (e, method, path, body, headers = {}) => (await load()).default.fetch(new Request('https://pool.test' + path, {
  method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), e, {});
const get = async (e, path) => (await call(e, 'GET', path, undefined, auth)).json();
const send = (e, n, body) => call(e, 'POST', '/api/v1/report', { user: hex(n), category: 'violence_horror', vote: 1, ...body }, { 'cf-connecting-ip': '1.1.1.' + n });
const decide = (e, body) => call(e, 'POST', '/admin/decide', body, auth);
const rules = async (e) => get(e, '/list/rules-v1.json');
const count = (e, table) => e.DB.raw.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;

// The schema the live database was made with.
const V1 = `CREATE TABLE reports (user_hash TEXT NOT NULL, channel TEXT NOT NULL, category TEXT NOT NULL, vote INTEGER NOT NULL,
  ip_hash TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (user_hash, channel));
  CREATE INDEX reports_channel ON reports (channel);
  CREATE TABLE decisions (channel TEXT PRIMARY KEY, decision TEXT NOT NULL, category TEXT, ts INTEGER NOT NULL);
  CREATE TABLE rate (day TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, key));`;

test('a first-version database is carried over with its rows, and running the migration again changes nothing', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(V1);
  for (const [u, c] of [['u1', 'a'], ['u2', 'b'], ['u3', 'c']]) {
    db.prepare('INSERT INTO reports VALUES (?, ?, ?, 1, ?, 5)').run(u, ID(c), 'adult_themes', 'ip');
  }
  db.prepare("INSERT INTO decisions VALUES (?, 'approve', 'violence_horror', 7)").run(ID('a'));
  db.prepare("INSERT INTO decisions VALUES (?, 'reject', NULL, 8)").run(ID('b'));
  db.exec(sql('schema.sql'));
  db.exec(sql('migrations/0002_subjects.sql'));
  db.exec(sql('migrations/0004_review.sql'));
  db.exec(sql('migrations/0005_round2.sql'));
  db.exec(sql('migrations/0006_round3.sql'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM reports').get().n, 3, 'the running Worker keeps its tables');
  db.prepare('INSERT INTO reports VALUES (?, ?, ?, 1, ?, 9)').run('u4', ID('d'), 'adult_themes', 'ip');
  db.exec(sql('migrations/after/0003_drop_v1.sql'));
  const e = { DB: d1(db), ADMIN_TOKEN: 'admin-secret' };
  assert.equal(count(e, 'concerns'), 4);
  assert.equal(count(e, 'labels'), 2);
  assert.equal(count(e, 'audit'), 2);
  assert.deepEqual((await rules(e)).channels, { [ID('a')]: { action: 'block', categories: ['violence_horror'] } });
  assert.deepEqual((await get(e, '/admin/pending')).items.map((i) => [i.type, i.id]), [['channel', ID('c')], ['channel', ID('d')]], 'oldest first');
  await decide(e, { channel: ID('a'), decision: 'clear', reason: 'mistake' });
  db.exec(sql('schema.sql'));
  db.exec(sql('migrations/0002_subjects.sql'));
  db.exec(sql('migrations/after/0003_drop_v1.sql'));
  assert.equal(count(e, 'concerns'), 4);
  assert.equal(count(e, 'audit'), 3);
  assert.deepEqual((await rules(e)).channels, {}, 'a removed label does not come back');
  assert.equal(count(e, "sqlite_master WHERE name IN ('reports', 'decisions')"), 0);
  assert.equal(count(e, 'migrations'), 5);
  assert.throws(() => db.exec(sql('migrations/0004_review.sql')), /duplicate column/, 'the column migration runs once: pool-deploy records it');
});

test('reports may name a video alone, or a channel with a video as evidence; withdrawing names the same subject', async () => {
  const e = env();
  assert.equal((await send(e, 1, { video: V('v'), client: 'GuardianTube', version: '0.9.0' })).status, 200);
  assert.equal((await send(e, 1, { channel: ID('a'), video: V('w') })).status, 200);
  assert.equal((await send(e, 1, { channel: ID('a'), video: V('x') })).status, 200);
  assert.equal((await send(e, 2, { channel: ID('a'), video: V('x') })).status, 200);
  let items = (await get(e, '/admin/pending')).items;
  const channel = items.find((i) => i.type === 'channel'), video = items.find((i) => i.type === 'video');
  assert.deepEqual([channel.id, channel.up, channel.households, channel.evidence], [ID('a'), 2, 2, [V('x'), V('w')]]);
  assert.deepEqual(channel.categories, { violence_horror: 2 });
  assert.deepEqual([video.id, video.evidence], [V('v'), [V('v')]]);
  assert.equal(channel.title, undefined, 'no API key: IDs only');
  await send(e, 1, { channel: ID('a'), vote: 0, category: '' });
  await send(e, 1, { video: V('v'), vote: 0, category: '' });
  items = (await get(e, '/admin/pending')).items;
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].up, items[0].evidence], [1, [V('x')]]);
});

test('bad reports are refused', async () => {
  const e = env();
  for (const body of [{}, { video: 'short' }, { video: V('v') + 'x' }, { channel: 'UCshort', video: V('v') },
    { video: V('v'), client: 'x'.repeat(33) }, { video: V('v'), version: 'x'.repeat(17) }, { video: V('v'), client: 5 }, { video: V('v'), category: 'no' }]) {
    assert.equal((await send(e, 1, body)).status, 400, JSON.stringify(body));
  }
  assert.equal(count(e, 'concerns'), 0);
});

test('approval rules, the list, the audit log and tombstones', async () => {
  const e = env({ PUBLIC_BROWSE: '1' });
  const channel = { type: 'channel', id: ID('a'), decision: 'approve', category: 'adult_themes' };
  const many = Array.from({ length: 21 }, (_, i) => 'v' + String(i).padStart(10, '0'));
  for (const evidence of ['nope', [V('a'), 'nope'], [7], many]) assert.equal((await decide(e, { ...channel, evidence })).status, 400);
  assert.equal(count(e, 'audit'), 0);
  // The reviewer may block a whole channel with no evidence videos, or one; what is given is recorded.
  for (const [c, evidence, kept] of [['x', undefined, []], ['y', [], []], ['z', [V('a'), V('a')], [V('a')]]]) {
    assert.equal((await decide(e, { ...channel, id: ID(c), evidence })).status, 200);
    assert.deepEqual((await get(e, '/admin/labels')).items.find((i) => i.id === ID(c)).evidence, kept);
    assert.equal((await decide(e, { type: 'channel', id: ID(c), decision: 'clear', undo: true, reason: 'mistake' })).status, 200);
  }
  e.DB.raw.exec('DELETE FROM audit; DELETE FROM labels');
  assert.equal((await decide(e, { ...channel, evidence: [V('a'), V('b')], note: 'watched both' })).status, 200);
  assert.equal((await decide(e, { ...channel, reason: 'watched both' })).status, 400, 'a reason is a code; free text goes in note');
  assert.equal((await decide(e, { type: 'video', id: V('c'), decision: 'approve', category: 'violence_horror' })).status, 200);
  assert.equal((await decide(e, { type: 'video', id: ID('a'), decision: 'reject', reason: 'other' })).status, 400);
  const list = await rules(e);
  assert.deepEqual(list.channels, { [ID('a')]: { action: 'block', categories: ['adult_themes'] } });
  assert.deepEqual(list.videos, { [V('c')]: { action: 'block', categories: ['violence_horror'] } });
  const manifest = await get(e, '/list/manifest.json');
  assert.deepEqual([manifest.channels, manifest.videos], [1, 1]);
  const status = await get(e, '/api/v1/status');
  assert.deepEqual([status.ok, status.list, status.api, status.source], [true, { version: list.version, channels: 1, videos: 1 }, 'v1', null]);
  assert.deepEqual((await get(e, '/admin/labels')).items.find((i) => i.type === 'channel').evidence, [V('a'), V('b')]);

  assert.equal((await decide(e, { type: 'channel', id: ID('a'), decision: 'clear' })).status, 400, 'taking an entry off the list needs a reason');
  await decide(e, { type: 'channel', id: ID('a'), decision: 'clear', reason: 'mistake' });
  assert.deepEqual((await rules(e)).channels, {});
  let dump = await get(e, '/v1/dumps/labels.json');
  assert.deepEqual(dump.removed.map((r) => Object.keys(r).sort()), [['id', 'removed', 'type']]);
  assert.equal(dump.labels.length, 1);
  await decide(e, { type: 'video', id: V('c'), decision: 'reject', reason: 'not_unsuitable' });
  dump = await get(e, '/v1/dumps/labels.json');
  assert.equal(dump.removed.length, 2, 'rejecting a published label leaves a tombstone too');
  await decide(e, { type: 'video', id: V('c'), decision: 'clear' });
  assert.equal((await get(e, '/v1/dumps/labels.json')).removed.length, 2);
  assert.deepEqual((await get(e, '/admin/log')).items.map((i) => i.action), ['clear', 'reject', 'clear', 'approve', 'approve']);
});

test('a removed label is not republished by votes, and returns to the queue only on a newer report', async () => {
  const e = env({ AUTO_PUBLISH: '1', MIN_VOTES: '1', MIN_HOUSEHOLDS: '1' });
  await send(e, 1, { video: V('v') });
  assert.ok((await rules(e)).videos[V('v')]);
  await decide(e, { type: 'video', id: V('v'), decision: 'approve', category: 'violence_horror' });
  await decide(e, { type: 'video', id: V('v'), decision: 'clear', reason: 'mistake' });
  assert.deepEqual((await rules(e)).videos, {});
  e.DB.raw.prepare('UPDATE concerns SET ts = ts - 1000').run();
  assert.equal((await get(e, '/admin/pending')).items.length, 0);
  await new Promise((r) => setTimeout(r, 5));
  await send(e, 2, { video: V('v') });
  assert.equal((await get(e, '/admin/pending')).items[0].removed, true);
  assert.deepEqual((await rules(e)).videos, {});
});

test('disputes: only about listed entries, rate limited, and an upheld one takes the entry down', async () => {
  assert.equal((await call(env(), 'POST', '/api/v1/disputes', {})).status, 404, 'closed by default');
  assert.equal((await call(env(), 'GET', '/dispute')).status, 404);
  const e = env({ PUBLIC_DISPUTES: '1', DISPUTE_DAILY: '50' });
  const d = { type: 'video', id: V('c'), contact: 'a@example.org', grounds: '<script>alert(1)</script>' };
  const file = (body, headers) => call(e, 'POST', '/api/v1/disputes', body, headers);
  assert.equal((await file(d)).status, 404);
  await decide(e, { type: 'video', id: V('c'), decision: 'approve', category: 'violence_horror' });
  assert.equal((await file(d, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await file(d, { 'content-type': 'text/plain' })).status, 415);
  for (const bad of [{ type: 'x' }, { id: 'x' }, { contact: 5 }, { contact: 'x'.repeat(201) }, { grounds: 'x'.repeat(2001) }]) assert.equal((await file({ ...d, ...bad })).status, 400);
  const filed = await file(d, { origin: 'https://pool.test' });
  assert.equal(filed.status, 200);
  const { ref } = await filed.json();
  assert.match(ref, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(e.DB.raw.prepare('SELECT ref_hash FROM disputes').get().ref_hash.length, 64, 'only the hash of the code is kept');
  assert.equal(JSON.stringify(e.DB.raw.prepare('SELECT * FROM disputes').all()).includes(ref), false);
  const state = async (code) => { const r = await call(e, 'GET', '/api/v1/disputes/status?ref=' + code); return [r.status, await r.json()]; };
  assert.deepEqual(await state(ref), [200, { state: 'open', reason: null, reasonText: null, decided: null }]);
  assert.equal((await state('nope'))[0], 400);
  assert.equal((await state('AAAA-AAAA-AAAA'))[0], 404);
  assert.equal((await call(env(), 'GET', '/api/v1/disputes/status?ref=' + ref)).status, 404, 'closed with the switch');
  // Up to three open disputes per entry (other families may have their own grounds), not more.
  assert.deepEqual([(await file(d)).status, (await file(d)).status], [200, 200]);
  assert.deepEqual([(await file(d)).status, await (await file(d)).json()], [409, { error: 'already open' }]);
  e.DB.raw.prepare('DELETE FROM disputes WHERE n > 1').run();
  const items = (await get(e, '/admin/disputes')).items;
  assert.equal(items.length, 1);
  const settle = (body) => call(e, 'POST', '/admin/dispute', body, auth);
  assert.equal((await settle({ n: 1, outcome: 'maybe', reason: 'other' })).status, 400);
  assert.equal((await settle({ n: items[0].n, outcome: 'dismissed' })).status, 400, 'a reason code is needed');
  assert.equal((await settle({ n: items[0].n, outcome: 'dismissed', reason: 'evidence gone' })).status, 400);
  // A dismissed dispute says why the entry STAYS: never "Not unsuitable for children" (that is a reason to take it off).
  const no = await settle({ n: items[0].n, outcome: 'dismissed', reason: 'not_unsuitable', note: 'watched it again' });
  assert.deepEqual([no.status, (await no.json()).reasons], [400, ['meets_category', 'channel_pattern', 'not_an_appeal', 'other']]);
  assert.equal((await settle({ n: items[0].n, outcome: 'upheld', reason: 'meets_category' })).status, 400, 'nor the other way round');
  assert.equal((await settle({ n: items[0].n, outcome: 'dismissed', reason: 'meets_category', note: 'watched it again' })).status, 200);
  assert.ok((await rules(e)).videos[V('c')]);
  const told = (await state(ref))[1];
  assert.deepEqual([told.state, told.reason, told.reasonText, typeof told.decided], ['dismissed', 'meets_category', 'Fits the category it is listed under', 'string']);
  // A pause after a dismissal, but not an absolute one: one further dispute is taken (marked as a repeat for the
  // reviewers), and after that the answer says when the entry can be disputed again.
  assert.equal((await file(d)).status, 200, 'one more inside the 30 days');
  const again = (await get(e, '/admin/disputes')).items;
  assert.deepEqual(again.map((i) => [i.state, i.repeat === true]), [['open', true], ['dismissed', false]]);
  // An open repeat does not shut the others out (three open at most), and junk dismissed as "not an appeal" counts for nothing.
  assert.equal((await file(d)).status, 200);
  const junk = (await get(e, '/admin/disputes')).items[0].n;
  assert.equal((await settle({ n: junk, outcome: 'dismissed', reason: 'not_an_appeal' })).status, 200);
  assert.equal((await file(d)).status, 200, 'a junk dismissal does not start or lengthen the pause');
  assert.equal((await settle({ n: again[0].n, outcome: 'dismissed', reason: 'meets_category', note: 'watched it again' })).status, 200);
  const paused = await file(d), why = await paused.json();
  assert.deepEqual([paused.status, why.error, why.retryAfterDays, typeof why.reopens], [409, 'recently decided', 30, 'string']);
  e.DB.raw.prepare("DELETE FROM disputes WHERE state = 'open'").run();
  // Without a contact: accepted, and upheld takes the entry down.
  e.DB.raw.prepare('UPDATE disputes SET decided_ts = decided_ts - 31 * 86400000').run();
  const second = await (await file({ type: 'video', id: V('c'), grounds: 'It is my channel.' })).json();
  assert.equal(e.DB.raw.prepare("SELECT contact FROM disputes WHERE state = 'open'").get().contact, '');
  const open = (await get(e, '/admin/disputes')).items[0];
  assert.deepEqual([open.contact, open.listedBy, open.canSettle], [null, 'owner (token)', true]);
  assert.equal((await settle({ n: open.n, outcome: 'upheld', reason: 'mistake' })).status, 200);
  assert.deepEqual((await rules(e)).videos, {});
  assert.equal((await state(second.ref))[1].state, 'upheld');
  assert.equal((await settle({ n: open.n, outcome: 'upheld', reason: 'mistake' })).status, 404);
  assert.deepEqual((await get(e, '/admin/log')).items.map((i) => i.action), ['dispute upheld', 'dispute dismissed', 'dispute dismissed', 'dispute dismissed', 'approve']);
  // The network's daily limit refuses without writing anything.
  const e2 = env({ PUBLIC_DISPUTES: '1', DISPUTE_DAILY: '2' });
  const codes = [];
  // A try that is refused as not listed uses up none of the allowance; a dispute that is taken does.
  for (let i = 0; i < 5; i++) codes.push((await call(e2, 'POST', '/api/v1/disputes', d)).status);
  await decide(e2, { type: 'video', id: V('c'), decision: 'approve', category: 'violence_horror' });
  for (let i = 0; i < 3; i++) codes.push((await call(e2, 'POST', '/api/v1/disputes', d)).status);
  assert.deepEqual(codes, [404, 404, 404, 404, 404, 200, 200, 429]);
});

test('every admin route needs the token', async () => {
  const e = env();
  const routes = [['GET', '/admin/pending'], ['GET', '/admin/labels'], ['GET', '/admin/disputes'], ['GET', '/admin/log'], ['GET', '/admin/rejected'],
    ['POST', '/admin/decide'], ['POST', '/admin/dispute'], ['POST', '/admin/resolve'], ['GET', '/admin/anything']];
  for (const [method, path] of routes) {
    for (const headers of [{}, { authorization: 'Bearer wrong' }, { authorization: 'Bearer ' }]) {
      const res = await call(e, method, path, method === 'POST' ? {} : undefined, headers);
      assert.equal(res.status, 401, method + ' ' + path);
      assert.equal((await call({ ...e, ADMIN_TOKEN: '' }, method, path, method === 'POST' ? {} : undefined, headers)).status, 401);
    }
  }
});

const PAGES = ['/', '/how-it-works', '/parents', '/faq', '/stats', '/install', '/guidelines', '/api-docs', '/privacy', '/dispute', '/moderate'];

test('every page is served, names no other service, links nothing off-site, and admin data needs the token', async () => {
  const e = env({ PUBLIC_DISPUTES: '1', PUBLIC_BROWSE: '1' });
  for (const path of [...PAGES, '/browse', '/assets/style.css', '/assets/moderate.js', '/assets/dispute.js', '/assets/site.js']) {
    const res = await call(e, 'GET', path), body = await res.text();
    assert.equal(res.status, 200, path);
    assert.doesNotMatch(body, /sponsorblock/i, path);
    if (!path.endsWith('.js')) assert.doesNotMatch(body, /https?:\/\/(?!pool\.test)|@import|url\(/i, path); // the reviewer script's YouTube links are for people to follow
  }
  for (const path of ['/admin/pending', '/admin/labels', '/admin/rejected', '/admin/log', '/admin/disputes']) {
    assert.equal((await call(e, 'GET', path)).status, 401, path);
    assert.equal((await call(e, 'GET', path, undefined, { authorization: 'Bearer wrong' })).status, 401, path);
  }
  const stats = await (await call(e, 'GET', '/stats')).text();
  assert.match(stats, /blocked channels/);
  assert.doesNotMatch(stats, /UC[0-9A-Za-z_-]{22}/);
});

test('public pages carry strict headers, no external assets; browse and dump are off by default', async () => {
  const e = env({ PUBLIC_DISPUTES: '1' });
  for (const path of PAGES) {
    const res = await call(e, 'GET', path), body = await res.text();
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'; script-src 'self'/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.doesNotMatch(body, /<(iframe|video)\b|<img\b(?![^>]*src="\/assets\/tv-)|(src|href)="(https?:)?\/\/(?!pool\.test\/|creativecommons\.org\/|report\.iwf\.org\.uk\/|www\.ceop\.police\.uk\/)|<script>| style=/);
    assert.doesNotMatch(body, /sponsorblock/i);
    assert.doesNotMatch(body, /href="\/browse"/);
  }
  assert.match(await (await call(e, 'GET', '/privacy')).text(), /What is still missing from this notice/);
  for (const path of ['/browse', '/v1/dumps/labels.json']) assert.equal((await call(e, 'GET', path)).status, 404);
  assert.equal((await call({ ...e, PUBLIC_BROWSE: '0' }, 'GET', '/browse')).status, 404);
  for (const path of ['/assets/style.css', '/assets/dispute.js', '/assets/moderate.js']) assert.equal((await call(e, 'GET', path)).status, 200);
});

test('the served scripts parse, never write HTML, and keep no token or password in the browser', async () => {
  const e = env();
  for (const path of ['/assets/dispute.js', '/assets/moderate.js', '/assets/site.js']) {
    const code = await (await call(e, 'GET', path)).text();
    new vm.Script(code);
    assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|\.style\b/);
    // Only the reviewer page's page-size choice may touch storage: no token, password or session in it.
    assert.doesNotMatch(code.replace(/localStorage\.(get|set)Item\('gsb-(pagesize|welcome)'/g, ''), /localStorage|sessionStorage/);
  }
});

test('whatever is in the database is escaped on the browse page, and nothing private is in the dump', async () => {
  const e = env({ PUBLIC_BROWSE: '1' });
  const evil = '"><script>alert(1)</script>';
  e.DB.raw.prepare("INSERT INTO labels (type, id, state, category, evidence, reason, ts) VALUES ('video', ?, 'published', ?, ?, 'private note', 5)")
    .run(evil, evil, JSON.stringify([evil]));
  const page = await (await call(e, 'GET', '/browse')).text();
  assert.doesNotMatch(page, /<script>alert/);
  assert.match(page, /&lt;script&gt;alert/);
  const dump = await (await call(e, 'GET', '/v1/dumps/labels.json')).text();
  assert.doesNotMatch(dump, /private note|hash|contact/);
});

test('the guidelines use the wording of data/categories.json', async () => {
  const { DEFINITIONS } = await import('../pool/pages.mjs');
  assert.deepEqual(DEFINITIONS, require('../data/categories.json').categories);
});

test('titles come from the YouTube API when the key is set, and are cached', async (t) => {
  const e = env({ YOUTUBE_API_KEY: 'test-key' });
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    asked.push(url);
    assert.ok(!url.includes('test-key') && init.headers['x-goog-api-key'] === 'test-key');
    const ids = new URL(url).searchParams.get('id').split(',');
    return new Response(JSON.stringify({ items: ids.map((id) => ({ id, snippet: { title: 'Title ' + id[0] + id[2] } })) }));
  });
  await send(e, 1, { channel: ID('a'), video: V('w') });
  for (let i = 0; i < 2; i++) {
    const item = (await get(e, '/admin/pending')).items[0];
    assert.equal(item.title, 'Title Ua');
    assert.deepEqual(item.evidenceTitles, { [V('w')]: 'Title ww' });
  }
  assert.equal(asked.length, 2, 'one for channels, one for videos, then the cache');
});

test('the daily run deletes old counters and year-old reports only', async () => {
  const e = env();
  await send(e, 1, { channel: ID('a'), video: V('w') });
  await send(e, 2, { channel: ID('b'), video: V('x') });
  const old = Date.now() - 366 * 86400000;
  for (const table of ['concerns', 'concern_videos']) e.DB.raw.prepare('UPDATE ' + table + ' SET ts = ? WHERE ' + (table === 'concerns' ? 'id' : 'channel') + ' = ?').run(old, ID('a'));
  e.DB.raw.prepare("INSERT INTO rate VALUES ('2000-01-01', 'u:x', 1)").run();
  const before = count(e, 'rate');
  let waited;
  await (await load()).default.scheduled({}, e, { waitUntil: (p) => { waited = p; } });
  await waited;
  assert.equal(count(e, 'concerns'), 1);
  assert.equal(count(e, 'concern_videos'), 1);
  assert.equal(count(e, 'rate'), before - 1);
});

test('undo puts a decision back in the queue; a published one still leaves its tombstone', async () => {
  const e = env({ PUBLIC_BROWSE: '1' });
  const ids = async () => (await get(e, '/admin/pending')).items.map((i) => [i.id, i.removed]);
  await send(e, 1, { video: V('v') });
  for (const decision of ['approve', 'reject']) {
    await decide(e, { type: 'video', id: V('v'), decision, category: 'violence_horror', reason: 'other' });
    assert.deepEqual(await ids(), []);
    await decide(e, { type: 'video', id: V('v'), decision: 'clear', undo: true, reason: 'mistake' });
    assert.deepEqual(await ids(), [[V('v'), false]], decision);
    assert.deepEqual((await rules(e)).videos, {});
  }
  assert.deepEqual((await get(e, '/v1/dumps/labels.json')).removed.map((r) => r.id), [V('v')]);
  assert.equal((await get(e, '/admin/log')).items[0].reason, 'mistake');
  // Nothing to review about a label that was never reported.
  await decide(e, { type: 'video', id: V('n'), decision: 'approve', category: 'violence_horror' });
  await decide(e, { type: 'video', id: V('n'), decision: 'clear', undo: true, reason: 'mistake' });
  assert.equal((await get(e, '/admin/pending')).total, 1);
});

test('rejected entries are listed with their reason, and pending videos say their channel', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => new Response(JSON.stringify({ items: new URL(url).searchParams.get('id').split(',')
    .map((id) => ({ id, snippet: { title: 'T', channelId: ID('a'), channelTitle: 'Chan' } })) })));
  const e = env({ YOUTUBE_API_KEY: 'test-key' });
  await send(e, 1, { video: V('v') });
  await send(e, 2, { video: V('w') });
  await decide(e, { type: 'video', id: V('w'), decision: 'reject', reason: 'not_unsuitable', note: 'Fine for children' });
  const [r] = (await get(e, '/admin/rejected')).items;
  assert.deepEqual([r.id, r.reason, r.note, r.by, r.category, r.up], [V('w'), 'not_unsuitable', 'Fine for children', 'owner (token)', 'violence_horror', 1]);
  let [item] = (await get(e, '/admin/pending')).items;
  assert.deepEqual([item.channelId, item.channelTitle, item.channelListed], [ID('a'), 'Chan', undefined]);
  assert.ok(item.ts > 0);
  await decide(e, { type: 'channel', id: ID('a'), decision: 'approve', category: 'violence_horror', evidence: [V('v'), V('w')] });
  [item] = (await get(e, '/admin/pending')).items;
  assert.equal(item.channelListed, true);
});

test('readable category names are shown, under unchanged ids', async () => {
  const e = env();
  const guidelines = await (await call(e, 'GET', '/guidelines')).text();
  assert.match(guidelines, /Low-quality AI videos<\/strong> <code>low_quality_synthetic/);
  for (const path of ['/', '/guidelines', '/moderate', '/assets/moderate.js']) {
    assert.doesNotMatch(await (await call(e, 'GET', path)).text(), /slop/i);
  }
});

test('the reviewer page says Block and Don\'t block, never Approve or Reject, and the guidelines match the channel rule', async () => {
  const e = env();
  const page = await (await call(e, 'GET', '/moderate')).text(), code = await (await call(e, 'GET', '/assets/moderate.js')).text();
  for (const body of [page, code]) assert.doesNotMatch(body, /Approv|Reject|Publish/);
  assert.match(code, /BLOCK = 'Block'/);
  assert.match(code, /"Don't block"/);
  assert.match(code, /'approve'/);
  assert.match(page, /<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"/);
  assert.match(page, /Hidden by word/);
  const guidelines = await (await call(e, 'GET', '/guidelines')).text();
  assert.match(guidelines, /whole channel on their own judgement/);
  assert.doesNotMatch(guidelines, /at least two/);
});

// --- Add links: the reviewer fills the list from YouTube addresses, without waiting for reports ---
const resolve = async (e, text) => (await call(e, 'POST', '/admin/resolve', { text }, auth)).json();
// A stand-in for the YouTube Data API: titles by ID, channels by handle. Anything else fails the test.
function youtube(t, known = {}) {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    asked.push(url);
    assert.ok(url.startsWith('https://www.googleapis.com/youtube/v3/'), 'only the YouTube API is ever fetched: ' + url);
    assert.ok(!url.includes('test-key') && init.headers['x-goog-api-key'] === 'test-key');
    const u = new URL(url), handle = u.searchParams.get('forHandle');
    if (handle) return new Response(JSON.stringify({ items: known[handle] ? [{ id: known[handle], snippet: { title: 'Channel of ' + handle } }] : [] }));
    const ids = u.searchParams.get('id').split(',').filter((id) => !known.gone || !known.gone.includes(id));
    return new Response(JSON.stringify({ items: ids.map((id) => ({ id, snippet: u.pathname.endsWith('/videos')
      ? { title: 'Video ' + id[0], channelId: ID('c'), channelTitle: 'Channel C' } : { title: 'Channel ' + id[2] } })) }));
  });
  return asked;
}

test('pasted entries are read as IDs from YouTube addresses only', async () => {
  const { parseLink } = await import('../pool/links.mjs');
  const v = { type: 'video', id: V('v') }, c = { type: 'channel', id: ID('a') }, h = { type: 'handle', id: '@some.one' };
  for (const [text, want] of [
    [V('v'), v], [ID('a'), c], ['@Some.One', h],
    ['https://www.youtube.com/watch?v=' + V('v') + '&list=PL123&t=4s', v], ['youtube.com/watch?feature=share&v=' + V('v'), v],
    ['https://youtu.be/' + V('v') + '?si=abc', v], ['https://m.youtube.com/shorts/' + V('v'), v], ['https://www.youtube.com/live/' + V('v'), v],
    ['https://www.youtube-nocookie.com/embed/' + V('v'), v], ['https://music.youtube.com/watch?v=' + V('v'), v],
    ['https://www.youtube.com/channel/' + ID('a') + '/videos', c], ['HTTPS://WWW.YOUTUBE.COM/channel/' + ID('a'), c],
    ['https://www.youtube.com/@Some.One/shorts', h], ['youtube.com/@some.one', h]
  ]) assert.deepEqual(parseLink(text), want, text);
  for (const text of ['https://evil.example/watch?v=' + V('v'), 'https://youtube.com.evil.example/watch?v=' + V('v'), 'https://evil.example/?u=youtube.com/watch?v=' + V('v'),
    'https://youtube.com@evil.example/watch?v=' + V('v'), 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://youtube.com/watch?v=' + V('v'),
    'https://www.youtube.com/watch?v=short', 'https://www.youtube.com/channel/nope', 'https://www.youtube.com/c/SomeName', 'https://www.youtube.com/user/SomeName',
    'https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/', 'hello', '@x', 'UC' + 'a'.repeat(23), 'http://169.254.169.254/latest']) {
    const got = parseLink(text);
    assert.ok(got.why && !got.type, text);
  }
});

test('a pasted list is resolved to titles and how each entry stands, and decides nothing', async (t) => {
  const e = env({ YOUTUBE_API_KEY: 'test-key' });
  const asked = youtube(t, { '@kids': ID('k'), gone: [V('g')] });
  await decide(e, { type: 'video', id: V('b'), decision: 'approve', category: 'adult_themes' });
  await decide(e, { type: 'video', id: V('r'), decision: 'reject', reason: 'not_unsuitable' });
  await decide(e, { type: 'channel', id: ID('c'), decision: 'approve', category: 'violence_horror' });
  await send(e, 1, { video: V('n') });
  const before = [count(e, 'labels'), count(e, 'audit')];
  const out = await resolve(e, ['https://youtu.be/' + V('n'), V('n'), 'https://www.youtube.com/shorts/' + V('b'), V('r'), V('g'),
    'https://www.youtube.com/@Kids', ID('k'), ID('z'), 'https://evil.example/watch?v=' + V('x'), '@nobody', 'what'].join('\n'));
  assert.deepEqual([out.key, out.max, out.over, out.duplicates], [true, 100, 0, 2]);
  assert.deepEqual(out.items.map((i) => [i.type, i.id, i.state, i.found]), [['video', V('n'), 'new', true], ['video', V('b'), 'blocked', true],
    ['video', V('r'), 'rejected', true], ['video', V('g'), 'new', false], ['channel', ID('k'), 'new', true], ['channel', ID('z'), 'new', true]]);
  const [fresh, blocked, , , handle] = out.items;
  assert.deepEqual([fresh.title, fresh.channelId, fresh.channelTitle, fresh.channelListed, fresh.reports], ['Video n', ID('c'), 'Channel C', true, 1]);
  assert.equal(blocked.category, 'adult_themes');
  assert.deepEqual([handle.title, handle.handle], ['Channel of @kids', '@kids']);
  assert.deepEqual(out.unknown.map((u) => u.input), ['https://evil.example/watch?v=' + V('x'), '@nobody', 'what']);
  assert.match(out.unknown[1].why, /no channel with that handle/);
  assert.deepEqual([count(e, 'labels'), count(e, 'audit')], before, 'looking up decides nothing');
  const first = asked.length;
  await resolve(e, 'https://www.youtube.com/@KIDS\n' + V('n'));
  assert.equal(asked.length, first, 'handles and titles are cached');
  assert.ok(asked.every((u) => !u.includes('evil')));
});

test('a check takes a capped batch, and only so many new handles', async (t) => {
  const e = env({ YOUTUBE_API_KEY: 'test-key' });
  const asked = youtube(t);
  const { MAX_LINKS, MAX_HANDLES } = await import('../pool/links.mjs');
  const many = Array.from({ length: MAX_LINKS + 7 }, (_, i) => 'v' + String(i).padStart(10, '0'));
  const out = await resolve(e, many.join('\n'));
  assert.deepEqual([out.items.length, out.over], [MAX_LINKS, 7]);
  assert.equal(asked.length, 2, 'videos in fifties: two requests for a full batch');
  asked.length = 0;
  const handles = await resolve(e, Array.from({ length: MAX_HANDLES + 5 }, (_, i) => '@handle' + i).join(' '));
  assert.equal(asked.length, MAX_HANDLES);
  assert.equal(handles.unknown.filter((u) => /Not looked up yet/.test(u.why)).length, 5);
  assert.ok(asked.length + 6 <= 50, 'within a free Worker\'s subrequest limit');
  assert.equal((await call(e, 'POST', '/admin/resolve', { text: 'x'.repeat(40001) }, auth)).status, 413);
  assert.equal((await call(e, 'POST', '/admin/resolve', { text: 5 }, auth)).status, 400);
  assert.equal((await call(e, 'POST', '/admin/resolve', {}, auth)).status, 400);
});

test('without the YouTube key a check still gives IDs to block, says so, and fetches nothing', async (t) => {
  const e = env();
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('nothing may be fetched'); });
  const out = await resolve(e, V('v') + '\nhttps://www.youtube.com/channel/' + ID('a') + '\n@kids');
  assert.equal(out.key, false);
  assert.deepEqual(out.items.map((i) => [i.type, i.id, i.state, i.found, i.title]), [['video', V('v'), 'new', null, undefined], ['channel', ID('a'), 'new', null, undefined]]);
  assert.match(out.unknown[0].why, /without the YouTube key/);
});

test('when YouTube fails, a check still answers', async (t) => {
  const e = env({ YOUTUBE_API_KEY: 'test-key' });
  t.mock.method(globalThis, 'fetch', async () => new Response('quota', { status: 403 }));
  const out = await resolve(e, V('v') + ' @kids');
  assert.deepEqual(out.items.map((i) => [i.id, i.found]), [[V('v'), null]]);
  assert.match(out.unknown[0].why, /could not be asked/);
});

test('an entry added with no reports is blocked, shows its title on the Blocked list, and undo takes it off again', async (t) => {
  const e = env({ YOUTUBE_API_KEY: 'test-key' });
  youtube(t);
  assert.equal((await resolve(e, V('v') + ' ' + ID('a'))).items.length, 2);
  const first = await (await decide(e, { type: 'video', id: V('v'), decision: 'approve', category: 'adult_themes', reason: null })).json();
  assert.deepEqual(first, { ok: true, before: null, audit: 1 });
  assert.equal((await decide(e, { type: 'channel', id: ID('a'), decision: 'approve', category: 'violence_horror', evidence: [V('w')] })).status, 200);
  assert.deepEqual(await rules(e).then((r) => [r.videos, r.channels]), [{ [V('v')]: { action: 'block', categories: ['adult_themes'] } },
    { [ID('a')]: { action: 'block', categories: ['violence_horror'] } }]);
  const listed = (await get(e, '/admin/labels')).items;
  assert.deepEqual(listed.map((i) => [i.type, i.title, i.up, i.auto]).sort(), [['channel', 'Channel a', 0, false], ['video', 'Video v', 0, false]]);
  assert.deepEqual(listed.find((i) => i.type === 'video').channelTitle, 'Channel C');
  assert.deepEqual(listed.find((i) => i.type === 'channel').evidenceTitles, { [V('w')]: 'Video w' });
  assert.equal((await get(e, '/admin/pending')).items.length, 0);
  for (const s of [{ type: 'video', id: V('v') }, { type: 'channel', id: ID('a') }]) await decide(e, { ...s, decision: 'clear', undo: true, reason: 'mistake' });
  assert.deepEqual(await rules(e).then((r) => [r.videos, r.channels]), [{}, {}]);
  assert.deepEqual([(await get(e, '/admin/labels')).items.length, (await get(e, '/admin/pending')).items.length], [0, 0], 'never reported, so not in To review either');
});

test('undo of a decision puts the earlier decision back, from the state the SERVER kept with the audit row', async () => {
  const e = env();
  const s = { type: 'video', id: V('v') }, label = () => ({ ...e.DB.raw.prepare('SELECT state, category, evidence, reason, note, decided_by, ts, removed_ts FROM labels WHERE id = ?').get(V('v')) });
  const undo = (n, extra = {}) => decide(e, { decision: 'restore', audit: n, ...extra });
  // Not blocked before, then blocked from pasted links, then undone.
  await decide(e, { ...s, decision: 'reject', reason: 'not_unsuitable', note: 'fine for children' });
  const was = label();
  const out = await (await decide(e, { ...s, decision: 'approve', category: 'adult_themes' })).json();
  assert.deepEqual(out.before, { state: 'rejected', category: null, evidence: [], reason: 'not_unsuitable', note: 'fine for children', by: 'owner (token)', ts: was.ts, removed_ts: null });
  assert.equal(out.audit, 2);
  assert.equal(JSON.parse(e.DB.raw.prepare('SELECT "before" FROM audit WHERE n = 2').get().before).state, 'rejected', 'the before-state is in the audit row');
  assert.equal(Object.keys((await rules(e)).videos).length, 1);
  // A label sent by the browser is refused, whatever it says.
  for (const to of [out.before, null, { state: 'published', category: 'adult_themes', ts: 1000, evidence: [V('v')] }]) {
    assert.equal((await decide(e, { ...s, decision: 'restore', to })).status, 400, 'a client-supplied label is not accepted');
    assert.equal((await decide(e, { ...s, decision: 'restore', audit: out.audit, to })).status, 400);
  }
  for (const audit of [undefined, 'x', 0, -1, 1.5]) assert.equal((await undo(audit)).status, 400);
  assert.equal((await undo(999)).status, 404);
  assert.equal((await undo(out.audit, { type: 'video', id: V('w') })).status, 400, 'the row is about another entry');
  assert.equal(count(e, 'audit'), 2, 'a refused restore writes nothing');
  assert.equal((await undo(out.audit)).status, 200);
  assert.deepEqual(label(), was);
  assert.deepEqual((await rules(e)).videos, {});
  assert.deepEqual((await get(e, '/admin/rejected')).items.map((i) => [i.id, i.reason]), [[V('v'), 'not_unsuitable']]);
  assert.deepEqual((await get(e, '/admin/log')).items.map((i) => [i.action, i.category, i.reason, i.undoable]),
    [['restore', null, 'rejected', true], ['approve', 'adult_themes', null, true], ['reject', null, 'not_unsuitable', true]]);
  // Blocked in one category, moved to another, undone: blocked as before, and logged as a listing, not as a plain undo.
  await decide(e, { ...s, decision: 'approve', category: 'violence_horror', note: 'watched' });
  const listed = label();
  const moved = await (await decide(e, { ...s, decision: 'approve', category: 'adult_themes', reason: 'wrong_category' })).json();
  const back = await (await undo(moved.audit)).json();
  assert.equal(back.state, 'published');
  assert.deepEqual(label(), listed);
  assert.deepEqual((await rules(e)).videos, { [V('v')]: { action: 'block', categories: ['violence_horror'] } });
  const top = (await get(e, '/admin/log')).items[0];
  assert.deepEqual([top.action, top.category, top.reason, top.note], ['relist', 'violence_horror', 'published', 'undo of entry ' + moved.audit]);
  // Unblocked (a tombstone), blocked again, undone: the tombstone and its date are back, so votes cannot republish it.
  await decide(e, { ...s, decision: 'clear', reason: 'mistake' });
  const gone = label();
  assert.equal(gone.state, 'removed');
  const again = await (await decide(e, { ...s, decision: 'approve', category: 'adult_themes' })).json();
  await undo(again.audit);
  assert.deepEqual(label(), gone);
  // No earlier label: undoing the first decision forgets the label. The owner may restore any row, also an old one.
  assert.equal((await undo(1)).status, 200);
  assert.equal(count(e, 'labels'), 0);
  // A row that carries no before-state (a skip, an account change, one from before this version) cannot be restored.
  e.DB.raw.prepare("INSERT INTO audit (ts, actor, action, type, id) VALUES (1, 'owner', 'approve', 'video', ?)").run(V('v'));
  assert.equal((await undo(count(e, 'audit'))).status, 404);
});

test('two reviewers cannot silently overwrite each other: expect says what the page saw', async () => {
  const e = env();
  const s = { type: 'video', id: V('v') };
  assert.equal((await decide(e, { ...s, decision: 'approve', category: 'adult_themes', expect: null })).status, 200);
  const ts = e.DB.raw.prepare('SELECT ts FROM labels').get().ts;
  const late = await decide(e, { ...s, decision: 'reject', reason: 'other', expect: null });
  assert.deepEqual([late.status, await late.json()], [409, { error: 'already decided', by: 'owner (token)', state: 'published' }]);
  assert.equal((await decide(e, { ...s, decision: 'reject', reason: 'other', expect: 'x' })).status, 400);
  assert.equal((await decide(e, { ...s, decision: 'reject', reason: 'other', expect: ts })).status, 200);
  assert.equal(count(e, 'audit'), 2);
});

test('a "Don\'t block" is not for ever: five NEW households bring it back, marked as seen before', async () => {
  const e = env();
  await send(e, 1, { video: V('v') });
  await decide(e, { type: 'video', id: V('v'), decision: 'reject', reason: 'not_unsuitable' });
  e.DB.raw.prepare('UPDATE labels SET ts = ts - 1000').run();
  e.DB.raw.prepare('UPDATE concerns SET ts = ts - 2000, first_ts = first_ts - 2000').run();
  await send(e, 1, { video: V('v') });   // the same install again is not a new household
  for (let n = 2; n <= 5; n++) await send(e, n, { video: V('v') });
  assert.equal((await get(e, '/admin/pending')).total, 0, 'four new households are not enough');
  await send(e, 6, { video: V('v') });
  const [item] = (await get(e, '/admin/pending')).items;
  assert.deepEqual([item.id, item.previously, item.newHouseholds, typeof item.labelTs], [V('v'), 'rejected', 5, 'number']);
  await decide(e, { type: 'video', id: V('v'), decision: 'reject', reason: 'not_unsuitable' });
  assert.equal((await get(e, '/admin/pending')).total, 0, 'decided again: it waits for five more');
});

test('the reviewer page offers Add links, pages 20 at a time, and its undo asks for the earlier decision back', async () => {
  const e = env();
  const page = await (await call(e, 'GET', '/moderate')).text(), code = await (await call(e, 'GET', '/assets/moderate.js')).text();
  assert.match(page, /<button type="button" id="add"[^>]*>.*Add links<\/span><\/button>/);
  assert.match(page, /id="prev"/);
  assert.match(code, /var MAX_LINKS = 100;/);
  assert.match(code, /PAGE = 20/);
  assert.match(code, /api\('\/admin\/resolve', \{ text: box\.value \}\)/);
  assert.match(code, /decision: 'restore'/);
  assert.doesNotMatch(code, /fetch\((?!path, init\)|'\/admin\/(session|login|forgot)')/, 'the page only ever calls its own service');
  assert.match(code, /referrerpolicy/);
});

const backups = () => { const db = new DatabaseSync(':memory:'); db.exec(sql('backups-schema.sql')); db.exec(sql('backups-schema.sql')); return d1(db); };
const BID = 'ab'.repeat(32), BLOB = Buffer.from('not readable by the service').toString('base64');
const bk = (e, route, body, headers = {}) => call(e, 'POST', '/api/v1/backup' + route, body, { 'cf-connecting-ip': '8.8.8.8', ...headers });

test('a backup is saved, replaced, read back and deleted, apart from the main database', async () => {
  const e = env({ BACKUPS: backups() });
  assert.equal((await bk(e, '/get', { id: BID })).status, 404);
  assert.deepEqual(await (await bk(e, '', { id: BID, data: BLOB })).json(), { ok: true });
  assert.equal((await bk(e, '', { id: BID, data: 'QUJD' })).status, 200);
  const res = await bk(e, '/get', { id: BID }, { origin: 'https://www.youtube.com' });
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const got = await res.json();
  assert.deepEqual([got.ok, got.data, typeof got.updated], [true, 'QUJD', 'number']);
  const stored = JSON.stringify([e.BACKUPS.raw.prepare('SELECT * FROM backups').all(), e.BACKUPS.raw.prepare('SELECT * FROM rate').all()]);
  assert.ok(!stored.includes(BID) && !stored.includes('8.8.8.8'), 'neither the id nor the address is kept as sent');
  assert.equal(count(e, 'rate'), 0, 'nothing written to the block list database');
  assert.deepEqual(await (await bk(e, '/delete', { id: BID })).json(), { ok: true });
  assert.equal((await bk(e, '/get', { id: BID })).status, 404);
  assert.equal(count({ DB: e.BACKUPS }, 'backups'), 0);
});

test('bad or oversized backups and other websites are refused', async () => {
  const e = env({ BACKUPS: backups() });
  for (const id of [undefined, 'ab', BID.toUpperCase(), BID + 'a', 7]) {
    for (const route of ['', '/get', '/delete']) assert.equal((await bk(e, route, { id, data: BLOB })).status, 400, route + ' ' + id);
  }
  for (const data of [undefined, '', 7, 'plain text {}']) assert.equal((await bk(e, '', { id: BID, data })).status, 400, String(data));
  assert.equal((await bk(e, '', { id: BID, data: 'A'.repeat(28000) })).status, 200);
  for (const n of [28001, 40000]) assert.equal((await bk(e, '', { id: BID, data: 'A'.repeat(n) })).status, 413);
  assert.equal((await bk(e, '', { id: BID, data: BLOB }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await bk(e, '', { id: BID, data: BLOB }, { 'content-type': 'text/plain' })).status, 415);
  const pre = await call(e, 'OPTIONS', '/api/v1/backup/get');
  assert.equal(pre.status, 204);
});

test('backup saves, reads and deletes are each limited per network per day, and the counters are pruned', async () => {
  const e = env({ BACKUPS: backups(), BACKUP_WRITE_DAILY: '2', BACKUP_READ_DAILY: '2', BACKUP_DELETE_DAILY: '1' });
  const codes = async (route, n, ip = '8.8.8.8') => {
    const out = [];
    for (let i = 0; i < n; i++) out.push((await bk(e, route, { id: BID, data: BLOB }, { 'cf-connecting-ip': ip })).status);
    return out;
  };
  assert.deepEqual(await codes('', 3), [200, 200, 429]);
  assert.deepEqual(await codes('/get', 3), [200, 200, 429]);
  assert.deepEqual(await codes('/delete', 2), [200, 429]);
  assert.deepEqual(await codes('', 1, '9.9.9.9'), [200]);
  const { prune } = await load();
  await prune(e, Date.now() + 3 * 86400000);
  assert.equal(count({ DB: e.BACKUPS }, 'rate'), 0);
  assert.equal(count({ DB: e.BACKUPS }, 'backups'), 1, 'backups are not expired');
});

test('the public pages say what a backup is', async () => {
  const e = env();
  const privacy = await (await call(e, 'GET', '/privacy')).text();
  assert.match(privacy, /encrypts the backup/);
  assert.match(privacy, /cannot read the backup/);
  assert.match(privacy, /Delete backup/);
  assert.match(await (await call(e, 'GET', '/api-docs')).text(), /\/api\/v1\/backup\/delete/);
});

test('pool-deploy creates the backups database once, finds it if it is already there, and applies its schema', (t) => {
  const path = require('node:path'), { execFileSync } = require('node:child_process');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pool-deploy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(root + '/tools'); fs.mkdirSync(root + '/bin'); fs.mkdirSync(root + '/home');
  fs.copyFileSync(__dirname + '/../tools/pool-deploy', root + '/tools/pool-deploy');
  fs.cpSync(__dirname + '/../pool', root + '/pool', { recursive: true });
  const toml = root + '/pool/wrangler.toml';
  // The example file, not pool/wrangler.toml: that one is git-ignored and absent from a fresh clone.
  const fresh = fs.readFileSync(__dirname + '/../pool/wrangler.example.toml', 'utf8').replace('"REPLACE_AT_DEPLOY"', '"00000000-0000-0000-0000-000000000000"');
  fs.writeFileSync(root + '/home/cf', 'fake', { mode: 0o600 });
  const uuid = '11111111-2222-3333-4444-555555555555';
  fs.writeFileSync(root + '/bin/npx', `#!/usr/bin/env bash
shift 2
echo "$*" >> "${root}/calls"
case "$*" in
  "d1 create "*) [ -f "${root}/exists" ] && { echo "already exists"; exit 1; }; touch "${root}/exists"; echo 'database_id = "${uuid}"' ;;
  "d1 export "*) touch "\${@: -1}" ;;
  "d1 list --json") echo '[{"name":"yt-guardian-backups","uuid":"${uuid}"}]' ;;
  *"PRAGMA table_info"*) [ -f "${root}/nocols" ] && { echo '[]'; exit 0; }; node --no-warnings "${root}/cols.js" "$*" ;;
  *--json*) echo '[{"results":[{"name":"0002_subjects"},{"name":"0003_drop_v1"}]}]' ;;
  deploy) echo https://x.example.workers.dev ;;
  "secret put "*) cat >/dev/null ;;
esac
`, { mode: 0o755 });
  // The live-column read: answered from a database built the way a fully migrated live one would be.
  fs.writeFileSync(root + '/cols.js', `const fs = require('fs'), { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:'); const dir = ${JSON.stringify(root + '/pool/')};
db.exec(fs.readFileSync(dir + 'schema.sql', 'utf8'));
for (const d of ['migrations', 'migrations/after']) for (const f of fs.readdirSync(dir + d).filter((n) => n.endsWith('.sql')).sort()) { try { db.exec(fs.readFileSync(dir + d + '/' + f, 'utf8')); } catch (e) {} }
const names = []; process.argv[2].replace(/PRAGMA table_info\\(([a-z0-9_]+)\\)/g, (m, n) => { names.push(n); return m; });
console.log(JSON.stringify(names.map((n) => ({ results: db.prepare('PRAGMA table_info(' + n + ')').all() }))));
`);
  // stderr goes to a file: the script tees to /dev/stderr, which cannot be opened when it is Node's socket.
  const log = fs.openSync(root + '/log', 'a');
  t.after(() => fs.closeSync(log));
  const run = () => execFileSync('bash', [root + '/tools/pool-deploy'], { stdio: ['ignore', 'pipe', log],
    env: { PATH: root + '/bin:' + process.env.PATH, HOME: root + '/home', CF_TOKEN_FILE: root + '/home/cf' } });
  const creates = () => fs.readFileSync(root + '/calls', 'utf8').split('\n').filter((l) => l.startsWith('d1 create ')).length;
  const recorded = () => assert.match(fs.readFileSync(toml, 'utf8'), new RegExp('yt-guardian-backups"\\ndatabase_id = "' + uuid));
  fs.writeFileSync(toml, fresh);
  run(); recorded();
  run(); recorded();
  assert.equal(creates(), 1, 'a second run creates nothing');
  fs.writeFileSync(toml, fresh);   // the id was lost, the database is still there
  run(); recorded();
  assert.match(fs.readFileSync(root + '/calls', 'utf8'), /d1 execute yt-guardian-backups --remote --file backups-schema\.sql/);
  // The column migration is picked up by itself, after a copy of the database has been saved.
  assert.match(fs.readFileSync(root + '/calls', 'utf8'), /d1 export yt-guardian-pool [^\n]*\nd1 execute yt-guardian-pool --remote --file migrations\/0004_review\.sql/);
  // The live-column check fails closed: an unreadable answer stops the run before the Worker is deployed.
  const deploys = () => fs.readFileSync(root + '/calls', 'utf8').split('\n').filter((l) => l === 'deploy').length;
  const before = deploys();
  assert.ok(before >= 3);
  fs.writeFileSync(root + '/nocols', '');
  assert.throws(run);
  assert.equal(deploys(), before, 'no deploy when the live columns cannot be read');
});

test('a video hidden by a family\'s blocked word: its own report kind, never a vote, queued for a reviewer', async () => {
  const e = env();
  const ok = await send(e, 1, { kind: 'word', video: V('w'), category: undefined });
  assert.equal(ok.status, 200, JSON.stringify(await ok.clone().json()));
  assert.equal(count(e, 'word_hits'), 1);
  assert.equal(count(e, 'concerns'), 0, 'never a vote');
  assert.equal((await send(e, 1, { kind: 'word', video: V('w'), category: undefined })).status, 200);
  assert.equal(count(e, 'word_hits'), 1, 'the same install and video is one row');
  await send(e, 2, { kind: 'word', video: V('w'), category: undefined });
  for (const bad of [{ channel: ID('a') }, { category: 'adult_themes' }, { video: 'short' }, { vote: -1 }, { kind: 'other' }]) {
    const r = await send(e, 3, { kind: bad.kind || 'word', video: V('x'), category: undefined, ...bad });
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  const queue = await get(e, '/admin/pending');
  const item = queue.items.find((x) => x.id === V('w'));
  assert.ok(item && item.wordHits === 2 && item.category === null && item.type === 'video');
  assert.deepEqual((await rules(e)).videos || {}, {}, 'nothing is published by word reports alone');
  await send(e, 1, { kind: 'word', video: V('w'), vote: 0, category: undefined });
  assert.equal(count(e, 'word_hits'), 1);
  const decided = await decide(e, { type: 'video', id: V('w'), decision: 'approve', category: 'adult_themes' });
  assert.equal(decided.status, 200);
  assert.ok(!(await get(e, '/admin/pending')).items.some((x) => x.id === V('w')), 'decided: out of the queue');
});

test('word reports have their own hourly limits; batches of 10; 429 carries Retry-After; block limits unchanged', async () => {
  const e = env({ WORD_USER_HOURLY: '60', WORD_HOUSEHOLD_HOURLY: '300', NEW_WORD_SUBJECTS_DAILY: '5000', NEW_WORD_SUBJECTS_TOTAL_DAILY: '50000' });
  const word = (n, i) => ({ kind: 'word', video: String(i).padStart(11, 'w'), vote: 1 });
  const batch = (n, from, count, extra = {}) => call(e, 'POST', '/api/v1/report', { user: hex(n), client: 'tv', version: '1',
    reports: Array.from({ length: count }, (_, k) => word(n, from + k)), ...extra }, { 'cf-connecting-ip': '1.1.1.' + n });
  // The TV's case: 205 hidden videos, sent over several requests. Fifty (the reported "waiting 50") in five requests of ten.
  for (let r = 0; r < 5; r++) assert.equal((await batch(1, r * 10, 10)).status, 200);
  assert.equal(count(e, 'word_hits'), 50);
  // Single-body reports still work, and the hourly allowance is 60 per install.
  for (let i = 50; i < 60; i++) assert.equal((await send(e, 1, { kind: 'word', video: String(i).padStart(11, 'w'), category: undefined })).status, 200);
  const slow = await send(e, 1, { kind: 'word', video: V('z'), category: undefined });
  assert.equal(slow.status, 429);
  const retry = Number(slow.headers.get('retry-after'));
  assert.ok(retry >= 1 && retry <= 3600);
  assert.deepEqual(await slow.json(), { error: 'slow down', retryAfter: retry, limit: 'word_reports_install' });
  assert.equal((await batch(1, 100, 10)).status, 429, 'a whole batch is refused');
  assert.equal(count(e, 'word_hits'), 60, 'a refused batch saves nothing');
  // Another install is not affected, and word reports never use up the block-report allowance.
  assert.equal((await batch(2, 0, 10)).status, 200);
  assert.equal((await send(e, 1, { channel: ID('a') })).status, 200);
  // Bad batches.
  assert.equal((await batch(3, 0, 11)).status, 400);
  assert.equal((await batch(3, 0, 0)).status, 400);
  assert.equal((await call(e, 'POST', '/api/v1/report', { user: hex(3), reports: [word(3, 1), { kind: 'word', video: V('a'), channel: ID('a'), vote: 1 }] })).status, 400);
  // One network is capped too: 300 an hour across installs.
  const f = (n) => call(e, 'POST', '/api/v1/report', { user: hex(n), reports: Array.from({ length: 10 }, (_, k) => word(n, 500 + n * 10 + k)) }, { 'cf-connecting-ip': '9.9.9.9' });
  let ok = 0, last;
  for (let n = 10; n < 50; n++) { last = await f(n); if (last.status === 200) ok++; }
  assert.equal(ok, 30);
  assert.equal(last.status, 429);
});

test('block reports keep the strict daily limit, with Retry-After', async () => {
  const e = env({ USER_DAILY: '3' });
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push(await send(e, 1, { channel: ID(String.fromCharCode(97 + i)) }));
  assert.deepEqual(codes.map((r) => r.status), [200, 200, 200, 429]);
  assert.ok(Number(codes[3].headers.get('retry-after')) >= 1);
  assert.equal((await codes[3].json()).error, 'slow down');
  // Word reports do not let a block-report flood through, nor use its allowance.
  assert.equal((await send(e, 1, { kind: 'word', video: V('k'), category: undefined })).status, 200);
  assert.equal((await send(e, 1, { channel: ID('z') })).status, 429);
});

test('a word-only video that was decided and then undone is back in the queue', async () => {
  const e = env();
  await send(e, 1, { kind: 'word', video: V('u'), category: undefined });
  assert.equal((await decide(e, { type: 'video', id: V('u'), decision: 'approve', category: 'adult_themes' })).status, 200);
  assert.equal((await decide(e, { type: 'video', id: V('u'), decision: 'clear', undo: true, reason: 'mistake' })).status, 200);
  const q = await get(e, '/admin/pending');
  assert.ok(q.items.some((x) => x.id === V('u') && x.wordHits === 1) && q.total === 1);
});

test('public pages: no dispute page or nav link unless PUBLIC_DISPUTES is on; stats come from the list', async () => {
  const e = env();
  const home = await call(e, 'GET', '/');
  assert.equal(home.status, 200);
  assert.ok(!(await home.text()).includes('/dispute'));
  assert.equal((await call(e, 'GET', '/dispute')).status, 404);
  assert.ok(!(await (await call(e, 'GET', '/how-it-works')).text()).includes('/dispute'));
  // The appeal page (the site's own) is always there and says how to contest; the form's endpoint follows the switch.
  assert.equal((await call(e, 'POST', '/api/v1/disputes', {})).status, 404);
  const on = env({ PUBLIC_DISPUTES: '1' });
  assert.ok((await (await call(on, 'GET', '/')).text()).includes('href="/appeal"'));
  const stats = await call(e, 'GET', '/stats');
  assert.equal(stats.status, 200);
  assert.ok((await stats.text()).includes('blocked channels'));
  assert.ok(!(await (await call(e, 'GET', '/')).text()).includes('<title>GuardianSupportBlock - GuardianSupportBlock'));
});

// --- Reviewer sign-in: a password gives a session cookie; the token still works for tools ---
const PASSWORD = 'correct horse battery';
async function withPassword(over = {}) {
  const { hashPassword } = await import('../pool/password.mjs');
  return env({ ADMIN_PASSWORD_HASH: await hashPassword(PASSWORD, 10000), ...over });
}
const mine = { 'x-gsb': '1' };
const login = (e, body, headers = mine) => call(e, 'POST', '/admin/login', body, { 'cf-connecting-ip': '9.9.9.9', ...headers });
const cookieFrom = (res) => res.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('__Host-gsb='));

test('a password signs in with a Secure, HttpOnly, SameSite=Strict cookie; wrong ones do not', async () => {
  const e = await withPassword();
  const bad = await login(e, { password: 'wrong' });
  assert.equal(bad.status, 401);
  assert.equal(cookieFrom(bad), undefined);
  const ok = await login(e, { password: PASSWORD });
  assert.equal(ok.status, 200);
  const raw = ok.headers.getSetCookie().find((c) => c.startsWith('__Host-gsb='));
  assert.match(raw, /; Secure/); assert.match(raw, /; HttpOnly/); assert.match(raw, /; SameSite=Strict/); assert.match(raw, /; Path=\//);
  assert.match(raw, /Max-Age=43200/);
  const id = raw.split(';')[0].slice(4);
  const stored = e.DB.raw.prepare('SELECT id_hash, expires, created FROM sessions').all();
  assert.equal(stored.length, 1);
  assert.notEqual(stored[0].id_hash, id, 'only a hash of the id is stored');
  assert.equal(stored[0].expires - stored[0].created, 12 * 3600 * 1000);
  const queue = await call(e, 'GET', '/admin/pending', undefined, { cookie: cookieFrom(ok) });
  assert.equal(queue.status, 200);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, { cookie: 'gsb=' + '0'.repeat(64) })).status, 401);
  assert.equal((await (await call(e, 'GET', '/admin/session', undefined, { cookie: cookieFrom(ok) })).json()).signedIn, true);
});

test('a session expires after 12 hours', async () => {
  const e = await withPassword();
  const ok = await login(e, { password: PASSWORD });
  e.DB.raw.prepare('UPDATE sessions SET expires = ?').run(Date.now() - 1000);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, { cookie: cookieFrom(ok) })).status, 401);
});

test('ten wrong passwords from one network lock it out, even for the right one', async () => {
  const e = await withPassword();
  for (let i = 0; i < 10; i++) assert.equal((await login(e, { password: 'no' + i })).status, 401);
  assert.equal((await login(e, { password: PASSWORD })).status, 429);
  assert.equal((await call(e, 'POST', '/admin/login', { password: PASSWORD }, { ...mine, 'cf-connecting-ip': '8.8.4.4' })).status, 200, 'another network is not locked out');
  e.DB.raw.prepare('UPDATE login_fails SET ts = ts - ?').run(16 * 60 * 1000);
  assert.equal((await login(e, { password: PASSWORD })).status, 200, 'the window passes');
});

test('signing out deletes the session, which then no longer works', async () => {
  const e = await withPassword();
  const cookie = cookieFrom(await login(e, { password: PASSWORD }));
  const out = await call(e, 'POST', '/admin/logout', {}, { cookie, ...mine });
  assert.equal(out.status, 200);
  assert.equal(e.DB.raw.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, { cookie })).status, 401);
  assert.match(out.headers.getSetCookie().join(), /gsb=; .*Max-Age=0/);
});

test('a change made with only a cookie needs the x-gsb header and our own origin; the token does not', async () => {
  const e = await withPassword();
  const cookie = cookieFrom(await login(e, { password: PASSWORD }));
  const body = { type: 'video', id: V('c'), decision: 'reject', reason: 'other', note: 'Could not tell what it was.' };
  assert.equal((await call(e, 'POST', '/admin/decide', body, { cookie })).status, 403, 'no header');
  assert.equal((await call(e, 'POST', '/admin/decide', body, { cookie, ...mine, origin: 'https://evil.example' })).status, 403, 'other origin');
  assert.equal((await call(e, 'POST', '/admin/decide', body, { cookie, ...mine, origin: 'https://pool.test' })).status, 200);
  assert.equal((await call(e, 'POST', '/admin/decide', { ...body, id: V('d') }, auth)).status, 200, 'bearer token needs no header');
  assert.equal((await login(e, { password: PASSWORD }, {})).status, 403, 'login needs the header too');
  assert.equal(e.DB.raw.prepare("SELECT COUNT(*) AS n FROM audit WHERE action <> 'login'").get().n, 2, 'two decisions; the sign-in is logged apart');
});

test('the old token still signs in; without ADMIN_PASSWORD_HASH the password route says it is not set up', async () => {
  const e = env();
  assert.equal((await login(e, { password: 'anything at all' })).status, 400);
  assert.deepEqual(await (await call(e, 'GET', '/admin/session')).json(), { signedIn: false, passwordSetUp: false, tokenSignIn: true });
  assert.equal((await login(e, { token: 'nope' })).status, 401);
  const ok = await login(e, { token: 'admin-secret' });
  assert.equal(ok.status, 200);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, { cookie: cookieFrom(ok) })).status, 200);
  assert.equal((await call({ ...e, ADMIN_TOKEN: '' }, 'POST', '/admin/login', { token: '' }, mine)).status, 400);
});

test('password hashes: format, constant-time check, and nothing weak is accepted', async () => {
  const { hashPassword, verifyPassword, parseHash } = await import('../pool/password.mjs');
  const h = await hashPassword('a memorable one', 10000);
  assert.match(h, /^pbkdf2\$10000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  assert.notEqual(h, await hashPassword('a memorable one', 10000), 'a fresh salt each time');
  assert.equal(await verifyPassword('a memorable one', h), true);
  assert.equal(await verifyPassword('a memorable two', h), false);
  assert.equal(await verifyPassword('', h), false);
  assert.equal(parseHash('pbkdf2$5$AAAA$AAAA'), null, 'too few iterations');
  assert.equal(parseHash('plain-text'), null);
  assert.equal(await verifyPassword('x', 'plain-text'), false);
  assert.doesNotMatch(sql('session.mjs') + sql('admin.mjs'), /console\.\w+\([^)]*(body\.password|ADMIN_PASSWORD_HASH|ADMIN_TOKEN)/, 'the password is never logged');
});

test('word-hit reports reach word_hits and the signed-in queue, with the count, under the Hidden by word filter', async () => {
  const e = await withPassword();
  for (const n of [1, 2, 3]) assert.equal((await send(e, n, { kind: 'word', video: V('h'), category: undefined })).status, 200);
  await send(e, 4, { kind: 'word', video: V('i'), category: undefined });
  await send(e, 5, { video: V('j') });
  assert.equal(count(e, 'word_hits'), 4);
  const cookie = cookieFrom(await login(e, { password: PASSWORD }));
  const q = await (await call(e, 'GET', '/admin/pending?kind=word&sort=oldest', undefined, { cookie })).json();
  assert.equal(q.total, 2);
  assert.deepEqual(q.counts, { all: 3, channel: 0, video: 3, word: 2 });
  assert.equal(q.items[0].id, V('h')); assert.equal(q.items[0].wordHits, 3);
  assert.ok(!q.items.some((x) => x.id === V('j')), 'a plain report is not a word hit');
  assert.equal((await (await call(e, 'GET', '/admin/pending?kind=video', undefined, { cookie })).json()).total, 3);
  assert.deepEqual((await rules(e)).videos || {}, {});
});

test('the queue pages 20 at a time from the server, with a total', async () => {
  const e = await withPassword();
  for (let n = 1; n <= 45; n++) await send(e, n, { video: ('p' + n).padStart(11, 'x') });
  const cookie = cookieFrom(await login(e, { password: PASSWORD }));
  const at = async (q) => (await call(e, 'GET', '/admin/pending?' + q, undefined, { cookie })).json();
  const one = await at('limit=20&offset=0'), three = await at('limit=20&offset=40'), none = await at('limit=20&offset=60');
  assert.equal(one.total, 45); assert.equal(one.items.length, 20); assert.equal(three.items.length, 5); assert.equal(none.items.length, 0);
  assert.equal(new Set([...one.items, ...(await at('limit=20&offset=20')).items, ...three.items].map((x) => x.id)).size, 45);
  assert.equal((await get(e, '/admin/pending')).items.length, 45, 'without paging the whole queue is still returned');
});

test('only the reviewer page may frame YouTube; nothing else is relaxed', async () => {
  const e = env({ PUBLIC_DISPUTES: '1' });
  for (const path of PAGES) {
    const csp = (await call(e, 'GET', path)).headers.get('content-security-policy');
    if (path === '/moderate') assert.match(csp, /frame-src https:\/\/www\.youtube-nocookie\.com;/);
    else assert.doesNotMatch(csp, /frame-src/, path);
    assert.match(csp, /default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'/);
  }
  assert.match(await (await call(e, 'GET', '/assets/moderate.js')).text(), /youtube-nocookie\.com\/embed\//);
});

test('every page has a Sign in in the header and the plain-language pages are there', async () => {
  const e = env();
  for (const path of PAGES.filter((p) => p !== '/dispute')) assert.match(await (await call(e, 'GET', path)).text(), /id="signin"[^>]*>[^<]*[Ss]ign in<\/a>/, path);
  assert.match(await (await call(e, 'GET', '/faq')).text(), /<details><summary>Do I need an account\?/);
  assert.match(await (await call(e, 'GET', '/parents')).text(), /For parents/);
  assert.match(await (await call(e, 'GET', '/how-it-works')).text(), /class="flow"[\s\S]*class="tvbox"/);
});

test('the daily tidy-up removes expired sessions and old failed sign-ins', async () => {
  const e = await withPassword();
  e.DB.raw.prepare('INSERT INTO sessions (id_hash, created, expires) VALUES (?, 1, 2)').run('old');
  e.DB.raw.prepare('INSERT INTO login_fails (ip_hash, ts) VALUES (?, 1)').run('ip');
  await (await load()).prune(e, Date.now());
  assert.equal(count(e, 'sessions') + count(e, 'login_fails'), 0);
});

test('sign-in attempts are counted before checking: parallel guesses cannot exceed the cap, success clears the rows', async () => {
  const e = await withPassword();
  const rs = await Promise.all(Array.from({ length: 25 }, (_, i) => login(e, { password: 'guess number ' + i })));
  assert.equal(rs.filter((r) => r.status === 401).length, 10);
  assert.equal(rs.filter((r) => r.status === 429).length, 15);
  assert.equal(count(e, 'login_fails'), 10);
  e.DB.raw.exec('DELETE FROM login_fails');
  for (let i = 0; i < 3; i++) await login(e, { password: 'no' + i });
  assert.equal((await login(e, { password: PASSWORD })).status, 200);
  assert.equal(count(e, 'login_fails'), 0, 'success clears this network');
});

test('a flood of wrong passwords from many networks cannot lock the owner out, and never touches the bearer token', async () => {
  const e = await withPassword();
  const from = (ip) => ({ ...mine, origin: 'https://pool.test', 'cf-connecting-ip': ip });
  // 21 networks in 21 allocations, ten wrong tries each: past the whole-service cap of 200.
  let refused = 0;
  for (let n = 1; n <= 21; n++) for (let i = 0; i < 10; i++) if ((await login(e, { password: 'wrong' }, from('7.7.' + n + '.7'))).status === 429) refused++;
  assert.ok(count(e, 'login_fails') >= 200);
  const rows = count(e, 'login_fails');
  const locked = await login(e, { password: PASSWORD }, from('7.7.1.7'));
  assert.deepEqual([locked.status, locked.headers.get('retry-after'), (await locked.json()).retryAfter], [429, '900', 900], 'a network that used its ten waits');
  assert.equal(count(e, 'login_fails'), rows, 'a refused attempt writes nothing');
  // The owner, from a network that has not been guessing, still gets in: with the password and with the token.
  assert.equal((await login(e, { password: PASSWORD }, from('8.8.8.8'))).status, 200);
  assert.equal((await login(e, { token: 'admin-secret' }, from('8.8.4.4'))).status, 200);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, auth)).status, 200);
  // During the flood a fresh network gets two tries, not ten.
  const slow = [];
  for (let i = 0; i < 3; i++) slow.push((await login(e, { password: 'wrong' }, from('9.9.9.9'))).status);
  assert.deepEqual(slow, [401, 401, 429]);
});

test('when the runtime cannot check the password the answer is clear and the token still signs in', async () => {
  const e = await withPassword();
  const orig = crypto.subtle.deriveBits;
  crypto.subtle.deriveBits = async () => { throw new Error('CPU limit'); };
  let res; try { res = await login(e, { password: PASSWORD }); } finally { crypto.subtle.deriveBits = orig; }
  assert.equal(res.status, 503);
  assert.match((await res.json()).error, /not available right now; use the token sign-in/);
  assert.equal((await login(e, { token: 'admin-secret' })).status, 200);
  assert.match(sql('moderate.mjs'), /Password sign-in is not available right now/);
});

test('pool-set-password: syntax, iteration bounds, session wipe', () => {
  const src = fs.readFileSync(__dirname + '/../tools/pool-set-password', 'utf8');
  assert.equal(require('node:child_process').spawnSync('bash', ['-n', __dirname + '/../tools/pool-set-password']).status, 0);
  assert.match(src, /10000.*100000/); assert.match(src, /DELETE FROM sessions/);
});

test('the queue has an Added date, and sorts on it from an allow-list, newest first by default, with stable paging', async () => {
  const e = await withPassword();
  const at = (v, t) => e.DB.raw.prepare('UPDATE concerns SET ts = ? WHERE id = ?').run(t, v);
  for (const [n, c, t] of [[1, 'a', 3000], [2, 'b', 1000], [3, 'c', 2000]]) { await send(e, n, { channel: ID(c), type: 'channel' }); }
  const rows = e.DB.raw.prepare('SELECT DISTINCT id FROM concerns').all().map((r) => r.id);
  assert.equal(rows.length, 3);
  const times = {}; rows.forEach((id, i) => { times[id] = (i + 1) * 1000; at(id, times[id]); });
  // an earlier report by another install is what counts as when it came in
  e.DB.raw.prepare("INSERT INTO concerns (user_hash, type, id, category, vote, ip_hash, ts) VALUES ('x', 'channel', ?, 'adult_themes', 1, 'ip', 500)").run(rows[2]);
  e.DB.raw.prepare("INSERT INTO word_hits (user_hash, video, ip_hash, ts) VALUES ('w', ?, 'ip', 1500)").run(V('w'));
  const cookie = cookieFrom(await login(e, { password: PASSWORD }));
  const q = async (s) => (await call(e, 'GET', '/admin/pending' + s, undefined, { cookie }));
  const newest = await (await q('?sort=newest')).json(), oldest = await (await q('?sort=oldest')).json();
  assert.equal(newest.sort, 'newest');
  assert.equal((await (await q('')).json()).sort, 'priority', 'the default order: most households first, then oldest');
  assert.deepEqual(newest.items.map((i) => i.added), [times[rows[1]], times[rows[0]], 1500, 500].filter((x) => x !== undefined).sort((a, b) => b - a));
  assert.deepEqual(oldest.items.map((i) => i.added), newest.items.map((i) => i.added).reverse());
  assert.ok(newest.items.every((i) => Number.isFinite(i.added)), 'every row carries its Added time');
  assert.equal(newest.items.find((i) => i.id === V('w')).added, 1500, 'a word-hit-only video: its earliest hit');
  // Page sizes are an allow-list: 10, 20, 50 or 100 only.
  for (const ok of [10, 20, 50, 100]) assert.equal((await q('?limit=' + ok)).status, 200, 'limit ' + ok);
  for (const bad of ['1', '0', '15', '101', '-10', 'x', '', '1e1', '10;']) assert.equal((await q('?limit=' + bad)).status, 400, 'limit ' + bad);
  // Paging follows one order: 25 more channels, then three pages of 10 against one page of 100.
  for (let i = 0; i < 25; i++) e.DB.raw.prepare("INSERT INTO concerns (user_hash, type, id, category, vote, ip_hash, ts) VALUES ('p', 'channel', ?, 'adult_themes', 1, 'ip', ?)").run('UC' + String(i).padStart(22, 'p'), 20000 + (i % 5));
  const all = (await (await q('?sort=oldest&limit=100')).json()).items.map((i) => i.id);
  assert.equal(all.length, 29);
  const pages = [];
  for (const off of [0, 10, 20]) pages.push(...(await (await q('?sort=oldest&limit=10&offset=' + off)).json()).items.map((i) => i.id));
  assert.deepEqual(pages, all, 'paging follows the same order');
  for (const bad of ['?sort=ts', '?sort=added%20DESC;DROP%20TABLE%20concerns', '?sort=', '?sort=NEWEST', '?sort=constructor']) {
    assert.equal((await q(bad)).status, 400, bad);
  }
  assert.equal(count(e, 'concerns') > 0, true, 'nothing was dropped');
  e.DB.raw.prepare("INSERT INTO labels (type, id, state, category, evidence, ts) VALUES ('channel', ?, 'published', 'adult_themes', '[]', 7777)").run(ID('z'));
  const listed = (await get(e, '/admin/labels')).items.find((i) => i.id === ID('z'));
  assert.equal(listed.added, 7777);
});

const chrome = (body) => [body.match(/<header class="top">[\s\S]*?<\/header>/)[0], body.match(/<footer class="bottom">[\s\S]*?<\/footer>/)[0]];
const dropCurrent = (h) => h.replace(/ aria-current="page"/, '');

test('every page, the reviewer page included, has the same header and footer', async () => {
  const e = env({ PUBLIC_DISPUTES: '1' });
  const base = chrome(await (await call(e, 'GET', '/')).text()).map(dropCurrent);
  for (const path of PAGES) {
    const [head, foot] = chrome(await (await call(e, 'GET', path)).text());
    assert.equal(dropCurrent(head), base[0], path + ' header');
    assert.equal(foot, base[1], path + ' footer');
  }
  const css = await (await call(e, 'GET', '/assets/style.css')).text();
  assert.doesNotMatch(css, /body\.mod\s*\{[^}]*max-width/, 'the reviewer page keeps the shared width');
  assert.match(base[0], /class="nav-l"[\s\S]*Home[\s\S]*How it works[\s\S]*For parents[\s\S]*FAQ[\s\S]*class="nav-r"[\s\S]*Stats[\s\S]*For developers[\s\S]*id="signin"/);
});

test('the reviewer page has no keyboard shortcuts or hints about them, icon-only decision buttons and a search box', async () => {
  const e = env();
  const page = await (await call(e, 'GET', '/moderate')).text(), code = await (await call(e, 'GET', '/assets/moderate.js')).text();
  assert.doesNotMatch(page + code, /keydown|keyup|keypress|shortcut|press B|arrow keys|up and down to move/i);
  assert.match(code, /ibtn\(actions, 'Block'/);
  assert.match(code, /ibtn\(actions, "Don't block"/);
  assert.match(code, /ibtn\(actions, 'Skip'/);
  assert.match(code, /Contains blocked word/);
  assert.match(page, /id="q" type="search" maxlength="80"/);
  assert.ok(page.indexOf('class="toolbar"') < page.indexOf('class="views"'), 'toolbar sits outside the tabs');
});

test('search matches title, channel name and ID, only with bound parameters, and combines with kind and paging', async () => {
  const e = await withPassword();
  const cookie = cookieFrom(await login(e, { password: PASSWORD }));
  const insert = e.DB.raw.prepare('INSERT INTO meta (type, id, title, channel_id, channel_title, ts) VALUES (?, ?, ?, ?, ?, ?)');
  const now = Date.now();
  insert.run('video', V('a'), '100% fun_times', 'UC' + 'x'.repeat(22), 'Cartoon Corner', now);
  insert.run('video', V('b'), 'Quiet day', 'UC' + 'y'.repeat(22), 'Other', now);
  for (const [n, v] of [[1, 'a'], [2, 'b']]) assert.equal((await send(e, n, { video: V(v) })).status, 200);
  const at = async (qs) => (await call(e, 'GET', '/admin/pending' + qs, undefined, { cookie })).json();
  assert.equal((await at('')).total, 2);
  assert.deepEqual((await at('?q=cartoon')).items.map((i) => i.id), [V('a')], 'channel name');
  assert.deepEqual((await at('?q=' + encodeURIComponent('QUIET'))).items.map((i) => i.id), [V('b')], 'title, any case');
  assert.deepEqual((await at('?q=' + V('b'))).items.map((i) => i.id), [V('b')], 'id');
  assert.equal((await at('?q=' + encodeURIComponent('100%'))).total, 1, '% matches itself');
  assert.equal((await at('?q=' + encodeURIComponent('%'))).total, 1, '% is not a wildcard');
  assert.equal((await at('?q=' + encodeURIComponent('_'))).total, 1, '_ is not a wildcard');
  assert.equal((await at('?q=' + encodeURIComponent("' OR 1=1 --"))).total, 0, 'injection finds nothing');
  assert.equal((await at('?q=' + encodeURIComponent('x'.repeat(200)))).q.length, 80, 'trimmed to 80');
  assert.equal((await at('?kind=channel&q=cartoon')).total, 0, 'combined with the kind');
  assert.equal((await at('?q=cartoon&offset=5&sort=oldest')).total, 1);
  assert.equal((await call(e, 'GET', '/admin/labels?q=%27', undefined, { cookie })).status, 200);
  assert.equal((await call(e, 'GET', '/admin/rejected?q=' + encodeURIComponent('a%'), undefined, { cookie })).status, 200);
});

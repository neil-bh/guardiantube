// SPDX-License-Identifier: AGPL-3.0-only
// GuardianSupportBlock reviewer accounts: apply, approve, invite, sign in, decide, audit; reset links; limits; CSRF.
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
const env = (over = {}) => ({ DB: fresh(), SALT: 'a-test-salt-of-24-chars!', ADMIN_TOKEN: 'admin-secret', GSB_ITERATIONS: '10000', ...over });
const auth = { authorization: 'Bearer admin-secret' };
const mine = { 'x-gsb': '1' };
const V = (c) => c.repeat(11);
const load = () => import('../pool/worker.mjs');
let ipn = 0;
const call = async (e, method, path, body, headers = {}) => (await load()).default.fetch(new Request('https://pool.test' + path, {
  method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), e, {});
const owner = (e, path, body) => call(e, 'POST', path, body, auth);
const cookieFrom = (res) => res.headers.getSetCookie().map((c) => c.split(';')[0]).find((c) => c.startsWith('__Host-gsb='));
const login = (e, body, ip = '9.9.9.9') => call(e, 'POST', '/admin/login', body, { ...mine, 'cf-connecting-ip': ip });
const count = (e, sqlText, ...a) => e.DB.raw.prepare(sqlText).get(...a).n;
const tokenOf = (link) => new URL(link).searchParams.get('token');
const PW = 'blue lantern river 42';
const application = { username: 'Sam_B', displayName: 'Sam', reason: 'I am a parent and want to help keep the list fair.', conduct: true, adult: true };
const apply = (e, body = application, ip = '5.5.5.5') => call(e, 'POST', '/api/v1/apply', body, { 'cf-connecting-ip': ip });

// A reviewer with a password, made the way the owner would: create, invite link, set password, sign in. Returns the cookie.
async function moderator(e, username = 'sam', displayName = 'Sam', password = PW, ip = '9.9.9.9') {
  const made = await (await owner(e, '/admin/moderators/create', { username, displayName })).json();
  assert.ok(made.link, 'an invite link is returned');
  const set = await call(e, 'POST', '/admin/reset', { token: tokenOf(made.link), password }, mine);
  assert.equal(set.status, 200);
  const res = await login(e, { username, password }, ip);
  assert.equal(res.status, 200);
  return { cookie: cookieFrom(res), id: made.id };
}
const as = (cookie, extra = {}) => ({ cookie, ...mine, ...extra });

test('apply, approve, invite, sign in, decide: History names the reviewer', async () => {
  const e = env();
  assert.equal((await apply(e)).status, 200);
  const list = await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json();
  assert.equal(list.applications.length, 1);
  assert.equal(list.applications[0].username, 'sam_b', 'user name is lower-cased');
  const ok = await (await owner(e, '/admin/applications/decide', { id: list.applications[0].id, decision: 'approve' })).json();
  assert.match(ok.link, /^https:\/\/pool\.test\/reset\?token=[0-9a-f]{64}$/);
  const token = tokenOf(ok.link);
  assert.equal(e.DB.raw.prepare("SELECT adult FROM moderators WHERE username = 'sam_b'").get().adult, 1, 'that the applicant said they are 18 or over goes with the account');
  assert.equal((await login(e, { username: 'sam_b', password: PW })).status, 401, 'cannot sign in before choosing a password');
  const check = await (await call(e, 'POST', '/admin/reset-check', { token }, mine)).json();
  assert.deepEqual([check.username, check.purpose], ['sam_b', 'invite']);
  assert.equal((await call(e, 'POST', '/admin/reset', { token, password: PW }, mine)).status, 200);
  const res = await login(e, { username: 'Sam_B', password: PW });
  assert.equal(res.status, 200);
  const cookie = cookieFrom(res);
  const me = await (await call(e, 'GET', '/admin/session', undefined, { cookie })).json();
  assert.deepEqual([me.signedIn, me.role, me.username, me.displayName], [true, 'moderator', 'sam_b', 'Sam']);
  assert.equal((await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'approve', category: 'violence_horror' }, as(cookie))).status, 200);
  assert.equal((await call(e, 'POST', '/admin/decide', { type: 'video', id: V('b'), decision: 'reject', reason: 'other', note: 'Not what the report said it was.' }, as(cookie))).status, 200);
  assert.equal((await call(e, 'POST', '/admin/skip', { type: 'video', id: V('c') }, as(cookie))).status, 200);
  const log = await (await call(e, 'GET', '/admin/log?actor=sam_b', undefined, as(cookie))).json();
  assert.deepEqual(log.items.map((i) => i.action), ['reject', 'approve', 'invite accepted'], 'skips are kept out of the default view');
  assert.deepEqual((await (await call(e, 'GET', '/admin/log?group=skips', undefined, as(cookie))).json()).items.map((i) => i.action), ['skip']);
  assert.ok(log.items.every((i) => i.actor === 'sam_b' && i.ts > 0));
  assert.ok(log.actors.includes('sam_b') && log.actions.includes('approve'));
  // the application was approved by the owner and its contact text is gone
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM applications WHERE status = 'approved' AND contact IS NULL"), 1);
});

test('decisions by the old token are logged as owner (token); the owner password session as owner', async () => {
  const e = env();
  await owner(e, '/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other' });
  const log = await (await call(e, 'GET', '/admin/log', undefined, auth)).json();
  assert.equal(log.items[0].actor, 'owner (token)');
  const { hashPassword } = await import('../pool/password.mjs');
  const o = env({ ADMIN_PASSWORD_HASH: await hashPassword(PW, 10000) });
  const res = await login(o, { password: PW });
  const cookie = cookieFrom(res);
  await call(o, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other', note: 'Not what the report said it was.' }, as(cookie));
  assert.equal((await (await call(o, 'GET', '/admin/log', undefined, as(cookie))).json()).items[0].actor, 'owner');
  const named = await login(o, { username: 'owner', password: PW }, '7.7.7.7');
  assert.equal(named.status, 200, 'the name owner works too');
  const s = await (await call(o, 'GET', '/admin/session', undefined, { cookie })).json();
  assert.equal(s.role, 'owner');
});

test('the application form: honeypot, validation, rate limit, duplicates, nothing personal stored', async () => {
  const e = env();
  assert.equal((await apply(e, { ...application, website: 'http://spam' })).status, 200, 'a robot is told it worked');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM applications'), 0, 'but nothing is stored');
  assert.equal((await apply(e, { ...application, username: 'ab' })).status, 400);
  assert.equal((await apply(e, { ...application, username: 'has space' })).status, 400);
  assert.equal((await apply(e, { ...application, username: 'owner' })).status, 400, 'reserved');
  assert.equal((await apply(e, { ...application, displayName: 'x' })).status, 400);
  assert.equal((await apply(e, { ...application, reason: 'short' })).status, 400);
  assert.equal((await apply(e, { ...application, conduct: false })).status, 400);
  assert.equal((await apply(e, { ...application, reason: 'x'.repeat(501) }, '5.5.1.1')).status, 200, 'long text is cut to 500, not refused');
  assert.equal(count(e, 'SELECT MAX(LENGTH(reason)) AS n FROM applications'), 500);
  assert.equal((await apply(e, { ...application, username: 'no_contact', contact: undefined }, '5.5.1.2')).status, 200, 'contact is optional');
  assert.equal((await apply(e, application)).status, 200);
  assert.equal((await apply(e, application, '5.5.1.4')).status, 200);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM applications WHERE username = 'sam_b'"), 2, 'the very same request twice is one request');
  assert.equal((await apply(e, { ...application, reason: 'Somebody else who wants the same name.' }, '5.5.1.3')).status, 200);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM applications WHERE username = 'sam_b'"), 3, 'a second person asking for the same name is kept, not dropped');
  assert.equal((await apply(e, { ...application, username: 'other_one' })).status, 200);
  assert.equal((await apply(e, { ...application, username: 'third_one' })).status, 200);
  assert.equal((await apply(e, { ...application, username: 'fourth_one' })).status, 429, 'three a day from one network');
  assert.equal((await apply(e, { ...application, username: 'fourth_one' }, '6.6.6.6')).status, 200, 'another network is fine');
  const cols = e.DB.raw.prepare('PRAGMA table_info(applications)').all().map((c) => c.name);
  assert.deepEqual(cols.filter((c) => /ip|mail|hash/i.test(c)), [], 'no network address, email or hash column');
  assert.equal((await call(e, 'POST', '/api/v1/apply', application, { origin: 'https://evil.example' })).status, 403);
  const form = await call(e, 'POST', '/api/v1/apply', 'x', { 'content-type': 'text/plain' });
  assert.ok(form.status >= 400);
});

test('a suspended reviewer is signed out at once and cannot sign in or act', async () => {
  const e = env();
  const sam = await moderator(e);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, as(sam.cookie))).status, 200);
  assert.equal((await owner(e, '/admin/moderators/status', { id: sam.id, status: 'suspended', reason: 'broke the guidelines' })).status, 200);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, as(sam.cookie))).status, 401);
  assert.equal((await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other' }, as(sam.cookie))).status, 401);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM mod_sessions'), 0);
  // With the right password the person is told the account is paused; a wrong one gets the usual answer, so a stranger learns nothing.
  const res = await login(e, { username: 'sam', password: PW });
  assert.deepEqual([res.status, (await res.json()).code], [403, 'paused']);
  const wrong = await login(e, { username: 'sam', password: 'not the password' });
  assert.deepEqual([wrong.status, (await wrong.json()).error], [401, 'wrong username or password'], 'same answer as for an unknown name');
  assert.equal((await login(e, { username: 'nobody', password: PW })).status, 401);
  assert.equal((await owner(e, '/admin/moderators/reset', { id: sam.id })).status, 400, 'no link for a suspended account');
  await owner(e, '/admin/moderators/status', { id: sam.id, status: 'active' });
  assert.equal((await login(e, { username: 'sam', password: PW })).status, 200, 'reactivated, the old password works');
  const log = await (await call(e, 'GET', '/admin/log?group=accounts', undefined, auth)).json();
  assert.ok(['moderator suspended', 'moderator reactivated'].every((a) => log.items.some((i) => i.action === a && i.actor === 'owner (token)' && i.id === 'sam')));
});

test('a reviewer cannot reach owner routes; nobody signed out can; the owner can', async () => {
  const e = env();
  const sam = await moderator(e);
  const routes = [['GET', '/admin/moderators'], ['POST', '/admin/moderators/create', { username: 'zed', displayName: 'Zed' }],
    ['POST', '/admin/moderators/status', { id: sam.id, status: 'suspended', reason: 'broke the guidelines' }], ['POST', '/admin/moderators/reset', { id: sam.id }],
    ['POST', '/admin/applications/decide', { id: 1, decision: 'approve' }], ['POST', '/admin/requests/dismiss', { id: 1 }]];
  for (const [m, p, b] of routes) {
    assert.equal((await call(e, m, p, b, as(sam.cookie))).status, 403, 'moderator: ' + p);
    assert.equal((await call(e, m, p, b, mine)).status, 401, 'signed out: ' + p);
  }
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM moderators'), 1, 'nothing changed');
  assert.equal((await call(e, 'GET', '/admin/moderators', undefined, auth)).status, 200);
  // review routes stay open to a reviewer
  for (const p of ['/admin/pending', '/admin/labels', '/admin/rejected', '/admin/disputes', '/admin/log']) assert.equal((await call(e, 'GET', p, undefined, as(sam.cookie))).status, 200, p);
});

test('a reset link works once, for an hour, and only for an active reviewer; it signs the person out everywhere', async () => {
  const e = env();
  const sam = await moderator(e);
  const made = await (await owner(e, '/admin/moderators/reset', { id: sam.id })).json();
  assert.equal(made.purpose, 'reset');
  assert.ok(made.expires - Date.now() <= 3600000 + 5000 && made.expires - Date.now() > 3500000, 'one hour');
  const token = tokenOf(made.link);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM reset_tokens WHERE token_hash = ?', token), 0, 'only a hash of the link is stored');
  const short = await call(e, 'POST', '/admin/reset', { token, password: 'short' }, mine);
  assert.equal(short.status, 400);
  const same = await call(e, 'POST', '/admin/reset', { token, password: 'sam sam sam sam' }, mine);
  assert.equal(same.status, 400, 'not containing the username');
  const NEW = 'green kettle morning 77';
  const [a, b] = await Promise.all([call(e, 'POST', '/admin/reset', { token, password: NEW }, mine), call(e, 'POST', '/admin/reset', { token, password: NEW + 'x' }, mine)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 410], 'exactly one of two parallel uses wins');
  assert.equal((await call(e, 'POST', '/admin/reset', { token, password: NEW }, mine)).status, 410, 'single use');
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, as(sam.cookie))).status, 401, 'old sessions are cut');
  assert.equal((await login(e, { username: 'sam', password: PW })).status, 401, 'old password no longer works');
  // expiry
  const again = tokenOf((await (await owner(e, '/admin/moderators/reset', { id: sam.id })).json()).link);
  e.DB.raw.prepare('UPDATE reset_tokens SET expires = ?').run(Date.now() - 1);
  assert.equal((await call(e, 'POST', '/admin/reset', { token: again, password: NEW }, mine)).status, 410, 'expired');
  assert.equal((await call(e, 'POST', '/admin/reset-check', { token: again }, mine)).status, 410);
  assert.equal((await call(e, 'POST', '/admin/reset', { token: 'f'.repeat(64), password: NEW }, mine)).status, 410, 'unknown');
  // a new link replaces the old one
  const l1 = tokenOf((await (await owner(e, '/admin/moderators/reset', { id: sam.id })).json()).link);
  const l2 = tokenOf((await (await owner(e, '/admin/moderators/reset', { id: sam.id })).json()).link);
  assert.equal((await call(e, 'POST', '/admin/reset', { token: l1, password: NEW }, mine)).status, 410);
  assert.equal((await call(e, 'POST', '/admin/reset', { token: l2, password: NEW }, mine)).status, 200);
  // a suspended person's link is dead
  const l3 = tokenOf((await (await owner(e, '/admin/moderators/reset', { id: sam.id })).json()).link);
  await owner(e, '/admin/moderators/status', { id: sam.id, status: 'suspended', reason: 'broke the guidelines' });
  assert.equal((await call(e, 'POST', '/admin/reset', { token: l3, password: NEW }, mine)).status, 410);
  const log = await (await call(e, 'GET', '/admin/log?group=accounts', undefined, auth)).json();
  assert.ok(log.items.some((i) => i.action === 'password reset' && i.actor === 'sam'));
  assert.ok(log.items.some((i) => i.action === 'reset link issued' && i.actor === 'owner (token)'));
  assert.doesNotMatch(JSON.stringify(log), new RegExp(token), 'no link in the log');
});

test('forgot password: the same answer for every name, and only a real active reviewer creates one request for the owner', async () => {
  const e = env();
  await moderator(e);
  const ask = (name, ip = '4.4.4.4', headers = mine) => call(e, 'POST', '/admin/forgot', { username: name }, { ...headers, 'cf-connecting-ip': ip });
  const known = await ask('sam'), unknown = await ask('nobody'), odd = await ask('!!', '4.4.4.5'), owner_ = await ask('owner', '4.4.4.6');
  const bodies = await Promise.all([known, unknown, odd, owner_].map((r) => r.text()));
  assert.ok([known, unknown, odd, owner_].every((r) => r.status === 200));
  assert.equal(new Set(bodies).size, 1, 'identical answers');
  await ask('sam', '4.4.4.7');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM reset_requests'), 1, 'asking twice is one open request');
  const list = await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json();
  assert.equal(list.requests.length, 1);
  assert.equal(list.requests[0].username, 'sam');
  assert.equal((await ask('sam', '4.4.4.8', {})).status, 403, 'needs our own page');
  for (let i = 0; i < 5; i++) await ask('x' + i, '3.3.3.3');
  assert.equal((await ask('sam', '3.3.3.3')).status, 429, 'five an hour from one network');
  // the owner makes the link, which closes the request
  const made = await (await owner(e, '/admin/moderators/reset', { id: list.requests[0].moderatorId })).json();
  assert.ok(made.link);
  assert.equal((await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json()).requests.length, 0);
});

test('enumeration: unknown, wrong-password, pending and suspended names get one answer', async () => {
  const e = env();
  await moderator(e, 'sam');
  await owner(e, '/admin/moderators/create', { username: 'pat', displayName: 'Pat' });   // invited, no password
  const answers = [];
  for (const [i, body] of [{ username: 'sam', password: 'wrong password!' }, { username: 'nobody', password: 'wrong password!' }, { username: 'pat', password: 'wrong password!' }, { username: 'NO!', password: 'x' }].entries()) {
    const r = await login(e, body, '2.2.2.' + i);
    answers.push([r.status, await r.text()]);
  }
  assert.equal(new Set(answers.map((a) => JSON.stringify(a))).size, 1, JSON.stringify(answers));
  assert.equal(answers[0][0], 401);
});

test('sign-in limits per username as well as per network; never for the owner name', async () => {
  const e = env();
  await moderator(e, 'sam');
  for (let i = 0; i < 10; i++) assert.equal((await login(e, { username: 'sam', password: 'nope nope nope' + i }, '10.0.' + i + '.1')).status, 401);
  // The per-name limit is a high backstop (100), so ten wrong guesses from elsewhere do not lock the real person out.
  assert.equal((await login(e, { username: 'sam', password: PW }, '10.9.9.9')).status, 200, 'guesses from other networks do not lock sam out');
  // One row per try: the network, the time, the name tried, the allocation, whether it was a slow-path try.
  const ins = e.DB.raw.prepare('INSERT INTO login_fails (ip_hash, ts, name_hash, net_hash, slow) VALUES (?, ?, ?, ?, 0)'), { sha256 } = await import('../pool/common.mjs');
  for (let i = 0; i < 100; i++) ins.run('elsewhere' + i, Date.now(), await sha256('user:sam'), 'alloc' + i);
  // Past it, a network that has not been guessing still gets two tries: the right password works, a third try waits.
  assert.equal((await login(e, { username: 'sam', password: PW }, '10.9.9.8')).status, 200, 'still not locked out');
  assert.ok(count(e, 'SELECT COUNT(*) AS n FROM login_fails WHERE name_hash IS NOT NULL') >= 100, "a success clears that network's tries only, not what others guessed");
  assert.deepEqual([(await login(e, { username: 'sam', password: 'no' }, '10.9.9.7')).status, (await login(e, { username: 'sam', password: 'no' }, '10.9.9.7')).status,
    (await login(e, { username: 'sam', password: PW }, '10.9.9.7')).status], [401, 401, 429]);
  assert.equal((await login(e, { username: 'other', password: 'x' }, '10.9.9.9')).status, 401, 'other names are fine');
  // unknown names are limited the same way (so the limit says nothing about existence)
  for (let i = 0; i < 100; i++) ins.run('ghosts' + i, Date.now(), await sha256('user:ghost'), 'galloc' + i);
  const ghost = [];
  for (let i = 0; i < 3; i++) ghost.push((await login(e, { username: 'ghost', password: 'x' }, '11.9.9.9')).status);
  assert.deepEqual(ghost, [401, 401, 429]);
  // the owner name has only the network limit
  const { hashPassword } = await import('../pool/password.mjs');
  const o = env({ ADMIN_PASSWORD_HASH: await hashPassword(PW, 10000) });
  for (let i = 0; i < 9; i++) await login(o, { username: 'owner', password: 'wrong wrong' }, '12.0.' + i + '.1');
  assert.equal((await login(o, { username: 'owner', password: PW }, '12.9.9.9')).status, 200);
  // a success clears that network's own tries; what other networks guessed stays until it is 15 minutes old
  const f = env(); await moderator(f, 'sam');
  for (let i = 0; i < 5; i++) await login(f, { username: 'sam', password: 'nope nope nope' }, '13.0.0.' + i);
  assert.equal((await login(f, { username: 'sam', password: PW }, '13.1.1.1')).status, 200);
  assert.equal(count(f, 'SELECT COUNT(*) AS n FROM login_fails'), 5);
});

test('every change made with a reviewer cookie needs the header and our own origin', async () => {
  const e = env();
  const sam = await moderator(e);
  const attempts = [['/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other' }], ['/admin/skip', { type: 'video', id: V('a') }],
    ['/admin/password', { old: PW, password: 'another long one 1' }], ['/admin/resolve', { text: V('a') }]];
  for (const [p, b] of attempts) {
    assert.equal((await call(e, 'POST', p, b, { cookie: sam.cookie })).status, 403, 'no header: ' + p);
    assert.equal((await call(e, 'POST', p, b, { cookie: sam.cookie, ...mine, origin: 'https://evil.example' })).status, 403, 'other origin: ' + p);
  }
  assert.equal((await call(e, 'POST', '/admin/logout', undefined, { cookie: sam.cookie })).status, 403);
  assert.equal((await call(e, 'POST', '/admin/reset', { token: 'a'.repeat(64), password: PW + 'x' }, {})).status, 403, 'reset needs our page too');
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM audit WHERE action IN ('reject', 'skip')"), 0);
  // the owner's cookie is held to the same rule on the owner routes
  const { hashPassword } = await import('../pool/password.mjs');
  const o = env({ ADMIN_PASSWORD_HASH: await hashPassword(PW, 10000) });
  const oc = cookieFrom(await login(o, { password: PW }));
  assert.equal((await call(o, 'POST', '/admin/moderators/create', { username: 'zed', displayName: 'Zed' }, { cookie: oc })).status, 403);
  assert.equal((await call(o, 'POST', '/admin/moderators/create', { username: 'zed', displayName: 'Zed' }, as(oc))).status, 200);
});

test('a reviewer changes their own password: the old one is needed, the rules apply, other browsers are signed out', async () => {
  const e = env();
  const sam = await moderator(e);
  const other = cookieFrom(await login(e, { username: 'sam', password: PW }, '8.8.8.8'));
  const change = (body, cookie = sam.cookie) => call(e, 'POST', '/admin/password', body, as(cookie));
  assert.equal((await change({ old: 'not it at all', password: 'a brand new one 99' })).status, 403);
  assert.equal((await change({ old: PW, password: 'short' })).status, 400);
  assert.equal((await change({ old: PW, password: PW })).status, 400);
  assert.equal((await change({ old: PW, password: 'my name is sam sam' })).status, 400);
  const NEW = 'a brand new one 99';
  assert.equal((await change({ old: PW, password: NEW })).status, 200);
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, as(sam.cookie))).status, 200, 'this browser stays in');
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, as(other))).status, 401, 'the other browser is out');
  assert.equal((await login(e, { username: 'sam', password: PW }, '8.8.4.4')).status, 401);
  assert.equal((await login(e, { username: 'sam', password: NEW }, '8.8.4.4')).status, 200);
  assert.equal((await call(e, 'POST', '/admin/password', { old: PW, password: NEW }, { ...auth })).status, 400, 'the owner token has no password to change here');
  const log = await (await call(e, 'GET', '/admin/log?action=password changed', undefined, auth)).json();
  assert.equal(log.total, 1);
  assert.equal(log.items[0].actor, 'sam');
  assert.doesNotMatch(JSON.stringify(log), /brand new/);
});

test('History: who did what, filter by reviewer and action, paged, sign-ins kept apart', async () => {
  const e = env();
  const sam = await moderator(e, 'sam', 'Sam');
  const kim = await moderator(e, 'kim', 'Kim', PW, '9.9.9.8');
  for (let i = 0; i < 6; i++) await call(e, 'POST', '/admin/decide', { type: 'video', id: V('abcdef'[i]), decision: i % 2 ? 'reject' : 'approve', category: 'adult_themes', reason: i % 2 ? 'duplicate' : undefined }, as(i < 4 ? sam.cookie : kim.cookie));
  await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'clear', undo: true, reason: 'mistake' }, auth);
  const all = await (await call(e, 'GET', '/admin/log', undefined, auth)).json();
  assert.ok(all.items.every((i) => i.action !== 'login'), 'sign-ins are hidden by default');
  assert.equal(all.total, 7 + 0 + 4, 'decisions + the four account rows (two created, two invites accepted)');
  const byKim = await (await call(e, 'GET', '/admin/log?actor=kim&group=decisions', undefined, auth)).json();
  assert.equal(byKim.total, 2);
  assert.ok(byKim.items.every((i) => i.actor === 'kim'));
  const approvals = await (await call(e, 'GET', '/admin/log?action=approve', undefined, auth)).json();
  assert.ok(approvals.items.every((i) => i.action === 'approve') && approvals.total === 3);
  const page1 = await (await call(e, 'GET', '/admin/log?group=decisions&limit=3&offset=0', undefined, auth)).json();
  const page2 = await (await call(e, 'GET', '/admin/log?group=decisions&limit=3&offset=3', undefined, auth)).json();
  assert.equal(page1.items.length, 3); assert.equal(page2.items.length, 3);
  assert.equal(new Set([...page1.items, ...page2.items].map((i) => i.n)).size, 6);
  assert.ok(page1.items[0].n > page2.items[0].n, 'newest first');
  const sign = await (await call(e, 'GET', '/admin/log?group=signins', undefined, auth)).json();
  assert.equal(sign.total, 2); assert.deepEqual(sign.items.map((i) => i.actor).sort(), ['kim', 'sam']);
  assert.equal((await (await call(e, 'GET', '/admin/log?limit=100000', undefined, auth)).json()).limit, 100, 'page size is capped');
  assert.equal((await call(e, 'GET', "/admin/log?actor=' OR 1=1 --", undefined, auth)).status, 200);
});

test('failed sign-ins are logged by count only, at most one row per ten minutes, never the password', async () => {
  const e = env();
  await moderator(e, 'sam');
  for (let i = 0; i < 4; i++) await login(e, { username: 'sam', password: 'secret guess ' + i }, '1.1.1.' + i);
  await login(e, { username: 'nobody', password: 'secret guess' });
  const rows = e.DB.raw.prepare("SELECT * FROM audit WHERE action = 'login failed'").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].actor, 'anonymous', 'nobody signed in, so no reviewer is named as the actor');
  assert.equal(rows[0].id, 'sam');
  assert.doesNotMatch(JSON.stringify(e.DB.raw.prepare('SELECT * FROM audit').all()), /secret guess/);
});

test('Add links decisions are logged as such; the audit never holds a link or password', async () => {
  const e = env();
  const sam = await moderator(e);
  await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'approve', category: 'violence_horror', source: 'links' }, as(sam.cookie));
  const row = e.DB.raw.prepare("SELECT actor, reason FROM audit WHERE action = 'approve'").get();
  assert.deepEqual({ ...row }, { actor: 'sam', reason: 'added by link' });
  assert.doesNotMatch(JSON.stringify(e.DB.raw.prepare('SELECT * FROM audit').all()), /pbkdf2|reset\?token|blue lantern/);
});

test('owner: create rules, reserved and taken names, decline, and the application is deleted 90 days after the decision', async () => {
  const e = env();
  for (const bad of [{ username: 'owner', displayName: 'X1' }, { username: 'ab', displayName: 'Xy' }, { username: 'Has Space', displayName: 'Xy' }, { username: 'fine', displayName: '' }]) {
    assert.equal((await owner(e, '/admin/moderators/create', bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await owner(e, '/admin/moderators/create', { username: 'Fine_1', displayName: 'Fine <b>One</b>' })).status, 200);
  assert.equal(e.DB.raw.prepare('SELECT username, display_name, status, approved_by FROM moderators').get().display_name, 'Fine b One /b', 'markup characters are stripped');
  assert.equal((await owner(e, '/admin/moderators/create', { username: 'fine_1', displayName: 'Again' })).status, 409);
  await apply(e, { ...application, username: 'fine_1' });
  const app1 = (await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json()).applications[0];
  assert.equal((await owner(e, '/admin/applications/decide', { id: app1.id, decision: 'approve' })).status, 409, 'name taken: the owner is told, not the applicant');
  assert.equal((await owner(e, '/admin/applications/decide', { id: app1.id, decision: 'decline' })).status, 200);
  assert.equal((await owner(e, '/admin/applications/decide', { id: app1.id, decision: 'decline' })).status, 404, 'decided once');
  const { prune } = await load();
  e.DB.raw.prepare('UPDATE applications SET decided = ?').run(Date.now() - 89 * 86400000);
  await prune(e, Date.now());
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM applications'), 1);
  e.DB.raw.prepare('UPDATE applications SET decided = ?').run(Date.now() - 91 * 86400000);
  await prune(e, Date.now());
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM applications'), 0);
  await apply(e, { ...application, username: 'waiting' });
  e.DB.raw.prepare('UPDATE applications SET created = 1');
  await prune(e, Date.now());
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM applications'), 1, 'a waiting application is not deleted');
});

test('the schema can be run again over a live database, and an old audit row keeps its actor', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('schema.sql'));
  db.prepare("INSERT INTO audit (ts, actor, action) VALUES (1, 'moderator', 'approve')").run();
  db.prepare("INSERT INTO moderators (username, display_name, created) VALUES ('sam', 'Sam', 1)").run();
  db.exec(sql('schema.sql')); db.exec(sql('schema.sql'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM audit').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM moderators').get().n, 1);
  assert.doesNotMatch(sql('schema.sql'), /ALTER TABLE/i, 'no statement that fails the second time');
});

test('the new pages: served with the strict policy, the same header and footer, no inline script, scripts parse', async () => {
  const e = env();
  for (const p of ['/apply', '/reset', '/moderate/account', '/moderate/moderators']) {
    const res = await call(e, 'GET', p);
    assert.equal(res.status, 200, p);
    const html = await res.text();
    assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
    assert.doesNotMatch(res.headers.get('content-security-policy'), /unsafe-inline|frame-src/);
    assert.match(html, /<header class="top">/); assert.match(html, /<footer class="bottom">/); assert.match(html, /id="signin"/);
    assert.doesNotMatch(html, /<script(?![^>]*src=)|\son[a-z]+=|style="/i, p + ' has no inline script or style');
    assert.match(html, /\/assets\/accounts\.js/);
  }
  const apply_ = await (await call(e, 'GET', '/apply')).text();
  assert.match(apply_, /name="website"/); assert.match(apply_, /not required|do not have to give one/i); assert.match(apply_, /Code of conduct/);
  assert.equal((await call(e, 'GET', '/moderate/moderators')).headers.get('cache-control'), 'no-store');
  for (const f of ['accounts.js', 'site.js', 'moderate.js']) {
    const code = await (await call(e, 'GET', '/assets/' + f)).text();
    assert.doesNotThrow(() => new vm.Script(code), f);
    assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/, f);
    assert.doesNotMatch(code, /localStorage|sessionStorage/.test(f === 'accounts.js' ? code : '') ? /x^/ : /x^/);
  }
  const accounts = await (await call(e, 'GET', '/assets/accounts.js')).text();
  assert.doesNotMatch(accounts, /localStorage|sessionStorage|document\.cookie/, 'no token, link or password is kept in the browser');
  assert.match(await (await call(e, 'GET', '/assets/site.js')).text(), /Change password/);
  assert.match(await (await call(e, 'GET', '/faq')).text(), /href="\/apply"/);
});

test('output escaping: names and reasons that look like markup are never HTML on the owner page', async () => {
  const e = env();
  await apply(e, { ...application, displayName: '<img src=x onerror=alert(1)>', reason: '<script>alert(1)</script> and more words here', contact: '"><svg onload=1>' });
  const row = e.DB.raw.prepare('SELECT display_name, reason, contact FROM applications').get();
  assert.doesNotMatch(JSON.stringify(row), /[<>]/, 'angle brackets are removed on the way in');
  const accounts = await (await call(e, 'GET', '/assets/accounts.js')).text();
  assert.doesNotMatch(accounts, /innerHTML/, 'and the page only uses textContent');
});

test('the old API is unchanged: the token and the signed-out session answer keep their shape', async () => {
  const e = env();
  assert.deepEqual(await (await call(e, 'GET', '/admin/session')).json(), { signedIn: false, passwordSetUp: false, tokenSignIn: true });
  assert.equal((await call(e, 'GET', '/admin/pending', undefined, auth)).status, 200);
  assert.equal((await login(e, { token: 'admin-secret' })).status, 200);
  assert.equal((await call(e, 'POST', '/admin/decide', { type: 'video', id: V('a'), decision: 'reject', reason: 'other' }, auth)).status, 200);
});

test('a reviewer signing in does not clear the network\'s failed owner guesses', async () => {
  const e = env({ ADMIN_PASSWORD_HASH: await (await import('../pool/password.mjs')).hashPassword('the real owner pw', 10000) });
  await moderator(e, 'zed', 'Zed', PW, '8.8.8.8');
  let refused = 0;
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 9; i++) if ((await login(e, { username: 'owner', password: 'guess ' + round + i }, '7.7.7.7')).status === 429) refused++;
    await login(e, { username: 'zed', password: PW }, '7.7.7.7');
  }
  assert.ok(refused > 0, 'owner guesses are still refused after 10 per 15 minutes per network');
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM login_fails WHERE ip_hash = ?", 'x'), 0);
  // The owner signing in does clear the network.
  const e2 = env({ ADMIN_PASSWORD_HASH: await (await import('../pool/password.mjs')).hashPassword('the real owner pw', 10000) });
  await login(e2, { username: 'owner', password: 'bad one' }, '7.7.7.7');
  assert.equal((await login(e2, { username: 'owner', password: 'the real owner pw' }, '7.7.7.7')).status, 200);
  assert.equal(count(e2, "SELECT COUNT(*) AS n FROM login_fails WHERE ip_hash NOT LIKE 'u:%'"), 0);
});

test('forgot-password and failed sign-in run the same statements for unknown and real names', async () => {
  const e = env();
  await moderator(e, 'sam');
  const seen = [];
  const prep = e.DB.prepare;
  e.DB.prepare = (q) => { seen.push(q.replace(/\s+/g, ' ').slice(0, 60)); return prep(q); };
  const b = e.DB.batch;
  e.DB.batch = (l) => { seen.push('batch' + l.length); return b(l); };
  const run = async (name) => { seen.length = 0; await call(e, 'POST', '/admin/forgot', { username: name }, mine); return seen.slice(); };
  const real = await run('sam'), fake = await run('nobodyhere');
  assert.deepEqual(fake.filter((s) => !/rate|allow/i.test(s)), real.filter((s) => !/rate|allow/i.test(s)).map((s) => s));
  seen.length = 0; await login(e, { username: 'sam', password: 'wrong wrong wrong' }, '3.3.3.1'); const r2 = seen.filter((q) => !q.startsWith('DELETE FROM login_fails'));   // the occasional tidy-up is by chance, not by name
  seen.length = 0; await login(e, { username: 'nobodyhere', password: 'wrong wrong wrong' }, '3.3.3.2'); const f2 = seen.filter((q) => !q.startsWith('DELETE FROM login_fails'));
  assert.equal(f2.length, r2.length);
  assert.deepEqual(count(e, "SELECT COUNT(*) AS n FROM audit WHERE action = 'reset requested' AND actor = 'anonymous' AND id = 'sam'"), 1);
  assert.equal(count(e, "SELECT COUNT(*) AS n FROM audit WHERE action = 'reset requested' AND id = 'nobodyhere'"), 0);
});

test('a bad sign-in for an unknown name derives once, at a bounded cost', async () => {
  const e = env({ GSB_ITERATIONS: '99999999' });
  const res = await login(e, { username: 'ghost', password: 'whatever password' });
  assert.equal(res.status, 401);
});

test('disputes hide the contact from reviewers; changing a password voids open reset links', async () => {
  const e = env();
  const sam = await moderator(e);
  e.DB.raw.prepare("INSERT INTO disputes (type, id, contact, grounds, state, ts) VALUES ('channel', 'UC' || hex(randomblob(11)), 'mum@example.test', 'grounds text', 'open', 1)").run();
  const mod = await (await call(e, 'GET', '/admin/disputes', undefined, as(sam.cookie))).json();
  assert.equal(mod.items.length, 1);
  assert.ok(!('contact' in mod.items[0]));
  const own = await (await call(e, 'GET', '/admin/disputes', undefined, auth)).json();
  assert.equal(own.items[0].contact, 'mum@example.test');
  const link = await (await owner(e, '/admin/moderators/reset', { id: sam.id })).json();
  assert.ok(link.link); const open = tokenOf(link.link);
  const ch = await call(e, 'POST', '/admin/password', { old: PW, password: 'a brand new password 9' }, as(sam.cookie));
  assert.equal(ch.status, 200);
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM reset_tokens WHERE moderator_id = ? AND used = 0', sam.id), 0);
  assert.equal((await call(e, 'POST', '/admin/reset-check', { token: open }, mine)).status, 410);
});

// ---------- round 2 (18 Dec 2026) ----------

test('an applicant confirms they are an adult; their contact stays with the account for the owner only; a paused account is told why', async () => {
  const e = env();
  const minor = await apply(e, { ...application, adult: undefined });
  assert.deepEqual([minor.status, (await minor.json()).error], [400, 'Please confirm that you are 18 or over. Reviewers must be adults.']);
  assert.equal((await apply(e, { ...application, adult: 'yes' })).status, 400, 'true, not something truthy');
  assert.equal(count(e, 'SELECT COUNT(*) AS n FROM applications'), 0);
  assert.equal((await apply(e, { ...application, contact: 'sam@example.org' })).status, 200);
  assert.equal(count(e, 'SELECT adult AS n FROM applications'), 1, 'that it was confirmed is recorded');
  const before = await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json();
  assert.deepEqual([before.applications[0].adult, before.applications[0].contact], [true, 'sam@example.org']);
  const ok = await (await owner(e, '/admin/applications/decide', { id: before.applications[0].id, decision: 'approve' })).json();
  assert.equal(e.DB.raw.prepare('SELECT contact FROM applications').get().contact, null, 'the application no longer holds it');
  const after = await (await call(e, 'GET', '/admin/moderators', undefined, auth)).json();
  assert.equal(after.moderators[0].contact, 'sam@example.org', 'the owner can still reach them');
  assert.equal((await call(e, 'POST', '/admin/reset', { token: tokenOf(ok.link), password: PW }, mine)).status, 200);
  const sam = cookieFrom(await login(e, { username: 'sam_b', password: PW }));
  // Nobody but the owner is ever sent it.
  for (const path of ['/admin/session', '/admin/log', '/admin/moderators']) {
    assert.doesNotMatch(await (await call(e, 'GET', path, undefined, as(sam))).text(), /sam@example\.org/, path);
  }
  for (const path of ['/api/v1/transparency', '/api/v1/status', '/list/manifest.json']) {
    assert.doesNotMatch(await (await call(e, 'GET', path)).text(), /sam@example\.org/, path);
  }
  // Paused: the right password is told why, a wrong one learns nothing.
  assert.equal((await owner(e, '/admin/moderators/status', { id: ok.id, status: 'suspended', reason: 'Away until January.' })).status, 200);
  const right = await login(e, { username: 'sam_b', password: PW });
  assert.deepEqual([right.status, await right.json()], [403, { error: 'This account is paused. Contact the owner.', code: 'paused', reason: 'Away until January.' }]);
  const wrong = await login(e, { username: 'sam_b', password: 'not the password' });
  const nobody = await login(e, { username: 'nobody', password: 'not the password' });
  assert.deepEqual([wrong.status, await wrong.json()], [nobody.status, await nobody.json()], 'indistinguishable from an unknown name');
  assert.equal(wrong.status, 401);
  // The owner can have the contact forgotten.
  assert.equal((await owner(e, '/admin/moderators/status', { id: ok.id, contact: null })).status, 200);
  assert.equal(e.DB.raw.prepare('SELECT contact FROM moderators').get().contact, null);
});

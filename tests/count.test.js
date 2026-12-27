// SPDX-License-Identifier: GPL-3.0-only
// The anonymous daily count: what is sent, when, and that nothing goes before a parent has opened the app.
const test = require('node:test');
const assert = require('node:assert');
const GT = require('../clients/tizen/panel.js');
require('../clients/tizen/count.js');

const store = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });
const at = (d, h = 12) => new Date(d + 'T' + String(h).padStart(2, '0') + ':00:00').getTime();
const AGENT = 'Mozilla/5.0 (SMART-TV; Linux; Tizen 9.0) Cobalt/25';
function tv(settings = {}, device = {}) {
  const s = store(), sent = [], answer = { ok: true, status: 200 };
  const run = (now) => GT.countSend('https://pool.test/', { store: s, settings, device, backupOn: false, now, version: '1.1.0', agent: AGENT,
    fetch: async (url, init) => { sent.push({ url, init, body: JSON.parse(init.body) }); if (answer.dead) throw new Error('offline'); return answer; } });
  return { s, sent, answer, run };
}

test('nothing is sent before a parent has opened the app, or when it is switched off', async () => {
  const a = tv();
  assert.equal(await a.run(at('2027-01-04')), 'not-started');
  const off = tv();
  GT.countAnswer(off.s, true);
  GT.countAnswer(off.s, false);
  assert.equal(await off.run(at('2027-01-04')), 'off');
  assert.equal(a.sent.length + off.sent.length, 0);
});

test('one count a day; first, week and month come from the dates on the TV; no ID is sent', async () => {
  const a = tv();
  a.s.setItem('yt-guardian-install', 'f'.repeat(32));
  GT.countAnswer(a.s, true);
  assert.equal(await a.run(at('2027-01-04')), 'counted'); // a Monday
  assert.equal(a.sent[0].url, 'https://pool.test/api/v1/count');
  assert.equal(a.sent[0].init.credentials, 'omit');
  assert.deepEqual(a.sent[0].body, { client: 'guardiantube', version: '1.1.0', first: true, week: true, month: true, tizen: '9.0',
    features: { share: false, words: false, backup: false, shorts: true, blocks: '0' } });
  assert.equal(await a.run(at('2027-01-04', 22)), 'not-due');
  const flags = async (d) => { assert.equal(await a.run(at(d)), 'counted'); const b = a.sent[a.sent.length - 1].body; return [b.first, b.week, b.month]; };
  assert.deepEqual(await flags('2027-01-05'), [false, false, false]);
  assert.deepEqual(await flags('2027-01-10'), [false, false, false]); // Sunday of the same week
  assert.deepEqual(await flags('2027-01-11'), [false, true, false]);
  assert.deepEqual(await flags('2027-02-01'), [false, true, true]);
  assert.ok(!JSON.stringify(a.sent).includes('ffff'));
  assert.equal(await a.run(at('2020-01-01')), 'not-due', 'a TV whose clock is not set is not counted');
});

test('a failure waits an hour, a refusal a day, and neither uses up the first count', async () => {
  const a = tv(), T = at('2027-01-04', 1), H = 3600000;
  GT.countAnswer(a.s, true);
  a.answer.dead = true;
  assert.equal(await a.run(T), 'failed');
  assert.equal(await a.run(T + H / 2), 'not-due');
  a.answer.dead = false; a.answer.ok = false; a.answer.status = 429;
  assert.equal(await a.run(T + 2 * H), 'failed');
  assert.equal(await a.run(T + 20 * H), 'not-due');
  a.answer.ok = true;
  assert.equal(await a.run(T + 27 * H), 'counted');
  assert.equal(a.sent[2].body.first, true);
  const full = tv(); GT.countAnswer(full.s, true); full.s.setItem = () => { throw new Error('full'); };
  assert.equal(await full.run(T), 'failed');
  assert.equal(full.sent.length, 0, 'a TV that cannot note the count does not send it');
});

test('feature counts: part of the one switch, but not for a TV counted under the older wording; once a month, yes/no and a rough size only', async () => {
  const device = { words: ['secretword'], block: ['UC' + 'a'.repeat(22)], profiles: { k: { block: Array(9).fill('UC' + 'b'.repeat(22)), words: [] } }, shorts: true };
  const none = tv({}, device); none.s.setItem('yt-guardian-count', '{"told":true}'); await none.run(at('2027-01-04'));
  assert.equal(none.sent[0].body.features, undefined);
  GT.countAnswer(none.s, false); GT.countAnswer(none.s, true); await none.run(at('2027-01-05'));
  assert.ok(none.sent[1].body.features, 'switched off and on again: both');
  const older = tv({ sendFeatures: true }, device); older.s.setItem('yt-guardian-count', '{"told":true}'); await older.run(at('2027-01-04'));
  assert.ok(older.sent[0].body.features, 'a parent who had switched feature counts on keeps them');
  const fresh = tv({}, device); GT.countStart(fresh.s, at('2027-01-03')); await fresh.run(at('2027-01-05'));
  assert.ok(fresh.sent[0].body.features, 'a new install');
  const a = tv({ share: true }, device); GT.countAnswer(a.s, true);
  await a.run(at('2027-01-04')); await a.run(at('2027-01-05')); await a.run(at('2027-02-05'));
  assert.deepEqual(a.sent.map((x) => x.body.features), [{ share: true, words: true, backup: false, shorts: false, blocks: '10-49' }, undefined, { share: true, words: true, backup: false, shorts: false, blocks: '10-49' }]);
  assert.ok(!/secretword|UCa|UCb/.test(JSON.stringify(a.sent)));
  assert.equal(GT.countFeatures({}, {}, false).blocks, '0');
});

test('a no that cannot be written down, or a damaged record, never leaves an older yes standing', async () => {
  const a = tv(), T = at('2027-01-04');
  GT.countAnswer(a.s, true);
  const real = a.s.setItem;
  a.s.setItem = () => { throw new Error('full'); };
  assert.equal(GT.countAnswer(a.s, false), false);
  a.s.setItem = real;
  assert.equal(await a.run(T), 'not-started');
  GT.countAnswer(a.s, false);
  assert.equal(GT.countOff(a.s), true);
  a.s.setItem('yt-guardian-count', '{"told":tr');
  assert.equal(await a.run(T), 'not-started');
  assert.equal(a.sent.length, 0);
});

test('a TV with almost no room left is counted once, not every hour as a new TV', async () => {
  for (let room = 30; room < 320; room += 10) {
    const a = tv(), T = at('2027-01-04', 1), real = a.s.setItem;
    GT.countAnswer(a.s, true);
    a.s.setItem = function (k, v) { if (v.length > room) throw new Error('full'); real.call(this, k, v); };
    for (let h = 0; h < 4; h++) await a.run(T + h * 3600000);
    assert.ok(a.sent.length <= 1, room + ' characters of room: ' + a.sent.length + ' sent');
  }
});

test('days are UTC, as on the service, so week and month land where the TV meant', async () => {
  const a = tv(), utc = (t) => Date.parse(t);
  GT.countAnswer(a.s, true);
  await a.run(utc('2027-01-31T21:30:00Z')); // already Monday 1 February in Sydney; still Sunday 31 January for the service
  await a.run(utc('2027-02-01T21:30:00Z'));
  assert.deepEqual(a.sent.map((x) => [x.body.week, x.body.month]), [[true, true], [true, true]]);
});

test('the start is noted once, and the first count waits 24 hours', async () => {
  const a = tv(), T = at('2027-01-04');
  assert.equal(GT.countStart(a.s, at('2020-01-01')), false, 'not while the clock is wrong');
  assert.equal(GT.countStart(a.s, T), true);
  assert.equal(GT.countStart(a.s, T + 5000), false, 'once');
  assert.equal(await a.run(T + 1000), 'not-due');
  assert.equal(await a.run(at('2027-01-05', 11)), 'not-due', 'a new date is not enough');
  assert.equal(await a.run(at('2027-01-05')), 'counted');
  const early = tv(); GT.countStart(early.s, at('2027-03-01'));
  assert.equal(await early.run(T), 'not-due', 'noted by a clock that was ahead');
  assert.equal(await early.run(at('2027-01-05', 11)), 'not-due');
  assert.equal(await early.run(at('2027-01-05')), 'counted');
  const no = tv(); GT.countStart(no.s, T); GT.countAnswer(no.s, false);
  assert.equal(GT.countStart(no.s, T), false);
  assert.equal(await no.run(at('2027-01-05')), 'off');
  assert.equal(no.sent.length, 0);
});

test('the settings row: one switch, on by default, gone without a service', () => {
  const row = (s, id) => GT.settingsRows({ poolOn: true, ...s }, 'a', true, 0, 'shared').find((r) => r.id === id);
  assert.equal(row({}, 'sendCounts').box, 'on');
  assert.equal(row({ sendCounts: false }, 'sendCounts').box, 'off');
  assert.deepEqual([row({}, 'sendCounts').subtitle, row({ sendCounts: false }, 'sendCounts').subtitle], ['On', 'Off']);
  assert.equal(row({}, 'sendFeatures'), undefined);
  assert.equal(row({ poolOn: false }, 'sendCounts'), undefined);
});

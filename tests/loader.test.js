// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const { createHash } = require('node:crypto');
const GT = require('../clients/tizen/loader.js');

const ID = 'UC' + 'a'.repeat(22);
const store = (init = {}) => ({ data: { ...init }, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } });
const list = JSON.stringify({ schema: 1, version: 'v2', channels: { [ID]: { categories: ['violence_horror'], action: 'block' }, junk: {} } });
const manifest = (over) => JSON.stringify({ schema: 1, version: 'v2', file: 'rules-v1.json', sha256: createHash('sha256').update(list).digest('hex'), ...over });
const env = (s, files) => ({ store: s, now: 2e12, parse: JSON.parse,
  fetch: async (url) => { const body = files[url.split('?')[0].split('/').pop()]; return { ok: body !== undefined, status: 404,
    text: async () => body }; } });

test('first download is verified, cleaned and cached; next check is hours later', async () => {
  const s = store();
  const e = env(s, { 'manifest.json': manifest(), 'rules-v1.json': list });
  assert.equal(await GT.updateList('https://x/data', e), 'updated');
  const rules = GT.loadRules(s, null);
  assert.deepEqual(Object.keys(rules.channels), [ID]);
  assert.equal(GT.decide(ID, rules), 'block');
  assert.equal(await GT.updateList('https://x/data', e), 'not-due');
  assert.equal(await GT.updateList('https://x/data', { ...e, now: 3e12 }), 'current');
});

test('a bad checksum, bad JSON or no network keeps the cached list', async () => {
  const old = JSON.stringify({ schema: 1, version: 'v1', channels: {} });
  for (const files of [{ 'manifest.json': manifest({ sha256: '00' }), 'rules-v1.json': list }, { 'manifest.json': '{nope' }, {}]) {
    const s = store({ 'yt-guardian-list': old });
    assert.equal(await GT.updateList('https://x/data', env(s, files)), 'failed');
    assert.equal(s.data['yt-guardian-list'], old);
  }
});

test('settings: device beats built-in, corrupt storage falls back, built-in list URL must be https', () => {
  const built = { mode: 'approved', allow: [ID, 'nonsense'], listUrl: 'http://insecure' };
  const a = GT.loadRules(store(), built);
  assert.deepEqual([a.mode, a.allow, a.listUrl], ['approved', [ID], null]);
  assert.equal(GT.loadRules(store({ 'yt-guardian-settings': '{"mode":"blocklist"}' }), built).mode, 'blocklist');
  assert.equal(GT.loadRules(store({ 'yt-guardian-settings': '{bad' }), built).mode, 'approved');
});

test('the built-in SHA-256 matches Node, across block boundaries and non-ASCII', () => {
  for (const text of ['', 'abc', 'é🦖'.repeat(20), 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), list]) {
    assert.equal(GT.sha256(text), createHash('sha256').update(text).digest('hex'), `length ${text.length}`);
  }
});

test('a bad built-in PIN does not hide the one chosen on the TV', () => {
  const store = { getItem: (k) => (k === 'yt-guardian-settings' ? '{"pin":"2222"}' : null) };
  assert.equal(GT.loadSettings(store, { pin: '123' }).pin, '2222');
});

const VID = 'abcDEF_-123';

test('the videos in a list are kept only when well formed; counts and age are reported', async () => {
  const body = JSON.stringify({ schema: 1, version: 'v2', channels: {}, videos: {
    [VID]: { action: 'block', categories: ['violence_horror', 7] }, short: { categories: ['violence_horror'] },
    ['x'.repeat(11)]: { categories: 'violence_horror' } } });
  const s = store();
  const e = env(s, { 'manifest.json': manifest({ sha256: createHash('sha256').update(body).digest('hex') }), 'rules-v1.json': body });
  assert.equal(await GT.updateList('https://x/data', e), 'updated');
  assert.deepEqual(GT.loadRules(s, null).videos, { [VID]: { action: 'block', categories: ['violence_horror'] } });
  assert.deepEqual(GT.listInfo(s), { version: 'v2', channels: 0, videos: 1, checked: 2e12 });
});

test('a list cached without videos still works, and is fetched again even at the same version', async () => {
  const old = JSON.stringify({ schema: 1, version: 'v2', channels: { [ID]: { categories: ['violence_horror'], action: 'block' } } });
  const s = store({ 'yt-guardian-list': old });
  const rules = GT.loadRules(s, null);
  assert.deepEqual(rules.videos, {});
  assert.equal(GT.decide(ID, rules), 'block');
  assert.equal(await GT.updateList('https://x/data', env(s, { 'manifest.json': manifest(), 'rules-v1.json': list })), 'updated');
  assert.equal(await GT.updateList('https://x/data', { ...env(s, { 'manifest.json': manifest() }), now: 3e12 }), 'current');
});

test('checked on demand at start, otherwise after a quarter of an hour', async () => {
  const s = store();
  const e = env(s, { 'manifest.json': manifest(), 'rules-v1.json': list });
  await GT.updateList('https://x/data', e);
  assert.equal(await GT.updateList('https://x/data', { ...e, force: true }), 'current');
  assert.equal(await GT.updateList('https://x/data', { ...e, now: e.now + 10 * 60e3 }), 'not-due');
  assert.equal(await GT.updateList('https://x/data', { ...e, now: e.now + 14 * 60e3 }), 'current');
});

// ---- Storage, cache and list handling ----
const mem = (init = {}) => ({ data: { ...init }, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); },
  removeItem(k) { delete this.data[k]; } });
const big = (n, version) => {
  const channels = {};
  for (let i = 0; i < n; i++) channels['UC' + String(i).padStart(22, 'x')] = { categories: ['violence_horror'], action: 'block' };
  return JSON.stringify({ schema: 1, version, channels, videos: {} });
};
const served = (body, version) => ({ 'manifest.json': JSON.stringify({ schema: 1, version, file: 'rules-v1.json',
  sha256: createHash('sha256').update(body).digest('hex') }), 'rules-v1.json': body });
const HOUR = 3600e3;

test('a shared list that shrank to under half is held back for 24 hours, then accepted', async () => {
  const s = mem();
  const at = (now, files, force = true) => GT.updateList('https://x/', { ...env(s, files), now, force });
  assert.equal(await at(2e12, served(big(10, 'v1'), 'v1')), 'updated');
  const small = served(big(4, 'v2'), 'v2');
  assert.equal(await at(2e12 + HOUR, small), 'held');
  assert.equal(GT.listInfo(s).channels, 10, 'the list in use stays');
  assert.equal(GT.listState(s, 2e12 + 2 * HOUR).held, 2e12 + 25 * HOUR);
  assert.equal(await at(2e12 + 23 * HOUR, small), 'held');
  assert.equal(await at(2e12 + 26 * HOUR, small), 'updated');
  assert.equal(GT.listInfo(s).channels, 4);
  assert.equal(GT.listState(s, 2e12 + 27 * HOUR).held, 0);
  // A modest change is taken at once, and a list that grows back clears the hold.
  assert.equal(await at(2e12 + 30 * HOUR, served(big(3, 'v3'), 'v3')), 'updated');
  const t = mem();
  const at2 = (now, files) => GT.updateList('https://x/', { ...env(t, files), now, force: true });
  await at2(2e12, served(big(10, 'v1'), 'v1'));
  assert.equal(await at2(2e12 + HOUR, served(big(2, 'v2'), 'v2')), 'held');
  assert.equal(await at2(2e12 + 2 * HOUR, served(big(9, 'v3'), 'v3')), 'updated');
  assert.equal(GT.listState(t, 2e12 + 3 * HOUR).held, 0);
});

test('a list too big to store is not downloaded again every few minutes', async () => {
  const s = mem();
  const set = s.setItem;
  s.setItem = function (k, v) { if (k === 'yt-guardian-list' && String(v).length > 400) throw new Error('QuotaExceededError'); set.call(this, k, v); };
  let downloads = 0;
  const files = served(big(50, 'v9'), 'v9');
  const at = (now) => GT.updateList('https://x/', { store: s, now, parse: JSON.parse, force: true,
    fetch: async (url) => { const name = url.split('?')[0].split('/').pop(); if (name !== 'manifest.json') downloads++;
      return { ok: true, status: 200, text: async () => files[name] }; } });
  assert.equal(await at(2e12), 'too-big');
  assert.equal(downloads, 1);
  assert.equal(await at(2e12 + 5 * 60e3), 'too-big');
  assert.equal(await at(2e12 + 30 * 60e3), 'too-big');
  assert.equal(downloads, 1, 'no second download inside the first hour');
  assert.equal(GT.listState(s, 2e12 + 60e3).tooBig, 2e12 + HOUR);
  assert.equal(await at(2e12 + HOUR + 1), 'too-big');
  assert.equal(downloads, 2);
  assert.equal(await at(2e12 + 3 * HOUR), 'too-big');
  assert.equal(downloads, 2, 'then six hours');
  assert.ok(Number(s.getItem('yt-guardian-checked')) > 0, 'the check is recorded, so the timer does not retry at once');
});

test('a clock set back ends the pause, the unlocked menus and a grown-up grant, and caps a PIN lock-out', () => {
  const now = 2e12;
  const s = mem({ 'yt-guardian-settings': JSON.stringify({ pausedUntil: now + HOUR, words: ['gore'] }) });
  const session = mem({ 'yt-guardian-unlocked': '{"who":"x","until":9e12}', 'yt-guardian-grownup': '{"key":"k","until":9e12}' });
  assert.equal(GT.clockGuard(s, session, now), false);
  assert.equal(GT.loadRules(s, null, now).paused, true);
  assert.equal(GT.clockGuard(s, session, now + 60e3), false, 'time moving on is fine');
  assert.equal(GT.clockGuard(s, session, now - 2 * 60e3), false, 'a couple of minutes back is a clock correction');
  s.setItem('yt-guardian-locked-until', String(now + 50 * HOUR));
  assert.equal(GT.clockGuard(s, session, now - 3 * HOUR), true);
  assert.ok(!GT.loadRules(s, null, now - 3 * HOUR).paused, 'the pause is over');
  assert.equal(GT.loadDevice(s).pausedUntil, undefined);
  assert.deepEqual(GT.loadDevice(s).words, ['gore'], 'nothing else is touched');
  assert.equal(session.getItem('yt-guardian-unlocked'), null);
  assert.equal(session.getItem('yt-guardian-grownup'), null);
  assert.equal(Number(s.getItem('yt-guardian-locked-until')), now - 3 * HOUR + HOUR);
  assert.equal(GT.clockGuard(s, session, now - 3 * HOUR + 1000), false, 'the new time is then the truth: the app never sticks');
  // A pause stored with longer to run than a pause lasts is not a pause.
  const far = mem({ 'yt-guardian-settings': JSON.stringify({ pausedUntil: now + 5 * HOUR }) });
  assert.ok(!GT.loadRules(far, null, now).paused);
});

test('cleared storage: strictest rules for everyone until a PIN is set, and the app says it is a new or reset install', () => {
  const empty = GT.loadSettings(mem(), null);
  assert.equal(empty.fresh, true);
  assert.equal(empty.hasPin, false);
  for (const w of GT.STARTER_WORDS.young) assert.ok(empty.words.includes(w), w);
  const set = GT.loadSettings(mem({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) }), null);
  assert.equal(set.fresh, false);
  // A build with the family's PIN inside it, on a TV whose own storage has gone.
  assert.equal(GT.loadSettings(mem(), { pin: '2580', block: [ID] }).fresh, true);
  assert.equal(GT.loadSettings(mem({ 'yt-guardian-settings': JSON.stringify({ guide: true }) }), { pin: '2580' }).fresh, false);
});

test('an existing plain PIN still works; a hashed one is preferred; a bad record is ignored', () => {
  const pure = require('../clients/tizen/purecrypto.js');
  const rec = pure.pinRecord('2580', '00112233445566778899aabbccddeeff');
  assert.ok(pure.pinCheck(rec, '2580') && !pure.pinCheck(rec, '2581') && !pure.pinCheck(rec, ''));
  assert.equal(rec.hash, require('node:crypto').pbkdf2Sync('guardiantube-pin:2580', Buffer.from(rec.salt, 'hex'), rec.rounds, 32, 'sha256').toString('hex'));
  const of = (device, base) => GT.loadSettings(mem({ 'yt-guardian-settings': JSON.stringify(device) }), base);
  assert.equal(of({ pin: '1379' }, null).pin, '1379');
  assert.equal(of({ pin: '1379' }, null).hasPin, true);
  assert.deepEqual(of({ pinHash: rec, pin: '1379' }, null).pinHash, rec);
  assert.equal(of({ pinHash: rec }, { pin: '0000' }).pin, undefined, 'never both');
  assert.equal(of({ pinHash: { salt: 'zz', hash: 'x' } }, { pin: '4682' }).pin, '4682');
  assert.deepEqual(of({ a: 1 }, { pinHash: rec }).pinHash, rec);
  assert.ok(!JSON.stringify(rec).includes('2580'));
});

test('filter faults are counted with the date they began, shown once, and cleared by the parent', () => {
  const s = mem();
  assert.equal(GT.faults(s).n, 0);
  GT.faultsAdd(s, 2, 1000);
  GT.faultsAdd(s, 3, 5000);
  assert.deepEqual(GT.faults(s), { n: 5, since: 1000, last: 5000, told: false });
  GT.faultsTold(s);
  assert.equal(GT.faults(s).told, true);
  GT.faultsClear(s);
  assert.equal(GT.faults(s).n, 0);
});

// ---- Refresh and fallback behaviour ----
const idOf = (type, id) => JSON.stringify({ identityType: type, effectiveObfuscatedGaiaId: id });
const KEYS = { kid: GT.sha256('kid-1'), teen: GT.sha256('teen-1'), adult: GT.sha256('adult-1') };
const ALLCATS = ['low_quality_synthetic', 'adult_themes', 'violence_horror', 'adult_humour_language', 'dangerous_behaviour'];
const family2 = (extra) => ({ pin: '2597', switchPin: true, categories: [], shorts: true, ageBand: 'teen',
  profiles: { [KEYS.kid]: { categories: ALLCATS, shorts: false, ageBand: 'young' },
    [KEYS.teen]: { categories: ['adult_themes'], shorts: true, ageBand: 'teen', words: [] } }, ...extra });
const as = (s, type, id) => { s.setItem(GT.identityKey, idOf(type, id)); return GT.profileSwitch(s, null); };
const shortsNow = (s) => GT.loadSettings(s, null).shorts;

test('PIN to switch to a looser profile: looser is held, equal or stricter never is, and it survives a restart', () => {
  const s = mem({ 'yt-guardian-settings': JSON.stringify(family2()) });
  assert.equal(as(s, 'UNICORN_CHILD', 'kid-1'), null, 'the first profile seen is never held');
  assert.equal(shortsNow(s), false);
  const held = as(s, 'CORE_ID', 'adult-1');
  assert.equal(held.key, KEYS.kid, 'child to adult: the child\'s rules stay');
  assert.equal(shortsNow(s), false);
  assert.deepEqual(GT.loadSettings(s, null).categories.slice().sort(), ALLCATS.slice().sort());
  assert.equal(GT.loadSettings(s, null).heldAs.key, KEYS.kid);
  // "Restart": everything is read again from storage, and asking twice changes nothing (no loop).
  const before = s.getItem('yt-guardian-switch');
  assert.equal(as(s, 'CORE_ID', 'adult-1').key, KEYS.kid);
  assert.equal(s.getItem('yt-guardian-switch'), before);
  // On to another looser profile: still the strictest one's rules.
  assert.equal(as(s, 'UNICORN_CHILD', 'teen-1').key, KEYS.kid);
  assert.equal(shortsNow(s), false);
  // Back to the child: its own rules, nothing held.
  assert.equal(as(s, 'UNICORN_CHILD', 'kid-1'), null);
  assert.equal(GT.loadSettings(s, null).heldAs, null);
  // The PIN at the settings door gives the profile its own rules, until the profile changes again.
  as(s, 'CORE_ID', 'adult-1');
  assert.equal(GT.switchLift(s, null), true);
  assert.equal(shortsNow(s), true);
  assert.equal(as(s, 'CORE_ID', 'adult-1'), null);
  assert.equal(GT.switchLift(s, null), false, 'nothing held: nothing to lift');
  // Adult to child is stricter: never asks. Teen to adult here is looser only in the teen's one category.
  assert.equal(as(s, 'UNICORN_CHILD', 'kid-1'), null);
  assert.equal(shortsNow(s), false);
  assert.equal(GT.looser({ categories: ['a'], words: ['x'], shorts: false }, { categories: ['a'], words: ['x'], shorts: false }), false);
  assert.equal(GT.looser({ categories: ['a', 'b'], words: ['x', 'y'], shorts: false }, { categories: ['a'], words: ['x'], shorts: true }), false);
  assert.equal(GT.looser({ categories: [], words: ['x'], shorts: false }, { categories: ['a'], words: ['x'], shorts: false }), true);
  assert.equal(GT.looser({ categories: ['a'], words: [], shorts: false }, { categories: ['a'], words: ['x'], shorts: false }), true);
  assert.equal(GT.looser({ categories: ['a'], words: ['x'], shorts: true }, { categories: ['a'], words: ['x'], shorts: false }), true);
});

test('the profile guard never traps a TV: no PIN or switched off behaves as before; damage or a fault keeps the stricter rules', () => {
  const noPin = family2();
  delete noPin.pin;
  const s = mem({ 'yt-guardian-settings': JSON.stringify(noPin) });
  as(s, 'UNICORN_CHILD', 'kid-1');
  assert.equal(as(s, 'CORE_ID', 'adult-1'), null, 'no PIN: nobody could lift it, so nothing is held');
  assert.equal(shortsNow(s), true);
  const off = mem({ 'yt-guardian-settings': JSON.stringify(family2({ switchPin: false })) });
  as(off, 'UNICORN_CHILD', 'kid-1');
  assert.equal(as(off, 'CORE_ID', 'adult-1'), null);
  assert.equal(shortsNow(off), true);
  // Turned off while a profile was held: that profile's own rules at once.
  const t = mem({ 'yt-guardian-settings': JSON.stringify(family2()) });
  as(t, 'UNICORN_CHILD', 'kid-1'); as(t, 'CORE_ID', 'adult-1');
  assert.equal(shortsNow(t), false);
  t.setItem('yt-guardian-settings', JSON.stringify(family2({ switchPin: false })));
  assert.equal(shortsNow(t), true);
  // Damaged record: the strictest of everything until the PIN is given.
  for (const bad of ['{', '[]', '"x"', '{"actual":{"type":"A"},"as":5}', 'null']) {
    const d = mem({ 'yt-guardian-settings': JSON.stringify(family2()), 'yt-guardian-switch': bad });
    d.setItem(GT.identityKey, idOf('CORE_ID', 'adult-1'));
    assert.doesNotThrow(() => GT.profileSwitch(d, null), bad);
    const got = GT.loadSettings(d, null);
    if (bad !== 'null') {
      assert.equal(got.shorts, false, bad);
      assert.deepEqual(got.categories.slice().sort(), ALLCATS.slice().sort(), bad);
      assert.equal(GT.switchLift(d, null), true);
      assert.equal(shortsNow(d), true, 'the PIN puts it right');
    }
  }
  // Signed out between two profiles: not a profile change, and already the strictest.
  const u = mem({ 'yt-guardian-settings': JSON.stringify(family2()) });
  as(u, 'UNICORN_CHILD', 'kid-1');
  u.removeItem(GT.identityKey);
  assert.equal(GT.profileSwitch(u, null), null);
  assert.equal(as(u, 'CORE_ID', 'adult-1').key, KEYS.kid, 'the child\'s rules are still the ones to beat');
});

test('a pause ends when the profile changes, and can be shorter than two hours', () => {
  const now = Date.now();
  const s = mem({ 'yt-guardian-settings': JSON.stringify(family2()) });
  as(s, 'CORE_ID', 'adult-1');
  const d = GT.loadDevice(s);
  d.pausedUntil = now + 15 * 60e3;
  GT.saveDevice(s, d);
  assert.equal(GT.loadRules(s, null, now).paused, true);
  as(s, 'CORE_ID', 'adult-1');
  assert.equal(GT.loadRules(s, null, now).paused, true, 'the same profile: the pause goes on');
  as(s, 'UNICORN_CHILD', 'kid-1');
  assert.equal(GT.loadDevice(s).pausedUntil, undefined);
  assert.ok(!GT.loadRules(s, null, now).paused);
  assert.ok(!GT.loadRules(mem({ 'yt-guardian-settings': JSON.stringify({ pausedUntil: now + 15 * 60e3 }) }), null, now + 16 * 60e3).paused, 'and when its time is up');
});

test('a shared list cut in half again and again is measured against the most it held in seven days', async () => {
  const s = mem();
  const at = (now, n, v) => GT.updateList('https://x/', { ...env(s, served(big(n, v), v)), now, force: true });
  assert.equal(await at(2e12, 1000, 'v1'), 'updated');
  assert.equal(await at(2e12 + HOUR, 500, 'v2'), 'updated', 'exactly half is allowed');
  assert.equal(await at(2e12 + 2 * HOUR, 250, 'v3'), 'held', 'but not half of that straight after');
  assert.equal(GT.listInfo(s).channels, 500);
  assert.equal(await at(2e12 + 3 * HOUR, 499, 'v4'), 'held', 'anything under half of the week\'s most waits');
  assert.equal(await at(2e12 + 4 * HOUR, 251, 'v5'), 'held');
  assert.equal(JSON.parse(s.getItem('yt-guardian-list-high')).n, 1000);
  assert.equal(await at(2e12 + 29 * HOUR, 251, 'v5'), 'updated', 'a real removal is taken after the 24 hours');
  assert.equal(await at(2e12 + 30 * HOUR, 126, 'v6'), 'updated');
  assert.equal(await at(2e12 + 31 * HOUR, 62, 'v7'), 'held');
  // After seven quiet days the old count no longer matters.
  const t = mem();
  const at2 = (now, n, v) => GT.updateList('https://x/', { ...env(t, served(big(n, v), v)), now, force: true });
  await at2(2e12, 1000, 'v1'); await at2(2e12 + HOUR, 500, 'v2');
  assert.equal(await at2(2e12 + 8 * 24 * HOUR, 250, 'v3'), 'updated');
});

test('stored settings that cannot be used give the strictest rules, never none', () => {
  const BAD = 'UC' + 'b'.repeat(22);
  const broken = ['{', '[]', '"text"', '7', 'null', '{"profiles":"x","block":7,"words":{"a":1},"categories":"all"}',
    '{"profiles":{"k":null},"tags":3,"blockNames":[{}]}', '{"block":[null,5,{}],"allow":"x","pinHash":"q"}'];
  for (const key of ['yt-guardian-settings', 'yt-guardian-list', 'yt-guardian-switch', 'yt-guardian-list-hold', 'yt-guardian-faults',
    'yt-guardian-clock', GT.identityKey]) {
    for (const text of broken) {
      const s = mem({ [key]: text });
      let got;
      assert.doesNotThrow(() => { got = GT.loadRulesSafe(s, { block: [BAD] }); }, key + ' ' + text);
      assert.equal(GT.decide(BAD, got.rules), 'block', key + ' ' + text);
      assert.ok(Array.isArray(got.rules.words) && Array.isArray(got.rules.categories) && !got.rules.paused, key + ' ' + text);
      assert.doesNotThrow(() => GT.clockGuard(s, mem(), 2e12));
      assert.doesNotThrow(() => GT.faults(s));
      assert.doesNotThrow(() => GT.listState(s, 2e12));
    }
  }
  // When loading really fails, the fallback is the strictest there is.
  const thrower = { getItem() { throw new Error('storage gone'); }, setItem() {} };
  const got = GT.loadRulesSafe(thrower, { block: [BAD], words: ['zebra'] });
  assert.equal(got.failed, true);
  assert.equal(got.rules.strict, true);
  assert.equal(got.rules.categories.length, ALLCATS.length);
  assert.ok(got.rules.words.includes('porn') && got.rules.words.includes('zebra'));
  assert.equal(GT.decide(BAD, got.rules), 'block');
});

// hook.js itself, with a stand-in window.
function hooked(stored, brokenStore, session, extra) {
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const core = require('../core/youtube-tv.js');
  const local = mem(stored);
  if (brokenStore) brokenStore(local);
  const window = { localStorage: local, sessionStorage: mem(session), location: { hash: '#/', reload() { window.reloads++; } }, reloads: 0,
    setTimeout() {}, setInterval() {}, document: { addEventListener() {}, visibilityState: 'visible' } };
  Object.assign(window, extra);
  const ctx = vm.createContext({ window, GT: core, console: { error() {}, log() {} } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../clients/tizen/hook.js'), 'utf8'), ctx);
  return { window, parse: (text) => vm.runInContext('JSON.parse', ctx)(text) };
}
const tilePage = (channel) => JSON.stringify({ nav: { buttonRenderer: { text: 'Home' } }, contents: { items: [{ gridVideoRenderer: { videoId: 'v'.repeat(11),
  title: { simpleText: 'A video' }, shortBylineText: { runs: [{ text: 'Someone', navigationEndpoint: { browseEndpoint: { browseId: channel } } }] } } }] } });
test('a Home answer YouTube read before the filter started is thrown away', () => {
  assert.equal('pendingEarlyBrowse' in hooked({}, null, undefined, { pendingEarlyBrowse: {} }).window, false);
});

test('the hook still filters when stored settings are damaged, and counts it for the parent', () => {
  const BAD = 'UC' + 'b'.repeat(22), OK = 'UC' + 'g'.repeat(22);
  for (const text of ['{', '[]', '{"profiles":"x","block":7,"words":{"a":1}}', '{"block":["' + BAD + '"],"profiles":{"k":null},"categories":"x"}']) {
    const h = hooked({ 'yt-guardian-settings': text, 'yt-guardian-list': JSON.stringify({ schema: 1, version: 'v1',
      channels: { [BAD]: { categories: ['violence_horror'], action: 'block' } }, videos: {} }) });
    assert.equal(typeof h.window.guardianTube, 'object', 'the hook installed: ' + text);
    assert.equal(h.parse(tilePage(BAD)).contents.items.length, 0, 'a listed channel is still hidden: ' + text);
    const fine = h.parse(tilePage(OK));
    assert.equal(fine.contents.items.length, 1);
    assert.ok(fine.nav.buttonRenderer);
  }
  // Storage that cannot be read: a new install's strict rules, and the app still starts.
  const gone = hooked({}, (s) => { const get = s.getItem; s.getItem = function (k) { if (k === 'yt-guardian-settings') throw new Error('gone'); return get.call(this, k); }; });
  const rude = JSON.stringify({ contents: { items: [{ gridVideoRenderer: { videoId: 'v'.repeat(11), title: { simpleText: 'p0rn' } } }] } });
  assert.equal(gone.parse(rude).contents.items.length, 0);
  // The rules cannot be built at all: the strictest built-in rules, and a counted error for the parent.
  const real = GT.loadRules;
  GT.loadRules = () => { throw new Error('broken'); };
  let h;
  try { h = hooked({}); } finally { GT.loadRules = real; }
  assert.equal(h.window.guardianTube.rules.strict, true);
  assert.ok(GT.faults(h.window.localStorage).n >= 1, 'shown as Filter errors');
  assert.equal(h.parse(rude).contents.items.length, 0);
});

test('the hook keeps a looser profile on the stricter rules across a switch, without restarting in a loop', () => {
  const stored = { 'yt-guardian-settings': JSON.stringify(family2({ words: [], profiles: { [KEYS.kid]: { categories: ALLCATS, shorts: false, ageBand: 'young', words: ['zebra'] } } })),
    [GT.identityKey]: idOf('UNICORN_CHILD', 'kid-1') };
  const h = hooked(stored);
  h.window.sessionStorage.setItem('yt-guardian-unlocked', '1');
  const zebra = JSON.stringify({ contents: { items: [{ gridVideoRenderer: { videoId: 'v'.repeat(11), title: { simpleText: 'Zebra time' } } }] } });
  assert.equal(h.parse(zebra).contents.items.length, 0);
  h.window.localStorage.setItem(GT.identityKey, idOf('CORE_ID', 'adult-1'));
  for (let i = 0; i < 5; i++) assert.equal(h.parse(zebra).contents.items.length, 0, 'the adult profile is still on the child\'s rules');
  assert.equal(h.window.reloads, 0, 'the rules did not change, so nothing restarts');
  assert.equal(h.window.sessionStorage.getItem('yt-guardian-unlocked'), null, 'and the menus are locked again');
  assert.equal(GT.switchLift(h.window.localStorage, null, h.window.sessionStorage), true);
  // The restart the PIN causes is the same sitting (sessionStorage is kept): not asked again, no loop.
  const again = hooked(h.window.localStorage.data, null, h.window.sessionStorage.data);
  for (let i = 0; i < 3; i++) again.parse(zebra);
  assert.equal(again.window.reloads, 0);
  // The app started afresh (a new sitting) on the adult's profile: held on the child's again, once.
  const fresh = hooked(h.window.localStorage.data);
  assert.equal(fresh.parse(zebra).contents.items.length, 0, 'a new start on the looser profile is held until the PIN');
  assert.equal(fresh.window.reloads, 0);
  assert.equal(again.parse(zebra).contents.items.length, 1, 'after the PIN (and the restart it causes) the adult has their own rules');
});

// ---- Refresh and fallback behaviour, continued ----
test('a held profile keeps its own rules and gains the earlier profile\'s: never looser than either, in any field', () => {
  const A = 'UC' + 'a'.repeat(22), B = 'UC' + 'b'.repeat(22), C = 'UC' + 'c'.repeat(22), D = 'UC' + 'd'.repeat(22);
  const older = GT.sha256('teen-1'), younger = GT.sha256('kid-1');
  const dev = { pin: '2597', switchPin: true, categories: [], shorts: true, ageBand: 'teen', block: [D], words: ['base'], profiles: {
    [older]: { categories: ['adult_themes'], shorts: true, ageBand: 'teen', words: ['olderword'], block: [A], blockNames: ['older only'], allow: [D] },
    [younger]: { categories: ['violence_horror', 'adult_themes'], shorts: false, ageBand: 'young', words: ['sexy', 'youngword'], block: [B], blockNames: ['younger only'], allow: [D] } } };
  const own = (type, id) => { const s = mem({ 'yt-guardian-settings': JSON.stringify(dev) }); s.setItem(GT.identityKey, idOf(type, id)); return GT.loadSettings(s, { block: [C] }); };
  const covers = (got, want, why) => {
    for (const k of ['categories', 'words', 'block', 'blockNames']) for (const x of want[k]) assert.ok(got[k].includes(x), why + ': ' + k + ' ' + x);
    if (want.shorts === false) assert.equal(got.shorts, false, why + ': shorts');
    for (const k of ['allow', 'allowNames']) for (const x of got[k]) assert.ok(want[k].includes(x), why + ': exception ' + x);
    for (const x of got.allow) assert.ok(!got.block.includes(x));
    const bands = ['young', 'middle', 'teen'];
    assert.ok(bands.indexOf(got.ageBand) <= bands.indexOf(want.ageBand), why + ': age band');
  };
  const ownOlder = own('UNICORN_CHILD', 'teen-1'), ownYounger = own('UNICORN_CHILD', 'kid-1');
  for (const [first, second, mineOwn, theirs] of [['teen-1', 'kid-1', ownYounger, ownOlder], ['kid-1', 'teen-1', ownOlder, ownYounger]]) {
    const s = mem({ 'yt-guardian-settings': JSON.stringify(dev) });
    s.setItem(GT.identityKey, idOf('UNICORN_CHILD', first)); GT.profileSwitch(s, { block: [C] });
    s.setItem(GT.identityKey, idOf('UNICORN_CHILD', second));
    const held = GT.profileSwitch(s, { block: [C] });
    assert.ok(held, first + ' then ' + second + ': each lacks something the other has, so it is held');
    const got = GT.loadSettings(s, { block: [C] });
    covers(got, mineOwn, second + ' keeps its own');
    covers(got, theirs, second + ' gains ' + first + '\'s');
    assert.ok(got.block.includes(C));
    assert.equal(GT.switchLift(s, { block: [C] }), true);
    assert.deepEqual(GT.loadSettings(s, { block: [C] }), mineOwn, 'the PIN gives back exactly its own rules');
  }
  // The younger child held on the older one's rules still has Shorts hidden, 'sexy' blocked and its own channel block.
  const s = mem({ 'yt-guardian-settings': JSON.stringify(dev) });
  s.setItem(GT.identityKey, idOf('UNICORN_CHILD', 'teen-1')); GT.profileSwitch(s, null);
  s.setItem(GT.identityKey, idOf('UNICORN_CHILD', 'kid-1')); GT.profileSwitch(s, null);
  const got = GT.loadSettings(s, null);
  assert.ok(got.shorts === false && got.words.includes('sexy') && got.block.includes(B) && got.block.includes(A) && got.ageBand === 'young');
  assert.equal(GT.decide(B, GT.loadRules(s, null)), 'block');
});

test('the profile guard is off until a parent turns it on, and the built-in value and the TV\'s own agree with the row', () => {
  const plain = family2();
  delete plain.switchPin;
  const run = (device, built) => {
    const s = mem({ 'yt-guardian-settings': JSON.stringify(device) });
    s.setItem(GT.identityKey, idOf('UNICORN_CHILD', 'kid-1')); GT.profileSwitch(s, built);
    s.setItem(GT.identityKey, idOf('CORE_ID', 'adult-1'));
    return [!!GT.profileSwitch(s, built), GT.loadSettings(s, built).switchPin === true];
  };
  assert.deepEqual(run(plain, null), [false, false], 'off by default');
  assert.deepEqual(run(plain, { switchPin: true }), [true, true], 'built in');
  assert.deepEqual(run({ ...plain, switchPin: false }, { switchPin: true }), [false, false], 'the TV\'s own choice wins');
  assert.deepEqual(run({ ...plain, switchPin: true }, { switchPin: false }), [true, true]);
  assert.deepEqual(run({ ...plain, switchPin: 'yes' }, null), [false, false], 'only true is on');
});

test('a TV updated from a build with no high-water record still measures against the list it has', async () => {
  const s = mem();
  const at = (now, n, v) => GT.updateList('https://x/', { ...env(s, served(big(n, v), v)), now, force: true });
  assert.equal(await at(2e12, 1000, 'v1'), 'updated');
  s.removeItem('yt-guardian-list-high');
  assert.equal(await at(2e12 + HOUR, 501, 'v2'), 'updated');
  assert.equal(JSON.parse(s.getItem('yt-guardian-list-high')).n, 1000);
  assert.equal(await at(2e12 + 2 * HOUR, 251, 'v3'), 'held');
});

test('the hook: strict rules from one failed read are retried; names are not saved over settings that did not load', () => {
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const core = require('../core/youtube-tv.js');
  const local = mem({ 'yt-guardian-settings': JSON.stringify({ pin: '2597', words: ['zebra'] }) });
  const ticks = [];
  const window = { localStorage: local, sessionStorage: mem(), location: { hash: '#/', reload() {} }, setTimeout() {},
    setInterval(fn, ms) { if (ms === 1000) ticks.push(fn); }, document: { addEventListener() {}, visibilityState: 'visible' } };
  const ctx = vm.createContext({ window, GT: core, console: { error() {}, log() {} } });
  const real = GT.loadRules;
  GT.loadRules = () => { throw new Error('once'); };
  try { vm.runInContext(fs.readFileSync(path.join(__dirname, '../clients/tizen/hook.js'), 'utf8'), ctx); } finally { GT.loadRules = real; }
  assert.equal(window.guardianTube.rules.strict, true);
  assert.equal(ticks.length, 1);
  for (let i = 0; i < 30; i++) ticks[0]();
  assert.ok(!window.guardianTube.rules.strict && window.guardianTube.rules.words.includes('zebra'), 'the real rules are back within half a minute');
  // Names learnt while the stored settings cannot be read.
  const text = '{"pin":"2597","block":["UC' + 'b'.repeat(22) + '"]';
  const h = hooked({ 'yt-guardian-settings': text });
  const learn = GT.learnNames;
  let asked = 0;
  GT.learnNames = () => { asked++; return { autoNames: { x: 'Sam' } }; };
  GT.accountItems = [{ name: 'Sam' }];
  try { h.parse('{"a":1}'); } finally { GT.learnNames = learn; GT.accountItems = []; }
  assert.equal(h.window.localStorage.getItem('yt-guardian-settings'), text, 'left exactly as it was');
  assert.equal(asked, 0);
  const ok = hooked({ 'yt-guardian-settings': '{"pin":"2597"}' });
  GT.learnNames = () => ({ pin: '2597', autoNames: { x: 'Sam' } });
  GT.accountItems = [{ name: 'Sam' }];
  try { ok.parse('{"a":1}'); } finally { GT.learnNames = learn; GT.accountItems = []; }
  assert.match(ok.window.localStorage.getItem('yt-guardian-settings'), /Sam/, 'readable settings still learn names');
});

// ---- Pool and word-list loading ----
test('the guard at app start: a looser profile reopened by YouTube is held on the strictest child\'s rules, once per start', () => {
  const start = (s, session) => GT.profileStart(s, session, null);
  const s = mem({ 'yt-guardian-settings': JSON.stringify(family2()), [GT.identityKey]: idOf('CORE_ID', 'adult-1'),
    'yt-guardian-switch': JSON.stringify({ actual: { type: 'CORE_ID', key: KEYS.adult }, as: { type: 'CORE_ID', key: KEYS.adult } }) });
  let session = mem();
  assert.equal(shortsNow(s), true, 'accepted the evening before');
  assert.equal(start(s, session).key, KEYS.kid, 'the strictest stored child, not the teen');
  assert.equal(shortsNow(s), false);
  assert.equal(GT.switchLift(s, null, session), true);
  assert.equal(shortsNow(s), true);
  assert.equal(start(s, session), null, 'the restart after the PIN is the same sitting: not asked again');
  assert.equal(start(s, session), null);
  assert.equal(start(s, mem()).key, KEYS.kid, 'the next app start asks once more');
  // The strictest child itself, and a guard that is off, are never held; nor a TV with no PIN or no session storage.
  s.setItem(GT.identityKey, idOf('UNICORN_CHILD', 'kid-1'));
  assert.equal(start(s, mem()), null);
  const off = mem({ 'yt-guardian-settings': JSON.stringify(family2({ switchPin: false })), [GT.identityKey]: idOf('CORE_ID', 'adult-1') });
  assert.equal(start(off, mem()), null);
  assert.equal(shortsNow(off), true);
  const noPin = family2(); delete noPin.pin;
  assert.equal(start(mem({ 'yt-guardian-settings': JSON.stringify(noPin), [GT.identityKey]: idOf('CORE_ID', 'adult-1') }), mem()), null);
  const t = mem({ 'yt-guardian-settings': JSON.stringify(family2()), [GT.identityKey]: idOf('CORE_ID', 'adult-1') });
  // A profile with an age preset of its own is not held at start (a change of profile still is).
  const teenFirst = mem({ 'yt-guardian-settings': JSON.stringify(family2()), [GT.identityKey]: idOf('UNICORN_CHILD', 'teen-1') });
  assert.equal(start(teenFirst, mem()), null);
  assert.equal(shortsNow(teenFirst), true);
  teenFirst.setItem(GT.identityKey, idOf('UNICORN_CHILD', 'kid-1')); GT.profileSwitch(teenFirst, null);
  teenFirst.setItem(GT.identityKey, idOf('UNICORN_CHILD', 'teen-1'));
  assert.equal(GT.profileSwitch(teenFirst, null).key, KEYS.kid);
  // A child with no preset of its own is on the Default: held at start like an adult.
  const plainKid = mem({ 'yt-guardian-settings': JSON.stringify(family2()), [GT.identityKey]: idOf('UNICORN_CHILD', 'other-1') });
  assert.equal(start(plainKid, mem()).key, KEYS.kid);
});

test('a TV that does not keep sessionStorage over a page restart: one-shot marks carry the PIN and the pause, once', () => {
  const NOW = 2e12, none = () => ({ getItem() { return null; }, setItem() {}, removeItem() {} });
  const t = mem({ 'yt-guardian-settings': JSON.stringify(family2()), [GT.identityKey]: idOf('CORE_ID', 'adult-1') });
  assert.equal(GT.profileStart(t, none(), null, NOW).key, KEYS.kid);
  assert.equal(GT.switchLift(t, null, none()), true);
  GT.markRestart(t, none(), NOW + 60e3);
  assert.ok(t.getItem('yt-guardian-lift-once'));
  assert.equal(GT.profileStart(t, none(), null, NOW + 61e3), null, 'the restart after the PIN is not held');
  assert.equal(t.getItem('yt-guardian-lift-once'), null, 'used once');
  GT.markRestart(t, none(), NOW + 10 * 60e3);
  assert.equal(GT.profileStart(t, none(), null, NOW + 10 * 60e3 + 1000), null, 'nor a later restart from the menus in the same sitting');
  GT.liftedNow = null;
  assert.equal(GT.profileStart(t, none(), null, NOW + 11 * 60e3).key, KEYS.kid, 'no mark: a fresh start is held again');
  // An old mark, or one for another profile, is not accepted, and is still removed.
  GT.switchLift(t, null, none());
  GT.markRestart(t, none(), NOW);
  assert.equal(GT.profileStart(t, none(), null, NOW + 3 * 60e3).key, KEYS.kid, 'older than two minutes');
  assert.equal(t.getItem('yt-guardian-lift-once'), null);
  t.setItem('yt-guardian-lift-once', JSON.stringify({ key: KEYS.teen, at: NOW }));
  assert.equal(GT.profileStart(t, none(), null, NOW + 1000).key, KEYS.kid);
  for (const bad of ['{', '5', 'null', JSON.stringify({ key: KEYS.adult, at: NOW + 9e9 })]) {
    t.setItem('yt-guardian-lift-once', bad);
    assert.equal(GT.profileStart(t, none(), null, NOW + 1000).key, KEYS.kid, bad);
  }
  // The pause.
  const dev = { pin: '2597', pausedUntil: NOW + 15 * 60e3 };
  const p = mem({ 'yt-guardian-settings': JSON.stringify(dev) });
  GT.pauseKept = true; // set by the menu when the pause was chosen
  GT.markRestart(p, none(), NOW);
  assert.equal(GT.pauseAtStart(p, none(), NOW + 2000), false, 'the restart that applies the pause does not end it');
  assert.ok(GT.loadDevice(p).pausedUntil);
  assert.equal(p.getItem('yt-guardian-pause-once'), null);
  assert.equal(GT.pauseAtStart(p, none(), NOW + 4000), true, 'the next start, with no mark, ends it');
  assert.equal(GT.loadDevice(p).pausedUntil, undefined);
  GT.pauseKept = false; GT.liftedNow = null;
});

test('looser also means a channel block missing or an exception more', () => {
  const X = 'UC' + 'x'.repeat(22), kid = GT.sha256('kid-1');
  const dev = { pin: '2597', switchPin: true, ageBand: 'young', profiles: { [kid]: { block: [X], blockNames: ['loud cats'] } } };
  const s = mem({ 'yt-guardian-settings': JSON.stringify(dev) });
  assert.equal(as(s, 'UNICORN_CHILD', 'kid-1'), null);
  assert.equal(GT.decide(X, GT.loadRules(s, null, 1)), 'block');
  assert.equal(as(s, 'CORE_ID', 'adult-1').key, kid, 'the adult profile lacks the child\'s own block: held');
  assert.equal(GT.decide(X, GT.loadRules(s, null, 1)), 'block');
  assert.ok(GT.loadSettings(s, null).blockNames.includes('loud cats'));
  const base = { categories: [], words: [], block: [X], blockNames: [], allow: [], allowNames: [], shorts: false };
  assert.equal(GT.looser(base, base), false);
  assert.equal(GT.looser({ ...base, block: [] }, base), true);
  assert.equal(GT.looser(base, { ...base, blockNames: ['n'] }), true);
  assert.equal(GT.looser({ ...base, allow: ['UCa'] }, base), true);
  assert.equal(GT.looser({ ...base, allowNames: ['n'] }, base), true);
  assert.equal(GT.looser(base, { ...base, block: [], allow: ['UCa'] }), false, 'more blocks and fewer exceptions is stricter');
});

test('the hook sets Shorts after the start check, so a profile held at start has Shorts hidden', () => {
  const stored = { 'yt-guardian-settings': JSON.stringify(family2()), [GT.identityKey]: idOf('CORE_ID', 'adult-1'),
    'ytaf-configuration': JSON.stringify({ enableShorts: true }) };
  const h = hooked(stored);
  assert.equal(JSON.parse(h.window.localStorage.getItem('ytaf-configuration')).enableShorts, false);
  for (let i = 0; i < 3; i++) h.parse('{"a":1}');
  assert.equal(h.window.reloads, 0);
  assert.equal(GT.switchLift(h.window.localStorage, null, h.window.sessionStorage), true);
  const again = hooked(h.window.localStorage.data, null, h.window.sessionStorage.data);
  assert.equal(JSON.parse(again.window.localStorage.getItem('ytaf-configuration')).enableShorts, true);
  for (let i = 0; i < 3; i++) again.parse('{"a":1}');
  assert.equal(again.window.reloads, 0);
  GT.liftedNow = null;
});

test('a pause ends when the app starts afresh, not on a page restart in the same sitting', () => {
  const dev = { pin: '2597', pausedUntil: Date.now() + 15 * 60e3, block: ['UC' + 'b'.repeat(22)] };
  const same = mem({ 'yt-guardian-settings': JSON.stringify(dev) });
  assert.equal(GT.pauseAtStart(same, mem({ 'yt-guardian-pause-run': '1' })), false);
  assert.ok(GT.loadDevice(same).pausedUntil);
  const next = mem({ 'yt-guardian-settings': JSON.stringify(dev) });
  assert.equal(GT.pauseAtStart(next, mem()), true);
  assert.equal(GT.loadDevice(next).pausedUntil, undefined);
  assert.deepEqual(GT.loadDevice(next).block, dev.block, 'nothing else is touched');
  assert.equal(GT.pauseAtStart(mem({ 'yt-guardian-settings': JSON.stringify(dev) }), undefined), true, 'no session storage: over at any start');
  assert.equal(GT.pauseAtStart(mem(), mem()), false);
  // Through the hook: a fresh start filters at once.
  const h = hooked({ 'yt-guardian-settings': JSON.stringify(dev) });
  assert.ok(!h.window.guardianTube.rules.paused);
  assert.equal(hooked({ 'yt-guardian-settings': JSON.stringify(dev) }, null, { 'yt-guardian-pause-run': '1' }).window.guardianTube.rules.paused, true);
});

test('restarts the app makes itself carry the PIN for the same profile only, never across a profile change', () => {
  const none = () => ({ getItem() { return null; }, setItem() {}, removeItem() {} });
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), core = require('../core/youtube-tv.js');
  const run = (local) => {
    const window = { localStorage: local, sessionStorage: none(), location: { hash: '#/', reload() { window.reloads++; } }, reloads: 0,
      setTimeout() {}, setInterval() {}, document: { addEventListener() {}, visibilityState: 'visible' } };
    const ctx = vm.createContext({ window, GT: core, console: { error() {}, log() {} } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../clients/tizen/hook.js'), 'utf8'), ctx);
    return { window, parse: (text) => vm.runInContext('JSON.parse', ctx)(text) };
  };
  GT.liftedNow = null;
  const local = mem({ 'yt-guardian-settings': JSON.stringify(family2()), [GT.identityKey]: idOf('CORE_ID', 'adult-1') });
  let h = run(local);
  assert.equal(shortsNow(local), false, 'held at start');
  assert.equal(GT.switchLift(local, null, none()), true);
  // The adult goes to the child's profile: the app restarts itself (Shorts change). No mark may be left for anyone.
  local.setItem(GT.identityKey, idOf('UNICORN_CHILD', 'kid-1'));
  h.parse('{"a":1}');
  assert.equal(local.getItem('yt-guardian-lift-once'), null, 'a profile change carries no PIN');
  assert.equal(GT.liftedNow, null);
  h = run(local);
  // Back to the adult's: held again, and the restart that follows carries no PIN either.
  local.setItem(GT.identityKey, idOf('CORE_ID', 'adult-1'));
  h.parse('{"a":1}');
  assert.equal(local.getItem('yt-guardian-lift-once'), null);
  assert.equal(shortsNow(local), false, 'the adult profile is held on the child\'s rules again');
  h = run(local);
  assert.equal(shortsNow(local), false);
  // Same profile, PIN given, then a restart of the app's own: the mark is written for that profile and taken once.
  assert.equal(GT.switchLift(local, null, none()), true);
  GT.markRestart(local, none(), Date.now());
  assert.equal(JSON.parse(local.getItem('yt-guardian-lift-once')).key, KEYS.adult);
  h = run(local);
  assert.equal(shortsNow(local), true, 'not asked again after the app\'s own restart');
  assert.equal(local.getItem('yt-guardian-lift-once'), null);
  assert.ok(!/window\.location\.reload\(\)/.test(fs.readFileSync(path.join(__dirname, '../clients/tizen/hook.js'), 'utf8').replace(/var restart = function[\s\S]*?\n  };/, '')), 'every restart in the hook goes through restart()');
  GT.liftedNow = null;
});

// ---- Coming back after the TV was off (the app only suspended) ----
function waking(stored, session, opts) {
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), core = require('../core/youtube-tv.js');
  const local = mem(stored), clock = { now: Date.now(), steady: 0 }, seen = [], beats = [];
  const window = { localStorage: local, sessionStorage: mem(session), location: { hash: '#/', reload() { window.reloads++; } }, reloads: 0,
    setTimeout() {}, setInterval(fn, ms) { if (ms === 5000) beats.push(fn); },
    document: { addEventListener(type, fn) { if (type === 'visibilitychange') seen.push(fn); }, visibilityState: 'visible' } };
  if (opts && opts.steady) window.performance = { now: () => clock.steady };
  if (opts && opts.session) window.sessionStorage = opts.session;
  const ctx = vm.createContext({ window, GT: core, console: { error() {}, log() {} }, Date: { now: () => clock.now } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../clients/tizen/hook.js'), 'utf8'), ctx);
  const away = (ms) => {
    window.document.visibilityState = 'hidden'; seen.forEach((fn) => fn());
    clock.now += ms;
    window.document.visibilityState = 'visible'; seen.forEach((fn) => fn());
  };
  return { window, local, clock, away, seen, beat: () => beats.forEach((fn) => fn()) };
}

test('waking after more than five minutes ends a pause and holds a looser profile again; a short break or a guard that is off does nothing', () => {
  GT.liftedNow = null; GT.pauseKept = false;
  const adult = { [GT.identityKey]: idOf('CORE_ID', 'adult-1') };
  // A pause.
  const paused = { pin: '2597', pausedUntil: Date.now() + 60 * 60e3 };
  let h = waking({ 'yt-guardian-settings': JSON.stringify(paused), ...adult }, { 'yt-guardian-pause-run': '1' });
  assert.equal(h.window.guardianTube.rules.paused, true);
  h.away(2 * 60e3);
  assert.ok(GT.loadDevice(h.local).pausedUntil && h.window.reloads === 0, 'two minutes: nothing');
  h.away(6 * 60e3);
  assert.equal(GT.loadDevice(h.local).pausedUntil, undefined, 'six minutes: the pause is over');
  assert.equal(h.window.reloads, 1);
  assert.ok(!h.window.guardianTube.rules.paused);
  assert.equal(h.local.getItem('yt-guardian-pause-once'), null, 'no mark is carried: a fresh sitting');
  h.away(6 * 60e3);
  assert.equal(h.window.reloads, 1, 'nothing more to do on the next wake');
  // Guard on, PIN given earlier in this sitting.
  const lifted = { 'yt-guardian-settings': JSON.stringify(family2()), ...adult,
    'yt-guardian-switch': JSON.stringify({ actual: { type: 'CORE_ID', key: KEYS.adult }, as: { type: 'CORE_ID', key: KEYS.adult } }) };
  h = waking(lifted, { 'yt-guardian-switch-lifted': KEYS.adult, 'yt-guardian-unlocked': '1' });
  assert.equal(shortsNow(h.local), true);
  h.away(2 * 60e3);
  assert.ok(shortsNow(h.local) === true && h.window.reloads === 0);
  h.away(10 * 60 * 60e3);
  assert.equal(shortsNow(h.local), false, 'held on the child\'s rules again');
  assert.equal(GT.loadSettings(h.local, null).heldAs.key, KEYS.kid);
  assert.equal(h.window.reloads, 1, 'one restart');
  assert.equal(h.local.getItem('yt-guardian-lift-once'), null);
  assert.equal(h.window.sessionStorage.getItem('yt-guardian-unlocked'), null, 'and the menus are locked');
  h.away(10 * 60 * 60e3);
  assert.equal(h.window.reloads, 1, 'already held: no second restart');
  // Guard off, no pause: a wake changes nothing.
  h = waking({ 'yt-guardian-settings': JSON.stringify(family2({ switchPin: false })), ...adult });
  const before = JSON.stringify(h.local.data);
  h.away(10 * 60 * 60e3);
  assert.equal(h.window.reloads, 0);
  assert.equal(JSON.stringify(h.local.data), before);
  // A TV that freezes the app without a "hidden" event: the gap between beats shows it.
  h = waking({ 'yt-guardian-settings': JSON.stringify(paused), ...adult }, { 'yt-guardian-pause-run': '1' });
  h.clock.now += 5000; h.beat();
  assert.ok(GT.loadDevice(h.local).pausedUntil);
  h.clock.now += 6 * 60e3; h.beat();
  assert.equal(GT.loadDevice(h.local).pausedUntil, undefined);
  assert.equal(h.window.reloads, 1);
  GT.liftedNow = null; GT.pauseKept = false;
});

test('a clock set forward is not a wake; a stall seen only by the beat never restarts during a video; a throwing sessionStorage does not stop the wake check', () => {
  GT.liftedNow = null; GT.pauseKept = false;
  const adult = { [GT.identityKey]: idOf('CORE_ID', 'adult-1') };
  const paused = () => ({ 'yt-guardian-settings': JSON.stringify({ pin: '2597', pausedUntil: Date.now() + 60 * 60e3 }), ...adult });
  // The wall clock jumps an hour while the app is in front: the steady clock says 5 seconds, so nothing happens.
  let h = waking(paused(), { 'yt-guardian-pause-run': '1' }, { steady: true });
  h.clock.now += 40 * 60e3; h.clock.steady += 5000; h.beat();
  assert.ok(GT.loadDevice(h.local).pausedUntil && h.window.reloads === 0);
  // A real gap on the steady clock, on the watch page: the pause ends at once, the restart waits for the video to end.
  h.window.location.hash = '#/watch?v=abc';
  h.clock.now += 6 * 60e3; h.clock.steady += 6 * 60e3; h.beat();
  assert.equal(GT.loadDevice(h.local).pausedUntil, undefined);
  assert.ok(!h.window.guardianTube.rules.paused, 'filtering is back on for the next response');
  assert.equal(h.window.reloads, 0, 'not during the video');
  h.clock.steady += 5000; h.beat();
  assert.equal(h.window.reloads, 0);
  h.window.location.hash = '#/';
  h.clock.steady += 5000; h.beat();
  assert.equal(h.window.reloads, 1, 'once the video is left');
  h.clock.steady += 5000; h.beat();
  assert.equal(h.window.reloads, 1);
  // A real "hidden" wake on the watch page restarts at once, as before.
  h = waking(paused(), { 'yt-guardian-pause-run': '1' }, { steady: true });
  h.window.location.hash = '#/watch?v=abc';
  h.away(6 * 60e3);
  assert.equal(h.window.reloads, 1);
  // No steady clock on this TV: the wall clock is used, and the watch page still defers.
  h = waking(paused(), { 'yt-guardian-pause-run': '1' });
  h.window.location.hash = '#/watch?v=abc';
  h.clock.now += 6 * 60e3; h.beat();
  assert.ok(GT.loadDevice(h.local).pausedUntil === undefined && h.window.reloads === 0);
  // sessionStorage that throws on everything: the wake still ends the pause and restarts.
  const broken = { getItem() { throw new Error('none'); }, setItem() { throw new Error('none'); }, removeItem() { throw new Error('none'); } };
  h = waking({ 'yt-guardian-settings': JSON.stringify(family2({ pausedUntil: Date.now() + 60 * 60e3 })), ...adult }, null, { session: broken });
  // (the start already ended the pause, as this TV keeps no sitting: set one again to see the wake itself work)
  const again = GT.loadDevice(h.local); again.pausedUntil = Date.now() + 60 * 60e3; GT.saveDevice(h.local, again);
  assert.doesNotThrow(() => h.away(6 * 60e3));
  assert.equal(GT.loadDevice(h.local).pausedUntil, undefined);
  assert.equal(shortsNow(h.local), false, 'and the guard holds');
  GT.liftedNow = null; GT.pauseKept = false;
});

test('our own storage is read with the original JSON.parse, never the filtered one', () => {
  const original = JSON.parse;
  let calls = 0;
  JSON.parse = function () { calls++; return original.apply(this, arguments); };
  try {
    assert.deepEqual(GT.rawParse('{"a":1}'), { a: 1 });
    assert.deepEqual(GT.clone({ b: [2] }), { b: [2] });
    assert.equal(calls, 0, 'neither call went through the replaced parse');
  } finally { JSON.parse = original; }
});

// ---- the update notice (GT.updateCheck): only a version number is fetched, and nothing is installed.
test('versionNewer compares x.y.z numerically and ignores anything else', () => {
  assert.equal(GT.versionNewer('1.0.3', '1.0.2'), true);
  assert.equal(GT.versionNewer('1.10.0', '1.9.9'), true);
  assert.equal(GT.versionNewer('1.0.2', '1.0.2'), false);
  assert.equal(GT.versionNewer('1.0.1', '1.0.2'), false);
  assert.equal(GT.versionNewer('2.0.0-evil', '1.0.2'), false);
  assert.equal(GT.versionNewer('', '1.0.2'), false);
});

test('updateCheck stores the newest version, waits 12 hours, and a failure changes nothing', async () => {
  const mem = {};
  const store = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  const T0 = 2e12, urls = [];
  const answer = (body, ok = true) => async (url) => { urls.push(url); return { ok, status: ok ? 200 : 500, text: async () => body }; };
  const run = (fetch, now, force) => GT.updateCheck('https://x.test/version.json', { store, fetch, now, parse: JSON.parse, force });
  assert.equal(await run(answer('{"version":"1.0.3"}'), T0), 'checked');
  assert.equal(urls[0], 'https://x.test/version.json?t=' + T0);
  assert.equal(GT.updateAvailable(store, '1.0.2'), '1.0.3');
  assert.equal(GT.updateAvailable(store, '1.0.3'), '');
  assert.equal(GT.updateIsLatest(store, '1.0.3', T0 + 1), true);
  assert.equal(GT.updateIsLatest(store, '1.0.4', T0 + 1), true, 'on the TV before its release');
  assert.equal(GT.updateIsLatest(store, '1.0.2', T0 + 1), false);
  assert.equal(GT.updateIsLatest(store, 'unknown', T0 + 1), false);
  assert.equal(GT.updateIsLatest(store, '1.0.3', T0 + 3 * 24 * 3600 * 1000), false);
  assert.equal(await run(answer('{"version":"9.9.9"}'), T0 + 60 * 60 * 1000), 'not-due');
  assert.equal(urls.length, 1);
  assert.equal(await run(answer('x', false), T0 + 13 * 3600 * 1000), 'failed');
  assert.equal(await run(answer('x', false), T0 + 13 * 3600 * 1000 + 1000), 'not-due', 'a failure waits an hour, not for the next start');
  const later = T0 + 15 * 60 * 60 * 1000;
  assert.equal(await run(answer('x', false), later), 'failed');
  assert.equal(await run(answer('{"version":"not a version"}'), later + 2 * 3600 * 1000), 'failed');
  assert.equal(await run(async () => { throw new Error('offline'); }, later + 4 * 3600 * 1000), 'failed');
  assert.equal(GT.updateAvailable(store, '1.0.2'), '1.0.3', 'a failed check keeps the last answer');
  assert.equal(GT.updateTellOnce(store, '1.0.3'), true);
  assert.equal(GT.updateTellOnce(store, '1.0.3'), false);
  assert.equal(GT.updateTellOnce(store, '1.0.4'), true);
});

test('the phone version has its own version number: without one in the file nothing is newer', async () => {
  const kept = {}, store = { getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); } };
  const ask = (file, now) => GT.updateCheck('https://x.test/version.json', { store, now, parse: JSON.parse, part: 'phone', fetch: () => Promise.resolve({ ok: true, text: () => Promise.resolve(JSON.stringify(file)) }) });
  assert.equal(await ask({ version: '9.0.0' }, 1e12), 'checked');
  assert.equal(GT.updateAvailable(store, '1.5.0'), '');
  await ask({ version: '9.0.0', phone: '1.6.0' }, 2e12);
  assert.equal(GT.updateAvailable(store, '1.5.0'), '1.6.0');
});

test('a TV that froze the app without telling it: after more than five minutes unlocked settings are locked again', () => {
  const key = GT.UNLOCK_KEY;
  const h = waking({ [GT.identityKey]: idOf('CORE_ID', 'adult-1') }, { [key]: '1' }, { steady: true });
  const session = h.window.sessionStorage;
  h.clock.steady += 5000; h.beat();
  assert.equal(session.getItem(key), '1', 'the app was in front: still open');
  h.clock.now += 10 * 60e3; h.clock.steady += 10 * 60e3; h.beat();
  assert.equal(session.getItem(key), null);
});

test('the copy a reset of a trial version left, with its sign-ins, is deleted; everything else stays', () => {
  const settings = JSON.stringify({ pin: '1397' });
  const h = waking({ 'yt-guardian-kept': '{"at":1,"items":{}}', 'yt-guardian-kept-wrong': '2', 'yt-guardian-reset': 'back', 'yt-guardian-settings': settings }, {});
  for (const k of ['kept', 'kept-wrong', 'reset']) assert.equal(h.local.getItem('yt-guardian-' + k), null, k);
  assert.equal(h.local.getItem('yt-guardian-settings'), settings);
  assert.equal(h.window.reloads, 0);
});

test('a parent\'s profile with nothing blocked, in the real hook: shut after any time away, another profile and back; a fault hides nothing', () => {
  const dad = idOf('CORE_ID', 'adult-1'), kid = idOf('FULL_UNICORN', 'kid-1'), BAD = 'UC' + 'b'.repeat(22);
  const base = { 'yt-guardian-settings': JSON.stringify({ pin: '2597', parentFree: true, block: [BAD] }), [GT.identityKey]: dad };
  const shorts = (h) => JSON.parse(h.window.localStorage.getItem('ytaf-configuration') || '{}').enableShorts !== false; // unset = on
  const isOpen = (h) => h.window.guardianTube.rules.parentOpen === true;
  const lifted = { [GT.LIFT_KEY]: KEYS.adult };
  let h = waking(base, {});
  assert.deepEqual([isOpen(h), shorts(h)], [false, false], 'a new start');
  for (const ms of [2000, 6 * 60e3]) {
    h = waking(base, lifted);
    assert.deepEqual([isOpen(h), shorts(h)], [true, true], 'after the PIN');
    h.away(ms);
    assert.deepEqual([isOpen(h), shorts(h), h.window.reloads], [false, false, 1], 'away for ' + ms);
    assert.equal(h.window.sessionStorage.getItem(GT.LIFT_KEY), null);
    assert.equal(h.local.getItem(GT.LIFT_ONCE), null, 'the restart does not carry the PIN on');
  }
  // "Visible" without having been hidden (a TV may say so after each page load) keeps it; a TV frozen for two minutes does not.
  h = waking(base, lifted, { steady: true });
  h.seen.forEach((fn) => fn());
  h.clock.steady += 5000; h.beat();
  assert.deepEqual([isOpen(h), h.window.reloads], [true, 0]);
  h.clock.steady += 2 * 60e3; h.beat();
  assert.deepEqual([isOpen(h), h.window.reloads], [false, 1]);
  // A child's own PIN lift is left alone by a short absence.
  h = waking({ ...base, [GT.identityKey]: kid }, { [GT.LIFT_KEY]: KEYS.kid });
  GT.liftedNow = KEYS.kid; h.away(2000);
  assert.equal(h.window.sessionStorage.getItem(GT.LIFT_KEY), KEYS.kid);
  // A pause runs on, but the PIN from before is over when it ends.
  h = waking({ ...base, 'yt-guardian-settings': JSON.stringify({ pin: '2597', parentFree: true, pausedUntil: Date.now() + 60 * 60e3 }) }, { ...lifted, [GT.PAUSE_RUN]: '1' });
  h.away(2000);
  assert.deepEqual([h.window.guardianTube.rules.paused, h.window.sessionStorage.getItem(GT.LIFT_KEY)], [true, null]);
  // Dad, a child, Dad again, without a restart between them.
  let f = hooked(base, null, lifted);
  const left = () => f.parse(tilePage(BAD)).contents.items.length;
  assert.equal(left(), 1, 'a blocked channel is there for the parent');
  f.window.localStorage.setItem(GT.identityKey, kid);
  assert.deepEqual([left(), shorts(f)], [0, false], 'not for the child');
  f.window.localStorage.setItem(GT.identityKey, dad);
  assert.deepEqual([left(), shorts(f)], [0, false], 'nor for the parent before a new PIN');
  // A fault inside the filter.
  const core = require('../core/youtube-tv.js'), decide = core.decide;
  const broken = (rules) => { core.decide = () => { throw new Error('test'); }; try { const page = JSON.parse(tilePage(BAD)); core.filterResponse(page, rules); return page.contents.items.length; } finally { core.decide = decide; } };
  const strict = core.STRICT_RULES(null);
  assert.deepEqual([broken(strict), broken({ ...strict, parentOpen: true })], [0, 1]);
  GT.liftedNow = null;
});

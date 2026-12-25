// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const YTG = require('../clients/tizen/panel.js');

const store = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } });
const pick = (s, type, id) => s.setItem(YTG.identityKey, JSON.stringify({ data: { identityType: type, effectiveObfuscatedGaiaId: id } }));
const ALL = YTG.CATEGORIES.map((c) => c[0]);

const ID = 'UC' + 'n'.repeat(22), OTHER = 'UC' + 's'.repeat(22);
const who = (s) => YTG.who(s);
// The Default is left as it comes; Sammy's profile is given 13 and over.
const setUp = () => {
  const s = store();
  pick(s, 'FULL_UNICORN', 'sammy');
  const band = YTG.ageBand('teen');
  YTG.saveDevice(s, YTG.saveViewing(YTG.loadDevice(s), null, who(s).key, { ageBand: 'teen', categories: band.categories, shorts: true }));
  return s;
};
const block = (s, channel, key) => YTG.saveDevice(s, YTG.applyAction(YTG.loadDevice(s), 'block', channel, 0, YTG.loadSettings(s, null), '', key));
const unblock = (s, channel, key) => YTG.saveDevice(s, YTG.applyAction(YTG.loadDevice(s), 'unblock', channel, 0, YTG.loadSettings(s, null), '', key));
const sees = (s, type, id, channel) => { pick(s, type, id); return YTG.decide(channel, YTG.loadRules(s, null, 1)); };

test('the Default is strict with nothing set up, and a child profile has its own rules', () => {
  const s = setUp();
  let now = YTG.loadSettings(s, null);
  assert.deepEqual([now.ageBand, now.shorts, now.ownProfile], ['teen', true, true]);
  for (const [type, id] of [['FULL_UNICORN', 'alex'], ['CORE_ID', 'dad'], ['CORE_ID', 'sammy']]) {
    pick(s, type, id);
    now = YTG.loadSettings(s, null);
    assert.deepEqual([now.ageBand, now.shorts, now.ownProfile], [undefined, false, false], type + ' ' + id);
    assert.equal(now.categories.length, ALL.length);
    assert.equal(YTG.ageText(now), 'No age preset (most restrictive)');
  }
});

test('a block for one profile is that profile\'s only; a block for all reaches everyone', () => {
  const s = setUp();
  pick(s, 'FULL_UNICORN', 'alex');
  block(s, { id: ID, name: 'Loud Cats' }, who(s).key);
  assert.equal(sees(s, 'FULL_UNICORN', 'alex', ID), 'block');
  assert.equal(sees(s, 'FULL_UNICORN', 'sammy', ID), 'allow');
  assert.equal(sees(s, 'CORE_ID', 'dad', ID), 'allow');
  block(s, { id: OTHER, name: 'Bad' });
  assert.equal(sees(s, 'FULL_UNICORN', 'alex', OTHER), 'block');
  assert.equal(sees(s, 'FULL_UNICORN', 'sammy', OTHER), 'block');
});

test('a block for all can be lifted on one profile, and blocking for all again ends the exception', () => {
  const s = setUp();
  block(s, { id: ID, name: 'Loud Cats' });
  pick(s, 'FULL_UNICORN', 'sammy');
  unblock(s, { id: ID, name: 'Loud Cats' }, who(s).key);
  assert.equal(sees(s, 'FULL_UNICORN', 'sammy', ID), 'allow');
  assert.equal(sees(s, 'FULL_UNICORN', 'alex', ID), 'block');
  block(s, { id: ID, name: 'Loud Cats' });
  assert.equal(sees(s, 'FULL_UNICORN', 'sammy', ID), 'block');
});

test('unblocking for all clears every profile; what was kept about a channel goes with its last block', () => {
  const s = setUp();
  pick(s, 'FULL_UNICORN', 'sammy');
  const key = who(s).key;
  YTG.saveDevice(s, YTG.applyAction(YTG.loadDevice(s), 'block', { id: ID }, 0, {}, 'adult_themes', key));
  assert.equal(YTG.loadDevice(s).tags[ID], 'adult_themes');
  unblock(s, { id: ID });
  assert.equal(sees(s, 'FULL_UNICORN', 'sammy', ID), 'allow');
  assert.equal(YTG.loadDevice(s).tags[ID], undefined);
});

test('the list shows whose each block is', () => {
  const s = setUp();
  pick(s, 'FULL_UNICORN', 'sammy');
  const key = who(s).key;
  block(s, { id: ID }, key);
  block(s, { id: OTHER });
  const scopes = (k) => YTG.blockEntries(YTG.loadDevice(s), null, k, {}).map((e) => e.scope);
  assert.deepEqual(scopes(key), ['all', 'this']);
  assert.deepEqual(scopes(null), ['all', 'one']);
  assert.deepEqual(scopes('f'.repeat(64)), ['all']);
});

test('an identity that cannot be read gets the strictest of everything', () => {
  const s = setUp();
  block(s, { id: ID }, who(s).key);
  s.setItem(YTG.identityKey, 'nonsense');
  const now = YTG.loadSettings(s, null);
  assert.deepEqual([now.categories.length, now.shorts], [ALL.length, false]);
  assert.equal(YTG.decide(ID, YTG.loadRules(s, null, 1)), 'block');
});

test('going back to the Default keeps the profile\'s own blocks', () => {
  const s = setUp();
  const key = who(s).key;
  block(s, { id: ID }, key);
  YTG.saveDevice(s, YTG.dropViewing(YTG.loadDevice(s), key));
  const now = YTG.loadSettings(s, null);
  assert.deepEqual([now.ownProfile, now.shorts, now.block], [false, false, [ID]]);
});

test('profiles go into a backup and come back; an older backup leaves them; bad records are dropped', () => {
  const s = setUp();
  const key = who(s).key;
  YTG.saveDevice(s, YTG.applyAction(YTG.loadDevice(s), 'block', { id: ID, name: 'Loud Cats' }, 0, {}, 'adult_themes', key));
  const device = YTG.loadDevice(s);
  const payload = YTG.backupPayload(device, false);
  const restored = YTG.backupMerge({}, payload);
  assert.deepEqual(restored.device.profiles, device.profiles);
  assert.equal(restored.device.tags[ID], 'adult_themes');
  assert.equal(restored.device.pairs[ID], 'loud cats');
  const bad = 'f'.repeat(64);
  payload.s.profiles[bad] = { categories: 'all', block: ['x'] };
  assert.equal(YTG.backupMerge({}, payload).device.profiles[bad], undefined);
  assert.deepEqual(YTG.backupMerge(device, YTG.backupPayload({}, true)).device.profiles, device.profiles);
});

test('Content filters opens the rules of whoever is using the TV', () => {
  const row = (s) => YTG.settingsRows(s, {}, true, 0, 'main').find((r) => r.title === 'Content filters');
  assert.deepEqual([row({ defaults: {} }).id, row({ defaults: {} }).subtitle], ['menu-default', 'Default profile: most restrictive']);
  assert.deepEqual([row({ own: {} }).id, row({ own: {} }).subtitle], ['menu-own', 'This profile: same as Default']);
  assert.equal(row({ own: { own: true, ageBand: 'middle', shorts: true } }).subtitle, 'This profile: 9 to 12');
  const ids = (s, m) => YTG.settingsRows(s, {}, true, 0, m).map((r) => r.id);
  assert.deepEqual(ids({ own: { own: true } }, 'own'), ['sub-age', 'sub-cats', 'sub-words', 'sub-block', 'shorts']);
  assert.deepEqual(ids({ defaults: {} }, 'default'), ['sub-age', 'sub-cats', 'sub-words', 'sub-block', 'shorts']);
});

test('a cleared Default preset beats the one the app was built with', () => {
  const built = { ageBand: 'teen' };
  assert.equal(YTG.viewing({}, built, null).ageBand, 'teen');
  assert.equal(YTG.viewing({ ageBand: '' }, built, null).ageBand, '');
});

// Runs the hook as the app would start on profile `id`.
const start = (id, shorts) => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
  const s = setUp(), run = { s, reloads: 0, later: [] };
  pick(s, 'FULL_UNICORN', id);
  s.setItem('ytaf-configuration', JSON.stringify({ enableShorts: shorts }));
  const window = { localStorage: s, sessionStorage: store(), location: { hash: '', reload: () => { run.reloads++; } },
    setTimeout: (f) => run.later.push(f) };
  let owner = null;
  const context = { window, console, YTG: Object.assign({}, YTG, { filterResponse: () => ({}), findOwner: () => owner }) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../clients/tizen/hook.js'), 'utf8'), context);
  run.load = () => vm.runInContext('JSON.parse("{}")', context);
  run.learn = (channel) => {
    owner = channel;
    vm.runInContext('JSON.parse(\'{"contents":{"singleColumnWatchNextResults":{}}}\')', context);
    owner = null;
  };
  return run;
};

test('a profile with more Shorts restarts the app, so that they appear', () => {
  const run = start('alex', false);
  pick(run.s, 'FULL_UNICORN', 'sammy');
  run.load();
  assert.equal(run.reloads, 1);
});

test('a lost identity restarts the app only if it is still lost shortly after', () => {
  const lost = start('sammy', true);
  lost.s.setItem(YTG.identityKey, 'nonsense');
  lost.load();
  assert.equal(lost.reloads, 0, 'not at once');
  lost.later.forEach((f) => f());
  assert.equal(lost.reloads, 1);
  const passing = start('sammy', true);
  passing.s.setItem(YTG.identityKey, 'nonsense');
  passing.load();
  pick(passing.s, 'FULL_UNICORN', 'sammy');
  passing.load();
  const before = passing.reloads;
  passing.later.forEach((f) => f());
  assert.equal(passing.reloads, before);
});

test('a channel blocked for one child restarts the app when switching to that child', () => {
  const run = start('sammy', true);
  const key = YTG.identity(JSON.stringify({ data: { identityType: 'FULL_UNICORN', effectiveObfuscatedGaiaId: 'alex' } })).key;
  const d = YTG.loadDevice(run.s);
  d.profiles[key] = { categories: YTG.ageBand('teen').categories, shorts: true, block: [ID] };
  YTG.saveDevice(run.s, d);
  pick(run.s, 'FULL_UNICORN', 'alex');
  run.load();
  assert.equal(run.reloads, 1);
});

// The hook itself: switching profile swaps the rules and Shorts.
test('switching profile in the running app', () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
  const s = setUp();
  pick(s, 'FULL_UNICORN', 'sammy');
  let reloads = 0;
  const window = { localStorage: s, sessionStorage: store(), location: { hash: '', reload: () => { reloads++; } } };
  const context = { window, console, YTG: Object.assign({}, YTG, { filterResponse: () => ({}), findOwner: () => null }) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../clients/tizen/hook.js'), 'utf8'), context);
  const shorts = () => JSON.parse(s.getItem('ytaf-configuration') || '{}').enableShorts;
  const load = () => vm.runInContext('JSON.parse("{}")', context);
  assert.equal(window.guardianTube.rules.categories.length, ALL.length - 1);
  pick(s, 'FULL_UNICORN', 'alex');
  load();
  assert.deepEqual([window.guardianTube.rules.categories.length, shorts(), reloads], [ALL.length, false, 1]);
  pick(s, 'FULL_UNICORN', 'sammy');
  load();
  assert.deepEqual([window.guardianTube.rules.categories.length, shorts(), reloads], [ALL.length - 1, true, 1]);
});

// A shared-list entry for `ID`, as the TV would cache it.
const publish = (s) => s.setItem('yt-guardian-list', JSON.stringify({ schema: 1, version: '1', channels: { [ID]: { categories: ['adult_themes'] } } }));

test('neither unblocking a one-child block nor an exception gets past the shared list', () => {
  const s = setUp();
  const key = who(s).key;
  block(s, { id: ID, name: 'Loud Cats' }, key);
  unblock(s, { id: ID, name: 'Loud Cats' }, key);
  assert.deepEqual(YTG.loadDevice(s).profiles[key].allow || [], []);
  block(s, { id: ID, name: 'Loud Cats' });
  unblock(s, { id: ID, name: 'Loud Cats' }, key);
  assert.equal(sees(s, 'FULL_UNICORN', 'sammy', ID), 'allow');
  publish(s);
  assert.equal(sees(s, 'FULL_UNICORN', 'sammy', ID), 'block');
});

test('unblocking for all from the list ends a profile\'s exception', () => {
  const s = setUp();
  const key = who(s).key;
  block(s, { id: ID });
  unblock(s, { id: ID }, key);
  assert.deepEqual(YTG.applyRemove(YTG.loadDevice(s), 'block', ID).profiles[key].allow, []);
});

test('restoring an older backup does not bring back an exception to a later block', () => {
  const s = setUp();
  const key = who(s).key;
  block(s, { id: ID });
  unblock(s, { id: ID }, key);
  const older = YTG.backupPayload(YTG.loadDevice(s), true);
  assert.deepEqual(YTG.backupMerge({}, older).device.profiles[key].allow, [ID]);
  block(s, { id: ID });
  assert.deepEqual(YTG.backupMerge(YTG.loadDevice(s), older).device.profiles[key].allow || [], []);
});

test('a name blocked for one child stays that child\'s when its ID is learnt by an unknown account', () => {
  const run = start('sammy', true);
  const key = YTG.identity(run.s.getItem(YTG.identityKey)).key;
  const d = YTG.loadDevice(run.s);
  d.profiles[key].blockNames = ['loud cats'];
  d.share = true;
  YTG.saveDevice(run.s, d);
  run.s.setItem(YTG.identityKey, 'nonsense');
  run.load();
  run.learn({ id: ID, name: 'Loud Cats' });
  const after = YTG.loadDevice(run.s);
  assert.equal(after.block, undefined);
  assert.deepEqual(after.profiles[key].block, [ID]);
});

test('unblocking from a tile that gives only the ID also lifts the block by name, and is not relearnt', () => {
  const run = start('sammy', true);
  const s = run.s, key = who(s).key;
  block(s, { id: ID, name: 'Loud Cats' });
  unblock(s, { id: ID }, key);
  assert.deepEqual(YTG.loadDevice(s).profiles[key].allowNames, ['loud cats']);
  assert.equal(YTG.decide(ID, YTG.loadRules(s, null, 1), 'Loud Cats'), 'allow');
  const before = s.getItem('yt-guardian-settings');
  run.load();
  run.learn({ id: ID, name: 'Loud Cats' });
  assert.equal(s.getItem('yt-guardian-settings'), before);
});

test('names come from the Who\'s watching list when an account matches a known profile; typed names win', () => {
  const YTG = require('../clients/tizen/loader.js');
  require('../core/youtube-tv.js');
  const kid = YTG.sha256('GAIA-SAMMY-123456');
  const store = { getItem: (k) => k === 'yt.leanback.default::available-identities'
    ? JSON.stringify({ data: [{ identityType: 'UNICORN_LITE_PROFILE', effectiveObfuscatedGaiaId: 'GAIA-SAMMY-123456', identityCredentials: 'SECRET-TOKEN' }] }) : null };
  const known = YTG.knownIdentities(store);
  assert.deepEqual(known, [{ key: kid, name: null }], 'only the fingerprint is read, never the credentials');
  YTG.accountItems.length = 0;
  YTG.filterResponse({ contents: [{ accountItem: { accountName: { simpleText: 'Sammy' }, serviceEndpoint: { x: { id: 'GAIA-SAMMY-123456', token: 'a'.repeat(200) } } } },
    { accountItem: { accountName: { simpleText: 'Stranger' }, serviceEndpoint: { id: 'OTHER-ID-9999999' } } }] },
    { mode: 'blocklist', block: [], blockNames: [], allow: [], allowNames: [], words: [], videos: {}, channels: {} });
  const seen = YTG.accountItems.splice(0);
  assert.equal(seen.length, 2);
  assert.ok(!JSON.stringify(seen).includes('aaaa'), 'long tokens are never kept');
  assert.deepEqual(YTG.nameProbe(known, seen), { listed: 2, known: 1, matched: 1 });
  const learned = YTG.learnNames({}, known, seen);
  assert.deepEqual(learned.autoNames, { [kid]: 'Sammy' });
  assert.equal(YTG.learnNames(learned, known, seen), null, 'nothing new, nothing saved');
  assert.deepEqual(YTG.learnNames({ names: { [kid]: 'Sammi' } }, known, seen).names, { [kid]: 'Sammi' }, 'a typed name is never replaced');
  assert.equal(YTG.learnNames({ names: { [kid]: 'Sammi' } }, known, seen).autoNames[kid], 'Sammy', 'but the automatic one is still learned');
});

// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const GT = require('../clients/tizen/panel.js');

const store = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } });
const pick = (s, type, id) => s.setItem(GT.identityKey, JSON.stringify({ data: { identityType: type, effectiveObfuscatedGaiaId: id } }));
const ALL = GT.CATEGORIES.map((c) => c[0]);

const ID = 'UC' + 'n'.repeat(22), OTHER = 'UC' + 's'.repeat(22);
const who = (s) => GT.who(s);
// The Default is left as it comes; Sammy's profile is given 13 and over.
const setUp = () => {
  const s = store();
  pick(s, 'FULL_UNICORN', 'sammy');
  const band = GT.ageBand('teen');
  GT.saveDevice(s, GT.saveViewing(GT.loadDevice(s), null, who(s).key, { ageBand: 'teen', categories: band.categories, shorts: true }));
  return s;
};
const block = (s, channel, key) => GT.saveDevice(s, GT.applyAction(GT.loadDevice(s), 'block', channel, 0, GT.loadSettings(s, null), '', key));
const unblock = (s, channel, key) => GT.saveDevice(s, GT.applyAction(GT.loadDevice(s), 'unblock', channel, 0, GT.loadSettings(s, null), '', key));
const sees = (s, type, id, channel) => { pick(s, type, id); return GT.decide(channel, GT.loadRules(s, null, 1)); };

test('the Default is strict with nothing set up, and a child profile has its own rules', () => {
  const s = setUp();
  let now = GT.loadSettings(s, null);
  assert.deepEqual([now.ageBand, now.shorts, now.ownProfile], ['teen', true, true]);
  for (const [type, id] of [['FULL_UNICORN', 'alex'], ['CORE_ID', 'dad'], ['CORE_ID', 'sammy']]) {
    pick(s, type, id);
    now = GT.loadSettings(s, null);
    assert.deepEqual([now.ageBand, now.shorts, now.ownProfile], [undefined, false, false], type + ' ' + id);
    assert.equal(now.categories.length, ALL.length);
    assert.equal(GT.ageText(now), 'No age preset (most restrictive)');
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
  GT.saveDevice(s, GT.applyAction(GT.loadDevice(s), 'block', { id: ID }, 0, {}, 'adult_themes', key));
  assert.equal(GT.loadDevice(s).tags[ID], 'adult_themes');
  unblock(s, { id: ID });
  assert.equal(sees(s, 'FULL_UNICORN', 'sammy', ID), 'allow');
  assert.equal(GT.loadDevice(s).tags[ID], undefined);
});

test('the list shows whose each block is', () => {
  const s = setUp();
  pick(s, 'FULL_UNICORN', 'sammy');
  const key = who(s).key;
  block(s, { id: ID }, key);
  block(s, { id: OTHER });
  const scopes = (k) => GT.blockEntries(GT.loadDevice(s), null, k, {}).map((e) => e.scope);
  assert.deepEqual(scopes(key), ['all', 'this']);
  assert.deepEqual(scopes(null), ['all', 'one']);
  assert.deepEqual(scopes('f'.repeat(64)), ['all']);
});

test('an identity that cannot be read gets the strictest of everything', () => {
  const s = setUp();
  block(s, { id: ID }, who(s).key);
  s.setItem(GT.identityKey, 'nonsense');
  const now = GT.loadSettings(s, null);
  assert.deepEqual([now.categories.length, now.shorts], [ALL.length, false]);
  assert.equal(GT.decide(ID, GT.loadRules(s, null, 1)), 'block');
});

test('going back to the Default keeps the profile\'s own blocks', () => {
  const s = setUp();
  const key = who(s).key;
  block(s, { id: ID }, key);
  GT.saveDevice(s, GT.dropViewing(GT.loadDevice(s), key));
  const now = GT.loadSettings(s, null);
  assert.deepEqual([now.ownProfile, now.shorts, now.block], [false, false, [ID]]);
});

test('profiles go into a backup and come back; an older backup leaves them; bad records are dropped', () => {
  const s = setUp();
  const key = who(s).key;
  GT.saveDevice(s, GT.applyAction(GT.loadDevice(s), 'block', { id: ID, name: 'Loud Cats' }, 0, {}, 'adult_themes', key));
  const device = GT.loadDevice(s);
  const payload = GT.backupPayload(device, false);
  const restored = GT.backupMerge({}, payload);
  assert.deepEqual(restored.device.profiles, device.profiles);
  assert.equal(restored.device.tags[ID], 'adult_themes');
  assert.equal(restored.device.pairs[ID], 'loud cats');
  const bad = 'f'.repeat(64);
  payload.s.profiles[bad] = { categories: 'all', block: ['x'] };
  assert.equal(GT.backupMerge({}, payload).device.profiles[bad], undefined);
  assert.deepEqual(GT.backupMerge(device, GT.backupPayload({}, true)).device.profiles, device.profiles);
});

test('Content filters opens the rules of whoever is using the TV', () => {
  const row = (s) => GT.settingsRows(s, {}, true, 0, 'main').find((r) => r.title === 'Content filters');
  assert.deepEqual([row({ defaults: {} }).id, row({ defaults: {} }).subtitle], ['menu-default', 'Default profile: most restrictive']);
  assert.deepEqual([row({ own: {} }).id, row({ own: {} }).subtitle], ['menu-own', 'This profile: same as Default']);
  assert.equal(row({ own: { own: true, ageBand: 'middle', shorts: true } }).subtitle, 'This profile: 9 to 12');
  const ids = (s, m) => GT.settingsRows(s, {}, true, 0, m).map((r) => r.id);
  assert.deepEqual(ids({ own: { own: true } }, 'own'), ['sub-age', 'sub-cats', 'sub-words', 'sub-block', 'shorts', 'pause']);
  assert.deepEqual(ids({ defaults: {} }, 'default'), ['sub-age', 'sub-cats', 'sub-words', 'sub-block', 'shorts', 'sub-parents', 'pause']);
  assert.ok(!GT.settingsRows({ defaults: {} }, { type: 'X' }, false, 0, 'default').some((r) => r.id === 'sub-parents'), 'only on a parent\'s profile');
});

test('a cleared Default preset beats the one the app was built with', () => {
  const built = { ageBand: 'teen' };
  assert.equal(GT.viewing({}, built, null).ageBand, 'teen');
  assert.equal(GT.viewing({ ageBand: '' }, built, null).ageBand, '');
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
  const context = { window, console, GT: Object.assign({}, GT, { filterResponse: () => ({}), findOwner: () => owner }) };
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
  lost.s.setItem(GT.identityKey, 'nonsense');
  lost.load();
  assert.equal(lost.reloads, 0, 'not at once');
  lost.later.forEach((f) => f());
  assert.equal(lost.reloads, 1);
  const passing = start('sammy', true);
  passing.s.setItem(GT.identityKey, 'nonsense');
  passing.load();
  pick(passing.s, 'FULL_UNICORN', 'sammy');
  passing.load();
  const before = passing.reloads;
  passing.later.forEach((f) => f());
  assert.equal(passing.reloads, before);
});

test('a channel blocked for one child restarts the app when switching to that child', () => {
  const run = start('sammy', true);
  const key = GT.identity(JSON.stringify({ data: { identityType: 'FULL_UNICORN', effectiveObfuscatedGaiaId: 'alex' } })).key;
  const d = GT.loadDevice(run.s);
  d.profiles[key] = { categories: GT.ageBand('teen').categories, shorts: true, block: [ID] };
  GT.saveDevice(run.s, d);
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
  const context = { window, console, GT: Object.assign({}, GT, { filterResponse: () => ({}), findOwner: () => null }) };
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
  assert.deepEqual(GT.loadDevice(s).profiles[key].allow || [], []);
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
  assert.deepEqual(GT.applyRemove(GT.loadDevice(s), 'block', ID).profiles[key].allow, []);
});

test('restoring an older backup does not bring back an exception to a later block', () => {
  const s = setUp();
  const key = who(s).key;
  block(s, { id: ID });
  unblock(s, { id: ID }, key);
  const older = GT.backupPayload(GT.loadDevice(s), true);
  assert.deepEqual(GT.backupMerge({}, older).device.profiles[key].allow, [ID]);
  block(s, { id: ID });
  assert.deepEqual(GT.backupMerge(GT.loadDevice(s), older).device.profiles[key].allow || [], []);
});

test('a name blocked for one child stays that child\'s when its ID is learnt by an unknown account', () => {
  const run = start('sammy', true);
  const key = GT.identity(run.s.getItem(GT.identityKey)).key;
  const d = GT.loadDevice(run.s);
  d.profiles[key].blockNames = ['loud cats'];
  d.share = true;
  GT.saveDevice(run.s, d);
  run.s.setItem(GT.identityKey, 'nonsense');
  run.load();
  run.learn({ id: ID, name: 'Loud Cats' });
  const after = GT.loadDevice(run.s);
  assert.equal(after.block, undefined);
  assert.deepEqual(after.profiles[key].block, [ID]);
});

test('unblocking from a tile that gives only the ID also lifts the block by name, and is not relearnt', () => {
  const run = start('sammy', true);
  const s = run.s, key = who(s).key;
  block(s, { id: ID, name: 'Loud Cats' });
  unblock(s, { id: ID }, key);
  assert.deepEqual(GT.loadDevice(s).profiles[key].allowNames, ['loud cats']);
  assert.equal(GT.decide(ID, GT.loadRules(s, null, 1), 'Loud Cats'), 'allow');
  const before = s.getItem('yt-guardian-settings');
  run.load();
  run.learn({ id: ID, name: 'Loud Cats' });
  assert.equal(s.getItem('yt-guardian-settings'), before);
});

test('names come from the Who\'s watching list when an account matches a known profile; typed names win', () => {
  const GT = require('../clients/tizen/loader.js');
  require('../core/youtube-tv.js');
  const kid = GT.sha256('GAIA-SAMMY-123456');
  const store = { getItem: (k) => k === 'yt.leanback.default::available-identities'
    ? JSON.stringify({ data: [{ identityType: 'UNICORN_LITE_PROFILE', effectiveObfuscatedGaiaId: 'GAIA-SAMMY-123456', identityCredentials: 'SECRET-TOKEN' }] }) : null };
  const known = GT.knownIdentities(store);
  assert.deepEqual(known, [{ key: kid, name: null }], 'only the fingerprint is read, never the credentials');
  const whole = []; GT.accountSeen = (a) => whole.push(a.accountName.simpleText);
  GT.accountItems.length = 0;
  GT.filterResponse({ contents: [{ accountItem: { accountName: { simpleText: 'Sammy' }, serviceEndpoint: { x: { id: 'GAIA-SAMMY-123456', token: 'a'.repeat(200) } } } },
    { accountItem: { accountName: { simpleText: 'Stranger' }, serviceEndpoint: { id: 'OTHER-ID-9999999' } } }] },
    { mode: 'blocklist', block: [], blockNames: [], allow: [], allowNames: [], words: [], videos: {}, channels: {} });
  const seen = GT.accountItems.splice(0);
  delete GT.accountSeen;
  assert.deepEqual(whole.sort(), ['Sammy', 'Stranger'], 'the phone version sees the accounts too');
  assert.equal(seen.length, 2);
  assert.ok(!JSON.stringify(seen).includes('aaaa'), 'long tokens are never kept');
  assert.deepEqual(GT.nameProbe(known, seen), { listed: 2, known: 1, matched: 1 });
  const learned = GT.learnNames({}, known, seen);
  assert.deepEqual(learned.autoNames, { [kid]: 'Sammy' });
  assert.equal(GT.learnNames(learned, known, seen), null, 'nothing new, nothing saved');
  assert.deepEqual(GT.learnNames({ names: { [kid]: 'Sammi' } }, known, seen).names, { [kid]: 'Sammi' }, 'a typed name is never replaced');
  assert.equal(GT.learnNames({ names: { [kid]: 'Sammi' } }, known, seen).autoNames[kid], 'Sammy', 'but the automatic one is still learned');
});

// ---- "Parents' profiles: nothing blocked" ----
const free = (more) => {
  const s = store();
  GT.saveDevice(s, { pin: '2597', parentFree: true, block: [ID], words: ['loud'], ...more });
  GT.liftedNow = null;
  return s;
};
const state = (s) => { const r = GT.loadRules(s, null, 1), g = GT.loadSettings(s, null); return [r.parentOpen === true, g.shorts, GT.decide(ID, r) === 'allow']; };
const OPEN = [true, true, true], SHUT = [false, false, false];

test('a parent\'s profile with nothing blocked: only after the PIN, only there, only in this sitting', () => {
  for (const switchPin of [false, true]) {
    const s = free({ switchPin }), session = { ...store(), removeItem(k) { delete this.data[k]; } };
    s.removeItem = (k) => { delete s.data[k]; };
    pick(s, 'CORE_ID', 'dad');
    GT.profileStart(s, session, null, 1e6);
    assert.deepEqual(state(s), SHUT, 'the app opens on a parent: the Default\'s rules');
    assert.equal(GT.loadSettings(s, null).parentPin, true, 'the PIN is always asked there');
    assert.equal(GT.switchLift(s, null, session), true, 'the PIN changes the rules, so the page restarts');
    assert.deepEqual(state(s), OPEN);
    assert.equal(GT.switchLift(s, null, session), false, 'a second PIN changes nothing');
    GT.profileStart(s, session, null, 1e6);
    assert.deepEqual(state(s), OPEN, 'the page restarting itself keeps it');
    GT.wake(s, session, null, 1e6);
    assert.deepEqual(state(s), SHUT, 'the TV was away');
    GT.switchLift(s, null, session);
    for (const [type, id] of [['FULL_UNICORN', 'sammy'], ['UNAUTHENTICATED_IDENTITY_TYPE', ''], ['CORE_ID', 'mum'], ['FULL_UNICORN', 'dad']]) {
      pick(s, type, id);
      assert.deepEqual(state(s), SHUT, type + ' ' + id);
    }
  }
});

test('nothing blocked needs a PIN on this TV, and only the value true counts', () => {
  for (const device of [{ parentFree: true }, { pin: '2597', parentFree: 'yes' }, { pin: '2597', parentFree: 1 }, { pin: '2597' }]) {
    const s = store();
    GT.saveDevice(s, { ...device, block: [ID] });
    pick(s, 'CORE_ID', 'dad');
    GT.liftedNow = who(s).key;
    assert.deepEqual(state(s), SHUT, JSON.stringify(device));
  }
  const s = store();
  GT.saveDevice(s, { pin: '2597', block: [ID] });
  pick(s, 'CORE_ID', 'dad');
  GT.liftedNow = who(s).key;
  assert.equal(GT.loadRules(s, { parentFree: true }, 1).parentOpen, undefined, 'not from the built-in settings');
  GT.liftedNow = null;
});

test('nothing blocked is not in a backup, and a restore does not turn it on or off', () => {
  assert.ok(!JSON.stringify(GT.backupPayload({ parentFree: true }, false)).includes('parentFree'));
  const payload = GT.backupPayload({ block: [OTHER] }, false);
  payload.s.parentFree = true;
  assert.equal(GT.backupMerge({}, payload).device.parentFree, undefined);
  assert.equal(GT.backupMerge({ parentFree: true }, GT.backupPayload({}, false)).device.parentFree, true);
});

test('the PIN a parent gave is over once the page started on another account; a guest is not asked for it', () => {
  for (const switchPin of [false, true]) {
    const s = free({ switchPin }), session = { ...store(), removeItem(k) { delete this.data[k]; } };
    s.removeItem = (k) => { delete s.data[k]; };
    for (const [type, id] of [['FULL_UNICORN', 'sammy'], ['UNAUTHENTICATED_IDENTITY_TYPE', '']]) {
      pick(s, 'CORE_ID', 'dad');
      GT.profileStart(s, session, null, 1e6);
      GT.switchLift(s, null, session);
      assert.deepEqual(state(s), OPEN);
      pick(s, type, id);
      assert.notEqual(GT.loadSettings(s, null).parentPin, true);
      GT.profileStart(s, session, null, 1e6);
      pick(s, 'CORE_ID', 'dad');
      GT.profileStart(s, session, null, 1e6);
      assert.deepEqual(state(s), SHUT, type);
    }
  }
});

test('the rules changing restarts the page both ways', () => {
  const open = { rules: { parentOpen: true }, shorts: true }, shut = { rules: {}, shorts: true };
  assert.deepEqual([GT.needsReload(open, shut), GT.needsReload(shut, open), GT.needsReload(open, open)], [true, true, false]);
});

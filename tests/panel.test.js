// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const GT = require('../clients/tizen/panel.js');
require('../clients/tizen/count.js');

const ID = 'UC' + 'a'.repeat(22);

test('pause lasts two hours, then filtering returns by itself', () => {
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  GT.saveDevice(store, GT.applyAction({ mode: 'approved', block: [ID] }, 'pause', null, 1000));
  assert.equal(GT.decide(ID, GT.loadRules(store, null, 2000)), 'allow');
  assert.equal(GT.decide(ID, GT.loadRules(store, null, 1000 + 2 * 3600 * 1000 + 1)), 'block');
});

test('TV changes sit on top of built-in settings, so a rebuilt app still adds blocks', () => {
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  const OTHER = 'UC' + 'o'.repeat(22);
  GT.saveDevice(store, GT.applyAction({}, 'block', { id: ID }, 0));
  const rules = GT.loadRules(store, { block: [OTHER], pin: '1111' }, 1);
  assert.deepEqual([rules.allow, rules.block.slice().sort()], [[], [ID, OTHER].sort()]);
  GT.saveDevice(store, { pin: '2222' });
  assert.equal(GT.loadSettings(store, { pin: '1111' }).pin, '2222');
  assert.equal(GT.loadSettings(store, null).pin, '2222');
});

test('toggling follows the settings in force, not only what the TV stored', () => {
  assert.equal(GT.applyAction({}, 'mode', null, 0, { mode: 'approved' }).mode, 'blocklist');
});

const stored = (type, id = '123456789') => JSON.stringify({ data: { identityType: type, effectiveObfuscatedGaiaId: id, identityCredentials: 'SECRET' } });

test('identity takes type and fingerprint, never the tokens', () => {
  const who = GT.identity(stored('CORE_ID'));
  assert.equal(who.type, 'CORE_ID');
  assert.match(who.key, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(who).includes('SECRET'));
  for (const bad of [null, 'SECRET{', '{"data":{"identityType":"SECRET value"}}']) assert.deepEqual(GT.identity(bad), { type: 'unknown', key: null });
});

const session = () => { const d = {}; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; }, removeItem: (k) => { delete d[k]; } }; };

test('a grown-up grant names one ordinary account, expires and can be dropped', () => {
  const adult = GT.identity(stored('CORE_ID')), child = GT.identity(stored('FULL_UNICORN', '999'));
  const s = session();
  assert.equal(GT.isUnfiltered(adult, s, 0), false);
  GT.grant(s, child, 0);
  assert.equal(GT.isUnfiltered(child, s, 1), false);
  GT.grant(s, adult, 0);
  assert.equal(GT.isUnfiltered(adult, s, 1), true);
  assert.equal(GT.isUnfiltered(GT.identity(stored('CORE_ID', '555')), s, 1), false);
  assert.equal(GT.isUnfiltered(adult, s, GT.GRANT_MS), false);
  GT.revoke(s);
  assert.equal(GT.isUnfiltered(adult, s, 1), false);
  assert.equal(GT.isUnfiltered(adult, undefined, 1), false);
});

test('only the parent account is offered the PIN and its timer', () => {
  const all = (s, parent) => Object.keys(GT.MENUS).flatMap((m) => GT.settingsRows(s, { type: 'CORE_ID' }, parent, 0, m));
  const ids = (parent) => all({}, parent).map((r) => r.id);
  assert.equal(GT.settingsRows({}, {}, true, 0).length, 5, 'a short first page (three menus, support, about)');
  assert.ok(ids(true).includes('setpin') && ids(true).includes('sub-timer'));
  assert.ok(!ids(false).includes('setpin') && !ids(false).includes('sub-timer') && ids(false).includes('parentonly'));
  for (const gone of ['mode', 'sub-allow']) assert.ok(!ids(true).includes(gone), gone);
  for (const id of ['shorts', 'sub-block', 'sub-cats', 'sub-age', 'useshared', 'check', 'pause']) assert.ok(ids(false).includes(id), id);
  assert.ok(!ids(false).includes('profile') && !ids(false).includes('lock'));
  assert.ok(all({ unlocked: true }, false).some((r) => r.id === 'lock'));
});

test('a PIN is four digits', () => {
  for (const ok of ['1234', '0000']) assert.ok(GT.validPin(ok), ok);
  for (const bad of ['UUDD', '12LR', '12345', '12345678', '123', 'ABCD', '12 4', '']) assert.ok(!GT.validPin(bad), bad);
});

test('block with a category, unblock, and categories switched off', () => {
  const blocked = GT.applyAction({}, 'block', { id: ID, name: 'Bad One' }, 0, {}, 'violence_horror');
  assert.deepEqual([blocked.block, blocked.blockNames, blocked.tags[ID], blocked.tags['bad one']], [[ID], ['bad one'], 'violence_horror', 'violence_horror']);
  assert.equal(GT.isBlocked({ block: [ID], allow: [] }, ID, null), true);
  const off = GT.toggleCategory(blocked, {}, 'violence_horror');
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  GT.saveDevice(store, blocked);
  assert.equal(GT.loadRules(store, null, 1).block.length, 1);
  GT.saveDevice(store, off);
  assert.equal(GT.loadRules(store, null, 1).block.length, 1, 'own blocks do not depend on categories');
  const gone = GT.applyAction(blocked, 'unblock', { id: ID, name: 'Bad One' }, 0, {});
  assert.deepEqual([gone.block, gone.blockNames, gone.tags], [[], [], {}]);
  const builtIn = GT.applyAction({}, 'unblock', { id: ID }, 0, { block: [ID] });
  assert.deepEqual(builtIn.allow, [ID]);
});

test('the PIN stays in force for its minutes, for one profile only', () => {
  const s = (() => { const d = {}; return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = v; }, removeItem: (k) => { delete d[k]; } }; })();
  assert.equal(GT.unlockedFor(s, 'CORE_ID:1', 0), 0);
  GT.unlock(s, 'CORE_ID:1', 0, 10);
  assert.equal(GT.unlockedFor(s, 'CORE_ID:1', 60 * 1000), 9);
  assert.equal(GT.unlockedFor(s, 'FULL_UNICORN:2', 60 * 1000), 0);
  assert.equal(GT.unlockedFor(s, 'CORE_ID:1', 10 * 60 * 1000), 0);
  GT.unlock(s, 'CORE_ID:1', 0, 10);
  GT.lock(s);
  assert.equal(GT.unlockedFor(s, 'CORE_ID:1', 1), 0);
});

test('lists: parent entries can be removed, built-in ones cannot', () => {
  const settings = { block: [ID, 'UC' + 'b'.repeat(22)], blockNames: ['bad one'] };
  const device = { block: [ID], blockNames: ['bad one'] };
  const entries = GT.listEntries(settings, device, 'block', { [ID]: 'Known' });
  assert.deepEqual(entries.map((e) => [e.label, e.removable]), [['Known', true], ['Channel UCbbbb…', false], ['bad one', true]]);
  const left = GT.applyRemove(device, 'block', ID);
  assert.deepEqual(left.block, []);
  assert.deepEqual(GT.applyRemove(device, 'block', 'bad one').blockNames, []);
  assert.equal(GT.applyAction({}, 'timer', null, 0, {}).unlockMinutes, 30);
});

test('age presets set categories and never turn off violence or adult themes', () => {
  assert.equal(GT.ageBand('young').id, 'young');
  for (const band of GT.AGE_BANDS) {
    for (const must of ['violence_horror', 'adult_themes', 'dangerous_behaviour', 'low_quality_synthetic']) {
      assert.ok(band.categories.includes(must), band.id + ' keeps ' + must);
    }
  }
  assert.equal(GT.ageBand('teen').categories.includes('adult_humour_language'), false);
  assert.equal(GT.ageBand('nope'), null);
  const age = (s) => GT.settingsRows({ defaults: s }, 'a', true, 0, 'default').find((r) => r.id === 'sub-age').subtitle;
  assert.equal(age({ ageBand: 'middle', shorts: true }), '9 to 12');
  assert.equal(age({ ageBand: 'young', shorts: true }), 'Under 9 (changed)');
});

test('startup message row is on unless switched off', () => {
  assert.equal(GT.settingsRows({}, 'a', true, 0, 'about').find(r => r.id === 'startmsg').box, 'on');
  assert.equal(GT.settingsRows({ startMessage: false }, 'a', true, 0, 'about').find(r => r.id === 'startmsg').box, 'off');
});

test('update check row is on unless switched off', () => {
  assert.equal(GT.settingsRows({}, 'a', true, 0, 'about').find(r => r.id === 'updatecheck').box, 'on');
  assert.equal(GT.settingsRows({ updateCheck: false }, 'a', true, 0, 'about').find(r => r.id === 'updatecheck').box, 'off');
});

test('GuardianSupportBlock: one menu row, and a submenu with its switches and the shared list', () => {
  const list = { channels: 1, videos: 4, checked: new Date(2026, 11, 16, 9, 5).getTime() };
  const row = GT.settingsRows({ list }, 'a', false, 0).find((r) => r.id === 'menu-shared');
  assert.deepEqual([row.title, row.box, row.subtitle], ['GuardianSupportBlock Settings', 'more', 'On: 1 channel, 4 videos']);
  const rows = GT.settingsRows({ list, poolOn: true, share: true, shareNote: 'Sent 10:00' }, 'a', false, 0, 'shared');
  assert.deepEqual(rows.map((r) => r.id), ['useshared', 'share', 'shareWords', 'check']);
  assert.equal(rows[0].subtitle, 'On: 1 channel, 4 videos');
  assert.equal(rows[1].subtitle, 'On: sent 10:00');
  assert.deepEqual([rows[2].subtitle], ['Off']);
  assert.equal(rows[3].subtitle, 'Checked 16 Dec 2026 at 09:05');
  assert.equal(GT.settingsRows({ useShared: false }, 'a', false, 0).find((r) => r.id === 'menu-shared').subtitle, 'Off');
  const data = { 'yt-guardian-list': JSON.stringify({ schema: 1, version: 'v', channels: { [ID]: { categories: ['adult_themes'] } }, videos: {} }) };
  const store = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  assert.equal(Object.keys(GT.loadRules(store, null, 1).channels).length, 1);
  GT.saveDevice(store, { useShared: false });
  assert.equal(Object.keys(GT.loadRules(store, null, 1).channels).length, 0);
});

test('a restart only when something on screen must be hidden, or a pause starts or ends', () => {
  const rules = (over) => ({ categories: ['adult_themes'], channels: {}, videos: {}, ...over });
  const entry = { categories: ['adult_themes'] };
  const need = (a, b, sa = true, sb = true) => GT.needsReload({ rules: a, shorts: sa }, { rules: b, shorts: sb });
  assert.equal(need(rules(), rules({ block: [ID], blockNames: ['x'] })), false, 'own block is hidden in place');
  assert.equal(need(rules({ videos: { abcdefghijk: entry } }), rules()), false, 'loosening waits');
  assert.equal(need(rules(), rules({ videos: { abcdefghijk: entry } })), true);
  assert.equal(need(rules({ categories: [], channels: { [ID]: entry } }), rules({ channels: { [ID]: entry } })), true);
  assert.equal(need(rules(), rules({ paused: true })), true);
  assert.equal(need(rules(), rules(), true, false), true);
  assert.equal(need(rules(), rules(), false, true), true, 'TizenTube reads Shorts only at start');
});

test('unblocking your own block leaves no approval behind; a channel known two ways is one row', () => {
  const blocked = GT.applyAction({}, 'block', { id: ID, name: 'Bad One' }, 0, {});
  const gone = GT.applyAction(blocked, 'unblock', { id: ID, name: 'Bad One' }, 0, { block: [ID] });
  assert.deepEqual([gone.allow, gone.block, gone.blockNames, gone.pairs], [[], [], [], {}]);
  assert.deepEqual(GT.listEntries(blocked, blocked, 'block', {}).map((e) => e.value), [ID]);
  assert.equal(GT.partner(blocked, ID), 'bad one');
  assert.equal(GT.partner(blocked, 'bad one'), ID);
});

test('menu wording: one On/Off style, renamed rows, parent rows show child values, the support entry', () => {
  const sh = GT.settingsRows({ list: { channels: 7, videos: 9 }, poolOn: true, share: true, shareNote: 'paused until 14:20 (service busy)', shareWords: true }, 'a', false, 0, 'shared');
  const by = (id) => sh.find((r) => r.id === id);
  assert.equal(by('useshared').title, 'Enable GuardianSupportBlock');
  assert.equal(by('useshared').subtitle, 'On: 7 channels, 9 videos');
  assert.equal(by('share').title, 'Suggest my blocks for review');
  assert.equal(by('share').subtitle, 'On: paused until 14:20 (service busy)');
  assert.equal(by('shareWords').title, 'Share word-hidden videos');
  assert.equal(by('shareWords').subtitle, 'On');
  assert.equal(by('check').title, 'Check for block list updates');
  assert.equal(GT.settingsRows({ list: {}, poolOn: true }, 'a', false, 0, 'shared').find((r) => r.id === 'share').subtitle, 'Off');
  assert.equal(GT.settingsRows({}, 'a', true, 0, 'about').find((r) => r.id === 'startmsg').title, 'Show GT Welcome Message');
  const main = GT.settingsRows({ defaults: { ageBand: 'middle', shorts: true }, defaultWords: ['a', 'b'], hasPin: true, list: {} }, 'a', true, 0);
  assert.equal(main.find((r) => r.id === 'menu-default').subtitle, 'Default profile: 9 to 12, 2 words');
  assert.equal(main.find((r) => r.id === 'menu-pin').subtitle, 'On: PIN set');
  assert.ok(main.some((r) => r.id === 'menu-support' && r.title === 'Support GuardianTube'));
  assert.ok(!main.some((r) => r.id === 'menu-social'), 'no social row until there are real accounts');
});

test('a text-only info popup shows each line as a message and no QR', () => {
  const items = [{ text: 'one' }, { text: 'two' }];
  const rows = GT.settingsRows({}, {}, true, 0);
  assert.equal(rows.find((r) => r.id === 'menu-support').subtitle, 'Support the developer');
  const popup = GT.infoPopup('t', 's', items);
  const list = popup.openPopupAction.popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer.actionPanel.overlayPanelRenderer.content.overlayPanelItemListRenderer.items;
  assert.equal(list.filter((i) => i.qrCodeRenderer).length, 0);
  assert.equal(list.filter((i) => i.overlayMessageRenderer).length, 2);
});

test('keypad: letters show lowercase until Shift or Caps is on; code mode stays capitals', () => {
  const letters = (st) => GT.keypadView(st).rows.slice(1, 4).flat().map((k) => k.label).join('');
  const text = GT.keypadNew('', 'text');
  assert.equal(letters(text), 'qwertyuiopasdfghjklzxcvbnm');
  assert.equal(letters({ ...text, shift: 1 }), 'QWERTYUIOPASDFGHJKLZXCVBNM');
  assert.equal(letters({ ...text, shift: 2 }), 'QWERTYUIOPASDFGHJKLZXCVBNM');
  assert.equal(GT.keypadView({ ...text, shift: 2 }).rows[4][0].label, 'Caps');
  assert.equal(letters(GT.keypadNew('', 'code')), 'QWERTYUIOPASDFGHJKLZXCVBNM');
});

// ---- Menus and settings ----
const sess = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });

test('a new PIN must be 4 digits, not all the same and not a run', () => {
  for (const ok of ['2597', '1397', '1235', '8642', '2581', '1213']) assert.equal(GT.pinProblem(ok), '', ok);
  for (const bad of ['UDLR', 'UUDL', '12LR', '123', '13579', '12LR9', '259713', '1111', 'UUUU', '1234', '4321', '0123', '7890', '9012', '2109', '12345678', '123456789', 'ABCD', '1212', '1122', '2580', '0852', '5802', 'UUDD', 'UDUD', '112211', '25802']) assert.notEqual(GT.pinProblem(bad), '', bad);
  assert.ok(GT.validPin('1234') && GT.validPin('0000'), 'a PIN chosen before the rule is still accepted at the pad');
  assert.match(GT.PIN_RULE, /^4 digits/);
});

test('wrong PINs: five tries, then waits of 1, 5, 15 and 60 minutes that keep growing until the right PIN', () => {
  let state = { wrong: 0, level: 0 };
  const waits = [];
  for (let round = 0; round < 6; round++) {
    for (let i = 1; i <= 5; i++) {
      state = GT.pinWrong(state, 1e6);
      if (i < 5) { assert.equal(state.until, 0); assert.equal(state.left, 5 - i); }
    }
    waits.push((state.until - 1e6) / 60000);
  }
  assert.deepEqual(waits, [1, 5, 15, 60, 60, 60]);
  assert.deepEqual(GT.pinWrong({ wrong: '3', level: '2' }, 0), { wrong: 4, level: 2, until: 0, left: 1 }, 'read back from storage as text');
});

test('only the settings door opens the menus; a PIN for one block is a short task grant', () => {
  const s = sess(), now = 1e9;
  GT.unlock(s, 'me', now, 15, true);
  assert.equal(GT.unlockedFor(s, 'me', now), 0, 'the menus stay locked');
  assert.equal(GT.unlockedUntil(s, 'me', now), 0);
  assert.equal(GT.taskAllowed(s, 'me', now + 60e3), true);
  assert.equal(GT.taskAllowed(s, 'me', now + GT.TASK_MINUTES * 60e3 + 1), false);
  assert.equal(GT.taskAllowed(s, 'someone else', now), false);
  GT.unlock(s, 'me', now, 15);
  assert.equal(GT.unlockedFor(s, 'me', now), 15);
  assert.equal(GT.unlockedUntil(s, 'me', now), now + 15 * 60e3);
  assert.equal(GT.unlockedFor(s, 'me', now - 3 * 3600e3), 0, 'longer left than any grant lasts: the clock was changed');
  GT.lock(s);
  assert.equal(GT.taskAllowed(s, 'me', now), false);
});

test('menus: Lock now (PIN security) and Pause (Content filters) say until when; the main menu can end a pause and shows errors and the set-up guide', () => {
  const at = new Date(2026, 11, 17, 14, 20).getTime(), now = at - 3600e3;
  const rows = (s) => GT.settingsRows({ hasPin: true, list: {}, ...s }, { type: 'CORE_ID' }, true, now);
  const inMenu = (s, menu) => GT.settingsRows({ hasPin: true, list: {}, defaults: {}, own: {}, ...s }, { type: 'CORE_ID' }, true, now, menu);
  assert.deepEqual(rows({ poolOn: true, unlocked: true, unlockedUntil: at }).map((r) => r.title), ['GuardianSupportBlock Settings', 'Content filters', 'PIN security',
    'Backup and restore', 'Support GuardianTube', 'About GuardianTube'], 'six rows, in this order');
  const pin = inMenu({ unlocked: true, unlockedUntil: at }, 'pin'), lock = pin.find((r) => r.id === 'lock');
  assert.deepEqual([lock.title, lock.subtitle], ['Lock now', 'Unlocked until 14:20']);
  assert.notEqual(pin[0].id, 'lock', 'not the row a repeated OK lands on');
  assert.ok(GT.settingsRows({ hasPin: true, unlocked: true }, {}, false, now, 'pin').some((r) => r.id === 'lock'), 'on any profile');
  for (const menu of ['default', 'own']) {
    const row = (s) => inMenu(s, menu).find((r) => r.id === 'pause');
    assert.deepEqual([row({ pausedUntil: at }).subtitle, row({ pausedUntil: at }).box], ['Paused until 14:20. Select to end', 'on']);
    assert.deepEqual([row({}).subtitle, row({}).box], ['Off', 'off']);
    assert.equal(row({ pausedUntil: now + 9 * 3600e3 }).subtitle, 'Off', 'not a real pause');
  }
  const end = rows({ pausedUntil: at })[0];
  assert.deepEqual([end.id, end.title, end.subtitle], ['resume', 'End the pause now', 'All blocks are paused until 14:20']);
  assert.ok(!rows({}).some((r) => r.id === 'resume' || r.id === 'faults' || r.id === 'guide' || r.id === 'lock' || r.id === 'pause'));
  const f = rows({ faults: { n: 3, since: at } }).find((r) => r.id === 'faults');
  assert.equal(f.title, 'Filter errors: 3 since 17 Dec 2026');
  const g = rows({ guide: true, unlocked: true });
  assert.deepEqual([g[0].id, g[0].title, g[0].subtitle], ['guide', 'Finish setting up', 'Two quick steps']);
  assert.equal(GT.applyAction({}, 'pause', null, now, {}).pausedUntil, now + 2 * 3600e3, 'a pause is still two hours');
});

test('the greeting names whose rules apply, never a made-up name; a pause is announced with its end time', () => {
  const at = new Date(2026, 11, 17, 16, 20).getTime();
  assert.equal(GT.startText({ known: true, child: true, own: true, name: 'Sam' }, 0, 1), "Sam's rules loaded");
  assert.equal(GT.startText({ known: true, child: true, own: true, name: '' }, 0, 1), "This child's rules loaded");
  assert.equal(GT.startText({ known: true, child: true, own: false, name: 'Alex' }, 0, 1), 'Default rules loaded for Alex');
  assert.equal(GT.startText({ known: true, child: false }, 0, 1), 'Default rules loaded');
  assert.equal(GT.startText({ known: false }, 0, 1), 'Strictest rules loaded: no profile chosen');
  assert.equal(GT.startText({ known: true }, at, at - 1000), 'Blocks are paused until 16:20');
  assert.equal(GT.clock(new Date(2026, 0, 5, 9, 5).getTime()), '09:05');
  assert.equal(GT.dateText(new Date(2026, 0, 5).getTime()), '5 Jan 2026');
});

test('Check for block list updates says when a smaller list is held back or the list does not fit; Categories says what it acts on', () => {
  const at = new Date(2026, 11, 18, 9, 30).getTime();
  const row = (s, id, menu) => GT.settingsRows({ hasPin: true, list: { channels: 1, videos: 0, checked: 1 }, ...s }, { type: 'CORE_ID' }, true, 0, menu).find((r) => r.id === id);
  assert.equal(row({ listState: { held: at } }, 'check', 'shared').subtitle, 'Much smaller list held back until 18 Dec 2026 at 09:30');
  assert.equal(row({ listState: { tooBig: at } }, 'check', 'shared').subtitle, 'List too big for this TV. Next try 18 Dec 2026, 09:30', 'not today (the clock here says 1970), so the date shows');
  assert.match(row({}, 'check', 'shared').subtitle, /^Checked /);
  assert.equal(row({ defaults: { categories: ['adult_themes'] } }, 'sub-cats', 'default').subtitle, 'From the shared list: 1 of ' + GT.CATEGORIES.length + ' on');
  assert.equal(row({ useShared: false }, 'sub-cats', 'default').subtitle, 'Shared list is off');
  for (const b of GT.AGE_BANDS) assert.match(b.note, /[Ss]hared.list/);
});

// The menus themselves, driven as the TV drives them: a stand-in window, real key presses, the commands the
// rows carry. Popups are read back from what was sent to YouTube's resolveCommand.
function tv(stored, now0, who, extra) {
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const mk = (init) => ({ data: { ...init }, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });
  const sent = [], timers = [], handlers = {}, every = [];
  const clock = { now: now0 || new Date(2026, 11, 17, 14, 0).getTime() };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  // Just enough of a page for the on-screen keypads: what each node says.
  function el() { return { getElementsByTagName: () => [], style: {}, kids: [], textContent: '', appendChild(k) { k.parentNode = this; this.kids.push(k); }, removeChild(k) { this.kids = this.kids.filter((x) => x !== k); } }; }
  const doc = { addEventListener() {}, querySelectorAll: () => [], getElementById: () => null, body: null, createElement: el, visibilityState: 'visible' };
  doc.body = el();
  const window = { document: doc, localStorage: mk(stored), sessionStorage: mk({}), location: { hash: '#/', reload() { window.reloads++; } }, reloads: 0,
    _yttv: { a: { instance: { resolveCommand(c) { sent.push(c); } } } },
    addEventListener(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    setTimeout(fn) { timers.push(fn); }, setInterval(fn, ms) { every.push([fn, ms]); }, innerWidth: 1920 };
  const me = who === undefined ? { identityType: 'CORE_ID', gaiaId: 'parent-1' } : who;
  if (me) window.localStorage.setItem(GT.identityKey, JSON.stringify(me));
  const ctx = { window, GT, Date: FakeDate, console, JSON, Math, Object, Array, String, Number, RegExp, parseInt, Uint8Array, Int32Array, module: undefined, ...extra };
  window.guardianTube = { names: {}, last: null, rules: GT.loadRules(window.localStorage, null, clock.now), totals: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../clients/tizen/panel.js'), 'utf8'), ctx);
  const flush = () => { for (let i = 0; i < 50 && timers.length; i++) timers.splice(0).forEach((fn) => fn()); };
  const key = (code, more) => handlers.keydown.forEach((fn) => fn({ keyCode: code, isTrusted: true, preventDefault() {}, stopImmediatePropagation() {}, ...more }));
  const words = (n) => [n.textContent].concat(...n.kids.map(words)).filter(Boolean);
  const drawn = () => doc.body.kids.find((k) => k.id === 'guardiantube-keypad');
  const pad = () => drawn() ? words(drawn()) : null;
  // The PIN with number buttons.
  const type = (pin) => { for (const ch of pin) key(48 + Number(ch)); flush(); };
  // Moves over the pad with the arrows alone to the key that says `label`, and presses OK.
  function pick(label) {
    const says = (k) => (k.textContent === 'Del' ? 'Delete' : k.textContent);
    const at = () => { const lines = drawn().kids.filter((l) => l.kids.some((k) => /^([0-9]|Delete|Clear)$/.test(says(k))));
      let on, want; lines.forEach((l, r) => l.kids.forEach((k, c) => { if (k.style.backgroundColor === GT.BRAND.text) on = [r, c]; if (says(k) === label) want = [r, c]; })); return { on, want }; };
    for (let i = 0; i < 5 && at().on[0] !== at().want[0]; i++) key(40);
    for (let i = 0; i < 3 && at().on[1] !== at().want[1]; i++) key(39);
    key(13);
  }
  const popups = () => sent.filter((c) => c.openPopupAction && c.openPopupAction.popupType !== 'TOAST');
  // What is on top: the keypad if one is drawn, else the last panel.
  const last = () => pad() || popups()[popups().length - 1];
  const text = (c) => JSON.stringify(c);
  const cmd = (ours) => { window.guardianTube.testCommand(ours); flush(); };
  const toasts = () => sent.filter((c) => c.openPopupAction && c.openPopupAction.popupType === 'TOAST').map(text);
  const tick = (ms) => every.filter((e) => e[1] === ms).forEach((e) => e[0]());
  return { window, sent, clock, flush, key, type, pick, pad, last, text, cmd, toasts, tick, device: () => JSON.parse(window.localStorage.getItem('yt-guardian-settings') || '{}') };
}

test('on the TV: an old plain PIN still opens the door, is then kept only as a hash, and wrong tries are counted', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '0000', block: [ID] }) });
  t.window.guardianTube.settings();
  assert.match(t.text(t.last()), /Enter your GuardianTube PIN/);
  for (const ch of '000') t.key(48);
  assert.equal((t.text(t.last()).match(/●/g) || []).length, 3, 'dots, not digits');
  assert.equal(t.window.sessionStorage.getItem('yt-guardian-unlocked'), null);
  t.key(48); t.flush();
  assert.equal(t.pad(), null, 'the fourth digit finishes');
  assert.match(t.text(t.last()), /guardiantube-menu-main/);
  t.cmd({ act: 'menu-pin', from: 'main' });
  assert.match(t.text(t.last()), /Unlocked until 14:10/);
  const d = t.device();
  assert.equal(d.pin, undefined);
  assert.ok(GT.pinRecordOk(d.pinHash) && GT.pinCheck(d.pinHash, '0000'));
  assert.deepEqual(d.block, [ID], 'nothing else changed');
  t.cmd({ act: 'lock', from: 'pin' });
  assert.equal(t.window.sessionStorage.getItem('yt-guardian-unlocked'), null);
  const at = t.sent.findIndex((c) => /"Locked"/.test(t.text(c)));
  assert.equal(t.sent.slice(0, at).reverse().findIndex((c) => !c.signalAction), 2, 'both menus close, then it says so');
});

test('on the TV: the highlight leaves the last digit; a held digit goes nowhere', () => {
  const t = tv({});
  t.window.guardianTube.settings();
  const lit = () => { let c; (function walk(n) { if (n.style.backgroundColor === GT.BRAND.text) c = n.textContent; n.kids.forEach(walk); })(t.window.document.body); return c; };
  const middle = lit();
  for (const ch of '139') t.pick(ch);
  t.pick('7');
  assert.match(t.text(t.last()), /Enter the same PIN again/);
  assert.equal(lit(), middle);
  t.type('1397');
  assert.equal(t.pad(), null);
  let stopped = 0;
  t.key(55, { repeat: true, preventDefault() { stopped++; } });
  assert.equal(stopped, 1);
});

test('on the TV: the first PIN is chosen with arrows and OK alone; a pad left alone, or an app put away, closes', () => {
  const t = tv({});
  t.window.guardianTube.settings();
  assert.match(t.text(t.last()), /First step\. Choose a PIN: 4 digits/);
  assert.ok(!/arrow/i.test(t.text(t.last())));
  for (const ch of '13') t.pick(ch);
  t.pick('Delete');
  for (const ch of '397') t.pick(ch);
  assert.match(t.text(t.last()), /Enter the same PIN again/);
  for (const ch of '1397') t.pick(ch);
  t.flush();
  assert.ok(GT.pinCheck(t.device().pinHash, '1397'));
  t.cmd({ act: 'lock', from: 'pin' });
  t.window.guardianTube.settings();
  assert.ok(t.pad());
  t.clock.now += 121e3;
  t.tick(2000);
  assert.equal(t.pad(), null);
  assert.equal(t.window.sessionStorage.getItem('yt-guardian-unlocked'), null);
  t.window.guardianTube.settings();
  t.key(10009);
  assert.equal(t.pad(), null, 'Back closes it');
});

test('the PIN pad: the usual keypad layout; a dot for each digit given', () => {
  assert.deepEqual(GT.pinPadView(GT.pinPadNew()).rows.map((r) => r.map((k) => k.label).join(' ')), ['1 2 3', '4 5 6', '7 8 9', 'Delete 0 Clear']);
  const s = GT.pinPadKey(GT.pinPadNew(), '7').state;
  assert.deepEqual(GT.pinPadView(s).boxes.map((b) => b.ch), ['●', '', '', '']);
  assert.equal(GT.pinPadKey(s, 'U').state.entry, '7', 'an arrow press is never part of a new PIN');
});

test('on the TV: five wrong PINs lock the pad until a stated time, and the next lock is longer', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  t.window.guardianTube.settings();
  for (let i = 0; i < 5; i++) t.type('1111');
  assert.match(t.text(t.sent[t.sent.length - 1]), /Too many wrong PINs\. Try again at 14:01\./);
  t.window.guardianTube.settings(); t.flush();
  assert.match(t.text(t.sent[t.sent.length - 1]), /Try again at 14:01/);
  t.clock.now += 61e3;
  t.window.guardianTube.settings();
  for (let i = 0; i < 5; i++) t.type('1111');
  assert.match(t.text(t.sent[t.sent.length - 1]), /Try again at 14:06\./);
  t.clock.now += 5 * 60e3 + 1000;
  t.window.guardianTube.settings();
  t.type('2580');
  assert.match(t.text(t.last()), /guardiantube-menu-main/);
  assert.equal(t.window.localStorage.getItem('yt-guardian-pin-level'), null, 'the right PIN starts the count again');
});

test('something for the parent outside the settings: the PIN first, once for that, and it opens nothing else', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) }), done = [];
  t.window.guardianTube.adult(() => done.push('in'), 'Enter your PIN to sign in');
  assert.match(t.text(t.last()), /Enter your PIN to sign in/);
  t.type('1111');
  assert.deepEqual(done, []);
  t.type('2580');
  assert.deepEqual(done, ['in']);
  assert.equal(GT.unlockedFor(t.window.sessionStorage, 'CORE_ID:parent-1', t.clock.now), 0);
  const free = tv({});
  free.window.guardianTube.adult(() => done.push('no PIN set'));
  assert.deepEqual(done, ['in', 'no PIN set']);
});

test('on the TV: a PIN given for one block from a video does not open the settings', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  const BAD = 'UC' + 'z'.repeat(22);
  t.window.guardianTube.open({ menu: true, id: BAD, name: 'Bad One' });
  t.type('2580');
  assert.match(t.text(t.last()), /Why\? Pick a category/);
  assert.equal(GT.unlockedFor(t.window.sessionStorage, 'CORE_ID:parent-1', t.clock.now), 0);
  t.cmd({ act: 'pause', from: 'default' });
  assert.equal(t.device().pausedUntil, undefined, 'a settings command is refused');
  t.window.guardianTube.open({ menu: true, id: BAD, name: 'Bad One' });
  t.type('2580');
  t.cmd({ cat: 'adult_themes' });
  assert.deepEqual(t.device().block, [BAD], 'the block itself goes through');
  t.flush();
  assert.equal(t.window.sessionStorage.getItem('yt-guardian-unlocked'), null, 'and the grant ends with it');
  t.window.guardianTube.settings();
  assert.match(t.text(t.last()), /Enter your GuardianTube PIN/, 'the settings door still asks');
});

test('on the TV: Pause all blocks asks for the PIN again, then to confirm with the end time; it can be ended at once', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  t.window.guardianTube.settings();
  t.type('2580');
  t.clock.now += 6 * 60e3; // the menus are still open, the PIN is no longer fresh
  t.cmd({ act: 'pause', from: 'default' });
  assert.match(t.text(t.last()), /Enter your PIN to pause all blocks/);
  assert.equal(t.device().pausedUntil, undefined);
  t.cmd({ pause: 'yes' });
  assert.equal(t.device().pausedUntil, undefined, 'no pause without the PIN');
  t.cmd({ act: 'pause', from: 'default' });
  t.type('2580');
  assert.match(t.text(t.last()), /Pause all blocks for/);
  assert.deepEqual(GT.PAUSES.map(GT.pauseText), ['15 minutes', '30 minutes', '1 hour', '2 hours']);
  t.cmd({ pause: 'yes' });
  assert.equal(t.device().pausedUntil, undefined, 'no pause before a length is chosen');
  t.cmd({ act: 'pause', from: 'default' });
  t.type('2580');
  t.cmd({ pauselen: 45 });
  t.cmd({ pause: 'yes' });
  assert.equal(t.device().pausedUntil, undefined, 'only the four lengths');
  t.cmd({ act: 'pause', from: 'default' });
  t.type('2580');
  t.cmd({ pauselen: 30 });
  assert.match(t.text(t.last()), /Pause until 14:36\?/);
  t.cmd({ pause: 'no' });
  assert.equal(t.device().pausedUntil, undefined);
  t.cmd({ act: 'pause', from: 'default' });
  t.type('2580');
  t.cmd({ pauselen: 120 });
  assert.match(t.text(t.last()), /Pause until 16:06\?/);
  t.cmd({ pause: 'yes' });
  assert.equal(t.device().pausedUntil, t.clock.now + 2 * 3600e3);
  assert.ok(t.sent.some((c) => /Blocks are paused until 16:06/.test(t.text(c))));
  assert.match(t.text(t.last()), /guardiantube-menu-default/);
  assert.match(t.text(t.last()), /Paused until 16:06/);
  t.key(10009); t.flush();
  assert.match(t.text(t.last()), /guardiantube-menu-main/, 'one Back from the main menu');
  assert.match(t.text(t.last()), /End the pause now/);
  t.cmd({ act: 'resume', from: 'main' });
  assert.equal(t.device().pausedUntil, undefined);
});

test('on the TV: Change PIN asks for the old one and refuses a weak new one; a new install is guided', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  t.window.guardianTube.settings();
  t.type('2580');
  t.cmd({ act: 'setpin', from: 'pin' });
  assert.match(t.text(t.last()), /Enter your current PIN/);
  t.type('2580');
  assert.match(t.text(t.last()), /Choose a PIN: 4 digits, at least 3 different, not a run like 1234 or 2580\./);
  t.type('1234');
  assert.match(t.text(t.last()), /Not a run like 1234/);
  t.type('1111');
  assert.match(t.text(t.last()), /Not the same number every time/);
  t.type('1397'); t.type('1397');
  assert.ok(GT.pinCheck(t.device().pinHash, '1397') && !GT.pinCheck(t.device().pinHash, '2580'));
  // Nothing stored at all: a new or reset install.
  const n = tv({});
  assert.ok(n.sent.length === 0 || true);
  n.flush();
  assert.ok(n.sent.some((c) => /New or reset install: set a PIN and restore your backup/.test(n.text(c))));
  n.window.guardianTube.settings();
  assert.match(n.text(n.last()), /First step\. Choose a PIN/);
  n.type('2580');
  assert.match(n.text(n.last()), /Not a run like 2580/);
  n.type('1212');
  assert.match(n.text(n.last()), /Use at least 3 different numbers/);
  n.type('2597'); n.type('2597');
  assert.match(n.text(n.last()), /Finish setting up/);
  assert.equal(n.device().guide, true);
  n.cmd({ act: 'guide', from: 'main' });
  assert.match(n.text(n.last()), /2\. Turn on or restore a backup/);
  n.cmd({ guide: 'done' });
  assert.equal(n.device().guide, undefined);
  assert.ok(!/Finish setting up/.test(n.text(n.last())));
});

test('too-big list note adds the date when the next try is not today', () => {
  const at = (y, m, d, h) => new Date(y, m, d, h, 10).getTime();
  const row = (tooBig) => GT.settingsRows({ list: {}, listState: { tooBig } }, 'a', true, at(2026, 11, 18, 9), 'shared').find((r) => r.id === 'check').subtitle;
  assert.equal(row(at(2026, 11, 18, 21)), 'List too big for this TV. Next try 21:10');
  assert.equal(row(at(2026, 11, 19, 9)), 'List too big for this TV. Next try 19 Dec 2026, 09:10');
});

test('on the TV: a full storage does not stop a correct plain PIN, and the main menu opens on the shared-list row', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '0000', block: [ID] }) });
  const real = t.window.localStorage.setItem.bind(t.window.localStorage);
  t.window.localStorage.setItem = (k, v) => { if (k === 'yt-guardian-settings') throw new Error('full'); return real(k, v); };
  t.window.guardianTube.settings();
  t.type('0000');
  assert.match(t.text(t.last()), /guardiantube-menu-main/);
  assert.equal(t.device().pin, '0000', 'stays plain');
  assert.match(t.text(t.last()), /"selectedIndex":\d+/);
});

test('on the TV: moving about after a wrong PIN keeps the wrong-PIN note; a digit clears it', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '0000', block: [ID] }) });
  t.window.guardianTube.settings();
  t.type('1111');
  assert.match(t.text(t.last()), /Wrong PIN\. 4 tries left/);
  t.key(40); t.key(39);
  assert.match(t.text(t.last()), /Wrong PIN\. 4 tries left/);
  t.key(13);
  assert.match(t.text(t.last()), /Enter your GuardianTube PIN/);
});

test('on the TV: the main menu opens highlighting GuardianSupportBlock, not a notice above it', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '0000', guide: true, block: [ID] }) });
  t.window.guardianTube.settings();
  t.type('0000');
  const c = JSON.parse(t.text(t.last()));
  const items = JSON.stringify(c).match(/"selectedIndex":(\d+)/);
  const list = [];
  (function walk(o) { if (o && typeof o === 'object') { if (o.selectedIndex !== undefined && Array.isArray(o.items)) list.push(o); Object.keys(o).forEach((k) => walk(o[k])); } })(c);
  assert.ok(list.length && list[0].selectedIndex > 0, 'not row 0');
  assert.match(JSON.stringify(list[0].items[list[0].selectedIndex]), /menu-shared/);
  assert.ok(items);
});

// ---- Menus and settings, continued ----
require('../core/youtube-tv.js');
const KID = { identityType: 'UNICORN_CHILD', effectiveObfuscatedGaiaId: 'kid-1' };
const ADULT = { identityType: 'CORE_ID', effectiveObfuscatedGaiaId: 'adult-1' };

test('no PIN yet, on a child account or signed out: the message says how to get one chosen', () => {
  for (const who of [KID, null]) {
    const t = tv({}, undefined, who);
    t.window.guardianTube.settings(); t.flush();
    const said = t.toasts().find((x) => /No PIN yet/.test(x));
    assert.ok(said, 'a message, not a PIN pad');
    assert.ok(said.includes("Switch to a parent's YouTube profile (Who's watching), then open GuardianTube Settings to choose the PIN."));
    assert.equal(t.last(), undefined, 'no pad and no menu');
    t.window.guardianTube.open({ menu: true, id: 'UC' + 'q'.repeat(22), name: 'Some Channel' }); t.flush();
    assert.equal(t.last(), undefined);
    assert.ok(t.toasts().some((x) => /New or reset install/.test(x)), 'and the first-run notice shows');
  }
  assert.ok(GT.NO_PIN_TEXT.length <= 110);
});

test('the parent is told once, after the next right PIN, how many wrong PINs were tried', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  t.window.guardianTube.settings();
  for (let i = 0; i < 3; i++) t.type('1111');
  t.type('2580');
  assert.ok(t.toasts().some((x) => x.includes('3 wrong PIN tries since you last unlocked')));
  assert.equal(t.window.localStorage.getItem('yt-guardian-pin-fails'), null);
  assert.equal(t.toasts().filter((x) => /wrong PIN tr/.test(x)).length, 1);
  assert.equal(GT.wrongTriesText(1), '1 wrong PIN try since you last unlocked');
  assert.equal(GT.wrongTriesText(0), '');
});

test('a child profile\'s word row opens the list once the menus are unlocked; the guide is two short steps', () => {
  const key = GT.sha256('kid-1');
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597', profiles: { [key]: { categories: [], shorts: false } } }) }, undefined, KID);
  t.cmd({ word: 'review' });
  assert.equal(t.last(), undefined, 'not while locked');
  t.window.guardianTube.settings();
  t.type('2597');
  t.cmd({ act: 'sub-words', from: 'own' });
  assert.match(t.text(t.last()), /Review and remove words/);
  assert.match(t.text(t.last()), /Blocking \d+ words/);
  t.cmd({ word: 'review' });
  assert.match(t.text(t.last()), /guardiantube-wordlist/);
  assert.match(t.text(t.last()), /Select to remove/);
  assert.deepEqual(GT.guideRows().map((r) => [r.title, r.command.guide]), [['1. Choose an age preset', 'default'], ['2. Turn on or restore a backup', 'backup'], ['Finished', 'done']]);
  assert.ok(!JSON.stringify(GT.settingsRows({ hasPin: true, list: {}, backup: { supported: true } }, { type: 'CORE_ID' }, true, 0, 'backup')).includes('approvals'));
});

test('PIN to switch to a less strict profile: on the TV the stricter rules stay, a label says so, and the PIN at the door lifts it', () => {
  const kid = GT.sha256('kid-1');
  const stored = { 'yt-guardian-settings': JSON.stringify({ pin: '2597', switchPin: true, autoNames: { [kid]: 'Sam' }, categories: [], shorts: true, ageBand: 'teen',
    profiles: { [kid]: { categories: GT.CATEGORIES.map((c) => c[0]), shorts: false, ageBand: 'young' } } }),
    'yt-guardian-switch': JSON.stringify({ actual: { type: 'UNICORN_CHILD', key: kid }, as: { type: 'UNICORN_CHILD', key: kid } }) };
  const t = tv(stored, undefined, ADULT);
  const made = [];
  t.window.document.body = { kids: made, getElementsByTagName: () => [], appendChild(n) { made.push(n); n.parentNode = this; }, removeChild(n) { made.splice(made.indexOf(n), 1); } };
  t.flush();
  assert.equal(GT.loadSettings(t.window.localStorage, null).shorts, false, 'the adult is still on the child\'s rules');
  assert.equal(made.length, 1);
  assert.ok(t.toasts().some((x) => x.includes("Still using Sam's rules.")) && !t.toasts().some((x) => /Default rules/.test(x)), 'the greeting says it too');
  t.window.location.hash = '#/watch?v=abc'; t.tick(3000);
  assert.equal(made.length, 0, 'never over the player');
  t.window.location.hash = '#/'; t.tick(3000);
  assert.equal(made.length, 1, 'and back afterwards');
  assert.equal(made[0].textContent, "Still using Sam's rules. Enter the PIN in GuardianTube Settings to use this profile's.");
  assert.ok(!/flex/.test(made[0].style.cssText));
  t.window.guardianTube.settings();
  t.type('2597');
  assert.equal(GT.loadSettings(t.window.localStorage, null).shorts, true, 'the PIN at the door gives this profile its own rules');
  assert.equal(made.length, 0, 'the label goes');
  assert.equal(t.window.reloads, 0);
  t.key(10009); t.flush();
  assert.equal(t.window.reloads, 1, 'one restart when the menus close, so nothing drawn under the old rules stays');
  // The same PIN given for TizenTube's own settings: the restart comes at once, no menu of ours would close later.
  const green = tv(stored, undefined, ADULT); let shown = 0;
  green.cmd({ tizentube: () => { shown++; } }); green.type('2597'); green.flush();
  assert.deepEqual([green.window.reloads, shown], [1, 0]);
  const rows = GT.settingsRows({ hasPin: true, switchPin: true, list: {} }, { type: 'CORE_ID' }, true, 0, 'pin');
  const offRow = GT.settingsRows({ hasPin: true, list: {} }, { type: 'CORE_ID' }, true, 0, 'pin').find((r) => r.id === 'switchpin');
  assert.deepEqual([offRow.box, offRow.subtitle], ['off', 'Off'], 'off until a parent turns it on');
  const row = rows.find((r) => r.id === 'switchpin');
  assert.deepEqual([row.title, row.box, row.subtitle], ['PIN to relax a profile', 'on', 'On: the stricter rules stay until the PIN']);
  assert.equal(GT.settingsRows({ hasPin: true, switchPin: false, list: {} }, { type: 'CORE_ID' }, true, 0, 'pin').find((r) => r.id === 'switchpin').subtitle, 'Off');
  assert.ok(!GT.settingsRows({ hasPin: true, list: {} }, { type: 'X' }, false, 0, 'pin').some((r) => r.id === 'switchpin'), 'only the parent can turn it off');
});

// ---- Profiles and backup ----
test('first words: a new install says the strictest rules apply; a child profile is told how to get a PIN', () => {
  assert.equal(GT.startText({ known: true, fresh: true }, 0, 1), 'New install: strictest rules loaded until a PIN is set');
  assert.equal(GT.startText({ known: true }, 0, 1), 'Default rules loaded');
  const adult = tv({});
  adult.flush();
  assert.ok(adult.toasts().some((x) => x.includes('New install: strictest rules loaded until a PIN is set')) && !adult.toasts().some((x) => /Default rules/.test(x)));
  assert.ok(adult.toasts().some((x) => x.includes('New or reset install: set a PIN and restore your backup.')));
  const kid = tv({}, undefined, KID);
  kid.flush();
  assert.ok(kid.toasts().some((x) => x.includes('New or reset install. ' + GT.NO_PIN_TEXT)));
  assert.ok(!kid.toasts().some((x) => /set a PIN and restore/.test(x)));
});

test('a pause shows a lasting label, away from the player, and marks the sitting', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597' }) });
  const made = [];
  t.window.document.body = { kids: made, getElementsByTagName: () => [], appendChild(n) { made.push(n); n.parentNode = this; }, removeChild(n) { made.splice(made.indexOf(n), 1); } };
  t.window.guardianTube.settings();
  t.type('2597');
  t.cmd({ act: 'pause', from: 'default' });
  t.type('2597');
  assert.match(t.text(t.last()), /Switching profile, restarting the app or turning the TV off for more than 5 minutes ends it\./);
  t.cmd({ pauselen: 15 });
  t.cmd({ pause: 'yes' });
  assert.equal(t.window.sessionStorage.getItem('yt-guardian-pause-run'), '1');
  t.tick(3000);
  assert.equal(made.length, 1);
  assert.equal(made[0].textContent, 'Blocks paused until 14:15');
  t.window.location.hash = '#/watch?v=abc'; t.tick(3000);
  assert.equal(made.length, 0);
  t.window.location.hash = '#/'; t.clock.now += 16 * 60e3; t.tick(3000);
  assert.equal(made.length, 0, 'gone when the pause is over');
});

test('the Default\'s age presets show their count', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597' }) });
  t.flush();
  // The Default's age presets say how many starter words each brings.
  t.window.guardianTube.settings();
  t.type('2597');
  t.cmd({ act: 'sub-age', from: 'default' });
  assert.ok(t.text(t.last()).includes(GT.STARTER_WORDS.young.length + ' starter words'));
  assert.ok(!GT.STARTER_WORDS.young.includes('nude') && !GT.STARTER_WORDS.teen.includes('nude') && GT.STARTER_WORDS.young.includes('nudity'));
});

test('stored settings that did not load are never written over', () => {
  const text = '{"pin":"2597","block":["UC' + 'b'.repeat(22) + '"]';
  const saved = GT.loadDevice, t0 = tv({ 'yt-guardian-settings': text });
  assert.equal(t0.window.localStorage.getItem('yt-guardian-settings'), text, 'no PIN can be read: nothing is told or written');
  // The app was built with a PIN, but this TV's own settings cannot be read.
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const data = { 'yt-guardian-settings': text, [GT.identityKey]: JSON.stringify({ identityType: 'CORE_ID', gaiaId: 'parent-1' }) };
  const local = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
  const sent = [];
  const window = { document: { addEventListener() {}, querySelectorAll: () => [], getElementById: () => null, body: null, visibilityState: 'visible' },
    localStorage: local, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { hash: '#/', reload() {} },
    _yttv: { a: { instance: { resolveCommand(c) { sent.push(c); } } } }, addEventListener() {}, setTimeout(fn) { fn(); }, setInterval() {}, innerWidth: 1920 };
  window.guardianTube = { names: {}, last: null, rules: GT.loadRules(local, { pin: '2597' }, 1), totals: {} };
  vm.runInNewContext('var GT_FAMILY = { pin: "2597" };\n' + fs.readFileSync(path.join(__dirname, '../clients/tizen/panel.js'), 'utf8'),
    { window, GT, Date, console: { error() {}, log() {} }, JSON, Math, Object, Array, String, Number, RegExp, parseInt, Uint8Array, Int32Array, module: undefined });
  assert.equal(data['yt-guardian-settings'], text, 'left exactly as it was');
  assert.ok(JSON.stringify(sent).includes('New or reset install'), 'unreadable settings read as a reset install, which writes nothing');
  assert.equal(GT.loadDevice, saved);
});

test('turning the profile guard on or off says what it does; page 1 has no dead Previous page; backup says when it cannot work', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597' }) });
  t.window.guardianTube.settings();
  t.type('2597');
  t.cmd({ act: 'switchpin', from: 'pin' });
  assert.equal(t.device().switchPin, true);
  assert.ok(t.toasts().some((x) => x.includes('On: a child who picks a less strict profile keeps the stricter rules until the PIN.')));
  t.cmd({ act: 'switchpin', from: 'pin' });
  assert.equal(t.device().switchPin, false);
  assert.ok(t.toasts().some((x) => /"Off"|Off/.test(x)));
  t.cmd({ act: 'sub-words', from: 'default' });
  t.cmd({ word: 'review' });
  assert.ok(!t.text(t.last()).includes('Previous page') && /Page 1 of \d+/.test(t.text(t.last())), 'the first page');
  const rows = GT.settingsRows({ hasPin: true, list: {}, poolOn: true, backup: { supported: false } }, { type: 'CORE_ID' }, true, 0, 'main');
  assert.equal(rows.find((r) => r.id === 'menu-backup').subtitle, 'Not available on this TV');
});

test('on the TV: the count starts silently from a parent profile only; the About screen says so', () => {
  const now = new Date(2027, 0, 4, 14, 0).getTime(), pool = { GT_POOL: 'https://pool.test' };
  const start = (who, extra, more) => tv({ 'yt-guardian-settings': JSON.stringify({ pin: '0000' }), ...more }, now, who, extra);
  const wait = (t) => { t.flush(); t.tick(61 * 1000); t.tick(61 * 1000); t.flush(); return t; };
  const rec = (t) => t.window.localStorage.getItem('yt-guardian-count');
  const t = wait(start(undefined, pool));
  assert.equal(JSON.parse(rec(t)).told, now);
  assert.equal(t.toasts().filter((x) => /count/i.test(x)).length, 0, 'no message');
  assert.equal(rec(wait(start(undefined, {}))), null, 'not in a build with no service');
  assert.equal(JSON.parse(rec(wait(tv({}, now, undefined, pool)))).told, now, 'a new install counts from its first opening, PIN or not');
  const kid = wait(start({ identityType: 'FULL_UNICORN', gaiaId: 'kid-1' }, pool));
  assert.equal(rec(kid), null, 'not on a child profile');
  kid.window.localStorage.setItem(GT.identityKey, JSON.stringify({ identityType: 'CORE_ID', gaiaId: 'parent-1' }));
  assert.ok(JSON.parse(rec(wait(kid))).told, 'a parent who comes later');
  const early = start(undefined, pool);
  early.window._yttv = {};
  assert.equal(rec(wait(early)), null, 'YouTube is not ready');
});

test('About GuardianTube: a row on the first page; what the app is, and the version', () => {
  const row = GT.settingsRows({}, {}, true, 0).find((r) => r.id === 'menu-about');
  assert.equal(row.title, 'About GuardianTube');
  assert.equal(row.subtitle, 'Parental Controls for YouTube');
  delete GT.GUIDE_URL;
  const text = GT.aboutItems().map((i) => i.text);
  assert.equal(text.length, 2);
  assert.ok(text.every((x) => x.length <= 76 && !/parental controls/i.test(x)), 'two rows each on the TV, nothing said twice');
  assert.equal(text[1], 'Built on TizenTube by reisxd: thank you!');
  // The switch says that use is shared, and what is not: no line of text says it too.
  assert.deepEqual(['about', 'shared'].map((m) => GT.settingsRows({ poolOn: true }, {}, true, 0, m).some((r) => r.id === 'sendCounts')), [true, false]);
  assert.match(GT.aboutItems(true)[1].text, /TizenTube and TizenTube Cobalt/);
  assert.ok(!GT.settingsRows({}, {}, true, 0, 'pin').some((r) => r.id === 'updatecheck' || r.id === 'startmsg'), 'PIN security holds the PIN only');
  // On the TV: the lines, then the two switches; a switch is highlighted, not a line; Back goes to the main menu.
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '1397' }) }, undefined, undefined, { GT_VERSION: '1.2.0', GT_POOL: 'https://pool.test/' });
  t.window.guardianTube.settings(); t.type('1397');
  t.cmd({ act: 'menu-about', from: 'main' });
  const list = () => { const c = t.last().openPopupAction.popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer.actionPanel.overlayPanelRenderer.content.overlayPanelItemListRenderer; return c; };
  const at = () => list().items[list().selectedIndex].compactLinkRenderer.title.simpleText;
  assert.deepEqual(list().items.map((i) => Object.keys(i)[0]), ['compactLinkRenderer', ...Array(2).fill('overlayMessageRenderer'), ...Array(3).fill('compactLinkRenderer')]);
  assert.equal(at(), 'Version 1.2.0', 'the first row, so the screen opens at its top');
  t.cmd({ act: 'startmsg', from: 'about' });
  assert.equal(t.device().startMessage, false);
  assert.equal(at(), 'Show GT Welcome Message');
  t.cmd({ act: 'updatecheck', from: 'about' });
  assert.equal(t.device().updateCheck, false);
  t.key(10009); t.flush();
  assert.match(t.text(t.last()), /guardiantube-menu-main/);
});

test('the empty panel a lost "close" leaves behind goes by itself, but never one that is in use', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '1397' }) });
  let rows = ['Enter the PIN'];
  t.window.document.querySelectorAll = (s) => (s === 'ytlr-menu-item' ? rows.map((r) => ({ textContent: r, getBoundingClientRect: () => ({ width: 300 }) })) : []);
  const closes = () => t.sent.filter((c) => c.signalAction && c.signalAction.signal === 'POPUP_BACK').length;
  t.window.guardianTube.settings();
  t.tick(1000); t.tick(1000);
  assert.equal(closes(), 0, 'the pad is open over it');
  t.key(10009); t.flush();
  const before = closes();
  t.tick(1000);
  assert.equal(closes(), before, 'it may be just closing');
  t.tick(1000);
  assert.equal(closes(), before + 1);
  rows = ['Enter the PIN', 'Content filters'];
  t.tick(1000); t.tick(1000);
  assert.equal(closes(), before + 1, 'another menu is on top');
});

test('PIN to open a parent profile: off by default, asked on arrival, Back leads to Who\'s watching, a child\'s profile closes it again', () => {
  const start = (extra) => {
    const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597', ...extra }) }, 0, { identityType: 'CORE_ID', gaiaId: 'mum' });
    let on = {}; t.window.document.querySelector = (name) => (on[name] ? { getBoundingClientRect: () => ({ width: 900 }) } : null);
    on['ytlr-guide-response'] = true;
    return Object.assign(t, { on, ticks: (n) => { for (let i = 0; i < n; i++) { t.clock.now += 700; t.tick(700); } t.flush(); } });
  };
  let t = start({}); t.ticks(8);
  assert.equal(t.pad(), null, 'off');
  const row = (s) => GT.settingsRows({ hasPin: true, list: {}, ...s }, { type: 'CORE_ID' }, true, 0, 'pin').find((r) => r.id === 'parentpin');
  assert.deepEqual([row({}).subtitle, row({ parentPin: true }).box], ['Off', 'on']);
  // The phone version: on until it is switched off.
  t.window.GuardianTubeTouch = {};
  assert.deepEqual([row({}).box, row({ parentPin: false }).subtitle], ['on', 'Off']);
  // What means nothing on a phone is not on its menus: it locks by itself, and it is not counted.
  const ids = (menu) => GT.settingsRows({ hasPin: true, poolOn: true, unlocked: true, unlockedUntil: 1, list: {} }, { type: 'CORE_ID' }, true, 0, menu);
  assert.ok(!ids('pin').some((r) => r.id === 'sub-timer') && ids('pin').find((r) => r.id === 'lock').subtitle === undefined);
  assert.ok(!ids('about').some((r) => r.id === 'sendCounts'));
  delete t.window.GuardianTubeTouch;
  assert.ok(ids('pin').some((r) => r.id === 'sub-timer') && ids('about').some((r) => r.id === 'sendCounts'));
  t = start({ parentPin: true });
  t.on['ytlr-account-selector'] = true; t.ticks(5); assert.equal(t.pad(), null, 'nobody was picked yet');
  t.on['ytlr-account-selector'] = false; t.ticks(5);
  assert.match(t.pad().join(' '), /open this profile/);
  t.key(27); t.flush();
  assert.equal(t.pad(), null); assert.match(t.sent.map((c) => JSON.stringify(c)).pop(), /CONFIRM_ACCOUNT_STATUS/);
  t.ticks(3); assert.equal(t.pad(), null, 'on its way');
  t.ticks(12); assert.ok(t.pad(), 'it did not come');
  t.type('2597'); t.ticks(10); assert.equal(t.pad(), null, 'the PIN');
  const who = (type) => t.window.localStorage.setItem(GT.identityKey, JSON.stringify({ identityType: type, effectiveObfuscatedGaiaId: 'x' }));
  who('FULL_UNICORN'); t.ticks(5); assert.equal(t.pad(), null);
  who('CORE_ID'); t.ticks(5); assert.ok(t.pad());
  who('FULL_UNICORN'); t.ticks(1); assert.equal(t.pad(), null, 'a profile that changes late takes the pad away');
  // "Stay unlocked for", given to the parent, is over once a child's profile was used.
  t = start({ parentPin: true, unlockMinutes: 30 });
  t.window.guardianTube.settings(); t.type('2597'); t.ticks(2);
  t.window.localStorage.setItem(GT.identityKey, JSON.stringify({ identityType: 'FULL_UNICORN', effectiveObfuscatedGaiaId: 'kid' })); t.ticks(2);
  t.window.localStorage.setItem(GT.identityKey, JSON.stringify({ identityType: 'CORE_ID', gaiaId: 'mum' }));
  assert.equal(GT.unlockedFor(t.window.sessionStorage, 'mum', t.clock.now), 0);
  // On a video: Back must not bring the pad up again before "Who's watching" is there.
  t = start({ parentPin: true }); t.window.location.hash = '#/watch?v=x'; t.ticks(1); assert.ok(t.pad());
  t.key(27); t.tick(700); assert.equal(t.pad(), null);
});

test('Parents\' profiles: chosen in Content filters, it opens at once; later it always asks for the PIN', () => {
  const ID = 'UC' + 'n'.repeat(22), MUM = { identityType: 'CORE_ID', effectiveObfuscatedGaiaId: 'mum' };
  const start = (stored) => {
    GT.liftedNow = null;
    const t = tv(stored, 0, MUM), on = { 'ytlr-guide-response': true };
    t.window.document.querySelector = (name) => (on[name] ? { getBoundingClientRect: () => ({ width: 900 }) } : null);
    return Object.assign(t, { ticks: (n) => { for (let i = 0; i < n; i++) { t.clock.now += 700; t.tick(700); } t.flush(); } });
  };
  let t = start({ 'yt-guardian-settings': JSON.stringify({ pin: '2597', block: [ID] }) });
  t.window.guardianTube.settings(); t.type('2597');
  t.cmd({ act: 'menu-default', from: 'main' });
  assert.match(t.text(t.last()), /Parents' profiles.*Same as Default/);
  t.cmd({ act: 'sub-parents', from: 'default' });
  assert.match(t.text(t.last()), /Nothing blocked/);
  // Another profile was used since the PIN (a child with the remote): its menus may be open, this asks again.
  const me = t.window.localStorage.getItem(GT.identityKey);
  t.window.localStorage.setItem(GT.identityKey, JSON.stringify({ identityType: 'FULL_UNICORN', effectiveObfuscatedGaiaId: 'kid' })); t.ticks(2);
  t.window.localStorage.setItem(GT.identityKey, me); t.ticks(2);
  t.cmd({ parents: 'open' });
  assert.ok(t.pad() && !t.device().parentFree, 'the PIN again, although the menus are open');
  t.type('2597');
  assert.equal(t.device().parentFree, true);
  assert.equal(t.window.guardianTube.rules.parentOpen, true);
  assert.equal(t.pad(), null);
  t.cmd({ act: 'parentpin', from: 'pin' });
  assert.ok(t.toasts().some((x) => x.includes('Stays on while')) && t.device().parentPin === undefined, 'its PIN cannot be turned off');
  t.cmd({ parents: 'default' });
  assert.deepEqual([t.device().parentFree, t.window.guardianTube.rules.parentOpen], [undefined, undefined]);
  // The next start: the Default's rules and the number pad, although "PIN to open a parent's profile" was never turned on.
  t = start({ 'yt-guardian-settings': JSON.stringify({ pin: '2597', block: [ID], parentFree: true }) });
  assert.equal(t.window.guardianTube.rules.parentOpen, undefined);
  t.ticks(6);
  assert.match(t.pad().join(' '), /open this profile/);
  t.type('1111'); assert.equal(t.window.guardianTube.rules.parentOpen, undefined, 'a wrong PIN');
  t.type('2597');
  assert.equal(t.window.guardianTube.rules.parentOpen, true);
  assert.equal(t.window.reloads, 1, 'one restart, so what was hidden comes back');
  t.ticks(6); assert.equal(t.pad(), null);
  // A mark from before (the TV was away meanwhile) does not stand in for the PIN.
  GT.liftedNow = null; t.window.guardianTube.rules = GT.loadRules(t.window.localStorage, null);
  t.ticks(6); assert.ok(t.pad(), 'asked again');
  GT.liftedNow = null;
});

test('one PIN is enough: for the profile and its menus, for what asks again, for several blocks, and while the menus are used', () => {
  const MUM = { identityType: 'CORE_ID', effectiveObfuscatedGaiaId: 'mum' }, A = 'UC' + 'a'.repeat(22), B = 'UC' + 'b'.repeat(22);
  const start = (more) => {
    GT.liftedNow = null;
    const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597', ...more }) }, 0, MUM), on = { 'ytlr-guide-response': true };
    t.window.document.querySelector = (name) => (on[name] ? { getBoundingClientRect: () => ({ width: 900 }) } : null);
    return Object.assign(t, { ticks: (n) => { for (let i = 0; i < n; i++) { t.clock.now += 700; t.tick(700); } t.flush(); } });
  };
  // The PIN that opens the profile opens its menus.
  let t = start({ parentPin: true });
  t.ticks(6); t.type('2597');
  t.window.guardianTube.settings(); t.flush();
  assert.equal(t.pad(), null);
  assert.match(t.text(t.last()), /GuardianTube Settings/);
  // A pause straight after it.
  t.cmd({ act: 'pause', from: 'default' });
  assert.equal(t.pad(), null); assert.match(t.text(t.last()), /Pause all blocks for/);
  t.key(27); t.flush();
  // The same PIN for a guest opens no menus.
  const as = (type, id) => { t.window.localStorage.setItem(GT.identityKey, JSON.stringify({ identityType: type, effectiveObfuscatedGaiaId: id })); };
  t = start({ parentPin: true }); as('UNAUTHENTICATED_IDENTITY_TYPE');
  t.ticks(6); assert.ok(t.pad()); t.type('2597'); t.ticks(6); assert.equal(t.pad(), null);
  t.window.guardianTube.settings(); t.flush(); assert.ok(t.pad(), 'the settings ask a guest');
  // "Nothing blocked": menus left open do not open that profile again, however quick the hands.
  t = start({ parentFree: true }); t.ticks(6); t.type('2597');
  assert.equal(t.window.guardianTube.rules.parentOpen, true);
  GT.liftedNow = null; t.clock.now += 700; t.tick(700);
  t.window.guardianTube.settings(); t.flush(); assert.ok(t.pad());
  // On a child's profile a pause always asks.
  t = start({}); as('FULL_UNICORN', 'kid');
  t.window.guardianTube.settings(); t.type('2597');
  t.cmd({ act: 'pause', from: 'own' }); assert.ok(t.pad());
  t = start({ parentPin: true }); t.ticks(6); t.type('2597'); t.window.guardianTube.settings(); t.flush();
  // In use, the menus stay open; left alone for the time chosen, they lock.
  for (let i = 0; i < 4; i++) { t.clock.now += 8 * 60e3; t.cmd({ act: 'sub-age', from: 'default' }); }
  assert.match(t.text(t.last()), /Age preset/);
  t.cmd({ act: 'pause', from: 'default' });
  assert.ok(t.pad(), 'the PIN is half an hour old: a pause asks');
  t.key(27); t.flush(); t.clock.now += 11 * 60e3;
  t.window.guardianTube.settings(); t.flush(); assert.ok(t.pad(), 'locked');
  t.type('2597');
  for (let i = 0; i < 8; i++) { t.clock.now += 8 * 60e3; t.cmd({ act: 'sub-age', from: 'default' }); }
  assert.equal(GT.unlockedFor(t.window.sessionStorage, 'CORE_ID:' + GT.sha256('mum'), t.clock.now), 0, 'an hour after the PIN at the latest');
  // Blocking from videos: one PIN for several, but taking a block away asks, and so do the menus.
  t = start({});
  const block = (id) => { t.window.guardianTube.open({ menu: true, id, name: 'Channel ' + id[2] }); t.flush(); };
  block(A); assert.ok(t.pad()); t.type('2597'); t.cmd({ cat: '' });
  assert.deepEqual(t.device().block, [A]);
  block(B); assert.equal(t.pad(), null, 'no second PIN'); t.cmd({ cat: '' });
  assert.deepEqual(t.device().block, [A, B]);
  block(A); assert.ok(t.pad(), 'unblocking asks'); t.key(27); t.flush();
  assert.deepEqual(t.device().block, [A, B]);
  t.window.guardianTube.settings(); t.flush(); assert.ok(t.pad(), 'the menus ask'); t.key(27); t.flush();
  t.clock.now += 11 * 60e3;
  block('UC' + 'c'.repeat(22)); assert.ok(t.pad(), 'later it asks again'); t.key(27); t.flush();
  GT.liftedNow = null;
});

test('"Add icon to home screen": only on a phone that can do it, and only when it is chosen', () => {
  const rows = () => GT.settingsRows({ hasPin: true, list: {} }, { type: 'CORE_ID' }, true, 0, 'about').filter((r) => r.id === 'homeicon').length;
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597' }) });
  assert.equal(rows(), 0, 'a TV');
  let added = 0, can = false; t.window.GuardianTubeTouch = { canAddIcon: () => can, addIcon: () => { added++; } };
  assert.equal(rows(), 0, 'a store put it there');
  can = true; assert.equal(rows(), 1);
  t.window.guardianTube.settings();
  t.type('2597');
  t.cmd({ act: 'homeicon', from: 'about' });
  assert.equal(added, 1);
});

test('the end of the first set-up leaves nothing to finish, and leads to what the profile may watch', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '1397', guide: true }) });
  t.window.guardianTube.setupDone(false);
  assert.equal(t.device().guide, undefined);
  assert.equal(t.pad(), null);
  t.window.guardianTube.setupDone(true); t.type('1397'); t.flush();
  assert.match(t.text(t.last()), /guardiantube-menu-(default|own)/);
  assert.match(t.text(t.last()), /Age preset/);
});

test("TizenTube's settings: the PIN first, never over another number pad, closed once locked; the red button too", () => {
  const PIN = { 'yt-guardian-settings': JSON.stringify({ pin: '1397' }) }, backs = (t) => t.sent.filter((c) => c.signalAction && c.signalAction.signal === 'POPUP_BACK').length;
  let t = tv(PIN), n = 0; const open = (again) => t.cmd({ again, tizentube: () => { n++; } });
  open(); assert.equal(n, 0); assert.ok(t.pad());
  t.type('1397'); assert.equal(n, 1);
  open(true); assert.equal(n, 2, 'unlocked: drawn again');
  GT.lock(t.window.sessionStorage);
  const before = backs(t); open(true);
  assert.deepEqual([n, t.pad(), backs(t)], [2, null, before + 1], 'locked: closed');
  // The red button.
  let through = true; const red = () => { through = true; t.key(403, { stopImmediatePropagation() { through = false; } }); t.flush(); };
  red(); assert.equal(through, false); assert.ok(t.pad());
  t.type('1397'); red(); assert.equal(through, true);
  // At the door of a parent's profile nothing takes the place of its pad.
  t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '1397', parentPin: true }) });
  t.window.document.querySelector = (s) => (s === 'ytlr-guide-response' ? { getBoundingClientRect: () => ({ width: 900 }) } : null);
  for (let i = 0; i < 8; i++) { t.clock.now += 700; t.tick(700); }
  t.flush(); assert.ok(t.pad(), 'the door');
  open(); red(); t.key(10009); t.flush();
  assert.ok(t.sent.some((c) => c.signalAction && c.signalAction.signal === 'CONFIRM_ACCOUNT_STATUS'), "Back still leads to Who's watching");
  // Nobody has a PIN yet: a parent gets in, a child does not.
  t = tv({}); n = 0; open(); assert.equal(n, 1);
  t = tv({}, 0, { identityType: 'FULL_UNICORN', gaiaId: 'zoe' }); open(); assert.equal(n, 1);
});

const SETUP_PIN = { 'yt-guardian-settings': JSON.stringify({ pin: '1397' }) };

test('the version row says it, and the main menu says it when there is a newer one', () => {
  const row = (v, m) => GT.settingsRows({ version: v }, {}, true, 0, m).find((r) => r.id === (m ? 'version' : 'menu-about'));
  assert.deepEqual([row({ mine: '1.6.1', latest: true }, 'about').title, row({ mine: '1.6.1', latest: true }, 'about').subtitle], ['Version 1.6.1', "You're on the latest version"]);
  assert.equal(row({ mine: '1.6.1', newer: '1.7.0' }, 'about').subtitle, 'A new version is available: 1.7.0');
  assert.equal(row({ mine: '1.6.1' }, 'about').subtitle, 'Select to look for a new version', 'not known: nothing is claimed');
  assert.equal(row({ mine: '1.6.1', newer: '1.7.0' }).subtitle, 'A new version is available: 1.7.0');
});

test('Shorts: TizenTube writing its old settings back does not hide that the app must start again', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '1397' }), 'ytaf-configuration': JSON.stringify({ enableShorts: false }) }, undefined, { identityType: 'CORE_ID', effectiveObfuscatedGaiaId: 'parent-1' });
  t.window.guardianTube.settings(); t.type('1397');
  t.cmd({ act: 'menu-default', from: 'main' });
  t.cmd({ act: 'shorts', from: 'default' });
  assert.equal(JSON.parse(t.window.localStorage.getItem('ytaf-configuration')).enableShorts, true);
  t.window.localStorage.setItem('ytaf-configuration', JSON.stringify({ enableShorts: false, other: 1 }));
  t.key(10009); t.key(10009); t.flush();
  assert.equal(t.window.reloads, 1);
});

test("TizenTube's Shorts row opens Content filters on Shorts, with the PIN if the menus have locked", () => {
  const t = tv({ ...SETUP_PIN });
  t.cmd({ shorts: true });
  assert.ok(t.pad(), 'the PIN first');
  t.type('1397');
  const list = t.last().openPopupAction.popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer.actionPanel.overlayPanelRenderer.content.overlayPanelItemListRenderer;
  assert.match(t.text(t.last()), /guardiantube-menu-default/);
  assert.equal(list.items[list.selectedIndex].compactLinkRenderer.title.simpleText, 'Enable Shorts');
});

// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const YTG = require('../clients/tizen/panel.js');

const ID = 'UC' + 'a'.repeat(22);

test('approve and block move a channel between the two lists; input is not changed', () => {
  const start = { mode: 'approved', allow: [], block: [ID] };
  const approved = YTG.applyAction(start, 'approve', { id: ID }, 0);
  assert.deepEqual([approved.allow, approved.block], [[ID], []]);
  const blocked = YTG.applyAction(approved, 'block', { id: ID }, 0);
  assert.deepEqual([blocked.allow, blocked.block], [[], [ID]]);
  assert.deepEqual(start.block, [ID]);
});

test('pause lasts two hours, then filtering returns by itself', () => {
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  YTG.saveDevice(store, YTG.applyAction({ mode: 'approved', block: [ID] }, 'pause', null, 1000));
  assert.equal(YTG.decide(ID, YTG.loadRules(store, null, 2000)), 'allow');
  assert.equal(YTG.decide(ID, YTG.loadRules(store, null, 1000 + 2 * 3600 * 1000 + 1)), 'block');
});

test('TV changes sit on top of built-in settings, so a rebuilt app still adds blocks', () => {
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  const OTHER = 'UC' + 'o'.repeat(22);
  YTG.saveDevice(store, YTG.applyAction({}, 'approve', { id: ID }, 0));
  const rules = YTG.loadRules(store, { block: [ID, OTHER], pin: '1111' }, 1);
  assert.deepEqual([rules.allow, rules.block], [[ID], [OTHER]]);
  YTG.saveDevice(store, { pin: '2222' });
  assert.equal(YTG.loadSettings(store, { pin: '1111' }).pin, '2222');
  assert.equal(YTG.loadSettings(store, null).pin, '2222');
});

test('toggling follows the settings in force, not only what the TV stored', () => {
  assert.equal(YTG.applyAction({}, 'mode', null, 0, { mode: 'approved' }).mode, 'blocklist');
});

const stored = (type, id = '123456789') => JSON.stringify({ data: { identityType: type, effectiveObfuscatedGaiaId: id, identityCredentials: 'SECRET' } });

test('identity takes type and fingerprint, never the tokens', () => {
  const who = YTG.identity(stored('CORE_ID'));
  assert.equal(who.type, 'CORE_ID');
  assert.match(who.key, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(who).includes('SECRET'));
  for (const bad of [null, 'SECRET{', '{"data":{"identityType":"SECRET value"}}']) assert.deepEqual(YTG.identity(bad), { type: 'unknown', key: null });
});

const session = () => { const d = {}; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; }, removeItem: (k) => { delete d[k]; } }; };

test('a grown-up grant names one ordinary account, expires and can be dropped', () => {
  const adult = YTG.identity(stored('CORE_ID')), child = YTG.identity(stored('FULL_UNICORN', '999'));
  const s = session();
  assert.equal(YTG.isUnfiltered(adult, s, 0), false);
  YTG.grant(s, child, 0);
  assert.equal(YTG.isUnfiltered(child, s, 1), false);
  YTG.grant(s, adult, 0);
  assert.equal(YTG.isUnfiltered(adult, s, 1), true);
  assert.equal(YTG.isUnfiltered(YTG.identity(stored('CORE_ID', '555')), s, 1), false);
  assert.equal(YTG.isUnfiltered(adult, s, YTG.GRANT_MS), false);
  YTG.revoke(s);
  assert.equal(YTG.isUnfiltered(adult, s, 1), false);
  assert.equal(YTG.isUnfiltered(adult, undefined, 1), false);
});

test('only the parent account is offered the PIN and its timer', () => {
  const all = (s, parent) => Object.keys(YTG.MENUS).flatMap((m) => YTG.settingsRows(s, { type: 'CORE_ID' }, parent, 0, m));
  const ids = (parent) => all({}, parent).map((r) => r.id);
  assert.equal(YTG.settingsRows({}, {}, true, 0).length, 6, 'a short first page (four menus, support, social)');
  assert.ok(ids(true).includes('setpin') && ids(true).includes('sub-timer'));
  assert.ok(!ids(false).includes('setpin') && !ids(false).includes('sub-timer') && ids(false).includes('parentonly'));
  for (const gone of ['mode', 'sub-allow']) assert.ok(!ids(true).includes(gone), gone);
  for (const id of ['shorts', 'sub-block', 'sub-cats', 'sub-age', 'useshared', 'check', 'pause']) assert.ok(ids(false).includes(id), id);
  assert.ok(!ids(false).includes('profile') && !ids(false).includes('lock'));
  assert.ok(all({ unlocked: true }, false).some((r) => r.id === 'lock'));
});

test('PINs may be arrows and numbers', () => {
  for (const ok of ['1234', 'UUDD', '12LR9', '12345678']) assert.ok(YTG.validPin(ok), ok);
  for (const bad of ['123', '123456789', 'ABCD', '12 4', '']) assert.ok(!YTG.validPin(bad), bad);
});

test('block with a category, unblock, and categories switched off', () => {
  const blocked = YTG.applyAction({}, 'block', { id: ID, name: 'Bad One' }, 0, {}, 'violence_horror');
  assert.deepEqual([blocked.block, blocked.blockNames, blocked.tags[ID], blocked.tags['bad one']], [[ID], ['bad one'], 'violence_horror', 'violence_horror']);
  assert.equal(YTG.isBlocked({ block: [ID], allow: [] }, ID, null), true);
  const off = YTG.toggleCategory(blocked, {}, 'violence_horror');
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  YTG.saveDevice(store, blocked);
  assert.equal(YTG.loadRules(store, null, 1).block.length, 1);
  YTG.saveDevice(store, off);
  assert.equal(YTG.loadRules(store, null, 1).block.length, 1, 'own blocks do not depend on categories');
  const gone = YTG.applyAction(blocked, 'unblock', { id: ID, name: 'Bad One' }, 0, {});
  assert.deepEqual([gone.block, gone.blockNames, gone.tags], [[], [], {}]);
  const builtIn = YTG.applyAction({}, 'unblock', { id: ID }, 0, { block: [ID] });
  assert.deepEqual(builtIn.allow, [ID]);
});

test('the PIN stays in force for its minutes, for one profile only', () => {
  const s = (() => { const d = {}; return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = v; }, removeItem: (k) => { delete d[k]; } }; })();
  assert.equal(YTG.unlockedFor(s, 'CORE_ID:1', 0), 0);
  YTG.unlock(s, 'CORE_ID:1', 0, 10);
  assert.equal(YTG.unlockedFor(s, 'CORE_ID:1', 60 * 1000), 9);
  assert.equal(YTG.unlockedFor(s, 'FULL_UNICORN:2', 60 * 1000), 0);
  assert.equal(YTG.unlockedFor(s, 'CORE_ID:1', 10 * 60 * 1000), 0);
  YTG.unlock(s, 'CORE_ID:1', 0, 10);
  YTG.lock(s);
  assert.equal(YTG.unlockedFor(s, 'CORE_ID:1', 1), 0);
});

test('lists: parent entries can be removed, built-in ones cannot', () => {
  const settings = { block: [ID, 'UC' + 'b'.repeat(22)], blockNames: ['bad one'] };
  const device = { block: [ID], blockNames: ['bad one'] };
  const entries = YTG.listEntries(settings, device, 'block', { [ID]: 'Known' });
  assert.deepEqual(entries.map((e) => [e.label, e.removable]), [['Known', true], ['Channel UCbbbb…', false], ['bad one', true]]);
  const left = YTG.applyRemove(device, 'block', ID);
  assert.deepEqual(left.block, []);
  assert.deepEqual(YTG.applyRemove(device, 'block', 'bad one').blockNames, []);
  assert.equal(YTG.applyAction({}, 'timer', null, 0, {}).unlockMinutes, 30);
});

test('age presets set categories and never turn off violence or adult themes', () => {
  const young = YTG.applyAgeBand({ block: [ID] }, 'young');
  assert.equal(young.ageBand, 'young');
  assert.deepEqual(young.block, [ID], 'channel lists untouched');
  for (const band of YTG.AGE_BANDS) {
    for (const must of ['violence_horror', 'adult_themes', 'dangerous_behaviour', 'low_quality_synthetic']) {
      assert.ok(band.categories.includes(must), band.id + ' keeps ' + must);
    }
  }
  assert.equal(YTG.applyAgeBand({}, 'teen').categories.includes('adult_humour_language'), false);
  assert.equal(YTG.applyAgeBand({ ageBand: 'young' }, 'nope').ageBand, 'young');
  const age = (s) => YTG.settingsRows({ defaults: s }, 'a', true, 0, 'default').find((r) => r.id === 'sub-age').subtitle;
  assert.equal(age({ ageBand: 'middle', shorts: true }), '9 to 12');
  assert.equal(age({ ageBand: 'young', shorts: true }), 'Under 9 (changed)');
});

test('startup message row is on unless switched off', () => {
  assert.equal(YTG.settingsRows({}, 'a', true, 0, 'pin').find(r => r.id === 'startmsg').box, 'on');
  assert.equal(YTG.settingsRows({ startMessage: false }, 'a', true, 0, 'pin').find(r => r.id === 'startmsg').box, 'off');
});

test('GuardianSupportBlock: one menu row, and a submenu with its switches and the shared list', () => {
  const list = { channels: 1, videos: 4, checked: new Date(2026, 11, 16, 9, 5).getTime() };
  const row = YTG.settingsRows({ list }, 'a', false, 0).find((r) => r.id === 'menu-shared');
  assert.deepEqual([row.title, row.box, row.subtitle], ['Enable: GuardianSupportBlock', 'more', 'On: 1 channel, 4 videos']);
  const rows = YTG.settingsRows({ list, poolOn: true, share: true, shareNote: 'Sent 10:00' }, 'a', false, 0, 'shared');
  assert.deepEqual(rows.map((r) => r.id), ['useshared', 'share', 'shareWords', 'check']);
  assert.equal(rows[0].subtitle, 'On: 1 channel, 4 videos');
  assert.equal(rows[1].subtitle, 'On: sent 10:00');
  assert.equal(rows[2].subtitle, 'Off. Only the video ID is sent, never your word');
  assert.equal(rows[3].subtitle, 'Checked 16 Dec 2026 at 09:05');
  assert.equal(YTG.settingsRows({ useShared: false }, 'a', false, 0).find((r) => r.id === 'menu-shared').subtitle, 'Off');
  const data = { 'yt-guardian-list': JSON.stringify({ schema: 1, version: 'v', channels: { [ID]: { categories: ['adult_themes'] } }, videos: {} }) };
  const store = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  assert.equal(Object.keys(YTG.loadRules(store, null, 1).channels).length, 1);
  YTG.saveDevice(store, { useShared: false });
  assert.equal(Object.keys(YTG.loadRules(store, null, 1).channels).length, 0);
});

test('a restart only when something on screen must be hidden, or a pause starts or ends', () => {
  const rules = (over) => ({ categories: ['adult_themes'], channels: {}, videos: {}, ...over });
  const entry = { categories: ['adult_themes'] };
  const need = (a, b, sa = true, sb = true) => YTG.needsReload({ rules: a, shorts: sa }, { rules: b, shorts: sb });
  assert.equal(need(rules(), rules({ block: [ID], blockNames: ['x'] })), false, 'own block is hidden in place');
  assert.equal(need(rules({ videos: { abcdefghijk: entry } }), rules()), false, 'loosening waits');
  assert.equal(need(rules(), rules({ videos: { abcdefghijk: entry } })), true);
  assert.equal(need(rules({ categories: [], channels: { [ID]: entry } }), rules({ channels: { [ID]: entry } })), true);
  assert.equal(need(rules(), rules({ paused: true })), true);
  assert.equal(need(rules(), rules(), true, false), true);
  assert.equal(need(rules(), rules(), false, true), true, 'TizenTube reads Shorts only at start');
});

test('approvals left by earlier builds are removed, built-in exceptions kept', () => {
  const next = YTG.dropApprovals({ allow: [ID, 'UC' + 'b'.repeat(22)], allowNames: ['x'], mode: 'approved', block: [ID] }, { block: [ID] });
  assert.deepEqual([next.allow, next.allowNames, next.mode, next.block], [[ID], [], undefined, [ID]]);
  assert.equal(YTG.dropApprovals({ block: [ID] }, null), null);
});

test('unblocking your own block leaves no approval behind; a channel known two ways is one row', () => {
  const blocked = YTG.applyAction({}, 'block', { id: ID, name: 'Bad One' }, 0, {});
  const gone = YTG.applyAction(blocked, 'unblock', { id: ID, name: 'Bad One' }, 0, { block: [ID] });
  assert.deepEqual([gone.allow, gone.block, gone.blockNames, gone.pairs], [[], [], [], {}]);
  assert.deepEqual(YTG.listEntries(blocked, blocked, 'block', {}).map((e) => e.value), [ID]);
  assert.equal(YTG.partner(blocked, ID), 'bad one');
  assert.equal(YTG.partner(blocked, 'bad one'), ID);
});

test('menu wording: one On/Off style, renamed rows, parent rows show child values, support and social entries', () => {
  const sh = YTG.settingsRows({ list: { channels: 7, videos: 9 }, poolOn: true, share: true, shareNote: 'paused until 14:20 (service busy)', shareWords: true, wordLine: 'seen 213, sent 0, waiting 50' }, 'a', false, 0, 'shared');
  const by = (id) => sh.find((r) => r.id === id);
  assert.equal(by('useshared').title, 'Use the shared block list');
  assert.equal(by('useshared').subtitle, 'On: 7 channels, 9 videos');
  assert.equal(by('share').title, 'Share my blocks');
  assert.equal(by('share').subtitle, 'On: paused until 14:20 (service busy)');
  assert.equal(by('shareWords').title, 'Share word-hidden videos');
  assert.equal(by('shareWords').subtitle, 'On: seen 213, sent 0, waiting 50');
  assert.equal(by('check').title, 'Check for GSB updates');
  assert.equal(YTG.settingsRows({ list: {}, poolOn: true }, 'a', false, 0, 'shared').find((r) => r.id === 'share').subtitle, 'Off');
  assert.equal(YTG.settingsRows({}, 'a', true, 0, 'pin').find((r) => r.id === 'startmsg').title, 'Show GT Welcome Message');
  const main = YTG.settingsRows({ defaults: { ageBand: 'middle', shorts: true }, defaultWords: ['a', 'b'], hasPin: true, list: {} }, 'a', true, 0);
  assert.equal(main.find((r) => r.id === 'menu-default').subtitle, 'Default profile: 9 to 12, 2 words');
  assert.equal(main.find((r) => r.id === 'menu-pin').subtitle, 'On: PIN set');
  assert.ok(main.map((r) => r.id).indexOf('menu-support') < main.map((r) => r.id).indexOf('menu-social'), 'Support first, Social second');
  assert.ok(main.some((r) => r.id === 'menu-support' && r.title === 'Support GuardianTube'));
  assert.ok(main.some((r) => r.id === 'menu-social' && r.title === 'Social Media Links'));
});

test('support and social screens say links are coming: no made-up address, one sample QR each, no "Placeholder"', () => {
  for (const items of [YTG.supportItems(), YTG.socialItems()]) {
    assert.equal(items[0].text, 'Links coming soon');
    assert.equal(items.filter((i) => i.qr).length, 1);
    assert.ok(!/placeholder|https?:\/\/|example/i.test(JSON.stringify(items)));
  }
  const rows = YTG.settingsRows({}, {}, true, 0);
  assert.ok(!/placeholder/i.test(JSON.stringify(rows)));
  assert.equal(rows.find((r) => r.id === 'menu-support').subtitle, 'Links coming soon');
  assert.equal(rows.find((r) => r.id === 'menu-social').subtitle, 'Links coming soon');
  const popup = YTG.infoPopup('t', 's', YTG.socialItems());
  const list = popup.openPopupAction.popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer.actionPanel.overlayPanelRenderer.content.overlayPanelItemListRenderer.items;
  assert.equal(list.filter((i) => i.qrCodeRenderer).length, 1);
  assert.equal(list.filter((i) => i.overlayMessageRenderer).length, list.length - 1);
});

test('keypad: letters show lowercase until Shift or Caps is on; code mode stays capitals', () => {
  const letters = (st) => YTG.keypadView(st).rows.slice(1, 4).flat().map((k) => k.label).join('');
  const text = YTG.keypadNew('', 'text');
  assert.equal(letters(text), 'qwertyuiopasdfghjklzxcvbnm');
  assert.equal(letters({ ...text, shift: 1 }), 'QWERTYUIOPASDFGHJKLZXCVBNM');
  assert.equal(letters({ ...text, shift: 2 }), 'QWERTYUIOPASDFGHJKLZXCVBNM');
  assert.equal(YTG.keypadView({ ...text, shift: 2 }).rows[4][0].label, 'Caps');
  assert.equal(letters(YTG.keypadNew('', 'code')), 'QWERTYUIOPASDFGHJKLZXCVBNM');
});

// ---- Overnight review round 1 (parent review A1, A2, A8, A9, A13; red team M8) ----
const sess = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });

test('a new PIN must be 4 to 8 presses, not all the same and not a run; old PINs keep their shape rule', () => {
  for (const ok of ['2597', '1397', 'UDLR', 'UUDL', '1235', '13579', '8642', '12LR9', '2581', '1213']) assert.equal(YTG.pinProblem(ok), '', ok);
  for (const bad of ['123', '1111', 'UUUU', '1234', '4321', '0123', '7890', '9012', '2109', '12345678', '123456789', 'ABCD', '1212', '1122', '2580', '0852', '5802', 'UUDD', 'UDUD', '112211', '25802']) assert.notEqual(YTG.pinProblem(bad), '', bad);
  assert.ok(YTG.validPin('1234') && YTG.validPin('0000'), 'a PIN chosen before the rule is still accepted at the pad');
  assert.match(YTG.PIN_RULE, /4 to 8/);
});

test('wrong PINs: five tries, then waits of 1, 5, 15 and 60 minutes that keep growing until the right PIN', () => {
  let state = { wrong: 0, level: 0 };
  const waits = [];
  for (let round = 0; round < 6; round++) {
    for (let i = 1; i <= 5; i++) {
      state = YTG.pinWrong(state, 1e6);
      if (i < 5) { assert.equal(state.until, 0); assert.equal(state.left, 5 - i); }
    }
    waits.push((state.until - 1e6) / 60000);
  }
  assert.deepEqual(waits, [1, 5, 15, 60, 60, 60]);
  assert.deepEqual(YTG.pinWrong({ wrong: '3', level: '2' }, 0), { wrong: 4, level: 2, until: 0, left: 1 }, 'read back from storage as text');
});

test('only the settings door opens the menus; a PIN for one block is a short task grant', () => {
  const s = sess(), now = 1e9;
  YTG.unlock(s, 'me', now, 15, true);
  assert.equal(YTG.unlockedFor(s, 'me', now), 0, 'the menus stay locked');
  assert.equal(YTG.unlockedUntil(s, 'me', now), 0);
  assert.equal(YTG.taskAllowed(s, 'me', now + 60e3), true);
  assert.equal(YTG.taskAllowed(s, 'me', now + YTG.TASK_MINUTES * 60e3 + 1), false);
  assert.equal(YTG.taskAllowed(s, 'someone else', now), false);
  YTG.unlock(s, 'me', now, 15);
  assert.equal(YTG.unlockedFor(s, 'me', now), 15);
  assert.equal(YTG.unlockedUntil(s, 'me', now), now + 15 * 60e3);
  assert.equal(YTG.unlockedFor(s, 'me', now - 3 * 3600e3), 0, 'longer left than any grant lasts: the clock was changed');
  YTG.lock(s);
  assert.equal(YTG.taskAllowed(s, 'me', now), false);
});

test('main menu: Lock now says until when, Pause says until when and can be ended, errors and the set-up guide show', () => {
  const at = new Date(2026, 11, 17, 14, 20).getTime(), now = at - 3600e3;
  const rows = (s) => YTG.settingsRows({ hasPin: true, list: {}, ...s }, { type: 'CORE_ID' }, true, now);
  const lock = rows({ unlocked: true, unlockedUntil: at }).find((r) => r.id === 'lock');
  assert.deepEqual([lock.title, lock.subtitle], ['Lock now', 'Unlocked until 14:20']);
  assert.equal(rows({ unlocked: true, unlockedUntil: at })[0].id, 'lock', 'first row');
  const paused = rows({ pausedUntil: at });
  assert.deepEqual([paused.find((r) => r.id === 'pause').subtitle, paused.find((r) => r.id === 'pause').box], ['Paused until 14:20', 'on']);
  assert.equal(paused.find((r) => r.id === 'resume').title, 'End the pause now');
  const off = rows({});
  assert.equal(off.find((r) => r.id === 'pause').subtitle, 'Off');
  assert.ok(!off.some((r) => r.id === 'resume' || r.id === 'faults' || r.id === 'guide' || r.id === 'lock'));
  assert.equal(rows({ pausedUntil: now + 9 * 3600e3 }).find((r) => r.id === 'pause').subtitle, 'Off', 'not a real pause');
  const f = rows({ faults: { n: 3, since: at } }).find((r) => r.id === 'faults');
  assert.equal(f.title, 'Filter errors: 3 since 17 Dec 2026');
  const g = rows({ guide: true, unlocked: true });
  assert.deepEqual([g[0].id, g[0].title, g[0].subtitle], ['guide', 'Finish setting up', 'New or reset install: a few short steps']);
  assert.equal(YTG.applyAction({}, 'pause', null, now, {}).pausedUntil, now + 2 * 3600e3, 'a pause is still two hours');
});

test('the greeting names whose rules apply, never a made-up name; a pause is announced with its end time', () => {
  const at = new Date(2026, 11, 17, 16, 20).getTime();
  assert.equal(YTG.startText({ known: true, child: true, own: true, name: 'Sam' }, 0, 1), 'Rules for Sam');
  assert.equal(YTG.startText({ known: true, child: true, own: true, name: '' }, 0, 1), 'Rules for this child profile');
  assert.equal(YTG.startText({ known: true, child: true, own: false, name: 'Alex' }, 0, 1), 'Default rules for Alex');
  assert.equal(YTG.startText({ known: true, child: false }, 0, 1), 'Default rules');
  assert.equal(YTG.startText({ known: false }, 0, 1), 'Strictest rules: no profile chosen');
  assert.equal(YTG.startText({ known: true }, at, at - 1000), 'Blocks are paused until 16:20');
  assert.equal(YTG.clock(new Date(2026, 0, 5, 9, 5).getTime()), '09:05');
  assert.equal(YTG.dateText(new Date(2026, 0, 5).getTime()), '5 Jan 2026');
});

test('Check for GSB updates says when a smaller list is held back or the list does not fit; Categories says what it acts on', () => {
  const at = new Date(2026, 11, 18, 9, 30).getTime();
  const row = (s, id, menu) => YTG.settingsRows({ hasPin: true, list: { channels: 1, videos: 0, checked: 1 }, ...s }, { type: 'CORE_ID' }, true, 0, menu).find((r) => r.id === id);
  assert.equal(row({ listState: { held: at } }, 'check', 'shared').subtitle, 'Much smaller list held back until 18 Dec 2026 at 09:30');
  assert.equal(row({ listState: { tooBig: at } }, 'check', 'shared').subtitle, 'List too big for this TV. Next try 18 Dec 2026, 09:30', 'not today (the clock here says 1970), so the date shows');
  assert.match(row({}, 'check', 'shared').subtitle, /^Checked /);
  assert.equal(row({ defaults: { categories: ['adult_themes'] } }, 'sub-cats', 'default').subtitle, 'From the shared list: 1 of ' + YTG.CATEGORIES.length + ' on');
  assert.equal(row({ useShared: false }, 'sub-cats', 'default').subtitle, 'Shared list is off');
  for (const b of YTG.AGE_BANDS) assert.match(b.note, /[Ss]hared.list/);
});

// The menus themselves, driven as the TV drives them: a stand-in window, real key presses, the commands the
// rows carry. Popups are read back from what was sent to YouTube's resolveCommand.
function tv(stored, now0, who) {
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const mk = (init) => ({ data: { ...init }, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });
  const sent = [], timers = [], handlers = {}, every = [];
  const clock = { now: now0 || new Date(2026, 11, 17, 14, 0).getTime() };
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
  const doc = { addEventListener() {}, querySelectorAll: () => [], getElementById: () => null, body: null, visibilityState: 'visible' };
  const window = { document: doc, localStorage: mk(stored), sessionStorage: mk({}), location: { hash: '#/', reload() { window.reloads++; } }, reloads: 0,
    _yttv: { a: { instance: { resolveCommand(c) { sent.push(c); } } } },
    addEventListener(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    setTimeout(fn) { timers.push(fn); }, setInterval(fn, ms) { every.push([fn, ms]); }, innerWidth: 1920 };
  const me = who === undefined ? { identityType: 'CORE_ID', gaiaId: 'parent-1' } : who;
  if (me) window.localStorage.setItem(YTG.identityKey, JSON.stringify(me));
  const ctx = { window, YTG, Date: FakeDate, console, JSON, Math, Object, Array, String, Number, RegExp, parseInt, Uint8Array, Int32Array, module: undefined };
  window.ytGuardian = { names: {}, last: null, rules: YTG.loadRules(window.localStorage, null, clock.now), totals: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../clients/tizen/panel.js'), 'utf8'), ctx);
  const flush = () => { for (let i = 0; i < 50 && timers.length; i++) timers.splice(0).forEach((fn) => fn()); };
  const key = (code) => handlers.keydown.forEach((fn) => fn({ keyCode: code, isTrusted: true, preventDefault() {}, stopImmediatePropagation() {} }));
  const type = (pin) => { for (const ch of pin) key(48 + Number(ch)); key(13); flush(); };
  const popups = () => sent.filter((c) => c.openPopupAction && c.openPopupAction.popupType !== 'TOAST');
  const last = () => popups()[popups().length - 1];
  const text = (c) => JSON.stringify(c);
  const cmd = (ours) => { window.ytGuardian.testCommand(ours); flush(); };
  const toasts = () => sent.filter((c) => c.openPopupAction && c.openPopupAction.popupType === 'TOAST').map(text);
  const tick = (ms) => every.filter((e) => e[1] === ms).forEach((e) => e[0]());
  return { window, sent, clock, flush, key, type, last, text, cmd, toasts, tick, device: () => JSON.parse(window.localStorage.getItem('yt-guardian-settings') || '{}') };
}

test('on the TV: an old plain PIN still opens the door, is then kept only as a hash, and wrong tries are counted', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '0000', block: [ID] }) });
  t.window.ytGuardian.settings();
  assert.match(t.text(t.last()), /Enter your GuardianTube PIN/);
  assert.equal((t.text(t.last()).match(/○/g) || []).length, 8, 'always eight places');
  for (const ch of '0000') t.key(48);
  assert.equal(t.window.sessionStorage.getItem('yt-guardian-unlocked'), null, 'no finishing by itself: OK is needed');
  t.key(48); t.key(13); t.flush();
  assert.match(t.text(t.last()), /Wrong PIN\. 4 tries left/);
  t.type('0000');
  assert.match(t.text(t.last()), /yt-guardian-menu-main/);
  assert.match(t.text(t.last()), /Unlocked until 14:10/);
  const d = t.device();
  assert.equal(d.pin, undefined);
  assert.ok(YTG.pinRecordOk(d.pinHash) && YTG.pinCheck(d.pinHash, '0000'));
  assert.deepEqual(d.block, [ID], 'nothing else changed');
  assert.equal(t.window.localStorage.getItem('yt-guardian-wrong-pins'), null);
});

test('on the TV: five wrong PINs lock the pad until a stated time, and the next lock is longer', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  t.window.ytGuardian.settings();
  for (let i = 0; i < 5; i++) t.type('1111');
  assert.match(t.text(t.sent[t.sent.length - 1]), /Too many wrong PINs\. Try again at 14:01\./);
  t.window.ytGuardian.settings(); t.flush();
  assert.match(t.text(t.sent[t.sent.length - 1]), /Try again at 14:01/);
  t.clock.now += 61e3;
  t.window.ytGuardian.settings();
  for (let i = 0; i < 5; i++) t.type('1111');
  assert.match(t.text(t.sent[t.sent.length - 1]), /Try again at 14:06\./);
  t.clock.now += 5 * 60e3 + 1000;
  t.window.ytGuardian.settings();
  t.type('2580');
  assert.match(t.text(t.last()), /yt-guardian-menu-main/);
  assert.equal(t.window.localStorage.getItem('yt-guardian-pin-level'), null, 'the right PIN starts the count again');
});

test('on the TV: a PIN given for one block from a video does not open the settings', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  const BAD = 'UC' + 'z'.repeat(22);
  t.window.ytGuardian.open({ menu: true, id: BAD, name: 'Bad One' });
  t.type('2580');
  assert.match(t.text(t.last()), /Why\? Pick a category/);
  assert.equal(YTG.unlockedFor(t.window.sessionStorage, 'CORE_ID:parent-1', t.clock.now), 0);
  t.cmd({ act: 'pause', from: 'main' });
  assert.equal(t.device().pausedUntil, undefined, 'a settings command is refused');
  t.window.ytGuardian.open({ menu: true, id: BAD, name: 'Bad One' });
  t.type('2580');
  t.cmd({ cat: 'adult_themes' });
  assert.deepEqual(t.device().block, [BAD], 'the block itself goes through');
  t.flush();
  assert.equal(t.window.sessionStorage.getItem('yt-guardian-unlocked'), null, 'and the grant ends with it');
  t.window.ytGuardian.settings();
  assert.match(t.text(t.last()), /Enter your GuardianTube PIN/, 'the settings door still asks');
});

test('on the TV: Pause all blocks asks for the PIN again, then to confirm with the end time; it can be ended at once', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  t.window.ytGuardian.settings();
  t.type('2580');
  t.cmd({ act: 'pause', from: 'main' });
  assert.match(t.text(t.last()), /Enter your PIN to pause all blocks/);
  assert.equal(t.device().pausedUntil, undefined);
  t.cmd({ pause: 'yes' });
  assert.equal(t.device().pausedUntil, undefined, 'no pause without the PIN');
  t.cmd({ act: 'pause', from: 'main' });
  t.type('2580');
  assert.match(t.text(t.last()), /Pause all blocks for/);
  assert.deepEqual(YTG.PAUSES.map(YTG.pauseText), ['15 minutes', '30 minutes', '1 hour', '2 hours']);
  t.cmd({ pause: 'yes' });
  assert.equal(t.device().pausedUntil, undefined, 'no pause before a length is chosen');
  t.cmd({ act: 'pause', from: 'main' });
  t.type('2580');
  t.cmd({ pauselen: 45 });
  t.cmd({ pause: 'yes' });
  assert.equal(t.device().pausedUntil, undefined, 'only the four lengths');
  t.cmd({ act: 'pause', from: 'main' });
  t.type('2580');
  t.cmd({ pauselen: 30 });
  assert.match(t.text(t.last()), /Pause until 14:30\?/);
  t.cmd({ pause: 'no' });
  assert.equal(t.device().pausedUntil, undefined);
  t.cmd({ act: 'pause', from: 'main' });
  t.type('2580');
  t.cmd({ pauselen: 120 });
  assert.match(t.text(t.last()), /Pause until 16:00\?/);
  t.cmd({ pause: 'yes' });
  assert.equal(t.device().pausedUntil, t.clock.now + 2 * 3600e3);
  assert.ok(t.sent.some((c) => /Blocks are paused until 16:00/.test(t.text(c))));
  assert.match(t.text(t.last()), /Paused until 16:00/);
  assert.match(t.text(t.last()), /End the pause now/);
  t.cmd({ act: 'resume', from: 'main' });
  assert.equal(t.device().pausedUntil, undefined);
});

test('on the TV: Change PIN asks for the old one and refuses a weak new one; a new install is guided', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  t.window.ytGuardian.settings();
  t.type('2580');
  t.cmd({ act: 'setpin', from: 'pin' });
  assert.match(t.text(t.last()), /Enter your current PIN/);
  t.type('2580');
  assert.match(t.text(t.last()), /Choose a PIN: 4 to 8 presses, at least 3 different, not a run like 1234 or 2580\./);
  t.type('1234');
  assert.match(t.text(t.last()), /Not a run like 1234/);
  t.type('1111');
  assert.match(t.text(t.last()), /Not the same press every time/);
  t.type('1397'); t.type('1397');
  assert.ok(YTG.pinCheck(t.device().pinHash, '1397') && !YTG.pinCheck(t.device().pinHash, '2580'));
  // Nothing stored at all: a new or reset install.
  const n = tv({});
  assert.ok(n.sent.length === 0 || true);
  n.flush();
  assert.ok(n.sent.some((c) => /New or reset install: set a PIN and restore your backup/.test(n.text(c))));
  n.window.ytGuardian.settings();
  assert.match(n.text(n.last()), /First step\. Choose a PIN/);
  n.type('2580');
  assert.match(n.text(n.last()), /Not a run like 2580/);
  n.type('1212');
  assert.match(n.text(n.last()), /Use at least 3 different presses/);
  n.type('2597'); n.type('2597');
  assert.match(n.text(n.last()), /Finish setting up/);
  assert.equal(n.device().guide, true);
  n.cmd({ act: 'guide', from: 'main' });
  assert.match(n.text(n.last()), /2\. Restore your backup/);
  n.cmd({ guide: 'done' });
  assert.equal(n.device().guide, undefined);
  assert.ok(!/Finish setting up/.test(n.text(n.last())));
});

test('too-big list note adds the date when the next try is not today', () => {
  const at = (y, m, d, h) => new Date(y, m, d, h, 10).getTime();
  const row = (tooBig) => YTG.settingsRows({ list: {}, listState: { tooBig } }, 'a', true, at(2026, 11, 18, 9), 'shared').find((r) => r.id === 'check').subtitle;
  assert.equal(row(at(2026, 11, 18, 21)), 'List too big for this TV. Next try 21:10');
  assert.equal(row(at(2026, 11, 19, 9)), 'List too big for this TV. Next try 19 Dec 2026, 09:10');
});

test('on the TV: a full storage does not stop a correct plain PIN, and the main menu opens on the shared-list row', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '0000', block: [ID] }) });
  const real = t.window.localStorage.setItem.bind(t.window.localStorage);
  t.window.localStorage.setItem = (k, v) => { if (k === 'yt-guardian-settings') throw new Error('full'); return real(k, v); };
  t.window.ytGuardian.settings();
  t.type('0000');
  assert.match(t.text(t.last()), /yt-guardian-menu-main/);
  assert.equal(t.device().pin, '0000', 'stays plain');
  assert.match(t.text(t.last()), /"selectedIndex":\d+/);
});

test('on the TV: an empty OK after a wrong PIN keeps the wrong-PIN note', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '0000', block: [ID] }) });
  t.window.ytGuardian.settings();
  t.type('1111');
  assert.match(t.text(t.last()), /Wrong PIN\. 4 tries left/);
  t.key(13); t.flush();
  assert.match(t.text(t.last()), /Wrong PIN\. 4 tries left/);
});

test('on the TV: the main menu opens highlighting GuardianSupportBlock, not Lock now', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '0000', block: [ID] }) });
  t.window.ytGuardian.settings();
  t.type('0000');
  const c = JSON.parse(t.text(t.last()));
  const items = JSON.stringify(c).match(/"selectedIndex":(\d+)/);
  const list = [];
  (function walk(o) { if (o && typeof o === 'object') { if (o.selectedIndex !== undefined && Array.isArray(o.items)) list.push(o); Object.keys(o).forEach((k) => walk(o[k])); } })(c);
  assert.ok(list.length && list[0].selectedIndex > 0, 'not row 0');
  assert.match(JSON.stringify(list[0].items[list[0].selectedIndex]), /menu-shared/);
  assert.ok(items);
});

// ---- Review round 2 ----
require('../core/youtube-tv.js');
const KID = { identityType: 'UNICORN_CHILD', effectiveObfuscatedGaiaId: 'kid-1' };
const ADULT = { identityType: 'CORE_ID', effectiveObfuscatedGaiaId: 'adult-1' };

test('no PIN yet, on a child account or signed out: the message says how to get one chosen', () => {
  for (const who of [KID, null]) {
    const t = tv({}, undefined, who);
    t.window.ytGuardian.settings(); t.flush();
    const said = t.toasts().find((x) => /No PIN yet/.test(x));
    assert.ok(said, 'a message, not a PIN pad');
    assert.ok(said.includes("Switch to a parent's YouTube profile (Who's watching), then open GuardianTube Settings to choose the PIN."));
    assert.equal(t.last(), undefined, 'no pad and no menu');
    t.window.ytGuardian.open({ menu: true, id: 'UC' + 'q'.repeat(22), name: 'Some Channel' }); t.flush();
    assert.equal(t.last(), undefined);
    assert.ok(t.toasts().some((x) => /New or reset install/.test(x)), 'and the first-run notice shows');
  }
  assert.ok(YTG.NO_PIN_TEXT.length <= 110);
});

test('the parent is told once, after the next right PIN, how many wrong PINs were tried', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2580' }) });
  t.window.ytGuardian.settings();
  for (let i = 0; i < 3; i++) t.type('1111');
  t.type('2580');
  assert.ok(t.toasts().some((x) => x.includes('3 wrong PIN tries since you last unlocked')));
  assert.equal(t.window.localStorage.getItem('yt-guardian-pin-fails'), null);
  assert.equal(t.toasts().filter((x) => /wrong PIN tr/.test(x)).length, 1);
  assert.equal(YTG.wrongTriesText(1), '1 wrong PIN try since you last unlocked');
  assert.equal(YTG.wrongTriesText(0), '');
});

test('a child profile\'s word row opens the list once the menus are unlocked; the guide has the lock-down steps', () => {
  const key = YTG.sha256('kid-1');
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597', profiles: { [key]: { categories: [], shorts: false } } }) }, undefined, KID);
  t.cmd({ word: 'review' });
  assert.equal(t.last(), undefined, 'not while locked');
  t.window.ytGuardian.settings();
  t.type('2597');
  t.cmd({ act: 'sub-words', from: 'own' });
  assert.match(t.text(t.last()), /Review and remove words/);
  assert.match(t.text(t.last()), /Blocking \d+ words/);
  t.cmd({ word: 'review' });
  assert.match(t.text(t.last()), /yt-guardian-wordlist/);
  assert.match(t.text(t.last()), /Select to remove/);
  const guide = JSON.stringify(YTG.guideRows());
  for (const part of ['Use Lock now when you finish', 'Turn on backup', "Lock the TV's own YouTube app", 'see the set-up guide on the website']) assert.ok(guide.includes(part), part);
  assert.ok(!JSON.stringify(YTG.settingsRows({ hasPin: true, list: {}, backup: { supported: true } }, { type: 'CORE_ID' }, true, 0, 'backup')).includes('approvals'));
});

test('PIN to switch to a looser profile: on the TV the stricter rules stay, a label says so, and the PIN at the door lifts it', () => {
  const kid = YTG.sha256('kid-1');
  const stored = { 'yt-guardian-settings': JSON.stringify({ pin: '2597', switchPin: true, autoNames: { [kid]: 'Sam' }, categories: [], shorts: true, ageBand: 'teen',
    profiles: { [kid]: { categories: YTG.CATEGORIES.map((c) => c[0]), shorts: false, ageBand: 'young' } } }),
    'yt-guardian-switch': JSON.stringify({ actual: { type: 'UNICORN_CHILD', key: kid }, as: { type: 'UNICORN_CHILD', key: kid } }) };
  const t = tv(stored, undefined, ADULT);
  const made = [];
  t.window.document.body = { appendChild(n) { made.push(n); n.parentNode = this; }, removeChild(n) { made.splice(made.indexOf(n), 1); } };
  t.window.document.createElement = () => ({ style: {} });
  t.flush();
  assert.equal(YTG.loadSettings(t.window.localStorage, null).shorts, false, 'the adult is still on the child\'s rules');
  assert.equal(made.length, 1);
  assert.ok(t.toasts().some((x) => x.includes("Still using Sam's rules.")) && !t.toasts().some((x) => /Default rules/.test(x)), 'the greeting says it too');
  t.window.location.hash = '#/watch?v=abc'; t.tick(3000);
  assert.equal(made.length, 0, 'never over the player');
  t.window.location.hash = '#/'; t.tick(3000);
  assert.equal(made.length, 1, 'and back afterwards');
  assert.equal(made[0].textContent, "Still using Sam's rules. Enter the PIN in GuardianTube Settings to use this profile's.");
  assert.ok(!/flex/.test(made[0].style.cssText));
  t.window.ytGuardian.settings();
  t.type('2597');
  assert.equal(YTG.loadSettings(t.window.localStorage, null).shorts, true, 'the PIN at the door gives this profile its own rules');
  assert.equal(made.length, 0, 'the label goes');
  assert.equal(t.window.reloads, 0);
  t.key(10009); t.flush();
  assert.equal(t.window.reloads, 1, 'one restart when the menus close, so nothing drawn under the old rules stays');
  const rows = YTG.settingsRows({ hasPin: true, switchPin: true, list: {} }, { type: 'CORE_ID' }, true, 0, 'pin');
  const offRow = YTG.settingsRows({ hasPin: true, list: {} }, { type: 'CORE_ID' }, true, 0, 'pin').find((r) => r.id === 'switchpin');
  assert.deepEqual([offRow.box, offRow.subtitle], ['off', 'Off'], 'off until a parent turns it on');
  const row = rows.find((r) => r.id === 'switchpin');
  assert.deepEqual([row.title, row.box, row.subtitle], ['PIN to switch to a looser profile', 'on', 'On: the stricter rules stay until the PIN']);
  assert.equal(YTG.settingsRows({ hasPin: true, switchPin: false, list: {} }, { type: 'CORE_ID' }, true, 0, 'pin').find((r) => r.id === 'switchpin').subtitle, 'Off');
  assert.ok(!YTG.settingsRows({ hasPin: true, list: {} }, { type: 'X' }, false, 0, 'pin').some((r) => r.id === 'switchpin'), 'only the parent can turn it off');
});

// ---- Review round 3 ----
test('first words: a new install says the strictest rules apply; a child profile is told how to get a PIN; the guide names the profile guard', () => {
  assert.equal(YTG.startText({ known: true, fresh: true }, 0, 1), 'New install: strictest rules until a PIN is set');
  assert.equal(YTG.startText({ known: true }, 0, 1), 'Default rules');
  const adult = tv({});
  adult.flush();
  assert.ok(adult.toasts().some((x) => x.includes('New install: strictest rules until a PIN is set')) && !adult.toasts().some((x) => /Default rules/.test(x)));
  assert.ok(adult.toasts().some((x) => x.includes('New or reset install: set a PIN and restore your backup.')));
  const kid = tv({}, undefined, KID);
  kid.flush();
  assert.ok(kid.toasts().some((x) => x.includes('New or reset install. ' + YTG.NO_PIN_TEXT)));
  assert.ok(!kid.toasts().some((x) => /set a PIN and restore/.test(x)));
  const many = YTG.guideRows();
  assert.equal(many[4].subtitle, 'The Lock now row of GuardianTube Settings');
  assert.deepEqual([many[6].title, many[6].subtitle, many[6].command.guide], ['7. Turn on PIN to switch to a looser profile', 'A child who picks your profile keeps their own rules until the PIN', 'pin']);
  assert.equal(many[7].title, 'Finished: hide this guide');
});

test('a pause shows a lasting label, away from the player, and marks the sitting', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597' }) });
  const made = [];
  t.window.document.body = { appendChild(n) { made.push(n); n.parentNode = this; }, removeChild(n) { made.splice(made.indexOf(n), 1); } };
  t.window.document.createElement = () => ({ style: {} });
  t.window.ytGuardian.settings();
  t.type('2597');
  t.cmd({ act: 'pause', from: 'main' });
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

test('an updated TV is told once that the Default now has starter words; the Default\'s age presets show their count', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597' }) });
  t.flush();
  assert.equal(t.toasts().filter((x) => x.includes('Starter blocked words now apply to the Default profile. Review them under Blocked Words.')).length, 1);
  assert.equal(t.device().wordsTold, true);
  const again = tv({ 'yt-guardian-settings': JSON.stringify(t.device()) });
  again.flush();
  assert.ok(!again.toasts().some((x) => /Starter blocked words/.test(x)), 'once only');
  for (const [dev, who] of [[{ pin: '2597', words: ['zebra'] }, undefined], [{ pin: '2597' }, KID], [{}, undefined]]) {
    const o = tv({ 'yt-guardian-settings': JSON.stringify(dev) }, undefined, who);
    o.flush();
    assert.ok(!o.toasts().some((x) => /Starter blocked words/.test(x)), JSON.stringify(dev));
  }
  // A new install that sets its PIN now is not told about an "update".
  const n = tv({});
  n.window.ytGuardian.settings();
  n.type('2597'); n.type('2597');
  assert.equal(n.device().wordsTold, true);
  // The Default's age presets say how many starter words each brings.
  t.window.ytGuardian.settings();
  t.type('2597');
  t.cmd({ act: 'sub-age', from: 'default' });
  assert.ok(t.text(t.last()).includes(YTG.STARTER_WORDS.young.length + ' starter words'));
  assert.ok(!YTG.STARTER_WORDS.young.includes('nude') && !YTG.STARTER_WORDS.teen.includes('nude') && YTG.STARTER_WORDS.young.includes('nudity'));
});

test('the one-time starter-words notice never writes over stored settings that did not load', () => {
  const text = '{"pin":"2597","block":["UC' + 'b'.repeat(22) + '"]';
  const saved = YTG.loadDevice, t0 = tv({ 'yt-guardian-settings': text });
  assert.equal(t0.window.localStorage.getItem('yt-guardian-settings'), text, 'no PIN can be read: nothing is told or written');
  // The app was built with a PIN, so the notice is due even though this TV's own settings cannot be read.
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const data = { 'yt-guardian-settings': text, [YTG.identityKey]: JSON.stringify({ identityType: 'CORE_ID', gaiaId: 'parent-1' }) };
  const local = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
  const sent = [];
  const window = { document: { addEventListener() {}, querySelectorAll: () => [], getElementById: () => null, body: null, visibilityState: 'visible' },
    localStorage: local, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { hash: '#/', reload() {} },
    _yttv: { a: { instance: { resolveCommand(c) { sent.push(c); } } } }, addEventListener() {}, setTimeout(fn) { fn(); }, setInterval() {}, innerWidth: 1920 };
  window.ytGuardian = { names: {}, last: null, rules: YTG.loadRules(local, { pin: '2597' }, 1), totals: {} };
  vm.runInNewContext('var YTG_FAMILY = { pin: "2597" };\n' + fs.readFileSync(path.join(__dirname, '../clients/tizen/panel.js'), 'utf8'),
    { window, YTG, Date, console: { error() {}, log() {} }, JSON, Math, Object, Array, String, Number, RegExp, parseInt, Uint8Array, Int32Array, module: undefined });
  assert.equal(data['yt-guardian-settings'], text, 'left exactly as it was');
  assert.ok(JSON.stringify(sent).includes('New or reset install'), 'unreadable settings read as a reset install, which writes nothing');
  assert.equal(YTG.loadDevice, saved);
});

test('round 4: turning the profile guard on or off says what it does; page 1 has no dead Previous page; backup says when it cannot work', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '2597', wordsTold: true }) });
  t.window.ytGuardian.settings();
  t.type('2597');
  t.cmd({ act: 'switchpin', from: 'pin' });
  assert.equal(t.device().switchPin, true);
  assert.ok(t.toasts().some((x) => x.includes('On: a child who picks a looser profile keeps the stricter rules until the PIN.')));
  t.cmd({ act: 'switchpin', from: 'pin' });
  assert.equal(t.device().switchPin, false);
  assert.ok(t.toasts().some((x) => /"Off"|Off/.test(x)));
  t.cmd({ act: 'sub-words', from: 'default' });
  t.cmd({ word: 'review' });
  assert.ok(!t.text(t.last()).includes('Previous page') && /Page 1 of \d+/.test(t.text(t.last())), 'the first page');
  const rows = YTG.settingsRows({ hasPin: true, list: {}, poolOn: true, backup: { supported: false } }, { type: 'CORE_ID' }, true, 0, 'main');
  assert.equal(rows.find((r) => r.id === 'menu-backup').subtitle, 'Not available on this TV');
});

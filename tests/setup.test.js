// SPDX-License-Identifier: GPL-3.0-only
// The first set-up on the TV (clients/tizen/setup.js), on a page made of just enough parts.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
require('../clients/tizen/brand.js');
const GT = require('../clients/tizen/panel.js');
require('../clients/tizen/setup.js');

const KEPT = 'yt-guardian-setup';
const who = (type, id) => JSON.stringify({ identityType: type, gaiaId: id });
const MUM = who('CORE_ID', 'mum'), ZOE = who('FULL_UNICORN', 'zoe');
const PIN = { 'yt-guardian-settings': JSON.stringify({ pin: '5168' }) };

function tv(stored, extra) {
  const mk = (init) => ({ data: { ...init }, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });
  const box = { getBoundingClientRect: () => ({ width: 100 }) };
  const page = { 'ytlr-guide-response': box }, sent = [], calls = [], keys = {}, every = [];
  let now = 1e12;
  const el = () => ({ style: {}, kids: [], textContent: '', appendChild(k) { k.parentNode = this; this.kids.push(k); }, removeChild(k) { this.kids = this.kids.filter((x) => x !== k); k.parentNode = null; } });
  const body = el();
  const document = { body, createElement: el, querySelector: (s) => page[s] || null, getElementById: (id) => (id === 'guardiantube-keypad' && page.pad) || null };
  class FakeDate extends Date { static now() { return now; } }
  const window = { document, localStorage: mk(stored), sessionStorage: mk({}), location: { hash: '#/' }, innerWidth: 1280,
    environment: { flags: { enable_direct_sign_in: true } }, guardianTube: { choosePin: () => calls.push('pin'), settings: () => calls.push('settings'), setupDone: (choose) => calls.push(choose ? 'settings' : 'done') },
    _yttv: { a: { instance: { resolveCommand(c) { sent.push(c); if (c.openPopupAction) page['ytlr-overlay-section-renderer'] = box; if ((c.signalAction || {}).signal === 'POPUP_BACK') delete page['ytlr-overlay-section-renderer']; } } } },
    addEventListener(t, fn) { keys[t] = fn; }, setTimeout: (fn) => fn(), setInterval: (fn) => every.push(fn), ...extra };
  vm.runInNewContext(fs.readFileSync(require.resolve('../clients/tizen/setup.js'), 'utf8'), { window, GT, Date: FakeDate, JSON, Math, String, Object });
  const wait = (s) => { for (let i = 0; i < s * 2; i++) { now += 500; every.forEach((fn) => fn()); } };
  const menus = () => sent.filter((c) => c.openPopupAction);
  const menu = () => { const m = menus().pop(); return m && page['ytlr-overlay-section-renderer'] ? m.openPopupAction.popup.overlaySectionRenderer.overlay.overlayTwoPanelRenderer.actionPanel.overlayPanelRenderer.header.overlayPanelHeaderRenderer.title.simpleText : null; };
  const all = (n) => [n.textContent].concat(...n.kids.map(all)).filter(Boolean);
  const over = (id) => { const at = body.kids.find((k) => k.id === id); return at ? all(at).join(' ') : null; };
  const line = () => over('guardiantube-setup');
  const be = (id) => window.localStorage.setItem(GT.identityKey, id);
  const code = (context) => { page['ytlr-url-sign-in-renderer'] = { ...box, querySelectorAll: () => [{ textContent: 'ABC-DEF-GHJK' }], __instance: { props: { data: { identityActionContext: context || {} } } } }; };
  const key = (k) => { let ours = false; keys.keydown({ keyCode: k, preventDefault() { ours = true; }, stopImmediatePropagation() {} }); return ours; };
  return { GT, window, page, box, sent, calls, wait, menu, menus, line, be, code, key, every, step: (a) => window.guardianTube.setupStep(a), kept: () => window.localStorage.getItem(KEPT) };
}

test('a new TV: parent, PIN, child, all set', () => {
  const t = tv({});
  t.code(); t.wait(1);
  assert.match(t.line(), /^First-time set-up 1\. Sign in 2\. Choose a PIN 3\. Add a child Parent, sign in first/);
  assert.equal(t.window.guardianTube.settingUp(), true);
  // The page with the code has closed: the set-up says that it goes on, and does so as soon as the profile is there.
  delete t.page['ytlr-url-sign-in-renderer']; t.wait(2);
  assert.match(t.line(), /One moment/);
  t.be(MUM); t.wait(2.5);
  assert.match(t.line(), /So that only you/);
  assert.equal(t.menu(), 'Choose your PIN');
  t.step('pin');
  assert.deepEqual(t.calls, ['pin']);
  t.window.localStorage.setItem('yt-guardian-settings', PIN['yt-guardian-settings']);
  t.wait(3);
  assert.equal(t.menu(), 'Add your child');
  t.step('pick');
  assert.equal(t.sent.pop().signalAction.signal, 'CONFIRM_ACCOUNT_STATUS');
  t.page['ytlr-account-selector'] = { ...t.box, querySelector: () => ({ querySelector: () => ({ textContent: 'Zoe' }) }) };
  t.wait(1);
  assert.match(t.line(), /Choose your child's picture. Not there\? Choose "Add account"/);
  t.key(13); t.code({ isFamilyGroupSignedOutConversion: true }); t.wait(1);
  assert.match(t.line(), /Now Zoe's turn\. Choose "Sign in with your remote"/);
  // OK on the page with the code is not a choice in the page behind it.
  t.page['ytlr-account-selector'].querySelector = () => null;
  t.key(13); t.wait(1);
  assert.match(t.line(), /Now Zoe's turn\. Choose "Sign in with your remote"/);
  delete t.page['ytlr-url-sign-in-renderer']; delete t.page['ytlr-account-selector'];
  t.be(ZOE); t.wait(10);
  assert.equal(t.menu(), 'Zoe is signed in');
  t.step('end'); t.wait(3);
  assert.equal(t.menu(), 'All set');
  t.step('done'); t.wait(30);
  assert.deepEqual([t.menu(), t.kept(), t.menus().length], [null, 'done', 4]);
});

test('a TV that is set up already, and the phone version, never see it', () => {
  const t = tv({ ...PIN, [GT.identityKey]: MUM });
  t.code(); t.wait(5); delete t.page['ytlr-url-sign-in-renderer']; t.wait(30);
  assert.deepEqual([t.line(), t.sent.length, t.kept(), t.window.guardianTube.settingUp()], [null, 0, 'done', false]);
  // Nor after its settings are gone: "done" stays done.
  t.window.localStorage.removeItem('yt-guardian-settings'); t.wait(30);
  assert.equal(t.sent.length, 0);
  assert.equal(tv({}, { GuardianTubeTouch: {} }).every.length, 0);
});

test('a child that came first is asked to fetch the parent, and never gets the PIN step', () => {
  const t = tv({ [KEPT]: 'start', [GT.identityKey]: ZOE });
  t.wait(5);
  assert.equal(t.menu(), 'Parent, it is your turn');
  t.step('later'); t.wait(60);
  assert.deepEqual([t.menu(), t.menus().length, t.kept()], [null, 1, 'wait']);
  // Not again on the next start; a parent who comes later still gets the PIN step, and the child is there already.
  const again = tv({ [KEPT]: 'wait', [GT.identityKey]: ZOE }); again.wait(20);
  assert.equal(again.menus().length, 0);
  again.be(MUM); again.wait(5);
  assert.equal(again.menu(), 'Choose your PIN');
  again.window.localStorage.setItem('yt-guardian-settings', PIN['yt-guardian-settings']); again.wait(5);
  assert.equal(again.menu(), 'All set');
});

test('Back: out of "Who\'s watching", not now on a step, and the end after a child', () => {
  const t = tv({ ...PIN, [KEPT]: 'start', [GT.identityKey]: MUM });
  t.wait(5);
  assert.equal(t.menu(), 'Add your child');
  t.step('pick');
  t.page['ytlr-account-selector'] = { ...t.box, querySelector: () => null }; t.wait(1);
  assert.equal(t.key(10009), true);
  assert.equal(t.sent.pop().signalAction.signal, 'HISTORY_BACK');
  t.code(); t.wait(1);
  assert.equal(t.key(10009), false, 'on the code page Back is YouTube\'s');
  delete t.page['ytlr-url-sign-in-renderer']; t.wait(1); delete t.page['ytlr-account-selector']; t.wait(12);
  assert.equal(t.menu(), 'Your child is not added yet');
  assert.equal(t.key(10009), false);
  delete t.page['ytlr-overlay-section-renderer']; t.wait(5);
  assert.equal(t.menu(), 'All set', 'the same as Skip and finish');
  const c = tv({ ...PIN, [KEPT]: 'family|x', [GT.identityKey]: ZOE });
  c.wait(5); assert.equal(c.menu(), 'Your child is signed in');
  c.key(10009); assert.equal(c.kept(), 'done');
});

test('nothing over a video, the number pad or another menu; a step that keeps vanishing gives up', () => {
  const t = tv({ [KEPT]: 'start', [GT.identityKey]: MUM });
  t.window.location.hash = '#/watch?v=1'; t.wait(10); assert.equal(t.menu(), null);
  t.window.location.hash = '#/'; t.page.pad = t.box; t.wait(10); assert.equal(t.menu(), null);
  delete t.page.pad; t.page['ytlr-overlay-section-renderer'] = t.box; t.wait(10); assert.equal(t.menus().length, 0);
  for (let i = 0; i < 40; i++) { delete t.page['ytlr-overlay-section-renderer']; t.wait(3); }
  assert.equal(t.menus().length, 3);
});

test('no family list: the plainer "Who\'s watching" is asked for once', () => {
  const t = tv({ ...PIN, [KEPT]: 'start', [GT.identityKey]: MUM });
  t.wait(5); t.step('pick'); t.wait(12);
  assert.equal(t.sent.filter((c) => c.startAccountSelectorCommand).length, 1);
});

test('a TV in use without a PIN is not a new one', () => {
  const t = tv({ [GT.identityKey]: MUM }); t.wait(30);
  assert.deepEqual([t.menus().length, t.kept()], [0, 'done']);
});

test('"Not now" and Back at the PIN step are for good', () => {
  for (const leave of [(t) => t.step('later'), (t) => t.key(10009)]) {
    const t = tv({ [KEPT]: 'start', [GT.identityKey]: MUM }); t.wait(5); leave(t); t.wait(30);
    assert.deepEqual([t.menus().length, t.kept()], [1, 'done']);
  }
});

test('the ten minutes after choosing the PIN never reach the child', () => {
  const open = (t) => t.window.sessionStorage.setItem('yt-guardian-unlocked', 'x');
  const shut = (t) => t.window.sessionStorage.getItem('yt-guardian-unlocked') === null;
  const at = () => { const t = tv({ ...PIN, [KEPT]: 'start', [GT.identityKey]: MUM }); open(t); t.wait(5); assert.equal(t.menu(), 'Add your child'); return t; };
  assert.ok(shut(at()), 'step 3 is up');
  for (const act of ['pick', 'end', 'later', 'done']) { const t = at(); open(t); t.step(act); assert.ok(shut(t), act); }
  const t = at(); open(t); t.key(10009); assert.ok(shut(t), 'Back');
  const c = at(); open(c); c.window.location.hash = '#/watch?v=1'; c.be(ZOE); c.wait(1);
  assert.ok(shut(c), 'a child who is watching already');
  // A PIN given later is not taken back.
  open(c); c.wait(3); assert.ok(!shut(c));
});

test('"PIN to open a parent profile" comes before a step; Back in YouTube\'s own "Who\'s watching" is YouTube\'s', () => {
  const t = tv({ 'yt-guardian-settings': JSON.stringify({ pin: '5168', parentPin: true }), [KEPT]: 'start', [GT.identityKey]: MUM });
  t.wait(20); assert.equal(t.menus().length, 0);
  t.page['ytlr-account-selector'] = { ...t.box, querySelector: () => null }; t.wait(1);
  assert.equal(t.key(10009), false);
  delete t.page['ytlr-account-selector'];
  t.window.sessionStorage.setItem('yt-guardian-parent-open', '1'); t.wait(5);
  assert.equal(t.menu(), 'Add your child');
});

test('Back on the last menu ends the set-up like its button', () => {
  const t = tv({ ...PIN, [GT.identityKey]: MUM, [KEPT]: 'end' });
  t.wait(20);
  assert.equal(t.menu(), 'All set');
  t.key(10009);
  assert.deepEqual([t.kept(), t.calls], ['done', ['done']]);
});

test('while YouTube starts again after a sign-in the set-up says that it goes on, but not for ever', () => {
  const t = tv({ [KEPT]: 'start', [GT.identityKey]: MUM });
  delete t.page['ytlr-guide-response'];
  t.wait(12); assert.match(t.line(), /2\. Choose a PIN.*One moment/); assert.equal(t.menu(), null);
  t.wait(25); assert.equal(t.line(), null);
});

test('the line never sends the parent to the account of the child before the PIN is chosen', () => {
  for (const on of ['code', 'who', 'wait', 'menu']) {
    assert.doesNotMatch(GT.setupLine('pin', on).text, /child/, on);
    assert.equal(GT.setupLine('pin', on).step, 2);
  }
  assert.doesNotMatch(GT.setupLine('end', 'who').text + GT.setupLine('end', 'code').text, /child/);
  // Back on the page with the code: nothing is coming, so nothing says so.
  const t = tv({});
  t.code(); t.wait(3); t.key(10009); delete t.page['ytlr-url-sign-in-renderer']; t.wait(2);
  assert.equal(t.line(), null);
});

test('a child who is not signed in: the line leads to "Sign in with your remote", where YouTube has it', () => {
  const family = { isFamilyGroupSignedOutConversion: true };
  const at = (extra, context) => {
    const t = tv({ ...PIN, [KEPT]: 'family|' + GT.identity(MUM).key, [GT.identityKey]: MUM }, extra);
    t.window.sessionStorage.setItem('yt-guardian-setup-name', 'Zoe');
    t.seen = (name, mail) => t.GT.accountSeen({ accountName: { simpleText: name }, accountByline: { simpleText: mail } });
    t.code(context); return t;
  };
  let t = at({}, family); t.wait(1);
  assert.match(t.line(), /Now Zoe's turn\. Choose "Sign in with your remote" and type Zoe's email address\./);
  t.seen('Zoe', 'zoe@example.com'); t.wait(1);
  assert.match(t.line(), /and type zoe@example\.com\./);
  t.seen('Zoe', 'other@example.com'); t.wait(1);
  assert.match(t.line(), /type Zoe's email/, 'two of that name: neither address');
  t = at({}, {}); t.wait(1);
  assert.match(t.line(), /your child's turn\. Choose "Sign in with your remote"/);
  t = at({ environment: undefined }, family); t.wait(1);
  assert.match(t.line(), /On your phone, use Zoe's account, not yours/);
  t = tv({}); t.code({}); t.wait(1);
  assert.doesNotMatch(t.line(), /remote/, 'the parent signs in with the phone');
});
test('the next menu waits for the key to come up after a press, but not after a sign-in', () => {
  const family = { ...PIN, [KEPT]: 'family|' + GT.identity(MUM).key, [GT.identityKey]: MUM };
  for (const leave of [(t) => t.step('end'), (t) => { t.key(10009); delete t.page['ytlr-overlay-section-renderer']; }]) {
    const t = tv(family); t.wait(1); assert.equal(t.menu(), 'Add your child');
    leave(t); t.wait(1); assert.equal(t.menu(), null);
    t.wait(1); assert.equal(t.menu(), 'All set');
  }
  const t = tv({}); t.code(); t.wait(1);
  delete t.page['ytlr-url-sign-in-renderer']; t.be(MUM); t.wait(0.5);
  assert.equal(t.menu(), 'Choose your PIN');
});

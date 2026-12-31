// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const GT = require('../clients/tizen/panel.js');

new Function('GT', 'window', fs.readFileSync(require.resolve('../clients/tizen/shortsmenu.js'), 'utf8'))(GT, {});
const menu = GT.shortsMenu;
const store = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } });
const guide = (...icons) => ({ items: [{ guideSectionRenderer: { items: icons.map((i) => ({ guideEntryRenderer: { icon: { iconType: i } } })) } }] });
const BASE = ['SEARCH', 'WHAT_TO_WATCH', 'SUBSCRIPTIONS', 'BOOKMARK', 'GAMING'];
const page = (...titles) => ({ querySelectorAll: () => titles.map((t) => ({ textContent: t })) });

test('Shorts menu entry: read from the response and from the page', () => {
  assert.strictEqual(menu.sent(guide(...BASE, 'YOUTUBE_SHORTS_FILL_24')), true);
  assert.strictEqual(menu.sent(guide(...BASE)), false);
  assert.strictEqual(menu.sent({ contents: {} }), null);
  assert.strictEqual(menu.shown(page('a', 'b', 'c', 'd', 'e', 'f', 'g', 'Shorts')), true);
  assert.strictEqual(menu.shown(page('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h')), false);
  assert.strictEqual(menu.shown(page('Home')), null);
});

test('Shorts menu entry: locks a child only when another profile had it', () => {
  const s = store();
  menu.note(s, 'sammy', 'shown', false);
  assert.strictEqual(menu.locked(s, 'sammy'), false);
  menu.note(s, 'dad', 'sent', true);
  assert.strictEqual(menu.locked(s, 'sammy'), false);
  menu.note(s, 'dad', 'shown', true);
  assert.strictEqual(menu.locked(s, 'sammy'), true);
  assert.strictEqual(menu.locked(s, null), false);
  menu.note(s, 'sammy', 'shown', true);
  assert.strictEqual(menu.locked(s, 'sammy'), false);
});

test('a locked child row has a padlock and no tickbox', () => {
  const rows = GT.settingsRows({ own: {}, defaults: {}, shortsLocked: true }, { type: 'FULL_UNICORN', key: 'sammy' }, false, 0, 'own');
  assert.ok(rows.some((r) => r.title === GT.strike('Enable Shorts') && r.icon === 'LOCK' && r.id === 'parentonly' && !r.box));
  assert.ok(!rows.some((r) => r.id === 'shorts'));
});

test('a child whose menu was sent with Shorts is never locked by a weak page reading', () => {
  const s = store();
  menu.note(s, 'dad', 'sent', true);
  menu.note(s, 'dad', 'shown', true);
  menu.note(s, 'alex', 'sent', true);
  menu.note(s, 'alex', 'shown', false);
  assert.strictEqual(menu.locked(s, 'alex'), false);
});

test('a "no" sent but contradicted by the drawn menu does not lock', () => {
  const s = store();
  menu.note(s, 'dad', 'sent', true);
  menu.note(s, 'sammy', 'sent', false);
  assert.strictEqual(menu.locked(s, 'sammy'), true);
  menu.note(s, 'sammy', 'shown', true);
  assert.strictEqual(menu.locked(s, 'sammy'), false);
});

test('the page reading is saved only after two identical reads in a row', () => {
  const s = store();
  s.setItem(GT.identityKey, JSON.stringify({ data: { identityType: 'FULL_UNICORN', effectiveObfuscatedGaiaId: 'sammy' } }));
  let tick, titles = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const win = { localStorage: s, setInterval: (f) => { tick = f; },
    document: { querySelectorAll: () => titles.map((t) => ({ textContent: t })) } };
  new Function('GT', 'window', fs.readFileSync(require.resolve('../clients/tizen/shortsmenu.js'), 'utf8'))(GT, win);
  const key = GT.who(s).key;
  tick();
  assert.strictEqual(s.getItem('yt-guardian-shortsmenu'), null);
  tick();
  assert.strictEqual(JSON.parse(s.getItem('yt-guardian-shortsmenu'))[key].shown, false);
});

test('Shorts switched off: the entry leaves the menu, and the page without it says nothing about Family Link', () => {
  const sent = guide(...BASE, 'YOUTUBE_SHORTS_FILL_24');
  menu.cut(sent);
  assert.deepStrictEqual(sent.items[0].guideSectionRenderer.items.map((e) => e.guideEntryRenderer.icon.iconType), BASE);
  assert.strictEqual(menu.wasCut, true);
  menu.wasCut = false;
  const none = guide(...BASE), other = { contents: {} };
  menu.cut(none);
  menu.cut(other);
  assert.strictEqual(menu.wasCut, false);
});

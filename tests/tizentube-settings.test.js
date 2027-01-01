// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const GT = require('../clients/tizen/menu.js');

// As TizenTube's showModal() builds its settings menus.
const row = (item) => ({ compactLinkRenderer: { title: { simpleText: item }, serviceEndpoint: { commandExecutorCommand: { commands: [
  { setClientSettingEndpoint: { settingDatas: [{ clientSettingEnum: { item }, boolValue: true }] } }, { customAction: { action: 'OPTIONS_SHOW' } }] } } } });
const popup = (uniqueId, items, updateAction) => ({ openPopupAction: { uniqueId, updateAction, popup: { overlaySectionRenderer: { overlay: {
  overlayTwoPanelRenderer: { actionPanel: { overlayPanelRenderer: { content: { overlayPanelItemListRenderer: { items } } } } } } } } } });
const start = () => {
  const passed = [], opened = [], holder = { a: { instance: { resolveCommand: (c) => { passed.push(c); return 'passed'; } } } };
  GT.handleCommands(holder, (o) => opened.push(o));
  return { passed, opened, go: (c) => holder.a.instance.resolveCommand(c) };
};

test("TizenTube's settings wait for the PIN, whichever way they are opened", () => {
  for (const id of ['tt-settings', 'tt-settings-options', 'tt-sidebar-settings', 'tt-speed-settings-increments', 'tt-something-new']) {
    const t = start(), menu = popup(id, [row('enableAdBlock')]);
    assert.equal(t.go(menu), true);
    assert.deepEqual([t.passed.length, t.opened.length], [0, 1], id);
    t.opened[0].tizentube();
    assert.deepEqual(t.passed, [menu], id);
  }
});

test('its menus for the video and other popups need no PIN', () => {
  for (const c of [popup('tt-speed', []), popup('tt-share-modal', []), popup('guardiantube', []), popup(undefined, []), { watchEndpoint: {} }]) {
    const t = start();
    assert.equal(t.go(c), 'passed');
    assert.equal(t.opened.length, 0);
  }
});

test('one Shorts switch: its row leads to GuardianTube Settings and the rows keep their places', () => {
  const t = start(), items = [row('enableLongPress'), row('enableShorts'), row('enablePreviews')];
  t.go(popup('tt-settings-options', items, true));
  assert.equal(t.opened[0].again, true, 'a redraw is told apart');
  assert.deepEqual(items[1].compactLinkRenderer.serviceEndpoint.commandExecutorCommand.commands, [{ guardianCommand: { shorts: true } }]);
  assert.equal(JSON.stringify(items).includes('"item":"enableShorts"'), false);
  assert.deepEqual([items[0], items[2]], [row('enableLongPress'), row('enablePreviews')]);
});

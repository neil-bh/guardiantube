// SPDX-License-Identifier: GPL-3.0-only
// Visible ways into the parent panel: an entry in a video's hold-OK menu and a button in the player.
// Both only open the PIN panel; neither changes anything by itself. ES5.
var YTG = typeof YTG === 'object' ? YTG : require('../../core/youtube-tv.js');

(function () {
  var LABEL = 'GuardianTube';
  // The Settings-page entry's picture. YouTube's own (and TizenTube's) entries use a fixed blue padlock image from
  // gstatic; ours is a 128 px teal shield with a check (made by tools/make-icon.py), sent inline (no network). TizenTube's own QR codes are inline
  // data images too, so the TV is known to draw them; this exact use is unproven (E1): if it shows blank, set ICON back to
  // 'https://www.gstatic.com/ytlr/img/parent_code.png'.
  var ICON = 'data:image/png;base64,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';

  function menuItems(tile) {
    var press = tile.onLongPressCommand ||
      (tile.rendererContext && tile.rendererContext.commandContext && tile.rendererContext.commandContext.onLongPress &&
        tile.rendererContext.commandContext.onLongPress.innertubeCommand);
    var menu = press && press.showMenuCommand && press.showMenuCommand.menu;
    return (menu && menu.menuRenderer && menu.menuRenderer.items) || null;
  }

  function addToTile(tile) {
    var items = menuItems(tile);
    var id = items && YTG.findChannelId(tile), name = items && YTG.tileName(tile);
    if ((!id && !name) || items.some(function (item) {
      var endpoint = item.menuNavigationItemRenderer && item.menuNavigationItemRenderer.navigationEndpoint;
      return endpoint && endpoint.guardianCommand;
    })) return;
    // A navigation entry: the TV does not show unknown "service" entries. The signal closes the menu if
    // our command handler is not installed.
    var blocked = typeof window === 'object' && window.ytGuardian && YTG.isBlocked && YTG.isBlocked(window.ytGuardian.rules, id, name);
    var who = name || 'this channel';
    items.push({ menuNavigationItemRenderer: { text: { runs: [{ text: (blocked ? 'Unblock ' : 'Block ') + who }] },
      icon: { iconType: 'EYE_OFF' }, trackingParams: null,
      navigationEndpoint: { clickTrackingParams: null, signalAction: { signal: 'POPUP_BACK' },
        guardianCommand: { menu: true, id: id, name: name, video: YTG.tileVideoId(tile) } } } });
    // Beside it, a way to block a word without going through the settings (asks for the PIN first).
    items.push({ menuNavigationItemRenderer: { text: { runs: [{ text: 'Block a word' }] },
      icon: { iconType: 'EYE_OFF' }, trackingParams: null,
      navigationEndpoint: { clickTrackingParams: null, signalAction: { signal: 'POPUP_BACK' },
        guardianCommand: { menu: true, word: true } } } });
  }

  function addToPlayer(response) {
    var controls = response.transportControls && response.transportControls.transportControlsRenderer;
    if (!controls) return;
    var actions = controls.promotedActions || (controls.promotedActions = []);
    if (actions.some(function (a) { return a.type === 'TRANSPORT_CONTROLS_BUTTON_TYPE_GUARDIAN'; })) return;
    actions.push({ type: 'TRANSPORT_CONTROLS_BUTTON_TYPE_GUARDIAN', button: { buttonRenderer: { isDisabled: false,
      text: { runs: [{ text: LABEL }] }, icon: { iconType: 'LOCK' }, trackingParams: null,
      command: { clickTrackingParams: null, guardianCommand: { player: true } } } } });
  }

  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node.tileRenderer) addToTile(node.tileRenderer);
    if (node.lockupViewModel) addToTile(node.lockupViewModel);
    for (var key in node) walk(node[key]);
  }

  // "GuardianTube Settings" under TizenTube's entry on the Settings page. TizenTube puts its own group first,
  // so ours goes right after it.
  function addToSettings(response) {
    var items = response.items, title = response.title && response.title.runs;
    if (!Array.isArray(items) || !title || !items.some(function (i) { return i && i.settingCategoryCollectionRenderer; })) return;
    if (items.some(function (i) { return i && i.settingCategoryCollectionRenderer && i.settingCategoryCollectionRenderer.categoryId === 'guardian_category'; })) return;
    var version = typeof YTG_VERSION === 'string' ? YTG_VERSION : '';
    var entry = { settingCategoryCollectionRenderer: { categoryId: 'guardian_category', focused: false, trackingParams: 'null', items: [
      { settingActionRenderer: { title: { runs: [{ text: LABEL + ' Settings' }] },
        serviceEndpoint: { clickTrackingParams: null, guardianCommand: { settings: true } },
        summary: { runs: [{ text: 'Version ' + version }] }, trackingParams: 'null',
        actionLabel: { runs: [{ text: LABEL + ' Settings' }] }, itemId: 'guardian_open_action',
        thumbnail: { thumbnails: [{ url: ICON }] } } }] } };
    var at = 0;
    items.forEach(function (i, n) {
      if (i && i.settingCategoryCollectionRenderer && i.settingCategoryCollectionRenderer.categoryId === 'tizentube_category') at = n + 1;
    });
    items.splice(at, 0, entry);
  }

  YTG.addEntries = function (response) {
    if (!response || typeof response !== 'object') return;
    walk(response);
    addToPlayer(response);
    addToSettings(response);
  };

  // Answers our own command; everything else goes on to YouTube (and TizenTube) unchanged.
  YTG.handleCommands = function (holder, open) {
    for (var key in holder || {}) {
      var instance = holder[key] && holder[key].instance;
      if (!instance || !instance.resolveCommand || instance.guardianCommands) continue;
      instance.guardianCommands = true;
      wrap(instance, open);
    }
  };

  function wrap(instance, open) {
    var next = instance.resolveCommand;
    instance.resolveCommand = function (command, extra) {
      var ours = command && (command.guardianCommand || (command.signalAction && command.signalAction.guardianCommand));
      if (!ours) return next.apply(this, arguments);
      // Close the menu the entry was chosen from, then show the panel.
      if (ours.menu) next.call(this, { signalAction: { signal: 'POPUP_BACK' } }, extra);
      open(ours);
      return true;
    };
  }
})();

if (typeof module === 'object') module.exports = YTG;

// SPDX-License-Identifier: GPL-3.0-only
// Visible ways into the parent panel: an entry in a video's hold-OK menu and a button in the player.
// Both only open the PIN panel; neither changes anything by itself. ES5.
var YTG = typeof YTG === 'object' ? YTG : require('../../core/youtube-tv.js');

(function () {
  var LABEL = 'GuardianTube';
  // The Settings-page entry's picture. YouTube's own (and TizenTube's) entries use a fixed blue padlock image from
  // gstatic; ours is a 128 px light-teal shield with a check, the website's mark (made by tools/make-icon.py), sent inline (no network). TizenTube's own QR codes are inline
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

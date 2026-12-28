// SPDX-License-Identifier: GPL-3.0-only
// Visible ways into the parent panel: an entry in a video's hold-OK menu and a button in the player.
// Both only open the PIN panel; neither changes anything by itself. ES5.
var GT = typeof GT === 'object' ? GT : require('../../core/youtube-tv.js');

(function () {
  var LABEL = 'GuardianTube';
  // The Settings-page entry's picture. YouTube's own (and TizenTube's) entries use a fixed blue padlock image from
  // gstatic; ours is the GuardianTube logo at 128 px (put here by tools/make-art), sent inline (no network). TizenTube's own QR codes are inline
  // data images too, so the TV is known to draw them; if it shows blank on a TV, set ICON back to
  // 'https://www.gstatic.com/ytlr/img/parent_code.png'.
  var ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAMAAAD04JH5AAABgFBMVEXiYGhlODtKtLTwuLsjX1pNQUK85eDRP0nyvsEAAAD1+vkOd2zUJjEJWVERl4cLZFvEHCjV6+cHSkMMbGIQh3rlMju6FiIqtqSy19K1Eh8mqJgSoY/d8OzraG+pysYrt6jk7ewqt6WNt7NsuK8quKXgLzgweHErt6VVmJFvqaIqtqTnlpsrt6Vno5wTjoDD2tdlmZQrmIsqtaRPi4XLUlztOEBFhH2VwrySycP3293H4d0thHvTWGHvnaE2i4JOt6ptw7gpa2XxpamPKjEA//8kvZ7cj5UnsJ6DrKiU0sryyMsAgIA2qqpWoZlDfXfXZW3ekZcyS0lVq6HWRE0zzJmgv73XMz3rdXskY1x+LjR+y8K1VFuhwL284t3tfILih40AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABNA8oCAAAAYHRSTlP//wP///////8A//////7///////7///n///r/////E/+L//9N//8u//+u/3H//v///dL//////////////////////wEK//j///8CCP////////8F///////////////SXzAzAAALF0lEQVR42sWbeWObRhrG3WO3G8iAEWyGYq/QFXRYtiTUWpKV+naT+Iibq+nd7/8tdi7mgAGB5MbvP41caZ4f77zHADNbTzazy8sNB9ja7OfhYBA+JkAHIus8GsCXTRiYZgCbHx4HoBtDy0Rmwbj7CAAhunzPJOYhJ9x+bgA0+5bJ7WD9SFgPoDvAsy/bBA66nw1A8r4wPA/hZwFA8sL7x45zvBlCVYBwKE/+nYFsXw6FYfiPAihXb5ozg9hM/MWCVb1QBaCryvccg5nTU2KhUjiWBrjpoMiX5M2WIdlcDcdB5+aBAfDUK5F/5xiKyU7ACKWDYaus7yey/LHPL32e/Mtn6eBiw8Ew6Fw+CEB3GKu+N5dc1DixrBP+ob5M9DECckM87G4KECJ1aClVZykm3wksZIGYjVbkSobdEK+aiq1C9QFM1zxJ3vjNYnYq/jZTENhUhOsAYM/D4ECtt8uZkbp8asGfhjQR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';

  function menuItems(tile) {
    var press = tile.onLongPressCommand ||
      (tile.rendererContext && tile.rendererContext.commandContext && tile.rendererContext.commandContext.onLongPress &&
        tile.rendererContext.commandContext.onLongPress.innertubeCommand);
    var menu = press && press.showMenuCommand && press.showMenuCommand.menu;
    return (menu && menu.menuRenderer && menu.menuRenderer.items) || null;
  }

  function addToTile(tile) {
    var items = menuItems(tile);
    var id = items && GT.findChannelId(tile), name = items && GT.tileName(tile);
    if ((!id && !name) || items.some(function (item) {
      var endpoint = item.menuNavigationItemRenderer && item.menuNavigationItemRenderer.navigationEndpoint;
      return endpoint && endpoint.guardianCommand;
    })) return;
    // A navigation entry: the TV does not show unknown "service" entries. The signal closes the menu if
    // our command handler is not installed.
    var blocked = typeof window === 'object' && window.guardianTube && GT.isBlocked && GT.isBlocked(window.guardianTube.rules, id, name);
    var who = name || 'this channel';
    items.push({ menuNavigationItemRenderer: { text: { runs: [{ text: (blocked ? 'Unblock ' : 'Block ') + who }] },
      icon: { iconType: 'EYE_OFF' }, trackingParams: null,
      navigationEndpoint: { clickTrackingParams: null, signalAction: { signal: 'POPUP_BACK' },
        guardianCommand: { menu: true, id: id, name: name, video: GT.tileVideoId(tile) } } } });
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
    var version = typeof GT_VERSION === 'string' ? GT_VERSION : '';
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

  GT.addEntries = function (response) {
    if (!response || typeof response !== 'object') return;
    walk(response);
    addToPlayer(response);
    addToSettings(response);
  };

  // Answers our own command; everything else goes on to YouTube (and TizenTube) unchanged.
  GT.handleCommands = function (holder, open) {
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

if (typeof module === 'object') module.exports = GT;

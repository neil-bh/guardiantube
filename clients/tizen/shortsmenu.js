// SPDX-License-Identifier: GPL-3.0-only
// Family Link's "Shorts off" takes the Shorts entry out of that profile's side menu.
// Two readings per profile: was the entry in the menu YouTube sent, and is it in the menu on screen. A child's
// Shorts setting is locked when either says no AND another profile on this TV said yes to the same one, so a
// change to YouTube's menu cannot lock anybody.
(function () {
  var KEY = 'yt-guardian-shortsmenu';
  var read = function (store) {
    try { return GT.shortsMenu.parse(store.getItem(KEY)) || {}; } catch (e) { return {}; }
  };
  var menu = {
    parse: JSON.parse,
    note: function (store, who, what, listed) {
      var all = read(store), mine = all[who] || (all[who] = {});
      if (mine[what] === listed) return;
      mine[what] = listed;
      store.setItem(KEY, JSON.stringify(all));
    },
    // true or false for a side menu response, null for anything else.
    sent: function (response) {
      var items = response && response.items;
      if (!Array.isArray(items)) return null;
      var entries = [];
      items.forEach(function (i) {
        ((i && i.guideSectionRenderer && i.guideSectionRenderer.items) || []).forEach(function (e) {
          if (e && e.guideEntryRenderer) entries.push(e.guideEntryRenderer);
        });
      });
      if (entries.length < 5) return null;
      return entries.some(function (e) { return /SHORTS/.test((e.icon && e.icon.iconType) || ''); });
    },
    // Shorts switched off here: its entry leaves the side menu too, or the whole feed is still one press away.
    cut: function (response) {
      if (menu.sent(response) !== true) return;
      menu.wasCut = true;
      response.items.forEach(function (i) {
        var section = i && i.guideSectionRenderer;
        if (section && section.items) section.items = section.items.filter(function (e) {
          var icon = e && e.guideEntryRenderer && e.guideEntryRenderer.icon;
          return !/SHORTS/.test((icon && icon.iconType) || '');
        });
      });
    },
    // The same for the menu in the page: null until enough of it is there to judge.
    shown: function (document) {
      var found = document.querySelectorAll('ytlr-guide-entry-renderer');
      if (found.length < 8) return null;
      for (var i = 0; i < found.length; i++) if (String(found[i].textContent).trim() === 'Shorts') return true;
      return false;
    },
    // What YouTube sent decides when it is known (nothing has touched it yet); a drawn menu that still shows the
    // entry overrides a "no" that may have been filed under the wrong profile. Without it, the drawn menu decides.
    locked: function (store, child) {
      var all = read(store), mine = child && all[child];
      if (!mine) return false;
      var others = function (what) {
        return Object.keys(all).some(function (k) { return k !== child && all[k][what] === true; });
      };
      if (typeof mine.sent === 'boolean') return mine.sent === false && mine.shown !== true && others('sent');
      return mine.shown === false && others('shown');
    }
  };
  GT.shortsMenu = menu;

  if (window.setInterval && window.document) {
    var last = '';
    window.setInterval(function () {
      try {
        var who = GT.who(window.localStorage).key, listed = menu.shown(window.document);
        // Without the entry because it was taken out here: that says nothing about Family Link.
        if (!who || listed === null || menu.wasCut) return;
        // Twice running: straight after a profile change the old menu may still be there.
        var now = who + ':' + listed;
        if (now === last) menu.note(window.localStorage, who, 'shown', listed);
        last = now;
      } catch (e) {
        console.error('Guardian: cannot read the side menu', e);
      }
    }, 3000);
  }
})();

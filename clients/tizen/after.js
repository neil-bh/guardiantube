// SPDX-License-Identifier: GPL-3.0-only
// Runs after TizenTube: TizenTube builds hold-OK menus of its own on signed-in tiles, so our entry can only
// be added once it has finished with a response. ES5.
(function () {
  var inner = JSON.parse;
  JSON.parse = function () {
    var result = inner.apply(this, arguments);
    try {
      YTG.addEntries(result);
    } catch (e) {
      window.guardianTube.totals.errors++;
      console.error('Guardian: cannot add menu entries', e);
    }
    return result;
  };
  // YouTube keeps its own references to JSON.parse; point them at the current one.
  var patch = function () {
    for (var key in window._yttv || {}) {
      var holder = window._yttv[key];
      if (holder && holder.JSON && holder.JSON.parse) holder.JSON.parse = JSON.parse;
    }
  };
  patch();
  if (window.setTimeout) window.setTimeout(patch, 5000);
})();

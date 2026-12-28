// SPDX-License-Identifier: GPL-3.0-only
// First part of the packaged Android script. boot.js runs it before any script of the page, with the page still empty.
// GT_ANDROID_ORIGINS (GuardianTube's own addresses) is written by tools/build-android just before this file.
if (location.hostname !== 'www.youtube.com' || !/^\/tv(\/|$)/.test(location.pathname)) {
  // Only YouTube's TV page is filtered: without the filter boot.js stops the page.
  throw new Error('not the YouTube TV page: ' + location.hostname + location.pathname);
}
(function () {
  var app = window.GuardianTubeApp;

  // A script in the page's head asks for Home early and keeps the answer here, read without the filter. Nothing can be
  // kept here: YouTube then asks again itself, through the filter.
  Object.defineProperty(window, 'pendingEarlyBrowse', { get: function () {}, set: function () {}, configurable: false });

  // TizenTube's updater would offer TizenTube, which has no filter. The app cannot install anything either (Android side).
  try {
    var stored = JSON.parse(localStorage.getItem('ytaf-configuration') || '{}') || {};
    if (stored.enableUpdater !== false) {
      stored.enableUpdater = false;
      localStorage.setItem('ytaf-configuration', JSON.stringify(stored));
    }
  } catch (e) { app.log('cannot switch the updater off: ' + e); }

  // TizenTube stops loading on a brand-new app, where YouTube has not yet stored this.
  try {
    var seen = 'yt.leanback.default::recurring_actions';
    if (!localStorage.getItem(seen)) localStorage.setItem(seen, '{"data":{"data":{"whos_watching_fullscreen_zero_accounts":{}}}}');
  } catch (e) { app.log('cannot prepare the first start: ' + e); }

  // YouTube's page may only contact YouTube: GuardianTube's own addresses are reached through the app.
  var direct = window.fetch, count = 0;
  window.fetch = function (input, init) {
    var url = String((input && input.url) || input), own = false;
    try { own = GT_ANDROID_ORIGINS.indexOf(new URL(url).origin) !== -1; } catch (e) { /* a relative address: YouTube's */ }
    if (!own) return direct.apply(this, arguments);
    init = init || {};
    var id = String(++count) + '.' + Math.random(), headers = new Headers(init.headers || {});
    return new Promise(function (resolve, reject) {
      app.fetch(id, url, init.method || 'GET', headers.get('content-type') || 'application/json', init.body ? String(init.body) : '');
      var tries = 0, timer = setInterval(function () {
        var text = app.fetched(id);
        if (!text && ++tries < 400) return;
        clearInterval(timer);
        var got = text ? JSON.parse(text) : { status: 0 };
        if (!got.status) return reject(new TypeError('Failed to fetch'));
        var given = { 'content-type': got.type || 'text/plain' };
        if (got.retryAfter) given['retry-after'] = got.retryAfter;
        resolve(new Response([204, 205, 304].indexOf(got.status) === -1 ? got.body : null, { status: got.status, headers: given }));
      }, 100);
    });
  };
})();
// TizenTube expects a page with a body: `parts` run when the body appears, still before the body's own scripts.
function GT_ANDROID_BODY(parts) {
  var once = function () {
    parts.forEach(function (run) {
      try { run(); } catch (e) { window.GuardianTubeApp.log('a part after the filter failed: ' + (e && e.stack || e)); }
    });
  };
  if (document.body) return once();
  var watch = new MutationObserver(function () {
    if (!document.body) return;
    watch.disconnect();
    once();
  });
  watch.observe(document, { childList: true, subtree: true });
}

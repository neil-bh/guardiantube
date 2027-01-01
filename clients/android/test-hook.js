// SPDX-License-Identifier: GPL-3.0-only
// Only in builds made with tools/build-android --test: runs what tools/android-run puts in the app's folder.
(function () {
  var policy = trustedTypes.createPolicy('gt-test', { createScript: function (s) { return s; } });
  // Something to run at every start of the page, before YouTube: it stays through YouTube's own reloads.
  try { window.eval(policy.createScript(window.localStorage.getItem('gt-test-start') || '')); } catch (e) { console.error('gt-test-start: ' + e); }
  setInterval(function () {
    var code = window.GuardianTubeTest.next();
    if (!code) return;
    var got;
    try { got = window.eval(policy.createScript(code)); } catch (e) { got = 'ERROR ' + e; }
    Promise.resolve(got).then(function (v) { window.GuardianTubeTest.answer(typeof v === 'string' ? v : String(JSON.stringify(v))); },
      function (e) { window.GuardianTubeTest.answer('ERROR ' + e); });
  }, 250);
})();

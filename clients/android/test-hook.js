// SPDX-License-Identifier: GPL-3.0-only
// Only in builds made with tools/build-android --test: runs what tools/android-run puts in the app's folder.
(function () {
  var policy = trustedTypes.createPolicy('gt-test', { createScript: function (s) { return s; } });
  setInterval(function () {
    var code = window.GuardianTubeTest.next();
    if (!code) return;
    var got;
    try { got = window.eval(policy.createScript(code)); } catch (e) { got = 'ERROR ' + e; }
    Promise.resolve(got).then(function (v) { window.GuardianTubeTest.answer(typeof v === 'string' ? v : String(JSON.stringify(v))); },
      function (e) { window.GuardianTubeTest.answer('ERROR ' + e); });
  }, 250);
})();

// SPDX-License-Identifier: GPL-3.0-only
// The parts of the Android TV app that can be checked without an Android SDK. The app itself: tools/android-run.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const own = path.join(__dirname, '..', 'clients', 'android');
const read = (name) => fs.readFileSync(path.join(own, name), 'utf8');
const boot = read('boot.js').trimEnd().split('\n').pop();
const guard = read('java/uk/onedev/guardiantube/Guard.java');
const builder = fs.readFileSync(path.join(__dirname, '..', 'tools', 'build-android'), 'utf8');

// A page as boot.js finds it: nothing in it yet but the app's own object.
function page(script, address) {
  const calls = [], stored = {};
  const window = { origin: 'https://www.youtube.com', location: new URL(address || 'https://www.youtube.com/tv'), URL, Headers, Response, Promise,
    setInterval: (f) => { const t = setInterval(f, 1); return t; }, clearInterval,
    localStorage: { getItem: (k) => (k in stored ? stored[k] : null), setItem: (k, v) => { stored[k] = String(v); } },
    fetch: (...list) => { calls.push(['direct', ...list]); return Promise.resolve('direct'); },
    stop: () => calls.push(['stop']),
    document: { body: null, documentElement: { remove: () => calls.push(['emptied']) } },
    trustedTypes: { createPolicy: (name, rules) => rules },
    GuardianTubeApp: { script: () => { if (script === null) throw new Error('no asset'); return script; },
      running: (e) => calls.push(['running', String(e)]), failed: (e) => calls.push(['failed', String(e)]), log: (m) => calls.push(['log', m]),
      fetch: (...list) => calls.push(['app', ...list]), fetched: () => JSON.stringify({ status: 200, type: 'application/json', body: '{"a":1}' }) } };
  window.window = window.self = window.top = window;
  vm.createContext(window);
  window.eval = (code) => vm.runInContext(code, window);
  return { window, calls, stored, boot: () => vm.runInContext(boot, window) };
}
const names = (calls) => calls.map((c) => c[0]);
const good = 'window.guardianTube = { settings: function () {} };';
const prelude = 'var GT_ANDROID_ORIGINS = ["https://ours.example"];\n' + read('prelude.js');

test('the start line fits the place it is written to in the native library', () => {
  assert.ok(Buffer.byteLength(boot) <= 288, Buffer.byteLength(boot) + ' bytes');
  assert.match(boot, /^if\(top==self&&origin\[5\]\)\{/);
});

test('filter in place: the app is told so and the page is left alone', () => {
  const p = page(good);
  p.boot();
  assert.deepEqual(p.calls, [['running', 'undefined']]);
});

test('no filter, for whatever reason: the page is stopped and emptied, and the app is told', () => {
  for (const script of ['', 'not a script', 'throw new Error("x")', 'window.guardianTube = {};', null]) {
    const p = page(script);
    p.boot();
    assert.deepEqual(names(p.calls), ['stop', 'emptied', 'failed'], String(script));
  }
});

test('a page that is not YouTube\'s, so without the app\'s object, is emptied and goes back once', () => {
  const p = page(good);
  delete p.window.GuardianTubeApp;
  p.window.history = { back: () => p.calls.push(['back']) };
  p.boot();
  assert.deepEqual(names(p.calls), ['stop', 'emptied', 'back']);
});

test('any other page of YouTube counts as no filter', () => {
  for (const [address, ok] of [['https://www.youtube.com/tv?x=1#/', true], ['https://www.youtube.com/tv/kids', true],
    ['https://www.youtube.com/', false], ['https://www.youtube.com/tvx', false], ['https://m.youtube.com/tv', false]]) {
    const p = page(prelude + '\n' + good, address);
    p.boot();
    assert.equal(names(p.calls).includes('running'), ok, address);
  }
});

test('the early answer for Home cannot be kept, by the page or by redefining it', () => {
  const p = page(prelude + '\n' + good);
  p.boot();
  p.window.eval('window.pendingEarlyBrowse = { response: "unfiltered" }');
  assert.equal(p.window.eval('window.pendingEarlyBrowse'), undefined);
  assert.throws(() => p.window.eval('Object.defineProperty(window, "pendingEarlyBrowse", { value: 1 })'));
});

test("TizenTube's updater is switched off, its other settings kept", () => {
  const p = page(prelude + '\n' + good);
  p.stored['ytaf-configuration'] = '{"enableUpdater":true,"enableAdBlock":false}';
  p.boot();
  assert.deepEqual(JSON.parse(p.stored['ytaf-configuration']), { enableUpdater: false, enableAdBlock: false });
});

test("only GuardianTube's own addresses are fetched by the app", async () => {
  const p = page(prelude + '\n' + good);
  p.boot();
  assert.equal(await p.window.fetch('/youtubei/v1/browse'), 'direct');
  assert.equal(await p.window.fetch('https://ours.example.evil.test/'), 'direct');
  const answer = await p.window.fetch('https://ours.example/list', { method: 'POST', body: '{}' });
  assert.deepEqual(await answer.json(), { a: 1 });
  assert.equal(p.calls.filter((c) => c[0] === 'app').length, 1);
});

test('what follows the filter waits for the page body, and one part failing does not stop the next', () => {
  const p = page(prelude + '\n' + good + '\ndocument.body = {}; var ran = []; GT_ANDROID_BODY([function () { throw new Error("x"); }, function () { ran.push(2); }]);');
  p.boot();
  assert.equal(p.window.eval('ran.join()'), '2');
  assert.ok(names(p.calls).includes('running'));
});

test('the app: its objects are for the YouTube page only, and the test hook is not in the source as shipped', () => {
  assert.match(guard, /singletonList\("https:\/\/www\.youtube\.com"\)/);
  assert.match(guard, /^ {4}\/\/ TEST-HOOK$/m);
  assert.doesNotMatch(guard, /TestHook/);
});

test('the build pins what it downloads and never packs a family file', () => {
  assert.equal((builder.match(/sha256: '[0-9a-f]{64}'/g) || []).length, 3);
  assert.match(builder, /family settings are still in the script/);
});

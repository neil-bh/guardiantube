// SPDX-License-Identifier: GPL-3.0-only
// What GuardianTube adds to TizenTube Standalone's service (standalone/service/utils/guardian.js).
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const vm = require('node:vm');
const guardian = require('../standalone/service/utils/guardian.js');

test('our script goes first in the page, and a page without a body is not shown', () => {
  const page = guardian.insert('<html><body class="a"><script src="youtube.js"></script></body></html>');
  assert.match(page, /<body class="a"><script src="\/yt-guardian\/userScript\.js\?ver=\d+"><\/script><script>/);
  assert.ok(page.indexOf('/yt-guardian/') < page.indexOf('youtube.js'));
  const none = guardian.insert('<script src="youtube.js"></script>');
  assert.ok(!none.includes('youtube.js') && none.includes('YouTube is not shown'));
});

test('the check stops and covers YouTube only when the filter is not running', () => {
  const check = guardian.insert('<body></body>').match(/<script>(.*?)<\/script>/)[1];
  const run = (extra) => {
    const added = []; let stopped = 0;
    const window = { stop() { stopped++; }, ...extra };
    vm.runInNewContext(check, { window, document: { createElement: () => ({ style: {} }), body: { appendChild: (e) => added.push(e.textContent) } } });
    return [stopped, added.length];
  };
  assert.deepEqual(run({}), [1, 1]);
  assert.deepEqual(run({ guardianTube: { settings() {} } }), [0, 0]);
});

test('a Node without Buffer.alloc (TVs from 2017) gets one that works, and a newer Node is left alone', () => {
  const code = require('node:fs').readFileSync(require.resolve('../standalone/service/utils/old-node.js'), 'utf8');
  const { alloc, from } = Buffer;
  require('../standalone/service/utils/old-node.js');
  assert.ok(alloc === Buffer.alloc && from === Buffer.from);
  // As on Node 4.4.3: only the constructor works, a number gives old memory, and "from" is inherited and read-only.
  function Old(value, encoding) { return typeof value === 'number' ? alloc(value, 9) : from(value, encoding); }
  Object.setPrototypeOf(Old, Object.defineProperty({}, 'from', { value: () => { throw new Error('the old one'); } }));
  vm.runInNewContext(code, { Buffer: Old, ArrayBuffer });
  const hex = (b) => b.toString('hex');
  assert.deepEqual([Old.from('ab'), Old.from('ff', 'hex'), Old.from([1, 2]), Old.alloc(3), Old.alloc(2, ''), Old.alloc(2, 1), Old.from(new Uint8Array([1, 2, 3, 4]).buffer, 1, 2)].map(hex),
    ['6162', 'ff', '0102', '000000', '0000', '0101', '0203']);
  assert.equal(Old.allocUnsafe(4).length, 4);
  assert.match(require('node:fs').readFileSync(require.resolve('../standalone/service/index.js'), 'utf8'), /^[^]*?require\('\.\/utils\/old-node\.js'\);\s+const express/);
});

test('the proxy serves the TV itself and nobody else', () => {
  for (const a of ['127.0.0.1', '127.0.0.2', '::ffff:127.0.0.2', '::1']) assert.equal(guardian.own(a), true, a);
  for (const a of ['203.0.113.7', '::ffff:203.0.113.7', '2001:db8::7']) assert.equal(guardian.own(a), false, a);
  const mine = Object.values(os.networkInterfaces()).flat()[0];
  if (mine) assert.equal(guardian.own(mine.address), true);
});

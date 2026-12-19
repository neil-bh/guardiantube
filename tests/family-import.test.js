// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const load = () => {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, '../tools/family-import'), 'utf8').replace(/^#!.*\n/, '');
  vm.runInNewContext(source, { module, require: Object.assign(() => fs, { main: null }), process });
  return module.exports;
};
const A = 'UC' + 'a'.repeat(22), B = 'UC' + 'b'.repeat(22);

test('a Takeout export adds to the list, moves channels off the other one and keeps settings', () => {
  const csv = `Channel Id,Channel Url,Channel Title\n${A},http://www.youtube.com/channel/${A},One\n`;
  const out = load()({ pin: '1111', block: [A, B] }, csv, 'allow');
  assert.deepEqual(JSON.parse(JSON.stringify(out.family)), { pin: '1111', block: [B], allow: [A], mode: 'approved' });
  assert.deepEqual([out.found, out.added], [1, 1]);
});

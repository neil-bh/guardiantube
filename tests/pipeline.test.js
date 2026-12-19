// SPDX-License-Identifier: GPL-3.0-only
// The export of tools/data-build must be readable by the TV client, or nothing is ever filtered.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('published data passes the client loader unchanged', () => {
  const YTG = require('../clients/tizen/loader.js');
  execFileSync(path.join(root, 'tools/data-build'));
  const file = fs.readFileSync(path.join(root, 'dist/data/rules-v1.json'), 'utf8');
  const published = JSON.parse(file);
  const rules = YTG.loadRules({ getItem: (k) => (k === 'yt-guardian-list' ? file : null) }, null);
  assert.equal(rules.listVersion, published.version);
  assert.deepEqual(Object.keys(rules.channels), Object.keys(published.channels));
});

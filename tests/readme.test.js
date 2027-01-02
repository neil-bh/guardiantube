// SPDX-License-Identifier: GPL-3.0-only
// The README front page: local images exist and carry alt text, and the SVG pictures are self-contained.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const imgs = [...readme.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);

test('every local image in the README exists and every <img> has alt text', () => {
  assert.ok(imgs.length >= 5);
  for (const tag of imgs) assert.match(tag, /alt="[^"]{10,}"/, tag);
  const srcs = [...readme.matchAll(/(?:src|srcset)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(srcs.length >= 7);
  for (const s of srcs) {
    assert.ok(!/^https?:/.test(s), 'no external image: ' + s);
    assert.ok(fs.existsSync(path.join(root, s)), 'missing ' + s);
  }
});
test('README SVGs have no script, no external reference and a title', () => {
  const dir = path.join(root, 'docs', 'images');
  const svgs = fs.readdirSync(dir).filter((f) => f.endsWith('.svg'));
  assert.ok(svgs.length >= 5);
  for (const f of svgs) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/<script|onload=|<foreignObject/i.test(s), f);
    assert.ok(!/(?:href|src)="(?!#|data:image\/webp;base64,)/i.test(s) && !/url\((?!#)/.test(s), f + ' has an external reference');
    assert.ok(/<title/.test(s), f + ' has a title');
  }
  assert.ok(fs.existsSync(path.join(dir, 'social-preview.png')));
});
test('README links the website and the shared-list repository', () => {
  const C = require(path.join(root, 'site', 'src', 'config.js'));
  for (const p of ['/set-up', '/guide', '/faq', '/sponsor']) assert.ok(readme.includes(C.SITE_URL + p), p);
  assert.ok(readme.includes(C.GSB_REPO_URL));
});

// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const Module = require('module');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const tool = path.join(root, 'tools', 'data-build');
const example = () => JSON.parse(fs.readFileSync(path.join(root, 'data', 'examples', 'channels.example.json'), 'utf8'));

// Runs data-build on the given data in a throwaway folder.
function run(t, data, ...args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytg-data-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'channels.json');
  const out = path.join(dir, 'out');
  fs.writeFileSync(input, JSON.stringify(data));
  const result = spawnSync(process.execPath, [tool, '--input', input, '--out', out, ...args], { encoding: 'utf8' });
  const read = (name) => fs.readFileSync(path.join(out, name), 'utf8');
  return { ...result, out, read };
}

test('the shipped list is empty and valid', (t) => {
  const shipped = JSON.parse(fs.readFileSync(path.join(root, 'data', 'channels.json'), 'utf8'));
  assert.deepStrictEqual(shipped, { schema: 1, channels: [] });
  const r = run(t, shipped);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(JSON.parse(r.read('rules-v1.json')).channels, {});
});

test('publishes approved entries only, with a matching manifest', (t) => {
  const r = run(t, example());
  assert.strictEqual(r.status, 0, r.stderr);
  const text = r.read('rules-v1.json');
  const rules = JSON.parse(text);
  assert.deepStrictEqual(rules.channels, { UCFAKE_EXAMPLE_000000001: { categories: ['violence_horror'], action: 'block' } });
  assert.match(rules.version, /^20260120-[0-9a-f]{8}$/);
  assert.deepStrictEqual(JSON.parse(r.read('manifest.json')), {
    schema: 1, version: rules.version, file: 'rules-v1.json',
    sha256: crypto.createHash('sha256').update(text).digest('hex'), bytes: Buffer.byteLength(text),
  });
  assert.strictEqual(r.read('categories/violence_horror.txt'), 'UCFAKE_EXAMPLE_000000001\n');
  assert.strictEqual(r.read('categories/dangerous_behaviour.txt'), '');
  assert.strictEqual(r.read('channels.csv').trim().split('\r\n').length, 2);
});

test('entry order does not change the output', (t) => {
  const data = example();
  data.channels[1].status = 'approved';
  const reversed = { schema: 1, channels: [...data.channels].reverse() };
  const a = run(t, data);
  const b = run(t, reversed);
  for (const name of ['rules-v1.json', 'manifest.json', 'channels.csv']) assert.strictEqual(a.read(name), b.read(name));
});

test('CSV cells cannot start a spreadsheet formula', (t) => {
  const data = example();
  data.channels[0].name = '=HYPERLINK("x")';
  const r = run(t, data);
  assert.ok(r.read('channels.csv').includes('"\'=HYPERLINK(""x"")"'));
});

test('--check validates without writing', (t) => {
  const r = run(t, example(), '--check');
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(r.out));
});

const broken = {
  'duplicate channel id': (d) => d.channels.push({ ...d.channels[0], handle: undefined }),
  'duplicate handle': (d) => { d.channels[1].handle = '@FAKE-example-one'; },
  'id must be': (d) => { d.channels[0].id = 'UCshort'; },
  'unknown category': (d) => { d.channels[0].categories = ['ai_generated']; },
  'videoId must be 11': (d) => { d.channels[0].evidence[0].videoId = 'short'; },
  'added must be a date': (d) => { d.channels[0].added = '2026-02-30'; },
  'unknown field': (d) => { d.channels[0].verdict = 'bad'; },
  'needs confidence "high"': (d) => { d.channels[0].confidence = 'medium'; },
  'needs a review date': (d) => { delete d.channels[0].reviewed; },
  'at least 2 different evidence': (d) => { d.channels[0].evidence.pop(); },
  'is listed twice': (d) => { d.channels[0].evidence[1].videoId = 'FAKEvid0001'; },
};
for (const [message, breakIt] of Object.entries(broken)) {
  test(`rejects: ${message}`, (t) => {
    const data = example();
    breakIt(data);
    const r = run(t, data);
    assert.strictEqual(r.status, 1);
    assert.ok(r.stderr.includes(message), r.stderr);
    assert.ok(!fs.existsSync(r.out));
  });
}

// channel-id has no .js extension, so load its source as a module. No network is used.
function loadChannelId() {
  const file = path.join(root, 'tools', 'channel-id');
  const m = new Module(file);
  m._compile(fs.readFileSync(file, 'utf8').replace(/^#!.*/, ''), file);
  return m.exports;
}

test('channel-id accepts channels only', () => {
  const { channelUrl } = loadChannelId();
  assert.strictEqual(channelUrl('@fake-name'), 'https://www.youtube.com/@fake-name');
  assert.strictEqual(channelUrl('youtube.com/@fake-name/videos?x=1'), 'https://www.youtube.com/@fake-name');
  assert.strictEqual(channelUrl('UCFAKE_EXAMPLE_000000001'), 'https://www.youtube.com/channel/UCFAKE_EXAMPLE_000000001');
  assert.strictEqual(channelUrl('https://example.org/@fake-name'), null);
  assert.strictEqual(channelUrl('https://www.youtube.com/watch?v=FAKEvid0001'), null);
});

test('channel-id reads the canonical id and the name', () => {
  const { parseChannelPage } = loadChannelId();
  const html = '"UCFAKE_EXAMPLE_000000002"<meta property="og:title" content="Fake &amp; Co">'
    + '<link rel="canonical" href="https://www.youtube.com/channel/UCFAKE_EXAMPLE_000000001">';
  assert.deepStrictEqual(parseChannelPage(html), { id: 'UCFAKE_EXAMPLE_000000001', name: 'Fake & Co' });
  assert.strictEqual(parseChannelPage('<html>consent</html>'), null);
});

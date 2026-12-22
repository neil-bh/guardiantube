// SPDX-License-Identifier: GPL-3.0-only
// The Support screen's real QR code and the brand colours.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const YTG = require('../clients/tizen/panel.js');
const config = require('../site/src/config.js');
const { encode, png } = require('../tools/qr.js');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// What tools/build adds to the bundle, evaluated as the TV would.
function withBuildLines() {
  const lines = execFileSync(process.execPath, [path.join(root, 'tools', 'support-qr.js')], { encoding: 'utf8' });
  new Function('YTG', lines)(YTG); // es5-ok
  return lines;
}

test('the build makes a QR code for the Sponsor page from the site address in config.js', () => {
  const lines = withBuildLines();
  assert.equal(YTG.SPONSOR_URL, config.SITE_URL + '/sponsor/');
  assert.match(YTG.SUPPORT_QR, /^data:image\/png;base64,/);
  const bytes = Buffer.from(YTG.SUPPORT_QR.split(',')[1], 'base64');
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.ok(bytes.length > 200 && lines.indexOf('fakeQr') < 0);
  assert.ok(read('tools/build').includes('tools/support-qr.js') && read('tools/build').includes('clients/tizen/brand.js'));
});

test('the Support screen shows the real code, the address and the optional-sponsoring line, not the sample', () => {
  withBuildLines();
  const items = YTG.supportItems();
  assert.equal(items[0].text, 'Scan to open the GuardianTube Sponsor page');
  assert.equal(items.filter((i) => i.qr).length, 1);
  assert.equal(items.find((i) => i.qr).qr, YTG.SUPPORT_QR);
  assert.ok(items.some((i) => i.text === YTG.shortAddress(config.SITE_URL) + '/sponsor/'));
  assert.ok(items.some((i) => i.text === 'Sponsoring is optional. It never changes what your child can watch.'));
  assert.ok(items.some((i) => i.text === 'User guide: ' + YTG.shortAddress(config.SITE_URL) + '/guide/'));
  assert.ok(items[items.length - 1].qr, 'the QR is last so no text sits under its tall picture');
  assert.notEqual(items.find((i) => i.qr).qr, YTG.fakeQr(1));
  assert.ok(!/fakeQr/.test(read('clients/tizen/panel.js').split('YTG.supportItems = ')[1].split('YTG.socialItems')[0]));
});

test('the encoder follows the QR standard: a known size, the finder squares and a long text across several blocks', () => {
  const q = encode('https://example.com/');
  assert.deepEqual([q.version, q.size], [2, 25]);
  for (const [x, y] of [[0, 0], [q.size - 7, 0], [0, q.size - 7]]) {
    assert.ok(q.modules[y][x] && q.modules[y + 3][x + 3] && !q.modules[y + 1][x + 1] && q.modules[y + 6][x + 6]);
  }
  const long = encode('x'.repeat(150));
  assert.equal(long.version, 8);
  assert.throws(() => encode('x'.repeat(400)));
  assert.equal(png(q, 4).readUInt32BE(16), (25 + 8) * 4);
});

test('app-drawn colours come from the brand constants, which are the website palette', () => {
  const B = YTG.BRAND;
  const css = read('site/src/style.css');
  assert.ok(css.toLowerCase().includes('--accent: ' + B.accent) && css.toLowerCase().includes('--accent: ' + B.accentLight));
  assert.ok(read('tools/build-site').includes(B.accent));
  for (const f of ['backup.js', 'panel.js', 'hook.js', 'menu.js', 'shortsmenu.js']) {
    const code = read('clients/tizen/' + f).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    assert.ok(!/#(?:3ea6ff|2e7d32|7be07f|1f5f99|0f0f0f|383838)/i.test(code), f + ' has an old hard-coded colour');
  }
  const view = YTG.keypadView(YTG.keypadNew('7K3M9'));
  const el = (tag) => ({ style: {}, appendChild(c) { this.kids.push(c); }, kids: [], set textContent(t) { this.t = t; } });
  const root = YTG.keypadDraw({ createElement: el }, view, 'Title', 'Hint', 10);
  assert.equal(root.style.backgroundColor, B.bg);
});

test('the launcher icons exist and the package build uses them', () => {
  for (const f of ['clients/tizen/assets/icon.png', 'clients/tizen/assets/icon_16b9.png']) {
    const b = fs.readFileSync(path.join(root, f));
    assert.equal(b.subarray(1, 4).toString(), 'PNG');
  }
  assert.equal(fs.readFileSync(path.join(root, 'clients/tizen/assets/icon.png')).readUInt32BE(16), 1024);
  assert.equal(fs.readFileSync(path.join(root, 'clients/tizen/assets/icon_16b9.png')).readUInt32BE(16), 1920);
  assert.ok(read('tools/build-standalone').includes('clients/tizen/assets') || read('tools/build-standalone').includes("'assets'"));
});

test('the built bundle sets the Sponsor page address only after YTG exists (the TV runs the bundle top to bottom)', () => {
  execFileSync(path.join(root, 'tools', 'build'), { stdio: 'ignore' });
  const src = read('dist/userScript.js');
  const made = src.indexOf('YTG.SPONSOR_URL');
  const declared = src.indexOf('var YTG = typeof YTG');
  assert.ok(declared >= 0 && made > declared, 'YTG is declared before the generated lines set properties on it');
  assert.equal((src.match(/YTG\.SPONSOR_URL =/g) || []).length, 1);
  // Run only the part before TizenTube's own code, as the TV does, with a bare global scope.
  const head = src.slice(0, src.indexOf('\n;\n'));
  const vm = require('node:vm');
  const sandbox = { console: { log() {}, warn() {}, error() {} } };
  sandbox.window = sandbox; sandbox.self = sandbox;
  sandbox.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  vm.createContext(sandbox);
  vm.runInContext(head, sandbox);
  assert.equal(sandbox.YTG.SPONSOR_URL, config.SITE_URL + '/sponsor/');
});

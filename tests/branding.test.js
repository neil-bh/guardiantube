// SPDX-License-Identifier: GPL-3.0-only
// The Support screen's real QR code and the brand colours.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const GT = require('../clients/tizen/panel.js');
const config = require('../site/src/config.js');
const { encode, png } = require('../tools/qr.js');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// What tools/build adds to the bundle, evaluated as the TV would.
function withBuildLines() {
  const lines = execFileSync(process.execPath, [path.join(root, 'tools', 'support-qr.js')], { encoding: 'utf8' });
  new Function('GT', lines)(GT); // es5-ok
  return lines;
}

test('the build makes a QR code for the Sponsor page from the site address in config.js', () => {
  const lines = withBuildLines();
  assert.equal(GT.SPONSOR_URL, config.SITE_URL + '/sponsor/');
  assert.match(GT.SUPPORT_QR, /^data:image\/png;base64,/);
  const bytes = Buffer.from(GT.SUPPORT_QR.split(',')[1], 'base64');
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.ok(bytes.length > 200);
  assert.ok(read('tools/build').includes('tools/support-qr.js') && read('tools/build').includes('clients/tizen/brand.js'));
});

test('the Support screen shows the real code, and the address, in few enough lines to fit above it', () => {
  withBuildLines();
  const items = GT.supportItems();
  assert.equal(items[0].text, 'Scan to sponsor, buy me a coffee, or star it on GitHub to help others find it');
  assert.equal(GT.supportItems('Version 1.2.0').length, 4);
  assert.equal(items.filter((i) => i.qr).length, 1);
  assert.equal(items.find((i) => i.qr).qr, GT.SUPPORT_QR);
  assert.ok(items.some((i) => i.text === GT.shortAddress(config.SITE_URL) + '/sponsor/'));
  assert.ok(GT.aboutItems('', true).some((i) => i.text === 'User guide: ' + GT.shortAddress(config.SITE_URL) + '/guide/'));
  assert.ok(items[items.length - 1].qr, 'the QR is last so no text sits under its tall picture');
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
  const B = GT.BRAND;
  const css = read('site/src/style.css');
  assert.ok(css.toLowerCase().includes('--accent: ' + B.accent) && css.toLowerCase().includes('--accent: ' + B.accentLight));
  assert.ok(read('tools/build-site').includes("require('./mark.js')") && require('../tools/mark.js').small().includes(B.accent));
  assert.ok(css.includes('--red: ' + B.red) && css.includes('--red: ' + B.redOnDark));
  for (const f of ['backup.js', 'panel.js', 'hook.js', 'menu.js', 'shortsmenu.js']) {
    const code = read('clients/tizen/' + f).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    assert.ok(!/#(?:3ea6ff|2e7d32|7be07f|1f5f99|0f0f0f|383838)/i.test(code), f + ' has an old hard-coded colour');
  }
  const view = GT.keypadView(GT.keypadNew('7K3M9'));
  const el = (tag) => ({ style: {}, appendChild(c) { this.kids.push(c); }, kids: [], set textContent(t) { this.t = t; } });
  const root = GT.keypadDraw({ createElement: el }, view, 'Title', 'Hint', 10);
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

test('the Settings picture is big enough to stay sharp, and Android TV keeps a banner with the name', () => {
  const icon = Buffer.from(/var ICON = 'data:image\/png;base64,([^']+)'/.exec(read('clients/tizen/menu.js'))[1], 'base64');
  assert.ok(icon.readUInt32BE(16) >= 540 && icon.length < 90000, icon.readUInt32BE(16) + ' px, ' + icon.length + ' bytes');
  assert.equal(fs.readFileSync(path.join(root, 'clients/android/assets/banner.png')).readUInt32BE(16), 1920);
  assert.ok(read('tools/build-android').includes('android/assets/banner.png'));
});

test('the logo is one drawing: every picture that shows it matches tools/mark.js', () => {
  const M = require('../tools/mark.js');
  const inner = M.mark('m');
  for (const f of ['logo', 'logo-dark', 'banner', 'banner-dark', 'how-it-works', 'how-it-works-dark', 'social-preview']) {
    assert.ok(read('docs/images/' + f + '.svg').includes(inner), f + '.svg shows an old logo: run tools/make-art');
  }
  assert.ok(!/undefined|NaN/.test(inner + M.small() + M.word(0, 0, 100, '#000', '#000')));
});

test('the built bundle sets the Sponsor page address only after GT exists (the TV runs the bundle top to bottom)', () => {
  execFileSync(path.join(root, 'tools', 'build'), { stdio: 'ignore' });
  const src = read('dist/userScript.js');
  const made = src.indexOf('GT.SPONSOR_URL');
  const declared = src.indexOf('var GT = typeof GT');
  assert.ok(declared >= 0 && made > declared, 'GT is declared before the generated lines set properties on it');
  assert.equal((src.match(/GT\.SPONSOR_URL =/g) || []).length, 1);
  // Run only the part before TizenTube's own code, as the TV does, with a bare global scope.
  const head = src.slice(0, src.indexOf('\n;\n'));
  const vm = require('node:vm');
  const sandbox = { console: { log() {}, warn() {}, error() {} } };
  sandbox.window = sandbox; sandbox.self = sandbox;
  sandbox.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  vm.createContext(sandbox);
  vm.runInContext(head, sandbox);
  assert.equal(sandbox.GT.SPONSOR_URL, config.SITE_URL + '/sponsor/');
});

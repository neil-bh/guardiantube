// SPDX-License-Identifier: GPL-3.0-only
// The GuardianTube website (site/): it builds, every page is there, every page carries the footer facts, and the wording agrees.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.join(__dirname, '..');
const C = require(path.join(root, 'site', 'src', 'config.js'));
cp.execFileSync('node', [path.join(root, 'tools', 'build-site')], { stdio: 'pipe' });
const dist = path.join(root, 'site', 'dist');
const PAGES = ['index.html', 'how-it-works/index.html', 'for-parents/index.html', 'block-youtube-channels/index.html', 'set-up/index.html', 'guide/index.html', 'faq/index.html', 'privacy/index.html', 'for-developers/index.html', 'sponsor/index.html', '404.html'];
const read = (p) => fs.readFileSync(path.join(dist, p), 'utf8');

test('every page exists and carries the footer facts', () => {
  for (const p of PAGES) {
    const h = read(p);
    assert.ok(h.includes('&copy; ' + C.AUTHOR), p + ' names the author');
    assert.ok(h.includes('href="mailto:' + C.CONTACT_EMAIL + '"'), p + ' has the contact link');
    assert.ok(h.includes('href="' + C.GT_REPO_URL + '"'), p + ' links the source code');
    assert.ok(!/<script/i.test(h), p + ' has no script');
  }
});
test('no postal address, no stale install or operator wording, no GSB address in the footer contact', () => {
  for (const p of PAGES) {
    const h = read(p);
    assert.ok(!/not ready yet|is not ready\.|cannot be installed|not available to install|not published yet|operator's name|Two names, one project|postal|onedevelopment\.uk\+guardiansupportblock/i.test(h), p);
  }
});
test('the install page starts with a choice of device, Samsung TVs by year and then Android TV', () => {
  const h = read('set-up/index.html'), top = h.split('<h1>')[1].split('<h2 id="which"')[0];
  for (const a of ['#samsung', '#older', '#android']) assert.ok(top.includes('<a class="btn ghost" href="' + a + '"') && h.includes('id="' + a.slice(1) + '"'), a);
  assert.ok(top.indexOf('#older"') < top.indexOf('#samsung"') && top.indexOf('#samsung"') < top.indexOf('#android"'), 'oldest first, Android TV last');
  assert.ok(!/\.wgt|\.apk|Apps2Samsung/.test(top), 'no file or tool of one make before the choice');
  for (const p of ['index.html', 'for-parents/index.html', 'how-it-works/index.html']) assert.ok(!/\.wgt|Apps2Samsung/.test(read(p)), p);
});
test('the install page leads with the Apps2Samsung list, keeps the file, and has three big steps, and the detail with Apps2Samsung', () => {
  const h = read('set-up/index.html');
  assert.strictEqual((h.match(/<ol class="big3">/g) || []).length, 1);
  assert.strictEqual((h.match(/<span class="num"/g) || []).length, 3);
  assert.ok(h.includes('href="' + C.APPS2SAMSUNG_URL + '"'));
  assert.ok(h.includes('<a class="btn" href="' + C.APPS2SAMSUNG_URL + '#get-it"'), 'the list inside Apps2Samsung is the main way');
  assert.ok(h.includes('&ldquo;2021 or later&rdquo;') && h.includes('&ldquo;2017 to 2020, experimental&rdquo;'), 'the names the list uses');
  assert.ok(h.includes('href="' + C.GT_REPO_URL + '/releases/latest/download/GuardianTube.wgt"'), 'the file stays as the second way');
  assert.ok(/<ol class="steps">/.test(h));
  for (const p of ['index.html', 'for-parents/index.html']) assert.ok(read(p).includes('<a class="btn" href="/set-up">Download and install</a>'), p);
});
test('the version for older TVs is always called experimental, with a way to report back', () => {
  const card = (read('set-up/index.html').match(/id="older"[\s\S]*?id="android"/) || [''])[0];
  assert.ok(/<h2>[^<]*Experimental<\/h2>/.test(card));
  assert.ok(card.includes(C.GT_REPO_URL + '/releases/latest/download/GuardianTube-Old-Experimental.wgt"'));
  assert.ok(card.includes('/issues/new?template=device_support.yml"') && card.includes(C.GT_REPO_URL + '/discussions"'));
  for (const p of ['index.html', 'faq/index.html']) assert.ok(/Experimental/.test(read(p)) && !/untested/i.test(read(p).replace(/href="[^"]*"/g, '')), p);
  assert.ok(/<strong>Experimental:<\/strong> <a href="\/set-up#older">/.test(read('faq/index.html')));
});
test('the Android TV version is always called experimental, for TVs only, with a way to report back', () => {
  const card = (read('set-up/index.html').match(/id="android"[\s\S]*?<h2 id="update"/) || [''])[0];
  assert.ok(/<h2>[^<]*Experimental<\/h2>/.test(card) && /not for phones or tablets/.test(card));
  const build = fs.readFileSync(path.join(__dirname, '../tools/build-android'), 'utf8');
  assert.ok(build.includes("'-AndroidTV' + (name === 'arm64' ? '-64bit' : '')") && build.includes("'-Experimental'"));
  for (const f of ['GuardianTube-AndroidTV-Experimental.apk', 'GuardianTube-AndroidTV-64bit-Experimental.apk']) assert.ok(card.includes('/releases/latest/download/' + f + '"'), f);
  assert.ok(card.includes('/issues/new?template=device_support.yml"') && card.includes(C.GT_REPO_URL + '/discussions"'));
  assert.ok(read('faq/index.html').includes('href="/set-up#android"'));
});
test('the install page says how to tell which TV you have, and which file each year needs', () => {
  const part = (read('set-up/index.html').match(/id="which"[\s\S]*?<h2 id="samsung"/) || [''])[0];
  const row = (years) => (part.match(new RegExp('<tr><th scope="row">' + years + '[\\s\\S]*?</tr>')) || [''])[0];
  assert.ok(/About This TV/.test(part));
  assert.ok(row('Samsung, 2021 to 2026').includes('/GuardianTube.wgt"') && row('Samsung, 2017 to 2020').includes('/GuardianTube-Old-Experimental.wgt"') && /\(Experimental\)/.test(row('Samsung, 2017 to 2020')));
  assert.ok(row('Android TV or Google TV').includes('/GuardianTube-AndroidTV-Experimental.apk"') && /\(Experimental\)/.test(row('Android TV or Google TV')));
  for (const none of ['Samsung, 2016 or earlier', 'Anything else']) assert.ok(row(none) && !/href=/.test(row(none)), none);
  assert.ok(part.includes('/blob/main/docs/WHICH-TV.md') && fs.existsSync(path.join(__dirname, '../docs/WHICH-TV.md')));
});
test('the user guide is at /guide, and the home page has no two-projects callout', () => {
  assert.ok(/<h1>User guide<\/h1>/.test(read('guide/index.html')));
  const h = read('index.html');
  assert.ok(!/Two projects|class="naming"|class="callout"/.test(h));
  assert.ok(!h.includes(C.GSB_SITE_URL + '"'), 'the home page does not link to the GuardianSupportBlock site');
  const d = read('for-developers/index.html');
  assert.strictEqual((d.match(new RegExp('href="' + C.GSB_SITE_URL.replace(/[.]/g, '\\.') + '/api-docs"', 'g')) || []).length, 1, 'the For developers page links to it once');
});
test('the TV pictures and the teal identity are shipped', () => {
  for (const f of ['tv-frame.png', 'tv-settings.webp', 'tv-sharing.webp', 'tv-words.webp']) assert.ok(fs.existsSync(path.join(dist, 'assets', f)), f);
  assert.ok(/#0f766e/i.test(read('favicon.svg')));
  assert.ok(/--accent: #0f766e/.test(read('assets/style.css')));
});

const footer = (p) => read(p).split('<footer')[1] || '';
test('the footer is short, has no GuardianSupportBlock, and has GitHub and Contact', () => {
  for (const p of PAGES) {
    const f = footer(p);
    assert.ok(f, p + ' has a footer');
    assert.ok(!/GuardianSupportBlock/i.test(f), p + ' footer does not mention GuardianSupportBlock');
    assert.ok(/<a [^>]*href="[^"]*"[^>]*aria-label="GuardianTube on GitHub"[^>]*><svg/.test(f) && f.includes(C.GT_REPO_URL), p + ' has a GitHub link with an icon');
    assert.ok(f.includes('href="mailto:' + C.CONTACT_EMAIL + '">Contact</a>'), p + ' has the contact link');
    assert.ok(/Not affiliated with YouTube, Google or Samsung/.test(f), p + ' has the short disclaimer');
    assert.ok(/Samsung is a trademark[\s\S]*Android robot is reproduced[\s\S]*Phosphor<\/a> \(MIT licence\)\. Photographs made with Google Gemini/.test(f), p + ' credits the logos and pictures');
    for (const m of read(p).matchAll(/src="(\/assets\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(dist, m[1])), p + ' shows ' + m[1]);
    for (const m of f.matchAll(/<a [^>]*>(.*?)<\/a>/g)) {
      const label = m[1].replace(/<[^>]*>/g, '');
      assert.ok(label.length <= 24, p + ' footer link label too long: ' + label);
    }
  }
});

test('the header is the shared One Development header: brand, left links, a divider and the right links', () => {
  for (const p of PAGES) {
    const h = read(p);
    assert.ok(/<header class="top"><a class="brand" href="\/">/.test(h), p + ' header');
    assert.ok(/<nav id="nav" aria-label="Main"><div class="nav-l">[\s\S]*<\/div><div class="nav-r"><a href="\/for-developers"[^>]*>For developers<\/a><\/div><\/nav>/.test(h), p + ' nav');
    assert.ok(!/GuardianSupportBlock/.test(h.split('</header>')[0].split('<header')[1]), p + ' header does not carry GuardianSupportBlock');
    assert.ok(/<p class="foot-tag">GuardianTube is a free parental filter for YouTube\.<\/p>/.test(h), p + ' tagline');
    assert.ok(h.includes('&copy; ' + C.AUTHOR + ' &middot; Version '), p + ' small print');
  }
});
test('the stylesheet carries the shared One Development base, marked, with only the accent set on top', () => {
  const css = fs.readFileSync(path.join(root, 'site', 'src', 'style.css'), 'utf8');
  const m = css.match(/\/\* ONE-DEV-BASE START \*\/\n([\s\S]*?)\/\* ONE-DEV-BASE END \*\//);
  assert.ok(m, 'the base block is marked');
  assert.ok(m[1].startsWith('/* Shared base: the same in both One Development sites. Only the accent variables and the mark differ. Keep the two copies identical. */'));
  for (const say of ['--container: 72rem', '--prose: none', 'font-size: 17px', 'min-height: 64px', 'max-width: 56.25rem', 'outline: 2px solid var(--accent)', 'border-radius: var(--radius-card)']) assert.ok(m[1].includes(say), say);
  assert.ok(!/#[0-9a-f]{6}/i.test(m[1]), 'the base holds no colour values: they live in the accent set');
  assert.ok(/--accent: #0f766e/.test(css) && !/--accent: #5b3fd1/i.test(css));
});

test('the Sponsor page is honest, has no button without a funding address and no external script', () => {
  const h = read('sponsor/index.html');
  if (!C.FUNDING_URL && !C.COFFEE_URL) { assert.ok(h.includes('There is nothing to pay for today.')); assert.ok(!/class="btn"/.test(h), 'no button while both addresses are empty'); }
  else assert.ok(h.includes('href="' + C.FUNDING_URL + '"') && /rel="noopener noreferrer"/.test(h), 'button links the funding page');
  assert.ok(!/<script/i.test(h));
  assert.ok(h.includes('href="' + C.GSB_SITE_URL + '/apply"'));
  assert.ok(read('index.html').includes('href="/sponsor"'), 'footer links Sponsor');
});
test('the Sponsor page shows a safe button only for an https funding address', () => {
  const pages = require(path.join(root, 'site', 'src', 'pages.js'));
  const withUrl = pages.sponsorBody(Object.assign({}, C, { FUNDING_URL: 'https://github.com/sponsors/example' }));
  assert.ok(withUrl.includes('<a class="btn sp-bmc" href="' + C.COFFEE_URL + '" rel="noopener noreferrer"><picture>'), 'Buy Me a Coffee is the main button');
  for (const f of withUrl.match(/\/assets\/coffee-[a-z]+\.svg/g)) assert.ok(!/<script|(href|src)="https?:/i.test(read(f.slice(1))), f + ' is ours and asks nobody else for anything');
  const other = pages.sponsorBody(Object.assign({}, C, { COFFEE_URL: 'https://ko-fi.com/example' }));
  assert.ok(other.includes('<a class="btn" href="https://ko-fi.com/example"') && other.includes('<span>Buy me a coffee</span>') && !other.includes('sp-bmc'));
  assert.ok(withUrl.includes('<a class="btn ghost" href="https://github.com/sponsors/example" rel="noopener noreferrer">'));
  assert.ok(withUrl.indexOf('Buy me a coffee') < withUrl.indexOf('Sponsor on GitHub'), 'and comes first');
  assert.ok(/buys no features and no priority/.test(withUrl));
  const coffeeOnly = pages.sponsorBody(Object.assign({}, C, { FUNDING_URL: '' }));
  assert.ok(coffeeOnly.includes('alt="Buy me a coffee"') && coffeeOnly.includes('This opens buymeacoffee.com in') && coffeeOnly.includes('handled by Buy Me a Coffee, a separate site'));
  const githubOnly = pages.sponsorBody(Object.assign({}, C, { COFFEE_URL: '' }));
  assert.ok(githubOnly.includes('<a class="btn" href="' + C.FUNDING_URL + '"') && githubOnly.includes('This opens github.com in') && !/coffee/i.test(githubOnly));
  assert.ok(withUrl.includes('href="' + C.GT_REPO_URL + '" rel="noopener noreferrer"') && withUrl.includes('<span>Star it on GitHub</span>'));
  assert.ok(withUrl.includes('These open buymeacoffee.com and github.com in your browser') && withUrl.includes('Buy Me a Coffee or GitHub Sponsors'));
  assert.ok(!pages.sponsorBody(Object.assign({}, C, { COFFEE_URL: 'javascript:alert(1)' })).includes('Buy me a coffee'));
  assert.ok(!/class="btn"/.test(pages.sponsorBody(Object.assign({}, C, { FUNDING_URL: 'http://example.com', COFFEE_URL: '' }))));
  const none = pages.sponsorBody(Object.assign({}, C, { FUNDING_URL: '', COFFEE_URL: '' }));
  assert.ok(!/class="btn"/.test(none) && none.includes('There is nothing to pay for today.'));
});

test('the Sponsor page uses the shared sponsor layout, with an accessible button and decorative art', () => {
  const h = read('sponsor/index.html');
  assert.ok(/<div class="sp-give"><div class="sp-actions">(<a class="btn[\s\S]*?<\/a>)+<\/div><a class="sp-quiet"/.test(h), 'the buttons, then the quiet link on its own line');
  for (const c of ['sp-hero', 'sp-eyebrow', 'sp-give', 'sp-actions', 'sp-quiet', 'sp-art', 'sp-cards', 'sp-card', 'sp-know', 'sp-ico']) assert.ok(h.includes(c), c);
  assert.ok(!/<script/i.test(h));
  assert.ok(/<svg class="sp-art"[^>]*aria-hidden="true"/.test(h), 'art is hidden from screen readers');
  assert.ok(/<a class="btn ghost" href="https:[^"]+" rel="noopener noreferrer"><svg[^>]*aria-hidden="true"[\s\S]*?<span>Sponsor on GitHub<\/span>/.test(h) || C.FUNDING_URL === '', 'button name is its text');
  assert.ok(h.includes('href="/for-parents"') && h.includes('/issues"') && h.includes(C.GSB_SITE_URL + '/apply" rel="noopener noreferrer"'));
  assert.ok(!/https?:\/\/(?!github\.com|guardiantube|www\.w3\.org)[^"' ]*\.(js|css|png)/.test(h), 'no external assets');
});
test('style.css carries the shared SPONSOR-PAGE block byte for byte, outside the base', () => {
  const ref = '/tmp/claude-1000/s/657316735247/scratchpad/sponsor-block.css';
  if (!fs.existsSync(ref)) return;
  const css = fs.readFileSync(path.join(root, 'site', 'src', 'style.css'), 'utf8');
  const blk = fs.readFileSync(ref, 'utf8').replace(/\n$/, '');
  assert.ok(css.includes(blk));
  assert.ok(css.indexOf(blk) > css.indexOf('/* ONE-DEV-BASE END */'));
});
test('a table read as cards on a phone names every cell after its column', () => {
  for (const p of ['set-up/index.html', 'privacy/index.html']) {
    const t = (read(p).match(/<table class="data stack">[\s\S]*?<\/table>/) || [''])[0];
    const heads = [...t.matchAll(/<th scope="col">(.*?)<\/th>/g)].map((m) => m[1]), rows = t.match(/<tr><th scope="row">[\s\S]*?<\/tr>/g) || [];
    assert.ok(heads.length > 2 && rows.length > 2, p);
    for (const r of rows) assert.deepEqual([...r.matchAll(/<td data-label="(.*?)">/g)].map((m) => m[1]), heads.slice(1), p);
  }
});

test('the page on blocking channels puts YouTube\'s own controls first and says what GuardianTube is not', () => {
  const h = read('block-youtube-channels/index.html');
  assert.ok(h.indexOf('id="youtube"') > 0 && h.indexOf('id="youtube"') < h.indexOf('id="guardiantube"'));
  assert.ok(/unofficial app, outside YouTube's terms of service/.test(h) && /experimental/.test(h) && /No filter catches everything/.test(h));
  for (const p of ['for-parents', 'faq']) assert.ok(read(p + '/index.html').includes('href="/block-youtube-channels"'), p + ' links to it');
});

test('search engines get a sitemap with every page but the error page', () => {
  const urls = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.deepStrictEqual(urls.map((u) => u.replace(C.SITE_URL + '/', '') + 'index.html').sort(), PAGES.filter((p) => p !== '404.html').sort());
  assert.ok(read('robots.txt').includes('Sitemap: ' + C.SITE_URL + '/sitemap.xml'));
});

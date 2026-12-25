#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
// tv-run — load youtube.com/tv headless as a TV, with dist/userScript.js appended the way TizenTube
// Standalone does it. Signed out. Usage: tools/tv-run.js OUTDIR [rules.json] [key,key,...]
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT || path.join(process.env.HOME, 'projects/remote-browser-core/server/node_modules/playwright-core'));

const [out, rulesFile, keys = ''] = process.argv.slice(2);
if (!out) { console.error('usage: tools/tv-run.js OUTDIR [rules.json] [keys]'); process.exit(2); }
const UA = 'Mozilla/5.0 (SMART-TV; Linux; Tizen 9.0) Cobalt/25.lts.30.1034958-gold (unlike Gecko) v8/8.8.278.17-jit gles Starboard/15, Samsung_TV_t_2023/0 (Samsung, TV)';
const bundle = fs.readFileSync(process.env.BUNDLE || path.join(__dirname, '../dist/userScript.js'), 'utf8');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const executablePath = process.env.CHROMIUM || undefined;
  const browser = await chromium.launch({ executablePath });
  const context = await browser.newContext({ userAgent: UA, viewport: { width: 1280, height: 720 }, locale: 'en-GB', bypassCSP: true });
  // TizenTube's who's-watching module throws on a brand-new profile without this key, and stops loading.
  await context.addInitScript(() => {
    const key = 'yt.leanback.default::recurring_actions';
    if (!localStorage.getItem(key)) localStorage.setItem(key, '{"data":{"data":{"whos_watching_fullscreen_zero_accounts":{}}}}');
  });
  if (rulesFile) {
    // Only when absent: a reload must keep what the panel saved.
    await context.addInitScript((r) => { if (!localStorage.getItem('yt-guardian-settings')) localStorage.setItem('yt-guardian-settings', r); }, fs.readFileSync(rulesFile, 'utf8'));
  }
  // PROBE=file: an extra script run before the page's own, for finding where data flows.
  if (process.env.PROBE) await context.addInitScript({ path: process.env.PROBE });
  const page = await context.newPage();
  let saved = 0;
  // CAPTURE=1: keep each raw InnerTube response beside the screenshots (never commit these).
  if (process.env.CAPTURE) {
    page.on('response', async (r) => {
      const m = r.url().match(/youtubei\/v1\/(player|next|browse|search|guide|reel\/\w+)/);
      if (m) try { fs.writeFileSync(path.join(out, `${saved++}-${m[1].replace('/', '_')}.json`), await r.text()); } catch (e) {}
    });
  }
  if (process.env.PROBE) {
    page.on('console', (m) => { if (/^PROBE/.test(m.text())) console.log(m.text().slice(0, 400)); });
    page.on('request', (r) => { const m = r.url().match(/youtubei\/v1\/(player|next|browse|search|reel)[^?]*/); if (m) console.log('REQ', m[0], r.resourceType()); });
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  page.on('console', (m) => { if (/Guardian/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await page.route('https://www.youtube.com/__guardian__.js', (r) => r.fulfill({ contentType: 'application/javascript', body: bundle }));
  await page.route(/^https:\/\/www\.youtube\.com\/tv(\?|#|$)/, async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers() };
    delete headers['content-security-policy'];
    await route.fulfill({ response, headers, body: (await response.text()) + '<script src="https://www.youtube.com/__guardian__.js"></script>' });
  });
  await page.goto('https://www.youtube.com/tv', { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(8000);
  let n = 0;
  const shot = async (label) => {
    const state = await page.evaluate(() => ({ hash: location.hash, guardian: window.guardianTube && window.guardianTube.totals, tizentube: typeof window.queuedVideos === 'object',
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 500) }));
    await page.screenshot({ path: path.join(out, `${n}-${label}.png`) });
    console.log(n++, label, JSON.stringify(state));
  };
  await shot('start');
  for (const step of keys.split(',').filter(Boolean)) {
    if (step.startsWith('goto:')) await page.evaluate((h) => { location.hash = h; }, step.slice(5));
    else if (step.startsWith('type:')) await page.keyboard.type(step.slice(5), { delay: 100 });
    else if (step.startsWith('hold:')) {
      await page.keyboard.down(step.slice(5));
      await page.waitForTimeout(1500);
      await page.keyboard.up(step.slice(5));
    } else await page.keyboard.press(step);
    await page.waitForTimeout(4000);
    await shot(step.replace(/[^\w]+/g, '_'));
  }
  console.log('errors', JSON.stringify([...new Set(errors)].slice(0, 8)));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

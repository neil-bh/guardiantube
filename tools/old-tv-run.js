#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
// old-tv-run: the trial build for older TVs (dist/GuardianTube-Old.wgt) in the browser version those TVs have.
// The package's own service runs here in Node with the TV's parts stubbed, and an old Chromium opens it signed out.
// Usage: tools/old-tv-run.js 47|56|63|69 OUTDIR [step,step,...]
//   steps: a key name (Down, Enter, Back...), type:1234, goto:HASH, wait:SECONDS, until:TEXT (20 s at most), reload, eval:FILE. Before the page: PRE=file (once), INIT=file (every load).
// To find out whose fault something is: SCRIPT=file, UA=text, ORIGIN=https://www.youtube.com (not through the service), WGT=file (another package), SLOW=ms (our script arrives late).
// OLD_CHROMIUM: folder holding 47/ 56/ 63/ 69/ (chromium-browser-snapshots 352221 433062 508578 576753) and libs/.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const TVS = {
  47: ['3.0', 'AppleWebKit/538.1 (KHTML, like Gecko) Version/3.0 TV Safari/538.1'],
  56: ['4.0', 'AppleWebKit/538.1 (KHTML, like Gecko) Version/4.0 TV Safari/538.1'],
  63: ['5.0', 'AppleWebKit/537.36 (KHTML, like Gecko) Version/5.0 TV Safari/537.36'],
  69: ['5.5', 'AppleWebKit/537.36 (KHTML, like Gecko) 69.0.3497.106.1/5.5 TV Safari/537.36']
};
const KEYS = { Enter: 13, Back: 27, Left: 37, Up: 38, Right: 39, Down: 40, Green: 404 };
const [chromium, out, steps = ''] = process.argv.slice(2);
if (!TVS[chromium] || !out) { console.error('usage: tools/old-tv-run.js 47|56|63|69 OUTDIR [steps]'); process.exit(2); }
const [tizenVersion, engine] = TVS[chromium];
const home = process.env.OLD_CHROMIUM || '/data/dev/old-chromium';
const slot = Number(chromium) + 100 * Number(process.env.SLOT || 0); // SLOT=1..: the same version twice at once
const display = ':' + (90 + slot), debugPort = 9300 + slot, servicePort = 18000 + slot;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const children = { push(c) { c.on('error', (e) => quit(e)); this.all.push(c); }, all: [] };
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'old-tv-'));
const stop = () => { for (const c of children.all) c.kill('SIGKILL'); fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };

const quit = (e) => { console.error(chromium, (e && e.message) || e); stop(); process.exit(1); };
for (const name of ['SIGTERM', 'SIGINT', 'SIGHUP', 'uncaughtException']) process.on(name, quit);

(async () => {
  // A service left over from another run would be tested in place of this one.
  await new Promise((resolve, reject) => {
    const probe = require('net').connect(servicePort, '127.0.0.1');
    probe.on('connect', () => { probe.destroy(); reject(new Error('port ' + servicePort + ' is in use: another run? try SLOT=1')); });
    probe.on('error', resolve);
  });
  fs.mkdirSync(out, { recursive: true });
  execFileSync('unzip', ['-q', process.env.WGT || path.join(__dirname, '..', 'dist', 'GuardianTube-Old-Experimental.wgt'), '-d', work]);
  // SCRIPT=file: another script in place of ours (an empty file shows what YouTube does alone).
  if (process.env.SCRIPT) fs.copyFileSync(process.env.SCRIPT, path.join(work, 'service/dist/userScript.js'));
  // One port per browser version, so versions can run side by side.
  const service = path.join(work, 'service/dist/index.js');
  fs.writeFileSync(service, fs.readFileSync(service, 'utf8').split('var PORT = 8099;').join('var PORT = ' + servicePort + ';'));
  // TizenTube's script sends YouTube's requests to localhost:8099, whatever the page's port.
  const script = path.join(work, 'service/dist/userScript.js');
  fs.writeFileSync(script, fs.readFileSync(script, 'utf8').split('localhost:8099').join('localhost:' + servicePort));
  // The TV's own objects, and no network discovery: a test must not announce itself on the home network.
  fs.writeFileSync(path.join(work, 'stub.js'), `
    global.tizen = { systeminfo: { getCapability: () => '${tizenVersion}' }, application: {
      getAppInfo: () => ({ packageId: 'GuardnTube' }), getCurrentApplication: () => ({ appInfo: { packageId: 'GuardnTube' } }), getAppsContext() {} } };
    const E = require('events'), dgram = require('dgram');
    dgram.createSocket = () => Object.assign(new E(), { bind() {}, send() {}, close() {}, addMembership() {}, setMulticastTTL() {}, setBroadcast() {}, unref() {}, address: () => ({}) });
    const http = require('http'), listen = http.Server.prototype.listen;
    http.Server.prototype.listen = function (port, ...rest) { return port === ${servicePort} ? listen.call(this, port, ...rest) : this; };
    // SLOW=ms: our script takes that long to arrive, as it may on a real TV.
    const end = http.ServerResponse.prototype.end, slow = ${Number(process.env.SLOW) || 0};
    http.ServerResponse.prototype.end = function (...a) {
      if (!slow || this.held || !this.req || !this.req.url.startsWith('/yt-guardian/userScript')) return end.apply(this, a);
      this.held = true; setTimeout(() => end.apply(this, a), slow); return this;
    };
    process.on('uncaughtException', (e) => console.error('SERVICE', e.message));`);
  children.push(spawn(process.execPath, ['-r', path.join(work, 'stub.js'), service], { stdio: ['ignore', fs.openSync(path.join(out, 'service.log'), 'w'), fs.openSync(path.join(out, 'service.err'), 'w')] }));
  children.push(spawn('Xvfb', [display, '-screen', '0', '1280x720x24', '-nolisten', 'tcp'], { stdio: 'ignore' }));
  await sleep(1200);
  children.push(spawn(path.join(home, chromium, 'chrome-linux/chrome'), ['--no-sandbox', '--no-first-run', '--disable-gpu', '--mute-audio',
    '--disable-background-networking', '--disable-sync', '--disable-component-update', '--kiosk', '--window-size=1280,720', '--window-position=0,0',
    '--user-data-dir=' + path.join(work, 'profile'), '--remote-debugging-port=' + debugPort,
    '--user-agent=' + (process.env.UA || 'Mozilla/5.0 (SMART-TV; LINUX; Tizen ' + tizenVersion + ') ' + engine), 'about:blank'],
  { stdio: 'ignore', env: { ...process.env, DISPLAY: display, LD_LIBRARY_PATH: path.join(home, 'libs/usr/lib/x86_64-linux-gnu') } }));
  let tab;
  for (let i = 0; i < 40 && !tab; i++) {
    await sleep(250);
    try { tab = (await (await fetch('http://127.0.0.1:' + debugPort + '/json')).json()).find((t) => t.type === 'page'); } catch (e) {}
  }
  if (!tab) throw new Error('the browser did not start');
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const waiting = {}, messages = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { waiting[d.id](d); delete waiting[d.id]; return; }
    if (d.method === 'Runtime.exceptionThrown') { const x = d.params.exceptionDetails; messages.push('EXCEPTION ' + ((x.exception && x.exception.description) || x.text).slice(0, 300) + ' @' + (x.url || '').split('?')[0].slice(-60) + ':' + x.lineNumber + ':' + x.columnNumber); }
    if (d.method === 'Runtime.consoleAPICalled' && /error|warn/.test(d.params.type)) messages.push(d.params.type + ' ' + d.params.args.map((a) => a.value || a.description || '').join(' ').slice(0, 300));
    // Before Chromium 58 console calls and uncaught errors arrive here only.
    if (d.method === 'Console.messageAdded' && Number(chromium) < 58 && /error|warning/.test(d.params.message.level)) messages.push(d.params.message.level + ' ' + d.params.message.text.slice(0, 300) + ' @' + (d.params.message.url || '').split('?')[0].slice(-60) + ':' + d.params.message.line);
    if (d.method === 'Network.responseReceived' && d.params.response.status >= 400 && /youtubei/.test(d.params.response.url)) {
      setTimeout(async () => { const b = await send('Network.getResponseBody', { requestId: d.params.requestId }); messages.push('HTTP ' + d.params.response.status + ' ' + d.params.response.url.split('?')[0] + ' ' + (b.result ? b.result.body : '').replace(/\s+/g, ' ').slice(0, 400)); }, 1000);
    }
    if (d.method === 'Page.javascriptDialogOpening') { messages.push('DIALOG ' + d.params.message); send('Page.handleJavaScriptDialog', { accept: true }); }
  };
  const send = (method, params) => new Promise((resolve) => { waiting[++id] = resolve; ws.send(JSON.stringify({ id, method, params })); setTimeout(() => resolve({ error: 'timeout' }), 15000); });
  const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : JSON.stringify(r); };
  await send('Runtime.enable'); await send('Page.enable'); await send('Console.enable'); await send('Network.enable');
  const origin = process.env.ORIGIN || 'http://localhost:' + servicePort;
  if (process.env.PRE) { await send('Page.navigate', { url: origin + '/robots.txt' }); await sleep(1500); await evaluate(fs.readFileSync(process.env.PRE, 'utf8')); }
  if (process.env.INIT) {
    const source = fs.readFileSync(process.env.INIT, 'utf8');
    await send('Page.addScriptToEvaluateOnLoad', { scriptSource: source }); await send('Page.addScriptToEvaluateOnNewDocument', { source });
  }
  await send('Page.navigate', { url: origin + '/tv?additionalDataUrl=' + encodeURIComponent(origin + '/dial/apps/YouTube') });
  await sleep(Number(process.env.LOAD || 14) * 1000);
  let n = 0;
  const shot = async (label) => {
    const state = await evaluate(`JSON.stringify({ hash: location.hash.slice(0, 80), guardian: window.guardianTube ? window.guardianTube.totals : null, tizentube: typeof window.queuedVideos, text: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 300) })`);
    const image = await send('Page.captureScreenshot', { format: 'png' });
    if (image.result) fs.writeFileSync(path.join(out, n + '-' + label + '.png'), Buffer.from(image.result.data, 'base64'));
    if (!process.env.QUIET || !n) console.log(chromium, n, label, state);
    n++;
  };
  const press = async (code, text) => {
    const event = { windowsVirtualKeyCode: code, nativeVirtualKeyCode: code };
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event });
    if (text) await send('Input.dispatchKeyEvent', { type: 'char', text, ...event });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  };
  await shot('start');
  for (const step of steps.split(',').filter(Boolean)) {
    const [kind, value] = [step.split(':')[0], step.slice(step.indexOf(':') + 1)];
    if (kind === 'type') for (const c of value) { await press(c.charCodeAt(0)); await sleep(150); }
    else if (kind === 'goto') await evaluate('location.hash = ' + JSON.stringify(value));
    else if (kind === 'reload') { await send('Page.reload'); await sleep(Number(process.env.LOAD || 14) * 1000); }
    else if (kind === 'until') { for (let i = 0; i < 40 && !(await evaluate('document.body.innerText.indexOf(' + JSON.stringify(value) + ') !== -1')); i++) await sleep(500); }
    else if (kind === 'wait') await sleep(Number(value) * 1000);
    else if (kind === 'eval') console.log(chromium, 'eval', await evaluate(fs.readFileSync(value, 'utf8')));
    else if (KEYS[kind]) await press(KEYS[kind]);
    else throw new Error('unknown step ' + step);
    await sleep(1200);
    await shot(step.replace(/[^\w]+/g, '_').slice(0, 40));
  }
  for (const m of [...new Set(messages)].slice(0, 12)) console.log(chromium, m);
  stop(); process.exit(0);
})().catch(quit);

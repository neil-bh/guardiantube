// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const nodeCrypto = require('node:crypto');
const GT = require('../clients/tizen/panel.js');

const crypto = nodeCrypto.webcrypto;
const A = GT.BACKUP_ALPHABET;
const ID = (c) => 'UC' + c.repeat(22);
const CODE = '7K3M9QXA2B4' + GT.backupCheck('7K3M9QXA2B4');

// A stand-in for the service, to the backup contract.
function service() {
  const rows = new Map(), calls = [];
  const fetch = (url, init) => {
    const body = JSON.parse(init.body), path = new URL(url).pathname;
    calls.push({ url, body, init });
    const answer = (status, json) => Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(json) });
    if (!/^[0-9a-f]{64}$/.test(body.id)) return answer(400, { error: 'bad id' });
    if (path === '/api/v1/backup') {
      if (body.data.length > 28000) return answer(413, { error: 'too large' });
      rows.set(body.id, body.data);
      return answer(200, { ok: true });
    }
    if (path === '/api/v1/backup/get') {
      return rows.has(body.id) ? answer(200, { ok: true, data: rows.get(body.id), updated: 1 }) : answer(404, { error: 'not found' });
    }
    if (path === '/api/v1/backup/delete') { rows.delete(body.id); return answer(200, { ok: true }); }
    return answer(404, { error: 'no such path' });
  };
  return { rows, calls, env: { fetch, url: 'https://pool.test', crypto } };
}

test('the code: 12 symbols without I L O U, the last one checks the other eleven', () => {
  assert.equal(A, '0123456789ABCDEFGHJKMNPQRSTVWXYZ');
  // sum((2i+1) * value_i) mod 32, worked by hand for a short case: only the first symbol counts here.
  assert.equal(GT.backupCheck('50000000000'), '5');
  assert.equal(GT.backupCheck('05000000000'), 'F'); // 3 * 5 = 15
  assert.equal(GT.backupCheck('0000000000Z'), A[(21 * 31) % 32]);
  for (let n = 0; n < 50; n++) {
    const code = GT.backupNewCode(crypto);
    assert.match(code, /^[3479ACDEFHJKMNPRTWXY]{12}$/, 'a new code has no look-alikes');
    assert.ok(GT.backupValid(code));
  }
  // A clear check symbol exists whatever the random bytes are.
  for (let k = 0; k < 256; k++) assert.match(GT.backupNewCode({ getRandomValues: (a) => a.map((x, i) => (k * (i + 1)) & 255) }), /^[3479ACDEFHJKMNPRTWXY]{12}$/);
  assert.ok(GT.backupValid('0123456789A' + GT.backupCheck('0123456789A')), 'an older code still opens');
  assert.notEqual(GT.backupNewCode(crypto), GT.backupNewCode(crypto));
  assert.equal(GT.backupClean(' 7k3m-9qxa 2b4c '), '7K3M9QXA2B4C');
  for (const bad of ['', CODE.slice(0, 11), CODE + '0', CODE.replace('7', 'I')]) assert.equal(GT.backupValid(bad), false, bad);
});

test('any single wrong symbol is caught by the check symbol', () => {
  for (let at = 0; at < 12; at++) {
    for (const s of A) {
      if (s === CODE[at]) continue;
      assert.equal(GT.backupValid(CODE.slice(0, at) + s + CODE.slice(at + 1)), false, at + s);
    }
  }
});

test('the ID and key come from PBKDF2-SHA-256, 100000 rounds, salt guardiantube-backup-v1', async () => {
  const want = nodeCrypto.pbkdf2Sync(CODE, 'guardiantube-backup-v1', 100000, 64, 'sha256');
  const made = await GT.backupDerive(crypto, CODE);
  assert.equal(made.id, want.subarray(0, 32).toString('hex'));
  assert.match(made.id, /^[0-9a-f]{64}$/);
  // The key is the last 32 bytes: what it locks opens with node's own AES-256-GCM.
  const data = Buffer.from(await GT.backupEncrypt(crypto, made.key, { v: 1, hello: 'é' }), 'base64');
  const open = nodeCrypto.createDecipheriv('aes-256-gcm', want.subarray(32), data.subarray(0, 12));
  open.setAuthTag(data.subarray(data.length - 16));
  const plain = Buffer.concat([open.update(data.subarray(12, data.length - 16)), open.final()]).toString('utf8');
  assert.deepEqual(JSON.parse(plain), { v: 1, hello: 'é' });
  assert.equal(made.key.length, 32);
});

test('locking and opening: round trip, a fresh IV each time, another code or a changed byte will not open', async () => {
  const mine = await GT.backupDerive(crypto, CODE), other = await GT.backupDerive(crypto, GT.backupNewCode(crypto));
  const payload = { v: 1, b: ['name ✓'], s: {} };
  const one = await GT.backupEncrypt(crypto, mine.key, payload), two = await GT.backupEncrypt(crypto, mine.key, payload);
  assert.notEqual(one, two);
  assert.match(one, /^[A-Za-z0-9+/]+=*$/);
  assert.deepEqual(await GT.backupDecrypt(crypto, mine.key, one), payload);
  await assert.rejects(GT.backupDecrypt(crypto, other.key, one), { outcome: 'damaged' });
  const bytes = Buffer.from(one, 'base64');
  bytes[20] ^= 1;
  await assert.rejects(GT.backupDecrypt(crypto, mine.key, bytes.toString('base64')), { outcome: 'damaged' });
  await assert.rejects(GT.backupDecrypt(crypto, mine.key, 'not base64 !!'), { outcome: 'damaged' });
});

const DEVICE = {
  pin: 'UUDD', allow: [ID('z')], allowNames: ['nice channel'], mode: 'blocklist', pausedUntil: 5, listUrl: 'https://x.test',
  block: [ID('a'), ID('b')], blockNames: ['loud one', 'bare name'],
  pairs: { [ID('a')]: 'loud one' }, tags: { [ID('a')]: 'violence_horror', 'loud one': 'violence_horror', [ID('b')]: 'made_up' },
  evidence: { [ID('a')]: 'abcdefghijk' }, videoOnly: { 'bare name': 'ABCDEFGHIJK' },
  categories: ['adult_themes'], ageBand: 'teen', useShared: false, share: true, unlockMinutes: 30, startMessage: false
};

test('what is backed up: blocks and settings; never the PIN, approvals, install ID or the code', () => {
  const payload = GT.backupPayload(DEVICE, false);
  assert.deepEqual(payload, { v: 1,
    b: [[ID('a'), 2, 'abcdefghijk', '', 'loud one'], [ID('b'), 'made_up'], ['loud one', 2], ['bare name', '', '', 'ABCDEFGHIJK']],
    s: { categories: ['adult_themes'], ageBand: 'teen', useShared: false, share: true, startMessage: false, unlockMinutes: 30 },
    shorts: false });
  const text = JSON.stringify(payload);
  for (const never of ['UUDD', ID('z'), 'nice channel', 'pausedUntil', 'x.test', 'install']) assert.ok(!text.includes(never), never);
  assert.deepEqual(GT.backupPayload({}, true), { v: 1, b: [], s: {}, shorts: true });
  assert.deepEqual(GT.backupPayload(null), { v: 1, b: [], s: {} });
});

test('a restore adds the backup\'s blocked channels to those here and takes its other settings', () => {
  const here = { pin: '1234', block: [ID('h'), ID('b')], blockNames: ['mine'], tags: { [ID('b')]: 'adult_themes' },
    allow: [ID('a'), ID('k')], allowNames: ['bare name'], categories: ['violence_horror'], unlockMinutes: 5, share: false };
  const before = JSON.stringify(here);
  const merged = GT.backupMerge(here, JSON.parse(JSON.stringify(GT.backupPayload(DEVICE, false))));
  assert.equal(JSON.stringify(here), before, 'input is not changed');
  const d = merged.device;
  assert.deepEqual(d.block, [ID('h'), ID('b'), ID('a')]);
  assert.deepEqual(d.blockNames, ['mine', 'loud one', 'bare name']);
  assert.equal(merged.added, 2, 'a channel and its own name count once; one already here is not new');
  assert.deepEqual(d.allow, [ID('k')], 'an approval here does not beat a restored block');
  assert.deepEqual(d.allowNames, []);
  assert.equal(d.tags[ID('b')], 'adult_themes', 'a category chosen here stays');
  assert.equal(d.tags[ID('a')], 'violence_horror');
  assert.equal(d.tags['loud one'], 'violence_horror');
  assert.equal(d.pairs[ID('a')], 'loud one');
  assert.equal(d.evidence[ID('a')], 'abcdefghijk');
  assert.equal(d.videoOnly['bare name'], 'ABCDEFGHIJK');
  assert.equal(d.pin, '1234', 'the PIN here is untouched');
  assert.deepEqual([d.categories, d.ageBand, d.useShared, d.share, d.unlockMinutes, d.startMessage],
    [['adult_themes'], 'teen', false, true, 30, false]);
  assert.equal(merged.shorts, false);
  // The rules that result block what both TVs blocked.
  const store = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  GT.saveDevice(store, d);
  const rules = GT.loadRules(store, null, 1);
  for (const id of [ID('h'), ID('b'), ID('a')]) assert.equal(GT.decide(id, rules), 'block');
  assert.equal(GT.decide(null, rules, 'Bare Name'), 'block');
});

test('a setting the backup did not have goes back to its default; a restore onto itself changes nothing', () => {
  const merged = GT.backupMerge({ categories: ['adult_themes'], ageBand: 'teen', share: true }, { v: 1, b: [], s: {} });
  assert.deepEqual(merged, { device: {}, added: 0, shorts: null });
  const again = GT.backupMerge(DEVICE, GT.backupPayload(DEVICE, true));
  assert.deepEqual(again.device, Object.assign({ shorts: true }, DEVICE));
  assert.equal(again.added, 0);
});

test('a payload this app does not understand is refused, and odd contents are dropped', () => {
  for (const bad of [null, {}, { v: 2, b: [] }, { v: 1 }, 'text']) assert.equal(GT.backupMerge({}, bad), null);
  const merged = GT.backupMerge({}, { v: 1, b: [7, [null], '', [ID('a'), 99, 'short', { x: 1 }, 5], ['Mixed Case']],
    s: { categories: 'all', unlockMinutes: 7, share: 'yes', ageBand: 5 } });
  assert.deepEqual(merged.device, { block: [ID('a')], blockNames: ['mixed case'] });
});

test('about 200 channels fit under the service limit; more is refused on the TV', async () => {
  const many = (n) => {
    const d = { block: [], blockNames: [], pairs: {}, tags: {}, evidence: {} };
    for (let i = 0; i < n; i++) {
      const id = 'UC' + String(i).padStart(22, 'x'), name = 'a channel name ' + String(i).padStart(4, '0');
      d.block.push(id); d.blockNames.push(name); d.pairs[id] = name;
      d.tags[id] = d.tags[name] = 'low_quality_synthetic'; d.evidence[id] = String(i).padStart(11, 'v');
    }
    return GT.backupPayload(d, true);
  };
  const s = service();
  assert.equal(await GT.backupSave(s.env, CODE, many(200)), 'saved');
  assert.ok([...s.rows.values()][0].length <= 28000);
  const calls = s.calls.length;
  assert.equal(await GT.backupSave(s.env, CODE, many(400)), 'too-big');
  assert.equal(s.calls.length, calls, 'nothing is sent');
});

test('save, load and delete against the service: the ID is never in an address, the code never leaves', async () => {
  const s = service(), payload = GT.backupPayload(DEVICE, true);
  assert.equal(await GT.backupSave(s.env, CODE, payload), 'saved');
  const made = await GT.backupDerive(crypto, CODE);
  assert.equal(s.calls[0].url, 'https://pool.test/api/v1/backup');
  assert.deepEqual(Object.keys(s.calls[0].body).sort(), ['data', 'id']);
  assert.equal(s.calls[0].body.id, made.id);
  assert.equal(s.calls[0].init.method, 'POST');
  assert.equal(s.calls[0].init.credentials, 'omit');
  assert.deepEqual(await GT.backupLoad(s.env, CODE), { outcome: 'ok', payload, updated: 1 });
  assert.equal(s.calls[1].url, 'https://pool.test/api/v1/backup/get');
  assert.deepEqual(s.calls[1].body, { id: made.id });
  const other = GT.backupNewCode(crypto);
  assert.deepEqual(await GT.backupLoad(s.env, other), { outcome: 'not-found' });
  assert.equal(await GT.backupRemove(s.env, CODE), 'deleted');
  assert.equal(s.calls[3].url, 'https://pool.test/api/v1/backup/delete');
  assert.deepEqual(await GT.backupLoad(s.env, CODE), { outcome: 'not-found' });
  const sent = JSON.stringify(s.calls.map((c) => [c.url, c.body]));
  for (const secret of [CODE, other, 'loud one', ID('a')]) assert.ok(!sent.includes(secret), secret);
  for (const c of s.calls) assert.ok(!c.url.includes(made.id));
});

test('what goes wrong has a name: offline, too many tries, too large, a backup that will not open', async () => {
  const env = (fetch) => ({ fetch, url: 'https://pool.test/', crypto });
  const status = (n) => env(() => Promise.resolve({ ok: false, status: n, json: () => Promise.resolve({ error: 'x' }) }));
  const offline = env(() => Promise.reject(new TypeError('Failed to fetch')));
  assert.equal(await GT.backupSave(offline, CODE, { v: 1 }), 'offline');
  assert.deepEqual(await GT.backupLoad(offline, CODE), { outcome: 'offline' });
  assert.equal(await GT.backupRemove(offline, CODE), 'offline');
  assert.equal(await GT.backupSave(status(429), CODE, { v: 1 }), 'busy');
  assert.deepEqual(await GT.backupLoad(status(429), CODE), { outcome: 'busy' });
  assert.equal(await GT.backupSave(status(413), CODE, { v: 1 }), 'too-big');
  assert.equal(await GT.backupSave(status(500), CODE, { v: 1 }), 'failed');
  assert.equal(await GT.backupRemove(status(404), CODE), 'deleted');
  assert.equal(await GT.backupSave({ fetch: offline.fetch, url: 'https://pool.test', crypto: {} }, CODE, { v: 1 }), 'no-random');
  assert.equal(await GT.backupSave({ url: 'https://pool.test', crypto }, CODE, { v: 1 }), 'unsupported');
  const junk = env(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, data: 'AAAA' }) }));
  assert.deepEqual(await GT.backupLoad(junk, CODE), { outcome: 'damaged' });
  const notJson = env(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new Error('html')) }));
  assert.deepEqual(await GT.backupLoad(notJson, CODE), { outcome: 'failed' });
  for (const o of ['offline', 'busy', 'not-found', 'too-big', 'unsupported', 'no-random', 'damaged', 'failed']) {
    for (const what of ['save', 'restore', 'delete']) assert.ok(GT.backupMessage(o, what).length > 10, o);
  }
  assert.match(GT.backupMessage('busy', 'restore'), /Too many tries/);
  assert.match(GT.backupMessage('offline', 'restore'), /No connection/);
});

test('saving by itself: only when on, only when the list changed, and a failed try waits', () => {
  assert.equal(GT.backupDue({}, 'h1', 0), false);
  assert.equal(GT.backupDue({ code: CODE, auto: false, hash: 'h0' }, 'h1', 0), false);
  assert.equal(GT.backupDue({ code: CODE, hash: 'h1' }, 'h1', 0), false);
  assert.equal(GT.backupDue({ code: CODE, hash: 'h0' }, 'h1', 0), true);
  const failed = { code: CODE, hash: 'h0', tried: 'h1', retry: 1000 };
  assert.equal(GT.backupDue(failed, 'h1', 999), false);
  assert.equal(GT.backupDue(failed, 'h1', 1000), true);
  assert.equal(GT.backupDue(failed, 'h2', 999), true, 'a new change is tried at once');
  assert.ok(GT.backupWait('busy') > GT.backupWait('offline'));
});

// ---- Typing the code with a remote ----
const press = (state, keys) => keys.reduce((r, k) => GT.keypadKey(r.state, k), { state, submit: false });
const at = (s) => (s.row >= 1 && s.row <= 4 ? GT.KEYPAD[s.row - 1][s.col] : s.row === 0 ? 'code' : 'delete');

test('the keypad is QWERTY, holds every symbol once and moving wraps round every edge', () => {
  assert.deepEqual(GT.KEYPAD, ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']);
  assert.equal([...GT.KEYPAD.join('')].sort().join(''), [...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'].sort().join(''));
  let s = GT.keypadNew('');
  assert.equal(at(s), '1');
  assert.equal(at(press(s, ['LEFT']).state), '0');
  assert.equal(at(press(s, ['LEFT', 'RIGHT']).state), '1');
  assert.equal(at(press(s, ['DOWN', 'DOWN', 'DOWN']).state), 'Z');
  assert.equal(at(press(s, ['DOWN', 'DOWN', 'DOWN', 'DOWN']).state), 'delete');
  assert.equal(at(press(s, ['DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN']).state), 'code');
  assert.equal(at(press(s, ['DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN']).state), '1');
  assert.equal(at(press(s, ['UP']).state), 'code');
  assert.equal(at(press(s, ['UP', 'UP']).state), 'delete');
  assert.equal(at(press(s, ['RIGHT', 'UP', 'UP', 'UP']).state), 'X', 'the column is kept across Delete and the code');
});

test('OK types the marked symbol; number and letter buttons type directly; the 12th symbol submits', () => {
  let r = press(GT.keypadNew(''), ['RIGHT', 'OK', 'DOWN', 'OK', '5', 'K']);
  assert.equal(r.state.entry, '2W5K');
  assert.equal(r.submit, false);
  assert.equal(press(r.state, ['I']).state.entry, '2W5K', 'I is not in the alphabet');
  // The dimmed keys do nothing when pressed with OK either.
  assert.equal(press(GT.keypadNew(''), ['DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK']).state.entry, '', 'O is dimmed');
  r = press(GT.keypadNew(CODE.slice(0, 11)), [CODE[11]]);
  assert.deepEqual([r.state.entry, r.submit], [CODE, true]);
  // Complete: another press changes nothing and asks again (the retry after "no connection").
  r = press(r.state, ['OK']);
  assert.deepEqual([r.state.entry, r.submit], [CODE, true]);
  assert.equal(press(r.state, ['7']).state.entry, CODE);
});

test('Delete removes the last symbol; a kept entry comes back cleaned', () => {
  const r = press(GT.keypadNew('12'), ['UP', 'UP', 'OK']);
  assert.equal(at(r.state), 'delete');
  assert.equal(r.state.entry, '1');
  assert.equal(press(r.state, ['OK', 'OK', 'OK']).state.entry, '');
  assert.deepEqual(GT.keypadNew('7k3m-9qIx!').entry, '7K3M9QX');
  assert.equal(GT.keypadNew(CODE + 'ZZZ').entry, CODE);
  assert.equal(GT.keypadNew(null).entry, '');
});

test('one wrong symbol is fixed in place: up to the code, mark it, pick the right one', () => {
  const wrong = CODE.slice(0, 2) + (CODE[2] === 'Z' ? 'Y' : 'Z') + CODE.slice(3);
  let s = GT.keypadNew(wrong);
  assert.equal(GT.backupValid(s.entry), false);
  // Up to the code row; the mark starts at the end and wraps, so three symbols in is three presses of Right.
  let r = press(s, ['UP', 'RIGHT', 'RIGHT', 'RIGHT']);
  assert.equal(r.state.caret, 2);
  assert.equal(GT.keypadView(r.state).boxes.findIndex((b) => b.on), 2);
  r = press(r.state, [CODE[2]]);
  assert.deepEqual([r.state.entry, r.state.caret, r.submit], [CODE, 12, true]);
  // Delete at a mark removes the marked symbol.
  r = press(GT.keypadNew('1234'), ['UP', 'LEFT', 'LEFT', 'UP', 'OK']);
  assert.deepEqual([r.state.entry, r.state.caret], ['124', 2]);
});

test('the view: twelve code boxes, fixed rows of keys, one highlight', () => {
  const view = GT.keypadView(press(GT.keypadNew('7K3M9'), ['DOWN', 'RIGHT']).state);
  assert.equal(view.boxes.length, 12);
  assert.equal(view.boxes.map((b) => b.ch).join(''), '7K3M9');
  assert.deepEqual(view.rows.map((r) => r.length), [10, 10, 9, 7, 2]);
  assert.deepEqual(view.rows.flat().filter((k) => k.on).map((k) => k.label), ['W']);
  assert.deepEqual(view.rows.flat().filter((k) => k.off).map((k) => k.label).sort(), ['I', 'L', 'O', 'U'], 'letters not in a code do nothing');
  const top = GT.keypadView(press(GT.keypadNew('12'), ['UP']).state);
  assert.equal(top.rows.flat().filter((k) => k.on).length, 0);
  assert.equal(top.boxes.findIndex((b) => b.on), 2);
});

test('from the last letter row the remote reaches Delete and Clear all, and moves on', () => {
  let r = press(GT.keypadNew('123'), ['DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'DOWN']);
  assert.equal(at(r.state), 'delete');
  const labels = (s) => GT.keypadView(s).rows.flat().filter((k) => k.on).map((k) => k.label);
  assert.deepEqual(labels(r.state), ['Clear all']);
  assert.equal(press(r.state, ['OK']).state.entry, '');
  assert.deepEqual(labels(press(r.state, ['LEFT']).state), ['Delete']);
  assert.equal(press(r.state, ['LEFT', 'OK']).state.entry, '12');
  assert.equal(at(press(r.state, ['DOWN']).state), 'code');
});

test('presses needed to type a code with arrows and OK only', () => {
  // The shortest way between two symbols, with wrap-round, plus OK.
  const where = (ch) => { const r = GT.KEYPAD.findIndex((line) => line.includes(ch)); return [r + 1, GT.KEYPAD[r].indexOf(ch)]; };
  const cost = (code) => {
    let [row, col] = [1, 0], total = 0;
    for (const ch of code) {
      const [r, c] = where(ch);
      // Walk the real keypad: rows first, then along the row.
      let state = { entry: '', caret: 0, row, col };
      const go = (k) => { state = GT.keypadKey(state, k).state; total++; };
      while (state.row !== r) go((state.row - r + 6) % 6 <= 3 ? 'UP' : 'DOWN');
      const len = GT.KEYPAD[r - 1].length;
      while (state.col !== c) go((state.col - c + len) % len <= len / 2 ? 'LEFT' : 'RIGHT');
      total++;
      [row, col] = [r, c];
    }
    return total;
  };
  // Check the sum against the keypad itself for one code.
  let s = GT.keypadNew(''), presses = 0, result;
  for (const ch of CODE) {
    const [r, c] = where(ch);
    while (s.row !== r) { const up = (s.row - r + 6) % 6 <= 3; s = GT.keypadKey(s, up ? 'UP' : 'DOWN').state; presses++; }
    const len = GT.KEYPAD[r - 1].length;
    while (s.col !== c) { s = GT.keypadKey(s, (s.col - c + len) % len <= len / 2 ? 'LEFT' : 'RIGHT').state; presses++; }
    result = GT.keypadKey(s, 'OK'); s = result.state; presses++;
  }
  assert.deepEqual([s.entry, result.submit, presses], [CODE, true, cost(CODE)]);
  let total = 0, worst = 0;
  for (let n = 0; n < 2000; n++) { const k = cost(GT.backupNewCode(crypto)); total += k; worst = Math.max(worst, k); }
  const mean = total / 2000;
  console.log('keypad presses for a 12-symbol code: mean ' + mean.toFixed(1) + ', worst of 2000 ' + worst);
  assert.ok(mean < 55 && worst <= 12 * 8, mean + ' ' + worst);
});

test('the menu: one row on the first page, off by default, parent only', () => {
  const ids = (s, parent, menu) => GT.settingsRows(s, 'a', parent, 0, menu).map((r) => r.id);
  assert.ok(!ids({}, true).includes('menu-backup'), 'no service address, no backup');
  const main = GT.settingsRows({ poolOn: true }, 'a', true, 0);
  assert.equal(main.length, 6);
  assert.equal(main.find((r) => r.id === 'menu-backup').subtitle, 'Off');
  assert.equal(GT.settingsRows({ poolOn: true, backup: { on: true } }, 'a', true, 0).find((r) => r.id === 'menu-backup').subtitle, 'On');
  assert.deepEqual(ids({ backup: { supported: true } }, true, 'backup'), ['bk-on', 'bk-restore']);
  assert.deepEqual(ids({ backup: { supported: true, on: true, auto: true } }, true, 'backup'),
    ['bk-code', 'bk-auto', 'bk-now', 'bk-restore', 'bk-delete']);
  assert.deepEqual(ids({ backup: { supported: true, on: true } }, false, 'backup'), ['parentonly']);
  assert.deepEqual(ids({ backup: { supported: false } }, true, 'backup'), ['parentonly']);
  assert.deepEqual(ids({ backup: { supported: true, create: false } }, true, 'backup'), ['bk-nocreate', 'bk-restore']);
  const on = GT.settingsRows({ backup: { supported: true, on: true, auto: false, note: 'Saved 16/12 at 14:05' } }, 'a', true, 0, 'backup');
  assert.equal(on.find((r) => r.id === 'bk-auto').box, 'off');
  assert.equal(on.find((r) => r.id === 'bk-now').subtitle, 'Saved 16/12 at 14:05');
  assert.equal(GT.MENUS.backup, 'Backup and restore');
});

test('D and R can be typed, and a channel named like an object property is still backed up', () => {
  let s = GT.keypadNew('');
  for (const k of ['D', 'R']) s = GT.keypadKey(s, k).state;
  assert.equal(s.entry, 'DR');
  assert.deepEqual(GT.backupPayload({ blockNames: ['constructor', 'tostring'] }).b, ['constructor', 'tostring']);
});

// ---- The word keyboard ----
const typeWord = (keys, entry = '') => press(GT.keypadNew(entry, 'text'), keys);
test('word mode: QWERTY, Space then Delete and Clear all side by side, Add finishes', () => {
  const view = GT.keypadView(GT.keypadNew('', 'text'));
  assert.deepEqual(view.rows[4].map((k) => k.label), ['Shift', 'Space', 'Delete', 'Clear all', 'Add']);
  assert.equal(view.rows.flat().filter((k) => k.off).length, 0);
  assert.equal(view.text, '');
  let r = typeWord(['C', 'R', 'U', 'S', 'H']);
  assert.equal(r.state.entry, 'crush');
  assert.equal(r.submit, false);
  r = press(r.state, ['DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK']);
  assert.deepEqual([r.state.entry, r.submit], ['crush', true], 'Add on a non-empty word');
  assert.equal(typeWord(['DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'OK']).submit, false, 'Add on nothing does nothing');
});

test('word mode: space rules, Delete, Clear all, editing at the mark, length limit', () => {
  let r = typeWord([' ', 'A', ' ', ' ', 'B']);
  assert.equal(r.state.entry, 'a b', 'no leading or double space');
  // Delete: row 5, column 1.
  const del = ['DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'OK'];
  r = press(GT.keypadNew('fancy', 'text'), del);
  assert.equal(r.state.entry, 'fanc');
  r = press(GT.keypadNew('fancy', 'text'), ['UP', 'UP', 'LEFT', 'LEFT', 'X']);
  assert.equal(r.state.entry, 'fanxcy', 'typing inserts at the mark');
  assert.equal(press(GT.keypadNew('fancy', 'text'), ['DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'OK']).state.entry, '', 'Clear all');
  const long = 'a'.repeat(24);
  assert.equal(press(GT.keypadNew(long, 'text'), ['B']).state.entry, long);
  assert.equal(GT.keypadNew('Hi! There', 'text').entry, 'Hi There', 'case is kept; blocking is case-blind');
});

test('Shift: once = next letter capital, again = lock, again = off; code mode has no Shift', () => {
  const shift = ['DOWN', 'DOWN', 'DOWN', 'OK'];   // row 5, column 0
  let r = typeWord(shift);
  assert.equal(r.state.shift, 1);
  let view = GT.keypadView(r.state).rows[4][0];
  assert.deepEqual([view.label, view.active], ['Shift', true], 'shown highlighted while waiting');
  r = press(r.state, ['UP', 'UP', 'UP', 'UP', 'A', 'b']);
  assert.equal(r.state.entry, 'Ab', 'only the first letter after Shift is a capital');
  assert.equal(r.state.shift, 0);
  r = press(GT.keypadNew('', 'text'), [...shift, 'OK']);
  assert.equal(r.state.shift, 2, 'pressed again while active: locked');
  view = GT.keypadView(r.state).rows[4][0];
  assert.deepEqual([view.label, view.active], ['Caps', true]);
  r = press(r.state, ['K', 'I', ' ', '7', 'M']);
  assert.equal(r.state.entry, 'KI 7M', 'locked: every letter');
  r = press(GT.keypadNew('', 'text'), [...shift, 'OK', 'OK']);
  assert.equal(r.state.shift, 0, 'third press: off');
  assert.equal(GT.keypadView(r.state).rows[4][0].active, false);
  assert.equal(GT.keypadNew('', 'text').shift, 0);
  assert.equal(press(GT.keypadNew('', 'text'), ['k']).state.entry, 'k', 'a plain letter is lower case');
  assert.deepEqual(GT.KEYPAD_ACTIONS.code, ['Delete', 'Clear all']);
  assert.equal(GT.keypadKey(GT.keypadNew('', 'code'), 'K').state.entry, 'K');
});

test('an unchanged backup is saved again after 30 days, once a start and a day at most', () => {
  const DAY = 24 * 60 * 60 * 1000, T = 2e12, st = { code: CODE, hash: 'h1', saved: T };
  assert.equal(GT.backupRefreshDue(st, T + 30 * DAY, 0), false);
  assert.equal(GT.backupRefreshDue(st, T + 30 * DAY + 1, 0), true);
  assert.equal(GT.backupRefreshDue({ ...st, auto: false }, T + 40 * DAY, 0), false);
  assert.equal(GT.backupRefreshDue({ hash: 'h1', saved: T }, T + 40 * DAY, 0), false, 'backup is off');
  assert.equal(GT.backupRefreshDue({ code: CODE, hash: 'h1' }, T + 40 * DAY, 0), false, 'never saved: the ordinary save handles it');
  assert.equal(GT.backupRefreshDue({ ...st, retry: T + 41 * DAY }, T + 40 * DAY, 0), false, 'a failed try waits for its retry time');
  assert.equal(GT.backupRefreshDue(st, T + 40 * DAY, T + 40 * DAY - 1000), false, 'tried already since the start');
  assert.equal(GT.backupRefreshDue(st, T + 41 * DAY, T + 40 * DAY), true, 'a day later');
  // A clock set years ahead: one save sets `saved` to that time, so nothing more is due; set back again, nothing is due.
  assert.equal(GT.backupRefreshDue({ ...st, saved: T + 4000 * DAY }, T + 4000 * DAY + 60000, T + 4000 * DAY), false);
  // The clock set back again: "saved in the future" is of unknown age, so it is saved once (which sets `saved` to now).
  assert.equal(GT.backupRefreshDue({ ...st, saved: T + 4000 * DAY }, T + 50 * DAY, 0), true);
  assert.equal(GT.backupRefreshDue({ ...st, saved: T + 4000 * DAY }, T + 50 * DAY, T + 50 * DAY - 5000), false, 'once a start and a day');
  assert.equal(GT.backupRefreshDue({ ...st, saved: T + 50 * DAY + 3600e3 }, T + 50 * DAY, 0), false, 'an hour ahead is only a clock correction');
  assert.equal(GT.backupRefreshDue(null, T, 0), false);
});

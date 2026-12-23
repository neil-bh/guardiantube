// SPDX-License-Identifier: GPL-3.0-only
// A TV without crypto.subtle (or with one that fails) does the same sums in plain script: known answers, and both
// directions of exchange with node's own WebCrypto.
const test = require('node:test');
const assert = require('node:assert');
const nodeCrypto = require('node:crypto');
const YTG = require('../clients/tizen/panel.js');

const crypto = nodeCrypto.webcrypto;
const CODE = '7K3M9QXA2B4' + YTG.backupCheck('7K3M9QXA2B4');
const ID = 'UC' + 'a'.repeat(22);
const DEVICE = { block: [ID], blockNames: ['loud one'], pairs: { [ID]: 'loud one' }, tags: { [ID]: 'violence_horror' },
  evidence: { [ID]: 'abcdefghijk' }, categories: ['adult_themes'], unlockMinutes: 30 };
const hexOf = (b) => Buffer.from(b).toString('hex');

const random = { getRandomValues: (a) => crypto.getRandomValues(a) }; // random numbers, but no subtle
const failing = { getRandomValues: random.getRandomValues, subtle: {
  importKey: () => Promise.reject(new Error('NotSupportedError')), deriveBits: () => { throw new Error('no'); } } };
const throwing = { getRandomValues: random.getRandomValues, webkitSubtle: { importKey() { throw new Error('old engine'); } } };

function service() {
  const rows = new Map(), calls = [];
  const fetch = (url, init) => {
    const body = JSON.parse(init.body), path = new URL(url).pathname;
    calls.push({ url, body, init });
    const answer = (status, json) => Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(json) });
    if (path === '/api/v1/backup') { rows.set(body.id, body.data); return answer(200, { ok: true }); }
    if (path === '/api/v1/backup/get') {
      return rows.has(body.id) ? answer(200, { ok: true, data: rows.get(body.id), updated: 1 }) : answer(404, { error: 'not found' });
    }
    rows.delete(body.id);
    return answer(200, { ok: true });
  };
  return { rows, calls, env: { fetch, url: 'https://pool.test', crypto } };
}

test('plain-script SHA-256, HMAC and PBKDF2 give the published answers', () => {
  const P = YTG.pure, b = (t) => Buffer.from(t);
  assert.equal(hexOf(P.sha256(b('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(hexOf(P.sha256(b(''))), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(hexOf(P.sha256(b('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  // RFC 4231, cases 2 and 6 (a key longer than a block).
  assert.equal(hexOf(P.hmac(b('Jefe'), b('what do ya want for nothing?'))),
    '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  assert.equal(hexOf(P.hmac(Buffer.alloc(131, 0xaa), b('Test Using Larger Than Block-Size Key - Hash Key First'))),
    '60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54');
  // RFC 7914, section 11.
  assert.equal(hexOf(P.pbkdf2Sync(b('passwd'), b('salt'), 1, 64)),
    '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783');
  assert.equal(hexOf(P.pbkdf2Sync(b('password'), b('salt'), 4096, 32)),
    'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a');
  for (const n of [55, 56, 63, 64, 65, 200]) {
    const m = nodeCrypto.randomBytes(n);
    assert.equal(hexOf(P.sha256(m)), nodeCrypto.createHash('sha256').update(m).digest('hex'), 'length ' + n);
  }
});

test('plain-script AES-256-GCM gives the published answers and refuses changed text', () => {
  const P = YTG.pure, h = (t) => Buffer.from(t, 'hex');
  // The GCM specification's test cases 13, 14 and 15 (256-bit key, 96-bit IV, no extra data).
  assert.equal(hexOf(P.gcmEncrypt(Buffer.alloc(32), Buffer.alloc(12), Buffer.alloc(0))), '530f8afbc74536b9a963b4f1c4cb738b');
  assert.equal(hexOf(P.gcmEncrypt(Buffer.alloc(32), Buffer.alloc(12), Buffer.alloc(16))),
    'cea7403d4d606b6e074ec5d3baf39d18' + 'd0d1c8a799996bf0265b98b5d48ab919');
  const key = h('feffe9928665731c6d6a8f9467308308feffe9928665731c6d6a8f9467308308'), iv = h('cafebabefacedbaddecaf888');
  const plain = h('d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b391aafd255');
  const sealed = '522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f662898015ad' +
    'b094dac5d93471bdec1a502270e3cc6c';
  assert.equal(hexOf(P.gcmEncrypt(key, iv, plain)), sealed);
  assert.equal(hexOf(P.gcmDecrypt(key, iv, h(sealed))), hexOf(plain));
  for (const at of [0, 30, 64, 79]) {
    const bad = h(sealed);
    bad[at] ^= 0x80;
    assert.equal(P.gcmDecrypt(key, iv, bad), null, 'byte ' + at);
  }
  assert.equal(P.gcmDecrypt(key, iv, h(sealed).subarray(0, 15)), null);
  for (const n of [1, 15, 17, 33, 5000]) {
    const k = nodeCrypto.randomBytes(32), v = nodeCrypto.randomBytes(12), m = nodeCrypto.randomBytes(n);
    const c = nodeCrypto.createCipheriv('aes-256-gcm', k, v);
    assert.equal(hexOf(P.gcmEncrypt(k, v, m)), hexOf(Buffer.concat([c.update(m), c.final(), c.getAuthTag()])), 'length ' + n);
  }
});

test('with no crypto.subtle the ID and key are byte for byte the same; a failing or throwing one falls back too', async () => {
  const want = nodeCrypto.pbkdf2Sync(CODE, 'guardiantube-backup-v1', 100000, 64, 'sha256');
  const own = await YTG.backupDerive(crypto, CODE);
  for (const [name, c] of [['none', random], ['rejects', failing], ['throws', throwing], ['no random', {}]]) {
    const made = await YTG.backupDerive(c, CODE);
    assert.equal(made.id, want.subarray(0, 32).toString('hex'), name);
    assert.equal(hexOf(made.key), want.subarray(32).toString('hex'), name);
    assert.equal(made.id + hexOf(made.key), own.id + hexOf(own.key), name);
  }
});

test('the 100000 rounds run in short turns, so the screen is never frozen', async () => {
  let turns = 0, longest = 0, last = Date.now();
  const defer = (fn) => { turns++; longest = Math.max(longest, Date.now() - last); setTimeout(() => { last = Date.now(); fn(); }, 0); };
  const made = await YTG.backupDerive(random, CODE, defer);
  assert.match(made.id, /^[0-9a-f]{64}$/);
  assert.ok(turns >= 2, 'yielded ' + turns + ' times');
  assert.ok(longest < 250, 'longest turn ' + longest + ' ms');
});

test('a backup made without crypto.subtle opens with it, and the other way round', async () => {
  const payload = YTG.backupPayload(DEVICE, true);
  const k = await YTG.backupDerive(crypto, CODE);
  const pureMade = await YTG.backupEncrypt(random, k.key, payload), ownMade = await YTG.backupEncrypt(crypto, k.key, payload);
  assert.equal(pureMade.length, ownMade.length);
  assert.deepEqual(await YTG.backupDecrypt(crypto, k.key, pureMade), payload);
  assert.deepEqual(await YTG.backupDecrypt(random, k.key, ownMade), payload);
  assert.deepEqual(await YTG.backupDecrypt({}, k.key, ownMade), payload, 'opening needs no random numbers');
  assert.deepEqual(await YTG.backupDecrypt(failing, k.key, ownMade), payload);
  assert.deepEqual(await YTG.backupDecrypt(throwing, k.key, pureMade), payload);
  // And straight against node's WebCrypto, with none of our code on the other side.
  const key = await crypto.subtle.importKey('raw', k.key, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const bytes = Buffer.from(pureMade, 'base64');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12));
  assert.deepEqual(JSON.parse(Buffer.from(plain).toString('utf8')), payload);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const theirs = Buffer.concat([iv, Buffer.from(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, Buffer.from(JSON.stringify(payload))))]);
  assert.deepEqual(await YTG.backupDecrypt(random, k.key, theirs.toString('base64')), payload);
  // Another code, or one changed byte, still will not open.
  const other = await YTG.backupDerive(random, YTG.backupNewCode(random));
  await assert.rejects(YTG.backupDecrypt(random, other.key, ownMade), { outcome: 'damaged' });
  bytes[40] ^= 1;
  await assert.rejects(YTG.backupDecrypt(random, k.key, bytes.toString('base64')), { outcome: 'damaged' });
});

test('our own base64 matches the standard one at every length', async () => {
  const k = await YTG.backupDerive(crypto, CODE);
  for (const text of ['', 'a', 'ab', 'abc', 'abcd', 'x'.repeat(301)]) {
    const data = await YTG.backupEncrypt(random, k.key, { v: 1, t: text });
    assert.equal(Buffer.from(data, 'base64').toString('base64'), data);
    assert.deepEqual(await YTG.backupDecrypt(random, k.key, data), { v: 1, t: text });
  }
});

test('whole round trip between two kinds of TV through the service, both ways', async () => {
  const s = service(), payload = YTG.backupPayload(DEVICE, false);
  const old = { fetch: s.env.fetch, url: s.env.url, crypto: random }, modern = s.env;
  assert.equal(await YTG.backupSave(old, CODE, payload), 'saved');
  assert.deepEqual((await YTG.backupLoad(modern, CODE)).payload, payload);
  const second = YTG.backupNewCode(random);
  assert.equal(await YTG.backupSave(modern, second, payload), 'saved');
  assert.deepEqual((await YTG.backupLoad(old, second)).payload, payload);
  assert.equal(await YTG.backupRemove(old, second), 'deleted');
  assert.deepEqual(await YTG.backupLoad(modern, second), { outcome: 'not-found' });
});

test('no safe random numbers: this TV can restore a backup but never makes one (no Math.random)', async () => {
  const s = service(), payload = YTG.backupPayload(DEVICE, true);
  assert.equal(YTG.backupCan(crypto), 'all');
  assert.equal(YTG.backupCan(random), 'all');
  assert.equal(YTG.backupCan({}), 'restore');
  assert.equal(YTG.backupCan(null), 'restore');
  assert.equal(await YTG.backupSave(s.env, CODE, payload), 'saved');
  const none = { fetch: s.env.fetch, url: s.env.url, crypto: null }, calls = s.calls.length;
  const real = Math.random;
  Math.random = () => { throw new Error('Math.random must not be used'); };
  try {
    assert.equal(await YTG.backupSave(none, CODE, payload), 'no-random');
    assert.equal(s.calls.length, calls, 'nothing is sent');
    assert.deepEqual((await YTG.backupLoad(none, CODE)).payload, payload);
    assert.throws(() => YTG.backupNewCode(null));
  } finally {
    Math.random = real;
  }
  assert.match(YTG.backupMessage('no-random', 'save'), /cannot create a backup.*can still restore/);
});

test('without fetch the same calls go over XMLHttpRequest; with neither there is a clear answer, not a crash', async () => {
  const s = service();
  class XHR {
    open(method, url) { this.method = method; this.url = url; this.headers = {}; }
    setRequestHeader(k, v) { this.headers[k] = v; }
    send(body) {
      if (XHR.offline) return setTimeout(() => this.onerror(), 0);
      s.env.fetch(this.url, { method: this.method, headers: this.headers, body }).then((r) => r.json().then((j) => {
        this.status = r.status; this.responseText = JSON.stringify(j); this.onload();
      }));
    }
  }
  const env = { fetch: YTG.backupFetch({ XMLHttpRequest: XHR }), url: 'https://pool.test', crypto: random };
  const payload = YTG.backupPayload(DEVICE, true);
  assert.equal(await YTG.backupSave(env, CODE, payload), 'saved');
  assert.equal(s.calls[0].init.headers['content-type'], 'application/json');
  assert.equal(s.calls[0].init.method, 'POST');
  assert.deepEqual((await YTG.backupLoad(env, CODE)).payload, payload);
  assert.deepEqual(await YTG.backupLoad(env, YTG.backupNewCode(random)), { outcome: 'not-found' });
  XHR.offline = true;
  assert.equal(await YTG.backupSave(env, CODE, payload), 'offline');
  assert.equal(YTG.backupFetch({}), null);
  assert.equal(YTG.backupFetch(null), null);
  assert.equal(await YTG.backupSave({ fetch: null, url: 'https://pool.test', crypto }, CODE, payload), 'unsupported');
  let seen = null;
  const own = YTG.backupFetch({ fetch(url, init) { seen = [url, init]; return Promise.resolve('r'); } });
  assert.equal(await own('u', { a: 1 }), 'r');
  assert.deepEqual(seen, ['u', { a: 1 }]);
});

test('an engine with no Promise or typed arrays: the files still load and say "not supported"', () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
  const dir = path.join(__dirname, '../clients/tizen');
  const source = ['../../core/rules.js', 'loader.js', 'purecrypto.js', 'backup.js']
    .map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;');
  const bare = vm.createContext({ console });
  vm.runInContext('Promise = undefined; Uint8Array = undefined; Int32Array = undefined;\n' + source, bare);
  assert.equal(vm.runInContext('YTG.backupCan({ getRandomValues: function () {} })', bare), 'none');
  assert.equal(vm.runInContext('YTG.backupFetch({ fetch: function () {} })', bare), null);
  assert.equal(vm.runInContext('var got; YTG.backupSave({}, "X", {}).then(function (o) { got = o; }); got', bare), 'unsupported');
  assert.equal(vm.runInContext('YTG.backupLoad({}, "X").then(function (o) { got = o.outcome; }); got', bare), 'unsupported');
  assert.equal(vm.runInContext('YTG.backupRemove({}, "X").then(function (o) { got = o + "!"; }); got', bare), 'unsupported!');
  // Typed arrays but no Promise.
  const half = vm.createContext({ console });
  vm.runInContext('Promise = undefined;\n' + source, half);
  assert.equal(vm.runInContext('YTG.backupCan({ getRandomValues: function () {} })', half), 'none');
  assert.equal(vm.runInContext('YTG.backupValid(YTG.backupNewCode({ getRandomValues: function (a) { return a; } }))', half), true);
});

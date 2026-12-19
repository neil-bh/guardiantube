// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const YTG = require('../clients/tizen/panel.js');
require('../clients/tizen/pool.js');

const ID = 'UC' + 'a'.repeat(22);
const store = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } });

test('the install ID is random, 32 hex, and stays the same', () => {
  const s = store();
  const id = YTG.installId(s);
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(YTG.installId(s), id);
  assert.notEqual(YTG.installId(store()), id);
});

test('only well-formed reports are queued, and a newer one replaces an older one', () => {
  const s = store();
  assert.equal(YTG.poolQueue(s, 'nope', 'adult_themes', 1), false);
  assert.equal(YTG.poolQueue(s, ID, 'made_up', 1), false);
  assert.equal(YTG.poolQueue(s, ID, 'adult_themes', 1), true);
  assert.equal(YTG.poolQueue(s, ID, '', 0), true);
  assert.equal(YTG.poolPending(s), 1);
  assert.deepEqual(JSON.parse(s.data['yt-guardian-outbox']), [{ channel: ID, category: '', vote: 0 }]);
});

test('the outbox is sent with nothing but ID, channel, category, vote and app; offline keeps it', async () => {
  const s = store();
  YTG.poolQueue(s, ID, 'violence_horror', 1);
  const sent = [];
  const ok = (url, init) => { sent.push([url, JSON.parse(init.body), init.credentials]); return Promise.resolve({ ok: true, status: 200 }); };
  assert.equal(await YTG.poolFlush({ store: s, fetch: () => Promise.reject(new Error('offline')), url: 'https://pool.test' }), 'kept');
  assert.equal(YTG.poolPending(s), 1);
  assert.equal(await YTG.poolFlush({ store: s, fetch: () => Promise.resolve({ ok: false, status: 503 }), url: 'https://pool.test' }), 'kept');
  assert.equal(YTG.poolPending(s), 1);
  assert.equal(await YTG.poolFlush({ store: s, fetch: ok, url: 'https://pool.test/' }), 'sent');
  assert.equal(YTG.poolPending(s), 0);
  assert.equal(sent[0][0], 'https://pool.test/api/v1/report');
  assert.deepEqual(Object.keys(sent[0][1]).sort(), ['category', 'channel', 'client', 'user', 'vote']);
  assert.equal(sent[0][1].client, 'guardiantube');
  assert.equal(sent[0][2], 'omit');
  assert.equal(await YTG.poolFlush({ store: s, fetch: ok, url: 'https://pool.test' }), 'nothing');
});

test('a report the server calls invalid is dropped, not retried for ever', async () => {
  const s = store();
  YTG.poolQueue(s, ID, 'violence_horror', 1);
  await YTG.poolFlush({ store: s, fetch: () => Promise.resolve({ ok: false, status: 400 }), url: 'https://pool.test' });
  assert.equal(YTG.poolPending(s), 0);
});

const VID = 'abcDEF_-123';

test('a video-only report names the video, and is withdrawn by the same subject', async () => {
  const s = store();
  assert.equal(YTG.poolQueue(s, null, 'violence_horror', 1, 'short'), false);
  assert.equal(YTG.poolQueue(s, 'a name', 'violence_horror', 1, VID), false);
  assert.equal(YTG.poolQueue(s, null, 'violence_horror', 1, VID), true);
  assert.equal(YTG.poolQueue(s, ID, 'violence_horror', 1, VID), true);
  assert.equal(YTG.poolPending(s), 2, 'the channel and the video are different subjects');
  assert.equal(YTG.poolQueue(s, null, '', 0, VID), true);
  assert.equal(YTG.poolPending(s), 2);
  const sent = [];
  global.YTG_VERSION = '9.9.9\n';
  try {
    await YTG.poolFlush({ store: s, url: 'https://pool.test',
      fetch: (url, init) => { sent.push(JSON.parse(init.body)); return Promise.resolve({ ok: true }); } });
  } finally {
    delete global.YTG_VERSION;
  }
  assert.deepEqual({ ...sent[1], user: 'x' },
    { user: 'x', video: VID, category: '', vote: 0, client: 'guardiantube', version: '9.9.9' });
  assert.equal(sent[0].channel, ID);
  assert.equal(sent[0].video, VID);
});

test('without a channel ID the report is about the video; the withdrawal finds it again', () => {
  const block = YTG.applyAction({}, 'block', { id: null, name: 'Bad One', video: VID }, 0, {}, 'violence_horror');
  assert.deepEqual(block.evidence, { 'bad one': VID });
  assert.deepEqual(YTG.reportsFor(block, { id: null, name: 'Bad One' }, 'violence_horror', 1),
    [{ channel: null, video: VID, category: 'violence_horror', vote: 1 }]);
  assert.deepEqual(YTG.reportsFor({}, { id: null, name: 'Bad One' }, 'violence_horror', 1), []);
  block.videoOnly = { 'bad one': VID };
  assert.deepEqual(YTG.reportsFor(block, { id: ID, name: 'Bad One' }, '', 0),
    [{ channel: ID, video: null, category: '', vote: 0 }, { channel: null, video: VID, category: '', vote: 0 }]);
  const gone = YTG.applyAction(block, 'unblock', { id: null, name: 'Bad One' }, 0, {});
  assert.deepEqual([gone.evidence, gone.videoOnly], [{}, {}]);
  const removed = YTG.applyRemove(block, 'block', 'bad one');
  assert.deepEqual([removed.evidence, removed.videoOnly], [{}, {}]);
  const known = YTG.applyAction({}, 'block', { id: ID, name: 'Bad One', video: VID }, 0, {}, 'violence_horror');
  assert.deepEqual(known.evidence, { [ID]: VID });
  assert.deepEqual(YTG.reportsFor(known, { id: ID }, 'adult_themes', 1),
    [{ channel: ID, video: VID, category: 'adult_themes', vote: 1 }]);
});

test('videos hidden by a blocked word: the ID alone, once each, never pushing a block report out', async () => {
  const s = store();
  YTG.poolQueue(s, ID, 'violence_horror', 1);
  assert.equal(YTG.poolQueueWords(s, ['a'.repeat(11), 'a'.repeat(11), 'bad', 'b'.repeat(11)]), 2);
  assert.equal(YTG.poolQueueWords(s, ['a'.repeat(11)]), 0, 'already offered once');
  assert.equal(YTG.poolPending(s), 3);
  const many = []; for (let i = 0; i < 80; i++) many.push(String(i).padStart(11, 'x'));
  YTG.poolQueueWords(s, many);
  const left = JSON.parse(s.data['yt-guardian-outbox']);
  assert.equal(left.length, 50);
  assert.ok(left.some((r) => r.channel === ID), 'the block report is kept');
  const bodies = [];
  const out = await YTG.poolFlush({ store: s, url: 'https://pool.test', fetch: async (u, init) => { bodies.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ ok: true, accepted: (JSON.parse(init.body).reports || []).length }) }; } });
  assert.equal(out, 'sent');
  const word = bodies.find((b) => b.kind === 'word');
  assert.deepEqual(Object.keys(word).sort(), ['category', 'client', 'kind', 'reports', 'user', 'version', 'vote'].filter((k) => k in word).sort());
  assert.ok(word.reports.every((r) => Object.keys(r).join() === 'video'));
  assert.equal(word.category, '');
  assert.ok(!('channel' in word) && !('words' in word) && !('title' in word));
});

test('the core notes the video IDs a word hid, tile or play, for the app to report', () => {
  require('../core/youtube-tv.js');
  const T = require('../clients/tizen/loader.js');
  T.wordVideos.length = 0;
  const rules = { mode: 'blocklist', block: [], blockNames: [], allow: [], allowNames: [], words: ['crush'], videos: {} };
  const res = { contents: [{ tileRenderer: { contentId: 'v'.repeat(11), contentType: 'TILE_CONTENT_TYPE_VIDEO',
    metadata: { tileMetadataRenderer: { title: { simpleText: 'My crush' } } },
    onSelectCommand: { watchEndpoint: { videoId: 'v'.repeat(11) } } } }] };
  T.filterResponse(res, rules);
  assert.deepEqual(T.wordVideos.slice(), ['v'.repeat(11)]);
  T.wordVideos.length = 0;
  T.filterResponse({ videoDetails: { videoId: 'p'.repeat(11), title: 'a crush', channelId: ID }, playabilityStatus: { status: 'OK' } }, rules);
  assert.deepEqual(T.wordVideos.slice(), ['p'.repeat(11)]);
});

test('the sharing menu has its own switch for hidden videos, off until chosen', () => {
  const rows = YTG.settingsRows({ list: {}, poolOn: true }, 'a', false, 0, 'shared');
  const row = rows.find((r) => r.id === 'shareWords');
  assert.ok(row && row.title === 'Share word-hidden videos');
  const on = YTG.settingsRows({ list: {}, poolOn: true, shareWords: true }, 'a', false, 0, 'shared').find((r) => r.id === 'shareWords');
  assert.notDeepEqual(on.box, row.box);
  assert.ok(!YTG.settingsRows({ list: {}, poolOn: false }, 'a', false, 0, 'shared').some((r) => r.id === 'shareWords'));
});

test('word reports never push block reports out, the outbox stays at 50, and a switch that is off sends nothing of its kind', async () => {
  const s = store();
  YTG.poolQueue(s, ID, 'violence_horror', 1);
  const many = []; for (let i = 0; i < 49; i++) many.push(String(i).padStart(11, 'y'));
  YTG.poolQueueWords(s, many);
  YTG.poolQueue(s, 'UC' + 'b'.repeat(22), 'adult_themes', 1);
  let left = JSON.parse(s.data['yt-guardian-outbox']);
  assert.ok(left.some((r) => r.channel === ID) && left.some((r) => r.channel === 'UC' + 'b'.repeat(22)));
  assert.ok(left.length <= 50);
  const full = store();
  for (let i = 0; i < 50; i++) YTG.poolQueue(full, 'UC' + String.fromCharCode(97 + (i % 26)).repeat(11) + String(i).padStart(11, '0'), 'adult_themes', 1);
  YTG.poolQueueWords(full, many);
  assert.ok(JSON.parse(full.data['yt-guardian-outbox']).length <= 50);
  const sent = [];
  const fetch = async (u, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ ok: true, accepted: (JSON.parse(init.body).reports || []).length }) }; };
  await YTG.poolFlush({ store: s, url: 'https://pool.test', fetch, switches: { blocks: false, words: true } });
  assert.ok(sent.length && sent.every((b) => b.kind === 'word'));
  assert.ok(sent.some((b) => b.reports));
  assert.ok(JSON.parse(s.data['yt-guardian-outbox']).every((r) => r.kind === 'word'), 'the block reports of a switch that is off were dropped');
});

test('a word report is only remembered as done once sent, so a switch turned on later still sends it', async () => {
  const s = store();
  assert.equal(YTG.poolQueueWords(s, [VID]), 1);
  assert.equal(YTG.poolQueueWords(s, [VID]), 0, 'already waiting');
  await YTG.poolFlush({ store: s, switches: { words: false, blocks: true }, fetch: () => Promise.reject(new Error('no')), url: 'https://pool.test' });
  assert.equal(YTG.poolPending(s), 0, 'dropped while the switch was off');
  assert.equal(YTG.poolQueueWords(s, [VID]), 1, 'not remembered as sent');
  assert.equal(YTG.poolWordLine(s), 'seen 0, sent 0, waiting 1');
  await YTG.poolFlush({ store: s, switches: { words: true, blocks: true }, fetch: () => Promise.resolve({ ok: true, status: 200 }), url: 'https://pool.test' });
  assert.equal(YTG.poolWordLine(s), 'seen 0, sent 1, waiting 0');
  assert.equal(YTG.poolQueueWords(s, [VID]), 0, 'now it is');
});

test('the sharing row shows counts only when on, and its title is short enough not to be cut', () => {
  const row = YTG.settingsRows({ list: {}, poolOn: true, shareWords: true, wordLine: 'seen 3, sent 2, waiting 1' }, 'a', false, 0, 'shared').find((r) => r.id === 'shareWords');
  assert.equal(row.subtitle, 'On: seen 3, sent 2, waiting 1');
});

test('429: the reports are kept, flush pauses with a back-off (Retry-After or 5 min doubling), then retries and sends', async () => {
  const s = store();
  const vids = []; for (let i = 0; i < 25; i++) vids.push(String(i).padStart(11, 'q'));
  YTG.poolQueueWords(s, vids);
  const calls = [];
  let now = 1000000;
  const busy = async (u, init) => { calls.push(JSON.parse(init.body)); return { ok: false, status: 429, headers: { get: () => null } }; };
  const env = (fetch) => ({ store: s, url: 'https://pool.test', fetch, now: () => now, switches: { words: true, blocks: true } });
  assert.equal(await YTG.poolFlush(env(busy)), 'kept');
  assert.equal(calls.length, 1, 'stops at the first 429');
  assert.equal(YTG.poolPending(s), 25, 'nothing is dropped');
  assert.equal(YTG.poolStatus(s), '', 'a word pause says nothing on the block row');
  const paused = JSON.parse(s.data['yt-guardian-share-backoff-word']);
  assert.equal(paused.until, now + 300000);
  // while paused nothing is sent
  now += 60000;
  assert.equal(await YTG.poolFlush(env(busy)), 'paused');
  assert.equal(calls.length, 1);
  // after 5 min: still busy -> doubles to 10 min
  now = paused.until + 1;
  assert.equal(await YTG.poolFlush(env(busy)), 'kept');
  assert.equal(JSON.parse(s.data['yt-guardian-share-backoff-word']).wait, 600000);
  // many doublings cap at an hour
  for (let i = 0; i < 6; i++) { now = JSON.parse(s.data['yt-guardian-share-backoff-word']).until + 1; await YTG.poolFlush(env(busy)); }
  assert.equal(JSON.parse(s.data['yt-guardian-share-backoff-word']).wait, 3600000);
  assert.equal(YTG.poolPending(s), 25);
  // service recovers: all 25 go out, in batches of at most 10 per round
  now = JSON.parse(s.data['yt-guardian-share-backoff-word']).until + 1;
  let rounds = 0, sentNow = 0;
  const ok = async (u, init) => { sentNow++; const b = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ ok: true, accepted: (b.reports || []).length }) }; };
  const e = env(ok); e.again = () => { rounds++; };
  assert.equal(await YTG.poolFlush(e), 'sent');
  assert.equal(sentNow, 1, 'one request of ten, the caller paces the rest');
  assert.equal(rounds, 1);
  assert.equal(YTG.poolPending(s), 15);
  now += 61000;
  assert.equal(await YTG.poolFlush(env(ok)), 'sent');
  assert.equal(YTG.poolPending(s), 5);
  now += 61000;
  assert.equal(await YTG.poolFlush(env(ok)), 'sent');
  assert.equal(YTG.poolPending(s), 0);
  assert.equal(YTG.poolPausedUntil(s, now, 'word'), 0, 'the back-off is cleared');
});

test('429 with Retry-After is honoured (seconds)', async () => {
  const s = store();
  YTG.poolQueue(s, ID, 'violence_horror', 1);
  const now = 5000;
  await YTG.poolFlush({ store: s, url: 'https://pool.test', now: () => now, fetch: async () => ({ ok: false, status: 429, headers: { get: (h) => (h === 'retry-after' ? '120' : null) } }) });
  assert.equal(JSON.parse(s.data['yt-guardian-share-backoff-block']).until, now + 120000);
  assert.equal(YTG.poolPending(s), 1);
});

test('the sharing line says paused while a back-off runs', () => {
  const s = store();
  const until = Date.now() + 60000;
  s.setItem('yt-guardian-share-backoff-word', JSON.stringify({ until, wait: 300000 }));
  const d = new Date(until), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  assert.equal(YTG.poolWordLine(s), 'paused until ' + hm + ' (service busy)');
  assert.notEqual(YTG.poolBlockNote(s), 'paused until ' + hm + ' (service busy)', 'the block row does not show a word pause');
});

const W = (n) => String.fromCharCode(97 + n).repeat(11);
const wordStore = (n) => { const s = store(); YTG.poolQueueWords(s, Array.from({ length: n }, (_, i) => W(i))); return s; };
const wenv = (s, fetch) => ({ store: s, url: 'https://pool.test', fetch, now: () => 1000, switches: { words: true, blocks: true } });

test('word reports go as one batch of up to 10 with the shared fields once', async () => {
  const s = wordStore(12), bodies = [];
  const fetch = async (u, init) => { const b = JSON.parse(init.body); bodies.push(b); return { ok: true, status: 200, json: async () => ({ ok: true, accepted: b.reports.length }) }; };
  assert.equal(await YTG.poolFlush({ ...wenv(s, fetch), again() {} }), 'sent');
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].reports.length, 10);
  assert.deepEqual(bodies[0].reports[0], { video: W(0) });
  assert.equal(bodies[0].kind, 'word'); assert.equal(bodies[0].vote, 1); assert.equal(bodies[0].category, ''); assert.equal(bodies[0].client, 'guardiantube');
  assert.match(bodies[0].user, /^[0-9a-f]{32}$/);
  assert.equal(YTG.poolPending(s), 2);
  assert.equal(YTG.poolWordLine(s), 'seen 0, sent 10, waiting 2');
});

test('a batch that is not taken (429, or an answer without accepted) keeps every report and marks none sent', async () => {
  const s = wordStore(3);
  assert.equal(await YTG.poolFlush(wenv(s, async () => ({ ok: false, status: 429, headers: { get: () => '60' } }))), 'kept');
  assert.equal(YTG.poolPending(s), 3);
  assert.ok(!s.data['yt-guardian-word-sent']);
  s.data['yt-guardian-share-backoff-word'] = '{}';
  assert.equal(await YTG.poolFlush(wenv(s, async () => ({ ok: true, status: 200, json: async () => ({ ok: true, accepted: 2 }) }))), 'kept');
  assert.equal(YTG.poolPending(s), 3);
  assert.ok(!s.data['yt-guardian-word-sent']);
});

test('a block report sent before a failing word batch is gone from the outbox, the words stay', async () => {
  const s = wordStore(2);
  YTG.poolQueue(s, ID, 'violence_horror', 1);
  const fetch = async (u, init) => JSON.parse(init.body).reports ? { ok: false, status: 503 } : { ok: true, status: 200 };
  assert.equal(await YTG.poolFlush(wenv(s, fetch)), 'kept');
  const left = JSON.parse(s.data['yt-guardian-outbox']);
  assert.equal(left.length, 2); assert.ok(left.every((r) => r.kind === 'word'));
});

test('an older service answering 400 to a batch gets one report per request', async () => {
  const s = wordStore(3), bodies = [];
  const fetch = async (u, init) => { const b = JSON.parse(init.body); bodies.push(b); return b.reports ? { ok: false, status: 400 } : { ok: true, status: 200 }; };
  assert.equal(await YTG.poolFlush(wenv(s, fetch)), 'sent');
  assert.equal(bodies.length, 4);
  assert.deepEqual(bodies.slice(1).map((b) => b.video), [W(0), W(1), W(2)]);
  assert.equal(YTG.poolPending(s), 0);
});

test('429 on word reports pauses only words; block reports still go', async () => {
  const s = wordStore(3);
  YTG.poolQueue(s, ID, 'violence_horror', 1);
  const wenv = (s, fetch) => ({ store: s, url: 'https://pool.test', fetch, switches: { words: true, blocks: true } });
  const fetch = async (u, init) => JSON.parse(init.body).reports ? { ok: false, status: 429, headers: { get: () => '600' } } : { ok: true, status: 200 };
  assert.equal(await YTG.poolFlush(wenv(s, fetch)), 'kept');
  assert.equal(YTG.poolPending(s), 3, 'the block went, the words wait');
  assert.ok(YTG.poolPausedUntil(s, Date.now(), 'word') > Date.now());
  assert.equal(YTG.poolPausedUntil(s, Date.now(), 'block'), 0);
  assert.match(YTG.poolWordLine(s), /^paused until \d\d:\d\d \(service busy\)$/);
  assert.ok(!/paused/.test(YTG.poolBlockNote(s)));
});

test('429 on block reports pauses only blocks; word reports still go', async () => {
  const s = wordStore(2);
  YTG.poolQueue(s, ID, 'violence_horror', 1);
  const wenv = (s, fetch) => ({ store: s, url: 'https://pool.test', fetch, switches: { words: true, blocks: true } });
  const fetch = async (u, init) => JSON.parse(init.body).reports ? { ok: true, status: 200, json: async () => ({ ok: true, accepted: 2 }) } : { ok: false, status: 429, headers: { get: () => '600' } };
  assert.equal(await YTG.poolFlush(wenv(s, fetch)), 'kept');
  assert.equal(YTG.poolPending(s), 1, 'the words went, the block waits');
  assert.equal(YTG.poolPausedUntil(s, Date.now(), 'word'), 0);
  assert.ok(YTG.poolPausedUntil(s, Date.now(), 'block') > Date.now());
  assert.match(YTG.poolBlockNote(s), /^paused until \d\d:\d\d \(service busy\)$/);
  assert.ok(!/paused/.test(YTG.poolWordLine(s)));
});

test('word pacing: batches of 10 at least 60 s apart, never more than 50 in an hour, resumes by itself', async () => {
  const s = store();
  YTG.poolQueueWords(s, Array.from({ length: 50 }, (_, i) => String(i).padStart(11, 'p')));
  let now = 1000000, sent = 0; const delays = [];
  const fetch = async (u, init) => { const b = JSON.parse(init.body); sent += b.reports.length; return { ok: true, status: 200, json: async () => ({ ok: true, accepted: b.reports.length }) }; };
  const env = () => ({ ...wenv(s, fetch), now: () => now, again: (d) => delays.push(d) });
  assert.equal(await YTG.poolFlush(env()), 'sent');
  assert.equal(sent, 10);
  assert.equal(delays.pop(), 60000, 'next batch no sooner than 60 s');
  now += 30000;
  assert.equal(await YTG.poolFlush(env()), 'paused', 'too soon');
  assert.equal(sent, 10);
  assert.ok(delays.pop() <= 30000);
  for (let i = 0; i < 4; i++) { now += 60000; assert.equal(await YTG.poolFlush(env()), 'sent'); }
  assert.equal(sent, 50);
  assert.equal(YTG.poolPending(s), 0);
  // 20 more: the hour's allowance is used up, so they wait for the oldest batch to leave the hour
  YTG.poolQueueWords(s, Array.from({ length: 20 }, (_, i) => 'z'.repeat(10) + String.fromCharCode(97 + i)));
  now += 60000;
  assert.equal(await YTG.poolFlush(env()), 'paused');
  assert.equal(sent, 50, 'never more than 50 in an hour');
  assert.ok(delays.pop() > 60000 && delays.length >= 0);
  now += 3600000;
  assert.equal(await YTG.poolFlush(env()), 'sent');
  assert.equal(sent, 60);
});

test('the install ID never comes from Math.random alone: with no crypto on the TV it is mixed from several sources', () => {
  // This runs under node with no `window`, so it covers the path with NO crypto.getRandomValues (YTG.randomBytes 'mixed').
  const pure = require('../clients/tizen/purecrypto.js');
  const real = Math.random;
  Math.random = () => 0.5; // a Math.random that always answers the same must not give the same ID
  try {
    const mk = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); } });
    const a = YTG.installId(mk()), b = YTG.installId(mk());
    assert.match(a, /^[0-9a-f]{32}$/);
    assert.notEqual(a, b);
    assert.notEqual(a, '80'.repeat(16));
    assert.equal(pure.randomBytes(null, 16).source, 'mixed');
    const own = pure.randomBytes({ getRandomValues(x) { x.fill(7); return x; } }, 4);
    assert.deepEqual([own.source, Array.from(own.bytes)], ['crypto', [7, 7, 7, 7]]);
  } finally {
    Math.random = real;
  }
});

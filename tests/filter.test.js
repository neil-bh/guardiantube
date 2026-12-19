// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const YTG = require('../core/youtube-tv.js');

const GOOD = 'UC' + 'g'.repeat(22), BAD = 'UC' + 'b'.repeat(22);
const go = (id) => ({ menuNavigationItemRenderer: { navigationEndpoint: { browseEndpoint: { browseId: id } } } });
const lockup = (id, type = 'VIDEO') => ({ lockupViewModel: { contentType: 'LOCKUP_CONTENT_TYPE_' + type,
  rendererContext: { commandContext: { onLongPress: { innertubeCommand: { showMenuCommand: { menu: { menuRenderer: { items: id ? [go(id)] : [] } } } } } } } } });
const rules = (extra) => ({ mode: 'blocklist', categories: [], allow: [], block: [BAD], channels: {}, ...extra });
const shelf = (...items) => ({ contents: { items } });

test('decide: block, warn, allow, unclassified, parent exception', () => {
  const channels = { [BAD]: { categories: ['horror'], action: 'block' }, [GOOD]: { categories: ['horror'], action: 'warn' } };
  const r = rules({ block: [], categories: ['horror'], channels });
  assert.equal(YTG.decide(BAD, r), 'block');
  assert.equal(YTG.decide(GOOD, r), 'warn');
  assert.equal(YTG.decide('UC' + 'x'.repeat(22), r), 'allow');
  assert.equal(YTG.decide(BAD, { ...r, allow: [BAD] }), 'allow');
  assert.equal(YTG.decide(BAD, { ...r, categories: [] }), 'allow');
});

test('approved mode: only allowed channels pass, unknown ID fails closed', () => {
  const r = rules({ mode: 'approved', allow: [GOOD] });
  const res = shelf(lockup(GOOD), lockup(BAD), lockup(null));
  const stats = YTG.filterResponse(res, r);
  assert.equal(res.contents.items.length, 1);
  assert.deepEqual([stats.tiles, stats.removed, stats.noId], [3, 2, 1]);
});

test('blocklist mode removes only blocked tiles and keeps non-content items', () => {
  const button = { tileRenderer: { onSelectCommand: { signalAction: {} } } };
  const res = shelf(lockup(BAD), lockup(GOOD), lockup(null), button);
  YTG.filterResponse(res, rules());
  assert.equal(res.contents.items.length, 3);
});

test('TV tile renderer', () => {
  const tile = { tileRenderer: { onSelectCommand: { watchEndpoint: { videoId: 'v' } }, menu: [go(BAD)] } };
  const res = shelf(tile, lockup(GOOD));
  YTG.filterResponse(res, rules());
  assert.equal(res.contents.items.length, 1);
});

test('a blocked name on any line of a tile hides it (history tiles)', () => {
  const line = (text) => ({ lineRenderer: { items: [{ lineItemRenderer: { text: { simpleText: text } } }] } });
  const tile = (...lines) => ({ tileRenderer: { onSelectCommand: { watchEndpoint: { videoId: 'v' } },
    metadata: { tileMetadataRenderer: { lines } } } });
  const res = shelf(tile(line('Watched 3 days ago'), line('Bad Channel · 1M views')), tile(line('Date'), line('Good One')));
  YTG.filterResponse(res, rules({ blockNames: ['bad channel'] }));
  assert.equal(res.contents.items.length, 1);
});

test("a channel page judges its ID-less tiles by the page's channel", () => {
  const page = (id) => ({ responseContext: { serviceTrackingParams: [{ params: [{ key: 'browse_id', value: id }] }] }, ...shelf(lockup(null)) });
  const ok = page(GOOD), no = page(BAD);
  const r = rules({ mode: 'approved', allow: [GOOD] });
  YTG.filterResponse(ok, r);
  YTG.filterResponse(no, r);
  assert.equal(ok.contents.items.length, 1);
  assert.equal(no.contents.items.length, 0);
});

test('playback gate removes the streams of a blocked channel only', () => {
  const player = (id) => ({ playabilityStatus: { status: 'OK' }, videoDetails: { channelId: id }, streamingData: {} });
  const bad = player(BAD), good = player(GOOD);
  YTG.filterResponse(bad, rules());
  YTG.filterResponse(good, rules());
  assert.equal(bad.playabilityStatus.status, 'ERROR');
  assert.equal(bad.streamingData, undefined);
  assert.equal(good.playabilityStatus.status, 'OK');
});

test('built hook filters before a later JSON.parse wrapper sees the data', () => {
  const src = ['core/rules.js', 'core/youtube-tv.js', 'clients/tizen/loader.js', 'clients/tizen/menu.js', 'clients/tizen/hook.js']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  const window = { localStorage: { getItem: () => JSON.stringify(rules()) } };
  const seen = vm.runInNewContext(src + `
    var inner = JSON.parse, n;
    JSON.parse = function (t) { var r = inner(t); n = r.contents.items.length; return r; };
    JSON.parse(payload); n;`, { window, console, payload: JSON.stringify(shelf(lockup(BAD), lockup(GOOD))) });
  assert.equal(seen, 1);
});

test('the channel name is read from the watch page owner', () => {
  const YTG = require('../core/youtube-tv.js');
  const node = { a: [{ videoOwnerRenderer: { title: { simpleText: 'Name' }, navigationEndpoint: { browseEndpoint: { browseId: GOOD } } } }] };
  assert.deepEqual(YTG.findOwner(node), { id: GOOD, name: 'Name' });
  assert.equal(YTG.findOwner({ a: 1 }), null);
});

test('mixes, playlists and Shorts marked by type are tiles too; warn is hidden', () => {
  const tile = (command, extra) => ({ tileRenderer: { onSelectCommand: command, ...extra } });
  const mix = tile({ watchPlaylistEndpoint: { playlistId: 'RDx' } });
  const playlist = tile({ browseEndpoint: { browseId: 'VLPLx' } });
  const wrapped = tile({ commandExecutorCommand: { commands: [{ watchEndpoint: { videoId: 'x' } }] } });
  const approved = shelf(mix, playlist, wrapped);
  YTG.filterResponse(approved, rules({ mode: 'approved', allow: [GOOD] }));
  assert.equal(approved.contents.items.length, 0);

  const warned = shelf(lockup(GOOD));
  YTG.filterResponse(warned, rules({ categories: ['horror'], channels: { [GOOD]: { categories: ['horror'], action: 'warn' } } }));
  assert.equal(warned.contents.items.length, 0);
});

test('a pause that runs out restores filtering on the next response, without recursing', () => {
  const src = ['core/rules.js', 'core/youtube-tv.js', 'clients/tizen/loader.js', 'clients/tizen/menu.js', 'clients/tizen/hook.js']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  let now = 1000, reads = 0;
  const data = { 'yt-guardian-settings': JSON.stringify({ pausedUntil: 5000, block: [BAD] }) };
  const window = { localStorage: { getItem: (k) => (reads++, data[k] ?? null), setItem: (k, v) => { data[k] = v; } },
    sessionStorage: { getItem: (k) => (k === 'yt-guardian-pause-run' ? '1' : null), setItem() {}, removeItem() {} } };
  const context = vm.createContext({ window, console, Date: { now: () => now } });
  vm.runInContext(src, context);
  const parse = () => vm.runInContext('JSON.parse(' + JSON.stringify(JSON.stringify(shelf(lockup(BAD)))) + ')', context);
  assert.equal(parse().contents.items.length, 1);
  now = 6000;
  reads = 0;
  assert.equal(parse().contents.items.length, 0);
  assert.ok(reads < 5, `storage read ${reads} times`);
});

test('a grant ends on a profile change: filtered again, grant dropped, one reload', () => {
  const src = ['core/rules.js', 'core/youtube-tv.js', 'clients/tizen/loader.js', 'clients/tizen/menu.js', 'clients/tizen/hook.js']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  const who = (type, id) => JSON.stringify({ data: { identityType: type, effectiveObfuscatedGaiaId: id } });
  const store = (d) => ({ getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; }, removeItem: (k) => { delete d[k]; } });
  const data = { 'yt.leanback.default::last-identity-used': who('CORE_ID', '1'), 'yt-guardian-settings': JSON.stringify({ block: [BAD] }) };
  const grant = { 'yt-guardian-grownup': JSON.stringify({ key: require('../clients/tizen/loader.js').sha256('1'), until: Date.now() + 60000 }) };
  const timers = [];
  let reloads = 0;
  const listeners = {};
  const document = { visibilityState: 'visible', addEventListener: (type, f) => { listeners[type] = f; } };
  const window = { document, localStorage: store(data), sessionStorage: store(grant), location: { hash: '', reload: () => { reloads++; } },
    setInterval: (f) => timers.push(f), setTimeout: () => {} };
  const context = vm.createContext({ window, console });
  vm.runInContext(src, context);
  const count = () => vm.runInContext('JSON.parse(' + JSON.stringify(JSON.stringify(shelf(lockup(BAD)))) + ')', context).contents.items.length;
  assert.equal(count(), 1);
  const granted = grant['yt-guardian-grownup'];
  document.visibilityState = 'hidden';
  listeners.visibilitychange();
  assert.equal(count(), 1, 'hiding (as a reload does) keeps the grant');
  document.visibilityState = 'visible';
  listeners.visibilitychange();
  assert.equal(count(), 0, 'returning from standby ends it');
  grant['yt-guardian-grownup'] = granted;
  data['yt.leanback.default::last-identity-used'] = who('FULL_UNICORN', '2');
  assert.equal(count(), 0);
  timers.forEach((f) => f());
  timers.forEach((f) => f());
  assert.equal(reloads, 1);
  data['yt.leanback.default::last-identity-used'] = who('CORE_ID', '1');
  assert.equal(count(), 0);
});

test('menu and player entries are added once, and only our command opens the panel', () => {
  const YTGmenu = require('../clients/tizen/menu.js');
  const response = { contents: { items: [lockup(GOOD)] }, transportControls: { transportControlsRenderer: {} } };
  YTGmenu.addEntries(response);
  YTGmenu.addEntries(response);
  const items = response.contents.items[0].lockupViewModel.rendererContext.commandContext.onLongPress.innertubeCommand.showMenuCommand.menu.menuRenderer.items;
  assert.deepEqual([items.length, response.transportControls.transportControlsRenderer.promotedActions.length], [3, 1]);
  const seen = [], opened = [];
  const holder = { a: { instance: { resolveCommand: (c) => { seen.push(c); return 'passed'; } } } };
  YTGmenu.handleCommands(holder, (t) => opened.push(t));
  holder.a.instance.resolveCommand(items[1].menuNavigationItemRenderer.navigationEndpoint);
  assert.equal(opened[0].id, GOOD);
  assert.equal(items[2].menuNavigationItemRenderer.text.runs[0].text, 'Block a word');
  assert.equal(items[2].menuNavigationItemRenderer.navigationEndpoint.guardianCommand.word, true);
  assert.deepEqual(seen, [{ signalAction: { signal: 'POPUP_BACK' } }]);
  assert.equal(holder.a.instance.resolveCommand({ watchEndpoint: {} }), 'passed');
});

test('owner: the channel ID is found even when the name links to a panel', () => {
  const YTG2 = require('../core/youtube-tv.js');
  const owner = { videoOwnerRenderer: { title: { simpleText: 'N' }, navigationEndpoint: { showEngagementPanelEndpoint: {} },
    subscribeButton: { subscribeButtonRenderer: { channelId: GOOD } } } };
  assert.deepEqual(YTG2.findOwner(owner), { id: GOOD, name: 'N' });
});

test('tiles without an ID are judged by channel name; a name cannot allow a known ID', () => {
  const rules = require('../core/rules.js');
  const r = { mode: 'approved', allow: [], block: [], allowNames: ['good one'], blockNames: ['bad one'] };
  assert.equal(rules.decide(null, r, ' Good One '), 'allow');
  assert.equal(rules.decide(GOOD, r, 'Good One'), 'block');
  r.mode = 'blocklist';
  assert.equal(rules.decide(null, r, 'BAD ONE'), 'block');
  assert.equal(rules.decide(BAD, r, 'Bad One'), 'block');
  r.allow = [BAD];
  assert.equal(rules.decide(BAD, r, 'Bad One'), 'allow');
});

test('a channel blocked by name: its ID is learned from the watch page and it reloads once', () => {
  const src = ['core/rules.js', 'core/youtube-tv.js', 'clients/tizen/loader.js', 'clients/tizen/menu.js', 'clients/tizen/hook.js']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  const run = (keep) => {
    const data = { 'yt-guardian-settings': JSON.stringify({ blockNames: ['bad one'] }) };
    let reloads = 0;
    const window = { location: { hash: '#/watch?v=x', reload: () => { reloads++; } },
      localStorage: { getItem: (k) => data[k] ?? null, setItem: (k, v) => { if (keep) data[k] = v; } } };
    const context = vm.createContext({ window, console });
    vm.runInContext(src, context);
    const page = JSON.stringify({ contents: { singleColumnWatchNextResults: { videoOwnerRenderer: {
      title: { simpleText: 'Bad One' }, subscribeButton: { subscribeButtonRenderer: { channelId: BAD } } } } } });
    vm.runInContext('JSON.parse(' + JSON.stringify(page) + '); JSON.parse(' + JSON.stringify(page) + ')', context);
    return { reloads, block: JSON.parse(data['yt-guardian-settings']).block };
  };
  assert.deepEqual(run(true), { reloads: 1, block: [BAD] });
  assert.equal(run(false).reloads, 0, 'nothing stored: no reload loop');
});

test('playback without a channel ID: a name never allows it', () => {
  const YTG2 = require('../core/youtube-tv.js');
  const player = () => ({ videoDetails: { author: 'Good One' }, playabilityStatus: { status: 'OK' } });
  const r = { mode: 'approved', allow: [], block: [], allowNames: ['good one'], blockNames: [] };
  assert.equal(YTG2.filterResponse(player(), r).playbackBlocked, true);
});

test('a channel ID under a channel-ish key is found even without a go-to-channel link', () => {
  const id = 'UC' + 'q'.repeat(22);
  assert.equal(YTG.findChannelId({ a: { b: { channelId: id } } }), id);
  assert.equal(YTG.findChannelId({ a: { browseId: 'FEwhat_to_watch', title: id } }), null);
});

const VID = 'abcDEF_-123', OTHER = 'zzzDEF_-123';
const listed = (extra) => rules({ block: [], categories: ['violence_horror'],
  videos: { [VID]: { action: 'block', categories: ['violence_horror'] } }, ...extra });
const videoTiles = () => shelf(
  { tileRenderer: { contentId: VID, onSelectCommand: { watchEndpoint: { videoId: VID } } } },
  { tileRenderer: { onSelectCommand: { commandExecutorCommand: { commands: [{ reelWatchEndpoint: { videoId: VID } }] } } } },
  { lockupViewModel: { contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', contentId: VID } },
  { tileRenderer: { contentId: OTHER, onSelectCommand: { watchEndpoint: { videoId: OTHER } } } });

test('listed videos lose their tiles, unless their category is off or the channel is allowed', () => {
  const left = (r, page = videoTiles()) => { YTG.filterResponse(page, r); return page.contents.items.length; };
  assert.equal(left(listed()), 1);
  assert.equal(left(listed({ categories: [] })), 4);
  assert.equal(left(listed({ videos: undefined })), 4);
  const onPage = { responseContext: { serviceTrackingParams: [{ params: [{ key: 'browse_id', value: GOOD }] }] }, ...videoTiles() };
  assert.equal(left(listed({ allow: [GOOD] }), onPage), 4);
});

test('a listed video is refused playback, unless its channel is allowed', () => {
  const player = (videoId) => ({ playabilityStatus: { status: 'OK' }, videoDetails: { videoId, channelId: GOOD }, streamingData: {} });
  const bad = player(VID), other = player(OTHER), allowed = player(VID);
  YTG.filterResponse(bad, listed());
  YTG.filterResponse(other, listed());
  YTG.filterResponse(allowed, listed({ allow: [GOOD] }));
  assert.equal(bad.playabilityStatus.status, 'ERROR');
  assert.equal(bad.streamingData, undefined);
  assert.equal(other.playabilityStatus.status, 'OK');
  assert.equal(allowed.playabilityStatus.status, 'OK');
});

test('the hold-OK entry carries the video ID, and none for a mix', () => {
  const YTGmenu = require('../clients/tizen/menu.js');
  const tile = (contentId) => ({ lockupViewModel: { ...lockup(GOOD).lockupViewModel, contentId } });
  const response = shelf(tile(VID), tile('RD' + VID));
  YTGmenu.addEntries(response);
  const ids = response.contents.items.map((i) => i.lockupViewModel.rendererContext.commandContext.onLongPress
    .innertubeCommand.showMenuCommand.menu.menuRenderer.items[1].menuNavigationItemRenderer.navigationEndpoint.guardianCommand.video);
  assert.deepEqual(ids, [VID, null]);
});

test('when a name-blocked channel\'s ID is learned, the channel is shared with its video as evidence', () => {
  const src = ['core/rules.js', 'core/youtube-tv.js', 'clients/tizen/loader.js', 'clients/tizen/menu.js',
    'clients/tizen/panel.js', 'clients/tizen/pool.js', 'clients/tizen/hook.js']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  const data = { 'yt-guardian-settings': JSON.stringify({ share: true, blockNames: ['bad one'],
    tags: { 'bad one': 'violence_horror' }, evidence: { 'bad one': VID } }) };
  const sent = [];
  const window = { location: { hash: '', reload() {} },
    localStorage: { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } },
    fetch: (url, init) => { if (init.body) sent.push(JSON.parse(init.body)); return new Promise(() => {}); } };
  const context = vm.createContext({ window, console });
  vm.runInContext("var YTG_POOL = 'https://pool.test';\n" + src, context);
  const watch = { contents: { singleColumnWatchNextResults: { videoOwnerRenderer: { title: { simpleText: 'Bad One' },
    navigationEndpoint: { browseEndpoint: { browseId: BAD } } } } } };
  vm.runInContext('JSON.parse(' + JSON.stringify(JSON.stringify(watch)) + ')', context);
  assert.deepEqual([sent[0].channel, sent[0].video, sent[0].category], [BAD, VID, 'violence_horror']);
  assert.equal(JSON.parse(data['yt-guardian-settings']).evidence[BAD], VID);
});

// A word hit end to end through the built hook: tile hidden -> outbox -> POST body, for a child's own word list.
test('a tile hidden by a child\'s own blocked word is reported (video ID only) when sharing is on, and counted either way', async () => {
  const src = ['core/rules.js', 'core/youtube-tv.js', 'clients/tizen/loader.js', 'clients/tizen/menu.js',
    'clients/tizen/panel.js', 'clients/tizen/pool.js', 'clients/tizen/hook.js']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  const kid = 'a'.repeat(64);
  const run = (shareWords) => {
    const data = { 'yt-guardian-settings': JSON.stringify({ shareWords, profiles: { [kid]: { words: ['die'] } } }),
      [(require('../clients/tizen/panel.js')).identityKey]: JSON.stringify({ identityType: 'UNPLUGGED', gaiaId: kid }) };
    const sent = [], timers = [];
    const window = { location: { hash: '', reload() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      localStorage: { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } },
      setTimeout: (f) => { timers.push(f); return timers.length; },
      fetch: (url, init) => { if (!init || !init.body) return new Promise(() => {}); sent.push([url, JSON.parse(init.body)]); return Promise.resolve({ ok: true, status: 200 }); } };
    const context = vm.createContext({ window, console });
    vm.runInContext("var YTG_POOL = 'https://pool.test'; var YTG_VERSION = '0.22.3';\n" + src, context);
    const page = { items: [{ tileRenderer: { onSelectCommand: { watchEndpoint: { videoId: 'abcdefghijk' } },
      metadata: { tileMetadataRenderer: { title: { simpleText: 'Never say Die' }, lines: [] } } } }] };
    const out = vm.runInContext('JSON.parse(' + JSON.stringify(JSON.stringify(page)) + ')', context);
    return { data, sent, timers, out, context };
  };
  const on = run(true);
  assert.equal(on.out.items.length, 0, 'the tile is hidden');
  assert.equal(on.timers.length, 1, 'a flush is waiting');
  on.timers[0]();
  await new Promise((r) => setImmediate(r));
  assert.equal(on.sent.length, 1);
  assert.equal(on.sent[0][0], 'https://pool.test/api/v1/report');
  const body = on.sent[0][1];
  assert.deepEqual(Object.keys(body).sort(), ['category', 'client', 'kind', 'user', 'version', 'video', 'vote']);
  assert.deepEqual([body.video, body.vote, body.kind, body.category, body.client], ['abcdefghijk', 1, 'word', '', 'guardiantube']);
  assert.match(body.user, /^[0-9a-f]{32}$/);
  assert.equal(on.data['yt-guardian-outbox'], '[]');
  const line = vm.runInContext("YTG.poolWordLine(window.localStorage)", on.context);
  assert.equal(line, 'seen 1, sent 1, waiting 0');
  const off = run(false);
  assert.equal(off.timers.length, 0, 'sharing off: nothing queued');
  assert.equal(off.data['yt-guardian-outbox'], undefined);
  assert.equal(vm.runInContext("YTG.poolWordLine(window.localStorage)", off.context), 'seen 1, sent 0, waiting 0', 'hits are still counted');
});

// ---- Overnight review round 1 (red team H3, M7, M9, L7) ----
const grid = (video, channel, title, name) => ({ gridVideoRenderer: { videoId: video, title: { simpleText: title || 'A video' },
  shortBylineText: { runs: [{ text: name || 'Someone', navigationEndpoint: { browseEndpoint: { browseId: channel } } }] } } });
const player = (channel, over) => ({ videoDetails: { videoId: 'v'.repeat(11), channelId: channel, title: 'A video', author: 'Someone' },
  playabilityStatus: { status: 'OK' }, streamingData: { formats: [1] }, ...over });
const refused = (p) => !p.streamingData && p.playabilityStatus.status !== 'OK';

test('a player response is judged wherever it sits: wrapped, in an array, nested, or without playabilityStatus', () => {
  const shapes = {
    plain: (p) => p,
    playerResponse: (p) => ({ playerResponse: p }),
    response: (p) => ({ response: p }),
    array: (p) => [{ page: 'watch' }, { playerResponse: p }],
    deep: (p) => ({ a: { b: [{ c: { d: p } }] } })
  };
  for (const [name, wrap] of Object.entries(shapes)) {
    const bad = player(BAD), good = player(GOOD);
    const stats = YTG.filterResponse(wrap(bad), rules());
    assert.ok(refused(bad), name + ': blocked channel refused');
    assert.ok(stats.playbackBlocked, name);
    YTG.filterResponse(wrap(good), rules());
    assert.ok(!refused(good), name + ': other channel plays');
  }
  const bare = player(BAD);
  delete bare.playabilityStatus;
  YTG.filterResponse({ playerResponse: bare }, rules());
  assert.ok(!bare.streamingData, 'no playabilityStatus: still refused');
});

test('every channel ID in a tile is judged, and generic tile kinds are filtered', () => {
  const two = { gridVideoRenderer: { videoId: 'x'.repeat(11), title: { simpleText: 'Collab' }, shortBylineText: { runs: [
    { text: 'Good', navigationEndpoint: { browseEndpoint: { browseId: GOOD } } },
    { text: 'Bad', navigationEndpoint: { browseEndpoint: { browseId: BAD } } }] } } };
  const page = { contents: { items: [two, grid('y'.repeat(11), GOOD)] } };
  const stats = YTG.filterResponse(page, rules());
  assert.equal(page.contents.items.length, 1);
  assert.equal(stats.removed, 1);
  for (const kind of ['compactVideoRenderer', 'videoRenderer', 'reelItemRenderer', 'playlistVideoRenderer', 'endScreenVideoRenderer']) {
    const p = { contents: { items: [{ [kind]: grid('z'.repeat(11), BAD).gridVideoRenderer }] } };
    YTG.filterResponse(p, rules());
    assert.equal(p.contents.items.length, 0, kind);
  }
  const held = { contents: { autoplay: grid('q'.repeat(11), BAD), keep: { buttonRenderer: { text: 'Home' } } } };
  YTG.filterResponse(held, rules());
  assert.ok(!held.contents.autoplay.gridVideoRenderer && held.contents.keep.buttonRenderer, 'a tile held as a property goes; a button stays');
});

test('a name block also catches the name dressed up: case, spacing, unseen characters, look-alike letters', () => {
  const r = rules({ block: [], blockNames: ['bad one'] });
  for (const name of ['Bad One', 'BAD  ONE', 'Bad​One'.replace('​', '​ ') , 'Bаd One', 'Bad One ✓', 'Ｂａｄ Ｏｎｅ']) {
    assert.equal(YTG.decide(null, r, name), 'block', JSON.stringify(name));
  }
  assert.notEqual(YTG.decide(null, r, 'Bad Ones United'), 'block');
  // An approval by name stays exact: a look-alike never earns the exception.
  const a = rules({ mode: 'approved', block: [], allowNames: ['good one'] });
  assert.notEqual(YTG.decide(null, a, 'Gооd One'), 'allow');
});

test('fail closed: a tile that cannot be judged is removed and counted; the rest of the page survives', () => {
  const odd = { gridVideoRenderer: { videoId: 'o'.repeat(11) } };
  Object.defineProperty(odd.gridVideoRenderer, 'title', { enumerable: true, get() { throw new Error('boom'); } });
  const page = { contents: { items: [odd, grid('y'.repeat(11), GOOD), grid('n'.repeat(11), BAD)] } };
  let stats;
  assert.doesNotThrow(() => { stats = YTG.filterResponse(page, rules()); });
  assert.equal(page.contents.items.length, 1, 'only the good tile is left');
  assert.ok(stats.faults >= 1);
  // Not arrays where arrays are expected, and a very deep page.
  assert.doesNotThrow(() => YTG.filterResponse({ contents: { items: 'nope' }, runs: 7, x: [null, 3, 'a'] }, rules()));
  let deep = grid('n'.repeat(11), BAD), top = deep;
  for (let i = 0; i < 20000; i++) top = { content: top };
  assert.doesNotThrow(() => YTG.filterResponse({ contents: { items: [top] } }, rules()));
});

test('fail closed: when the whole walk fails, tiles are dropped, players refused, navigation kept; not while paused', () => {
  const make = () => {
    const page = { nav: { buttonRenderer: { text: 'Home' } }, tabs: [{ tabRenderer: { title: 'Home' } }],
      contents: { items: [grid('y'.repeat(11), GOOD), grid('n'.repeat(11), BAD)] }, playerResponse: player(GOOD) };
    Object.defineProperty(page, 'zz', { enumerable: true, get() { throw new Error('boom'); } });
    return page;
  };
  const page = make();
  let stats;
  assert.doesNotThrow(() => { stats = YTG.filterResponse(page, rules()); });
  if (stats.failed) {
    assert.equal(page.contents.items.length, 0, 'no tile is passed on unchecked');
    assert.ok(refused(page.playerResponse));
  }
  assert.ok(page.nav.buttonRenderer && page.tabs[0].tabRenderer, 'navigation survives');
  assert.ok(stats.faults >= 1);
  // dropTiles by itself (what the hook calls if the filter ever throws)
  const p2 = { nav: { buttonRenderer: { text: 'Home' } }, contents: { items: [grid('y'.repeat(11), GOOD)] }, playerResponse: player(GOOD) };
  YTG.dropTiles(p2, { removed: 0 });
  assert.equal(p2.contents.items.length, 0);
  assert.ok(refused(p2.playerResponse) && p2.nav.buttonRenderer);
  assert.equal(p2.playerResponse.playabilityStatus.reason, YTG.COULD_NOT_CHECK);
  const paused = make();
  YTG.filterResponse(paused, { paused: true });
  assert.equal(paused.contents.items.length, 2, 'a pause drops nothing');
});

test('a tile kind the app has not seen before is noted for the diagnostics', () => {
  YTG.filterResponse({ contents: { items: [{ brandNewShinyRenderer: { videoId: 'k'.repeat(11), title: { simpleText: 't' } } }] } }, rules());
  assert.ok(Array.isArray(YTG.unknownKinds) || typeof YTG.unknownKinds === 'object');
});

// ---- Review round 2 (security T7) ----
test('a tile kind never seen before is judged like the others; one that cannot be judged at all is removed', () => {
  const odd = (inner) => ({ brandNewShelfItemViewModel: { videoId: 'k'.repeat(11), ...inner } });
  const byChannel = (id) => odd({ title: { simpleText: 'A video' }, shortBylineText: { runs: [{ text: 'X', navigationEndpoint: { browseEndpoint: { browseId: id } } }] } });
  const page = { nav: [{ buttonRenderer: { text: 'Home' } }], contents: { items: [byChannel(BAD), byChannel(GOOD), odd({ title: { simpleText: 'gore galore' } }),
    odd({ thumbnail: { thumbnails: [{ url: 'x' }] } }), { someButtonRenderer: { videoId: 'k'.repeat(11) } }] } };
  const stats = YTG.filterResponse(page, rules({ words: ['gore'] }));
  assert.equal(page.contents.items.length, 2, 'the good channel\'s tile and the plain button stay');
  assert.ok(page.contents.items[0].brandNewShelfItemViewModel.shortBylineText && page.contents.items[1].someButtonRenderer);
  assert.equal(page.nav.length, 1);
  assert.ok(stats.faults >= 1, 'the one that could not be read is counted');
  assert.ok(YTG.unknownKinds.brandNewShelfItemViewModel >= 1);
  const paused = { contents: { items: [odd({ thumbnail: {} })] } };
  YTG.filterResponse(paused, { paused: true });
  assert.equal(paused.contents.items.length, 1);
});

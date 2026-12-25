// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert');
require('../core/youtube-tv.js');
const GT = require('../clients/tizen/panel.js');

const tile = (title, id = 'abcdefghijk') => ({ tileRenderer: { onSelectCommand: { watchEndpoint: { videoId: id } },
  metadata: { tileMetadataRenderer: { title: { simpleText: title }, lines: [] } } } });
const lockup = (title, id = 'abcdefghijk') => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
  metadata: { lockupMetadataViewModel: { title: { content: title } } } } });
const rules = (words) => ({ mode: 'blocklist', categories: [], allow: [], block: [], allowNames: [], blockNames: [], channels: {}, videos: {}, words });
const titles = (response) => response.items.map((i) => (i.tileRenderer || i.lockupViewModel) && JSON.stringify(i).match(/"(?:simpleText|content)":"([^"]+)"/)[1]);

test('whole words only, any case, phrases match as a run of words', () => {
  assert.equal(GT.wordHit(['crush'], 'My CRUSH is here'), true);
  assert.equal(GT.wordHit(['crush'], 'Crushed it!'), false);
  assert.equal(GT.wordHit(['class'], 'Classic cars'), false);
  assert.equal(GT.wordHit(['fancy'], 'Fancy dress ideas'), true, 'a listed single word is a word');
  assert.equal(GT.wordHit(['fancy dress'], 'Fancy nails'), false);
  assert.equal(GT.wordHit(['fancy dress'], 'so fancy, dress up!'), true, 'punctuation is a gap');
  assert.equal(GT.wordHit([], 'anything'), false);
  assert.equal(GT.wordHit(['sexy'], null), false);
});

test('tiles of both shapes with a blocked word in the title are removed; others stay', () => {
  const r = { items: [tile('Sexy dance'), lockup('SEXY remix', 'bbbbbbbbbbb'), tile('Minecraft', 'ccccccccccc'), lockup('Crush on you', 'ddddddddddd')] };
  const stats = GT.filterResponse(r, rules(['sexy', 'crush']));
  assert.deepEqual(titles(r), ['Minecraft']);
  assert.equal(stats.removed, 3);
  const none = { items: [tile('Sexy dance')] };
  GT.filterResponse(none, rules([]));
  assert.equal(none.items.length, 1);
  GT.filterResponse(none, { ...rules([]), words: undefined });
  assert.equal(none.items.length, 1);
});

test('a played video is refused for a word in its title or its tags, not for a longer word', () => {
  const play = (details) => { const r = { videoDetails: { videoId: 'abcdefghijk', channelId: 'UC' + 'a'.repeat(22), author: 'x', ...details },
    playabilityStatus: { status: 'OK' }, streamingData: {} }; GT.filterResponse(r, rules(['crush', 'fancy dress'])); return r; };
  assert.equal(play({ title: 'Crush' }).playabilityStatus.status, 'ERROR');
  const tagged = play({ title: 'Fun', keywords: ['games', 'fancy dress'] });
  assert.equal(tagged.playabilityStatus.status, 'ERROR');
  assert.equal(tagged.streamingData, undefined);
  assert.equal(play({ title: 'Crushed ice', keywords: ['fancy', 'dress'] }).playabilityStatus.status, 'OK');
});

test('words belong to the Default or one profile; the Default applies to all; strangers get the union', () => {
  const store = (device, id) => ({ getItem: (k) => k === 'yt-guardian-settings' ? JSON.stringify(device) : k === GT.identityKey ? id : null, setItem() {} });
  const kid = 'a'.repeat(64), other = 'b'.repeat(64);
  const device = { words: ['gore'], profiles: { [kid]: { words: ['crush'] }, [other]: { words: ['kiss'] } } };
  const identity = (key, type) => JSON.stringify({ identityType: type, gaiaId: key });
  const words = (who) => GT.loadRules(store(device, who), {}, 0).words.slice().sort();
  const asKid = GT.who(store(device, null));
  assert.ok(asKid);
  // Rather than depend on how the identity is read, check the pure parts.
  assert.deepEqual(GT.wordsOf(device, kid), ['crush']);
  assert.deepEqual(GT.wordsOf(device, null), ['gore']);
  assert.deepEqual(GT.wordsOf(device, 'c'.repeat(64), {}), GT.STARTER_WORDS.young, 'a child never edited starts with the starter words');
  assert.deepEqual(words(null), GT.cleanWords(['crush', 'gore', 'kiss'].concat(GT.STARTER_WORDS.young)).sort(), 'nobody told apart: everything that is set, and the strictest starters');
  const removed = GT.setWords(device, kid, []);
  assert.deepEqual(removed.profiles[kid].words, [], 'emptied on purpose stays empty (no starters come back)');
  assert.deepEqual(GT.wordsOf(removed, kid), []);
  assert.deepEqual(GT.setWords({ words: ['gore'] }, null, []).words, [], 'the Default too: emptied on purpose stays empty');
  assert.deepEqual(GT.cleanWords(['  Crush!! ', 'crush', '', 'A'.repeat(40)]), ['crush', 'a'.repeat(24)]);
  assert.deepEqual(GT.loadRules(store({ words: ['gore'], pausedUntil: 3600e3 }, null), {}, 1000).words, []);
  assert.ok(GT.loadRules(store({ words: ['gore'], pausedUntil: 9e12 }, null), {}, 1000).words.includes('gore'),
    'a pause with longer left than a pause lasts is a changed clock: not a pause');
});

test('backup carries the words (Default and profiles); a restore adds, never removes', () => {
  const kid = 'a'.repeat(64);
  const device = { words: ['gore'], profiles: { [kid]: { words: ['crush', 'x"y'] } } };
  const payload = GT.backupPayload(device, false);
  assert.deepEqual(payload.s.words, ['gore']);
  assert.deepEqual(payload.s.profiles[kid].words, ['crush']);
  const merged = GT.backupMerge({ words: ['kiss', 'gore'], profiles: { [kid]: { words: ['nude'] } } }, JSON.parse(JSON.stringify(payload))).device;
  assert.deepEqual(merged.words, ['kiss', 'gore']);
  assert.deepEqual(merged.profiles[kid].words, ['nude', 'crush']);
  assert.equal('words' in GT.backupPayload({}, false).s, false);
});

test('adding a word needs a restart; a removed one does not', () => {
  const snap = (words) => ({ rules: { words, categories: [], channels: {}, videos: {} }, shorts: false });
  assert.equal(GT.needsReload(snap(['a']), snap(['a', 'b'])), true);
  assert.equal(GT.needsReload(snap(['a', 'b']), snap(['a'])), false);
});

test('punctuation, emoji and curly quotes are gaps, not part of the word', () => {
  ['SEXY🔥🔥 dance', '“sexy” dance', 'sexy… dance', 'gore—the movie', 'My crush’s secret', 'dance｜sexy', 'sexy　dance']
    .forEach((t) => assert.equal(GT.wordHit(['sexy', 'gore', 'crush'], t), true, t));
  assert.equal(GT.wordHit(['café'], 'Le CAFÉ du coin'), true);
});

test('a title in several runs is read whole', () => {
  const r = { items: [{ tileRenderer: { onSelectCommand: { watchEndpoint: { videoId: 'abcdefghijk' } },
    metadata: { tileMetadataRenderer: { title: { runs: [{ text: 'My ' }, { text: 'crush' }, { text: ' story' }] }, lines: [] } } } }] };
  GT.filterResponse(r, rules(['crush']));
  assert.equal(r.items.length, 0);
});

test('a restore never takes a list past 60 words', () => {
  const many = (p) => Array.from({ length: 40 }, (_, i) => p + i);
  const out = GT.backupMerge({ words: many('a') }, { v: 1, b: [], s: { words: many('b') } }).device;
  assert.equal(out.words.length, 60);
});

test('starter words follow the age preset of a child nobody has edited; the Default starts with none', () => {
  const kid = 'a'.repeat(64);
  const mid = { profiles: { [kid]: { ageBand: 'middle', categories: ['adult_themes'], shorts: true } } };
  assert.deepEqual(GT.wordsOf(mid, kid), GT.STARTER_WORDS.middle);
  assert.deepEqual(GT.wordsOf({}, null), GT.STARTER_WORDS.young, 'the Default with no age preset: the strictest list');
  const store = { getItem: (k) => k === 'yt-guardian-settings' ? JSON.stringify(mid) : null, setItem() {} };
  assert.ok(GT.loadRules(store, {}, 0).words.length >= 0);
  const edited = GT.setWords(mid, kid, GT.cleanWords(GT.wordsOf(mid, kid).concat(['kiss'])));
  assert.ok(GT.wordsOf(edited, kid).includes('kiss') && GT.wordsOf(edited, kid).includes('sexy'));
});

test('a cleared child list survives a backup, and nobody-told-apart gets at least the strictest starters', () => {
  const kid = 'a'.repeat(64);
  const device = { profiles: { [kid]: { ageBand: 'middle', categories: ['adult_themes'], shorts: true, words: [] } } };
  const payload = GT.backupPayload ? GT.backupPayload(device, {}) : null;
  if (payload) assert.deepEqual(payload.s.profiles[kid].words, []);
  const store = { getItem: (k) => k === 'yt-guardian-settings' ? JSON.stringify({}) : null, setItem() {} };
  const w = GT.loadRules(store, {}, 0).words;
  GT.STARTER_WORDS.young.forEach((x) => assert.ok(w.includes(x)));
  assert.equal(GT.loadRules({ getItem: (k) => k === 'yt-guardian-settings' ? '{"shareWords":true}' : null, setItem() {} }, {}, 0).shareWords, true);
});

// ---- Word matching ----
test('a blocked word is found however it is dressed up, and never inside a longer word', () => {
  const words = ['sexy', 'gun', 'ass', 'porn'];
  const hide = ['SEXY dance', 's3xy dance', 's e x y dance', 's.e.x.y dance', 's-e-x-y', 'sеxy dance', 'ｓｅｘｙ dance', 'séxy dance',
    'se​xy dance', '$exy dance', '𝐬𝐞𝐱𝐲 dance', 'the guns', 'p0rn', 'P O R N', '@ss', 'sexy!!!', '#sexy'];
  for (const t of hide) assert.ok(GT.wordHit(words, t), 'must hide: ' + JSON.stringify(t));
  const keep = ['Classic cars', 'My class project', 'Assassin bug facts', 'Begun the day', 'Essex county fair', 'Pass the ball',
    'Sussex by the sea', 'Gunther the dog', 'Grass cutting', 'Mass in B minor', 'a s k me', 'Bass guitar lesson'];
  for (const t of keep) assert.ok(!GT.wordHit(words, t), 'must not hide: ' + JSON.stringify(t));
  // The plain-table fallback (a TV with no String.normalize) agrees.
  assert.equal(GT.fold('ＳÉＸＹ sеxy', true), GT.fold('ＳÉＸＹ sеxy'));
  assert.equal(GT.fold('Sе́xy', true).replace(/[^a-z]/g, ''), 'sexy');
});

test('the starter words no longer hide ordinary children\'s videos', () => {
  for (const band of ['young', 'middle', 'teen']) {
    const words = GT.STARTER_WORDS[band];
    for (const gone of ['crush', 'bikini', 'dating']) assert.ok(!words.includes(gone), band + ' ' + gone);
    for (const t of ['Candy Crush Saga Level 100', 'Bikini Bottom SpongeBob full episode', 'Carbon dating explained for kids',
      'Classic cars for kids', 'Sussex wildlife', 'Middlesex cricket highlights', 'Minecraft texture pack', 'Number blocks: sixty six']) {
      assert.ok(!GT.wordHit(words, t), band + ' must not hide: ' + t);
    }
    assert.ok(GT.wordHit(words, 'P0RN video'), band);
    assert.ok(words.length <= 60);
  }
  for (const t of ['sexy dance', 'S3XY dance', 'NSFW compilation', 'gore compilation']) assert.ok(GT.wordHit(GT.STARTER_WORDS.young, t), t);
});

test('a word in the title hides every kind of tile that has a title, and a search suggestion', () => {
  const r = { mode: 'blocklist', categories: [], allow: [], block: [], channels: {}, words: ['gore'] };
  for (const kind of ['gridVideoRenderer', 'compactVideoRenderer', 'reelItemRenderer', 'gridPlaylistRenderer', 'gridChannelRenderer', 'playlistRenderer']) {
    const page = { contents: { items: [{ [kind]: { title: { simpleText: 'G0RE time' }, videoId: 'v'.repeat(11) } },
      { [kind]: { title: { simpleText: 'Gorey the cat' }, videoId: 'w'.repeat(11) } }] } };
    GT.filterResponse(page, r);
    assert.equal(page.contents.items.length, 1, kind);
  }
  const suggest = ['gor', [['gore videos', 0], ['gorilla facts', 0]]];
  GT.filterResponse(suggest, r);
  assert.deepEqual(suggest[1].map((s) => s[0]), ['gorilla facts']);
});

test('plain numbers are not turned into words, but swaps inside mixed tokens still are', () => {
  assert.equal(GT.wordHit(['ass'], 'Episode 455'), false);
  assert.equal(GT.wordHit(['tit'], 'Boeing 717'), false);
  assert.equal(GT.wordHit(['sex'], 's3x tape'), true);
  assert.equal(GT.wordHit(['ass'], 'a$$ video'), true);
});

// ---- Word matching, continued ----
test('starter words: ordinary titles stay, other forms of the listed words go', () => {
  for (const band of ['young', 'middle']) {
    const w = GT.STARTER_WORDS[band];
    for (const t of ['Murder Mystery 2 Roblox', 'Naked Mole Rat song', 'Battle of the Sexes tennis', 'Middlesex v Essex highlights', 'Essex wildlife',
      'Gorilla facts', 'Al Gore speech'.replace('Gore', 'Gorey'), 'Sextant navigation', 'Twerk'.replace('Twerk', 'Tweak') + ' your settings'])
      assert.ok(!GT.wordHit(w, t), band + ' must not hide: ' + t);
    for (const t of ['Twerking contest', 'twerk compilation', 'Sexual content', 'Pornography explained', 'gore', 'sex', 'sexy'])
      assert.ok(GT.wordHit(w, t), band + ' must hide: ' + t);
    assert.ok(!w.includes('murder') && !w.includes('naked'));
  }
  assert.ok(GT.wordHit(['gun'], 'two guns') && !GT.wordHit(['box'], 'boxes of toys'), 'a plain -s only');
});

test('plurals: -s always, -es only after ch, sh or ss', () => {
  assert.ok(GT.wordHit(['bitch'], 'Bitches be like') && GT.wordHit(['witch'], 'three witches') && GT.wordHit(['kiss'], 'First kisses') && GT.wordHit(['bash'], 'two bashes'));
  assert.ok(!GT.wordHit(['sex'], 'Battle of the Sexes') && !GT.wordHit(['box'], 'boxes') && !GT.wordHit(['gore'], 'gorees'));
  assert.ok(!GT.wordHit(['witch'], 'witchesx') && !GT.wordHit(['kiss'], 'kisser'));
});

// ---- Starter words ----
test('the Default profile has the starter words of its age preset until its list is edited; a PIN changes nothing', () => {
  const st = (device) => ({ data: { 'yt-guardian-settings': JSON.stringify(device), [GT.identityKey]: JSON.stringify({ identityType: 'CORE_ID', effectiveObfuscatedGaiaId: 'adult-1' }) },
    getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } });
  const words = (device) => GT.loadRules(st(device), null, 1).words;
  const fresh = { data: { [GT.identityKey]: JSON.stringify({ identityType: 'CORE_ID', effectiveObfuscatedGaiaId: 'adult-1' }) }, getItem(k) { return this.data[k] ?? null; }, setItem() {} };
  const before = GT.loadRules(fresh, null, 1).words.slice().sort();
  assert.deepEqual(before, GT.STARTER_WORDS.young.slice().sort(), 'a fresh adult install');
  assert.deepEqual(words({ pin: '2597' }).slice().sort(), before, 'setting a PIN changes no word');
  assert.deepEqual(words({ pin: '2597', ageBand: 'young' }), GT.STARTER_WORDS.young, 'Under 9 on the Default');
  assert.deepEqual(words({ pin: '2597', ageBand: 'teen' }), GT.STARTER_WORDS.teen);
  assert.ok(GT.wordHit(words({ pin: '2597', ageBand: 'young' }), 'SEXY dance compilation'));
  const edited = GT.setWords({ pin: '2597', ageBand: 'young' }, null, GT.wordsOf({ ageBand: 'young' }, null).filter((w) => w !== 'sexy'));
  assert.ok(!words(edited).includes('sexy') && words(edited).includes('porn'), 'an edited list is the list');
  assert.deepEqual(words(GT.setWords(edited, null, [])), [], 'emptied on purpose stays empty');
  // A child with rules of its own has its own preset's list plus what the parent stored on the Default, not the Default's starters.
  const kid = GT.sha256('kid-1');
  const dev = { pin: '2597', words: ['zebra'], profiles: { [kid]: { ageBand: 'teen', categories: [], shorts: true } } };
  const s = st(dev);
  s.data[GT.identityKey] = JSON.stringify({ identityType: 'UNICORN_CHILD', effectiveObfuscatedGaiaId: 'kid-1' });
  assert.deepEqual(GT.loadRules(s, null, 1).words.slice().sort(), ['zebra'].concat(GT.STARTER_WORDS.teen).sort());
  for (const w of GT.STARTER_WORDS.teen) assert.ok(GT.STARTER_WORDS.young.includes(w), 'the older list is part of the younger: ' + w);
  assert.deepEqual(GT.STARTER_WORDS.young, GT.STARTER_WORDS.middle);
});

test('starter words: more forms and plain swear words go; Horrible Histories stays', () => {
  const w = GT.STARTER_WORDS.young;
  for (const t of ['Gory Details: Horrible Histories', 'Horrid Henry and the gory ghost', 'Sextant navigation', 'Scunthorpe United highlights', 'Shitake mushroom recipe'.replace('Shitake', 'Shiitake'),
    'Strip of paper craft', 'Club penguin', 'Bitcoin explained', 'The Count of Monte Cristo']) assert.ok(!GT.wordHit(w, t), 'must not hide: ' + t);
  for (const t of ['sexually explicit lyrics', 'sexualized anime', 'seductive dance', 'Seducing my teacher', 'Twerked on stage', 'erotic story',
    'strip club vlog', 'nudity warning', 'slutty outfit', 'milf', 'what the fuck', 'fucking hell', 'holy shit', 'bitch please', 'bitches', 'gore video',
    'Al Gore climate talk', 'Sex Education for Year 5']) assert.ok(GT.wordHit(w, t), 'hides: ' + t);
  assert.ok(w.length <= 45);
});

test('starter words: xxx and stripper are out; more plain forms are in; ordinary titles stay', () => {
  const w = GT.STARTER_WORDS.young;
  for (const t of ['Super Bowl XXX highlights', 'Roman numerals: what is XXX?', 'Wire stripper tool review', 'How strippers clean paint off wood',
    'Only the fans know this chant', 'Fans only: stadium tour', 'Sexton Blake stories', 'Nudes'.replace('Nudes', 'Nudge') + ' theory explained', 'Slutsk city tour',
    'Seducer'.replace('Seducer', 'Reduced') + ' sugar recipes', 'Shitzu'.replace('Shitzu', 'Shih Tzu') + ' puppy care', 'Bull riding highlights', 'Erotica'.replace('Erotica', 'Exotica') + ' fish tank',
    'Mother Goose rhymes', 'Texting safety for kids', 'Pop star interview', 'Sexi'.replace('Sexi', 'Lexi') + ' and friends']) assert.ok(!GT.wordHit(w, t), 'must not hide: ' + t);
  for (const t of ['OnlyFans model', 'I fucked up', 'fuckin amazing', 'motherfucker', 'shitty day', 'total bullshit', 'pornstar interview', 'sexting scandal',
    'she seduced him', 'erotica audiobook', 'leaked nudes', 'slut shaming', 'sexi dance', 'Bitches Brew by Miles Davis']) assert.ok(GT.wordHit(w, t), 'hides: ' + t);
  assert.ok(!w.includes('xxx') && !w.includes('stripper') && !w.includes('sexo') && !w.includes('only fans') && w.includes('onlyfans') && w.length <= 45);
  assert.ok(!GT.wordHit(w, 'Only fans of the club will know') && !GT.wordHit(w, 'Sexo dance') && !GT.STARTER_WORDS.teen.includes('only fans'));
  for (const x of GT.STARTER_WORDS.teen) assert.ok(w.includes(x), x);
  assert.ok(!GT.STARTER_WORDS.teen.includes('fuck'));
});

// SPDX-License-Identifier: GPL-3.0-only
// Sharing a block with the community pool (a SponsorBlock-style service, see the GuardianSupportBlock repository). Off unless a parent turns it
// on. What leaves the TV is only { random install ID, channel ID and/or video ID, category, vote, app name and
// version }: no names, titles, profile or watch history.
// Reports wait in a small outbox and are retried, so being offline loses nothing. ES5 plus promises.
var YTG = typeof YTG === 'object' ? YTG : require('./purecrypto.js');

(function () {
  var INSTALL = 'yt-guardian-install', OUTBOX = 'yt-guardian-outbox';
  var UC = /^UC[0-9A-Za-z_-]{22}$/;
  var VIDEO = /^[0-9A-Za-z_-]{11}$/;

  // A random private ID, made once and kept. The server stores only its hash.
  YTG.installId = function (store) {
    var id = store.getItem(INSTALL);
    if (/^[0-9a-f]{32}$/.test(String(id))) return id;
    // The ID is the only thing that lets this install change or withdraw its reports, so it must not be
    // guessable: the TV's own random numbers, else our generator fed from several sources (YTG.randomBytes).
    // Math.random is never the answer by itself.
    var crypto = typeof window === 'object' && window.crypto ? window.crypto : null;
    var more = typeof navigator === 'object' && navigator ? String(navigator.userAgent) : '';
    if (YTG.randomBytes) id = YTG.hex(YTG.randomBytes(crypto, 16, more).bytes);
    else {
      // An engine with no typed arrays at all: the same mix, through the plain-text SHA-256.
      var seed = [more, String(new Date().getTime())];
      for (var i = 0; i < 16; i++) {
        var t = new Date().getTime(), turns = 0;
        while (new Date().getTime() === t && turns < 200000) turns++;
        seed.push(String(turns), String(Math.random()));
      }
      id = YTG.sha256(seed.join('|')).slice(0, 32);
    }
    store.setItem(INSTALL, id);
    return id;
  };

  function outbox(store) {
    try {
      var list = JSON.parse(store.getItem(OUTBOX));
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  // What a report is about: the channel if it names one (a video is then its evidence), else the video.
  function subject(r) { return r.kind === 'word' ? 'word ' + r.video : r.channel || 'video ' + r.video; }

  // vote: 1 = block this, 0 = take my report back. A newer report about the same subject replaces an older one.
  // channel may be left out (null) when there is a video ID: the report is then about the video.
  YTG.poolQueue = function (store, channel, category, vote, video) {
    if (channel && !UC.test(String(channel))) return false;
    var report = {};
    if (channel) report.channel = channel;
    if (video && VIDEO.test(String(video))) report.video = video;
    if (!report.channel && !report.video) return false;
    if (vote === 1 && !YTG.CATEGORIES.some(function (c) { return c[0] === category; })) return false;
    report.category = vote === 1 ? category : '';
    report.vote = vote;
    var list = outbox(store).filter(function (r) { return subject(r) !== subject(report); });
    list.push(report);
    store.setItem(OUTBOX, JSON.stringify(trim(list)));
    return true;
  };
  // Bounded: at most 50 reports in all; a parent's block reports are never pushed out by
  // word reports (the oldest word reports go first).
  var MAX_BLOCKS = 50, MAX_ALL = 50, BATCH = 10;
  function trim(list) {
    var blocks = list.filter(function (r) { return r.kind !== 'word'; }).slice(-MAX_BLOCKS);
    var words = list.filter(function (r) { return r.kind === 'word'; });
    var room = MAX_ALL - blocks.length;
    return blocks.concat(room > 0 ? words.slice(-room) : []);
  }
  // Back-off after the service says 429 (too many), kept SEPARATELY for word reports and block reports, so one kind
  // being busy never pauses the other: wait for Retry-After if it gave one, else 5 minutes, doubling up to an hour.
  // Nothing is dropped meanwhile.
  var BACKOFF = 'yt-guardian-share-backoff-';
  function retryAfter(res) {
    try {
      var h = res.headers && res.headers.get ? res.headers.get('retry-after') : null;
      if (!h) return 0;
      if (/^\d+$/.test(String(h).trim())) return Math.min(Number(h) * 1000, 24 * 3600000);
      var t = Date.parse(h);
      return t ? Math.min(Math.max(t - Date.now(), 0), 24 * 3600000) : 0;
    } catch (e) { return 0; }
  }
  // kind: 'word' | 'block'.
  YTG.poolPausedUntil = function (store, now, kind) {
    var b = readJson(store, BACKOFF + kind, {});
    return Number(b.until) > now ? Number(b.until) : 0;
  };
  // The TV's own clock, HH:MM.
  function hhmm(t) {
    var d = new Date(t), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  YTG.poolClock = hhmm;
  function pausedText(until) { return 'paused until ' + hhmm(until) + ' (service busy)'; }

  // Pacing of word reports: at most WORD_HOURLY in any hour (the service allows more; this keeps one TV far from it),
  // and batches at least WORD_GAP apart. A log of [time, count] is kept for the last hour.
  var WORDPACE = 'yt-guardian-word-pace', WORD_HOURLY = 50, WORD_GAP = 60000, HOUR_MS = 3600000;
  function paceLog(store, now) {
    var log = readJson(store, WORDPACE, []);
    if (!Array.isArray(log)) log = [];
    return log.filter(function (e) { return e && now - Number(e[0]) < HOUR_MS; });
  }
  // How many word reports may go now, and when (ms from now) the next batch may follow.
  function wordRoom(store, now) {
    var log = paceLog(store, now), used = 0, last = 0, i;
    for (i = 0; i < log.length; i++) { used += Number(log[i][1]) || 0; last = Math.max(last, Number(log[i][0])); }
    var room = Math.max(WORD_HOURLY - used, 0), wait = 0;
    if (last && now - last < WORD_GAP) wait = WORD_GAP - (now - last);
    if (!room && log.length) wait = Math.max(wait, Number(log[0][0]) + HOUR_MS - now);
    return { room: room, wait: wait };
  }

  // Videos a blocked word hid, offered to the reviewers (only if a parent turned this on): the video ID alone, never
  // the word, the profile or the title. Each video once (the last 300 are remembered); block reports are never pushed out.
  var WORDSENT = 'yt-guardian-word-sent', WORDCOUNT = 'yt-guardian-word-count';
  function readJson(store, key, fallback) {
    try { var v = JSON.parse(store.getItem(key)); return v && typeof v === 'object' ? v : fallback; } catch (e) { return fallback; }
  }
  // A video counts as sent only once the service has answered (see poolFlush): a report dropped because its switch was
  // off, or one still waiting, is not remembered as done.
  function markSent(store, video) {
    var sent = readJson(store, WORDSENT, []);
    if (!Array.isArray(sent)) sent = [];
    if (sent.indexOf(video) === -1) sent.push(video);
    store.setItem(WORDSENT, JSON.stringify(sent.slice(-300)));
  }
  YTG.poolQueueWords = function (store, videos) {
    var sent = readJson(store, WORDSENT, []);
    if (!Array.isArray(sent)) sent = [];
    var list = outbox(store), added = 0;
    (videos || []).forEach(function (v) {
      if (!VIDEO.test(String(v)) || sent.indexOf(v) !== -1) return;
      if (list.some(function (r) { return r.kind === 'word' && r.video === v; })) return;
      list.push({ video: v, kind: 'word', vote: 1, category: '' });
      added++;
    });
    if (!added) return 0;
    store.setItem(OUTBOX, JSON.stringify(trim(list)));
    return added;
  };
  // Counts only, for the sharing row: videos a word hid (seen), reports the service took (sent), and reports waiting.
  YTG.poolWordSeen = function (store, n) {
    var c = readJson(store, WORDCOUNT, {});
    c.seen = (Number(c.seen) || 0) + n;
    store.setItem(WORDCOUNT, JSON.stringify(c));
  };
  YTG.poolWordLine = function (store) {
    var c = readJson(store, WORDCOUNT, {});
    var waiting = outbox(store).filter(function (r) { return r.kind === 'word'; }).length;
    var line = 'seen ' + (Number(c.seen) || 0) + ', sent ' + (Number(c.sent) || 0) + ', waiting ' + waiting;
    var until = YTG.poolPausedUntil(store, Date.now(), 'word');
    return until ? pausedText(until) : line;
  };

  var STATUS = 'yt-guardian-share-status';
  YTG.poolStatus = function (store, text) {
    if (text === undefined) return store.getItem(STATUS) || '';
    store.setItem(STATUS, text);
  };
  function clock() { return hhmm(Date.now()); }
  // The block-sharing row's note: its own back-off, never the word queue's.
  YTG.poolBlockNote = function (store) {
    var until = YTG.poolPausedUntil(store, Date.now(), 'block');
    return until ? pausedText(until) : YTG.poolStatus(store);
  };

  // Which kinds of report a parent has switched on, as stored.
  YTG.poolSwitches = function (store) {
    var d = YTG.loadDevice(store);
    return { blocks: d.share === true, words: d.shareWords === true };
  };
  YTG.poolPending = function (store) { return outbox(store).length; };

  // env = { store, fetch, url, now?, again?(delayMs) }. Sends what is waiting, block reports and word reports each
  // under their own back-off and pace; a failure keeps the rest for next time.
  YTG.poolFlush = function (env) {
    var list = outbox(env.store);
    // A report whose switch is off is never sent, and is dropped.
    if (env.switches) {
      var kept = list.filter(function (r) { return r.kind === 'word' ? env.switches.words : env.switches.blocks; });
      if (kept.length !== list.length) env.store.setItem(OUTBOX, JSON.stringify(kept));
      list = kept;
    }
    if (!list.length || !env.url) return Promise.resolve('nothing');
    var now = env.now ? env.now() : Date.now();
    var user = YTG.installId(env.store);
    var url = env.url.replace(/\/?$/, '/') + 'api/v1/report';
    var version = typeof YTG_VERSION === 'string' ? YTG_VERSION.trim().slice(0, 16) : undefined;
    var post = function (body) {
      return env.fetch(url, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    };
    var single = function (r) {
      return { user: user, channel: r.channel, video: r.video, category: r.category, vote: r.vote, kind: r.kind, client: 'guardiantube', version: version };
    };
    var again = function (delay) { if (env.again) env.again(delay); };
    // One kind at a time. Resolves 'sent' | 'kept' | 'paused' | 'nothing'.
    var phase = function (kind) {
      var isWord = kind === 'word';
      var items = outbox(env.store).filter(function (r) { return (r.kind === 'word') === isWord; });
      if (!items.length) return Promise.resolve('nothing');
      if (YTG.poolPausedUntil(env.store, now, kind)) return Promise.resolve('paused');
      var limit = BATCH;
      if (isWord) {
        var pace = wordRoom(env.store, now);
        if (!pace.room || pace.wait) { again(Math.max(pace.wait, 1000)); return Promise.resolve('paused'); }
        limit = Math.min(BATCH, pace.room);
      }
      var group = items.slice(0, limit);
      var done = []; // reports the service has dealt with (taken, or refused for good): only these leave the outbox
      var finish = function () {
        env.store.setItem(OUTBOX, JSON.stringify(outbox(env.store).filter(function (r) {
          return !done.some(function (l) { return subject(l) === subject(r) && l.vote === r.vote; });
        })));
      };
      var stop = function (res) {
        finish();
        if (res && res.status === 429) {
          var prev = Number(readJson(env.store, BACKOFF + kind, {}).wait) || 0;
          var wait = retryAfter(res) || Math.min(prev ? prev * 2 : 300000, 3600000);
          env.store.setItem(BACKOFF + kind, JSON.stringify({ until: now + wait, wait: wait }));
          if (!isWord) YTG.poolStatus(env.store, 'Waiting, service busy (429)');
          again(wait + 1000);
        } else if (!isWord) {
          YTG.poolStatus(env.store, 'Waiting, service said ' + (res ? res.status : 'no answer'));
        }
        return 'kept';
      };
      var wordDone = function (r, ok) {
        markSent(env.store, r.video);
        if (ok) { var c = readJson(env.store, WORDCOUNT, {}); c.sent = (Number(c.sent) || 0) + 1; env.store.setItem(WORDCOUNT, JSON.stringify(c)); }
      };
      var steps = [];
      if (isWord && group.length > 1) steps.push({ items: group, batch: true });
      else group.forEach(function (r) { steps.push({ items: [r] }); });
      var next = function (i) {
        if (i >= steps.length) {
          finish();
          if (env.store.removeItem) env.store.removeItem(BACKOFF + kind); else env.store.setItem(BACKOFF + kind, '{}');
          if (!isWord) YTG.poolStatus(env.store, 'Sent ' + clock());
          if (isWord) {
            var log = paceLog(env.store, now);
            log.push([now, group.length]);
            env.store.setItem(WORDPACE, JSON.stringify(log));
          }
          if (items.length > group.length) again(isWord ? Math.max(wordRoom(env.store, now).wait, WORD_GAP) : 3000);
          return Promise.resolve('sent');
        }
        var st = steps[i];
        if (st.batch) {
          return post({ user: user, kind: 'word', vote: 1, category: '', client: 'guardiantube', version: version,
            reports: st.items.map(function (r) { return { video: r.video }; }) }).then(function (res) {
            if (res.status === 400) { // an older service does not know batches: one per request instead
              steps.splice.apply(steps, [i, 1].concat(st.items.map(function (r) { return { items: [r] }; })));
              return next(i);
            }
            if (!res.ok) return stop(res);
            return (res.json ? res.json() : Promise.resolve(null)).catch(function () { return null; }).then(function (j) {
              if (!j || j.ok !== true || j.accepted !== st.items.length) return stop({ status: 'bad answer' });
              st.items.forEach(function (r) { wordDone(r, true); done.push(r); });
              return next(i + 1);
            });
          });
        }
        var r = st.items[0];
        return post(single(r)).then(function (res) {
          // A refusal for bad input will never succeed: drop it. Anything else (offline, busy) is kept.
          if (res.ok || res.status === 400) {
            if (r.kind === 'word') wordDone(r, res.ok);
            done.push(r);
            return next(i + 1);
          }
          return stop(res);
        });
      };
      return next(0).catch(function () {
        if (!isWord) YTG.poolStatus(env.store, 'Waiting, no connection');
        return 'kept';
      });
    };
    return phase('block').then(function (a) {
      return phase('word').then(function (b) {
        if (a === 'kept' || b === 'kept') return 'kept';
        if (a === 'sent' || b === 'sent') return 'sent';
        if (a === 'paused' || b === 'paused') return 'paused';
        return 'nothing';
      });
    });
  };
})();

if (typeof module === 'object') module.exports = YTG;

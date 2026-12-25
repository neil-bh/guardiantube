// SPDX-License-Identifier: GPL-3.0-only
// Installs the filter ahead of TizenTube: TizenTube wraps JSON.parse later, so it only sees filtered data.
// YTG_FAMILY (family settings built into the app) is written by tools/build just before this file.
(function () {
  var parse = JSON.parse;
  var family = typeof YTG_FAMILY === 'object' ? YTG_FAMILY : null;
  // Rules are always had: stored settings that cannot be used give the strictest rules, and it is counted where
  // the parent sees it ("Filter errors").
  var loadFailed = 0;
  var load = function () {
    var got = YTG.loadRulesSafe(window.localStorage, family);
    if (got.failed) loadFailed++;
    return got.rules;
  };
  // "PIN to switch to a looser profile": note the profile in use before any rules are loaded. A fault here
  // changes nothing: the rules in force stay.
  // Every restart the app makes itself: what was given in this sitting (the PIN for this profile, a pause) is
  // marked first, for a TV that does not keep sessionStorage over a restart. The mark is for one profile only.
  var restart = function () {
    try { if (YTG.markRestart) YTG.markRestart(window.localStorage, window.sessionStorage, Date.now()); } catch (e) { /* asked again */ }
    window.location.reload();
  };
  var switched = function (start) {
    try {
      // Held on the rules of the profile before: open menus are locked again, so the settings door asks for the PIN.
      if (start ? YTG.profileStart(window.localStorage, window.sessionStorage, family, Date.now()) : YTG.profileSwitch(window.localStorage, family)) {
        YTG.revoke(window.sessionStorage);
        window.sessionStorage.removeItem(YTG.UNLOCK_KEY);
      }
    } catch (e) { console.error('Guardian: cannot note the profile change', e); }
  };
  // Shorts is TizenTube's own switch, one for the whole app: set it for the profile in use before TizenTube reads it.
  var config = function () {
    try { return parse(window.localStorage.getItem('ytaf-configuration')) || {}; } catch (e) { return {}; }
  };
  var applyShorts = function () {
    try {
      var want = YTG.loadSettings(window.localStorage, family).shorts, now = config();
      if ((now.enableShorts !== false) !== want) {
        now.enableShorts = want;
        window.localStorage.setItem('ytaf-configuration', JSON.stringify(now));
      }
    } catch (e) {
      console.error('Guardian: cannot set Shorts for this profile', e);
    }
  };
  var last = null;
  try {
    last = parse(window.localStorage.getItem('yt-guardian-last'));
  } catch (e) {
    console.error('Guardian: cannot read the last channel', e);
  }
  // Before the rules are loaded: a clock that was set back ends any pause, grant or unlocked menu.
  var guard = function () {
    try { return YTG.clockGuard(window.localStorage, window.sessionStorage, Date.now()); } catch (e) { return false; }
  };
  guard();
  // A pause does not outlive the app: a restart or power cycle ends it (a page restart in the same sitting does not).
  try { YTG.pauseAtStart(window.localStorage, window.sessionStorage, Date.now()); } catch (e) { console.error('Guardian: cannot end the pause', e); }
  switched(true);
  // After the start check: a profile held at start has the earlier profile's Shorts setting, and TizenTube reads
  // the switch only now.
  applyShorts();
  var shortsAtStart = config().enableShorts !== false;
  window.guardianTube = { names: {}, last: last, rules: load(), unknown: YTG.unknownKinds,
    totals: { tiles: 0, noId: 0, removed: 0, playbackBlocked: 0, faults: 0, failed: 0, errors: 0 } };
  // What the filter could not check is hidden or refused, and counted where the parent can see it (the main
  // menu shows the count). Written at most every ten seconds, so a bad day at YouTube is not a write per response.
  var faultsWaiting = 0, faultsWritten = 0;
  var noteFaults = function (n) {
    faultsWaiting += n;
    var now = Date.now();
    if (now - faultsWritten < 10000 && now >= faultsWritten) return;
    faultsWritten = now;
    try { YTG.faultsAdd(window.localStorage, faultsWaiting, now); } catch (e) { /* counted in totals all the same */ }
    faultsWaiting = 0;
  };
  if (loadFailed) { noteFaults(loadFailed); loadFailed = 0; }
  // Who the rules in force were loaded for.
  var loadedFor = YTG.who(window.localStorage).key;
  // Every set of rules used since the app started: something shown under any of them may still be on screen.
  var used = [window.guardianTube.rules];
  // Another profile was picked: take its rules, and restart if something shown earlier is now too loose, or if
  // Shorts must change (TizenTube reads that switch only when it starts).
  var follow = function (who) {
    if (who.key === loadedFor) return;
    loadedFor = who.key;
    try { window.sessionStorage.removeItem(YTG.LIFT_KEY); } catch (e) { /* asked again at the next start */ }
    // A PIN given for the profile before is not carried to this one, nor back to that one later.
    YTG.liftedNow = null;
    switched();
    window.guardianTube.rules = load();
    applyShorts();
    var after = { rules: window.guardianTube.rules, shorts: config().enableShorts !== false };
    // Something blocked now that was not under rules used earlier may still be on screen.
    var newly = function (rules) {
      return ['block', 'blockNames'].some(function (name) {
        return (after.rules[name] || []).some(function (x) { return (rules[name] || []).indexOf(x) === -1; });
      });
    };
    var stale = after.shorts !== shortsAtStart || used.some(newly) || (!!YTG.needsReload && used.some(function (rules) {
      return YTG.needsReload({ rules: rules, shorts: shortsAtStart }, after);
    }));
    used.push(after.rules);
    if (!stale || !window.location) return;
    if (who.key) return restart();
    // No account to be seen may only be the moment between two profiles: restart if it is still so shortly after.
    window.setTimeout(function () {
      if (YTG.who(window.localStorage).key === null) restart();
    }, 3000);
  };
  // The identity is cached by the stored text: this runs for every response, and changes are rare.
  var identityText, identity = { type: 'unknown', key: null };
  var unfiltered = function () {
    try {
      var text = window.localStorage.getItem(YTG.identityKey);
      if (text !== identityText) {
        identity = YTG.identity(text);
        identityText = text;
        follow(identity);
      }
      return YTG.isUnfiltered(identity, window.sessionStorage, Date.now());
    } catch (e) {
      return false;
    }
  };
  var remember = function (channel) {
    window.guardianTube.last = channel;
    window.localStorage.setItem('yt-guardian-last', JSON.stringify(channel));
  };
  // A channel blocked by name (from a tile with no ID) now shows its ID: block that too, and reload if it
  // is being watched, so the player is refused. The ID is then known, so this happens once.
  var learn = function (channel) {
    var rules = window.guardianTube.rules;
    if ((rules.blockNames || []).indexOf(YTG.norm(channel.name)) === -1) return;
    if (rules.block.indexOf(channel.id) !== -1 || rules.allow.indexOf(channel.id) !== -1) return;
    var device = YTG.loadDevice(window.localStorage);
    // The ID goes where the name was blocked: for all profiles, or only on the profiles that blocked it (every
    // one of them while the account cannot be told).
    var name = YTG.norm(channel.name), key = YTG.childKey(YTG.who(window.localStorage));
    // The profile in use has an exception for it: nothing to learn.
    var mine = YTG.profileOf(device, key);
    if (mine && (mine.allow || []).indexOf(channel.id) !== -1) return;
    var forAll = YTG.blockedForAll(device, family, { id: null, name: channel.name });
    var holders = forAll ? [device] : Object.keys(device.profiles || {})
      .filter(function (k) { return !key || k === key; }).map(function (k) { return device.profiles[k]; })
      .filter(function (p) { return (p.blockNames || []).indexOf(name) !== -1; });
    if (!holders.length) return;
    holders = holders.filter(function (into) { return (into.block || []).indexOf(channel.id) === -1; });
    if (!holders.length) return;
    holders.forEach(function (into) { into.block = (into.block || []).concat(channel.id); });
    (device.pairs = device.pairs || {})[channel.id] = name;
    // The category chosen when it was blocked by name now has an ID to be shared under.
    var category = (device.tags || {})[YTG.norm(channel.name)];
    if (category) (device.tags = device.tags || {})[channel.id] = category;
    // So does the video it was blocked from: it is the channel report's evidence.
    var evidence = (device.evidence || {})[YTG.norm(channel.name)];
    if (evidence) device.evidence[channel.id] = evidence;
    YTG.saveDevice(window.localStorage, device);
    if (forAll && category && typeof YTG_POOL === 'string' && window.fetch && YTG.poolQueue &&
        YTG.loadSettings(window.localStorage, family).share === true &&
        YTG.poolQueue(window.localStorage, channel.id, category, 1, evidence)) {
      YTG.poolFlushPaced();
    }
    window.guardianTube.rules = load();
    // Reload only once the ID has really been stored, or this would repeat for ever.
    if (window.guardianTube.rules.block.indexOf(channel.id) !== -1 &&
        window.location && String(window.location.hash).indexOf('#/watch') === 0) restart();
  };
  var wordFlush = 0;
  // Sends what waits, ten reports at a time with a pause between batches; a 429 pauses it (see pool.js).
  var againTimer = 0;
  YTG.poolFlushPaced = function () {
    return YTG.poolFlush({ store: window.localStorage, switches: YTG.poolSwitches(window.localStorage), fetch: window.fetch.bind(window),
      url: YTG_POOL, again: function (delay) {
        if (againTimer) window.clearTimeout(againTimer);
        againTimer = window.setTimeout(function () { againTimer = 0; YTG.poolFlushPaced(); }, Math.min(Math.max(Number(delay) || 3000, 1000), 3700000));
      } });
  };
  JSON.parse = function () {
    var result = parse.apply(this, arguments);
    var judged = false;
    try {
      var free = unfiltered(); // first: it notices a change of profile and loads that profile's rules
      var rules = window.guardianTube.rules;
      if (rules.paused && Date.now() >= rules.pausedUntil) window.guardianTube.rules = load();
      var blocked = false;
      if (!free) {
        var stats;
        try {
          stats = YTG.filterResponse(result, window.guardianTube.rules);
        } catch (failed) {
          // filterResponse does not throw; if it ever does, nothing it was given is passed on as it came.
          stats = { faults: 1, failed: 1, removed: 0, playbackBlocked: false };
          try { if (!window.guardianTube.rules.paused) YTG.dropTiles(result, stats); } catch (worse) { /* counted below */ }
          console.error('Guardian: filter failed, content dropped', failed);
        }
        for (var key in stats) window.guardianTube.totals[key] = (Number(window.guardianTube.totals[key]) || 0) + Number(stats[key]);
        blocked = stats.playbackBlocked;
        if (stats.faults) noteFaults(stats.faults);
        if (loadFailed) { noteFaults(loadFailed); loadFailed = 0; }
      }
      judged = true;
      // Videos a blocked word hid go to the reviewers only if a parent turned that on. Its own try, like the next.
      try {
        var hidden = YTG.wordVideos ? YTG.wordVideos.splice(0) : [];
        if (hidden.length && YTG.poolWordSeen) YTG.poolWordSeen(window.localStorage, hidden.length);
        if (hidden.length && (window.guardianTube.rules.shareWords === true || (YTG.poolSwitches && YTG.poolSwitches(window.localStorage).words)) && typeof YTG_POOL === 'string' && window.fetch &&
            YTG.poolQueueWords && YTG.poolQueueWords(window.localStorage, hidden) && !wordFlush) {
          wordFlush = window.setTimeout(function () {
            wordFlush = 0;
            YTG.poolFlushPaced();
          }, 5000);
        }
      } catch (e) {
        console.error('Guardian: cannot share the hidden videos', e);
      }
      // Names on the "Who's watching" list, matched to the profiles this TV knows. Its own try, like the others.
      try {
        if (YTG.accountItems && YTG.accountItems.length) {
          var seen = YTG.accountItems.splice(0);
          // Settings that are stored but did not load must not be written over with only the names.
          var storedText = window.localStorage.getItem('yt-guardian-settings'), storedNow = YTG.loadDevice(window.localStorage);
          var unread = !!storedText && Object.keys(storedNow).length === 0 && String(storedText).replace(/\s/g, '') !== '{}';
          var learned = unread ? null : YTG.learnNames(storedNow, YTG.knownIdentities(window.localStorage), seen);
          var known = YTG.knownIdentities(window.localStorage);
          window.localStorage.setItem('yt-guardian-name-probe', JSON.stringify(YTG.nameProbe(known, seen)));
          if (learned) YTG.saveDevice(window.localStorage, learned);
        }
      } catch (e) {
        console.error('Guardian: cannot read the account names', e);
      }
      // Its own try: a fault here must not affect the filter.
      try {
        var listed = YTG.shortsMenu && identity.key ? YTG.shortsMenu.sent(result) : null;
        if (listed !== null) {
          YTG.shortsMenu.parse = parse;
          YTG.shortsMenu.note(window.localStorage, identity.key, 'sent', listed);
        }
      } catch (e) {
        console.error('Guardian: cannot read the Shorts menu entry', e);
      }
      // Fallback for the watched channel, only on a watch page: previews elsewhere also load players.
      var details = result && result.videoDetails;
      if (details && details.videoId && window.location && String(window.location.hash).indexOf('#/watch') === 0) {
        window.guardianTube.playing = details.videoId;
      }
      if (details && details.channelId && window.location && String(window.location.hash).indexOf('#/watch') === 0) {
        remember({ id: details.channelId,
          name: String(window.guardianTube.names[details.channelId] || details.author || details.channelId) });
      }
      if (result && result.contents && result.contents.singleColumnWatchNextResults) {
        var owner = YTG.findOwner(result.contents.singleColumnWatchNextResults);
        if (owner) {
          window.guardianTube.names[owner.id] = owner.name;
          remember(owner);
          if (!unfiltered()) learn(owner);
        }
      }
    } catch (e) {
      window.guardianTube.totals.errors++;
      console.error('Guardian: filter failed', e);
      // It failed before the response was judged: nothing in it is passed on unchecked.
      if (!judged && !free && !(window.guardianTube.rules && window.guardianTube.rules.paused)) {
        try {
          YTG.dropTiles(result, { removed: 0 });
          noteFaults(1);
        } catch (worse) { /* nothing more can be done here */ }
      }
    }
    return result;
  };
  if (window.setTimeout) {
    // A pause ends even if nothing new is loaded: restart the app with filtering on.
    if (window.guardianTube.rules.paused) {
      window.setTimeout(function () { restart(); }, window.guardianTube.rules.pausedUntil - Date.now());
    }
  }
  // The grant ends (profile changed, or expired): drop it and reload, so nothing fetched unfiltered stays on
  // screen. Dropping it also means this can reload only once.
  if (window.setInterval) {
    var was = unfiltered(), ticks = 0;
    window.setInterval(function () {
      var now = unfiltered();
      if (was && !now) {
        YTG.revoke(window.sessionStorage);
        restart();
      }
      was = now;
      // Twice a minute: the clock. Set back while a pause was running: the pause is over, restart with filtering on.
      if (++ticks % 30 === 0) {
        if (faultsWaiting) noteFaults(0);
        // One failed read at the start must not mean the strictest rules for the whole session: try again.
        if (window.guardianTube.rules.strict) {
          try {
            var again = YTG.loadRulesSafe(window.localStorage, family);
            if (!again.failed) window.guardianTube.rules = again.rules;
          } catch (e) { /* the strictest rules stay */ }
        }
        var paused = !!window.guardianTube.rules.paused;
        if (guard()) {
          window.guardianTube.rules = load();
          if (paused) restart();
        }
      }
    }, 1000);
  }
  // The power button usually suspends a TV app instead of closing it: coming back ends any grant. Done on
  // return, not on hide, because a reload also hides the page.
  // Away for more than five minutes is a new sitting: a running pause is over, a PIN given for a looser profile no
  // longer counts and the start check runs again. One restart at most, and only if the rules in force changed.
  // The beat is timed by the page's own steady clock where there is one, so a wall clock set forward is not a wake.
  var steady = function () {
    try {
      if (window.performance && typeof window.performance.now === 'function') return window.performance.now();
    } catch (e) { /* the wall clock */ }
    return Date.now();
  };
  var hiddenAt = 0, lastBeat = steady(), restartDue = false;
  var watching = function () {
    try { return String(window.location.hash || '').indexOf('#/watch') === 0; } catch (e) { return false; }
  };
  var fingerprint = function (rules) {
    try {
      return JSON.stringify([rules.paused === true, rules.categories, rules.words, rules.block, rules.blockNames, rules.allow, rules.allowNames]);
    } catch (e) {
      return '';
    }
  };
  // byBeat = seen only as a gap between beats (no "hidden" was reported): the restart then waits until no video
  // is playing, so a stall of the app never throws anyone out of a video.
  var woke = function (away, byBeat) {
    if (!(away > YTG.AWAY_MS)) return;
    var before = fingerprint(window.guardianTube.rules), shortsBefore = config().enableShorts !== false;
    try {
      if (YTG.wake(window.localStorage, window.sessionStorage, family, Date.now()).held) {
        try { YTG.revoke(window.sessionStorage); } catch (e1) { /* the menus lock on their own timer */ }
        try { window.sessionStorage.removeItem(YTG.UNLOCK_KEY); } catch (e2) { /* as above */ }
      }
    } catch (e) {
      console.error('Guardian: cannot check the profile on waking', e);
    }
    window.guardianTube.rules = load();
    applyShorts();
    if (fingerprint(window.guardianTube.rules) !== before || (config().enableShorts !== false) !== shortsBefore) {
      if (byBeat && watching()) restartDue = true;
      else restart();
    }
  };
  if (window.document && window.document.addEventListener) {
    window.document.addEventListener('visibilitychange', function () {
      var now = Date.now();
      if (window.document.visibilityState !== 'visible') { hiddenAt = now; return; }
      try { YTG.revoke(window.sessionStorage); } catch (e) { /* the wake check below still runs */ }
      var away = hiddenAt ? now - hiddenAt : 0;
      hiddenAt = 0;
      lastBeat = steady();
      woke(away, false);
    });
  }
  // A TV that freezes the app without saying it was hidden: the gap between two beats shows it.
  if (window.setInterval) {
    window.setInterval(function () {
      var now = steady(), gap = now - lastBeat;
      lastBeat = now;
      if (restartDue && !watching()) { restartDue = false; return restart(); }
      if (!hiddenAt) woke(gap, true);
    }, 5000);
  }
  // Reports a parent chose to share wait in an outbox: send them now if the TV is online.
  var flushing = {};
  try { flushing = YTG.loadSettings(window.localStorage, family); } catch (e) { /* nothing is sent */ }
  if (typeof YTG_POOL === 'string' && window.fetch && YTG.poolFlush && (flushing.share === true || flushing.shareWords === true)) {
    YTG.poolFlushPaced();
  }
  // The shared list: checked on start, then every quarter hour while the app runs (and on coming back from
  // standby, where timers may not have run). A pause has no list address: it ends with a restart.
  var url = window.guardianTube.rules.listUrl;
  var checkList = function (force, done) {
    YTG.updateList(url, { store: window.localStorage, fetch: window.fetch.bind(window),
      now: Date.now(), parse: parse, force: force }).then(function (outcome) {
      if (outcome === 'updated') window.guardianTube.rules = load();
      if (done) done(outcome);
    });
  };
  if (url && window.fetch) {
    window.guardianTube.checkList = checkList;
    checkList(true);
    if (window.setInterval) window.setInterval(function () { checkList(false); }, YTG.LIST_TICK);
    if (window.document && window.document.addEventListener) {
      window.document.addEventListener('visibilitychange', function () {
        if (window.document.visibilityState === 'visible') checkList(false);
      });
    }
  }
})();

// SPDX-License-Identifier: GPL-3.0-only
// Applies Guardian rules to one parsed YouTube TV (TVHTML5) response, in place. ES5.
var GT = typeof GT === 'object' ? GT : require('./rules.js');

(function () {
  var UC = /^UC[0-9A-Za-z_-]{22}$/;
  var VIDEO = /^[0-9A-Za-z_-]{11}$/;

  var list = function (x) { return Array.isArray(x) ? x : []; };
  var IDKEYS = { browseId: 1, channelId: 1, externalChannelId: 1, ucid: 1 };

  // Every channel ID inside a tile, in the order met: its "go to channel" entry, and any channel-ish key.
  // Bounded, so an odd or huge tile cannot stall or overflow the walk.
  function channelIds(node) {
    var out = [], seen = 0;
    (function walk(n, depth) {
      if (!n || typeof n !== 'object' || depth > 16 || seen > 3000) return;
      seen++;
      if (Array.isArray(n)) {
        for (var i = 0; i < n.length; i++) walk(n[i], depth + 1);
        return;
      }
      for (var key in n) {
        var v = n[key];
        if (typeof v === 'string') {
          if (IDKEYS[key] === 1 && UC.test(v) && out.indexOf(v) === -1) out.push(v);
        } else walk(v, depth + 1);
      }
    })(node, 0);
    return out;
  }
  GT.channelIds = channelIds;
  // The first of them (what the hold-OK menu entry names).
  GT.findChannelId = function (node) { return channelIds(node)[0] || null; };

  function textOf(t) {
    if (!t) return null;
    if (typeof t === 'string') return t;
    return t.content || t.simpleText || (Array.isArray(t.runs) && t.runs[0] && t.runs[0].text) || null;
  }
  // The whole of a text, however it is cut into runs.
  function allText(t) {
    if (!t) return null;
    if (Array.isArray(t.runs) && t.runs.length) return t.runs.map(function (r) { return r && r.text || ''; }).join('');
    return textOf(t);
  }

  // ---- Blocked words. A word or phrase matches whole words only, any case: "fancy" does not match "fancy dress"
  // unless the phrase "fancy dress" is the one listed, and "class" never matches "ass". Before matching, the
  // text is folded (GT.fold: accents, unseen characters, full-width and look-alike letters), and three more
  // readings of it are tried: letters split by single separators joined up ("g.u.n", "s e x y"), common digit
  // and symbol swaps (0 1 3 4 5 7 @ $), and both together. A listed word also matches with s added, or es after
  // ch, sh or ss ("witches", "kisses"): not after x, so "sex" does not hide "Battle of the Sexes". ----
  var GAPS = new RegExp('[^' + GT.LETTERS + ']+', 'g');
  var SPLIT = new RegExp('(^|[^' + GT.LETTERS + '])([' + GT.LETTERS + '](?:[^' + GT.LETTERS + '][' + GT.LETTERS + ']){2,})(?![' + GT.LETTERS + '])', 'g');
  var SWAPS = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };
  function swap(folded) {
    return folded.replace(/[^ ]+/g, function (t) { return /^[0-9]+$/.test(t) ? t : t.replace(/[013457@$]/g, function (c) { return SWAPS[c]; }); }).replace(/([a-z])[!|]([a-z])/g, '$1i$2');
  }
  function spaced(folded) { return folded.replace(GAPS, ' ').replace(/^ | $/g, ''); }
  GT.wordNorm = function (text) { return spaced(GT.fold(text)); };
  // The readings of a text, each as ' word word '.
  function readings(text) {
    var f = GT.fold(text), out = [];
    var add = function (s) { s = ' ' + spaced(s) + ' '; if (s.length > 2 && out.indexOf(s) === -1) out.push(s); };
    var joined = f.replace(SPLIT, function (all, before, run) { return before + run.replace(GAPS, ''); });
    add(f);
    add(joined);
    add(swap(f));
    add(swap(joined));
    return out;
  }
  // A list of words, made ready once: each as it is and with its swaps undone.
  var readyKey = null, ready = [];
  function prepare(words) {
    var key = words.join('\n');
    if (key === readyKey) return ready;
    var out = [];
    for (var i = 0; i < words.length; i++) {
      var f = GT.fold(words[i]), plain = spaced(f), swapped = spaced(swap(f));
      if (plain && out.indexOf(plain) === -1) out.push(plain);
      if (swapped && out.indexOf(swapped) === -1) out.push(swapped);
    }
    readyKey = key;
    ready = out;
    return out;
  }
  // words = list of strings; text = a title or a tag. True when any listed word or phrase is in it.
  GT.wordHit = function (words, text) {
    if (!Array.isArray(words) || !words.length || text == null || text === '') return false;
    var want = prepare(words), hays = readings(text);
    for (var h = 0; h < hays.length; h++) {
      for (var i = 0; i < want.length; i++) {
        var w = ' ' + want[i];
        // The word, or its plural: -s, and -es only after ch, sh or ss ("sex" must not hide "Battle of the Sexes").
        if (hays[h].indexOf(w + ' ') !== -1 || hays[h].indexOf(w + 's ') !== -1) return true;
        if (/(ch|sh|ss)$/.test(w) && hays[h].indexOf(w + 'es ') !== -1) return true;
      }
    }
    return false;
  };

  // The title a video tile shows (tileRenderer or lockupViewModel).
  function tileTitle(tile) {
    var meta = tile.metadata && tile.metadata.tileMetadataRenderer;
    var lockup = tile.metadata && tile.metadata.lockupMetadataViewModel;
    return allText(meta && meta.title) || allText(lockup && lockup.title) || null;
  }

  // The channel name a video tile shows: the first line under its title.
  function tileName(tile) {
    var meta = tile.metadata && tile.metadata.tileMetadataRenderer;
    var line = meta && list(meta.lines)[0] && meta.lines[0].lineRenderer;
    var item = line && list(line.items)[0] && line.items[0].lineItemRenderer;
    var lockup = tile.metadata && tile.metadata.lockupMetadataViewModel;
    var rows = lockup && lockup.metadata && lockup.metadata.contentMetadataViewModel &&
      lockup.metadata.contentMetadataViewModel.metadataRows;
    var part = list(rows)[0] && list(rows[0].metadataParts)[0];
    return textOf(item && item.text) || textOf(part && part.text);
  }

  GT.tileName = tileName;

  // The video ID a command plays, however deeply it is wrapped.
  function watchedId(command, depth) {
    if (!command || typeof command !== 'object' || (depth || 0) > 12) return null;
    var watch = command.watchEndpoint || command.reelWatchEndpoint;
    if (watch && VIDEO.test(watch.videoId)) return watch.videoId;
    for (var key in command) {
      var found = watchedId(command[key], (depth || 0) + 1);
      if (found) return found;
    }
    return null;
  }

  // The video a tile (tileRenderer or lockupViewModel) stands for; null for channels, playlists and mixes.
  GT.tileVideoId = function (tile) {
    if (tile.contentId) return VIDEO.test(tile.contentId) ? tile.contentId : null;
    return watchedId(tile.onSelectCommand);
  };

  // Every short piece of text under a tile's title (history and library tiles put the channel on a line
  // of its own or in "Channel · views · date"): a blocked name on any of them hides the tile.
  function tileTexts(tile) {
    var out = [];
    var add = function (text) {
      String(text || '').split(/[•·|]/).forEach(function (part) { if (part.trim()) out.push(part.trim()); });
    };
    var meta = tile.metadata && tile.metadata.tileMetadataRenderer;
    list(meta && meta.lines).forEach(function (line) {
      list(line && line.lineRenderer && line.lineRenderer.items).forEach(function (item) {
        add(textOf(item && item.lineItemRenderer && item.lineItemRenderer.text));
      });
    });
    var lockup = tile.metadata && tile.metadata.lockupMetadataViewModel;
    var rows = lockup && lockup.metadata && lockup.metadata.contentMetadataViewModel &&
      lockup.metadata.contentMetadataViewModel.metadataRows;
    list(rows).forEach(function (row) {
      list(row && row.metadataParts).forEach(function (part) { add(textOf(part && part.text)); });
    });
    return out;
  }

  // Whether selecting a tile plays something: a video, Short, mix, playlist or channel.
  function leadsToVideo(command, depth) {
    if (!command || typeof command !== 'object' || (depth || 0) > 12) return false;
    if (command.watchEndpoint || command.reelWatchEndpoint || command.watchPlaylistEndpoint) return true;
    var browse = command.browseEndpoint && command.browseEndpoint.browseId;
    if (/^(UC|VL)/.test(browse || '')) return true;
    for (var key in command) if (leadsToVideo(command[key], (depth || 0) + 1)) return true;
    return false;
  }

  // Other shapes a video, Short, playlist, mix or channel can arrive in. The TV app is believed to use
  // tileRenderer and lockupViewModel almost everywhere; these are judged the same way wherever they do appear.
  var KINDS = {};
  ('gridVideoRenderer compactVideoRenderer videoRenderer reelItemRenderer shortsLockupViewModel playlistPanelVideoRenderer ' +
    'endScreenVideoRenderer pivotVideoRenderer playlistVideoRenderer musicTwoRowItemRenderer videoWithContextRenderer ' +
    'videoCardRenderer childVideoRenderer watchCardCompactVideoRenderer compactMovieRenderer movieRenderer gridMovieRenderer ' +
    'compactRadioRenderer radioRenderer gridRadioRenderer compactPlaylistRenderer playlistRenderer gridPlaylistRenderer ' +
    'endScreenPlaylistRenderer compactStationRenderer channelRenderer gridChannelRenderer compactChannelRenderer ' +
    'compactShowRenderer gridShowRenderer showRenderer').split(' ').forEach(function (k) { KINDS[k] = 1; });
  function has(map, key) { return Object.prototype.hasOwnProperty.call(map, key); }

  function generic(kind, v) {
    var channel = /Channel/.test(kind);
    var title = allText(v.title) || allText(v.headline) || allText(v.overlayMetadata && v.overlayMetadata.primaryText) ||
      allText(v.accessibilityText) || null;
    var name = channel ? title : textOf(v.shortBylineText) || textOf(v.longBylineText) || textOf(v.ownerText) ||
      textOf(v.bylineText) || textOf(v.subtitle) || null;
    var ids = channelIds(v);
    return { title: title, name: name, texts: name ? [name] : [], body: v, ids: ids,
      video: VIDEO.test(v.videoId) ? v.videoId : watchedId(v.navigationEndpoint || v.onTap || v.command) };
  }

  // null for anything that is not content (buttons, settings, shelves): those are never removed.
  // -> { title, name, texts, video, ids (every channel ID in it), body (the object that was read) }
  function asTile(item, inner) {
    if (!item || typeof item !== 'object') return null;
    var lockup = item.lockupViewModel;
    if (lockup && typeof lockup === 'object') {
      var isChannel = lockup.contentType === 'LOCKUP_CONTENT_TYPE_CHANNEL', ids = channelIds(lockup);
      if (isChannel && UC.test(lockup.contentId)) ids = [lockup.contentId].concat(ids.filter(function (x) { return x !== lockup.contentId; }));
      var shown = tileTitle(lockup);
      return { title: shown, name: isChannel ? shown : tileName(lockup), texts: tileTexts(lockup), video: GT.tileVideoId(lockup),
        ids: ids, body: lockup };
    }
    var tile = item.tileRenderer;
    if (tile && typeof tile === 'object') {
      if (!leadsToVideo(tile.onSelectCommand || {})) return null;
      return { title: tileTitle(tile), name: tileName(tile), texts: tileTexts(tile), video: GT.tileVideoId(tile),
        ids: channelIds(tile), body: tile };
    }
    // A wrapper round one of the above.
    var rich = item.richItemRenderer;
    if (!inner && rich && rich.content && typeof rich.content === 'object') return asTile(rich.content, true);
    var n = 0;
    for (var key in item) {
      if (has(KINDS, key) && item[key] && typeof item[key] === 'object' && !Array.isArray(item[key])) return generic(key, item[key]);
      if (++n >= 4) break;
    }
    // A kind this app has never seen that carries a video: judged like the kinds it knows, by whatever can be
    // read from it, and noted for the diagnostics. One with a picture but no title, channel or channel ID cannot
    // be judged at all (`blind`): it is removed, not shown unchecked.
    for (var odd in item) {
      var v = item[odd];
      if (/(Renderer|ViewModel)$/.test(odd) && v && typeof v === 'object' && !Array.isArray(v) && VIDEO.test(v.videoId)) {
        noteUnknown(item);
        var read = generic(odd, v);
        read.blind = !read.title && !read.name && !read.ids.length && !!(v.thumbnail || v.thumbnails || v.image);
        return read;
      }
      break; // the first key says what the item is
    }
    return null;
  }
  var TILE_KEYS = { tileRenderer: 1, lockupViewModel: 1 };
  Object.keys(KINDS).forEach(function (k) { TILE_KEYS[k] = 1; });

  // The channel whose own page this response is, so its ID-less tiles can be judged by it.
  function pageChannel(response) {
    var services = list(response.responseContext && response.responseContext.serviceTrackingParams);
    for (var i = 0; i < services.length; i++) {
      var params = list(services[i] && services[i].params);
      for (var j = 0; j < params.length; j++) {
        if (params[j] && params[j].key === 'browse_id' && UC.test(params[j].value)) return params[j].value;
      }
    }
    return null;
  }

  // Videos a blocked word just hid, for the app to report if a parent opted in. Only the ID, at most 50 waiting.
  GT.wordVideos = [];
  function noteWord(video) {
    if (/^[0-9A-Za-z_-]{11}$/.test(String(video)) && GT.wordVideos.indexOf(video) === -1 && GT.wordVideos.length < 50) GT.wordVideos.push(video);
  }

  // Shapes that carry a video but are not judged as tiles, by name and how often: kept on the TV only, so a
  // capture can show what the TV really sends. At most 20 names.
  GT.unknownKinds = {};
  function noteUnknown(item) {
    for (var key in item) {
      var v = item[key];
      if (/(Renderer|ViewModel)$/.test(key) && v && typeof v === 'object' && VIDEO.test(v.videoId)) {
        if (has(GT.unknownKinds, key)) GT.unknownKinds[key]++;
        else if (Object.keys(GT.unknownKinds).length < 20) GT.unknownKinds[key] = 1;
      }
      return; // the first key says what the item is
    }
  }
  // A search suggestion: its text, or null.
  function suggestion(item) {
    for (var key in item) {
      if (!/[sS]uggestion/.test(key)) return null;
      var v = item[key];
      if (typeof v === 'string') return v;
      return v && typeof v === 'object' ? allText(v.title) || allText(v.suggestion) || allText(v.text) || allText(v.query) || null : null;
    }
    return null;
  }

  // Accounts the "Who's watching" list shows: each one's name and any short ID-like strings in it, for the app to
  // match against the profiles it knows. Nothing else of the item is kept (it also holds sign-in tokens).
  GT.accountItems = [];
  function textOf2(t) {
    return t && (t.simpleText || (t.runs && t.runs[0] && t.runs[0].text)) || null;
  }
  function noteAccount(item) {
    // For a child's sign-in (setup.js, and the phone and tablet version): the email address, only in memory.
    if (GT.accountSeen) GT.accountSeen(item);
    if (!item || typeof item !== 'object' || GT.accountItems.length >= 20) return;
    var name = textOf2(item.accountName), ids = [];
    if (!name || String(name).length > 40) return;
    (function walk(node, depth) {
      if (!node || depth > 8 || ids.length >= 12) return;
      if (typeof node === 'string') {
        if (node.length >= 10 && node.length <= 40 && /^[0-9A-Za-z_-]+$/.test(node) && ids.indexOf(node) === -1) ids.push(node);
        return;
      }
      if (typeof node !== 'object') return;
      for (var k in node) walk(node[k], depth + 1);
    })(item, 0);
    GT.accountItems.push({ name: String(name), ids: ids });
  }

  // The watched video's channel as the watch page names it: the player response carries only the ID on TV.
  GT.findOwner = function (node, depth) {
    if (!node || typeof node !== 'object' || (depth || 0) > 12) return null;
    var owner = node.videoOwnerRenderer;
    if (owner) {
      // Signed-in TVs may link the name to a panel, not the channel: the Subscribe button still carries the ID.
      var subscribe = owner.subscribeButton && owner.subscribeButton.subscribeButtonRenderer;
      var id = (subscribe && subscribe.channelId) || GT.findChannelId(owner);
      var title = owner.title || {};
      var name = title.simpleText || (title.runs && title.runs[0] && title.runs[0].text);
      if (UC.test(id) && name) return { id: id, name: String(name) };
    }
    for (var key in node) {
      var found = GT.findOwner(node[key], (depth || 0) + 1);
      if (found) return found;
    }
    return null;
  };

  // Whether a tile must go. A tile is judged by every channel ID in it: a blocked channel anywhere hides it.
  function judge(tile, ctx) {
    var rules = ctx.rules, stats = ctx.stats;
    var ids = tile.ids && tile.ids.length ? tile.ids : ctx.fallback ? [ctx.fallback] : [];
    var hidden = false, i;
    if (!ids.length) {
      stats.noId++;
      hidden = GT.decide(null, rules, tile.name) !== 'allow';
    }
    for (i = 0; i < ids.length && !hidden; i++) hidden = GT.decide(ids[i], rules, tile.name) !== 'allow';
    if (!hidden) hidden = GT.videoBlocked(tile.video, ids[0] || null, rules, tile.name);
    for (i = 0; i < list(tile.texts).length && !hidden; i++) hidden = GT.nameListed(rules.blockNames, tile.texts[i]);
    // A blocked word in the title hides any kind of tile: a video, a Short, a playlist, a mix or a channel.
    if (tile.title && GT.wordHit(rules.words, tile.title)) {
      hidden = true;
      if (tile.video) noteWord(tile.video);
    }
    return hidden;
  }

  // A played video whose title or any tag holds a blocked word.
  function wordsHit(details, rules) {
    if (!rules.words || !rules.words.length) return false;
    if (GT.wordHit(rules.words, details.title)) return true;
    var tags = list(details.keywords);
    for (var i = 0; i < tags.length; i++) if (GT.wordHit(rules.words, tags[i])) return true;
    return false;
  }

  GT.COULD_NOT_CHECK = 'GuardianTube could not check this video';
  function refuse(node, stats, reason) {
    node.playabilityStatus = { status: 'ERROR', reason: reason };
    delete node.streamingData;
    stats.playbackBlocked = true;
  }
  // A player response, wherever it sits: refused when its channel, its video or a word in it is blocked.
  // A fault while judging refuses it too (ctx.closed), and is counted.
  function gate(node, ctx) {
    var details = node.videoDetails, rules = ctx.rules, blocked = false;
    if (!details || typeof details !== 'object') return;
    try {
      var words = wordsHit(details, rules);
      // Without an ID a name may block playback but never allow it.
      blocked = GT.decide(details.channelId, rules, details.author) !== 'allow' ||
        (!details.channelId && rules.mode === 'approved') ||
        GT.videoBlocked(details.videoId, details.channelId, rules, details.author) || words;
      if (words) noteWord(details.videoId);
    } catch (e) {
      ctx.stats.faults++;
      if (ctx.closed) return refuse(node, ctx.stats, GT.COULD_NOT_CHECK);
    }
    if (blocked) refuse(node, ctx.stats, 'Blocked by GuardianTube');
  }
  function isPlayer(node) { return !!node.videoDetails && !!(node.playabilityStatus || node.streamingData); }

  // No real response is nested anywhere near this deep; whatever lies deeper is dropped, not passed through.
  var MAX_DEPTH = 120;

  // ctx = { rules, stats, fallback, closed }. done = the tile body already judged on the way down.
  function prune(node, ctx, depth, done) {
    if (!node || typeof node !== 'object') return;
    var stats = ctx.stats, tile, drop;
    if (Array.isArray(node)) {
      for (var i = node.length - 1; i >= 0; i--) {
        var item = node[i];
        if (!item || typeof item !== 'object') continue;
        tile = null;
        drop = false;
        if (depth >= MAX_DEPTH) {
          stats.faults++;
          if (!ctx.closed) continue;
          drop = true;
        } else {
          try {
            tile = asTile(item);
            if (tile && tile.blind) {
              stats.tiles++;
              stats.faults++;
              drop = ctx.closed;
            } else if (tile) {
              stats.tiles++;
              drop = judge(tile, ctx);
            } else if (!Array.isArray(item)) {
              var said = ctx.rules.words && ctx.rules.words.length ? suggestion(item) : null;
              if (said) drop = GT.wordHit(ctx.rules.words, said);
              else noteUnknown(item);
            }
          } catch (e) {
            // This one item could not be judged: it goes, the rest of the page is still filtered.
            stats.faults++;
            drop = ctx.closed;
            tile = null;
          }
        }
        if (drop) {
          node.splice(i, 1);
          stats.removed++;
          continue;
        }
        prune(item, ctx, depth + 1, tile ? tile.body : done);
      }
      return;
    }
    if (isPlayer(node)) gate(node, ctx);
    for (var key in node) {
      var v = node[key];
      if (!v || typeof v !== 'object') continue;
      if (key === 'accountItem') {
        try { noteAccount(v); } catch (e2) { /* names are a nicety */ }
      }
      if (depth >= MAX_DEPTH) {
        stats.faults++;
        if (ctx.closed) delete node[key];
        continue;
      }
      // A tile held as a property, not in a list.
      if (v !== done && TILE_KEYS[key] === 1 && has(TILE_KEYS, key) && !Array.isArray(v)) {
        drop = false;
        try {
          var holder = {};
          holder[key] = v;
          tile = asTile(holder);
          if (tile) {
            stats.tiles++;
            drop = judge(tile, ctx);
          }
        } catch (e3) {
          stats.faults++;
          drop = ctx.closed;
        }
        if (drop) {
          delete node[key];
          stats.removed++;
          continue;
        }
      }
      prune(v, ctx, depth + 1, done);
    }
  }

  // The last line of defence, used when the walk above fails as a whole: no judging, no recursion. Everything
  // that looks like a video, Short, playlist, mix or channel is taken out and every player response refused;
  // menus, buttons and settings stay, so the app can still be used (and the parent can get to our settings).
  GT.dropTiles = function (response, stats) {
    stats = stats || { removed: 0 };
    var stack = [response], seen = 0;
    var content = function (item) {
      if (item.lockupViewModel) return true;
      for (var key in item) {
        if (key === 'tileRenderer') {
          try { return leadsToVideo(item.tileRenderer && item.tileRenderer.onSelectCommand || {}); } catch (e) { return true; }
        }
        if (key === 'richItemRenderer' || has(KINDS, key)) return true;
      }
      return false;
    };
    while (stack.length && seen < 200000) {
      var node = stack.pop();
      seen++;
      try {
        if (Array.isArray(node)) {
          for (var i = node.length - 1; i >= 0; i--) {
            var item = node[i];
            if (!item || typeof item !== 'object') continue;
            if (!Array.isArray(item) && content(item)) {
              node.splice(i, 1);
              stats.removed = (stats.removed || 0) + 1;
            } else stack.push(item);
          }
          continue;
        }
        if (isPlayer(node)) refuse(node, stats, GT.COULD_NOT_CHECK);
        for (var key in node) {
          var v = node[key];
          if (!v || typeof v !== 'object') continue;
          if (has(TILE_KEYS, key) && !Array.isArray(v)) {
            var one = {};
            one[key] = v;
            if (content(one)) {
              delete node[key];
              stats.removed = (stats.removed || 0) + 1;
              continue;
            }
          }
          stack.push(v);
        }
      } catch (e) { /* this node is skipped; the rest still goes */ }
    }
    return stats;
  };

  // Search suggestions as the suggestion service sends them: ["typed", [["suggestion", ...], ...], ...].
  function pruneSuggestions(response, ctx) {
    if (typeof response[0] !== 'string' || !Array.isArray(response[1])) return;
    var rows = response[1];
    for (var i = rows.length - 1; i >= 0; i--) {
      var text = Array.isArray(rows[i]) ? rows[i][0] : rows[i];
      if (typeof text === 'string' && GT.wordHit(ctx.rules.words, text)) {
        rows.splice(i, 1);
        ctx.stats.removed++;
      }
    }
  }

  // Never throws. stats.faults counts what could not be judged (each was hidden or refused, unless paused);
  // stats.failed is 1 when the whole walk failed and GT.dropTiles took over.
  GT.filterResponse = function (response, rules) {
    var stats = { tiles: 0, noId: 0, removed: 0, playbackBlocked: false, faults: 0, failed: 0 };
    if (!response || typeof response !== 'object') return stats;
    rules = rules || {};
    // A parent's pause, or a parent's own profile with nothing blocked, filters nothing: a fault then hides nothing either.
    var ctx = { rules: rules, stats: stats, fallback: null, closed: !rules.paused && !rules.parentOpen };
    try {
      if (Array.isArray(response)) pruneSuggestions(response, ctx);
      else ctx.fallback = pageChannel(response);
      prune(response, ctx, 0, null);
    } catch (e) {
      stats.faults++;
      stats.failed = 1;
      if (ctx.closed) {
        try { GT.dropTiles(response, stats); } catch (e2) { /* nothing more can be done here */ }
      }
    }
    return stats;
  };
})();

if (typeof module === 'object') module.exports = GT;

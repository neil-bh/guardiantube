// SPDX-License-Identifier: GPL-3.0-only
// Turns what is stored on the device into the rules the filter uses, and keeps the community list fresh.
// ES5 plus promises. Nothing here runs per video: a check on start and every quarter hour, last good copy always kept.
var GT = typeof GT === 'object' ? GT : require('../../core/rules.js');

(function () {
  var SETTINGS = 'yt-guardian-settings', LIST = 'yt-guardian-list', CHECKED = 'yt-guardian-checked';
  // A much smaller list that is being held back, and a list that would not fit in this TV's storage.
  var HOLD = 'yt-guardian-list-hold', FAIL = 'yt-guardian-list-fail', HIGH = 'yt-guardian-list-high';
  var CLOCK = 'yt-guardian-clock';
  var MINUTE = 60 * 1000, DAY = 24 * 60 * MINUTE;
  GT.UNLOCK_KEY = 'yt-guardian-unlocked';
  GT.LOCK_KEY = 'yt-guardian-locked-until';
  // How long "Pause all blocks" lasts.
  GT.PAUSE_MS = 2 * 60 * MINUTE;
  // The shared list is checked on start and then while running: with a five-minute tick an approval reaches a
  // TV left on within about a quarter of an hour.
  var FRESH = 14 * 60 * 1000;
  GT.LIST_TICK = 5 * 60 * 1000;
  var UC = /^UC[0-9A-Za-z_-]{22}$/;
  var VIDEO = /^[0-9A-Za-z_-]{11}$/;
  var CATEGORIES = ['adult_humour_language', 'violence_horror', 'adult_themes', 'dangerous_behaviour', 'low_quality_synthetic'];

  var parse = GT.rawParse;

  function read(store, key) {
    try {
      var text = store.getItem(key);
      return text ? parse(text) : null;
    } catch (e) {
      console.error('Guardian: cannot read ' + key, e);
      return null;
    }
  }

  function ids(list) {
    return (Array.isArray(list) ? list : []).filter(function (id) { return UC.test(id); });
  }

  // A downloaded list is untrusted: keep only well-formed IDs, known actions and string categories.
  function cleanList(list) {
    if (!list || list.schema !== 1 || typeof list.version !== 'string' || !list.channels) return null;
    var clean = function (entries, pattern) {
      var out = {};
      Object.keys(entries || {}).forEach(function (id) {
        var entry = entries[id];
        if (!pattern.test(id) || !entry || !Array.isArray(entry.categories)) return;
        out[id] = { action: entry.action === 'warn' ? 'warn' : 'block',
          categories: entry.categories.filter(function (c) { return typeof c === 'string'; }) };
      });
      return out;
    };
    return { schema: 1, version: list.version, channels: clean(list.channels, UC), videos: clean(list.videos, VIDEO) };
  }

  // What the cached shared list holds and when it was last checked successfully (0 = never).
  GT.listInfo = function (store) {
    var list = cleanList(read(store, LIST));
    return { version: list ? list.version : null, channels: list ? Object.keys(list.channels).length : 0,
      videos: list ? Object.keys(list.videos).length : 0, checked: Number(store.getItem(CHECKED)) || 0 };
  };
  // How many entries the cached shared list holds under each category, and in all: the menus say what a
  // category really switches.
  GT.listCounts = function (store) {
    var list = cleanList(read(store, LIST)), out = { total: 0, byCategory: {} };
    if (!list) return out;
    [list.channels, list.videos].forEach(function (entries) {
      Object.keys(entries).forEach(function (id) {
        out.total++;
        entries[id].categories.forEach(function (c) {
          if (CATEGORIES.indexOf(c) !== -1) out.byCategory[c] = (out.byCategory[c] || 0) + 1;
        });
      });
    });
    return out;
  };
  // What is unusual about the shared list just now: { held: when a much smaller list will be accepted (0 = none),
  // tooBig: when a list too big to store is tried again (0 = none) }.
  GT.listState = function (store, now) {
    var hold = read(store, HOLD), fail = read(store, FAIL);
    var since = hold ? Number(hold.since) : 0, next = fail ? Number(fail.next) : 0;
    return { held: since > 0 && since <= now && now - since < DAY ? since + DAY : 0, tooBig: next > now ? next : 0 };
  };

  // Parent choices made on the TV are stored as changes on top of the built-in family settings,
  // so that a rebuilt app with new blocks still applies.
  GT.loadDevice = function (store) {
    // Anything but a plain object (damaged storage) is no settings at all, never a fault further on.
    var device = read(store, SETTINGS);
    if (!device || typeof device !== 'object' || Array.isArray(device)) return {};
    // A profile that is not a set of rules (damage again) is left out, so that child gets the Default.
    var plain = function (x) { return !!x && typeof x === 'object' && !Array.isArray(x); };
    if (device.profiles !== undefined) {
      if (!plain(device.profiles)) delete device.profiles;
      else Object.keys(device.profiles).forEach(function (k) { if (!plain(device.profiles[k])) delete device.profiles[k]; });
    }
    return device;
  };
  GT.saveDevice = function (store, device) {
    store.setItem(SETTINGS, JSON.stringify(device));
  };
  // ---- Profiles. The TV keeps one Default (adults, guests, and any child without its own) at the top level of the
  // stored settings: strict until a parent changes it. A child profile keeps only its differences under its account
  // fingerprint: its own viewing rules (ageBand, categories, shorts), extra blocks (block, blockNames) and
  // exceptions to blocks for everyone (allow, allowNames). Adults never have their own: the TV can reopen on an
  // adult, so looser rules of theirs would reach a child. Nothing about profiles ever leaves in a report.
  // The one exception, device.parentFree ("Parents' profiles: nothing blocked"): a parent's profile is free, but only
  // from the PIN until the profile changes, the app closes or the TV has been away (GT.liftedNow). Before that PIN,
  // and on any doubt, it has the Default's rules like every adult. ----
  GT.parentFree = function (device, hasPin, who) {
    return !!hasPin && device.parentFree === true && who.type === 'CORE_ID' && !!who.key;
  };
  var has = function (map, key) { return !!map && Object.prototype.hasOwnProperty.call(map, key); };
  var list = function (x) { return Array.isArray(x) ? x : []; };
  var LISTS = ['block', 'blockNames', 'allow', 'allowNames'];
  GT.PROFILE_LISTS = LISTS;
  GT.childKey = function (who) { return who && who.type !== 'CORE_ID' && who.key ? who.key : null; };
  GT.who = function (store) { return GT.identity(store.getItem(GT.identityKey)); };
  GT.profileOf = function (device, key) { return key && has(device.profiles, key) ? device.profiles[key] : null; };

  // The viewing rules of the Default, or of profile `key` (which follows the Default until it has its own).
  // built = the family settings the app was built with.
  GT.viewing = function (device, built, key) {
    var mine = GT.profileOf(device, key), base = built || {};
    var own = !!mine && Array.isArray(mine.categories);
    var from = own ? mine : { ageBand: typeof device.ageBand === 'string' ? device.ageBand : base.ageBand,
      categories: Array.isArray(device.categories) ? device.categories : base.categories,
      shorts: typeof device.shorts === 'boolean' ? device.shorts : base.shorts === true };
    return { ageBand: from.ageBand, categories: (Array.isArray(from.categories) ? from.categories : CATEGORIES).slice(),
      shorts: from.shorts === true, own: own };
  };
  // changes = any of { ageBand, categories, shorts }, for the Default (key null) or a child profile. Returns the
  // new stored settings.
  GT.saveViewing = function (device, built, key, changes) {
    var next = GT.clone(device), to = next;
    if (key) {
      var now = GT.viewing(next, built, key);
      next.profiles = next.profiles || {};
      to = next.profiles[key] = next.profiles[key] || {};
      to.categories = now.categories;
      to.shorts = now.shorts;
      if (now.ageBand) to.ageBand = now.ageBand;
    }
    Object.keys(changes).forEach(function (k) { to[k] = changes[k]; });
    return next;
  };
  // Back to the Default's viewing rules. The profile's own blocks and exceptions stay.
  // The blocked words of the Default (key null) or of a child profile, and the same list after adding/removing one.
  // A child profile starts with the starter words for its age preset (the strictest list when none is chosen),
  // until a parent changes its list once; from then on the stored list, even an empty one, is the list.
  // The Default profile does the same (the strictest list when it has no age preset): setting a PIN changes nothing.
  GT.STARTER_WORDS = {
    young: ['sexy', 'sexiest', 'sexi', 'sex', 'sexual', 'sexually', 'sexualized', 'sexting', 'nudity', 'nudes', 'porn', 'porno', 'pornhub', 'pornography', 'pornstar', 'nsfw', 'hentai', 'onlyfans', 'twerk', 'twerking', 'twerked', 'seduce', 'seduced', 'seducing', 'seductive', 'erotic', 'erotica', 'strip club', 'slut', 'slutty', 'milf', 'fuck', 'fucking', 'fucked', 'fuckin', 'motherfucker', 'shit', 'shitty', 'bullshit', 'bitch', 'gore'],
    middle: ['sexy', 'sexiest', 'sexi', 'sex', 'sexual', 'sexually', 'sexualized', 'sexting', 'nudity', 'nudes', 'porn', 'porno', 'pornhub', 'pornography', 'pornstar', 'nsfw', 'hentai', 'onlyfans', 'twerk', 'twerking', 'twerked', 'seduce', 'seduced', 'seducing', 'seductive', 'erotic', 'erotica', 'strip club', 'slut', 'slutty', 'milf', 'fuck', 'fucking', 'fucked', 'fuckin', 'motherfucker', 'shit', 'shitty', 'bullshit', 'bitch', 'gore'],
    teen: ['nudity', 'nudes', 'porn', 'porno', 'pornhub', 'pornography', 'pornstar', 'hentai', 'onlyfans', 'erotic', 'erotica', 'gore']
  };
  // Left out on purpose, because each hid ordinary children's videos: 'crush' (Candy Crush), 'bikini' (Bikini
  // Bottom), 'dating' (carbon dating), 'murder' (Murder Mystery 2), 'naked' (naked mole rat), 'nude' (nude lipstick, nude slime),
  // 'xxx' (Super Bowl XXX, Roman numerals), 'stripper' (wire stripper, paint stripper). A parent can still
  // add any of them. 'gory' is not on the two younger lists (Horrible Histories' "Gory Games"). Other forms of a
  // word are listed themselves (twerking, sexually): the matcher only adds a plural, so "Battle of the Sexes" stays.
  GT.starterWords = function (device, built, key) {
    var band = GT.viewing(device, built, key).ageBand;
    return (GT.STARTER_WORDS[band] || GT.STARTER_WORDS.young).slice();
  };
  GT.wordsOf = function (device, key, built) {
    var from = key ? GT.profileOf(device, key) : device;
    if (!(from && Array.isArray(from.words))) return GT.starterWords(device, built, key || null);
    return list(from.words).slice();
  };
  // The Default's words that a child with rules of its own also gets: those a parent stored, not the starter list
  // (the child has the starter list of its own age preset).
  GT.baseWords = function (device) { return list(device && device.words).slice(); };
  GT.setWords = function (device, key, words) {
    var next = GT.clone(device), to = next;
    if (key) {
      next.profiles = next.profiles || {};
      to = next.profiles[key] = next.profiles[key] || {};
    }
    // Stored even when empty: an edited list, not the starter words.
    to.words = words;
    return next;
  };
  // Normalised, no empties, no repeats, at most 60 words of 24 characters.
  GT.cleanWords = function (words) {
    var out = [];
    list(words).forEach(function (w) {
      w = GT.wordNorm(w).slice(0, 24).replace(/ $/, '');
      if (w && out.indexOf(w) === -1 && out.length < 60) out.push(w);
    });
    return out;
  };

  // The profiles the TV lists in "Who's watching" (its stored list of identities): the fingerprint of each, and a
  // name if the entry carries one. Nothing else is read from it: the entries also hold sign-in tokens.
  GT.knownIdentities = function (store) {
    var out = [];
    try {
      var wrapper = parse(store.getItem('yt.leanback.default::available-identities'));
      (function walk(node, depth) {
        if (!node || typeof node !== 'object' || depth > 6 || out.length >= 20) return;
        if (typeof node.effectiveObfuscatedGaiaId === 'string' && node.effectiveObfuscatedGaiaId) {
          var name = null;
          ['accountName', 'displayName', 'profileName', 'givenName', 'name'].forEach(function (f) {
            if (!name && typeof node[f] === 'string' && node[f] && node[f].length <= 40) name = node[f];
          });
          out.push({ key: GT.sha256(node.effectiveObfuscatedGaiaId), name: name });
          return;
        }
        for (var k in node) walk(node[k], depth + 1);
      })(wrapper, 0);
    } catch (e) {
      return [];
    }
    return out;
  };
  // Match the account names just seen (GT.accountItems) to the known profiles. Returns the changed settings, or null.
  // A name a parent typed (device.names) is never replaced: these live apart, in device.autoNames, and are kept up to date
  // even under a typed name, so removing the typed name can fall back to them.
  GT.learnNames = function (device, identities, items) {
    var known = {}, next = null;
    identities.forEach(function (i) { known[i.key] = i; });
    var set = function (key, name) {
      if (!key || !name) return;
      if (((next || device).autoNames || {})[key] === name) return;
      next = next || GT.clone(device);
      (next.autoNames = next.autoNames || {})[key] = name;
    };
    identities.forEach(function (i) { if (i.name) set(i.key, i.name); });
    list(items).forEach(function (item) {
      list(item.ids).forEach(function (id) {
        var key = GT.sha256(id);
        if (known[key]) set(key, item.name);
      });
    });
    return next;
  };

  // Counts only, for the menu to say what was seen: accounts listed, profiles known, accounts matched to a known profile.
  GT.nameProbe = function (identities, items) {
    var known = {}, matched = 0;
    identities.forEach(function (i) { known[i.key] = true; });
    list(items).forEach(function (item) {
      if (list(item.ids).some(function (id) { return known[GT.sha256(id)]; })) matched++;
    });
    return { listed: list(items).length, known: identities.length, matched: matched };
  };

  GT.dropViewing = function (device, key) {
    var next = GT.clone(device), mine = GT.profileOf(next, key);
    if (mine) ['ageBand', 'categories', 'shorts'].forEach(function (k) { delete mine[k]; });
    return next;
  };

  // Whether a channel is blocked for all profiles (on the Default's list, built-in or added here).
  GT.blockedForAll = function (device, built, channel) {
    var base = built || {}, name = GT.norm(channel.name);
    var on = function (from, list, value) { return !!value && (from[list] || []).indexOf(value) !== -1; };
    if (on(device, 'block', channel.id) || on(device, 'blockNames', name)) return true;
    return (on(base, 'block', channel.id) && !on(device, 'allow', channel.id)) ||
      (!!name && (base.blockNames || []).map(GT.norm).indexOf(name) !== -1 && !on(device, 'allowNames', name));
  };

  // Lays the profile in use over the Default's settings.
  function forProfile(merged, device, built, who) {
    var key = GT.childKey(who);
    var now = GT.viewing(device, built, key);
    merged.ageBand = now.ageBand;
    merged.categories = now.categories;
    merged.shorts = now.shorts;
    merged.ownProfile = now.own;
    var mine = GT.profileOf(device, key);
    // Blocked words: the Default's, plus this profile's own. Nobody told apart: everything that is set.
    var words = key ? GT.baseWords(device) : GT.wordsOf(device, null, built);
    var more = function (k) { GT.wordsOf(device, k, built).forEach(function (w) { if (words.indexOf(w) === -1) words.push(w); }); };
    if (key) more(key);
    else if (!who.key) {
      Object.keys(device.profiles || {}).forEach(more);
      // Nobody can be told apart: at least the strictest starter list, as for a child who was never edited.
      GT.STARTER_WORDS.young.forEach(function (w) { if (words.indexOf(w) === -1) words.push(w); });
    }
    // A new or reset install (nothing set up, no PIN): the strictest starter list for everyone until a PIN is set.
    if (merged.fresh) GT.STARTER_WORDS.young.forEach(function (w) { if (words.indexOf(w) === -1) words.push(w); });
    merged.words = words;
    var add = function (profile, name) {
      var other = name.replace('block', 'allow'), keys = name === 'block' ? ids(profile[name]) : list(profile[name]);
      merged[name] = merged[name].filter(function (x) { return keys.indexOf(x) === -1; }).concat(keys);
      merged[other] = merged[other].filter(function (x) { return keys.indexOf(x) === -1; });
    };
    if (mine) {
      // Exceptions first: the profile's own block wins over its own exception. An exception only lifts a parent's
      // block for all profiles: it is not an approval, so the shared list still applies.
      ['allow', 'allowNames'].forEach(function (name) {
        var opposite = name.replace('allow', 'block');
        var keys = name === 'allow' ? ids(mine[name]) : list(mine[name]);
        merged[opposite] = merged[opposite].filter(function (x) { return keys.indexOf(x) === -1; });
      });
      add(mine, 'block');
      add(mine, 'blockNames');
    } else if (!who.key) {
      // Nobody can be told apart (signed out, guest, unreadable): the strictest of everything that is set.
      merged.categories = CATEGORIES.slice();
      merged.shorts = false;
      Object.keys(device.profiles || {}).forEach(function (k) {
        add(device.profiles[k], 'block');
        add(device.profiles[k], 'blockNames');
      });
    }
  }

  // A stored PIN hash: { v: 1, salt: hex, rounds: n, hash: 64 hex } (made by GT.pinRecord in purecrypto.js).
  GT.pinRecordOk = function (r) {
    return !!r && typeof r === 'object' && /^[0-9a-f]{16,64}$/.test(String(r.salt)) && /^[0-9a-f]{64}$/.test(String(r.hash)) &&
      Number(r.rounds) >= 1000 && Number(r.rounds) <= 200000;
  };
  // Whether nothing at all has been set up: no block, word, profile or viewing rule, here or built in.
  function bare(from) {
    var some = function (k) { return Array.isArray(from[k]) && from[k].length > 0; };
    return !(some('block') || some('blockNames') || some('allow') || some('allowNames') || some('words') ||
      Array.isArray(from.categories) || typeof from.ageBand === 'string' || typeof from.shorts === 'boolean' ||
      typeof from.mode === 'string' || typeof from.useShared === 'boolean' || from.share === true || from.guide ||
      (from.profiles && Object.keys(from.profiles).length > 0));
  }

  // The Default's block and exception lists: what the app was built with, then this TV's own.
  function baseLists(merged, base, device) {
    var combine = function (name, opposite) {
      return ids(base[name]).filter(function (id) { return ids(device[opposite]).indexOf(id) === -1; })
        .concat(ids(device[name]));
    };
    var names = function (list) { return (Array.isArray(list) ? list : []).map(GT.norm); };
    var combineNames = function (name, opposite) {
      return names(base[name]).filter(function (n) { return names(device[opposite]).indexOf(n) === -1; })
        .concat(names(device[name]));
    };
    merged.allowNames = combineNames('allowNames', 'blockNames');
    merged.blockNames = combineNames('blockNames', 'allowNames');
    merged.allow = combine('allow', 'block');
    merged.block = combine('block', 'allow');
  }

  GT.loadSettings = function (store, builtIn) {
    var base = builtIn || {}, device = GT.loadDevice(store), merged = {};
    Object.keys(base).forEach(function (k) { merged[k] = base[k]; });
    Object.keys(device).forEach(function (k) { merged[k] = device[k]; });
    baseLists(merged, base, device);
    // A PIN a parent chose on the TV beats the one the app was built with.
    var good = function (p) { return /^[0-9]{4}$/.test(String(p)); };
    // The same order for a hashed PIN (pinHash): TV hash, TV plain (until it is next entered),
    // built-in hash, built-in plain.
    var mine = GT.pinRecordOk(device.pinHash), ours = GT.pinRecordOk(base.pinHash);
    merged.pinHash = mine ? device.pinHash : !good(device.pin) && ours ? base.pinHash : undefined;
    merged.pin = merged.pinHash ? undefined : good(device.pin) ? device.pin : good(base.pin) ? base.pin : undefined;
    merged.hasPin = !!(merged.pin || merged.pinHash);
    // A new or reset install: nothing was ever set up here. With no PIN anywhere, nothing parental is stored or
    // built in; with a built-in PIN, this TV's own storage is empty (its profiles and blocks are gone).
    merged.fresh = merged.hasPin ? Object.keys(device).length === 0 : bare(device) && bare(base);
    merged.tags = {};
    Object.keys(base.tags || {}).forEach(function (k) { merged.tags[k] = base.tags[k]; });
    Object.keys(device.tags || {}).forEach(function (k) { merged.tags[k] = device.tags[k]; });
    var who = GT.who(store), rulesOf = who;
    // "PIN to switch to a looser profile": the protections of the profile used before may be added (see below).
    try {
      rulesOf = heldWho(store, device, base, merged.hasPin, who);
    } catch (e) {
      rulesOf = { type: 'unknown', key: null }; // any doubt: the strictest of everything
    }
    merged.heldAs = rulesOf.key !== who.key || rulesOf.type !== who.type ? rulesOf : null;
    // The earlier profile's rules, built from the same start, before this profile's own are laid on.
    var earlier = null;
    if (merged.heldAs) {
      earlier = {};
      Object.keys(merged).forEach(function (k) { earlier[k] = Array.isArray(merged[k]) ? merged[k].slice() : merged[k]; });
    }
    // Always this profile's own rules first: a hold only ever ADDS to them.
    forProfile(merged, device, base, who);
    if (earlier) {
      try {
        forProfile(earlier, device, base, rulesOf);
        addProtections(merged, earlier);
      } catch (e2) {
        // The earlier rules cannot be built: the strictest of everything that is set.
        merged.categories = CATEGORIES.slice();
        merged.shorts = false;
        merged.allow = [];
        merged.allowNames = [];
      }
    }
    // Only true here counts: a word of that name in the built-in settings does nothing.
    merged.parentFree = device.parentFree === true && merged.hasPin;
    merged.parentOpen = GT.parentFree(device, merged.hasPin, who) && GT.liftedNow === who.key && !merged.heldAs;
    // The PIN is what opens such a profile, so it is always asked for there. A guest is asked only if a parent chose that.
    if (merged.parentFree && who.type === 'CORE_ID') merged.parentPin = true;
    if (merged.parentOpen) merged.shorts = true;
    return merged;
  };
  // Adds to `mine` every protection `other` has: never removes one. Exceptions stay only where both have them.
  var BANDS = ['young', 'middle', 'teen'];
  function addProtections(mine, other) {
    var arr = function (x) { return Array.isArray(x) ? x : []; };
    ['categories', 'words', 'block', 'blockNames'].forEach(function (name) {
      var have = arr(mine[name]).slice();
      arr(other[name]).forEach(function (x) { if (have.indexOf(x) === -1) have.push(x); });
      mine[name] = have;
    });
    ['allow', 'allowNames'].forEach(function (name) {
      var opposite = name.replace('allow', 'block');
      mine[name] = arr(mine[name]).filter(function (x) { return arr(other[name]).indexOf(x) !== -1 && mine[opposite].indexOf(x) === -1; });
    });
    mine.shorts = mine.shorts === true && other.shorts === true;
    var a = BANDS.indexOf(mine.ageBand), b = BANDS.indexOf(other.ageBand);
    if (b !== -1 && (a === -1 || b < a)) mine.ageBand = other.ageBand;
  }

  // ---- PIN to switch to a looser profile (off until a parent turns it on; needs a PIN to exist). Who's
  // watching lets anyone pick any profile. When the profile changes to one with FEWER protections than the rules
  // in force (a category off, Shorts on, a blocked word or channel missing, or an exception more), that earlier profile's protections are
  // ADDED to the new profile's own rules (never swapped for them) until the PIN is given at the settings door. Equal or stricter never asks. Kept in storage, so it survives a restart:
  // { actual: the profile last seen, as: the profile whose rules apply } (each { type, key }). ----
  var SWITCH = 'yt-guardian-switch';
  // The rules a profile has by itself (no hold): the same lists the filter would use.
  function protections(device, built, who) {
    var own = {};
    baseLists(own, built || {}, device);
    forProfile(own, device, built || {}, who);
    return own;
  }
  // Whether rules `a` protect less than rules `b` in any way: something b blocks that a does not, or an
  // exception a has that b has not.
  GT.looser = function (a, b) {
    var arr = function (x) { return Array.isArray(x) ? x : []; };
    var lacks = function (name) { return arr(b[name]).some(function (x) { return arr(a[name]).indexOf(x) === -1; }); };
    var extra = function (name) { return arr(a[name]).some(function (x) { return arr(b[name]).indexOf(x) === -1; }); };
    return lacks('categories') || lacks('words') || lacks('block') || lacks('blockNames') || extra('allow') || extra('allowNames') ||
      (a.shorts === true && b.shorts !== true);
  };
  var person = function (x) { return !!x && typeof x === 'object' && typeof x.type === 'string' && typeof x.key === 'string' && x.key.length > 0; };
  // undefined = nothing stored; null = stored but damaged; else the state.
  function switchState(store) {
    var text = store.getItem(SWITCH);
    if (text === null || text === undefined || text === '') return undefined;
    try {
      var state = parse(text);
      return state && person(state.actual) && person(state.as) ? { actual: { type: state.actual.type, key: state.actual.key },
        as: { type: state.as.type, key: state.as.key } } : null;
    } catch (e) {
      return null;
    }
  }
  function switchNext(state, who, device, built) {
    var me = { type: who.type, key: who.key };
    if (!state) return { actual: me, as: me };
    if (state.actual.key === who.key) return state;
    return GT.looser(protections(device, built, who), protections(device, built, state.as)) ? { actual: me, as: state.as } : { actual: me, as: me };
  }
  // The same value the menu row shows: this TV's choice, else what the app was built with. Off unless true.
  function switchOn(device, hasPin, built) {
    var set = device.switchPin !== undefined ? device.switchPin : (built || {}).switchPin;
    return !!hasPin && set === true;
  }
  function heldWho(store, device, built, hasPin, who) {
    if (!who.key || !switchOn(device, hasPin, built)) return who; // nobody told apart is already the strictest
    var state = switchState(store);
    if (state === null) return { type: 'unknown', key: null }; // damaged: strictest until the PIN is given
    return switchNext(state, who, device, built).as;
  }
  // Call when the app starts and whenever the profile changes: records the change (and ends a pause, which was
  // given to the profile before). -> the profile whose rules now apply when it is not the one in use, else null.
  GT.profileSwitch = function (store, built) {
    var who = GT.who(store);
    if (!who.key) return null; // may only be the moment between two profiles
    var device = GT.loadDevice(store), state = switchState(store);
    var hasPin = GT.loadSettings(store, built).hasPin;
    if (state && state.actual.key !== who.key && device.pausedUntil !== undefined) {
      delete device.pausedUntil;
      GT.saveDevice(store, device);
    }
    if (state === null && switchOn(device, hasPin, built)) return { type: 'unknown', key: null };
    var next = switchOn(device, hasPin, built) ? switchNext(state, who, device, built) : { actual: { type: who.type, key: who.key }, as: { type: who.type, key: who.key } };
    if (!state || state.actual.key !== next.actual.key || state.as.key !== next.as.key) store.setItem(SWITCH, JSON.stringify(next));
    return next.as.key !== who.key ? next.as : null;
  };
  // When the app starts (guard on): the profile in use may be an adult's that YouTube reopened by itself. If it
  // has no age preset of its own (an adult, or a child still on the Default) and is looser than a child profile
  // stored on this TV, hold on the strictest such one until the PIN: once per app start. A profile with its own
  // preset is not held at start (a CHANGE of profile still is, for everyone).
  // "This app start" is kept in sessionStorage, which outlives a page restart but not the app. Where a TV does not
  // keep it over a restart, a one-shot mark in localStorage ({ key, at }, written just before the restart and
  // good for two minutes) does the same once.
  GT.LIFT_KEY = 'yt-guardian-switch-lifted';
  GT.LIFT_ONCE = 'yt-guardian-lift-once';
  var ONCE_MS = 2 * 60 * 1000;
  // Takes a one-shot mark: removed whatever it holds. -> the mark when it is fresh, else null.
  function takeOnce(store, name, now) {
    var mark = null;
    try {
      var text = store.getItem(name);
      if (text === null || text === undefined) return null;
      store.removeItem(name);
      mark = parse(text);
    } catch (e) {
      return null;
    }
    return mark && typeof mark === 'object' && Number(mark.at) <= now && now - Number(mark.at) < ONCE_MS ? mark : null;
  }
  // Just before the page restarts itself: what was given in this sitting goes on after it.
  GT.markRestart = function (store, session, now) {
    try {
      var who = GT.who(store), lifted = null, run = null;
      try { lifted = session.getItem(GT.LIFT_KEY); run = session.getItem(GT.PAUSE_RUN); } catch (e) { /* in memory only */ }
      if (who.key && (lifted === who.key || GT.liftedNow === who.key)) store.setItem(GT.LIFT_ONCE, JSON.stringify({ key: who.key, at: now }));
      if ((run === '1' || GT.pauseKept === true) && GT.loadDevice(store).pausedUntil !== undefined) store.setItem(GT.PAUSE_ONCE, JSON.stringify({ at: now }));
    } catch (e2) { /* asked again after the restart */ }
  };
  GT.profileStart = function (store, session, built, now) {
    var at = now || Date.now(), once = takeOnce(store, GT.LIFT_ONCE, at);
    var held = GT.profileSwitch(store, built), who = GT.who(store);
    GT.liftedNow = null;
    // A PIN given for another account is over, also when the page restarted before the change was seen.
    try { if (session.getItem(GT.LIFT_KEY) !== who.key) session.removeItem(GT.LIFT_KEY); } catch (e0) { /* nothing was kept there */ }
    if (held || !who.key) return held;
    var device = GT.loadDevice(store), hasPin = GT.loadSettings(store, built).hasPin;
    var guard = switchOn(device, hasPin, built);
    if (!guard && !GT.parentFree(device, hasPin, who)) return null;
    var lifted = null;
    try { lifted = session.getItem(GT.LIFT_KEY); } catch (e) { lifted = null; }
    if (lifted !== who.key && once && once.key === who.key) {
      lifted = who.key;
      try { session.setItem(GT.LIFT_KEY, who.key); } catch (e1) { /* the mark is written again before the next restart */ }
    }
    if (lifted === who.key) { GT.liftedNow = who.key; return null; }
    if (!guard) return null; // a parent's free profile: the Default's rules until the PIN
    if (GT.viewing(device, built, GT.childKey(who)).own) return null;
    var mine = protections(device, built, who), best = null, most = -1;
    Object.keys(device.profiles || {}).forEach(function (k) {
      if (k === who.key) return;
      var other = { type: 'child', key: k }, theirs = protections(device, built, other);
      var n = theirs.categories.length * 100 + theirs.words.length + (theirs.shorts === true ? 0 : 1000);
      if (GT.looser(mine, theirs) && n > most) { best = other; most = n; }
    });
    if (!best) return null;
    store.setItem(SWITCH, JSON.stringify({ actual: { type: who.type, key: who.key }, as: best }));
    return best;
  };
  // A pause is for the sitting it was given in: when the app starts afresh it is over. session marks the sitting
  // (with the same one-shot mark for a TV that does not keep sessionStorage over a page restart).
  GT.PAUSE_RUN = 'yt-guardian-pause-run';
  GT.PAUSE_ONCE = 'yt-guardian-pause-once';
  GT.pauseAtStart = function (store, session, now) {
    var once = takeOnce(store, GT.PAUSE_ONCE, now || Date.now()), device = GT.loadDevice(store);
    GT.pauseKept = false;
    if (device.pausedUntil === undefined) return false;
    var same = false;
    try { same = session.getItem(GT.PAUSE_RUN) === '1'; } catch (e) { same = false; }
    if (!same && once) {
      same = true;
      try { session.setItem(GT.PAUSE_RUN, '1'); } catch (e1) { /* marked again before the next restart */ }
    }
    if (same) { GT.pauseKept = true; return false; }
    delete device.pausedUntil;
    GT.saveDevice(store, device);
    return true;
  };
  // The TV was off (the app only suspended) for a while and is back: a new sitting. A running pause is over and
  // a PIN given before no longer counts; the start check then runs again. -> { pauseEnded, held }
  GT.AWAY_MS = 5 * 60 * 1000;
  // Ends what the PIN opened for the profile in use: it is asked for again.
  GT.liftEnd = function (store, session) {
    GT.liftedNow = null;
    try { session.removeItem(GT.LIFT_KEY); } catch (e) { /* nothing was kept there */ }
    try { store.removeItem(GT.LIFT_ONCE); } catch (e1) { /* a mark only lasts two minutes */ }
  };
  GT.wake = function (store, session, built, now) {
    var out = { pauseEnded: false, held: null };
    try {
      var device = GT.loadDevice(store);
      if (device.pausedUntil !== undefined) {
        delete device.pausedUntil;
        GT.saveDevice(store, device);
        out.pauseEnded = true;
      }
    } catch (e) { /* the pause still ends by its clock time */ }
    GT.pauseKept = false;
    GT.liftedNow = null;
    try { session.removeItem(GT.PAUSE_RUN); session.removeItem(GT.LIFT_KEY); } catch (e1) { /* nothing was kept there */ }
    try { store.removeItem(GT.LIFT_ONCE); store.removeItem(GT.PAUSE_ONCE); } catch (e2) { /* a mark only lasts two minutes */ }
    out.held = GT.profileStart(store, session, built, now);
    return out;
  };
  // The PIN was given at the settings door: this profile's own rules from now on. -> whether anything was held.
  GT.switchLift = function (store, built, session) {
    var who = GT.who(store), state = switchState(store);
    if (!who.key) return false;
    // Remembered until the app next starts (a restart of the page is not one), so the start check does not ask again.
    try { if (session) session.setItem(GT.LIFT_KEY, who.key); } catch (e0) { /* the one-shot mark carries it over the restart */ }
    var opens = GT.liftedNow !== who.key && GT.parentFree(GT.loadDevice(store), GT.loadSettings(store, built).hasPin, who);
    GT.liftedNow = who.key;
    var held = state === null;
    if (state) {
      try { held = switchNext(state, who, GT.loadDevice(store), built).as.key !== who.key; } catch (e) { held = true; }
    }
    if (held || !state || state.actual.key !== who.key) store.setItem(SWITCH, JSON.stringify({ actual: { type: who.type, key: who.key }, as: { type: who.type, key: who.key } }));
    return held || opens;
  };

  // Rules that can always be had: the stored ones, else (stored settings that cannot be used at all) the
  // strictest there is, from what the app was built with. -> { rules, failed }
  GT.STRICT_RULES = function (built) {
    var base = built && typeof built === 'object' ? built : {}, safe = function (x) { return Array.isArray(x) ? x.filter(function (v) { return typeof v === 'string'; }) : []; };
    return { mode: 'blocklist', categories: CATEGORIES.slice(), allow: [], block: safe(base.block), allowNames: [],
      blockNames: safe(base.blockNames).map(GT.norm), words: GT.STARTER_WORDS.young.concat(safe(base.words)), shareWords: false,
      channels: {}, videos: {}, listVersion: null, listUrl: typeof GT_POOL === 'string' ? GT_POOL + '/list/' : null, strict: true };
  };
  GT.loadRulesSafe = function (store, built, now) {
    try {
      var rules = GT.loadRules(store, built, now);
      if (!rules || !Array.isArray(rules.block) || !Array.isArray(rules.allow) || !Array.isArray(rules.categories)) throw new Error('unusable rules');
      return { rules: rules, failed: false };
    } catch (e) {
      console.error('Guardian: stored settings cannot be used, strictest rules apply', e);
      var strict = GT.STRICT_RULES(built);
      // The shared list is still used if it can be read by itself.
      try {
        var shared = cleanList(read(store, LIST));
        if (shared) { strict.channels = shared.channels; strict.videos = shared.videos; strict.listVersion = shared.version; }
      } catch (e2) { /* without it */ }
      return { rules: strict, failed: true };
    }
  };

  GT.loadRules = function (store, builtIn, now) {
    var s = GT.loadSettings(store, builtIn);
    // A parent's timed pause: nothing is filtered until it runs out.
    // A pause can never have longer left than a pause lasts: if it seems to, the clock was changed, and it is over.
    var at = now || Date.now(), until = Number(s.pausedUntil);
    if (until > at && until - at <= GT.PAUSE_MS + 5 * MINUTE) {
      return { mode: 'blocklist', categories: [], allow: [], block: [], allowNames: [], blockNames: [], words: [], channels: {}, videos: {}, paused: true,
        pausedUntil: Number(s.pausedUntil),
        listVersion: null, listUrl: null };
    }
    var list = cleanList(read(store, LIST));
    // A parent's own profile after the PIN, with "Nothing blocked" chosen: the list stays up to date for the others.
    if (s.parentOpen) {
      return { mode: 'blocklist', categories: [], allow: [], block: [], allowNames: [], blockNames: [], words: [], shareWords: false, channels: {}, videos: {},
        parentOpen: true, listVersion: list ? list.version : null,
        listUrl: typeof s.listUrl === 'string' && s.listUrl.indexOf('https://') === 0 ? s.listUrl : typeof GT_POOL === 'string' ? GT_POOL + '/list/' : null };
    }
    // Categories choose what to take from the shared list. A parent's own blocks always apply.
    var on = Array.isArray(s.categories) ? s.categories : CATEGORIES.slice();
    return {
      mode: s.mode === 'approved' ? 'approved' : 'blocklist',
      categories: on,
      allow: ids(s.allow),
      block: ids(s.block),
      allowNames: s.allowNames,
      blockNames: s.blockNames || [],
      words: Array.isArray(s.words) ? s.words : [],
      shareWords: s.shareWords === true,
      channels: list && s.useShared !== false ? list.channels : {},
      videos: list && s.useShared !== false ? list.videos : {},
      listVersion: list ? list.version : null,
      listUrl: typeof s.listUrl === 'string' && s.listUrl.indexOf('https://') === 0 ? s.listUrl
        : typeof GT_POOL === 'string' ? GT_POOL + '/list/' : null
    };
  };

  // SHA-256 of a string's UTF-8 bytes. Our own, because the TV's engine may not have crypto.subtle.
  GT.sha256 = function (text) {
    var bytes = unescape(encodeURIComponent(text)), words = [], i, j;
    for (i = 0; i < bytes.length; i++) words[i >> 2] |= bytes.charCodeAt(i) << (24 - (i % 4) * 8);
    words[bytes.length >> 2] |= 0x80 << (24 - (bytes.length % 4) * 8);
    words[(((bytes.length + 8) >> 6) << 4) + 15] = bytes.length * 8;
    var K = [], H = [];
    for (var n = 2; K.length < 64; n++) {
      for (var d = 2; d * d <= n && n % d; d++);
      if (d * d <= n) continue;
      if (H.length < 8) H.push((Math.pow(n, 1 / 2) * 4294967296) | 0);
      K.push((Math.pow(n, 1 / 3) * 4294967296) | 0);
    }
    var rot = function (x, r) { return (x >>> r) | (x << (32 - r)); };
    for (i = 0; i < words.length; i += 16) {
      var w = [], v = H.slice();
      for (j = 0; j < 64; j++) {
        w[j] = j < 16 ? words[i + j] | 0
          : (w[j - 16] + w[j - 7] + (rot(w[j - 15], 7) ^ rot(w[j - 15], 18) ^ (w[j - 15] >>> 3)) +
            (rot(w[j - 2], 17) ^ rot(w[j - 2], 19) ^ (w[j - 2] >>> 10))) | 0;
        var t1 = (v[7] + (rot(v[4], 6) ^ rot(v[4], 11) ^ rot(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + K[j] + w[j]) | 0;
        var t2 = ((rot(v[0], 2) ^ rot(v[0], 13) ^ rot(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]))) | 0;
        v = [(t1 + t2) | 0, v[0], v[1], v[2], (v[3] + t1) | 0, v[4], v[5], v[6]];
      }
      for (j = 0; j < 8; j++) H[j] = (H[j] + v[j]) | 0;
    }
    return H.map(function (x) { return ('0000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  };

  var IDENTITY = 'yt.leanback.default::last-identity-used';
  GT.identityKey = IDENTITY;

  // Which profile YouTube TV last used: its type, and a fingerprint of the account. The stored object
  // also holds sign-in tokens, so nothing else is taken from it and errors are not logged.
  GT.identity = function (stored) {
    try {
      var wrapper = parse(stored);
      var data = wrapper.data || wrapper;
      if (!/^[A-Z_]+$/.test(data.identityType)) return { type: 'unknown', key: null };
      var id = data.effectiveObfuscatedGaiaId;
      return { type: data.identityType, key: id ? GT.sha256(String(id)) : null };
    } catch (e) {
      return { type: 'unknown', key: null };
    }
  };

  // YouTube's names for a child's supervised profile (a TV has shown FULL_UNICORN).
  GT.isChild = function (type) { return /^(UNICORN|FULL_UNICORN|PERSONA_CHILD|SUPEX)/.test(type); };

  // A parent's "stop filtering" is a short grant, never a lasting mark: the TV can reopen on the last
  // profile used, so a lasting one would hand the next viewer an unfiltered app. It lives in session
  // storage (gone when the app closes), names one ordinary account and expires.
  var GRANT = 'yt-guardian-grownup';
  GT.GRANT_MS = 3 * 60 * 60 * 1000;

  GT.grant = function (session, identity, now) {
    if (identity.type === 'CORE_ID' && identity.key) {
      session.setItem(GRANT, JSON.stringify({ key: identity.key, until: now + GT.GRANT_MS }));
    }
  };

  GT.revoke = function (session) {
    if (session) session.removeItem(GRANT);
  };

  // False on any doubt: no storage, unreadable grant, another account, a child's type, expired.
  GT.isUnfiltered = function (identity, session, now) {
    try {
      var grant = parse(session.getItem(GRANT));
      return identity.type === 'CORE_ID' && !!identity.key && grant.key === identity.key && Number(grant.until) > now &&
        Number(grant.until) - now <= GT.GRANT_MS;
    } catch (e) {
      return false;
    }
  };

  // ---- The TV's clock can be changed from its own settings. The latest time ever seen is remembered; a clock
  // found more than a few minutes behind it has been set back, so everything that runs on a timer ends at once: a
  // pause, the unlocked menus, a parent's grant. A PIN lock-out is cut to the longest one there is, so a clock
  // that was wrong and then put right cannot lock a parent out for days. The new time is then taken as the truth
  // (so a TV whose clock was once wrong still works). -> true when a set-back was found. ----
  GT.clockGuard = function (store, session, now) {
    var seen = Number(store.getItem(CLOCK)) || 0;
    var keep = function () { try { store.setItem(CLOCK, String(now)); } catch (e) { /* storage full: checked again next time */ } };
    if (now + 5 * MINUTE >= seen) {
      if (!seen || now - seen > 30 * 1000) keep();
      return false;
    }
    try {
      var device = GT.loadDevice(store);
      if (device.pausedUntil !== undefined) {
        delete device.pausedUntil;
        GT.saveDevice(store, device);
      }
      var lock = Number(store.getItem(GT.LOCK_KEY)) || 0;
      if (lock > now + 60 * MINUTE) store.setItem(GT.LOCK_KEY, String(now + 60 * MINUTE));
    } catch (e) {
      console.error('Guardian: cannot end the pause after a clock change', e);
    }
    try {
      if (session) {
        session.removeItem(GRANT);
        session.removeItem(GT.UNLOCK_KEY);
      }
    } catch (e2) { /* no session storage: nothing was unlocked */ }
    keep();
    return true;
  };

  // ---- Things the filter could not check (and so hid or refused): counted for the parent to see.
  // { n, since, last, told }: told = the one-time notice has been shown. ----
  var FAULTS = 'yt-guardian-faults';
  GT.faults = function (store) {
    var f = read(store, FAULTS);
    return f && Number(f.n) > 0 ? { n: Number(f.n), since: Number(f.since) || 0, last: Number(f.last) || 0, told: f.told === true }
      : { n: 0, since: 0, last: 0, told: false };
  };
  GT.faultsAdd = function (store, n, now) {
    var f = GT.faults(store);
    if (!f.n) f.since = now;
    f.n = Math.min(f.n + n, 999999);
    f.last = now;
    try { store.setItem(FAULTS, JSON.stringify(f)); } catch (e) { /* storage full: still counted in memory */ }
    return f;
  };
  GT.faultsTold = function (store) {
    var f = GT.faults(store);
    if (!f.n || f.told) return;
    f.told = true;
    try { store.setItem(FAULTS, JSON.stringify(f)); } catch (e) { /* shown again next time */ }
  };
  GT.faultsClear = function (store) { forgetKey(store, FAULTS); };

  function entries(list) { return list ? Object.keys(list.channels).length + Object.keys(list.videos).length : 0; }
  function forgetKey(store, key) {
    try {
      if (typeof store.removeItem === 'function') store.removeItem(key);
      else if (store.getItem(key)) store.setItem(key, '');
    } catch (e) { /* nothing to forget */ }
  }
  // How long to wait before trying again to store a list that did not fit: 1 hour, 6 hours, then a day.
  var RETRY = [60 * MINUTE, 6 * 60 * MINUTE, DAY];

  // ---- Is a newer GuardianTube out? The website keeps one tiny file, version.json ({"version":"1.0.3"}). The TV only
  // asks for it (nothing about the TV or the family is sent) and remembers the answer; it never installs anything.
  var UPDATE = 'yt-guardian-update', UPDATE_TOLD = 'yt-guardian-update-told';
  var SEMVER = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/;
  // true when version a is newer than version b; false for anything that is not x.y.z.
  GT.versionNewer = function (a, b) {
    var x = SEMVER.exec(String(a)), y = SEMVER.exec(String(b));
    if (!x || !y) return false;
    for (var i = 1; i <= 3; i++) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i]);
    return false;
  };
  // The newest version the last check found, if it is newer than current ('' otherwise).
  GT.updateAvailable = function (store, current) {
    var got = read(store, UPDATE);
    return got && GT.versionNewer(got.latest, current) ? String(got.latest) : '';
  };
  // Is current known to be the newest? Only when a check in the last two days named this version or an older one (a build put
  // on the TV before its release).
  GT.updateIsLatest = function (store, current, now) {
    var got = read(store, UPDATE);
    return !!(got && SEMVER.test(String(got.latest)) && SEMVER.test(String(current)) && !GT.versionNewer(got.latest, current) && Number(got.at) <= now && now - Number(got.at) < 2 * DAY);
  };
  // One banner per new version when the welcome message is off: true the first time it is asked about a version.
  GT.updateTellOnce = function (store, latest) {
    if (!latest || store.getItem(UPDATE_TOLD) === latest) return false;
    try { store.setItem(UPDATE_TOLD, latest); } catch (e) { /* told again next start */ }
    return true;
  };
  // env = { store, fetch, now, parse, force, part }. Asks at most every 12 hours after an answer and every hour after a
  // failure (force skips that). The time is written before asking, so repeated starts cannot repeat a failing request.
  // Resolves to 'checked', 'not-due' or 'failed', never rejects; a failure keeps the last answer.
  GT.updateCheck = function (url, env) {
    var rec = read(env.store, UPDATE) || {}, next = Number(rec.next) || 0;
    if (!env.force && next > env.now && next - env.now <= 12 * 60 * MINUTE) return Promise.resolve('not-due');
    var keep = SEMVER.test(String(rec.latest)) ? { latest: String(rec.latest), at: Number(rec.at) || 0 } : {};
    var put = function (o, wait) {
      var rec2 = { next: env.now + wait }; for (var k in o) rec2[k] = o[k];
      try { env.store.setItem(UPDATE, JSON.stringify(rec2)); } catch (e) { /* asked again next start */ }
    };
    put(keep, 60 * MINUTE);
    return env.fetch(url + '?t=' + env.now, { credentials: 'omit' }).then(function (r) {
      if (!r.ok) throw new Error('version ' + r.status);
      return r.text();
    }).then(function (text) {
      var v = env.parse(text);
      // env.part: a version with releases of its own (the phone's). Not in the file: it has none yet, so nothing is newer.
      if (v && env.part && !v[env.part]) { put({}, 12 * 60 * MINUTE); return 'checked'; }
      if (v && env.part) v = { version: v[env.part] };
      if (!v || !SEMVER.test(String(v.version))) throw new Error('bad version file');
      put({ latest: String(v.version), at: env.now }, 12 * 60 * MINUTE);
      return 'checked';
    }).then(null, function () { return 'failed'; });
  };

  // env = { store, fetch, now, parse, force }; force skips the wait (used on start). Resolves to 'updated', 'current',
  // 'not-due', 'failed', 'held' (the new list has fewer than half the entries of the one in use: the one in use is
  // kept for 24 hours, then the smaller one is taken, because removals must be possible) or 'too-big' (it does
  // not fit in this TV's storage: the one in use is kept and the download is not repeated until RETRY has passed).
  GT.updateList = function (baseUrl, env) {
    var last = Number(env.store.getItem(CHECKED)) || 0;
    if (!env.force && env.now >= last && env.now - last < FRESH) return Promise.resolve('not-due');
    var base = baseUrl.replace(/\/?$/, '/');
    var get = function (name) {
      // The address changes each time so the TV's own ten-minute cache cannot answer for the service.
      return env.fetch(base + name + '?t=' + env.now, { credentials: 'omit' }).then(function (r) {
        if (!r.ok) throw new Error(name + ' ' + r.status);
        return r;
      });
    };
    return get('manifest.json').then(function (r) { return r.text(); }).then(function (text) {
      var manifest = env.parse(text);
      var raw = read(env.store, LIST), cached = cleanList(raw);
      // A cached list with no videos field (from an older build) is fetched again.
      if (cached && raw.videos && cached.version === manifest.version) {
        forgetKey(env.store, HOLD);
        return 'current';
      }
      var fail = read(env.store, FAIL);
      if (fail && fail.version === manifest.version && env.now >= Number(fail.at) && env.now < Number(fail.next)) return 'too-big';
      var held = read(env.store, HOLD);
      if (cached && held && held.version === manifest.version && Number(held.since) > 0 && Number(held.since) <= env.now && env.now - Number(held.since) < DAY) return 'held';
      if (!/^[\w.-]+\.json$/.test(manifest.file)) throw new Error('bad file name in manifest');
      return get(manifest.file).then(function (r) { return r.text(); }).then(function (body) {
        if (GT.sha256(body) !== manifest.sha256) throw new Error('checksum mismatch');
        var list = cleanList(env.parse(body));
        if (!list || list.version !== manifest.version) throw new Error('bad list');
        // The most entries any list in use has had in the last seven days: a list cut in half again and again
        // is measured against that, not against the step before.
        var high = read(env.store, HIGH), most = cached ? entries(cached) : 0;
        if (high && Number(high.n) > most && env.now >= Number(high.at) && env.now - Number(high.at) < 7 * DAY) most = Number(high.n);
        if (cached && entries(list) * 2 < most) {
          var hold = read(env.store, HOLD), since = hold ? Number(hold.since) : 0;
          if (!(since > 0 && since <= env.now)) {
            since = env.now;
            env.store.setItem(HOLD, JSON.stringify({ since: since, version: list.version, entries: entries(list) }));
          }
          if (env.now - since < DAY) return 'held';
        }
        try {
          env.store.setItem(LIST, JSON.stringify(list));
        } catch (e) {
          var n = fail && fail.version === manifest.version ? (Number(fail.n) || 0) + 1 : 1;
          try {
            env.store.setItem(FAIL, JSON.stringify({ version: manifest.version, n: n, at: env.now,
              next: env.now + RETRY[Math.min(n, RETRY.length) - 1] }));
          } catch (e2) { /* not even that fits: the next check tries again */ }
          return 'too-big';
        }
        // A held list that has now been taken is the new measure; otherwise the measure only goes up, for 7 days.
        var wasHeld = !!read(env.store, HOLD);
        try {
          if (wasHeld || entries(list) >= most) env.store.setItem(HIGH, JSON.stringify({ n: entries(list), at: env.now }));
          else if (!(high && Number(high.n) === most)) env.store.setItem(HIGH, JSON.stringify({ n: most, at: env.now }));
        } catch (e3) { /* storage full: measured against the list in use only */ }
        forgetKey(env.store, HOLD);
        forgetKey(env.store, FAIL);
        return 'updated';
      });
    }).then(function (outcome) {
      env.store.setItem(CHECKED, String(env.now));
      return outcome;
    }).catch(function (e) {
      console.error('Guardian: list update failed, keeping the cached list', e);
      return 'failed';
    });
  };
})();

if (typeof module === 'object') module.exports = GT;

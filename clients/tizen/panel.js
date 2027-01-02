// SPDX-License-Identifier: GPL-3.0-only
// Guardian menus on the TV, drawn by YouTube's own side panel in TizenTube's style (icon on the left, '>' for a
// submenu, a box for an on/off item). Ways in: Block/Unblock in a video's hold-OK menu, "GuardianTube
// Settings" under Settings, the player button, or Up Up Down Down Left Right Left Right. A 4-digit PIN,
// given on an on-screen number pad, opens them for a few minutes. ES5.
var GT = typeof GT === 'object' ? GT : require('./backup.js');

(function () {
  var NOTICE = 'yt-guardian-notice';

  // The reasons a channel can be blocked for; they match the community list's categories.
  var without = function (list, x) { return (list || []).filter(function (y) { return y !== x; }); };
  GT.CATEGORIES = [
    ['low_quality_synthetic', 'Low-quality AI videos'],
    ['adult_themes', 'Sexual & adult themes'],
    ['violence_horror', 'Violence & horror'],
    ['adult_humour_language', 'Bad language & crude humour'],
    ['dangerous_behaviour', 'Dangerous stunts']
  ];
  // Age presets: a starting point for which categories are blocked and whether Shorts show. Every band blocks
  // violence, adult themes, dangerous stunts and low-quality AI videos: a teenager is not shown violence just for being older.
  // A parent can still change any single category afterwards.
  var ALL = GT.CATEGORIES.map(function (c) { return c[0]; });
  GT.AGE_BANDS = [
    { id: 'young', title: 'Under 9', note: 'All shared-list categories, no Shorts', categories: ALL, shorts: false },
    { id: 'middle', title: '9 to 12', note: 'All shared-list categories, Shorts allowed', categories: ALL, shorts: true },
    { id: 'teen', title: '13 and over', note: 'Shared list without crude humour, Shorts allowed',
      categories: without(ALL, 'adult_humour_language'), shorts: true }
  ];
  GT.ageBand = function (id) {
    for (var i = 0; i < GT.AGE_BANDS.length; i++) if (GT.AGE_BANDS[i].id === id) return GT.AGE_BANDS[i];
    return null;
  };
  GT.categoryLabel = function (id) {
    for (var i = 0; i < GT.CATEGORIES.length; i++) if (GT.CATEGORIES[i][0] === id) return GT.CATEGORIES[i][1];
    return '';
  };
  GT.validPin = function (pin) { return /^[0-9]{4}$/.test(String(pin)); };
  // What is wrong with a NEW PIN ('' = nothing).
  GT.PIN_RULE = '4 digits, at least 3 different, not a run like 1234 or 2580';
  GT.pinProblem = function (pin) {
    pin = String(pin);
    if (!GT.validPin(pin)) return 'Use 4 digits';
    if (/^(.)\1+$/.test(pin)) return 'Not the same number every time';
    // Two digits only covers 1212 and 1122.
    var kinds = {};
    pin.split('').forEach(function (c) { kinds[c] = 1; });
    if (Object.keys(kinds).length < 3) return 'Use at least 3 different numbers';
    // The middle column of a number pad, down or up.
    if ('25802580'.indexOf(pin) !== -1 || '08520852'.indexOf(pin) !== -1) return 'Not a run like 2580';
    var up = true, down = true;
    for (var i = 1; i < pin.length; i++) {
      var step = (Number(pin.charAt(i)) - Number(pin.charAt(i - 1)) + 10) % 10;
      if (step !== 1) up = false;
      if (step !== 9) down = false;
    }
    return up || down ? 'Not a run like 1234' : '';
  };
  // Wrong PINs: five tries, then a wait that grows each time (1, 5, 15, then 60 minutes) until the right PIN
  // is given. state = { wrong, level } as stored -> { wrong, level, until (0 = not locked), left }.
  GT.NO_PIN_TEXT = 'Switch to a parent\'s YouTube profile (Who\'s watching), then open GuardianTube Settings to choose the PIN.';
  // What the parent is told after the next right PIN ('' = nothing to tell).
  GT.wrongTriesText = function (n) {
    n = Number(n) || 0;
    return n > 0 ? n + (n === 1 ? ' wrong PIN try' : ' wrong PIN tries') + ' since you last unlocked' : '';
  };
  // The lengths a pause can have, in minutes.
  GT.PAUSES = [15, 30, 60, 120];
  GT.pauseText = function (m) { return m < 60 ? m + ' minutes' : m === 60 ? '1 hour' : (m / 60) + ' hours'; };
  GT.PIN_TRIES = 5;
  GT.PIN_LOCKS = [1, 5, 15, 60];
  GT.pinWrong = function (state, now) {
    var wrong = (Number(state.wrong) || 0) + 1, level = Math.max(0, Number(state.level) || 0);
    if (wrong < GT.PIN_TRIES) return { wrong: wrong, level: level, until: 0, left: GT.PIN_TRIES - wrong };
    var minutes = GT.PIN_LOCKS[Math.min(level, GT.PIN_LOCKS.length - 1)];
    return { wrong: 0, level: level + 1, until: now + minutes * 60 * 1000, left: 0, minutes: minutes };
  };
  // Local time as HH:MM, and a date as 17 Dec 2026.
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  GT.clock = function (at) { var d = new Date(at); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  GT.dateText = function (at) { var d = new Date(at); return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };
  // The line the app greets with: whose rules are in force, or that nothing is being blocked.
  // who = { child: a child profile is in use, own: it has rules of its own, name, known: an account can be told }.
  GT.startText = function (who, pausedUntil, now) {
    if (Number(pausedUntil) > now) return 'Blocks are paused until ' + GT.clock(Number(pausedUntil));
    if (who && who.fresh) return 'New install: strictest rules loaded until a PIN is set';
    if (!who || !who.known) return 'Strictest rules loaded: no profile chosen';
    if (who.open) return 'Parent\'s profile loaded: nothing blocked';
    if (who.child && who.own) return (who.name || 'This child') + '\'s rules loaded';
    return 'Default rules loaded' + (who.child && who.name ? ' for ' + who.name : '');
  };


  // What is kept about a list entry goes with it, once no list (the Default's or a profile's) holds it.
  function forget(device, value) {
    var held = [device].concat(Object.keys(device.profiles || {}).map(function (k) { return device.profiles[k]; }));
    if (held.some(function (h) { return (h.block || []).indexOf(value) !== -1 || (h.blockNames || []).indexOf(value) !== -1; })) return;
    ['tags', 'evidence', 'videoOnly', 'pairs'].forEach(function (key) { if (device[key]) delete device[key][value]; });
  }

  // The reports to send for a parent's choice. subject = { id, name, video }; device as stored before the choice
  // is undone. Without a channel ID the report is about the video (videoOnly), so it can be withdrawn later.
  GT.reportsFor = function (device, subject, category, vote) {
    var name = GT.norm(subject.name);
    var evidence = device.evidence || {};
    var video = subject.video || (subject.id ? evidence[subject.id] : evidence[name]) || null;
    var only = name && (device.videoOnly || {})[name];
    var out = [];
    if (vote === 1) {
      if (subject.id) out.push({ channel: subject.id, video: video, category: category, vote: 1 });
      else if (video) out.push({ channel: null, video: video, category: category, vote: 1 });
      return out;
    }
    if (subject.id) out.push({ channel: subject.id, video: null, category: '', vote: 0 });
    if (only) out.push({ channel: null, video: only, category: '', vote: 0 });
    return out;
  };

  // The stored changes after a parent's choice. Pure, so it is tested off the TV.
  // device = what the TV has stored; current = the settings in force (built-in plus device).
  // channel = { id, name }; a signed-in tile may give only the name. category = why it is blocked (optional).
  // key = a child profile, to block or unblock there only; without it the choice is for all profiles.
  GT.applyAction = function (device, action, channel, now, current, category, key) {
    var next = GT.clone(device);
    current = current || next;
    if (channel && (action === 'block' || action === 'unblock')) {
      var keys = [];
      if (channel.id) keys.push([channel.id, '']);
      if (channel.name) keys.push([GT.norm(channel.name), 'Names']);
      // A tile may give only one of the two: the other one the channel is stored under goes with it.
      var other = keys.length === 1 && GT.partner(device, channel.id || keys[0][0], null);
      if (other) keys.push([other, channel.id ? 'Names' : '']);
      var mine = null;
      if (key) {
        next.profiles = next.profiles || {};
        mine = next.profiles[key] = next.profiles[key] || {};
      }
      // For all profiles: every profile's own entry and exception for this channel goes too.
      var was = GT.clone(mine || {});
      var profiles = mine ? [mine] : Object.keys(next.profiles || {}).map(function (k) { return next.profiles[k]; });
      var clear = function (from, value) {
        GT.PROFILE_LISTS.forEach(function (name) { if (from[name]) from[name] = without(from[name], value); });
      };
      keys.forEach(function (k) {
        profiles.forEach(function (p) { clear(p, k[0]); });
        if (!mine) GT.PROFILE_LISTS.forEach(function (name) { next[name] = without(next[name], k[0]); });
        if (action === 'block') {
          var to = mine || next;
          to['block' + k[1]] = (to['block' + k[1]] || []).concat(k[0]);
          if (category) (next.tags = next.tags || {})[k[0]] = category;
          return;
        }
        // Unblocked here but still blocked for everyone, or blocked in the app as built: an exception beats it.
        var everywhere = (current['block' + k[1]] || []).indexOf(k[0]) !== -1;
        if (mine) {
          var shared = (next['block' + k[1]] || []).indexOf(k[0]) !== -1;
          var builtIn = everywhere && (was['block' + k[1]] || []).indexOf(k[0]) === -1;
          if (builtIn || shared) mine['allow' + k[1]] = (mine['allow' + k[1]] || []).concat(k[0]);
        } else if (everywhere && k[1] === '' && (device.block || []).indexOf(k[0]) === -1) {
          next.allow = (next.allow || []).concat(k[0]);
        }
        forget(next, k[0]);
      });
      if (action === 'block' && channel.id && channel.name) (next.pairs = next.pairs || {})[channel.id] = GT.norm(channel.name);
      // The video it was blocked from, kept under the ID, or under the name while there is no ID.
      if (action === 'block' && channel.video && keys[0]) (next.evidence = next.evidence || {})[keys[0][0]] = channel.video;
    }
    if (action === 'mode') next.mode = current.mode === 'approved' ? 'blocklist' : 'approved';
    if (action === 'pause') next.pausedUntil = now + GT.PAUSE_MS;
    if (action === 'resume') delete next.pausedUntil;
    if (action === 'timer') {
      var minutes = Number(current.unlockMinutes) || 10;
      next.unlockMinutes = minutes === 5 ? 10 : minutes === 10 ? 30 : 5;
    }
    return next;
  };

  // Every parent block to show, for all profiles and for one only. key = the child profile in use (null: an adult,
  // who sees each child's own blocks). -> [{ value, label, category, removable, scope: 'all'|'this'|'one', profile }]
  GT.blockEntries = function (device, built, key, known) {
    var base = built || {}, out = [];
    var add = function (from, scope, profile) {
      var settings = { tags: device.tags, block: from.block, blockNames: from.blockNames };
      var mine = { block: from.mine.block || [], blockNames: from.mine.blockNames || [], pairs: device.pairs };
      GT.listEntries(settings, mine, 'block', known).forEach(function (e) {
        e.scope = scope;
        e.profile = profile;
        out.push(e);
      });
    };
    var both = function (list) { return (base[list] || []).concat(device[list] || []).filter(function (x, i, a) { return a.indexOf(x) === i; }); };
    var lifted = function (list, allow) { return both(list).filter(function (x) { return (device[allow] || []).indexOf(x) === -1; }); };
    add({ block: lifted('block', 'allow'), blockNames: lifted('blockNames', 'allowNames'), mine: device }, 'all', null);
    Object.keys(device.profiles || {}).forEach(function (k) {
      if (key && k !== key) return;
      var p = device.profiles[k];
      add({ block: p.block || [], blockNames: p.blockNames || [], mine: p }, key ? 'this' : 'one', k);
    });
    if (key) {
      var allowed = GT.profileOf(device, key) || {};
      out = out.filter(function (e) {
        return e.scope !== 'all' || ((allowed.allow || []).indexOf(e.value) === -1 && (allowed.allowNames || []).indexOf(e.value) === -1);
      });
    }
    return out;
  };

  // Move a listed channel to another category (or none).
  GT.setCategory = function (device, value, category) {
    var next = GT.clone(device);
    next.tags = next.tags || {};
    if (category) next.tags[value] = category;
    else delete next.tags[value];
    return next;
  };

  // A community category switched on or off (all are on until a parent says otherwise).
  GT.toggleCategory = function (device, current, id) {
    var next = GT.clone(device);
    var on = Array.isArray(current.categories) ? current.categories : GT.CATEGORIES.map(function (c) { return c[0]; });
    next.categories = on.indexOf(id) === -1 ? on.concat(id) : without(on, id);
    return next;
  };

  // The other key a channel is stored under: the name kept for an ID, or the ID kept for a name. null if none.
  GT.partner = function (device, value, known) {
    var nameOf = function (id) { return (device.pairs || {})[id] || GT.norm((known || {})[id]) || null; };
    if (/^UC/.test(value)) return nameOf(value);
    var ids = (device.block || []).filter(function (id) { return nameOf(id) === value; });
    return ids.length ? ids[0] : null;
  };

  // Removing one channel (an ID or a name) from a list the parent made on the TV: from profile `key` only, or,
  // without it, from the Default and every profile.
  GT.applyRemove = function (device, kind, value, key) {
    var next = GT.clone(device);
    var from = key ? [GT.profileOf(next, key) || {}]
      : [next].concat(Object.keys(next.profiles || {}).map(function (k) { return next.profiles[k]; }));
    from.forEach(function (holder) {
      // For all profiles, a profile's exceptions to the block go with it.
      var names = !key && holder !== next ? GT.PROFILE_LISTS : [kind, kind + 'Names'];
      names.forEach(function (name) { if (holder[name]) holder[name] = without(holder[name], value); });
    });
    forget(next, value);
    return next;
  };

  // Whether the channel is on the parent's block list now.
  GT.isBlocked = function (rules, id, name) {
    var n = GT.norm(name);
    return (!!id && (rules.block || []).indexOf(id) !== -1 && (rules.allow || []).indexOf(id) === -1) ||
      (!!n && (rules.blockNames || []).indexOf(n) !== -1);
  };

  // The channels in a list: [{ value, label, category, removable }]. device = what the parent added on this TV;
  // known = names seen for IDs. Built-in entries (family.json) cannot be removed here.
  GT.listEntries = function (settings, device, kind, known) {
    var mine = (device[kind] || []).concat(device[kind + 'Names'] || []);
    var tags = settings.tags || {};
    var out = [];
    var blockedIds = settings[kind] || [];
    var paired = blockedIds.map(function (id) { return GT.partner(device, id, known); });
    blockedIds.concat(settings[kind + 'Names'] || []).forEach(function (value) {
      if (!/^UC/.test(value) && paired.indexOf(value) !== -1) return; // shown once, under its ID
      if (out.some(function (e) { return e.value === value; })) return;
      var label = /^UC/.test(value) ? (known && known[value]) || 'Channel ' + value.slice(0, 6) + '…' : value;
      out.push({ value: value, label: label, category: tags[value] || '', removable: mine.indexOf(value) !== -1 });
    });
    return out;
  };

  // Whether the PIN is still in force: a few minutes, this profile only, until the app closes.
  // Two kinds: the settings door opens the menus for 'Stay unlocked for' minutes; a PIN given only to confirm one
  // thing (a block from a video's hold-OK menu) is a `task` grant: three minutes at most, good for finishing that
  // one thing and never for the menus.
  var UNLOCK = GT.UNLOCK_KEY;
  GT.TASK_MINUTES = 3;
  GT.unlock = function (session, who, now, minutes, task) {
    var grant = { who: who, at: now, pin: now, until: now + (task ? GT.TASK_MINUTES : Number(minutes) || 10) * 60 * 1000 };
    if (task) grant.task = true;
    session.setItem(UNLOCK, JSON.stringify(grant));
  };
  GT.lock = function (session) { session.removeItem(UNLOCK); };
  // The grant in force: { until, task } or null. Null on any doubt, and when it has longer left than any grant
  // is ever given (the clock was changed).
  function grantOf(session, who, now) {
    try {
      var text = session.getItem(UNLOCK);
      if (!text) return null; // nothing stored: nothing to parse
      var grant = GT.rawParse(text);
      if (grant.who !== who || !(grant.until > now) || grant.until - now > 61 * 60 * 1000) return null;
      return { until: Number(grant.until), at: Number(grant.at), pin: Number(grant.pin), task: grant.task === true };
    } catch (e) {
      return null;
    }
  }
  // When the menus lock again (0 = they are locked). A task grant does not count.
  GT.unlockedUntil = function (session, who, now) {
    var grant = grantOf(session, who, now);
    return grant && !grant.task ? grant.until : 0;
  };
  // Minutes the menus stay open (0 when locked); 0 on any doubt.
  GT.unlockedFor = function (session, who, now) {
    var until = GT.unlockedUntil(session, who, now);
    return until ? Math.ceil((until - now) / 60000) : 0;
  };
  // The menus are in use: the time they stay open starts again, up to an hour after the PIN.
  GT.unlockKeep = function (session, who, now, minutes) {
    var grant = grantOf(session, who, now), until = grant ? Math.min(now + (Number(minutes) || 10) * 60 * 1000, grant.pin + 60 * 60 * 1000) : 0;
    if (grant && !grant.task && until > grant.until) session.setItem(UNLOCK, JSON.stringify({ who: who, at: grant.at, pin: grant.pin, until: until }));
  };
  // The PIN was given in the last few minutes, on this profile, with no other profile used since (GT.pinUsed): what asks for
  // it again even in open menus (a pause, the backup code, "Nothing blocked") does not ask twice in a row.
  GT.PIN_FRESH_MS = 5 * 60 * 1000;
  GT.pinFresh = function (session, who, now) {
    var grant = grantOf(session, who, now);
    return !!grant && !grant.task && grant.at <= now && now - grant.at < GT.PIN_FRESH_MS;
  };
  GT.pinUsed = function (session, who) {
    try {
      var grant = GT.rawParse(session.getItem(UNLOCK) || 'null');
      if (grant && grant.who !== who && grant.at) { delete grant.at; session.setItem(UNLOCK, JSON.stringify(grant)); }
    } catch (e) { session.removeItem(UNLOCK); }
  };
  // After the PIN for one block, more blocks need none for a while. Only blocking: taking a block away asks as before.
  GT.BLOCKS_KEY = 'yt-guardian-blocks';
  GT.blocksOpen = function (session, who, now) {
    try {
      var open = GT.rawParse(session.getItem(GT.BLOCKS_KEY) || 'null');
      return !!open && open.who === who && open.until > now && open.until - now <= 61 * 60 * 1000;
    } catch (e) { return false; }
  };
  // Whether the one thing a PIN was just given for may still be finished.
  GT.taskAllowed = function (session, who, now) { return !!grantOf(session, who, now); };

  // When the shared list was last checked, for the menu. 0 = never.
  GT.checkedText = function (at) {
    if (!at) return 'Not checked yet';
    return 'Checked ' + GT.dateText(at) + ' at ' + GT.clock(at);
  };
  // The menus cannot grey a row out, so a row that cannot be used has its name struck through.
  GT.strike = strike;
  function strike(text) { return String(text).split('').map(function (c) { return c === ' ' ? c : c + '\u0336'; }).join(''); }
  var counted = function (n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); };
  GT.listText = function (info) {
    return counted(info.channels || 0, 'channel') + ', ' + counted(info.videos || 0, 'video');
  };

  // The age preset's name, saying so when a category or Shorts has been changed since it was chosen. With none
  // chosen: everything blocked and no Shorts is 'No age preset (most restrictive)', anything else 'Custom'.
  GT.ageText = function (s) {
    var band = GT.ageBand(s.ageBand);
    if (!band) {
      var blocked = Array.isArray(s.categories) ? s.categories : ALL;
      return ALL.every(function (c) { return blocked.indexOf(c) !== -1; }) && s.shorts !== true ? 'No age preset (most restrictive)' : 'Custom';
    }
    var on = Array.isArray(s.categories) ? s.categories : ALL;
    var same = ALL.every(function (c) { return (on.indexOf(c) === -1) === (band.categories.indexOf(c) === -1); }) &&
      (s.shorts === true) === band.shorts;
    return band.title + (same ? '' : ' (changed)');
  };

  // A child's profile with no rules of its own says so: it is following the Default profile.
  var profileText = function (own) { return own.own ? GT.ageText(own) : 'No age preset (same as Default)'; };

  // The first page has room for one short line.
  var viewingLine = function (s) {
    var n = (s.own ? s.ownWords : s.defaultWords) || [], tail = n.length ? ', ' + counted(n.length, 'word') : '';
    if (s.own) return 'This profile: ' + (s.own.own ? GT.ageText(s.own) : 'same as Default') + tail;
    if (s.parentOpen === true) return 'This profile: nothing blocked';
    var text = GT.ageText(s.defaults || {});
    return 'Default profile: ' + (/^No age preset/.test(text) ? 'most restrictive' : text) + tail;
  };

  GT.TIMES = [1, 5, 10, 15, 30, 60];
  var wordsText = function (mine, shared) {
    var n = (mine || []).length, d = shared === undefined ? 0 : (shared || []).length;
    return (n ? n + (n === 1 ? ' word' : ' words') : 'None') + (d ? ' (and ' + d + ' from Default)' : '');
  };
  var minutesText = function (n) { return n + (n === 1 ? ' minute' : ' minutes'); };
  GT.minutesText = minutesText;

  // The shared-list entries in force under these rules, as keys.
  function inForce(rules) {
    var out = {};
    [rules.channels || {}, rules.videos || {}].forEach(function (entries) {
      Object.keys(entries).forEach(function (id) {
        if ((entries[id].categories || []).some(function (c) { return (rules.categories || []).indexOf(c) !== -1; })) out[id] = true;
      });
    });
    return out;
  }
  // Whether the app must restart for a change to take effect: only when something already on screen must now be
  // hidden and cannot be matched in place, a pause starts or ends, or Shorts is switched either way (TizenTube
  // reads that switch only when it starts). Other loosening waits for the next page load, and a
  // parent's own new block is hidden where it stands. before/after = { rules, shorts }.
  GT.needsReload = function (before, after) {
    if (!!before.rules.paused !== !!after.rules.paused || !!before.rules.parentOpen !== !!after.rules.parentOpen) return true;
    if (before.shorts !== after.shorts) return true;
    // A word newly blocked hides what is already on screen.
    var oldWords = before.rules.words || [];
    if ((after.rules.words || []).some(function (w) { return oldWords.indexOf(w) === -1; })) return true;
    var had = inForce(before.rules), has = inForce(after.rules);
    return Object.keys(has).some(function (id) { return !had[id]; });
  };

  // The settings menus, as rows: a short first page, the rest one step down. parent = a parent's profile
  // (YouTube's CORE_ID): only it may set the PIN or its timer. A box is 'on' | 'off'; 'more' is a submenu.
  // menu = 'main' | 'shared' | 'default' | 'own' | 'pin' | 'backup'. Content filters opens the rules of whoever is
  // using the TV: 'own' on a child profile, otherwise 'default'.
  // s.defaults and s.own = GT.viewing() of the Default and of the child profile in use (s.own null for others).
  // 'On: detail' (detail starts lowercase) or 'Off'.
  var onText = function (on, detail) {
    if (!on) return 'Off';
    return detail ? 'On: ' + String(detail).charAt(0).toLowerCase() + String(detail).slice(1) : 'On';
  };
  GT.onText = onText;
  GT.MENUS = { main: 'GuardianTube Settings', shared: 'GuardianSupportBlock Settings',
    default: 'Default profile', own: 'This profile', pin: 'PIN security', backup: 'Backup and restore', about: 'About GuardianTube' };
  // "PIN to open a parent's profile". On from the start in the phone and tablet version: a phone is handed over, a TV stands in the
  // living room.
  function onPhone() { return typeof window === 'object' && !!window.GuardianTubeTouch; }
  function parentPin(s) { return onPhone() ? s.parentPin !== false : s.parentPin === true; }
  GT.settingsRows = function (s, who, parent, now, menu) {
    var box = function (on) { return on ? 'on' : 'off'; };
    var more = function (id, title, icon, subtitle) { return { id: id, title: title, icon: icon, subtitle: subtitle, box: 'more' }; };
    var rows = [];
    var list = s.list || {};
    var using = s.useShared !== false;
    var paused = Number(s.pausedUntil) > now && Number(s.pausedUntil) - now <= GT.PAUSE_MS + 5 * 60 * 1000;
    if (menu === 'shared') {
      // One style for every status line: 'On: <detail>' or 'Off'.
      rows.push({ id: 'useshared', title: 'Enable GuardianSupportBlock', icon: 'TAB_LIBRARY', box: box(using),
        subtitle: using ? 'On: ' + GT.listText(list) : 'Off' });
      if (s.poolOn) {
        rows.push({ id: 'share', title: 'Suggest my blocks for review', subtitle: onText(s.share === true, s.shareNote), icon: 'SHARE', box: box(s.share === true) });
        rows.push({ id: 'shareWords', title: 'Share word-hidden videos', icon: 'SHARE', box: box(s.shareWords === true), subtitle: onText(s.shareWords === true) });
      }
      // s.listState = GT.listState(): a much smaller list being held back, or one too big to store.
      var odd = s.listState || {};
      rows.push({ id: 'check', title: 'Check for block list updates', icon: 'TIMER',
        subtitle: odd.tooBig ? 'List too big for this TV. Next try ' + (GT.dateText(odd.tooBig) !== GT.dateText(now) ? GT.dateText(odd.tooBig) + ', ' : '') + GT.clock(odd.tooBig)
          : odd.held ? 'Much smaller list held back until ' + GT.dateText(odd.held) + ' at ' + GT.clock(odd.held)
          : GT.checkedText(list.checked) });
    } else if (menu === 'default' || menu === 'own') {
      var v = (menu === 'own' ? s.own : s.defaults) || {};
      rows.push(more('sub-age', 'Age preset', 'INFO', menu === 'own' ? profileText(v) : GT.ageText(v)));
      // A category only chooses which entries of the shared list apply: the row says so.
      var onCats = Array.isArray(v.categories) ? v.categories.length : GT.CATEGORIES.length;
      rows.push(more('sub-cats', 'Categories to block', 'EYE_OFF',
        using ? 'From the shared list: ' + onCats + ' of ' + GT.CATEGORIES.length + ' on' : 'Shared list is off'));
      rows.push(more('sub-words', 'Blocked words', 'EYE_OFF', menu === 'own' ? wordsText(s.ownWords, s.defaultWords) : wordsText(s.defaultWords)));
      rows.push(more('sub-block', 'Blocked channels', 'EYE_OFF'));
      // Family Link's own Shorts setting wins over this one: see shortsmenu.js.
      if (menu === 'own' && s.shortsLocked) {
        rows.push({ id: 'parentonly', title: strike('Enable Shorts'), icon: 'LOCK', subtitle: 'Automatically disabled by Family Link' });
      } else {
        rows.push({ id: 'shorts', title: 'Enable Shorts', icon: 'VIDEO_YOUTUBE', box: box(v.shorts === true),
          subtitle: menu === 'own' ? 'Family Link can still turn Shorts off' : undefined });
      }
      // What a parent's own profile shows: the Default's rules, or nothing blocked after the PIN.
      if (menu === 'default' && parent) {
        rows.push(more('sub-parents', 'Parents\' profiles', 'SUBSCRIPTIONS', s.parentFree === true ? 'Nothing blocked, after the PIN' : 'Same as Default'));
      }
      // For every profile. Pausing asks for the PIN again and to confirm; while it runs the row says until when and ends it.
      rows.push({ id: 'pause', title: 'Pause all blocks', icon: 'SLOW_MOTION_VIDEO', box: box(paused),
        subtitle: paused ? 'Paused until ' + GT.clock(Number(s.pausedUntil)) + '. Select to end' : 'Off' });
    } else if (menu === 'pin') {
      if (parent) {
        rows.push({ id: 'setpin', title: s.hasPin ? 'Change PIN' : 'Set PIN', icon: 'PRIVACY_UNLISTED' });
        // A phone locks by itself half a minute after the last menu has closed.
        if (!onPhone()) rows.push(more('sub-timer', 'Stay unlocked for', 'TIMER', minutesText(Number(s.unlockMinutes) || 10)));
      } else {
        rows.push({ id: 'parentonly', title: strike(onPhone() ? 'PIN' : 'PIN and unlock time'), icon: 'PRIVACY_UNLISTED',
          subtitle: 'Only a parent\'s profile can change this' });
      }
      if (s.unlocked) {
        rows.push({ id: 'lock', title: 'Lock now', icon: 'LOCK',
          subtitle: s.unlockedUntil && !onPhone() ? 'Unlocked until ' + GT.clock(s.unlockedUntil) : undefined });
      }
      if (parent) {
        rows.push({ id: 'switchpin', title: 'PIN to relax a profile', icon: 'LOCK', box: box(s.switchPin === true),
          subtitle: s.switchPin !== true ? 'Off' : !s.hasPin ? 'Needs a PIN to be set' : 'On: the stricter rules stay until the PIN' });
        rows.push({ id: 'parentpin', title: 'PIN to open a parent\'s profile', icon: 'LOCK', box: box(parentPin(s)),
          subtitle: s.parentFree === true ? 'On: parents\' profiles have nothing blocked' : !parentPin(s) ? 'Off' : !s.hasPin ? 'Needs a PIN to be set' : 'On: also for watching as a guest' });
      }
    } else if (menu === 'about') {
      // First the version: a row, so the screen opens at its top. The About text (GT.aboutItems) comes under it, then the switches.
      var v = s.version || {};
      rows.push({ id: 'version', title: 'Version ' + (v.mine || 'unknown'), icon: v.newer ? 'OFFLINE_DOWNLOAD' : 'INFO',
        subtitle: v.wait || (v.newer ? 'A new version is available: ' + v.newer : v.latest ? 'You\'re on the latest version' : 'Select to look for a new version') });
      rows.push({ id: 'updatecheck', title: 'Check for updates automatically', icon: 'INFO', box: box(s.updateCheck !== false), subtitle: onText(s.updateCheck !== false) });
      rows.push({ id: 'startmsg', title: 'Show GT Welcome Message', icon: 'INFO', box: box(s.startMessage !== false), subtitle: onText(s.startMessage !== false) });
      // One switch for both anonymous counts: that this TV is in use, and which features are on (count.js). On from the start, so
      // it is here where the app says what it is. What is sent is on the website's privacy page. A phone is not counted, so it has no such row.
      if (s.poolOn && !onPhone()) rows.push({ id: 'sendCounts', title: 'Share usage anonymously', icon: 'INFO', box: box(s.sendCounts !== false), subtitle: onText(s.sendCounts !== false) });
      // Phone and tablet version, installed from a file.
      var phone = onPhone() && window.GuardianTubeTouch;
      if (phone && phone.canAddIcon && phone.canAddIcon()) {
        rows.push({ id: 'homeicon', title: 'Add icon to home screen', icon: 'INFO', subtitle: 'Your device then asks you to confirm' });
      }
    } else if (menu === 'backup') {
      // s.backup = { supported, on, auto, note }. Off until a parent turns it on; nothing to do with sharing.
      var b = s.backup || {};
      if (!parent) {
        rows.push({ id: 'parentonly', title: strike('Backup and restore'), icon: 'PRIVACY_UNLISTED',
          subtitle: 'Only a parent\'s profile can use this' });
      } else if (!b.supported) {
        rows.push({ id: 'parentonly', title: 'Not available on this TV', icon: 'INFO',
          subtitle: 'This TV cannot lock a backup safely' });
      } else if (!b.on && b.create === false) {
        // No safe random numbers: a code and a lock cannot be made here, but a backup can still be opened.
        rows.push({ id: 'bk-nocreate', title: 'This TV cannot create a backup', icon: 'INFO',
          subtitle: 'It can still restore one made on another TV' });
        rows.push(more('bk-restore', 'Restore from a backup code', 'TAB_LIBRARY'));
      } else if (!b.on) {
        rows.push({ id: 'bk-on', title: 'Turn on backup', icon: 'SHARE',
          subtitle: b.wait || 'Keeps a locked copy of this TV\'s block list online' });
        rows.push(more('bk-restore', 'Restore from a backup code', 'TAB_LIBRARY'));
      } else {
        rows.push(more('bk-code', 'Show my backup code', 'PRIVACY_UNLISTED'));
        rows.push({ id: 'bk-auto', title: 'Back up after every change', icon: 'SHARE', box: box(b.auto !== false) });
        rows.push({ id: 'bk-now', title: 'Back up now', icon: 'TIMER', subtitle: b.wait || b.note || undefined });
        rows.push(more('bk-restore', 'Restore from a backup code', 'TAB_LIBRARY'));
        rows.push(more('bk-delete', 'Delete backup', 'EYE_OFF'));
      }
    } else {
      // A row that opens the submenu (a chevron), named like TizenTube's Enable SponsorBlock; its subtitle is the state.
      // First: what a parent must not miss. A new or reset install, things the filter could not check, and a pause.
      if (s.guide) rows.push(more('guide', 'Finish setting up', 'INFO', 'Two quick steps'));
      if (s.faults && s.faults.n) {
        rows.push({ id: 'faults', title: 'Filter errors: ' + s.faults.n + ' since ' + GT.dateText(s.faults.since), icon: 'INFO',
          subtitle: 'Could not be checked, so hidden. Select to clear' });
      }
      if (paused) rows.push({ id: 'resume', title: 'End the pause now', icon: 'EYE_OFF', subtitle: 'All blocks are paused until ' + GT.clock(Number(s.pausedUntil)) });
      rows.push(more('menu-shared', 'GuardianSupportBlock Settings', 'TAB_LIBRARY', using ? 'On: ' + GT.listText(list) : 'Off'));
      rows.push(more(s.own ? 'menu-own' : 'menu-default', 'Content filters', 'SUBSCRIPTIONS',
        viewingLine(s)));
      rows.push(more('menu-pin', 'PIN security', 'LOCK', s.hasPin ? 'On: PIN set' : 'Off'));
      if (s.poolOn) rows.push(more('menu-backup', 'Backup and restore', 'SHARE', s.backup && s.backup.supported === false ? 'Not available on this TV' : s.backup && s.backup.on ? 'On' + (s.backup.auto ? ': after every change' : '') : 'Off'));
      rows.push(more('menu-support', 'Support GuardianTube', 'MONEY_HEART', 'Support the developer'));
      rows.push(more('menu-about', 'About GuardianTube', 'INFO',
        s.version && s.version.newer ? 'A new version is available: ' + s.version.newer : 'Parental Controls for YouTube'));
    }
    return rows;
  };

  // YouTube's own side panel: it draws and handles the remote itself, on every TV it runs on.
  // rows: { title, subtitle?, icon?, secondary? ('CHEVRON_RIGHT' | 'CHECK_BOX' | 'CHECK_BOX_OUTLINE_BLANK'), command }.
  GT.popup = function (title, subtitle, rows, selected, update, id) {
    var items = rows.map(function (row) {
      if (row.text) return { overlayMessageRenderer: { title: { simpleText: row.text } } }; // a line to read, not to choose
      var link = { title: { simpleText: row.title },
        serviceEndpoint: { commandExecutorCommand: { commands: [{ guardianCommand: row.command }] } } };
      if (row.subtitle) link.subtitle = { simpleText: row.subtitle };
      if (row.icon) link.icon = { iconType: row.icon };
      if (row.secondary) link.secondaryIcon = { iconType: row.secondary };
      return { compactLinkRenderer: link };
    });
    var head = { title: { simpleText: title } };
    if (subtitle) head.subtitle = { simpleText: subtitle };
    var action = { popupType: 'MODAL', uniqueId: id || 'guardiantube', popup: { overlaySectionRenderer: {
      dismissalCommand: { signalAction: { signal: 'POPUP_BACK' } },
      overlay: { overlayTwoPanelRenderer: {
        actionPanel: { overlayPanelRenderer: {
          header: { overlayPanelHeaderRenderer: head },
          content: { overlayPanelItemListRenderer: { items: items, selectedIndex: selected || 0 } } } },
        backButton: { buttonRenderer: { command: { signalAction: { signal: 'POPUP_BACK' } } } } } } } } };
    if (update) {
      action.shouldMatchUniqueId = true;
      action.updateAction = true;
    }
    return { openPopupAction: action };
  };

  GT.toast = function (title, subtitle) {
    return { openPopupAction: { popupType: 'TOAST', popup: { overlayToastRenderer: {
      title: { simpleText: title }, subtitle: { simpleText: subtitle } } } } };
  };


  // ---- Support screen. The Support screen shows a real QR code for the Sponsor page on the website;
  // tools/build makes it from site/src/config.js (GT.SPONSOR_URL, GT.SUPPORT_QR), so it is drawn from the bundle and
  // the TV asks the network for nothing. ----
  // Text lines and QR pictures in a side panel (what TizenTube's support screen uses).
  GT.infoPopup = function (title, subtitle, items, id) {
    var list = items.map(function (it) {
      return it.qr ? { qrCodeRenderer: { qrCodeImage: { thumbnails: [{ url: it.qr }] }, style: 'QR_CODE_RENDERER_STYLE_ATA_SIDESHEET', trackingParams: null } }
        : { overlayMessageRenderer: { title: { simpleText: it.text } } };
    });
    return { openPopupAction: { popupType: 'MODAL', uniqueId: id || 'guardiantube-info', popup: { overlaySectionRenderer: {
      dismissalCommand: { signalAction: { signal: 'POPUP_BACK' } },
      overlay: { overlayTwoPanelRenderer: {
        actionPanel: { overlayPanelRenderer: {
          header: { overlayPanelHeaderRenderer: { title: { simpleText: title }, subtitle: { simpleText: subtitle } } },
          content: { overlayPanelItemListRenderer: { items: list, selectedIndex: 0 } } } },
        backButton: { buttonRenderer: { command: { signalAction: { signal: 'POPUP_BACK' } } } } } } } } } };
  };
  // The About screen: what the app is for, and the guide. Each line has room for two rows of text on the TV (about 70 letters); a longer one runs into the next.
  // cobalt = the Android versions, whose app is TizenTube Cobalt.
  GT.aboutItems = function (cobalt) {
    var items = [{ text: 'Blocks channels, videos and words. For children too old for YouTube Kids.' }];
    items.push({ text: 'Built on ' + (cobalt ? 'TizenTube and TizenTube Cobalt' : 'TizenTube') + ' by reisxd: thank you!' });
    if (GT.GUIDE_URL) items.push({ text: 'User guide: ' + GT.GUIDE_URL });
    return items;
  };
  // The Support screen: few lines, because the QR picture is tall and must fit under them. note = the version line ('' = none).
  GT.supportItems = function () {
    if (!GT.SUPPORT_QR || !GT.SPONSOR_URL) return [{ text: 'It never changes what your child can watch.' }];
    // The QR picture covers whatever is listed after it, so it goes last: all text sits above it.
    return [{ text: 'Scan to sponsor, buy me a coffee, or star it on GitHub to help others find it' }, { text: GT.SPONSOR_URL }, { qr: GT.SUPPORT_QR }];
  };

  if (typeof window !== 'object' || !window.document || !window.guardianTube) return;

  var SECRET = [38, 38, 40, 40, 37, 39, 37, 39];
  var family = typeof GT_FAMILY === 'object' ? GT_FAMILY : null;
  var BOX = { on: 'CHECK_BOX', off: 'CHECK_BOX_OUTLINE_BLANK', more: 'CHEVRON_RIGHT' };
  var recent = [], channel = null;
  // The PIN pad: kind 'enter' | 'choose' | 'confirm'; then = what to do once it is right.
  var pad = null, padUntil = 0, padKey = 0, PAD_ROW = 'Enter the PIN', alone = 0;
  // Choices apply at once. base = the rules when the menus were opened: when the last panel closes the app restarts
  // only if the change cannot take effect without it (GT.needsReload).
  var level = 0, base = null;
  var LOCK = GT.LOCK_KEY, WRONG = 'yt-guardian-wrong-pins', PINLEVEL = 'yt-guardian-pin-level', PINFAILS = 'yt-guardian-pin-fails';
  // The PIN just lifted a profile hold: what is on screen was drawn under the stricter rules, and Shorts may
  // differ, so the app restarts when the menus close.
  var lifted = false;
  var ARROWS = { 37: 'LEFT', 38: 'UP', 39: 'RIGHT', 40: 'DOWN' };

  function settings() {
    var s = GT.loadSettings(window.localStorage, family);
    s.sendCounts = !(GT.countOff && GT.countOff(window.localStorage));
    return s;
  }
  function identity() { return GT.identity(window.localStorage.getItem(GT.identityKey)); }
  function unfiltered() { return GT.isUnfiltered(identity(), window.sessionStorage, Date.now()); }
  function parent() { return identity().type === 'CORE_ID'; }
  // The newer version the website named at the last check ('' = none, or checking is switched off).
  function newerVersion() {
    if (typeof GT_VERSION !== 'string' || !GT.updateAvailable || settings().updateCheck === false) return '';
    return GT.updateAvailable(window.localStorage, GT_VERSION.trim());
  }
  // The version, for the About screen and the main menu.
  var versionWait = '';
  function versionNow() {
    var mine = typeof GT_VERSION === 'string' ? GT_VERSION.trim() : '';
    return { mine: mine && mine + (typeof GT_VARIANT === 'string' ? ' ' + GT_VARIANT : ''), newer: newerVersion(), wait: versionWait,
      latest: settings().updateCheck !== false && !!GT.updateIsLatest && GT.updateIsLatest(window.localStorage, mine, Date.now()) };
  }
  // OK on the version: asks the website now.
  function lookForVersion() {
    if (versionWait || typeof GT_UPDATE !== 'string' || !window.fetch || !GT.updateCheck) return;
    if (settings().updateCheck === false) return toast('Switch on "Check for updates automatically" first.');
    var redraw = function () { if (level === 2 && menu === 'about') refresh('version'); };
    versionWait = 'Checking\u2026';
    redraw();
    GT.updateCheck(GT_UPDATE, { store: window.localStorage, fetch: window.fetch.bind(window), now: Date.now(), parse: GT.rawParse,
      force: true, part: onPhone() ? 'phone' : '' }).then(function (outcome) {
      versionWait = '';
      redraw();
      if (outcome === 'failed') toast('Could not look for a new version. Try again later.');
      else if (newerVersion()) toast('Ask whoever set up GuardianTube to update it to ' + newerVersion() + '.');
    });
  }
  // The PIN is kept as a salted hash where this TV can make one (purecrypto.js); a plain one is
  // replaced by its hash the first time it is entered correctly. A TV with no typed arrays keeps the plain form.
  function hasPin() { return settings().hasPin === true; }
  function pinRight(entry) {
    var s = settings();
    if (s.pinHash) return !!GT.pinCheck && GT.pinCheck(s.pinHash, entry);
    return GT.validPin(String(s.pin || '')) && entry === String(s.pin);
  }
  function storePin(next, entry) {
    var record = null;
    try {
      if (GT.pinRecord && GT.randomBytes) record = GT.pinRecord(entry, GT.hex(GT.randomBytes(bkCrypto(), 16, whoKey()).bytes));
    } catch (e) {
      record = null;
    }
    if (record) { next.pinHash = record; delete next.pin; } else { next.pin = entry; delete next.pinHash; }
    return next;
  }
  function whoKey() { var w = identity(); return w.type + ':' + (w.key || ''); }
  function minutesLeft() { return GT.unlockedFor(window.sessionStorage, whoKey(), Date.now()); }
  // A PIN given only to confirm one thing (see GT.unlock): good for finishing it, never for the menus.
  function taskOk() { return GT.taskAllowed(window.sessionStorage, whoKey(), Date.now()); }
  function endTask() { if (!minutesLeft() && taskOk()) GT.lock(window.sessionStorage); }
  function locked() { return Date.now() < Number(window.localStorage.getItem(LOCK)); }
  function lockText() { return 'Too many wrong PINs. Try again at ' + GT.clock(Number(window.localStorage.getItem(LOCK))) + '.'; }
  function ttConfig() {
    try { return GT.rawParse(window.localStorage.getItem('ytaf-configuration')) || {}; } catch (e) { return {}; }
  }
  function device() { return GT.loadDevice(window.localStorage); }
  function save(next) {
    GT.saveDevice(window.localStorage, next);
    window.guardianTube.rules = GT.loadRules(window.localStorage, family);
  }
  // Shorts as chosen here, not as TizenTube's settings have it: TizenTube writes all of them back from memory whenever one changes.
  function snapshot() { return { rules: window.guardianTube.rules, shorts: settings().shorts === true }; }
  function mustReload() { return !!base && GT.needsReload(base, snapshot()); }

  // Tell the community pool, but only if a parent switched sharing on and the block has a category.
  // subject = { id, name, video }. Call before the choice is removed from storage, so a withdrawal finds it.
  function share(subject, category, vote) {
    if (typeof GT_POOL !== 'string' || settings().share !== true) return;
    if (vote === 1 && !category) return GT.poolStatus(window.localStorage, 'Not shared: no category chosen');
    var reports = GT.reportsFor(device(), subject, category, vote);
    if (vote === 1 && !reports.length) return GT.poolStatus(window.localStorage, 'Not shared: channel has no ID');
    var queued = false;
    reports.forEach(function (r) {
      if (!GT.poolQueue(window.localStorage, r.channel, r.category, r.vote, r.video)) return;
      queued = true;
      if (r.vote === 1 && !r.channel && subject.name) {
        var d = device();
        (d.videoOnly = d.videoOnly || {})[GT.norm(subject.name)] = r.video;
        GT.saveDevice(window.localStorage, d);
      }
    });
    if (queued) (GT.poolFlushPaced || function () { return GT.poolFlush({ store: window.localStorage, switches: GT.poolSwitches(window.localStorage), fetch: window.fetch.bind(window), url: GT_POOL }); })();
  }

  // A list entry (an ID or a name) as a report's subject.
  function listed(value) {
    return /^UC[0-9A-Za-z_-]{22}$/.test(value) ? { id: value, name: window.guardianTube.names[value] || null }
      : { id: null, name: value };
  }

  // The video on the watch page: from the address, else the last player response seen there.
  function playingVideo() {
    var hit = /[?&]v=([0-9A-Za-z_-]{11})(&|$)/.exec(String(window.location.hash));
    return hit ? hit[1] : window.guardianTube.playing || null;
  }

  // A blocked channel's tiles already on screen are hidden in place, with no restart: YouTube keeps pages it has
  // drawn, so this also covers going back to one. Matches the channel name on a line of the tile.
  var TILES = 'ytlr-tile-renderer, ytlr-grid-video-renderer, ytlr-rich-item-renderer, ytlr-compact-video-renderer, ytlr-video-renderer';
  // Returns how many tiles are hidden on screen (of just channel `only` when given; 0 means nothing matched).
  // A tile is matched by a small element inside it whose whole text is the channel name (on the real TV the lines of
  // a tile are not separate lines of its text, so reading the tile's text as lines does not work). Hidden with
  // opacity, not display: a tile taken out of the layout lost the remote's highlight and froze the screen.
  function tileHasName(tile, names, want) {
    var parts = tile.querySelectorAll('*');
    for (var j = 0; j < parts.length; j++) {
      if (parts[j].children.length) continue;
      var line = GT.norm(parts[j].textContent);
      if (line && names.indexOf(line) !== -1) return want && line !== want ? 'other' : 'yes';
    }
    return '';
  }
  // A blocked tile keeps its place (taking it out froze the remote): its contents are made see-through and a
  // quiet label is drawn where they were.
  function placeholderStyle() {
    var doc = window.document;
    if (doc.getElementById('guardiantube-style')) return;
    var style = doc.createElement('style');
    style.id = 'guardiantube-style';
    style.textContent = '[data-ytg-hidden="1"] > * { opacity: 0 !important; }' +
      '[data-ytg-hidden="1"]::after { content: "Blocked by GuardianTube"; position: absolute; left: 0; top: 0;' +
      ' width: 100%; text-align: center; padding-top: 4em; color: rgba(255,255,255,0.45); font-size: 1.2rem; }';
    (doc.head || doc.documentElement).appendChild(style);
  }
  function hideBlocked(only) {
    var names = window.guardianTube.rules.blockNames || [];
    if (unfiltered()) return 0;
    var tiles = window.document.querySelectorAll(TILES), hidden = 0, want = only ? GT.norm(only) : '';
    for (var i = 0; i < tiles.length; i++) {
      var found = tileHasName(tiles[i], names, want);
      if (!found) {
        // YouTube reuses tiles as the rows scroll: one that now shows another channel must come back.
        if (!want && tiles[i].getAttribute('data-ytg-hidden') === '1') {
          tiles[i].removeAttribute('data-ytg-hidden');
          tiles[i].style.pointerEvents = '';
        }
        continue;
      }
      placeholderStyle();
      tiles[i].setAttribute('data-ytg-hidden', '1');
      tiles[i].style.pointerEvents = 'none';
      if (found === 'yes') hidden++;
    }
    return hidden;
  }

  // The highlight can be left on the tile that was just hidden: nudge it on to the next one, as a press of Right.
  var KEYS = { 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' };
  function nudgeFocus(code) {
    var target = window.document.activeElement || window.document.body, event;
    code = code || 39;
    try {
      ['keydown', 'keyup'].forEach(function (type) {
        event = new window.KeyboardEvent(type, { key: KEYS[code], bubbles: true, cancelable: true });
        Object.defineProperty(event, 'keyCode', { get: function () { return code; } });
        Object.defineProperty(event, 'which', { get: function () { return code; } });
        target.dispatchEvent(event);
      });
    } catch (e) { /* no synthetic keys here: the next real press moves on */ }
  }

  // Blocking while its video is playing: silence and stop every video at once, then restart the app on the home
  // page. (Going Back did not stop playback on the TV, and restarting on the watch address replayed the video.)
  // `sure` = the block was made from the player's own button, so a video is playing whatever the address says.
  function leaveWatch(sure, said) {
    if (!sure && String(window.location.hash).indexOf('/watch') === -1) return false;
    var videos = window.document.querySelectorAll('video');
    for (var i = 0; i < videos.length; i++) {
      try { videos[i].muted = true; videos[i].pause(); } catch (e) { /* the restart stops it anyway */ }
    }
    window.setTimeout(function () {
      window.location.hash = '#/';
      reload(said);
    }, 600);
    return true;
  }

  // A hidden tile can still be reached by the remote and played: move the highlight on past it, and refuse OK on it.
  var lastArrow = 39, skips = 0;
  function inHidden() {
    var el = window.document.activeElement;
    while (el && el !== window.document.body) {
      if (el.getAttribute && el.getAttribute('data-ytg-hidden') === '1') return true;
      el = el.parentElement;
    }
    return false;
  }
  window.document.addEventListener('keydown', function (e) {
    var code = e.keyCode || e.which;
    if (KEYS[code]) { lastArrow = code; skips = 0; return; }
    if (code === 13 && inHidden()) {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }
  }, true);
  window.document.addEventListener('keyup', function (e) {
    if (!KEYS[e.keyCode || e.which]) return;
    window.setTimeout(function () {
      if (!inHidden() || skips >= 4) return;
      skips++;
      // Past it in the direction being moved; at the end of a row, back the other way.
      nudgeFocus(skips > 2 ? ({ 37: 39, 39: 37, 38: 40, 40: 38 })[lastArrow] : lastArrow);
    }, 150);
  }, true);

  // ---- Diagnostic: when no tile of a just-blocked channel can be matched, record what the page looks like, try the
  // outermost small tile-like parent of the channel name, and keep the notes for Settings, Block diagnostic. ----
  var DIAG = 'yt-guardian-diag';
  function short(text, n) { text = String(text).replace(/\s+/g, ' '); return text.length > n ? text.slice(0, n - 1) + '…' : text; }
  function describe(el) {
    var cls = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || '')
      .split(/\s+/).filter(Boolean).slice(0, 2).join('.');
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '') + ' · ' + String(el.textContent || '').length + ' chars';
  }
  function diagnose(name) {
    var notes = ['Channel: ' + short(name, 40)], want = GT.norm(name), doc = window.document;
    var all = doc.body ? doc.body.getElementsByTagName('*') : [], leaf = null, tags = {};
    for (var i = 0; i < all.length; i++) {
      var tag = all[i].tagName.toLowerCase();
      if (tag.indexOf('ytlr-') === 0) tags[tag] = (tags[tag] || 0) + 1;
      if (!leaf && all[i].children.length === 0 && GT.norm(all[i].textContent) === want) leaf = all[i];
    }
    var counts = Object.keys(tags).sort(function (a, b) { return tags[b] - tags[a]; }).slice(0, 8);
    var viaSelector = doc.querySelectorAll(TILES).length;
    notes.push('Tiles by selector: ' + viaSelector);
    notes.push('Name element: ' + (leaf ? 'found' : 'NOT found'));
    var hit = null;
    for (var up = leaf, depth = 0; up && depth < 9 && up !== doc.body; up = up.parentElement, depth++) {
      notes.push(depth + ' ' + short(describe(up), 56));
      var t = up.tagName.toLowerCase();
      if (depth > 0 && t.indexOf('ytlr-') === 0 && /renderer$/.test(t) && String(up.textContent || '').length < 300) hit = up;
    }
    counts.forEach(function (t) { notes.push(t + ' x' + tags[t]); });
    // Hiding the parent we found left the remote with nothing to move on (the screen froze on the TV), so this
    // only records it; the caller restarts.
    var active = doc.activeElement;
    notes.push('Focus: ' + (active && active.tagName ? short(describe(active), 52) : 'none'));
    notes.push('Candidate: ' + (hit ? hit.tagName.toLowerCase() + ' (not hidden)' : 'none'));
    try { window.localStorage.setItem(DIAG, JSON.stringify(notes.slice(0, 30))); } catch (e) { /* storage full */ }
    return false;
  }

  function ready() {
    for (var key in window._yttv || {}) if (window._yttv[key] && window._yttv[key].instance && window._yttv[key].instance.resolveCommand) return true;
    return false;
  }
  function run(command) {
    for (var key in window._yttv || {}) {
      var instance = window._yttv[key] && window._yttv[key].instance;
      if (instance && instance.resolveCommand) return instance.resolveCommand(command);
    }
  }
  // The last panel has closed: restart only if the change needs it.
  function closed() {
    if (lifted) {
      lifted = false;
      try { syncShorts(); } catch (e) { /* set on the restart */ }
      window.setTimeout(function () { reload('Now using this profile\'s rules.'); }, 350);
    } else if (mustReload()) window.setTimeout(function () { reload(); }, 350);
    base = null;
    endTask();
  }
  function back() {
    if (level > 0 && --level === 0) closed();
    run({ signalAction: { signal: 'POPUP_BACK' } });
  }
  function toast(text) { run(GT.toast('GuardianTube', text)); }
  function later(fn) { window.setTimeout(fn, 400); }
  function reload(text) {
    if (text) window.localStorage.setItem(NOTICE, text);
    // The PIN given, or a pause set, in this sitting goes on after the page restarts.
    GT.markRestart(window.localStorage, window.sessionStorage, Date.now());
    window.location.reload();
  }

  // ---- The PIN pad: our own number pad (GT.pinPad... in backup.js), drawn over an empty panel of YouTube's so that Back
  // closes it like any other menu. Arrows only move; the fourth digit finishes. ----
  function drawPad(note) {
    pad.lastNote = note || null;
    var hint = note || pad.hint || (pad.kind === 'enter' ? 'Enter your GuardianTube PIN'
      : pad.kind === 'choose' ? (pad.first_run ? 'First step. ' : '') + 'Choose a PIN: ' + GT.PIN_RULE + '.'
      : 'Enter the same PIN again');
    padUntil = Date.now() + 2 * 60 * 1000;
    removeKeypad();
    keypadNode = GT.keypadDraw(window.document, GT.pinPadView(pad.keys), pad.title || 'GuardianTube PIN', hint, window.innerWidth / 100);
    window.document.body.appendChild(keypadNode);
  }
  function dropPad() {
    if (pad) removeKeypad();
    pad = null;
    padUntil = 0;
  }
  // YouTube loses a "close" that comes while its panel is still opening (a quick Back, a slow machine): the empty panel
  // under the pad stayed behind. Closed as soon as it is the only thing open.
  function sweepPad() {
    if (pad || keys) { alone = 0; return; }
    var rows = [].filter.call(window.document.querySelectorAll('ytlr-menu-item'), function (row) { return row.getBoundingClientRect().width > 1; });
    // Seen twice running: one that is just closing is left to close.
    alone = rows.length === 1 && String(rows[0].textContent).trim() === PAD_ROW ? alone + 1 : 0;
    if (alone < 2) return;
    alone = 0;
    run({ signalAction: { signal: 'POPUP_BACK' } });
  }
  // Left alone, or the app went away: closed as Back would.
  function cancelPad() {
    var door = pad && pad.parent;
    if (door) sentAt = Date.now();
    dropPad();
    back();
    if (door) later(whosWatching);
  }

  // grant = what a right PIN opens: 'door' (the menus, for "Stay unlocked for"), 'task' (one thing only) or
  // 'none' (a second check inside the menus: pausing, changing the PIN, showing the backup code).
  function ask(kind, then, grant, hint) {
    if (locked()) return toast(lockText());
    pad = { kind: kind, keys: GT.pinPadNew(), first: '', then: then, grant: grant || 'door', hint: hint || '',
      first_run: kind === 'choose' && settings().fresh === true };
    level++;
    run(GT.popup('GuardianTube PIN', '', [{ title: PAD_ROW, command: {} }], 0, false, 'guardiantube-pin'));
    drawPad(null);
  }

  // Runs `then` once the parent's PIN has been given (or the menus are still open). door = this is the
  // way in to the settings: only that starts "Stay unlocked for". Anything else (a block from a video's hold-OK
  // menu) gets a PIN that is good for that one thing.
  // block = it only blocks something: one PIN is then good for more of them (GT.blocksOpen).
  function guarded(then, door, block) {
    if (!hasPin()) {
      // Only an adult's YouTube profile can choose the PIN: say how to get there.
      if (!parent()) return run(GT.toast('No PIN yet', GT.NO_PIN_TEXT));
      return ask('choose', then, 'door');
    }
    if (minutesLeft()) return then();
    if (door) return ask('enter', then, 'door');
    var once = function () {
      then();
      if (level === 0) endTask(); // it opened nothing: the one thing is done
    };
    var now = Date.now();
    if (block && GT.blocksOpen(window.sessionStorage, whoKey(), now)) {
      GT.unlock(window.sessionStorage, whoKey(), now, 0, true);
      return once();
    }
    ask('enter', function () {
      if (block) window.sessionStorage.setItem(GT.BLOCKS_KEY, JSON.stringify({ who: whoKey(), until: Date.now() + (Number(settings().unlockMinutes) || 10) * 60 * 1000 }));
      once();
    }, 'task');
  }

  // In open menus, for what needs the PIN again: not when it was only just given on a parent's profile. On a child's, the remote
  // may be the child's by now.
  function again(then, hint) {
    if (parent() && GT.pinFresh(window.sessionStorage, whoKey(), Date.now())) return later(then);
    ask('enter', function () {
      // This PIN counts as just given too.
      if (minutesLeft()) GT.unlock(window.sessionStorage, whoKey(), Date.now(), settings().unlockMinutes);
      then();
    }, 'none', hint);
  }

  // TizenTube's own settings (menu.js, and the red button below). again = a menu of its that is open is drawn anew.
  function tizenTubeOpen() { return hasPin() ? minutesLeft() > 0 : parent(); }
  function tizenTube(then, again) {
    if (tizenTubeOpen()) return then();
    // Never over a number pad of ours: Back there leads somewhere else (parentDoor).
    if (pad || keys) return;
    // Left open until the menus locked: closed, not drawn again.
    if (again) return run({ signalAction: { signal: 'POPUP_BACK' } });
    guarded(function () {
      // That PIN ended a hold on stricter rules: the app starts again first.
      if (lifted) return closed();
      then();
    }, true);
  }

  // Something outside the settings that is for the parent: with a PIN set, that first. The phone version's sign-in asks here.
  window.guardianTube.adult = function (then, hint) {
    if (!hasPin() || minutesLeft()) return then();
    ask('enter', then, 'none', hint);
  };

  // The guided set-up (setup.js, and the phone version's own) asks for the first PIN here. False: there is one, or this is no parent's profile.
  window.guardianTube.choosePin = function () {
    if (hasPin() || !parent()) return false;
    ask('choose', null, 'door', 'Choose a PIN: ' + GT.PIN_RULE + '.');
    // The phone version shows its steps itself.
    if (pad && !onPhone()) { pad.title = 'First-time set-up, step 2 of 3'; drawPad(); }
    return true;
  };

  // ---- "PIN to open a parent's profile" (off until a parent turns it on) ----
  // Asked when such a profile is there, not when it is picked: YouTube has several ways to change the profile. Good until a
  // child's profile is used, the TV goes to sleep or the app is closed.
  var OPENED = 'yt-guardian-parent-open', doorAt = 0, sentAt = 0, pickedAt = 0, born = Date.now();
  // The page restarted itself after that PIN, on a TV that does not keep sessionStorage over it.
  try { if (window.guardianTube.rules.parentOpen) window.sessionStorage.setItem(OPENED, '1'); } catch (e) { /* asked again */ }
  function onScreen(name) {
    var at = window.document.querySelector(name);
    return !!at && at.getBoundingClientRect().width > 1;
  }
  // YouTube's "Who's watching".
  function whosWatching() {
    sentAt = Date.now();
    run({ signalAction: { signal: 'CONFIRM_ACCOUNT_STATUS' } });
  }
  // "Nothing blocked" waits for a PIN of its own: one given before the TV was away is not enough, nor are menus it left open.
  function shutNow() {
    var store = window.sessionStorage;
    GT.pinUsed(store, whoKey());
    if (!parent() || settings().parentFree !== true || settings().parentOpen || GT.liftedNow === identity().key) return false;
    GT.lock(store);
    store.removeItem(GT.BLOCKS_KEY);
    return true;
  }
  try { shutNow(); } catch (e) { /* again in a moment */ }
  function parentDoor() {
    var shut = shutNow();
    // The phone and tablet version has a screen of its own for this.
    if (window.GuardianTubeTouch) return;
    var store = window.sessionStorage;
    if (GT.isChild(identity().type)) {
      store.removeItem(OPENED);
      doorAt = 0;
      // The profile changed late, under the pad.
      if (pad && pad.parent) { dropPad(); back(); }
      // "Stay unlocked for", given to the parent's profile, would open it again.
      if ((settings().parentPin === true || settings().parentFree === true) && !minutesLeft() && !taskOk()) GT.lock(store);
      return;
    }
    var now = settings();
    if ((!shut && store.getItem(OPENED) === '1') || now.parentPin !== true || !hasPin()) { doorAt = 0; return; }
    if (!shut && minutesLeft()) return store.setItem(OPENED, '1');
    if (pad || keys || level > 0) { doorAt = 0; return; }
    if (onScreen('ytlr-account-selector') || onScreen('ytlr-url-sign-in-renderer')) { doorAt = sentAt = 0; pickedAt = Date.now(); return; }
    // YouTube is still starting, "Who's watching" is on its way, or the profile changes a moment after it was picked.
    var watch = String(window.location.hash).indexOf('/watch') !== -1;
    if (!ready() || (!watch && !window.document.querySelector('ytlr-guide-response') && Date.now() - born < 10000)) return;
    [].forEach.call(window.document.querySelectorAll('video'), function (film) { try { film.pause(); } catch (e) { /* not playing */ } });
    if (sentAt && Date.now() - sentAt < 5000) return;
    if (!doorAt) doorAt = Date.now();
    if (Date.now() - doorAt < (watch && Date.now() - pickedAt > 10000 ? 0 : 2000)) return;
    doorAt = sentAt = 0;
    if (locked()) { toast(lockText()); return whosWatching(); }
    ask('enter', null, 'none', 'Enter your PIN to open this profile. Back: Who\'s watching');
    pad.parent = true;
  }

  function finishPad() {
    var done = pad.then, grant = pad.grant, door = pad.parent, didLift = pad.lifted === true;
    // No menus behind this one: with new rules, the restart follows at once.
    if (door) { window.sessionStorage.setItem(OPENED, '1'); lifted = didLift; }
    dropPad();
    back();
    // Only now: the pad closing is not the menus closing.
    if (didLift && !door) lifted = true;
    // After back(): closing the last panel ends a task grant.
    // The PIN that opened a parent's profile opens its menus too. Not a guest's: a child may be the guest.
    if (grant === 'door' || (door && parent())) GT.unlock(window.sessionStorage, whoKey(), Date.now(), settings().unlockMinutes);
    else if (grant === 'task' && !minutesLeft()) GT.unlock(window.sessionStorage, whoKey(), Date.now(), 0, true);
    if (done) later(done);
  }

  function wrongPin() {
    var store = window.localStorage;
    var state = GT.pinWrong({ wrong: store.getItem(WRONG), level: store.getItem(PINLEVEL) }, Date.now());
    store.setItem(WRONG, String(state.wrong));
    store.setItem(PINLEVEL, String(state.level));
    store.setItem(PINFAILS, String(Math.min((Number(store.getItem(PINFAILS)) || 0) + 1, 9999)));
    if (!state.until) return drawPad('Wrong PIN. ' + state.left + (state.left === 1 ? ' try left' : ' tries left'));
    store.setItem(LOCK, String(state.until));
    dropPad();
    back();
    later(function () { toast(lockText()); });
  }

  function submitPad() {
    if (!pad) return;
    var entry = pad.keys.entry;
    pad.keys.entry = '';
    // The highlight must not stay on the last digit given.
    pad.keys.row = pad.keys.col = 1;
    if (pad.kind === 'enter') {
      if (locked()) { dropPad(); back(); return later(function () { toast(lockText()); }); }
      if (settings().pinHash && !GT.pinCheck) return drawPad('This TV cannot check the PIN');
      if (!pinRight(entry)) return wrongPin();
      window.localStorage.removeItem(WRONG);
      window.localStorage.removeItem(PINLEVEL);
      // Tell the parent, once, that PINs were tried while they were away.
      var tried = GT.wrongTriesText(window.localStorage.getItem(PINFAILS));
      window.localStorage.removeItem(PINFAILS);
      if (tried) window.setTimeout(function () { toast(tried); }, 1500);
      // The PIN at the settings door: a profile held on the rules of the one before now gets its own.
      if (pad.grant === 'door' || pad.parent) {
        try { if (GT.switchLift(window.localStorage, family, window.sessionStorage)) pad.lifted = true; } catch (e) { /* the stricter rules stay */ }
        if (pad.lifted) { window.guardianTube.rules = GT.loadRules(window.localStorage, family); heldNotice(); }
      }
      var had = device();
      // A plain PIN becomes its hash; a new or reset install gets its set-up guide.
      var change = false;
      if (GT.validPin(String(had.pin || '')) && !had.pinHash && GT.pinRecord) { storePin(had, entry); change = true; }
      if (pad.grant === 'door' && settings().fresh === true) { had.guide = true; change = true; }
      if (change) { try { GT.saveDevice(window.localStorage, had); } catch (e) { /* stays plain, tried again next time */ } }
      return finishPad();
    }
    if (pad.kind === 'choose') {
      var problem = GT.pinProblem(entry);
      if (problem) return drawPad(problem + '. ' + GT.PIN_RULE + '.');
      pad.first = entry;
      pad.kind = 'confirm';
      pad.hint = '';
      return drawPad(null);
    }
    if (entry !== pad.first) {
      pad.kind = 'choose';
      return drawPad('They did not match. Start again');
    }
    var next = device();
    if (settings().fresh === true) { next.guide = true; }
    GT.saveDevice(window.localStorage, storePin(next, entry));
    pad.grant = 'door';
    finishPad();
  }

  function press(button) {
    var result = GT.pinPadKey(pad.keys, button);
    pad.keys = result.state;
    if (result.submit) return submitPad();
    // What was said ("Wrong PIN") stays while the parent only moves about.
    drawPad(pad.keys.entry ? null : pad.lastNote);
  }

  // ---- Block / Unblock from a video's hold-OK menu ----
  function target(ours) {
    var names = window.guardianTube.names, last = window.guardianTube.last;
    var picked = ours && (ours.id || ours.name) ? ours : last;
    channel = picked ? { id: picked.id || null,
      name: names[picked.id] || (picked.name !== picked.id ? picked.name : null) || null } : null;
    if (channel) channel.video = ours && ours.player ? playingVideo() : (ours && ours.video) || null;
  }

  var fromPlayer = false;
  var wordsFromMenu = false;
  function blockOrUnblock(ours) {
    if (ours.word) {
      // "Block a word" in a video's hold-OK menu: for this profile (a parent on the Default: for everyone).
      return guarded(function () {
        wordScope.key = child();
        wordsFromMenu = true;
        openWordKeys();
      }, false, true);
    }
    fromPlayer = !!ours.player;
    target(ours);
    if (!channel) return toast('No channel here. Hold OK on a video.');
    var blocked = window.guardianTube.rules.parentOpen === true ? GT.blockedForAll(device(), family, channel) : GT.isBlocked(window.guardianTube.rules, channel.id, channel.name);
    guarded(function () {
      if (blocked) {
        if (!child() && !parent() && Object.keys(device().profiles || {}).length) return toast('Choose a profile first');
        if (!child()) return unblock(null);
        if (!GT.blockedForAll(device(), family, channel)) return unblock(child());
        level = 1;
        return run(GT.popup('Unblock ' + (channel.name || 'this channel'), 'It is blocked for all profiles', [
          { title: 'For this profile only', command: { unblock: 'this' } },
          { title: 'For all profiles', command: { unblock: 'all' } }], 0, false, 'guardiantube-unblock'));
      }
      level = 1;
      var rows = GT.CATEGORIES.map(function (c) { return { title: c[1], command: { cat: c[0] } }; });
      rows.push({ title: 'No category', command: { cat: '' } });
      run(GT.popup('Block ' + (channel.name || 'this channel'), 'Why? Pick a category', rows, 0, false, 'guardiantube-cat'));
    }, false, !blocked);
  }

  function unblock(key) {
    // Only a block for all profiles was ever shared.
    if (!key && GT.blockedForAll(device(), family, channel)) share(channel, '', 0);
    save(GT.applyAction(device(), 'unblock', channel, Date.now(), settings(), '', key));
    hideBlocked(); // takes the label off its tiles
    toast('Unblocked ' + (channel.name || 'the channel') + '. Its other videos come back as pages load');
  }
  // Block the picked channel, on profile `key` only or (null) for all. Only a block for all is shared.
  function block(category, key) {
    save(GT.applyAction(device(), 'block', channel, Date.now(), settings(), category, key));
    if (!key) share(channel, category, 1);
    back();
    var said = 'Blocked ' + (channel.name || 'the channel') + (key ? ' for this profile' : '');
    // Nothing is hidden on this profile: it stays on screen here.
    if (window.guardianTube.rules.parentOpen) return later(function () { toast(said + ' for children and guests'); });
    if (leaveWatch(fromPlayer, said)) return;
    // On a page of videos: hide the channel's tiles in place. If none could be matched on screen, the blocked
    // video would still show and play, so restart the app instead, which always removes it.
    if (!channel.name || !hideBlocked(channel.name) && !diagnose(channel.name || '')) return later(function () { reload(said); });
    window.setTimeout(nudgeFocus, 700);
    return later(function () { toast(said); });
  }

  // ---- Settings ----
  var menu = 'main';
  function drawMenu(name, id, update) {
    var s = settings();
    s.defaults = GT.viewing(device(), family, null);
    s.own = child() ? GT.viewing(device(), family, child()) : null;
    s.defaultWords = GT.wordsOf(device(), null, family);
    s.ownWords = child() ? GT.wordsOf(device(), child(), family) : null;
    s.hasPin = hasPin();
    s.unlocked = minutesLeft() > 0;
    s.unlockedUntil = GT.unlockedUntil(window.sessionStorage, whoKey(), Date.now());
    s.guide = device().guide === true;
    s.faults = GT.faults(window.localStorage);
    s.version = versionNow();
    s.listState = GT.listState(window.localStorage, Date.now());
    s.poolOn = typeof GT_POOL === 'string';
    s.shareNote = s.poolOn && s.share === true ? GT.poolBlockNote(window.localStorage) : '';
    s.list = GT.listInfo(window.localStorage);
    var kept = bkState();
    s.backup = { supported: bkSupported(), create: bkCan() === 'all', wait: bkWait, on: !!kept.code, auto: kept.auto !== false, note: kept.note || '' };
    if (GT.shortsMenu) {
      s.shortsLocked = !!child() && GT.shortsMenu.locked(window.localStorage, child());
    }
    var rows = GT.settingsRows(s, identity(), parent(), Date.now(), name);
    var at = 0;
    rows.forEach(function (r, i) { if (r.id === id) at = i; });
    // The main menu opens on its first setting, not on a notice above it, so a repeated OK cannot clear or end something.
    if (!id && name === 'main') rows.forEach(function (r, i) { if (r.id === 'menu-shared') at = i; });
    var drawn = rows.map(function (r) {
      return { title: r.title, subtitle: r.subtitle, icon: r.icon, secondary: r.box ? BOX[r.box] : null,
        command: { act: r.id, from: name } };
    });
    if (name === 'about') {
      var lines = GT.aboutItems(typeof GT_ANDROID_ORIGINS === 'object');
      drawn = drawn.slice(0, 1).concat(lines, drawn.slice(1));
      if (at) at += lines.length;
    }
    menu = name;
    level = name === 'main' ? 1 : 2;
    var note = name === 'shared' ? 'Blocks shared between users. Only a reviewer\'s approval publishes.'
      : name === 'default' ? 'For adults, guests and any child without their own age preset.'
      : name === 'own' ? 'Changes here are for this child\'s profile only, except Pause all blocks.'
      : name === 'backup' ? 'A code only you have locks the copy. The PIN is never included.'
      : name === 'about' ? 'Parental Controls for YouTube' : '';
    run(GT.popup(GT.MENUS[name], note, drawn, at, update, 'guardiantube-menu-' + name));
  }
  var lastSub = null;
  function showSettings() {
    base = snapshot();
    drawMenu('main', null, false);
  }
  function refresh(id) { drawMenu(menu, id, true); }

  // The end of the first set-up, on the TV and on the phone: nothing is left to "finish" in the settings. choose = straight to
  // what the profile in use may watch, with the age preset first.
  window.guardianTube.setupDone = function (choose) {
    var d = device();
    if (d.guide) { delete d.guide; save(d); }
    if (choose) guarded(function () { showSettings(); later(function () { drawMenu(child() ? 'own' : 'default', null, false); }); }, true);
  };

  function setShorts(on) {
    var config = ttConfig();
    if ((config.enableShorts !== false) === on) return;
    config.enableShorts = on;
    window.localStorage.setItem('ytaf-configuration', JSON.stringify(config));
  }
  // The child profile in use, or null (an adult, or nobody who can be told apart).
  function child() { return GT.childKey(identity()); }
  // What the open menu edits: this profile's rules, or (null) the Default's.
  function editing() { return menu === 'own' ? child() : null; }
  function viewingNow() { return GT.viewing(device(), family, editing()); }
  // Shorts follows whatever the profile in use now has.
  function syncShorts() { setShorts(settings().shorts === true); }
  function saveViewing(changes) {
    if (menu === 'own' && !child()) {
      toast('Choose a child profile first');
      return false;
    }
    save(GT.saveViewing(device(), family, editing(), changes));
    syncShorts();
    return true;
  }
  function forWhom() { return menu === 'own' ? 'For this profile only.' : 'For the Default profile.'; }
  var WHOSE = { all: 'All profiles', this: 'This profile only', one: 'One child profile only' };
  function showList(kind, focusValue, update) {
    var all = GT.blockEntries(device(), family, child(), window.guardianTube.names).slice(0, 300);
    if (focusValue) all.forEach(function (e, i) { if (e.value === focusValue) pageOf.block = Math.floor(i / 5); });
    var p = paged(all, 'block', 5), entries = p.items, at = 0;
    entries.forEach(function (e, i) { if (focusValue && e.value === focusValue) at = i + p.rows.length; });
    var rows = entries.map(function (e) {
      var why = GT.categoryLabel(e.category);
      return { title: e.label, subtitle: WHOSE[e.scope] + (why ? ' · ' + why : ''),
        command: e.removable ? { item: kind, value: e.value, label: e.label, profile: e.profile } : {},
        secondary: e.removable ? 'CHEVRON_RIGHT' : undefined };
    });
    if (!rows.length) rows.push({ title: 'Nothing here yet', command: {} });
    rows = p.rows.concat(rows);
    rows = pageEnd({ rows: rows, page: p.page, pages: p.pages, name: 'block', size: p.size });
    level = 3;
    run(GT.popup('Blocked channels', '', rows, at, !!update, 'guardiantube-list'));
  }

  // profile = whose own entry this is, null for one that is for all profiles.
  function showItem(kind, value, label, update, profile) {
    var tags = settings().tags || {};
    var rows = [];
    if (kind === 'block') {
      GT.CATEGORIES.forEach(function (c) {
        rows.push({ title: c[1], secondary: tags[value] === c[0] ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK',
          command: { tag: c[0], value: value, label: label, profile: profile } });
      });
    }
    if (!profile && child()) {
      rows.push({ title: 'Unblock for this profile only', icon: 'EYE_OFF', command: { allowHere: value } });
      rows.push({ title: 'Unblock for all profiles', icon: 'EYE_OFF', command: { remove: kind, value: value } });
    } else rows.push({ title: 'Unblock', icon: 'EYE_OFF', command: { remove: kind, value: value, profile: profile } });
    level = 4;
    var at = rows.length - 1;
    if (update) GT.CATEGORIES.forEach(function (c, i) { if (c[0] === update) at = i; });
    run(GT.popup(label, '', rows, update ? at : 0, !!update, 'guardiantube-item'));
  }

  function showCategories(at) {
    var on = viewingNow().categories, counts = GT.listCounts(window.localStorage);
    var rows = GT.CATEGORIES.map(function (c) {
      var enabled = !Array.isArray(on) || on.indexOf(c[0]) !== -1;
      var n = counts.byCategory[c[0]] || 0;
      return { title: c[1], subtitle: n + ' on the shared list', secondary: enabled ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK', command: { cat2: c[0] } };
    });
    level = 3;
    run(GT.popup('Categories to block', forWhom() + ' Hides channels and videos the shared list has under a category. Not a rating of every video.',
      rows, at || 0, at !== undefined, 'guardiantube-categories'));
  }

  // ---- Blocked words: for the Default, or for this profile only (the same menu as the viewing rules). ----
  var wordScope = { key: null };
  function wordsKey() { return wordScope.key; }
  // Long lists come a few at a time: the remote would otherwise scroll through them for ages.
  var pageOf = { words: 0, block: 0 };
  // Every page has the same shape (Previous row first, then the items, then Next), so the highlight, which YouTube
  // keeps at the same place when a list is replaced, stays on Next each time it is pressed.
  function paged(all, name, size) {
    var pages = Math.max(1, Math.ceil(all.length / size));
    pageOf[name] = Math.max(0, Math.min(pageOf[name], pages - 1));
    var from = pageOf[name] * size, rows = [];
    rows.push(pageOf[name] > 0
      ? { title: 'Previous page', icon: 'CHEVRON_LEFT', subtitle: 'Showing page ' + (pageOf[name] + 1) + ' of ' + pages, command: { pg: name, to: pageOf[name] - 1, dir: 'prev' } }
      // The first page keeps the row (the list keeps its shape, so the highlight does not jump) but not the dead name.
      : { title: 'Page 1 of ' + pages, command: {} });
    return { rows: rows, items: all.slice(from, from + size), pages: pages, page: pageOf[name], name: name, size: size };
  }
  function pageEnd(p) {
    if (p.page < p.pages - 1) p.rows.push({ title: 'Next page', subtitle: 'Showing page ' + (p.page + 1) + ' of ' + p.pages, icon: 'CHEVRON_RIGHT',
      command: { pg: p.name, to: p.page + 1, dir: 'next' } });
    else if (p.pages > 1) {
      // The last page keeps the shape of the others, so the highlight lands on its last row, not nowhere.
      while (p.rows.length < p.size + 1) p.rows.push({ title: '\u00a0', command: {} });
      p.rows.push({ title: 'Last page', subtitle: 'Showing page ' + (p.page + 1) + ' of ' + p.pages, icon: 'CHEVRON_RIGHT', command: {} });
    }
    return p.rows;
  }
  // A parent can manage the words of the Default or of any child profile that is saved on this TV. YouTube's
  // account names are not known here, so the profiles are numbered.
  function profileKeys() { return Object.keys(device().profiles || {}).sort(); }
  // What the last look at the Who's watching list found, so a name that did not appear can be understood.
  function probeText() {
    try {
      var p = GT.rawParse(window.localStorage.getItem('yt-guardian-name-probe'));
      return p ? p.listed + ' listed, ' + p.matched + ' matched' : 'Open Who\'s watching once to read names';
    } catch (e) {
      return '';
    }
  }
  // A parent can name a profile; until then it is numbered, with its age preset to help tell them apart.
  function scopeLabel(key) {
    if (!key) return 'Default profile';
    var name = (device().names || {})[key] || (device().autoNames || {})[key];
    if (name) return name;
    var band = GT.ageBand(GT.viewing(device(), family, key).ageBand);
    return 'Child profile ' + (profileKeys().indexOf(key) + 1) + (band ? ' (' + band.title + ')' : '') + (key === child() ? ' (this one)' : '');
  }
  function showWords(at, update) {
    var words = GT.wordsOf(device(), wordsKey(), family);
    var rows = [];
    if (child()) {
      // A child's own profile: how many words are blocked, and a way to add one. Never the words themselves.
      var total = GT.cleanWords(GT.wordsOf(device(), null, family).concat(words)).length;
      rows.push({ title: 'Add a word or phrase', icon: 'ADD', command: { word: 'add' } });
      // The menus are open (the PIN was given), so the parent may see and remove this profile's words.
      rows.push({ title: 'Review and remove words', icon: 'EYE_OFF', subtitle: 'Blocking ' + total + (total === 1 ? ' word' : ' words'),
        command: { word: 'review' }, secondary: 'CHEVRON_RIGHT' });
    } else {
      if (profileKeys().length) rows.push({ title: 'Words for: ' + scopeLabel(wordsKey()), icon: 'SUBSCRIPTIONS',
        subtitle: 'Select to choose another profile', command: { word: 'scope' } });
      rows.push({ title: 'Add a word or phrase', icon: 'ADD', command: { word: 'add' } });
      rows.push({ title: 'Review and remove words', icon: 'EYE_OFF', subtitle: words.length + (words.length === 1 ? ' word' : ' words'),
        command: { word: 'review' }, secondary: 'CHEVRON_RIGHT' });
      var typed = wordsKey() && (device().names || {})[wordsKey()], auto = wordsKey() && (device().autoNames || {})[wordsKey()];
      if (wordsKey()) rows.push({ title: 'Name this profile', icon: 'EDIT',
        subtitle: typed || (auto ? auto + ' (from Who\'s watching)' : 'Not named yet'), command: { word: 'name' } });
      if (typed) rows.push({ title: 'Use the automatic name', icon: 'REFRESH',
        subtitle: auto ? 'Back to ' + auto : 'Open Who\'s watching to pick up the name', command: { word: 'unname' } });
      // The counts of the last look at Who's watching, only while there is no automatic name to show for it.
      if (wordsKey() && !auto) rows.push({ title: 'Who\'s watching check', icon: 'INFO', subtitle: probeText(), command: {} });
      if (menu === 'own') {
        var inherited = GT.wordsOf(device(), null, family);
        if (inherited.length) rows.push({ title: 'Also blocked by the Default profile', subtitle: inherited.join(', '), command: {} });
      }
    }
    level = 3;
    run(GT.popup('Blocked words', 'For ' + (wordsKey() ? (child() ? 'this profile only' : scopeLabel(wordsKey())) : 'the Default profile') + '.' +
      ' A video whose title or tags hold one of these whole words is hidden or refused. The words themselves are never shared.',
      rows, at || 0, !!update, 'guardiantube-words'));
  }
  // The words themselves, a few at a time, each one to remove.
  function showWordList(update) {
    var p = paged(GT.wordsOf(device(), wordsKey(), family), 'words', 4);
    p.items.forEach(function (w) {
      p.rows.push({ title: w, subtitle: 'Select to remove', command: { word: 'ask', value: w }, secondary: 'CHEVRON_RIGHT' });
    });
    var rows = pageEnd(p);
    if (rows.length === 1) rows.push({ title: 'No words yet', command: {} });
    level = 4;
    run(GT.popup('Blocked words', 'Select a word to remove it.', rows, 0, !!update, 'guardiantube-wordlist'));
  }
  // -> how many of the list are now blocked that were not before.
  function addWords(list) {
    var now = GT.wordsOf(device(), wordsKey(), family);
    var next = GT.cleanWords(now.concat(list));
    save(GT.setWords(device(), wordsKey(), next));
    return next.length - now.length;
  }

  function showTimes() {
    var now = Number(settings().unlockMinutes) || 10;
    var rows = GT.TIMES.map(function (n) {
      return { title: GT.minutesText(n), secondary: n === now ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK', command: { minutes: n } };
    });
    level = 3;
    run(GT.popup('Stay unlocked for', 'How long the menus stay open after the PIN or your last choice.', rows, Math.max(0, GT.TIMES.indexOf(now)),
      false, 'guardiantube-times'));
  }

  function setParents(open) {
    if (!parent() || !hasPin()) return;
    var next = device();
    if (open) next.parentFree = true; else delete next.parentFree;
    save(next);
    // The PIN was just given: this profile is free from now on.
    if (open) { GT.switchLift(window.localStorage, family, window.sessionStorage); window.sessionStorage.setItem(OPENED, '1'); }
    window.guardianTube.rules = GT.loadRules(window.localStorage, family);
    syncShorts();
    back();
    later(function () {
      toast(open ? 'Nothing is blocked on parents\' profiles. They now always open with the PIN.' : 'Parents\' profiles follow the Default profile.');
      refresh('sub-parents');
    });
  }
  function showParents() {
    var free = device().parentFree === true;
    var row = function (title, note, on, id) {
      return { title: title, subtitle: note, secondary: on ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK', command: { parents: id } };
    };
    level = 3;
    run(GT.popup('Parents\' profiles', 'For every account that is not a child\'s. Children and guests keep their own rules.', [
      row('Same as Default', 'The rules of the Default profile', !free, 'default'),
      row('Nothing blocked', 'No filter, Shorts on. Always asks for the PIN', free, 'open')
    ], free ? 1 : 0, false, 'guardiantube-parents'));
  }

  function showAges() {
    var v = viewingNow(), child = menu === 'own';
    var unset = child ? !v.own : GT.ageText(v) === GT.ageText({});
    var row = function (title, note, on, id) {
      return { title: title, subtitle: note, secondary: on ? 'CHECK_BOX' : 'CHECK_BOX_OUTLINE_BLANK', command: { age: id } };
    };
    var rows = [row('No age preset', child ? 'Same as the Default profile' : 'Most restrictive: all categories, no Shorts', unset, 'none')]
      .concat(GT.AGE_BANDS.map(function (b) {
        var words = ', ' + (GT.STARTER_WORDS[b.id] || []).length + ' starter words';
        return row(b.title, b.note + words, !unset && b.id === v.ageBand, b.id);
      }));
    level = 3;
    run(GT.popup('Age preset', forWhom() + ' Sets shared-list categories, Shorts and starter words. Not a rating of every video.',
      rows, 0, false, 'guardiantube-age'));
  }

  // The shared list, checked while the parent watches; a change takes effect when the menus close.
  function checkNow(quiet) {
    var check = window.guardianTube.checkList;
    if (!check) return quiet || toast('No shared list in this build.');
    check(!quiet, function (outcome) {
      if (!quiet) toast(outcome === 'failed' ? 'Could not reach GuardianSupportBlock.'
        : outcome === 'held' ? 'The new shared list is much smaller. The current one is kept for 24 hours, then the new one is used.'
        : outcome === 'too-big' ? 'The shared list is too big for this TV\'s storage. The stored one stays in use.'
        : 'Shared list: ' + GT.listText(GT.listInfo(window.localStorage)));
      if (menu === 'shared' && level === 2 && (!quiet || outcome === 'updated' || outcome === 'held' || outcome === 'too-big')) refresh(quiet ? null : 'check');
    });
  }

  function act(id) {
    if (id.indexOf('bk-') === 0) return backupAct(id);
    if (id === 'menu-support') return later(function () {
      level = 2;
      run(GT.infoPopup('Support GuardianTube', 'Sponsoring is optional', GT.supportItems(), 'guardiantube-support'));
    });
    if (id.indexOf('menu-') === 0) return later(function () {
      drawMenu(id.slice(5), null, false);
      if (id === 'menu-shared') checkNow(true);
    });
    if (id === 'sub-block') return later(function () { pageOf.block = 0; showList('block'); });
    if (id === 'sub-timer') return later(function () { showTimes(); });
    if (id === 'sub-cats') return later(function () { showCategories(); });
    if (id === 'sub-age') return later(function () { showAges(); });
    if (id === 'sub-parents') return later(function () { showParents(); });
    if (id === 'sub-words') return later(function () { lastSub = id; pageOf.words = 0; wordScope.key = editing(); showWords(); });
    if (id === 'check') return checkNow(false);
    if (id === 'lock') {
      // Closes this menu and the main one under it.
      GT.lock(window.sessionStorage);
      window.sessionStorage.removeItem(GT.BLOCKS_KEY);
      back();
      return later(function () { back(); later(function () { toast('Locked'); }); });
    }
    // Changing the PIN asks for the old one first, even while the menus are open.
    if (id === 'setpin') {
      var choose = function () { ask('choose', function () { toast('PIN saved'); refresh('setpin'); }, 'none'); };
      if (!hasPin()) return choose();
      return ask('enter', choose, 'none', 'Enter your current PIN');
    }
    if (id === 'guide') return later(showGuide);
    if (id === 'version') return lookForVersion();
    if (id === 'homeicon') return window.GuardianTubeTouch.addIcon();
    if (id === 'faults') {
      GT.faultsClear(window.localStorage);
      return refresh(null);
    }
    var s = settings();
    var pausedNow = !!GT.loadRules(window.localStorage, family).paused;
    if (id === 'resume' || (id === 'pause' && pausedNow)) {
      save(GT.applyAction(device(), 'resume', null, Date.now(), s));
      toast('Pause ended. Blocks are on again.');
      return refresh(id === 'pause' ? id : null);
    }
    // Pausing lifts every block: the PIN again, even while the menus are open, then a question with the end time.
    if (id === 'pause') {
      return again(function () {
        pauseOk = Date.now() + 2 * 60 * 1000;
        pauseFor = 0;
        level = 3;
        run(GT.popup('Pause all blocks for', 'Nothing is blocked for anyone on this TV while it lasts. Switching profile, restarting the app or turning the TV off for more than 5 minutes ends it.',
          GT.PAUSES.map(function (m) { return { title: GT.pauseText(m), command: { pauselen: m } }; }), 0, false, 'guardiantube-pause-len'));
      }, 'Enter your PIN to pause all blocks, then press OK');
    }
    if (id === 'useshared') {
      var us = device();
      us.useShared = s.useShared === false;
      save(us);
    } else if (id === 'share') {
      var turning = s.share !== true;
      var d = device();
      d.share = turning;
      save(d);
      if (turning) toast('Sends the channel or video ID, its category and this install\'s random code. Nothing about you or your child.');
    } else if (id === 'shareWords') {
      var sw = device();
      sw.shareWords = s.shareWords !== true;
      save(sw);
      if (sw.shareWords) toast('Sends only the ID of a video a blocked word hid, so a reviewer can review it. No word, name or profile.');
    } else if (id === 'sendCounts') {
      if (!setCounts(s.sendCounts === false)) toast('That could not be saved. Nothing is shared.');
      else if (s.sendCounts === false) toast('Sends that this TV is in use, which features are on and a rough number of blocks. No ID, words or channels.');
    } else if (id === 'switchpin') {
      var sp = device();
      sp.switchPin = s.switchPin !== true;
      save(sp);
      toast(sp.switchPin ? 'On: a child who picks a less strict profile keeps the stricter rules until the PIN.' : 'Off');
    } else if (id === 'parentpin' && s.parentFree === true) {
      return toast('Stays on while parents\' profiles have nothing blocked. Change that in Content filters.');
    } else if (id === 'parentpin') {
      var pp = device();
      pp.parentPin = !parentPin(s);
      save(pp);
      toast(pp.parentPin ? 'On: a parent\'s profile, or watching as a guest, opens after the PIN. A child\'s profile opens without it.' : 'Off');
    } else if (id === 'startmsg') {
      var sm = device();
      sm.startMessage = s.startMessage === false;
      save(sm);
    } else if (id === 'updatecheck') {
      var uc = device();
      uc.updateCheck = s.updateCheck === false;
      save(uc);
    } else if (id === 'shorts') {
      var shortsOn = !viewingNow().shorts;
      saveViewing({ shorts: shortsOn });
      if (shortsOn && menu === 'default') toast('This also applies when a child picks a parent\'s profile.');
    } else if (id === 'parentonly') {
      return;
    }
    refresh(id);
  }

  function setCounts(on) {
    if (!GT.countAnswer || onPhone()) return;
    var kept = GT.countAnswer(window.localStorage, on);
    if (kept && on && window.guardianTube.countNow) window.guardianTube.countNow();
    return kept;
  }
  // Notes when a parent's profile first has the app open: the anonymous count begins a day later (count.js). Nothing is shown;
  // the About screen says that the TV is counted.
  function startCount() {
    try {
      if (typeof GT_POOL !== 'string' || onPhone() || !GT.countStart || !parent() || !ready()) return;
      GT.countStart(window.localStorage, Date.now());
    } catch (e) { /* noted another time; nothing is counted until then */ }
  }

  // ---- After a new or reset install: two short steps, until the parent says they are done. ----
  var pauseOk = 0, pauseFor = 0;
  GT.guideRows = function () {
    return [
      { title: '1. Choose an age preset', subtitle: 'What your child can watch', secondary: 'CHEVRON_RIGHT', command: { guide: 'default' } },
      { title: '2. Turn on or restore a backup', subtitle: 'Keeps your blocks safe', secondary: 'CHEVRON_RIGHT', command: { guide: 'backup' } },
      { title: 'Finished', subtitle: 'Hides these steps', command: { guide: 'done' } }];
  };
  function showGuide() {
    level = 2;
    run(GT.popup('Finish setting up', '', GT.guideRows(), 0, false, 'guardiantube-guide'));
  }
  // ---- "PIN to switch to a less strict profile": while the rules of the profile used before are still in force, a
  // label stays on screen saying so (drawn by us: a toast would be gone in seconds). ----
  var heldNode = null, heldShown = '';
  GT.heldText = function (name) {
    return 'Still using ' + (name ? name + '\'s' : 'the last profile\'s') + ' rules. Enter the PIN in GuardianTube Settings to use this profile\'s.';
  };
  function heldNotice() {
    var text = '';
    try {
      var now = settings(), held = now.heldAs, dev = device(), until = Number(now.pausedUntil), at = Date.now();
      // A pause in force comes first: nothing is being blocked at all.
      if (until > at && until - at <= GT.PAUSE_MS + 5 * 60 * 1000) text = 'Blocks paused until ' + GT.clock(until);
      else if (held) text = GT.heldText(held.key ? (dev.names || {})[held.key] || (dev.autoNames || {})[held.key] || '' : '');
    } catch (e) {
      text = '';
    }
    // Never over the player: its controls sit where the label would be.
    try { if (String(window.location.hash || '').indexOf('/watch') !== -1) text = ''; } catch (e3) { /* drawn */ }
    var drawn = !!(heldNode && heldNode.parentNode);
    if (text === heldShown && (drawn || !text)) return;
    try {
      if (drawn) heldNode.parentNode.removeChild(heldNode);
      heldNode = null;
      heldShown = '';
      if (!text || !window.document.body || !window.document.createElement) return;
      heldNode = window.document.createElement('div');
      heldNode.id = 'guardiantube-held';
      heldNode.textContent = text;
      heldNode.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483000;padding:0.6em 2em;text-align:center;' +
        'background:rgba(0,0,0,0.85);color:#fff;font-size:1.4rem;pointer-events:none;' + (GT.BRAND ? 'border-top:3px solid ' + GT.BRAND.accentLight + ';' : '');
      window.document.body.appendChild(heldNode);
      heldShown = text;
    } catch (e2) { /* no label on this TV: the start toast still says it */ }
  }

  // ---- Backup and restore (clients/tizen/backup.js has the code, lock and merge rules) ----
  // Kept on the TV: { code, auto, saved, hash, tried, retry, note }. The code stays here so it can be shown again
  // and the backup re-saved after a change; it is never part of what is backed up.
  var BACKUP = 'yt-guardian-backup', ENTRY = 'yt-guardian-restore-entry';
  var bkBusy = false, bkText = null, bkWait = '';
  // The restore keypad while it is open, and until when the remote's presses are ours.
  var keys = null, keysUntil = 0, keysBusy = false, keysFor = 'restore';
  function bkState() {
    try { return GT.rawParse(window.localStorage.getItem(BACKUP) || '{}') || {}; } catch (e) { return {}; }
  }
  function bkStore(state) {
    if (state) window.localStorage.setItem(BACKUP, JSON.stringify(state));
    else window.localStorage.removeItem(BACKUP);
  }
  // 'all', 'restore' (this TV has no safe random numbers: it can open a backup, not make one) or 'none'.
  function bkCrypto() { return window.crypto || window.msCrypto || null; }
  function bkCan() {
    try {
      return typeof GT_POOL === 'string' && GT.backupCan && GT.backupFetch(window) ? GT.backupCan(bkCrypto()) : 'none';
    } catch (e) {
      return 'none';
    }
  }
  function bkSupported() { return bkCan() !== 'none'; }
  function bkEnv() { return { fetch: GT.backupFetch(window), url: GT_POOL, crypto: bkCrypto() }; }
  function bkPayload() {
    var d = device();
    // The Default's Shorts, not those of whichever profile is in use.
    return JSON.stringify(GT.backupPayload(d, GT.viewing(d, family, null).shorts));
  }
  function onBackupMenu() { return level === 2 && menu === 'backup'; }

  // Saves the list under `code` and records how it went. done(outcome).
  function backupRun(code, done) {
    var text = bkPayload(), hash = GT.sha256(text);
    bkBusy = true;
    GT.backupSave(bkEnv(), code, GT.rawParse(text)).then(function (outcome) {
      var state = bkState(), now = Date.now();
      bkBusy = false;
      if (outcome === 'saved') {
        state.code = code;
        state.saved = now;
        state.hash = hash;
        state.note = GT.checkedText(now).replace('Checked', 'Saved');
        delete state.tried;
        delete state.retry;
        bkText = text;
        bkStore(state);
      } else if (state.code === code) {
        state.tried = hash;
        state.retry = now + GT.backupWait(outcome);
        state.note = GT.backupMessage(outcome, 'save');
        bkStore(state);
      }
      if (done) done(outcome);
    });
  }

  // Every so often: if backup is on and the list is not what was last saved, save it.
  var bkRefreshTry = 0;
  function backupTick() {
    var state = bkState();
    if (!state.code || state.auto === false || bkBusy || bkCan() !== 'all') return;
    // Unchanged for a month: saved again so the service keeps it (once a start and a day at most).
    if (GT.backupRefreshDue(state, Date.now(), bkRefreshTry)) {
      bkRefreshTry = Date.now();
      return backupRun(state.code, null);
    }
    var text = bkPayload();
    if (text === bkText) return;
    var hash = GT.sha256(text);
    if (hash === state.hash) { bkText = text; return; }
    if (GT.backupDue(state, hash, Date.now())) backupRun(state.code, null);
  }

  // The code, large, with what to do about it. first = backup has just been turned on.
  function showCode(first) {
    var code = bkState().code;
    if (!code) return;
    level = 3;
    // One group to a row, spaced out: the largest, clearest writing this list has.
    var rows = [0, 4, 8].map(function (at) {
      return { title: code.slice(at, at + 4).split('').join('\u2007\u2007'), command: { bk: 'stay' } };
    });
    rows.push({ title: first ? 'I have kept the code' : 'Done', command: { bk: 'done' } });
    run(GT.popup(first ? 'Backup is on. Keep this code' : 'Your backup code',
      'Write down all three groups in order, or take a photo. Only this code gets the block list back, and it cannot be recovered or reset if you lose it. Anyone who has it can restore the list. ', rows, 3, false, 'guardiantube-bk-code'));
  }

  var keypadNode = null;
  function removeKeypad() {
    if (keypadNode && keypadNode.parentNode) keypadNode.parentNode.removeChild(keypadNode);
    keypadNode = null;
  }
  // Typing is over, or the screen has gone: what was typed stays stored.
  function closeKeys() {
    wordsFromMenu = false;
    keys = null;
    removeKeypad();
  }
  var BAD_CODE = 'That code is not correct. Select the wrong character in the code and choose the right one, or use Delete.';
  function drawKeys(note) {
    var left = 12 - keys.entry.length;
    keysUntil = Date.now() + 3 * 60 * 1000;
    if (keysFor === 'words' || keysFor === 'name') {
      removeKeypad();
      keypadNode = GT.keypadDraw(window.document, GT.keypadView(keys), keysFor === 'name' ? 'Name this profile' : 'Add a blocked word or phrase',
        note || (keysFor === 'name' ? 'Type the name with the arrows and OK. Choose Add when done.'
          : 'Type with the arrows and OK, or with the number buttons. Choose Add when done. Whole words only.'), window.innerWidth / 100);
      window.document.body.appendChild(keypadNode);
      return;
    }
    var hint = note || (left === 12 ? 'Move with the arrows and press OK to enter each character.'
      : left ? left + ' more to go. To change a character, select it in the code above.'
      : keys.row === 0 ? 'Select a character with Left and Right, then choose its replacement below.'
      : GT.backupValid(keys.entry) ? 'Press OK to check the code.' : BAD_CODE);
    removeKeypad();
    keypadNode = GT.keypadDraw(window.document, GT.keypadView(keys), 'Enter your backup code', hint, window.innerWidth / 100);
    window.document.body.appendChild(keypadNode);
  }
  function openWordKeys() {
    keysFor = 'words';
    keys = GT.keypadNew('', 'text');
    keysBusy = false;
    level = 4;
    // From the hold-OK menu there is no list underneath: closing this is closing the menus.
    if (wordsFromMenu) level = 1;
    run(GT.popup('Add a blocked word', '', [{ title: 'Type the word', command: { bk: 'keys' } }], 0, false, 'guardiantube-words-keys'));
    drawKeys(null);
  }
  function openNameKeys() {
    keysFor = 'name';
    keys = GT.keypadNew('', 'text');
    keysBusy = false;
    level = 4;
    run(GT.popup('Name this profile', '', [{ title: 'Type the name', command: { bk: 'keys' } }], 0, false, 'guardiantube-name-keys'));
    drawKeys(null);
  }
  function openKeys() {
    keysFor = 'restore';
    keys = GT.keypadNew(window.localStorage.getItem(ENTRY));
    keysBusy = false;
    level = 3;
    // A panel of our own underneath, so Back closes this step like any other menu.
    run(GT.popup('Enter your backup code', '', [{ title: 'Enter the code', command: { bk: 'keys' } }], 0, false, 'guardiantube-bk-keys'));
    drawKeys(null);
  }
  function keyPress(key) {
    // The menus have locked again: the keypad goes with them.
    if (!minutesLeft() && !(taskOk() && keysFor === 'words' && wordsFromMenu)) return closeKeys();
    var result = GT.keypadKey(keys, key);
    keys = result.state;
    if (keysFor === 'name') {
      if (!result.submit) return drawKeys(null);
      var typed = keys.entry.replace(/ +/g, ' ').replace(/^ +| +$/g, '').slice(0, 16);
      closeKeys();
      back();
      if (typed) {
        typed = typed.charAt(0).toUpperCase() + typed.slice(1);
        var named = GT.clone(device());
        named.names = named.names || {};
        named.names[wordsKey()] = typed;
        save(named);
      }
      return later(function () { toast(typed ? 'Named: ' + typed : 'No name given'); showWords(0, true); });
    }
    if (keysFor === 'words') {
      if (!result.submit) return drawKeys(null);
      var word = keys.entry, fromMenu = wordsFromMenu;
      closeKeys();
      var added = addWords([word]);
      var said = added ? 'Blocked: ' + GT.wordNorm(word) : GT.wordsOf(device(), wordsKey(), family).length >= 60 ? 'List full (60 words)' : 'Already blocked';
      if (fromMenu) {
        level = 0;
        endTask();
        back();
        later(function () { toast(said); });
        // Nothing on screen may keep a video that now has a blocked word in its title.
        if (added) window.setTimeout(function () { reload(said); }, 1500);
        return;
      }
      back();
      return later(function () { toast(said); showWords(0, true); });
    }
    window.localStorage.setItem(ENTRY, keys.entry);
    if (result.submit) return submitKeys();
    drawKeys(null);
  }
  function submitKeys() {
    var code = keys.entry;
    // The last symbol checks the others: a slip is caught here, with no call to the service.
    if (!GT.backupValid(code)) return drawKeys(BAD_CODE);
    keysBusy = true;
    drawKeys('Checking the code. Please wait…');
    GT.backupLoad(bkEnv(), code).then(function (found) {
      keysBusy = false;
      if (!keys || keys.entry !== code) return; // closed while it was checking: nothing is changed
      if (!parent() || !minutesLeft()) return closeKeys();
      var merged = found.outcome === 'ok' ? GT.backupMerge(device(), found.payload) : null;
      if (!merged) return drawKeys(GT.backupMessage(found.outcome === 'ok' ? 'damaged' : found.outcome, 'restore'));
      save(merged.device);
      window.localStorage.removeItem(ENTRY);
      closeKeys();
      base = null;
      var said = 'Backup restored: ' + merged.added + (merged.added === 1 ? ' blocked channel' : ' blocked channels') + ' added.';
      pendingRestore = { code: code, said: said };
      // A TV with a backup of its own keeps it. Otherwise ask: two TVs saving under one code would overwrite each other.
      if (bkState().code || bkCan() !== 'all') return finishRestore(false);
      level = 3;
      run(GT.popup('Restored. Keep using this code?', 'Say yes only if the TV that made this backup is no longer in use. ' +
        'Two TVs on one code overwrite each other.', [
        { title: 'Yes, this TV replaces it', command: { bk: 'adopt' } },
        { title: 'No, the other TV is still in use', command: { bk: 'keep-off' } }
      ], 1, false, 'guardiantube-bk-adopt'));
    });
  }
  var pendingRestore = null;
  function finishRestore(adopt) {
    var done = pendingRestore;
    if (!done) return;
    pendingRestore = null;
    if (adopt) bkStore({ code: done.code, auto: true });
    var said = done.said + (adopt ? ' This TV now backs up to the same code.' : '');
    level = 0;
    back();
    later(function () { toast('Backup restored. Restarting…'); });
    // A restart is the one sure way that nothing already on screen keeps the old rules.
    window.setTimeout(function () { reload(said); }, 2500);
  }

  function backupAct(id) {
    if (!parent() || !bkSupported()) return;
    var state = bkState();
    if (id === 'bk-restore') return later(openKeys);
    if (id === 'bk-nocreate') return;
    if (id === 'bk-on') {
      if (state.code || bkBusy || bkCan() !== 'all') return;
      // The wait shows on the row itself (making the key can take a few seconds on a slow TV).
      bkWait = 'Turning on. Please wait…';
      refresh(id);
      return backupRun(GT.backupNewCode(bkCrypto()), function (outcome) {
        bkWait = '';
        if (outcome !== 'saved') {
          if (onBackupMenu()) refresh(id);
          return toast(GT.backupMessage(outcome, 'save').replace('Not backed up.', 'Backup is still off.'));
        }
        if (!onBackupMenu()) return toast('Backup is on. Your code is under Backup and restore.');
        refresh('bk-code');
        later(function () { showCode(true); });
      });
    }
    if (!state.code) return;
    // The code opens the backup, so showing it again asks for the PIN, even while the menus are open.
    if (id === 'bk-code') return again(function () { showCode(false); }, 'Enter your PIN to show the backup code');
    if (id === 'bk-auto') {
      state.auto = state.auto === false;
      bkStore(state);
      return refresh(id);
    }
    if (id === 'bk-now') {
      if (bkBusy) return;
      bkWait = 'Backing up. Please wait…';
      refresh(id);
      return backupRun(state.code, function (outcome) {
        bkWait = '';
        // The row then says "Saved" and when; only a failure needs more room than that.
        if (outcome !== 'saved') toast(GT.backupMessage(outcome, 'save'));
        if (onBackupMenu()) refresh(id);
      });
    }
    if (id === 'bk-delete') {
      return later(function () {
        level = 3;
        run(GT.popup('Delete the backup?', 'The online copy is removed and the code stops working. The block list on this TV stays.',
          [{ title: 'No, keep it', command: { bk: 'done' } }, { title: 'Yes, delete it', icon: 'EYE_OFF', command: { bk: 'delete' } }],
          0, false, 'guardiantube-bk-delete'));
      });
    }
  }

  // Rows of the backup screens.
  function backupCommand(what) {
    if (what === 'done') return back();
    if (what === 'stay') return;
    if (what === 'adopt' || what === 'keep-off') return finishRestore(what === 'adopt');
    if (what === 'keys') {
      // OK reached the list itself: the keypad had been left alone for a while. Take the remote back.
      if (!keys) keys = keysFor !== 'restore' ? GT.keypadNew('', 'text') : GT.keypadNew(window.localStorage.getItem(ENTRY));
      return drawKeys(null);
    }
    if (what === 'delete') {
      var state = bkState();
      if (!parent() || !state.code) return back();
      if (bkBusy) return toast('Busy backing up. Try again in a moment.');
      bkBusy = true;
      GT.backupRemove(bkEnv(), state.code).then(function (outcome) {
        bkBusy = false;
        if (outcome === 'deleted') bkStore(null);
        back();
        later(function () {
          toast(GT.backupMessage(outcome, 'delete'));
          if (onBackupMenu()) refresh(null);
        });
      });
    }
  }

  // Everything our menus send. Before the PIN is given, only the PIN pad's own (empty) row exists.
  // A pause: asked for with a length, then confirmed.
  function pauseCommand(ours) {
    if (ours.pauselen) {
      if (GT.PAUSES.indexOf(ours.pauselen) === -1 || Date.now() >= pauseOk) return back();
      pauseFor = ours.pauselen;
      var until = GT.clock(Date.now() + pauseFor * 60 * 1000);
      back();
      return later(function () {
        level = 3;
        run(GT.popup('Pause until ' + until + '?', 'Nothing is blocked for anyone on this TV until then. It can be ended sooner from this menu.', [
          { title: 'No, keep blocking', command: { pause: 'no' } },
          { title: 'Yes, pause until ' + until, icon: 'SLOW_MOTION_VIDEO', command: { pause: 'yes' } }], 0, false, 'guardiantube-pause'));
      });
    }
    if (ours.pause) {
      var go = ours.pause === 'yes' && Date.now() < pauseOk && GT.PAUSES.indexOf(pauseFor) !== -1;
      pauseOk = 0;
      if (go) {
        var pd = device();
        pd.pausedUntil = Date.now() + pauseFor * 60 * 1000;
        // This sitting: the app starting afresh ends the pause.
        try { window.sessionStorage.setItem(GT.PAUSE_RUN, '1'); } catch (e) { /* the one-shot mark carries it */ }
        GT.pauseKept = true;
        save(pd);
      }
      pauseFor = 0;
      back();
      return later(function () {
        if (go) toast('Blocks are paused until ' + GT.clock(Number(settings().pausedUntil)));
        drawMenu(child() ? 'own' : 'default', 'pause', true);
      });
    }
  }

  // The blocked-words list: scope, review, add, name, remove.
  function wordCommand(ours) {
    if (ours.word === 'scope') {
      level = 4;
      return later(function () {
        var rows = [{ title: scopeLabel(null), command: { word: 'scopeset', key: '' } }];
        profileKeys().forEach(function (k) {
          var n = GT.wordsOf(device(), k, family).length;
          rows.push({ title: scopeLabel(k), subtitle: n + (n === 1 ? ' word' : ' words'), command: { word: 'scopeset', key: k } });
        });
        run(GT.popup('Words for', 'Whose blocked words to show and change.', rows, 0, false, 'guardiantube-wordscope'));
      });
    }
    if (ours.word === 'scopeset') {
      wordScope.key = ours.key || null;
      pageOf.words = 0;
      back();
      return later(function () { showWords(0, true); });
    }
    if (ours.word === 'review') return later(function () { pageOf.words = 0; showWordList(false); });
    if (ours.word === 'add') return later(function () { openWordKeys(); });
    if (ours.word === 'name') return later(function () { openNameKeys(); });
    if (ours.word === 'unname') {
      var plain = GT.clone(device());
      if (plain.names) delete plain.names[wordsKey()];
      save(plain);
      return later(function () { toast('Typed name removed'); showWords(0, true); });
    }
    if (ours.word === 'ask') {
      level = 5;
      return later(function () {
        run(GT.popup('Remove \u201c' + ours.value + '\u201d?', 'It will no longer be blocked.', [
          { title: 'Remove', icon: 'EYE_OFF', command: { word: 'remove', value: ours.value } },
          { title: 'Keep', command: { word: 'keep' } }], 1, false, 'guardiantube-word'));
      });
    }
    if (ours.word === 'keep') {
      back();
      return later(function () { showWordList(true); });
    }
    if (ours.word === 'remove') {
      save(GT.setWords(device(), wordsKey(), GT.wordsOf(device(), wordsKey(), family).filter(function (w) { return w !== ours.value; })));
      back();
      return later(function () { showWordList(true); });
    }
  }

  // Changes to one entry of a blocked list: allow it here, tag it, remove it.
  function listEditCommand(ours) {
    if (ours.allowHere) {
      var here = listed(ours.allowHere);
      var pair = GT.partner(device(), ours.allowHere, window.guardianTube.names);
      if (pair) here[/^UC/.test(pair) ? 'id' : 'name'] = pair;
      save(GT.applyAction(device(), 'unblock', here, Date.now(), settings(), '', child()));
      back();
      return later(function () { showList('block', null, true); });
    }
    if (ours.tag !== undefined) {
      // A tick that is already set clears it, so a channel can go back to "no category".
      var was = (settings().tags || {})[ours.value];
      save(GT.setCategory(device(), ours.value, was === ours.tag ? '' : ours.tag));
      // A name kept beside its channel's ID has no video of its own: the ID's entry is the one that reports.
      var about = listed(ours.value);
      if (!ours.profile && was !== ours.tag && (about.id || (device().evidence || {})[ours.value])) share(about, ours.tag, 1);
      // Nothing to press to confirm: go back to the list, which now shows the new category.
      back();
      return later(function () { showList('block', ours.value, true); });
    }
    if (ours.remove) {
      // Back to the list from a single profile's entry changes nothing that was shared.
      if (!ours.profile) share(listed(ours.value), '', 0);
      var other = GT.partner(device(), ours.value, window.guardianTube.names);
      var left = GT.applyRemove(device(), ours.remove, ours.value, ours.profile);
      if (other) left = GT.applyRemove(left, ours.remove, other, ours.profile);
      // Unblocking for all also lifts a block the app was built with.
      if (!ours.profile && family && (family.block || []).indexOf(ours.value) !== -1) left.allow = (left.allow || []).concat(ours.value);
      save(left);
      back();
      // Back to the list, redrawn without it: no restart, so several can be removed one after another.
      return later(function () { showList('block', null, true); });
    }
  }

  function command(ours) {
    // The first set-up (setup.js): nothing there opens the settings without the PIN.
    if (ours.setup) return window.guardianTube.setupStep && window.guardianTube.setupStep(ours.setup);
    if (ours.menu || ours.player) return blockOrUnblock(ours);
    // TizenTube's own settings (menu.js): behind the same PIN. Without one yet, only a parent's profile opens them.
    if (ours.tizentube) return tizenTube(ours.tizentube, ours.again);
    if (ours.settings) return guarded(function () { showSettings(); }, true);
    // TizenTube's Shorts row leads to ours. Later: YouTube drops a menu that is opened while a row of another is being pressed.
    if (ours.shorts) return later(function () { guarded(function () { showSettings(); later(function () { drawMenu(child() ? 'own' : 'default', 'shorts', false); }); }, true); });
    if (!minutesLeft()) {
      // A PIN given for one block from a video's menu lets that block be finished, and nothing else.
      var task = taskOk() && (ours.cat !== undefined || !!ours.block || !!ours.unblock ||
        (ours.bk === 'keys' && keysFor === 'words' && wordsFromMenu));
      if (!task) return pendingRestore ? finishRestore(false) : back();
    }
    GT.unlockKeep(window.sessionStorage, whoKey(), Date.now(), settings().unlockMinutes);
    if (ours.pauselen || ours.pause) return pauseCommand(ours);
    if (ours.guide) {
      if (ours.guide === 'done') {
        var gd = device();
        delete gd.guide;
        save(gd);
        back();
        return later(function () { drawMenu('main', null, true); });
      }
      back();
      return later(function () { drawMenu(ours.guide, null, false); });
    }
    if (ours.act) {
      // Back may have left a different page showing than the last one drawn: the row says which it is on.
      if (ours.from) menu = ours.from;
      return act(ours.act);
    }
    if (ours.bk) return backupCommand(ours.bk);
    if (ours.pg) {
      pageOf[ours.pg] = ours.to;
      return later(function () { if (ours.pg === 'words') showWordList(true); else showList('block', null, true); });
    }
    if (ours.word) return wordCommand(ours);
    if (ours.cat !== undefined) {
      if (!child()) return block(ours.cat, null);
      var picked = ours.cat;
      level = 2; // one more panel follows: the PIN given for this block must last until it
      back();
      return later(function () {
        level = 1;
        run(GT.popup('Block ' + (channel.name || 'this channel'), 'For whom?', [
          { title: 'All profiles', command: { block: 'all', why: picked } },
          { title: 'This profile only', command: { block: 'this', why: picked } }], 0, false, 'guardiantube-who'));
      });
    }
    if (ours.block) return block(ours.why, ours.block === 'this' ? child() : null);
    if (ours.unblock) {
      back();
      return unblock(ours.unblock === 'this' ? child() : null);
    }
    if (ours.parents) {
      if (ours.parents !== 'open') return setParents(false);
      // Like a pause: the PIN again, even while the menus are open.
      return again(function () { setParents(true); }, 'Enter your PIN to have nothing blocked on parents\' profiles');
    }
    if (ours.age === 'none') {
      // A child goes back to following the Default (its own blocks stay); the Default goes back to the strictest.
      if (menu === 'own' && child()) {
        save(GT.dropViewing(device(), child()));
        syncShorts();
      } else saveViewing({ ageBand: '', categories: GT.ageBand('young').categories.slice(), shorts: false });
      back();
      return later(function () { refresh('sub-age'); });
    }
    if (ours.age) {
      var chosen = GT.ageBand(ours.age);
      var saved = saveViewing({ ageBand: chosen.id, categories: chosen.categories.slice(), shorts: chosen.shorts });
      back();
      return later(function () {
        if (saved) toast('Age preset: ' + chosen.title + (menu === 'default' && chosen.id !== 'young' ? '. This also applies when a child picks a parent\'s profile.' : ''));
        refresh('sub-age');
      });
    }
    if (ours.cat2) {
      saveViewing({ categories: GT.toggleCategory(device(), viewingNow(), ours.cat2).categories });
      var at = 0;
      GT.CATEGORIES.forEach(function (c, i) { if (c[0] === ours.cat2) at = i; });
      return showCategories(at);
    }
    if (ours.minutes) {
      var t = device();
      t.unlockMinutes = ours.minutes;
      save(t);
      back();
      return later(function () { refresh('sub-timer'); });
    }
    if (ours.item) return later(function () { showItem(ours.item, ours.value, ours.label, undefined, ours.profile); });
    if (ours.allowHere || ours.tag !== undefined || ours.remove) return listEditCommand(ours);
  }
  window.guardianTube.open = blockOrUnblock;
  // What a row's command does, for the tests (the app itself reads them from YouTube's command queue).
  window.guardianTube.testCommand = command;
  window.guardianTube.settings = function () { guarded(function () { showSettings(); }, true); };

  var BACK = { 27: 1, 461: 1, 10009: 1, 8: 1 };
  window.addEventListener('keydown', function (e) {
    // YouTube re-sends some arrows as scripted events; only real remote presses count.
    if (e.isTrusted === false) return;
    // The red button opens TizenTube's colours, which it draws itself: no command to catch.
    if (e.keyCode === 403 && !tizenTubeOpen()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) tizenTube(function () { toast('Unlocked. Press the red button again.'); });
      return;
    }
    // The number button that closed the pad, still held down.
    if (e.repeat && padKey && e.keyCode === padKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (pad && Date.now() < padUntil) {
      var digit = e.keyCode >= 48 && e.keyCode <= 57 ? String(e.keyCode - 48) : e.keyCode >= 96 && e.keyCode <= 105 ? String(e.keyCode - 96) : null;
      var button = digit || ARROWS[e.keyCode] || (e.keyCode === 13 ? 'OK' : null);
      if (button) {
        e.preventDefault();
        e.stopImmediatePropagation();
        // Its keyup is ours too, even when this press closes the pad.
        if (digit) padKey = e.keyCode;
        // A held OK or number is one press; a held arrow goes on moving.
        if (!e.repeat || ARROWS[e.keyCode]) press(button);
        return;
      }
    }
    if (keys && Date.now() < keysUntil) {
      var code = e.keyCode;
      var key = ARROWS[code] || (code === 13 ? 'OK' : code >= 48 && code <= 57 ? String(code - 48)
        : code >= 96 && code <= 105 ? String(code - 96)
        : code >= 65 && code <= 90 && (keysFor !== 'restore' || GT.BACKUP_ALPHABET.indexOf(String.fromCharCode(code)) !== -1) ? String.fromCharCode(code)
        : code === 32 && keysFor !== 'restore' ? ' ' : null);
      if (key) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!keysBusy) keyPress(key);
        return;
      }
    }
    if (BACK[e.keyCode]) {
      if (pad && pad.parent) { sentAt = Date.now(); later(whosWatching); }
      dropPad();
      // What was typed is kept for next time.
      closeKeys();
      // Back on the question after a restore means no; the restart still happens.
      if (pendingRestore) finishRestore(false);
      // The last Guardian panel closed after a change: restart so nothing on screen keeps the old rules.
      if (level > 0 && --level === 0) closed();
      // Back on the first page: redraw it, so its summary lines show what was just changed.
      else if (level === 2 && lastSub === 'sub-words' && (menu === 'default' || menu === 'own')) {
        lastSub = null;
        later(function () { drawMenu(menu, 'sub-words', true); });
      } else if (level === 1 && menu !== 'main') later(function () { drawMenu('main', 'menu-' + menu, true); });
    }
    recent.push(e.keyCode);
    if (recent.length > SECRET.length) recent.shift();
    if (recent.join() === SECRET.join()) {
      recent = [];
      window.guardianTube.settings();
    }
  }, true);
  // While the code keypad is up, the rest of a number or letter press is ours too: YouTube acts on some of
  // them when the key comes up (a number jumps through a video). Arrows and OK stay as the PIN pad has them.
  function typedKey(e) {
    var code = e.keyCode || e.which, mine = padKey && (e.type === 'keypress' || code === padKey);
    if (e.type === 'keyup') padKey = 0;
    if (e.isTrusted === false || !(mine || keys && Date.now() < keysUntil || pad && Date.now() < padUntil)) return;
    if ((code >= 48 && code <= 57) || (code >= 96 && code <= 105) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 32) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  window.addEventListener('keyup', typedKey, true);
  window.addEventListener('keypress', typedKey, true);

  // Coming back to the app (the power button usually only suspends it) locks the menus again.
  window.document.addEventListener('visibilitychange', function () {
    if (window.document.visibilityState !== 'visible') return;
    GT.lock(window.sessionStorage);
    window.sessionStorage.removeItem(GT.BLOCKS_KEY);
    window.sessionStorage.removeItem(OPENED);
    if (pad) cancelPad();
    closeKeys();
  });

  window.setInterval(function () { GT.handleCommands(window._yttv, command); }, 500);
  window.setInterval(hideBlocked, 1500);
  window.setInterval(sweepPad, 1000);
  window.setInterval(parentDoor, 700);
  window.setInterval(heldNotice, 3000);
  window.setTimeout(heldNotice, 4000);
  // Left alone too long, or the menus have locked: the keypad must not stay over the app.
  window.setInterval(function () { if (keys && (Date.now() >= keysUntil || !(minutesLeft() || taskOk()))) closeKeys(); if (pad && Date.now() >= padUntil) cancelPad(); }, 2000);
  // Soon after the start, then each minute for a parent who comes later.
  window.setTimeout(startCount, 15 * 1000);
  window.setInterval(startCount, 61 * 1000);
  window.setTimeout(backupTick, 15 * 1000);
  window.setInterval(backupTick, 20 * 1000);

  var notice = window.localStorage.getItem(NOTICE);
  var HINTS = 'yt-guardian-hints', seen = Number(window.localStorage.getItem(HINTS)) || 0;
  var seenFaults = GT.faults(window.localStorage);
  // The first set-up has its own words on screen: no banner over them.
  function settingUp() { return !!window.guardianTube.settingUp && window.guardianTube.settingUp(); }
  if (!notice && settings().fresh === true) {
    // Nothing stored: a new install, or the TV cleared the app's data and the family's rules with it.
    // Only a parent's profile can choose the PIN: anyone else is told how to get there.
    notice = parent() || hasPin() ? 'New or reset install: set a PIN and restore your backup. Settings, GuardianTube Settings.'
      : 'New or reset install. ' + GT.NO_PIN_TEXT;
  } else if (!notice && parent() && seenFaults.n && !seenFaults.told) {
    notice = 'GuardianTube hid ' + seenFaults.n + (seenFaults.n === 1 ? ' thing' : ' things') + ' it could not check. See GuardianTube Settings.';
    GT.faultsTold(window.localStorage);
  } else if (!notice && parent() && settings().startMessage === false && newerVersion() && GT.updateTellOnce(window.localStorage, newerVersion())) {
    // The welcome message is off, so a new version is said once in a banner of its own.
    notice = 'GuardianTube ' + newerVersion() + ' is available. Ask whoever set up GuardianTube to update it.';
  } else if (!notice && settings().mode === 'approved') {
    // Nothing unapproved shows, so there may be no video to hold OK on: say how to get back in.
    notice = 'Approved-only mode is on. Settings, GuardianTube Settings changes it.';
  } else if (!notice && seen < 3) {
    window.localStorage.setItem(HINTS, String(seen + 1));
    notice = 'To block a channel: hold OK on one of its videos.';
  }
  // TizenTube's own welcome toast stays off (it takes effect from the next start); ours says GuardianTube and the
  // version, and can be switched off in Settings.
  var tt = ttConfig();
  if (tt.showWelcomeToast !== false) {
    tt.showWelcomeToast = false;
    window.localStorage.setItem('ytaf-configuration', JSON.stringify(tt));
  }
  // The greeting says whose rules are in force. A pause is always announced, greeting on or off.
  var pausedTo = window.guardianTube.rules.paused ? Number(window.guardianTube.rules.pausedUntil) : 0;
  if (settings().startMessage !== false || pausedTo) {
    var version = typeof GT_VERSION === 'string' ? GT_VERSION : '';
    var me = identity(), kid = child(), dev = device();
    var greeting = GT.startText({ known: !!me.key, child: !!kid, own: !!kid && !!GT.viewing(dev, family, kid).own,
      open: window.guardianTube.rules.parentOpen === true, name: kid ? (dev.names || {})[kid] || (dev.autoNames || {})[kid] || '' : '', fresh: settings().fresh === true }, pausedTo, Date.now());
    // Held on an earlier profile's rules: say that, not "Default rules".
    try {
      var heldNow = settings().heldAs;
      if (heldNow && !pausedTo) greeting = GT.heldText(heldNow.key ? (dev.names || {})[heldNow.key] || (dev.autoNames || {})[heldNow.key] || '' : '');
    } catch (e) { /* the usual greeting */ }
    // A parent also hears of a newer version (read when the banner is drawn, so a check that finished meanwhile counts).
    window.setTimeout(function () {
      var newer = parent() ? newerVersion() : '';
      if (!settingUp()) run(GT.toast('GuardianTube' + (version ? ' ' + version : ''), (newer ? greeting.replace(/\.$/, '') + '. Update ' + newer + ' is available' : greeting)));
    }, 2300);
  }
  if (notice) {
    window.localStorage.removeItem(NOTICE);
    window.setTimeout(function () { if (!settingUp()) run(GT.toast('GuardianTube', notice)); }, 7000);
  }
})();

if (typeof module === 'object') module.exports = GT;

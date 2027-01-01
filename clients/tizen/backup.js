// SPDX-License-Identifier: GPL-3.0-only
// Backup and restore of this TV's block list. Off unless a parent turns
// it on. The TV makes a 12-symbol code; the backup is locked with a key made from that code before it leaves the
// TV, so the service holds only text it cannot read, filed under an ID it cannot turn back into the code.
// Everything here is pure or takes its crypto and fetch as arguments, so it is tested under node. ES5 plus promises.
var GT = typeof GT === 'object' && GT.pure ? GT : typeof require === 'function' ? require('./purecrypto.js') : GT;
if (!GT.BRAND && typeof require === 'function') GT.BRAND = require('./brand.js').BRAND;

(function () {
  // Every symbol a code may hold. The order fixes the check symbol, so it never changes: older codes must still open.
  var ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  // What a NEW code is made from: none of the look-alikes 0 O Q, 1 I L, 2 Z, 5 S, 6 G, 8 B, U V.
  var CLEAR = '3479ACDEFHJKMNPRTWXY';
  var SALT = 'guardiantube-backup-v1';
  var LIMIT = 28000; // the service's cap on `data`
  var UC = /^UC[0-9A-Za-z_-]{22}$/;
  var VIDEO = /^[0-9A-Za-z_-]{11}$/;
  // A category is stored as its place in this list. Append only: a place must never change its meaning.
  var CATS = ['low_quality_synthetic', 'adult_themes', 'violence_horror', 'adult_humour_language', 'dangerous_behaviour'];
  var TIMES = [1, 5, 10, 15, 30, 60];
  GT.BACKUP_ALPHABET = ALPHABET;
  GT.BACKUP_CLEAR = CLEAR;

  // ---- The code ----
  // The 12th symbol checks the other 11, so a mistyped code is caught on the TV, before any network call.
  GT.backupCheck = function (eleven) {
    var sum = 0;
    for (var i = 0; i < 11; i++) sum += (2 * i + 1) * ALPHABET.indexOf(eleven.charAt(i));
    return ALPHABET.charAt(sum % 32);
  };
  // Capitals, no dashes or spaces; anything else is left in (and so fails backupValid).
  GT.backupClean = function (text) { return String(text || '').toUpperCase().replace(/[\s-]/g, ''); };
  GT.backupValid = function (code) {
    code = String(code || '');
    if (code.length !== 12) return false;
    for (var i = 0; i < 12; i++) if (ALPHABET.indexOf(code.charAt(i)) === -1) return false;
    return GT.backupCheck(code) === code.charAt(11);
  };
  GT.backupNewCode = function (crypto) {
    // Two bytes for each symbol, so none is favoured by more than a hair.
    var bytes = crypto.getRandomValues(new Uint8Array(22)), code = '', at, i, whole;
    var pick = function (n) { return (bytes[2 * n] << 8 | bytes[2 * n + 1]) % CLEAR.length; };
    for (i = 0; i < 10; i++) code += CLEAR.charAt(pick(i));
    // The check symbol must be a clear one too. Each 11th symbol gives a different check symbol, and only 12 of the 32
    // are unclear, so one of the 20 always fits: the first that does, from a random start.
    for (at = pick(10), i = 0; i < CLEAR.length; i++) {
      whole = code + CLEAR.charAt((at + i) % CLEAR.length);
      if (CLEAR.indexOf(GT.backupCheck(whole)) !== -1) break;
    }
    return whole + GT.backupCheck(whole);
  };

  // ---- Bytes ----
  function utf8(text) {
    var s = unescape(encodeURIComponent(text)), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function fromUtf8(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }
  // Our own base64: not every engine this may run on has btoa and atob.
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function toBase64(bytes) {
    var out = '', i, n;
    for (i = 0; i < bytes.length; i += 3) {
      n = bytes[i] << 16 | (bytes[i + 1] || 0) << 8 | (bytes[i + 2] || 0);
      out += B64.charAt(n >> 18) + B64.charAt(n >> 12 & 63) +
        (i + 1 < bytes.length ? B64.charAt(n >> 6 & 63) : '=') + (i + 2 < bytes.length ? B64.charAt(n & 63) : '=');
    }
    return out;
  }
  function fromBase64(text) {
    text = String(text).replace(/=+$/, '');
    if (/[^A-Za-z0-9+\/]/.test(text) || text.length % 4 === 1) throw failure('damaged');
    var out = new Uint8Array(Math.floor(text.length * 3 / 4)), at = 0, bits = 0, have = 0;
    for (var i = 0; i < text.length; i++) {
      bits = (bits << 6 | B64.indexOf(text.charAt(i))) & 0xffffff;
      have += 6;
      if (have >= 8) {
        have -= 8;
        out[at++] = bits >> have & 0xff;
      }
    }
    return out;
  }
  function hex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += ('0' + bytes[i].toString(16)).slice(-2);
    return s;
  }
  function failure(outcome) { var e = new Error(outcome); e.outcome = outcome; return e; }

  // ---- The lock. A TV's own crypto is used when it has one and it works; when it is missing, throws or refuses,
  // the same sums are done in plain script (purecrypto.js) with the same bytes out, so a backup made on one kind
  // of TV opens on any other. Nothing is ever sent unlocked or locked more weakly. ----
  function subtleOf(crypto) { return (crypto && (crypto.subtle || crypto.webkitSubtle)) || null; }
  function randomOf(crypto) { return !!(crypto && typeof crypto.getRandomValues === 'function'); }
  // What this TV can do: 'all'; 'restore' when it has no safe random numbers (a new code and each save need
  // them, opening a backup does not; Math.random is never used instead); 'none' when even the basics are missing.
  GT.backupCan = function (crypto) {
    return !basics() ? 'none' : randomOf(crypto) ? 'all' : 'restore';
  };
  function basics() { return typeof Promise === 'function' && typeof Uint8Array === 'function' && !!GT.pure; }
  // An answer that is already known, even where there is no Promise to carry it.
  function settled(value) {
    return typeof Promise === 'function' ? Promise.resolve(value) : { then: function (done) { done(value); return this; } };
  }
  function either(crypto, own, plain) {
    var subtle = subtleOf(crypto), going;
    if (!subtle) return plain();
    try {
      going = own(subtle);
    } catch (e) {
      return plain();
    }
    if (!going || typeof going.then !== 'function') return plain();
    return Promise.resolve(going).then(null, function () { return plain(); });
  }
  function aesKey(subtle, key) { return subtle.importKey('raw', key, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }

  // code (12 symbols, no dashes) -> { id: 64 hex, key: 32 bytes }. The ID is what the service files the backup
  // under; the key never leaves the TV. In plain script the 100000 rounds run in short turns, so the screen stays
  // alive (about a third of a second on a computer, a few seconds on a slow TV). defer = how to yield (tests).
  GT.backupDerive = function (crypto, code, defer) {
    if (!basics()) return Promise.reject(failure('unsupported'));
    var password = utf8(code), salt = utf8(SALT);
    return either(crypto, function (subtle) {
      return subtle.importKey('raw', password, { name: 'PBKDF2' }, false, ['deriveBits']).then(function (base) {
        return subtle.deriveBits({ name: 'PBKDF2', hash: { name: 'SHA-256' }, salt: salt, iterations: 100000 }, base, 512);
      }).then(function (bits) {
        var all = new Uint8Array(bits);
        if (all.length !== 64) throw new Error('short key');
        return all;
      });
    }, function () {
      return GT.pure.pbkdf2(password, salt, 100000, 64, defer);
    }).then(function (all) {
      return { id: hex(all.subarray(0, 32)), key: new Uint8Array(all.subarray(32, 64)) };
    });
  };

  // -> base64(12-byte IV || ciphertext and tag) of the payload's JSON. Needs real random numbers for the IV.
  GT.backupEncrypt = function (crypto, key, payload) {
    if (!randomOf(crypto)) return Promise.reject(failure('no-random'));
    var iv = crypto.getRandomValues(new Uint8Array(12)), plain = utf8(JSON.stringify(payload));
    return either(crypto, function (subtle) {
      return aesKey(subtle, key).then(function (k) {
        return subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, plain);
      }).then(function (sealed) {
        var body = new Uint8Array(sealed);
        if (body.length !== plain.length + 16) throw new Error('unexpected length');
        return body;
      });
    }, function () {
      return new Promise(function (resolve) { resolve(GT.pure.gcmEncrypt(key, iv, plain)); });
    }).then(function (body) {
      var all = new Uint8Array(12 + body.length);
      all.set(iv, 0);
      all.set(body, 12);
      return toBase64(all);
    });
  };
  // Rejects (outcome 'damaged') when the text was not locked with this key or has been altered.
  GT.backupDecrypt = function (crypto, key, data) {
    return new Promise(function (resolve) { resolve(fromBase64(data)); }).then(function (all) {
      if (all.length < 12 + 16) throw failure('damaged');
      var iv = new Uint8Array(all.subarray(0, 12)), body = new Uint8Array(all.subarray(12));
      return either(crypto, function (subtle) {
        return aesKey(subtle, key).then(function (k) { return subtle.decrypt({ name: 'AES-GCM', iv: iv }, k, body); })
          .then(function (plain) { return new Uint8Array(plain); });
      }, function () {
        var plain = GT.pure.gcmDecrypt(key, iv, body);
        if (!plain) throw failure('damaged');
        return plain;
      });
    }).then(function (plain) {
      return GT.rawParse(fromUtf8(plain));
    }).then(null, function () { throw failure('damaged'); });
  };

  // How to reach the service from this window: its fetch, else the same call over XMLHttpRequest, else null.
  GT.backupFetch = function (win) {
    if (!win || typeof Promise !== 'function') return null;
    // fetch has no time limit of its own: a request that never answers must not leave backup stuck.
    if (typeof win.fetch === 'function') {
      return function (url, init) {
        return new Promise(function (resolve, reject) {
          var timer = setTimeout(function () { reject(new Error('no answer')); }, 20000);
          win.fetch(url, init).then(function (res) { clearTimeout(timer); resolve(res); },
            function (e) { clearTimeout(timer); reject(e); });
        });
      };
    }
    if (typeof win.XMLHttpRequest !== 'function') return null;
    return function (url, init) {
      return new Promise(function (resolve, reject) {
        var xhr = new win.XMLHttpRequest();
        xhr.open((init && init.method) || 'GET', url, true);
        var headers = (init && init.headers) || {};
        for (var name in headers) xhr.setRequestHeader(name, headers[name]);
        xhr.timeout = 20000;
        xhr.onload = function () {
          var text = xhr.responseText;
          resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status,
            json: function () { return new Promise(function (done) { done(GT.rawParse(text)); }); } });
        };
        xhr.onerror = xhr.ontimeout = xhr.onabort = function () { reject(new Error('no answer')); };
        xhr.send(init && init.body);
      });
    };
  };

  // ---- What is backed up ----
  function strings(list) { return (Array.isArray(list) ? list : []).filter(function (x) { return typeof x === 'string' && x; }); }
  function own(map, key) { return map && Object.prototype.hasOwnProperty.call(map, key) && typeof map[key] === 'string' ? map[key] : ''; }

  // Child profiles' own rules, blocks and exceptions, by account fingerprint. Only well-formed records are kept;
  // null when there are none.
  var LISTS = ['block', 'blockNames', 'allow', 'allowNames'];
  // Blocked words: short plain strings, at most 60.
  function cleanWords(list) {
    return strings(list).filter(function (x) { return x.length <= 24 && /^[^\u0000-\u001f"\\]+$/.test(x); }).slice(0, 60);
  }
  function cleanProfiles(map) {
    var out = {}, any = false;
    Object.keys(map && typeof map === 'object' ? map : {}).slice(0, 12).forEach(function (key) {
      var p = map[key], mine = {};
      if (!/^[0-9a-f]{64}$/.test(key) || !p) return;
      if (Array.isArray(p.categories) && typeof p.shorts === 'boolean') {
        mine.categories = strings(p.categories);
        mine.shorts = p.shorts;
        if (typeof p.ageBand === 'string' && p.ageBand.length <= 20) mine.ageBand = p.ageBand;
      }
      LISTS.forEach(function (name) {
        var kept = strings(p[name]).filter(function (x) { return x.length <= 200 && (/Names$/.test(name) || UC.test(x)); });
        if (kept.length) mine[name] = kept;
      });
      var w = cleanWords(p.words);
      if (w.length || Array.isArray(p.words)) mine.words = w;
      if (!Object.keys(mine).length) return;
      out[key] = mine;
      any = true;
    });
    return any ? out : null;
  }
  // Like the channel lists, a restore ADDS to what a profile has here; its viewing rules are taken as backed up.
  function mergeProfiles(next, profiles, was) {
    Object.keys(profiles).forEach(function (key) {
      next.profiles = next.profiles || {};
      var here = next.profiles[key] = next.profiles[key] || {}, from = profiles[key];
      Object.keys(from).forEach(function (name) {
        if (name === 'words') here.words = strings(here.words).concat(from.words.filter(function (x) { return strings(here.words).indexOf(x) === -1; })).slice(0, 60);
        else if (LISTS.indexOf(name) === -1) here[name] = from[name];
        else here[name] = strings(here[name]).concat(from[name].filter(function (x) {
          if (strings(here[name]).indexOf(x) !== -1) return false;
          // An exception the TV no longer has, to a block it has for all profiles: the later block stands.
          return !/^allow/.test(name) || strings((was || {})[name.replace('allow', 'block')]).indexOf(x) === -1;
        }));
      });
      // A restored block beats an exception made here.
      strings(from.block).concat(strings(from.blockNames)).forEach(function (x) {
        ['allow', 'allowNames'].forEach(function (name) { if (here[name] && strings(from[name]).indexOf(x) === -1) here[name] = here[name].filter(function (y) { return y !== x; }); });
      });
    });
  }

  // device = what the TV has stored; shorts = whether Shorts show. Blocked channels go as short records
  // [key, category, video it was blocked from, video reported alone, name kept for an ID] with empty ends left
  // off, so about 200 channels fit under the service's limit. Never here: the PIN, approvals, the install ID,
  // the code itself.
  GT.backupPayload = function (device, shorts) {
    var d = device || {}, out = { v: 1, b: [], s: {} }, seen = Object.create(null);
    var add = function (key) {
      if (seen[key]) return;
      seen[key] = true;
      var category = own(d.tags, key), at = CATS.indexOf(category);
      var record = [key, at === -1 ? category : at, own(d.evidence, key), own(d.videoOnly, key), own(d.pairs, key)];
      while (record.length > 1 && record[record.length - 1] === '') record.pop();
      out.b.push(record.length === 1 ? key : record);
    };
    strings(d.block).filter(function (id) { return UC.test(id); }).forEach(add);
    strings(d.blockNames).filter(function (name) { return !UC.test(name); }).forEach(add);
    // What is kept about channels blocked on one profile only (why, and which name goes with which ID).
    var kept = {};
    ['tags', 'evidence', 'videoOnly', 'pairs'].forEach(function (name) {
      Object.keys(d.profiles || {}).forEach(function (k) {
        strings(d.profiles[k].block).concat(strings(d.profiles[k].blockNames)).forEach(function (x) {
          var value = own(d[name], x);
          if (value) (kept[name] = kept[name] || {})[x] = value;
        });
      });
    });
    if (Object.keys(kept).length) out.about = kept;
    if (Array.isArray(d.categories)) out.s.categories = strings(d.categories);
    if (typeof d.ageBand === 'string') out.s.ageBand = d.ageBand;
    var profiles = cleanProfiles(d.profiles);
    if (profiles) out.s.profiles = profiles;
    var words = cleanWords(d.words);
    if (words.length) out.s.words = words;
    ['useShared', 'share', 'startMessage'].forEach(function (k) { if (typeof d[k] === 'boolean') out.s[k] = d[k]; });
    if (TIMES.indexOf(d.unlockMinutes) !== -1) out.s.unlockMinutes = d.unlockMinutes;
    if (typeof shorts === 'boolean') out.shorts = shorts;
    return out;
  };

  // A restore ADDS the backup's blocked channels to those on this TV and takes its other settings.
  // -> { device: the new stored settings, added: channels that were not blocked here, shorts: true | false | null },
  // or null when the payload is not a backup this app understands. What is in the payload is checked again here.
  GT.backupMerge = function (device, payload) {
    if (!payload || payload.v !== 1 || !Array.isArray(payload.b)) return null;
    var next = GT.clone(device || {}), added = 0, s = payload.s || {};
    var without = function (list, x) { return (Array.isArray(list) ? list : []).filter(function (y) { return y !== x; }); };
    var records = payload.b.map(function (r) { return Array.isArray(r) ? r : [r]; }).filter(function (r) {
      return typeof r[0] === 'string' && r[0] && r[0].length <= 200;
    });
    // A name kept beside its channel's ID is the same channel: counted once.
    var paired = Object.create(null);
    records.forEach(function (r) { if (typeof r[4] === 'string' && r[4]) paired[r[4]] = true; });
    var keep = function (map, key, value, pattern) {
      if (typeof value !== 'string' || !value || value.length > 200 || (pattern && !pattern.test(value))) return;
      next[map] = next[map] || {};
      if (!own(next[map], key)) next[map][key] = value;
    };
    records.forEach(function (r) {
      var key = r[0], list = UC.test(key) ? 'block' : 'blockNames';
      if (list === 'blockNames') key = GT.norm(key);
      next[list] = strings(next[list]);
      if (next[list].indexOf(key) === -1) {
        next[list].push(key);
        if (!paired[key]) added++;
      }
      // An approval of the same channel here would beat the block that is being restored.
      if (next.allow) next.allow = without(next.allow, key);
      if (next.allowNames) next.allowNames = without(next.allowNames, key);
      keep('tags', key, typeof r[1] === 'number' ? CATS[r[1]] : r[1]);
      keep('evidence', key, r[2], VIDEO);
      keep('videoOnly', key, r[3], VIDEO);
      if (list === 'block') keep('pairs', key, r[4]);
    });
    ['tags', 'evidence', 'videoOnly', 'pairs'].forEach(function (name) {
      var map = payload.about && payload.about[name];
      Object.keys(map && typeof map === 'object' ? map : {}).forEach(function (key) { keep(name, key, map[key]); });
    });
    var take = function (k, good) {
      if (good) next[k] = s[k];
      else delete next[k];
    };
    take('categories', Array.isArray(s.categories) && s.categories.every(function (c) { return typeof c === 'string'; }));
    take('ageBand', typeof s.ageBand === 'string' && s.ageBand.length <= 20);
    take('useShared', typeof s.useShared === 'boolean');
    take('share', typeof s.share === 'boolean');
    take('startMessage', typeof s.startMessage === 'boolean');
    take('unlockMinutes', TIMES.indexOf(s.unlockMinutes) !== -1);
    // A backup without profiles (no profiles in it) leaves this TV's alone.
    var profiles = cleanProfiles(s.profiles);
    if (profiles) mergeProfiles(next, profiles, device);
    // Like blocked channels, restored words are ADDED to the ones here.
    var words = cleanWords(s.words);
    if (words.length) next.words = strings(next.words).concat(words.filter(function (x) { return strings(next.words).indexOf(x) === -1; })).slice(0, 60);
    if (typeof payload.shorts === 'boolean') next.shorts = payload.shorts;
    return { device: next, added: added, shorts: typeof payload.shorts === 'boolean' ? payload.shorts : null };
  };

  // ---- The service. env = { fetch, url, crypto, defer? }. Every call resolves to an outcome, never rejects:
  // 'offline' (no answer), 'busy' (429), 'too-big' (413 or over the limit), 'not-found' (404), 'unsupported',
  // 'no-random' (this TV cannot make a backup), 'damaged' (will not open), 'failed' (anything else). ----
  function post(env, path, body) {
    if (typeof env.fetch !== 'function') return Promise.reject(failure('unsupported'));
    return env.fetch(env.url.replace(/\/?$/, '/') + 'api/v1/' + path, { method: 'POST', credentials: 'omit',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(null, function () {
      throw failure('offline');
    });
  }
  function refused(res) {
    return res.status === 404 ? 'not-found' : res.status === 413 ? 'too-big' : res.status === 429 ? 'busy' : 'failed';
  }
  function outcomeOf(e) { return (e && e.outcome) || 'failed'; }
  // Making the key takes 100000 rounds: the last code's is kept while the app runs.
  var made = null;
  function derive(env, code) {
    if (made && made.code === code && made.crypto === env.crypto) return made.promise;
    var promise = GT.backupDerive(env.crypto, code, env.defer);
    made = { code: code, crypto: env.crypto, promise: promise };
    promise.then(null, function () { if (made && made.promise === promise) made = null; });
    return promise;
  }

  // -> 'saved', or an outcome above. Creates the backup or replaces it.
  GT.backupSave = function (env, code, payload) {
    if (!basics()) return settled('unsupported');
    return derive(env, code).then(function (k) {
      return GT.backupEncrypt(env.crypto, k.key, payload).then(function (data) {
        if (data.length > LIMIT) return 'too-big';
        return post(env, 'backup', { id: k.id, data: data }).then(function (res) { return res.ok ? 'saved' : refused(res); });
      });
    }).then(null, outcomeOf);
  };

  // -> { outcome: 'ok', payload, updated } or { outcome }.
  GT.backupLoad = function (env, code) {
    if (!basics()) return settled({ outcome: 'unsupported' });
    return derive(env, code).then(function (k) {
      return post(env, 'backup/get', { id: k.id }).then(function (res) {
        if (!res.ok) return { outcome: refused(res) };
        return res.json().then(function (body) {
          if (!body || typeof body.data !== 'string') throw failure('failed');
          return GT.backupDecrypt(env.crypto, k.key, body.data).then(function (payload) {
            return { outcome: 'ok', payload: payload, updated: body.updated };
          });
        }, function () { throw failure('failed'); });
      });
    }).then(null, function (e) { return { outcome: outcomeOf(e) }; });
  };

  // -> 'deleted' (also when there was none), or an outcome above.
  GT.backupRemove = function (env, code) {
    if (!basics()) return settled('unsupported');
    return derive(env, code).then(function (k) {
      return post(env, 'backup/delete', { id: k.id }).then(function (res) {
        return res.ok || res.status === 404 ? 'deleted' : refused(res);
      });
    }).then(null, outcomeOf);
  };

  // What the parent is told. what = 'save' | 'restore' | 'delete'.
  GT.backupMessage = function (outcome, what) {
    if (outcome === 'saved') return 'Backed up';
    if (outcome === 'deleted') return 'Backup deleted. The block list on this TV is unchanged.';
    if (outcome === 'offline') {
      return what === 'restore' ? 'No connection. Your code is kept: press OK to try again.'
        : what === 'delete' ? 'No connection. The backup was not deleted.'
        : 'No connection. Not backed up.';
    }
    if (outcome === 'busy') return 'Too many tries. Wait a few minutes, then try again.';
    if (outcome === 'not-found') return 'No backup found for that code. Check each character against your note.';
    if (outcome === 'too-big') return 'The block list is too large to back up.';
    if (outcome === 'unsupported') return 'This TV cannot do backups.';
    if (outcome === 'no-random') return 'This TV cannot create a backup. It can still restore one.';
    if (outcome === 'damaged') return 'That backup could not be opened.';
    return what === 'restore' ? 'The backup service had a problem. Press OK to try again.'
      : 'The backup service had a problem. Try again later.';
  };

  // ---- Saving by itself after a change. state = { code, auto, hash, tried, retry } as kept on the TV; hash =
  // of what would be saved now. A failed try waits for its retry time unless the list has changed again. ----
  GT.backupDue = function (state, hash, now) {
    if (!state || !state.code || state.auto === false || hash === state.hash) return false;
    return hash !== state.tried || now >= (Number(state.retry) || 0);
  };
  // The service drops a backup nobody has used for over a year, and an unchanged list is never saved again: so
  // one that was last saved more than 30 days ago is saved once more. lastTry = when this was last tried since
  // the app started (0 = not yet): at most one try a start and a day, so a wrong clock cannot make a loop.
  GT.BACKUP_REFRESH = 30 * 24 * 60 * 60 * 1000;
  GT.backupRefreshDue = function (state, now, lastTry) {
    if (!state || !state.code || state.auto === false) return false;
    var saved = Number(state.saved);
    // Saved "in the future": the clock was once set far ahead, so the real age is unknown. Treated as due.
    var ahead = saved > now + 24 * 60 * 60 * 1000;
    if (!(saved > 0) || !(ahead || now - saved > GT.BACKUP_REFRESH)) return false;
    if (now < (Number(state.retry) || 0)) return false;
    return !lastTry || Math.abs(now - lastTry) >= 24 * 60 * 60 * 1000;
  };
  // How long to wait after a failed save.
  GT.backupWait = function (outcome) {
    var MINUTE = 60 * 1000;
    return outcome === 'too-big' || outcome === 'unsupported' || outcome === 'no-random' ? 24 * 60 * MINUTE : outcome === 'busy' ? 30 * MINUTE : 5 * MINUTE;
  };

  // ---- Typing with a remote: our own on-screen keyboard, in QWERTY order. Rows: 0 = what is typed (Left and Right
  // move the mark along it), 1 = the numbers, 2 to 4 = the letters as on a keyboard, 5 = the action keys, with
  // Delete and Clear all side by side (after Space, in word mode). Every edge wraps round.
  // Two modes. 'code': the 12-symbol backup code (letters I, L, O and U are not in it and are dimmed; the 12th
  // symbol completes it). 'text': a word or phrase of up to 24 characters, finished with the Add key.
  // It is our own drawing and takes every arrow itself: YouTube's list never moves underneath it.
  // state = { mode, entry, caret, row, col }; caret = the place the next symbol goes (entry.length = at the end). ----
  GT.KEYPAD = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  GT.KEYPAD_ACTIONS = { code: ['Delete', 'Clear all'], text: ['Shift', 'Space', 'Delete', 'Clear all', 'Add'] };
  var TEXT_MAX = 24;
  GT.keypadNew = function (entry, mode) {
    var text = mode === 'text', clean = '', i;
    if (text) {
      entry = String(entry || '');
      for (i = 0; i < entry.length && clean.length < TEXT_MAX; i++) if (/[A-Za-z0-9 ]/.test(entry.charAt(i))) clean += entry.charAt(i);
    } else {
      entry = GT.backupClean(entry);
      for (i = 0; i < entry.length && clean.length < 12; i++) if (ALPHABET.indexOf(entry.charAt(i)) !== -1) clean += entry.charAt(i);
    }
    return { mode: text ? 'text' : 'code', entry: clean, caret: clean.length, row: text ? 2 : 1, col: 0, shift: 0 };
  };
  // Whether a key can be used (code mode has no I, L, O or U).
  GT.keypadUsable = function (mode, ch) { return mode === 'text' || ALPHABET.indexOf(ch) !== -1; };
  // key = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' (arrows), 'OK', or a symbol from a number or letter button (' ' = space).
  // -> { state, submit }: submit = the code is complete / the word is added, take it now.
  GT.keypadKey = function (state, key) {
    var text = state.mode === 'text';
    var s = { mode: state.mode || 'code', entry: state.entry, caret: state.caret, row: state.row, col: state.col, shift: Number(state.shift) || 0 }, symbol = null;
    var actions = GT.KEYPAD_ACTIONS[s.mode];
    // The rows differ in length: a place past the end of this one is its last key.
    var length = function () { return s.row === 5 ? actions.length : s.row >= 1 ? GT.KEYPAD[s.row - 1].length : 0; };
    var clamp = function () { if (length() && s.col >= length()) s.col = length() - 1; };
    clamp();
    var full = function () { return s.entry.length === 12 && s.caret === 12; };
    if (key === 'UP' || key === 'DOWN') {
      s.row = (s.row + (key === 'UP' ? 5 : 1)) % 6;
      clamp();
    } else if (key === 'LEFT' || key === 'RIGHT') {
      var step = key === 'LEFT' ? -1 : 1;
      if (s.row === 0) s.caret = (s.caret + step + s.entry.length + 1) % (s.entry.length + 1);
      else s.col = (s.col + step + length()) % length();
    } else if (key === 'OK') {
      var action = s.row === 5 ? actions[s.col] : null;
      if (action === 'Clear all') {
        s.entry = '';
        s.caret = 0;
      } else if (action === 'Delete') {
        if (text) {
          if (s.caret > 0) {
            s.entry = s.entry.slice(0, s.caret - 1) + s.entry.slice(s.caret);
            s.caret--;
          }
        } else if (s.caret < s.entry.length) s.entry = s.entry.slice(0, s.caret) + s.entry.slice(s.caret + 1);
        else if (s.caret > 0) {
          // The marked character if one is marked, else the last one.
          s.entry = s.entry.slice(0, -1);
          s.caret--;
        }
      } else if (action === 'Shift') {
        // Once: the next letter is a capital. Again while it is waiting: stays on. Again while locked: off.
        s.shift = s.shift === 0 ? 1 : s.shift === 1 ? 2 : 0;
      } else if (action === 'Add') {
        return { state: s, submit: /\S/.test(s.entry) };
      } else if (action === 'Space') symbol = ' ';
      else if (s.row > 0) symbol = GT.KEYPAD[s.row - 1].charAt(s.col);
      else if (!text && full()) return { state: s, submit: true };
    } else if (String(key).length === 1) symbol = key;
    if (text && symbol) {
      // Letters follow Shift (a letter key on the remote is not a capital by itself); the word list is case-blind anyway.
      var letter = /[A-Za-z]/.test(symbol);
      symbol = String(symbol);
      if (letter) symbol = s.shift ? symbol.toUpperCase() : symbol.toLowerCase();
      if (!/[A-Za-z0-9 ]/.test(symbol)) symbol = null;
      // No space first, none twice, none at a place beside another.
      else if (symbol === ' ' && (!s.caret || s.entry.charAt(s.caret - 1) === ' ' || s.entry.charAt(s.caret) === ' ')) symbol = null;
      if (symbol && s.entry.length < TEXT_MAX) {
        s.entry = s.entry.slice(0, s.caret) + symbol + s.entry.slice(s.caret);
        s.caret++;
        if (letter && s.shift === 1) s.shift = 0;
      }
      return { state: s, submit: false };
    }
    if (symbol && ALPHABET.indexOf(symbol) === -1) symbol = null;
    if (!symbol) return { state: s, submit: false };
    // Complete already: OK asks again (after "no connection") without changing it.
    if (full()) return { state: s, submit: true };
    if (s.caret < s.entry.length) {
      // On a marked symbol: replace it, then back to the end, so a corrected code is checked at once.
      s.entry = s.entry.slice(0, s.caret) + symbol + s.entry.slice(s.caret + 1);
      s.caret = s.entry.length;
    } else {
      s.entry += symbol;
      s.caret = s.entry.length;
    }
    return { state: s, submit: full() };
  };
  // What the keypad shows: the code boxes (code mode) or the text (text mode), and the rows of keys, with the one
  // the remote is on.
  GT.keypadView = function (state) {
    var text = state.mode === 'text', boxes = [], i;
    if (!text) {
      for (i = 0; i < 12; i++) {
        boxes.push({ ch: state.entry.charAt(i), on: state.row === 0 && i === state.caret, next: state.row !== 0 && i === state.caret });
      }
    }
    var rows = GT.KEYPAD.map(function (line) { return line.split(''); }).concat([GT.KEYPAD_ACTIONS[text ? 'text' : 'code']]);
    return { text: text ? state.entry : null, caret: state.caret, textOn: text && state.row === 0, boxes: boxes,
      rows: rows.map(function (keys, r) {
        var at = Math.min(state.col, keys.length - 1);
        return keys.map(function (label, c) {
          var shifted = text && label === 'Shift' && Number(state.shift) > 0;
          // Letters show lowercase, capitals only while Shift (once) or Caps (locked) is on; code mode stays capitals.
          var shown = text && r >= 1 && r <= 3 && label.length === 1 && /[A-Z]/.test(label) && !Number(state.shift) ? label.toLowerCase() : label;
          return { label: shifted && state.shift === 2 ? 'Caps' : shown, active: shifted, on: state.row === r + 1 && c === at, off: r < 4 && !GT.keypadUsable(text ? 'text' : 'code', label) };
        });
      }) };
  };

  // ---- The PIN's number pad, laid out as on a phone, with Delete (its usual arrow) and Clear (C, as on a calculator) beside the 0. The fourth digit finishes.
  // state = { entry, row, col }; it opens on the 5. ----
  var PIN_ROWS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['Delete', '0', 'Clear']];
  GT.pinPadNew = function () { return { entry: '', row: 1, col: 1 }; };
  // key as in GT.keypadKey -> { state, submit }.
  GT.pinPadKey = function (state, key) {
    var s = { entry: state.entry, row: state.row, col: state.col };
    if (key === 'UP' || key === 'DOWN') s.row = (s.row + (key === 'UP' ? 3 : 1)) % 4;
    else if (key === 'LEFT' || key === 'RIGHT') s.col = (s.col + (key === 'LEFT' ? 2 : 1)) % 3;
    else {
      var symbol = key === 'OK' ? PIN_ROWS[s.row][s.col] : key;
      if (symbol === 'Delete') s.entry = s.entry.slice(0, -1);
      else if (symbol === 'Clear') s.entry = '';
      else if (/^[0-9]$/.test(symbol) && s.entry.length < 4) {
        s.entry += symbol;
        return { state: s, submit: s.entry.length === 4 };
      }
    }
    return { state: s, submit: false };
  };
  // For GT.keypadDraw: a dot for each digit given, never the digit.
  GT.pinPadView = function (state) {
    var boxes = [];
    for (var i = 0; i < 4; i++) boxes.push({ ch: i < state.entry.length ? '\u25cf' : '', on: false, next: i === state.entry.length });
    return { pin: true, text: null, boxes: boxes, rows: PIN_ROWS.map(function (keys, r) {
      return keys.map(function (label, c) { return { label: label, active: false, on: state.row === r && state.col === c, off: false }; });
    }) };
  };

  // The arrow with a cross that phones have for "delete the last one", in the colour of the key's text.
  function deleteIcon(doc) {
    var part = function (name, values) {
      var node = doc.createElementNS('http://www.w3.org/2000/svg', name);
      for (var k in values) node.setAttribute(k, values[k]);
      return node;
    };
    var icon = part('svg', { viewBox: '0 0 24 24', width: '1.25em', height: '1.25em', fill: 'none', stroke: 'currentColor',
      'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    // Not as an attribute: the page's security policy refuses that.
    if (icon.style) icon.style.verticalAlign = 'middle';
    icon.appendChild(part('path', { d: 'M8.5 5H20a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19H8.5L2.5 12z' }));
    icon.appendChild(part('path', { d: 'M11.5 9.2l5.6 5.6M17.1 9.2l-5.6 5.6' }));
    return icon;
  }

  // Draws the view over the app. unit = 1% of the screen width, in pixels. Returns the element.
  GT.keypadDraw = function (doc, view, title, hint, unit) {
    var BR = GT.BRAND;
    var el = function (parent, style, text) {
      var node = doc.createElement('div');
      for (var k in style) node.style[k] = typeof style[k] === 'number' ? Math.round(style[k] * unit) + 'px' : style[k];
      if (text) node.textContent = text;
      if (parent) parent.appendChild(node);
      return node;
    };
    // No flexbox: the TV shrank flex items to their text. Every key is an inline block with its size spelled out.
    var line = function (parent, extra) {
      return el(parent, { display: 'block', whiteSpace: 'nowrap', textAlign: 'center', marginTop: extra || 0.7 });
    };
    var box = function (parent, text, width, on, edge) {
      var node = el(parent, { display: 'inline-block', boxSizing: 'border-box', verticalAlign: 'top', width: width,
        minWidth: width, height: 4.4, marginLeft: 0.35, marginRight: 0.35, borderRadius: 0.6, textAlign: 'center',
        overflow: 'hidden', fontSize: text.length > 1 ? 1.7 : 2.3 }, text);
      // Every box has a border of the same width, so nothing moves when the highlight does.
      var border = Math.max(2, Math.round(0.25 * unit));
      node.style.borderStyle = 'solid';
      node.style.borderWidth = border + 'px';
      node.style.borderColor = edge ? BR.accentLight : on ? BR.text : BR.surface;
      node.style.lineHeight = (Math.round(4.4 * unit) - 2 * border) + 'px';
      node.style.backgroundColor = on ? BR.text : BR.surface;
      node.style.color = on ? BR.bg : BR.text;
      return node;
    };
    var root = el(null, { display: 'block', position: 'fixed', left: '0', top: '0', right: '0', bottom: '0',
      zIndex: '2147483646', paddingTop: 4, backgroundColor: BR.bg, color: BR.text,
      fontFamily: 'Roboto, sans-serif', textAlign: 'center' });
    root.id = 'guardiantube-keypad';
    el(root, { fontSize: 2.6, fontWeight: 'bold' }, title);
    el(root, { fontSize: 1.6, marginTop: 0.8, marginLeft: 15, marginRight: 15, color: BR.muted }, hint);
    var code = line(root, 2);
    if (view.text !== null) {
      // The word being typed, with a bar at the place the next letter goes.
      var shown = view.text.slice(0, view.caret) + '|' + view.text.slice(view.caret);
      box(code, shown, 52, view.textOn, !view.textOn).style.fontSize = Math.round(2.3 * unit) + 'px';
    } else view.boxes.forEach(function (b, i) {
      if (!view.pin && (i === 4 || i === 8)) el(code, { display: 'inline-block', verticalAlign: 'top', width: 2, lineHeight: 4.4, fontSize: 2.3 }, '-');
      box(code, b.ch, 3.8, b.on, b.next);
    });
    // The TV's browser shows nothing for a drawn key, neither as SVG nor as shapes: there the key has letters.
    var draws = typeof window === 'object' && !!window.GuardianTubeTouch;
    view.rows.forEach(function (keys, r) {
      var row = line(root, r === 0 || r === 4 ? 2 : 0.7);
      keys.forEach(function (k) {
        var icon = view.pin && k.label === 'Delete', name = view.pin && k.label.length > 1 ? k.label : '';
        // One size for all the keys of the number pad.
        var label = icon ? (draws ? '' : 'Del') : name === 'Clear' ? 'C' : k.label;
        var node = box(row, label, view.pin ? 5 : k.label === 'Space' ? 16 : k.label.length > 1 ? 10 : 5, k.on, false);
        if (icon && draws) { node.style.fontSize = Math.round(2.3 * unit) + 'px'; node.appendChild(deleteIcon(doc)); }
        if (name && node.setAttribute) { node.setAttribute('role', 'button'); node.setAttribute('aria-label', name); }
        if ((k.label === 'Add' || k.active) && !k.on) node.style.backgroundColor = k.active ? BR.accentStrong : BR.accent;
        if (k.active) node.style.borderColor = BR.accentPale;
      });
    });
    el(root, { fontSize: 1.4, marginTop: 1.8, color: BR.muted }, view.pin ? 'Press Back to close.' : view.text !== null ? 'Press Back to close without adding.' : 'Press Back to close. What you have typed is kept.');
    return root;
  };
})();

if (typeof module === 'object') module.exports = GT;

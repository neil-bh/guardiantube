// SPDX-License-Identifier: GPL-3.0-only
// Anonymous usage counts. At most once a day the TV tells the service "count me": the app version, the TV's software
// version, and whether this is its first count ever, this week or this month. The TV works that out from the dates it
// keeps here; no ID of any kind is sent, so the service can only add to totals. Once a month it also says which features are
// on. Nothing is sent until a day
// after a parent's profile first has the app open; the About screen says so, and a parent can switch it off. ES5 plus promises.
var GT = typeof GT === 'object' ? GT : require('./pool.js');

(function () {
  // { told, all, off, day, week, month, features, next, room }: told = when a parent's profile first had the app open, or true once a parent has
  // switched it on by hand; off = switched off; and when it was last counted.
  // all = started (or switched on) under the one switch that covers both counts. A TV that started before it was told that
  // feature counts were off, so it sends none until a parent switches sharing off and on again.
  // On this TV only.
  var KEY = 'yt-guardian-count';
  var HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
  // A TV that has not set its clock yet must not be counted under a wrong date.
  var SANE = 1798329600000; // 27 Dec 2026

  function record(store) {
    try {
      var r = GT.rawParse(store.getItem(KEY) || '{}');
      return r && typeof r === 'object' && !Array.isArray(r) ? r : {};
    } catch (e) { return {}; }
  }
  function keep(store, rec) {
    try { store.setItem(KEY, JSON.stringify(rec)); return true; } catch (e) { return false; }
  }
  // Days, weeks and months are UTC, as on the service: a count then lands in the period the TV meant, wherever the TV is.
  function dayOf(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function weekOf(ms) { return dayOf(ms - (new Date(ms).getUTCDay() + 6) % 7 * DAY); } // the Monday

  // The switch is kept in one place, with the dates: if that record is lost or damaged, the TV counts as not started yet
  // and sends nothing.
  GT.countOff = function (store) { return record(store).off === true; };
  // A "no" that cannot be written down (no room) takes the whole record away instead, so an older "yes" cannot stand.
  GT.countAnswer = function (store, yes) {
    var r = record(store);
    r.told = true;
    if (yes) { delete r.off; r.all = true; } else r.off = true;
    if (keep(store, r)) return true;
    if (!yes) { try { store.removeItem(KEY); } catch (e) { /* no storage at all */ } }
    return false;
  };
  // The About screen says that the TV is counted. Counting begins 24 hours after a parent's profile first has the app
  // open, so there is time to switch it off first. Notes the start once; true = noted now.
  GT.countStart = function (store, now) {
    var r = record(store);
    if (!(now >= SANE) || r.told || r.off === true) return false;
    r.told = now;
    r.all = true;
    return keep(store, r);
  };
  // Four yes/no answers and a rough size: never a channel, a word or a profile.
  GT.countFeatures = function (settings, device, backupOn) {
    var some = function (o) { return !!o && Array.isArray(o.words) && o.words.length > 0; };
    var size = function (o) { return ((o && Array.isArray(o.block) && o.block.length) || 0) + ((o && Array.isArray(o.blockNames) && o.blockNames.length) || 0); };
    var kids = device.profiles || {}, names = Object.keys(kids), n = size(device);
    names.forEach(function (k) { n += size(kids[k]); });
    return { share: settings.share === true, words: some(device) || names.some(function (k) { return some(kids[k]); }),
      backup: backupOn === true, shorts: device.shorts !== true, blocks: n === 0 ? '0' : n < 10 ? '1-9' : n < 50 ? '10-49' : '50+' };
  };
  GT.tizenVersion = function (agent) { var m = /Tizen (\d{1,2}\.\d)/.exec(String(agent || '')); return m ? m[1] : ''; };

  // env = { store, settings, device, backupOn, fetch, now, version, agent }. Resolves to 'counted', 'off', 'not-started', 'not-due' or
  // 'failed'; never rejects. A failure is tried again after an hour; a refusal by the service, the next day.
  GT.countSend = function (url, env) {
    var now = env.now, rec = record(env.store), done = function (how) { return Promise.resolve(how); };
    if (rec.off === true) return done('off');
    if (!rec.told) return done('not-started');
    // Noted by a clock that was ahead: the day runs from now.
    if (rec.told !== true && !(rec.told <= now)) { rec.told = now; keep(env.store, rec); return done('not-due'); }
    var today = dayOf(now), week = weekOf(now), month = today.slice(0, 7), next = Number(rec.next) || 0;
    if (now < SANE || rec.day === today || (rec.told !== true && now - rec.told < DAY) || (next > now && next - now <= DAY)) return done('not-due');
    var body = { client: 'guardiantube', version: env.version, first: !rec.day, week: rec.week !== week, month: rec.month !== month };
    var tizen = GT.tizenVersion(env.agent);
    if (tizen) body.tizen = tizen;
    var withFeatures = (rec.all === true || env.settings.sendFeatures === true) && rec.features !== month;
    if (withFeatures) body.features = GT.countFeatures(env.settings, env.device, env.backupOn);
    // Written before asking, so a restart cannot send it twice at once; no room to write it down: not sent at all. `room`
    // holds the space the dates will need, so that writing them afterwards cannot fail.
    rec.next = now + HOUR;
    rec.room = new Array(121).join('-');
    if (!keep(env.store, rec)) return done('failed');
    var asked;
    try {
      asked = env.fetch(url.replace(/\/$/, '') + '/api/v1/count', { method: 'POST', credentials: 'omit',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    } catch (e) { return done('failed'); }
    return asked.then(function (r) {
      var now2 = record(env.store);
      delete now2.room;
      if (!r.ok) {
        if (r.status >= 400 && r.status < 500) { now2.next = now + DAY; keep(env.store, now2); }
        return 'failed';
      }
      delete now2.next;
      now2.day = today; now2.week = week; now2.month = month;
      if (withFeatures) now2.features = month;
      keep(env.store, now2);
      return 'counted';
    }).then(null, function () { return 'failed'; });
  };

})();

if (typeof module === 'object') module.exports = GT;

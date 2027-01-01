// SPDX-License-Identifier: GPL-3.0-only
// The first set-up on a new TV, one step at a time: the parent signs in, chooses the PIN, adds a child. YouTube's own pages
// stay as they are: the QR code and "Who's watching" only get a line of ours above them. The steps between are YouTube's
// own kind of menu, so the arrows, OK and Back work as everywhere. A TV that is set up already never sees any of it. ES5.
var GT = typeof GT === 'object' ? GT : require('./panel.js');

(function () {
  // The line above YouTube's own page. on = 'code' (the page with the QR code), 'kid' (the same, to make a child's account)
  // or 'who' ("Who's watching"); name = the child that was chosen there, '' when it is not known;
  // remote = YouTube offers the sign-in with the remote: { mail: the child's address or '' }.
  GT.setupLine = function (stage, on, name, remote) {
    if (!stage) return null;
    var first = stage === 'start' || stage === 'parent', step = first ? 1 : stage === 'pin' ? 2 : stage === 'end' ? 4 : 3;
    // Between two pages, and beside a menu of ours: the line stays, so that it is one set-up from start to end.
    // Signed in while the page with the code is still up, or all done: no word about a child's account now.
    if (on === 'wait' || on === 'code' && (stage === 'pin' || stage === 'end')) return { step: step, text: 'One moment\u2026' };
    if (on === 'menu') {
      return { step: step, text: step === 1 ? 'A parent goes first.' : step === 2 ? 'So that only you can change the settings.'
        : step === 4 ? 'That was all.' : stage === 'child' ? 'Your child can watch now.' : 'Each child gets a profile with rules of its own.' };
    }
    if (on === 'who') return { step: step, text: stage === 'end' ? 'Choose who is watching.' : first || stage === 'pin' ? 'Choose your own picture. Not there? Choose "Add account".' : 'Choose your child\'s picture. Not there? Choose "Add account" (+) and sign in as your child.' };
    if (first) return { step: step, text: 'Parent, sign in first. Use your own account, not your child\'s.' };
    if (on === 'kid') return { step: step, text: 'A new account for your child: sign in on your phone as the parent.' };
    if (remote) {
      return { step: step, text: (name ? 'Now ' + name + '\'s turn.' : 'Now your child\'s turn.') + ' Choose "Sign in with your remote" and type ' + (remote.mail || (name ? name + '\'s' : 'your child\'s') + ' email address') + '.' };
    }
    return { step: step, text: name ? 'Now ' + name + '\'s turn. On your phone, use ' + name + '\'s account, not yours.' : 'Now your child\'s turn. On your phone, use your child\'s account, not yours.' };
  };

  GT.SETUP_STEPS = ['1. Sign in', '2. Choose a PIN', '3. Add a child'];
  // The menu for a step: title, line under it, rows. tried = the child whose sign-in was not finished ('?' without a name).
  GT.setupMenu = function (stage, name, tried) {
    var row = function (title, act, subtitle) { return { title: title, subtitle: subtitle, command: { setup: act } }; };
    if (stage === 'parent') {
      return { title: 'Parent, it is your turn', subtitle: 'First-time set-up, step 1 of 3', rows: [
        row('Go to my profile\u2026', 'pick', 'Only a parent can choose the PIN'), row('Not now', 'later')] };
    }
    if (stage === 'pin') {
      return { title: 'Choose your PIN', subtitle: 'First-time set-up, step 2 of 3', rows: [
        row('Choose a PIN\u2026', 'pin', 'It keeps the settings to yourself'), row('Not now', 'later')] };
    }
    if (stage === 'family') {
      var who = tried === '?' ? 'Your child' : tried;
      return { title: who ? who + ' is not added yet' : 'Add your child', subtitle: 'First-time set-up, step 3 of 3', rows: [
        row(who ? 'Try again\u2026' : 'Add a child\'s profile\u2026', 'pick', 'Have their email address and password ready'), row('Skip and finish', 'end')] };
    }
    if (stage === 'child') {
      return { title: name ? name + ' is signed in' : 'Your child is signed in', subtitle: 'GuardianTube\'s rules are on', rows: [
        row('Finish', 'end'), row('Add another child\u2026', 'pick')] };
    }
    return { title: 'All set', subtitle: 'First-time set-up is finished. The strictest rules are on until you change them', rows: [
      row('Start watching', 'done'), row('Choose what is allowed\u2026', 'rules', 'Age preset, words and Shorts')] };
  };

  if (typeof window !== 'object' || !window.document || !window.guardianTube) return;
  // The phone and tablet version has a set-up of its own.
  if (window.GuardianTubeTouch) return;

  var doc = window.document, family = typeof GT_FAMILY === 'object' ? GT_FAMILY : null;
  // Kept: 'start' until there is a PIN ('came' = a child was there first, 'wait' = and the parent said not now), then
  // 'family|' and who the parent is, 'end' for the last words, 'done'.
  var KEPT = 'yt-guardian-setup', LATER = 'yt-guardian-setup-later', NAME = 'yt-guardian-setup-name';
  var BACK = { 27: 1, 461: 1, 10009: 1, 8: 1 };
  // open = the step whose menu is up; quiet = nothing of ours before this time; lost = how often a menu went by itself.
  var open = '', openAt = 0, quiet = 0, pressed = 0, lost = 0, asked = 0, plain = false, tried = '', line = null, swallow = false, mine = false, last = '', before = '', gone = 0, left = 0, since = Date.now();

  function identity() { return GT.identity(window.localStorage.getItem(GT.identityKey)); }
  function run(command) {
    for (var key in window._yttv || {}) {
      var it = window._yttv[key] && window._yttv[key].instance;
      if (it && it.resolveCommand) { it.resolveCommand(command); return true; }
    }
    return false;
  }
  function onScreen(name) {
    var at = doc.querySelector(name);
    return at && at.getBoundingClientRect().width > 1 ? at : null;
  }
  // Choosing the PIN opens the settings for ten minutes, and the remote goes to the child next: shut at every step.
  function shut() { GT.lock(window.sessionStorage); }
  // After a press in a menu of ours: YouTube drops a menu that opens while the key is still down.
  function busy(time) { pressed = Date.now(); quiet = Math.max(quiet, pressed + time); }

  // '' (none, or put off), 'start' (nobody is signed in), 'parent' (a child came first), 'pin', 'family', 'child' or 'end'.
  function stage() {
    try {
      var kept = window.localStorage.getItem(KEPT) || '';
      if (kept === 'done') return '';
      var early = !kept || /^(start|came|wait)$/.test(kept), rules = early ? GT.loadSettings(window.localStorage, family) : null, who = identity();
      var kid = GT.isChild(who.type), adult = who.type === 'CORE_ID';
      // New = no settings, no PIN and nobody signed in. A TV in use on the default rules is not new.
      if (!kept) window.localStorage.setItem(KEPT, kept = rules.fresh === true && !rules.hasPin && !kid && !adult ? 'start' : 'done');
      if (kept === 'done') return '';
      if (early && rules.hasPin && adult) window.localStorage.setItem(KEPT, kept = kept === 'start' ? 'family|' + who.key : 'end');
      if (window.sessionStorage.getItem(LATER)) return '';
      if (!kid && !adult) return 'start';
      if (kept === 'end') return 'end';
      if (kept.indexOf('family') === 0) return !kid && kept === 'family|' + who.key ? 'family' : 'child';
      if (rules.hasPin) return '';
      if (adult) return 'pin';
      if (kept === 'start') window.localStorage.setItem(KEPT, kept = 'came');
      return kept === 'wait' ? '' : 'parent';
    } catch (e) { return ''; }
  }

  function reason() {
    try { return doc.querySelector('ytlr-url-sign-in-renderer').__instance.props.data.identityActionContext || {}; } catch (e) { return {}; /* YouTube changed */ }
  }
  // beside = a menu of ours is open: it fills the right side of the screen, and the line stays clear of it.
  function draw(say, beside) {
    var text = say ? say.step + '|' + say.text + (beside ? '|' : '') : '';
    if ((line ? line.gtText : '') === text && (!line || line.parentNode)) return;
    if (line && line.parentNode) line.parentNode.removeChild(line);
    line = null;
    if (!say || !doc.body) return;
    line = doc.createElement('div');
    line.id = 'guardiantube-setup';
    line.gtText = text;
    line.style.cssText = 'position:fixed;left:0;right:' + (beside ? '38%' : '0') + ';top:0;z-index:2147483000;padding:0.4em 1em;text-align:center;pointer-events:none;' +
      'background:' + GT.BRAND.bg + ';color:' + GT.BRAND.text + ';border-bottom:3px solid ' + GT.BRAND.accentLight + ';font-size:' + Math.round(window.innerWidth * 0.0165) + 'px;line-height:1.3';
    var add = function (tag, words, css) {
      var node = doc.createElement(tag);
      node.textContent = words;
      node.style.cssText = css;
      line.appendChild(node);
    };
    add('span', 'First-time set-up', 'font-weight:bold;margin-right:0.8em');
    GT.SETUP_STEPS.forEach(function (words, i) {
      var on = i + 1 === say.step;
      add('span', words, 'display:inline-block;margin:0 0.2em;padding:0 0.6em;border-radius:0.7em;' +
        (on ? 'font-weight:bold;background:' + GT.BRAND.accentLight + ';color:' + GT.BRAND.bg : 'color:' + (i + 1 < say.step ? GT.BRAND.accentLight : GT.BRAND.muted)));
    });
    add('div', say.text, 'margin-top:0.2em');
    doc.body.appendChild(line);
  }

  // Known addresses, only in memory, for the line above YouTube's page. Two of the same name: neither.
  var mails = {};
  function plainName(name) { return String(name || '').trim().replace(/[\s(\-]*supervised[\s)\-]*$/i, ''); }
  function words(t) { return String(t ? t.simpleText || (t.runs || []).map(function (r) { return r.text; }).join('') : '').trim(); }
  GT.accountSeen = function (item) {
    var name = plainName(words(item && item.accountName)), mail = words(item && item.accountByline);
    if (!name) return;
    if (!/^[\w.+\-]{1,64}@[\w\-]+(\.[\w\-]+)+$/.test(mail) || /(plusgoogle|glimitedaccount)\.com$/i.test(mail)) mail = '';
    mails[name] = mails.hasOwnProperty(name) && mails[name] !== mail ? '' : mail;
  };
  // YouTube's own "Sign in with your remote" goes to Google's page with a keyboard, and comes back by itself, also after Back.
  // A phone offers its own accounts for the code, and a child's would have to be added to the phone.
  function canRemote() {
    var env = window.environment;
    return !!(env && env.flags && env.flags.enable_direct_sign_in);
  }

  function show(now) {
    var say = GT.setupMenu(now, window.sessionStorage.getItem(NAME) || '', tried);
    if (!run(GT.popup(say.title, say.subtitle, say.rows, 0, false, 'guardiantube-setup'))) return;
    shut();
    open = now;
    openAt = Date.now();
  }
  function close() {
    open = '';
    run({ signalAction: { signal: 'POPUP_BACK' } });
  }
  function put(now) {
    tried = '';
    window.localStorage.setItem(KEPT, now);
  }
  // Not now, or Back: each step is offered once. The settings can do all of it later.
  function skip(now) {
    shut();
    put(now === 'parent' ? 'wait' : now === 'family' ? 'end' : 'done');
    if (now === 'end') window.guardianTube.setupDone(false);
  }
  // This command asks YouTube who is in the family first; the plainer one shows only "Add account".
  function pick() {
    window.sessionStorage.removeItem(NAME);
    tried = '';
    mine = true;
    shut();
    asked = Date.now();
    plain = false;
    busy(15000);
    run({ signalAction: { signal: 'CONFIRM_ACCOUNT_STATUS' } });
  }

  // What a row does (panel.js passes it on).
  window.guardianTube.setupStep = function (act) {
    var now = open || stage();
    // Always: YouTube may have lost the close that came before.
    close();
    lost = 0;
    busy(1500);
    shut();
    if (act === 'later') return skip(now);
    if (act === 'end') return put('end');
    if (act === 'done' || act === 'rules') put('done');
    if (act === 'done') return window.guardianTube.setupDone(false);
    window.setTimeout(act === 'pin' ? window.guardianTube.choosePin : act === 'rules' ? function () { window.guardianTube.setupDone(true); } : pick, 400);
  };
  // The set-up says it all: no "New install" messages over it.
  window.guardianTube.settingUp = function () {
    var now = stage();
    return !!now && (now !== 'start' || !!onScreen('ytlr-url-sign-in-renderer') || !!onScreen('ytlr-account-selector'));
  };

  function tick() {
    var now = stage(), code = now && onScreen('ytlr-url-sign-in-renderer'), who = now && !code && onScreen('ytlr-account-selector');
    // At once, whatever is on screen: the parent's ten minutes are not the child's.
    if (now === 'child' && last !== now) shut();
    // The step is done: YouTube has changed the profile, so there is nothing more to wait for but the key.
    if (now !== last && last) { quiet = Math.min(quiet, pressed + 1500); since = Date.now(); }
    last = now;
    if (code || who) {
      if (code && !gone) before = now;
      gone = code ? Date.now() : 0;
      since = Date.now();
      open = '';
      asked = 0;
      var why = code ? reason() : {}, kid = /KIDS_FLOW|families\.youtube/.test(why.secondScreenRedirectUrl || '');
      // Only one of the family has a name here: "Add account" was no name.
      var name = code && why.isFamilyGroupSignedOutConversion ? window.sessionStorage.getItem(NAME) || '' : '';
      if (code && !name) window.sessionStorage.removeItem(NAME);
      // A kid account that was made on the phone may be ready although nobody signed in with it here.
      if (code && now === 'family') tried = kid ? '' : name || '?';
      // Signed in: YouTube takes a few seconds to change the profile.
      quiet = Date.now() + (code ? (now === before ? 8000 : 0) : 3000);
      return draw(GT.setupLine(now, code ? (kid ? 'kid' : 'code') : 'who', name, code && canRemote() && { mail: name && mails.hasOwnProperty(name) ? mails[name] : '' }));
    }
    var over = onScreen('ytlr-overlay-section-renderer'), coming = gone && gone - left > 1500 && Date.now() - gone < 8000;
    if (!coming) gone = 0;
    // Nothing of the set-up on screen for a moment: say that it goes on. After a sign-in YouTube starts again, which takes a TV
    // many seconds; but not for ever, should the menu have no chance to come.
    var wait = now && !over && !doc.getElementById('guardiantube-keypad') && String(window.location.hash).indexOf('/watch') === -1 &&
      (now === 'start' ? coming : Date.now() - since < 30000);
    draw(open && over ? GT.setupLine(now, 'menu') : wait ? GT.setupLine(now, 'wait') : null, open && over);
    if (!asked) mine = false;
    if (now === 'child' || now === 'end') tried = '';
    if (asked && !plain && Date.now() - asked > 10000) { plain = true; run({ startAccountSelectorCommand: {} }); }
    if (open) {
      if (open !== now) return close();
      // Gone although nobody closed it: again, but not for ever.
      if (!over && Date.now() - openAt > 4000) { open = ''; if (++lost > 2) window.sessionStorage.setItem(LATER, '1'); }
      return;
    }
    if (!now || now === 'start' || over || Date.now() < quiet || doc.getElementById('guardiantube-keypad')) return;
    if (String(window.location.hash).indexOf('/watch') !== -1 || !doc.querySelector('ytlr-guide-response')) return;
    // "PIN to open a parent's profile" (panel.js) asks first.
    if (identity().type === 'CORE_ID' && !window.sessionStorage.getItem('yt-guardian-parent-open') && GT.loadSettings(window.localStorage, family).parentPin === true) return;
    show(now);
  }

  window.addEventListener('keydown', function (e) {
    if (e.isTrusted === false) return;
    // The page with the code lies over "Who's watching": there OK and Back are YouTube's.
    var picker = !onScreen('ytlr-url-sign-in-renderer') && onScreen('ytlr-account-selector'), who = stage() && picker;
    if (picker && e.keyCode === 13) {
      // YouTube does not say on the next page whose account it wants.
      var one = picker.querySelector('ytlr-carousel-account.zylon-focus') || picker.querySelector('ytlr-carousel-account .zylon-focus');
      if (one && one.closest) one = one.closest('ytlr-carousel-account') || one;
      var text = one ? plainName((one.querySelector('yt-formatted-string') || one).textContent) : '';
      if (text && text.length < 30) window.sessionStorage.setItem(NAME, text);
      else window.sessionStorage.removeItem(NAME);
    }
    if (!BACK[e.keyCode]) return;
    // Left by hand: no sign-in is coming.
    if (stage() === 'start' && onScreen('ytlr-url-sign-in-renderer')) left = Date.now();
    // Back does nothing in "Who's watching" when it was opened by us.
    if (who && mine && !onScreen('ytlr-overlay-section-renderer')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      swallow = true;
      if (!e.repeat) run({ signalAction: { signal: 'HISTORY_BACK' } });
      return;
    }
    // YouTube closes the menu itself.
    if (!open) return;
    skip(open);
    open = '';
    busy(1500);
  }, true);
  window.addEventListener('keyup', function (e) {
    if (!swallow || !BACK[e.keyCode]) return;
    swallow = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  stage();
  window.setInterval(tick, 250);
})();

if (typeof module === 'object') module.exports = GT;

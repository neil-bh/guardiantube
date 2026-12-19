// SPDX-License-Identifier: AGPL-3.0-only
// Pages for reviewer accounts: /apply (public), /reset (one-time link), /moderate/account (change password) and
// /moderate/moderators (owner). The script is plain text: no backticks or dollar-braces inside it, textContent only.

const wrap = (page, inner) => '<div id="acc" data-page="' + page + '">' + inner + '</div><noscript><p class="card warn">This page needs JavaScript.</p></noscript>';

export const APPLY_MAIN = wrap('apply',
  '<p class="lead">GuardianSupportBlock is run by volunteers. A reviewer looks at what parents report and decides what goes on the shared list. ' +
  'If you would like to help, ask to join. The owner reads every request.</p>' +
  '<div class="two"><div class="panel"><h2>What the role involves</h2><ul>' +
  '<li>Looks at reported channels and videos and decides: block, do not block, or skip.</li>' +
  '<li><strong>Time:</strong> about 15 to 30 minutes in a sitting. There is no rota and no minimum; do it when it suits you, and stop whenever you like.</li>' +
  '<li><strong>What you will see:</strong> the queue can contain sexual, violent and self-harm material, because that is what parents report. You must be <strong>18 or over</strong>.</li>' +
  '<li>Follows the <a href="/guidelines">guidelines</a> and the <a href="/moderators/handbook">reviewer handbook</a>: children\'s safety first, never personal taste.</li>' +
  '<li>Is named in the History log next to every decision, so the work can be checked.</li></ul></div>' +
  '<div class="panel"><h2>Code of conduct</h2><ul><li>Be fair, kind and careful. A label says what is on the screen, not what a person is like. The full <a href="/code-of-conduct">code of conduct</a> is public.</li>' +
  '<li>Never share what you see in the queue, and never include a child\'s details anywhere.</li>' +
  '<li>You can undo your own decision for 24 hours; the owner can undo any decision, and can suspend a reviewer who does not follow the rules.</li></ul></div></div>' +
  '<div class="panel"><h2>How you hear back</h2><p>The owner decides. If you gave a way to reach you, the owner will use it to send your invite link; if not, there is no way to tell you, so give one. ' +
  'Nothing is sent automatically and there is no email. We aim to answer within 14 days; it is one volunteer, so it is an aim and not a promise.</p>' +
  '<p>If you are approved, the contact detail you gave is kept on your reviewer account while it is active, where only the owner can see it. It is removed 90 days after the account is paused, or sooner if you ask. The reason for a pause is kept. If you are not approved, it is deleted with the decision.</p></div>' +
  '<form id="apply" class="card form" novalidate><h2>Ask to become a reviewer</h2>' +
  '<label>Username you would like <input name="username" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_-]{3,20}" autocomplete="off" autocapitalize="none" spellcheck="false">' +
  '<span class="hint">3 to 20 letters, numbers, - or _. This is what you sign in with.</span></label>' +
  '<label>Name to show <input name="displayName" required minlength="2" maxlength="40" autocomplete="nickname"><span class="hint">Shown to other reviewers, in the header and in History. A first name or nickname is fine.</span></label>' +
  '<label>Why would you like to help? <textarea name="reason" required minlength="10" maxlength="500" rows="5"></textarea><span class="hint">A few sentences, 500 characters at most.</span></label>' +
  '<label>How the owner can reach you <input name="contact" maxlength="200" autocomplete="off"><span class="hint">Not required, but without one there is no way to send you your invite link or to tell you the answer, so we advise giving one. You do not have to give one. We do not ask for an email and never publish this.</span></label>' +
  '<div class="trap" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>' +
  '<label class="check"><input type="checkbox" name="adult" required><span>I am 18 or over and understand the queue can contain disturbing material.</span></label>' +
  '<label class="check"><input type="checkbox" name="conduct" required><span>I have read the <a href="/code-of-conduct">code of conduct</a>, the <a href="/guidelines">guidelines</a> and the <a href="/moderators/handbook">handbook</a>.</span></label>' +
  '<button type="submit" class="primary">Send my request</button><p id="result" role="status"></p></form>' +
  '<p class="note">We keep your request until the owner decides it. We then delete it 90 days after the decision, or after 60 days if it is never decided. We store no email and no network address with it. See <a href="/privacy">Privacy</a>.</p>');

export const RESET_MAIN = wrap('reset',
  '<p class="lead" id="reset-lead">Checking your link...</p>' +
  '<form id="reset" class="card form" hidden><h2 id="reset-title">Choose a password</h2>' +
  '<label>New password <input name="password" type="password" minlength="10" maxlength="200" autocomplete="new-password" required><span class="hint">At least 10 characters. A few words together is good.</span></label>' +
  '<label>Type it again <input name="again" type="password" minlength="10" maxlength="200" autocomplete="new-password" required></label>' +
  '<button type="submit" class="primary">Set password</button><p id="result" role="status"></p></form>' +
  '<p id="done" hidden><a class="btn" href="/moderate">Sign in</a></p>');

export const ACCOUNT_MAIN = wrap('account',
  '<p class="lead" id="who"></p><p id="signedout" class="card" hidden>You are not signed in. <a href="/moderate">Sign in</a> first.</p>' +
  '<form id="password" class="card form" hidden><h2>Change my password</h2>' +
  '<label>Current password <input name="old" type="password" autocomplete="current-password" required></label>' +
  '<label>New password <input name="password" type="password" minlength="10" maxlength="200" autocomplete="new-password" required><span class="hint">At least 10 characters, and not containing your username.</span></label>' +
  '<label>Type the new one again <input name="again" type="password" minlength="10" maxlength="200" autocomplete="new-password" required></label>' +
  '<button type="submit" class="primary">Change password</button><p id="result" role="status"></p>' +
  '<p class="note">Changing it signs you out everywhere else. Forgotten it? Ask the owner for a reset link from the sign-in page.</p></form>' +
  '<p id="owner-note" class="card" hidden>You are the owner. Your password is set with <code>tools/pool-set-password</code>, not here.</p>');

export const MODERATORS_MAIN = wrap('moderators',
  '<p id="denied" class="card warn" hidden></p>' +
  '<p id="notice" class="card" role="status" hidden></p>' +
  '<p id="alerts" class="card warn" role="status" hidden></p>' +
  '<div id="linkbox" class="card linkbox" hidden><h2 id="linktitle"></h2><p>Send this link to the person yourself (a message, in person). It is shown <strong>only now</strong> and works once.</p>' +
  '<div class="copyrow"><input id="linkvalue" readonly aria-label="One-time link"><button type="button" id="copy">Copy</button></div><p id="linknote" class="note"></p></div>' +
  '<section id="requests" class="card" hidden><h2>Password reset requests</h2><div id="requests-list"></div></section>' +
  '<section class="card"><h2>Applications <span class="count" id="n-apps"></span></h2><div id="apps"></div></section>' +
  '<section class="card"><h2>Reviewers <span class="count" id="n-mods"></span></h2><div class="scroll"><table id="mods"><thead><tr><th>Name</th><th>Username</th><th>Status</th><th>Last sign-in</th><th>Joined</th><th>Contact</th><th></th></tr></thead><tbody></tbody></table></div></section>' +
  '<form id="create" class="card form"><h2>Add a reviewer</h2><p class="note">Makes the account and a one-time invite link (valid 3 days). They choose their own password.</p>' +
  '<div class="two"><label>Username <input name="username" required minlength="3" maxlength="20" pattern="[a-z0-9_-]{3,20}" autocomplete="off" autocapitalize="none"></label>' +
  '<label>Name to show <input name="displayName" required minlength="2" maxlength="40" autocomplete="off"></label></div>' +
  '<button type="submit" class="primary">Create and make an invite link</button><p id="result" role="status"></p></form>');

export const ACCOUNTS_STYLE = String.raw`
.mod .form label { display: block; margin: .7rem 0; font-weight: 600; font-size: .95rem; }
.mod .form label.check { display: flex; align-items: flex-start; gap: .6rem; font-weight: 500; }
.mod .form label.check input { width: auto; min-height: 0; margin-top: .25rem; }
.mod .form .hint { display: block; margin-top: .2rem; font-weight: 400; font-size: .85rem; color: var(--muted); }
.mod .form input, .mod .form textarea { margin-top: .25rem; }
.mod .form { max-width: 40rem; }
.mod #create { max-width: none; }
.mod .trap { position: absolute; left: -10000px; width: 1px; height: 1px; overflow: hidden; }
.mod #result { min-height: 1.3rem; margin: .6rem 0 0; }
.mod #result.err { color: var(--block); }
.mod #result.ok { color: var(--keep); font-weight: 600; }
.mod .linkbox { border-color: var(--accent); }
.mod .copyrow { display: flex; gap: .5rem; }
.mod .copyrow input { flex: 1; font-family: ui-monospace, monospace; font-size: .85rem; }
.mod .app, .mod .req { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .6rem 1rem; padding: .8rem 0; border-top: 1px solid var(--line); }
.mod .app:first-child, .mod .req:first-child { border-top: 0; }
.mod .app p, .mod .req p { margin: .15rem 0; overflow-wrap: anywhere; }
.mod .app .who, .mod .req .who { font-weight: 650; }
.mod .acts { display: flex; flex-wrap: wrap; gap: .4rem; align-items: center; }
.mod .acts button { min-height: 2.2rem; }
.mod .empty-note { color: var(--muted); margin: .4rem 0; }
.mod td .acts { justify-content: flex-end; }
.mod .status-pill { display: inline-block; padding: .05rem .6rem; border-radius: 999px; font-size: .8rem; font-weight: 650; background: var(--raised); }
.mod .status-pill.active { background: color-mix(in srgb, var(--keep) 15%, var(--surface)); color: var(--keep); }
.mod .status-pill.suspended { background: color-mix(in srgb, var(--block) 14%, var(--surface)); color: var(--block); }
.mod .status-pill.pending { background: color-mix(in srgb, var(--warn) 16%, var(--surface)); color: var(--warn); }
.mod .suspend-why { display: flex; flex-wrap: wrap; gap: .4rem; align-items: center; }
.mod .suspend-why input { width: 14rem; max-width: 100%; min-height: 2.2rem; }
.mod .reason-note { display: block; margin-top: .2rem; font-size: .8rem; color: var(--muted); }
.mod td[data-label]::before { display: none; }
.mod .check-note { margin: .2rem 0 .6rem; }
@media (max-width: 40rem) { .mod #mods td[data-label]::before { display: inline; content: attr(data-label) ': '; color: var(--muted); font-size: .85em; } .mod #mods td[data-label=""]::before { display: none; } .mod #mods thead { display: none; } .mod #mods, .mod #mods tbody, .mod #mods tr { display: block; } .mod #mods tr { padding: .6rem 0; border-top: 1px solid var(--line); } .mod #mods td { display: inline-block; border: 0; padding: .15rem .6rem .15rem 0; } .mod #mods td .acts { justify-content: flex-start; } .mod .app, .mod .req { grid-template-columns: 1fr; } .mod .copyrow { flex-direction: column; } }
`;

export const ACCOUNTS_JS = String.raw`'use strict';
(function () {
  var root = document.getElementById('acc');
  if (!root) return;
  var page = root.getAttribute('data-page');
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, text, parent, cls) {
    var e = document.createElement(tag);
    if (text !== null && text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function send(path, body) {
    return fetch(path, { method: 'POST', headers: { 'x-gsb': '1', 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (out) {
        if (!r.ok) { var e = new Error(out.error || 'Something went wrong (' + r.status + ').'); e.status = r.status; throw e; }
        return out;
      });
    });
  }
  function say(msg, ok) { var r = $('result'); r.textContent = msg; r.className = ok ? 'ok' : 'err'; }
  function fail(e) { say(e.status === 429 ? 'Too many tries. Please wait a while and try again.' : e.message === 'Failed to fetch' ? 'Could not reach the service.' : e.message, false); }
  var LONDON = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function stamp(ts) {
    if (!ts) return 'never';
    var m = {};
    LONDON.formatToParts(new Date(ts)).forEach(function (p) { m[p.type] = p.value; });
    return m.day + ' ' + m.month + ' ' + m.year + ', ' + m.hour + ':' + m.minute;
  }
  function form(id) { var f = $(id), o = {}; Array.prototype.forEach.call(f.elements, function (x) { if (x.name) o[x.name] = x.type === 'checkbox' ? x.checked : x.value; }); return o; }

  if (page === 'apply') {
    $('apply').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = form('apply');
      if (!f.adult) { say('Please confirm you are 18 or over and understand the queue can contain disturbing material.', false); return; }
      if (!f.conduct) { say('Please confirm you have read the code of conduct, the guidelines and the handbook.', false); return; }
      var b = $('apply').querySelector('button'); b.disabled = true; say('Sending...', true);
      send('/api/v1/apply', f).then(function () {
        $('apply').reset();
        say('Thank you. Your request is with the owner, who decides. If you gave a way to reach you, the owner will use it to send your invite link. If you did not, there is no way to tell you.', true);
      }, fail).then(function () { b.disabled = false; });
    });
  }

  if (page === 'reset') {
    var token = new URLSearchParams(location.search).get('token') || '';
    history.replaceState(null, '', location.pathname);
    send('/admin/reset-check', { token: token }).then(function (info) {
      $('reset-lead').textContent = info.purpose === 'invite' ? 'Welcome, ' + info.displayName + '. Choose a password to finish setting up your reviewer account (' + info.username + ').'
        : 'Choose a new password for ' + info.username + '.';
      $('reset-title').textContent = info.purpose === 'invite' ? 'Choose your password' : 'Choose a new password';
      $('reset').hidden = false;
    }, function () { $('reset-lead').textContent = 'This link is not valid any more. It may have been used, or it expired. Ask the owner for a new one.'; });
    $('reset').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = form('reset');
      if (f.password !== f.again) { say('The two passwords are not the same.', false); return; }
      var b = $('reset').querySelector('button'); b.disabled = true;
      send('/admin/reset', { token: token, password: f.password }).then(function () {
        $('reset').hidden = true; $('reset-lead').textContent = 'Your password is set. You can sign in now.'; $('done').hidden = false;
      }, function (e) { fail(e); b.disabled = false; });
    });
  }

  if (page === 'account') {
    fetch('/admin/session', { headers: { 'x-gsb': '1' } }).then(function (r) { return r.json(); }).then(function (s) {
      if (!s.signedIn) { $('signedout').hidden = false; return; }
      $('who').textContent = 'Signed in as ' + s.displayName + ' (' + s.username + ').';
      if (s.role === 'owner') $('owner-note').hidden = false; else $('password').hidden = false;
    });
    $('password').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = form('password');
      if (f.password !== f.again) { say('The two new passwords are not the same.', false); return; }
      var b = $('password').querySelector('button'); b.disabled = true;
      send('/admin/password', { old: f.old, password: f.password }).then(function () { $('password').reset(); say('Password changed. Other browsers have been signed out.', true); }, fail)
        .then(function () { b.disabled = false; });
    });
  }

  if (page === 'moderators') {
    var boxLink = function (title, out, note) {
      $('linktitle').textContent = title;
      $('linkvalue').value = out.link;
      $('linknote').textContent = note + ' Valid until ' + stamp(out.expires) + ' (London time).';
      $('linkbox').hidden = false; $('linkvalue').focus(); $('linkvalue').select();
      window.scrollTo(0, 0);
    };
    $('copy').addEventListener('click', function () {
      $('linkvalue').select();
      if (navigator.clipboard) navigator.clipboard.writeText($('linkvalue').value).then(function () { $('copy').textContent = 'Copied'; }, function () { });
      else document.execCommand('copy');
    });
    var btn = function (parent, text, cls, run) {
      var b = el('button', text, parent, cls); b.type = 'button';
      b.addEventListener('click', function () { b.disabled = true; run().then(function () { return load(); }, function (e) { b.disabled = false; window.alert(e.message); }); });
      return b;
    };
    // Pausing an account asks why first (3 characters at least); the reply says how many decisions they made lately.
    var suspendButton = function (parent, m) {
      var b = el('button', 'Suspend', parent, 'block'); b.type = 'button';
      b.addEventListener('click', function () {
        parent.textContent = '';
        var f = el('div', null, parent, 'suspend-why'), why = el('input', null, f);
        why.type = 'text'; why.maxLength = 300; why.placeholder = 'Why? (3 characters at least)'; why.setAttribute('aria-label', 'Reason for suspending ' + m.username);
        var go = el('button', 'Confirm suspend', f, 'block'), no = el('button', 'Cancel', f);
        go.type = 'button'; no.type = 'button';
        no.addEventListener('click', function () { load(); });
        go.addEventListener('click', function () {
          var reason = why.value.trim();
          if (reason.length < 3) { why.setAttribute('aria-invalid', 'true'); why.focus(); return; }
          go.disabled = true;
          send('/admin/moderators/status', { id: m.id, status: 'suspended', reason: reason }).then(function (out) {
            var n = out.decisions7d || 0;
            $('notice').textContent = m.username + ' is suspended and signed out. They made ' + n + (n === 1 ? ' decision' : ' decisions') + ' in the last 7 days.' + (n ? ' Review their recent decisions in History.' : '');
            $('notice').hidden = false; window.scrollTo(0, 0);
            return load();
          }, function (e) { go.disabled = false; window.alert(e.message); });
        });
        why.focus();
      });
    };
    // Walk one reviewer's recent decisions back: count first (dry run), ask, then run in rounds until none are left.
    var revertButton = function (parent, m) {
      var b = el('button', 'Revert decisions', parent); b.type = 'button';
      b.addEventListener('click', function () {
        parent.textContent = '';
        var f = el('div', null, parent, 'suspend-why'), span = el('select', null, f);
        [['24 hours', 86400000], ['7 days', 7 * 86400000], ['30 days', 30 * 86400000]].forEach(function (o) { el('option', 'Since ' + o[0] + ' ago', span).value = String(o[1]); });
        span.setAttribute('aria-label', 'Revert decisions made in the last');
        var go = el('button', 'Count them', f), no = el('button', 'Cancel', f);
        go.type = 'button'; no.type = 'button';
        no.addEventListener('click', function () { load(); });
        go.addEventListener('click', function () {
          var since = Date.now() - Number(span.value);
          go.disabled = true;
          send('/admin/revert', { actor: m.username, since: since, dryRun: true }).then(function (out) {
            var n = out.reverted.length, left = out.skipped.length;
            if (!n) { $('notice').textContent = 'Nothing of ' + m.username + '\'s can be reverted in that time' + (left ? ' (' + left + ' entries were decided by someone else since, or cannot be restored).' : '.'); $('notice').hidden = false; return load(); }
            if (!window.confirm('Revert ' + n + (n === 1 ? ' entry' : ' entries') + ' decided by ' + m.username + '? Each goes back to how it was before their decision.' + (left ? ' ' + left + ' will be left alone.' : ''))) { go.disabled = false; return; }
            var total = 0;
            var round = function () {
              return send('/admin/revert', { actor: m.username, since: since }).then(function (r) {
                total += r.reverted.length;
                $('notice').textContent = 'Reverted ' + total + ' of ' + n + ' so far...'; $('notice').hidden = false;
                if (r.more && r.reverted.length) return round();
              });
            };
            return round().then(function () { $('notice').textContent = 'Reverted ' + total + (total === 1 ? ' entry' : ' entries') + ' decided by ' + m.username + '. Each is recorded in History.'; return load(); });
          }, function (e) { go.disabled = false; window.alert(e.message); });
        });
      });
    };
    var load = function () {
      return fetch('/admin/moderators', { headers: { 'x-gsb': '1' } }).then(function (r) {
        if (r.status === 401 || r.status === 403) {
          $('denied').hidden = false;
          $('denied').textContent = r.status === 401 ? 'Please sign in as the owner to manage reviewers.' : 'Only the owner can manage reviewers.';
          Array.prototype.forEach.call(root.querySelectorAll('section, form'), function (x) { x.hidden = true; });
          throw new Error('stop');
        }
        return r.json();
      }).then(function (d) {
        var apps = $('apps'); apps.textContent = '';
        $('n-apps').textContent = d.applications.length ? String(d.applications.length) : '';
        if (!d.applications.length) el('p', 'No applications waiting.', apps, 'empty-note');
        d.applications.forEach(function (a) {
          var row = el('div', null, apps, 'app'), info = el('div', null, row);
          el('p', a.displayName + ' (' + a.username + ')', info, 'who');
          el('p', a.reason, info);
          el('p', a.contact ? 'Contact: ' + a.contact : 'No contact given.', info, 'note');
          el('p', a.adult ? '18 or over: confirmed' : '18 or over: not confirmed', info, 'note');
          el('p', 'Applied ' + stamp(a.created), info, 'note');
          var acts = el('div', null, row, 'acts');
          btn(acts, 'Approve', 'primary', function () { return send('/admin/applications/decide', { id: a.id, decision: 'approve' }).then(function (out) { boxLink('Invite link for ' + a.username, out, 'They choose their own password with it.'); }); });
          btn(acts, 'Decline', '', function () { return send('/admin/applications/decide', { id: a.id, decision: 'decline' }); });
        });
        var reqs = $('requests-list'); reqs.textContent = '';
        $('requests').hidden = !d.requests.length;
        d.requests.forEach(function (r) {
          var row = el('div', null, reqs, 'req'), info = el('div', null, row);
          el('p', r.displayName + ' (' + r.username + ') forgot their password', info, 'who');
          el('p', 'Asked ' + stamp(r.ts) + '. Check it is really them before you send a link.', info, 'note');
          var acts = el('div', null, row, 'acts');
          btn(acts, 'Make a reset link', 'primary', function () { return send('/admin/moderators/reset', { id: r.moderatorId }).then(function (out) { boxLink('Reset link for ' + out.username, out, 'It works once, for one hour.'); }); });
          btn(acts, 'Dismiss', '', function () { return send('/admin/requests/dismiss', { id: r.id }); });
        });
        var body = $('mods').querySelector('tbody'); body.textContent = '';
        $('n-mods').textContent = d.moderators.length ? String(d.moderators.length) : '';
        d.moderators.forEach(function (m) {
          var tr = el('tr', null, body);
          var cell = function (text, label) { var c = el('td', text, tr); c.setAttribute('data-label', label); return c; };
          cell(m.displayName, 'Name'); cell(m.username, 'Username');
          var st = cell(null, 'Status');
          el('span', m.status === 'pending' ? 'invited' : m.status, st, 'status-pill ' + m.status);
          if (m.status === 'suspended' && m.suspendReason) el('span', 'Reason: ' + m.suspendReason, st, 'reason-note');
          cell(stamp(m.lastLogin), 'Last sign-in'); cell(stamp(m.created), 'Joined');
          var cc = cell(null, 'Contact');
          if (m.contact) {
            el('span', m.contact, cc);
            var fb = el('button', 'Forget contact', cc); fb.type = 'button';
            fb.addEventListener('click', function () {
              if (!window.confirm('Forget the contact details kept for ' + m.username + '? This cannot be undone.')) return;
              fb.disabled = true;
              send('/admin/moderators/status', { id: m.id, contact: null }).then(function () { return load(); }, function (e) { fb.disabled = false; window.alert(e.message); });
            });
          } else el('span', 'none kept', cc, 'reason-note');
          var actCell = cell(null, '');
          var acts = el('div', null, actCell, 'acts');
          if (m.status !== 'pending') revertButton(acts, m);
          if (m.status !== 'suspended') {
            btn(acts, m.status === 'pending' ? 'New invite link' : 'Reset link', '', function () { return send('/admin/moderators/reset', { id: m.id }).then(function (out) { boxLink((out.purpose === 'invite' ? 'Invite' : 'Reset') + ' link for ' + out.username, out, out.purpose === 'invite' ? 'They choose their own password with it.' : 'It works once, for one hour.'); }); });
            suspendButton(acts, m);
          } else btn(acts, 'Reactivate', '', function () { return send('/admin/moderators/status', { id: m.id, status: 'active' }); });
        });
        if (!d.moderators.length) { var t = el('tr', null, body), c = el('td', 'No reviewers yet. You are the owner; approve an application or add someone below.', t); c.colSpan = 7; }
      });
    };
    $('create').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = form('create');
      send('/admin/moderators/create', f).then(function (out) { $('create').reset(); say('Created.', true); boxLink('Invite link for ' + f.username, out, 'They choose their own password with it.'); return load(); }, fail);
    });
    fetch('/admin/session', { headers: { 'x-gsb': '1' } }).then(function (r) { return r.json(); }).then(function (s) {
      if (s.role === 'owner' && s.alerts > 0) { $('alerts').textContent = s.alerts + (s.alerts === 1 ? ' reviewer' : ' reviewers') + ' reached a limit in the last 7 days: see History.'; $('alerts').hidden = false; }
    }, function () { });
    load().catch(function () { });
  }
})();
`;

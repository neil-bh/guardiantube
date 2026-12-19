// SPDX-License-Identifier: AGPL-3.0-only
// Reviewer accounts: applications, invites, password changes and the forgotten-password routine (no email).
// The owner is the ADMIN password / token and is not a row here. Every change is written to the audit log with who did it.
// Nothing here ever stores or logs a password or a link; links and tokens are kept only as SHA-256.
import { json, sha256, rateKey, wideKey, allow, limits, adminBudgets, slowDown, auditRow, readWrite, readJson } from './common.mjs';
import { hashPassword, verifyPassword, DEFAULT_ITERATIONS } from './password.mjs';
import { USERNAME, sameSite } from './session.mjs';

const PRIVATE = { 'cache-control': 'no-store' };
const reply = (data, status = 200) => json(data, status, PRIVATE);
const bad = (why, status = 400) => reply({ error: why }, status);
const RESERVED = ['owner', 'admin', 'reviewer', 'moderator', 'system', 'root'];
export const RESET_MS = 3600000, INVITE_MS = 3 * 86400000;
const MAX_PENDING_APPLICATIONS = 200;

const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const iterations = (env) => { const n = Number(env.GSB_ITERATIONS); return n >= 10000 && n <= 100000 ? n : DEFAULT_ITERATIONS; };
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
const tokenHash = (t) => sha256('reset:' + t);

// null when fine, else what is wrong (shown to the person).
export function passwordProblem(pw, username) {
  if (typeof pw !== 'string') return 'Enter a password.';
  if (pw.length < 10) return 'Use at least 10 characters (a few words is good).';
  if (pw.length > 200) return 'That password is too long (200 characters at most).';
  if (username && pw.toLowerCase().includes(username.toLowerCase()) && username.length >= 3) return 'The password must not contain your username.';
  return null;
}

// Every limit must pass (one batch, nothing written when refused): null, or the 429 to send. The accounts' daily
// write allowance ('w:admin') is named as itself; the others keep the plain name given.
async function counted(env, checks, now, name) {
  const gate = await limits(env, checks, now);
  if (gate.ok && await gate.take()) return null;
  return slowDown(now, gate.window || 'day', /^(w:admin$|wa:|wa48:)/.test(gate.key || '') ? gate.key : name);
}

// ---- the public application form (POST /api/v1/apply) ----
export async function apply(request, env, now) {
  const read = await readWrite(request, 4000);
  if (read.refused) return read.refused;
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return bad('not from this site', 403);
  const b = read.body;
  // The same answer whatever happens inside, so the form tells a robot (or anyone) nothing.
  const thanks = reply({ ok: true });
  if (typeof b.website === 'string' && b.website !== '') return thanks;   // honeypot: a person never sees this field
  const username = typeof b.username === 'string' ? b.username.trim().toLowerCase() : '';
  const displayName = clean(b.displayName, 40), reason = clean(b.reason, 500), contact = clean(b.contact, 200);
  if (!USERNAME.test(username) || RESERVED.includes(username)) return bad('Choose a username of 3 to 20 letters, numbers, - or _.');
  if (displayName.length < 2) return bad('Enter the name to show next to your decisions (at least 2 characters).');
  if (reason.length < 10) return bad('Tell us a little about why you would like to help (at least 10 characters).');
  if (b.conduct !== true) return bad('Please confirm you have read the code of conduct.');
  // Reviewers see what children should not: the applicant says they are an adult, and that they said so is kept.
  if (b.adult !== true) return bad('Please confirm that you are 18 or over. Reviewers must be adults.');
  const ip = await rateKey(request, env, now);
  // Billed rows: six counters (2 each) and the application.
  const wk = await wideKey(request, env, now);
  const full = await counted(env, [['apply:' + ip, 3, 'day'], ['apply48:' + wk, 6, 'day'], ['apply:all', 100, 'day'], ...adminBudgets(env, 15, ip, wk)], now, 'applications');
  if (full) return full;
  const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM applications WHERE status = 'pending'").first();
  if (open.n >= MAX_PENDING_APPLICATIONS) return bad('Applications are paused at the moment. Please try again later.', 503);
  // Two people may ask for the same name: both are kept and the owner sees the clash (nobody is dropped while thanked).
  // Only the very same application sent again is not stored twice.
  await env.DB.prepare('INSERT INTO applications (username, display_name, reason, contact, created, adult) SELECT ?, ?, ?, ?, ?, 1 WHERE NOT EXISTS ' +
    "(SELECT 1 FROM applications WHERE status = 'pending' AND username = ? AND display_name = ? AND reason = ?)")
    .bind(username, displayName, reason, contact || null, now, username, displayName, reason).run();
  return thanks;
}

// ---- forgotten password: a request for the owner, never an email, never a different answer ----
export async function forgot(request, env, now) {
  if (!sameSite(request)) return bad('not from this site', 403);
  const read = await readJson(request, 4096, PRIVATE);
  if (read.refused) return read.refused;
  const body = read.body;
  const name = body && typeof body.username === 'string' ? body.username.trim().toLowerCase().slice(0, 40) : '';
  const ip = await rateKey(request, env, now);
  // Billed rows: six counters (2 each), the request and its line in the log.
  const wk = await wideKey(request, env, now);
  const full = await counted(env, [['forgot:' + ip, 5, 'hour'], ['forgot48:' + wk, 15, 'hour'], ['forgot:all', 100, 'hour'], ...adminBudgets(env, 18, ip, wk)], now, 'password_requests');
  if (full) return full;
  // Every name runs the same statements (the conditions are bound values), so timing does not reveal which names exist.
  const row = await env.DB.prepare("SELECT id, username FROM moderators WHERE username = ? AND status = 'active'").bind(USERNAME.test(name) ? name : '').first();
  const real = row ? 1 : 0, mid = row ? row.id : -1;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO audit (ts, actor, action, type, id) SELECT ?, 'anonymous', 'reset requested', 'moderator', ? WHERE ? = 1 AND NOT EXISTS " +
      "(SELECT 1 FROM reset_requests WHERE moderator_id = ? AND state = 'open')").bind(now, name, real, mid),
    env.DB.prepare("INSERT INTO reset_requests (moderator_id, ts) SELECT ?, ? WHERE ? = 1 AND NOT EXISTS (SELECT 1 FROM reset_requests WHERE moderator_id = ? AND state = 'open')")
      .bind(mid, now, real, mid)
  ]);
  return reply({ ok: true, message: 'If that username belongs to a reviewer, the owner has been told. They will send you a link. Nothing else is shared with you here.' });
}

// ---- the one-time link: look at it (reset-check) and use it (reset) ----
async function openToken(env, token, now) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await env.DB.prepare('SELECT t.token_hash, t.moderator_id, t.purpose, m.username, m.display_name, m.status FROM reset_tokens t ' +
    'JOIN moderators m ON m.id = t.moderator_id WHERE t.token_hash = ? AND t.used = 0 AND t.expires > ?').bind(await tokenHash(token), now).first();
  return row && row.status !== 'suspended' ? row : null;
}
const NOT_VALID = 'This link is not valid any more. Ask the owner for a new one.';

export async function resetCheck(request, env, now) {
  if (!sameSite(request)) return bad('not from this site', 403);
  const read = await readJson(request, 4096, PRIVATE);
  if (read.refused) return read.refused;
  const body = read.body;
  // A token that is the wrong shape or unknown costs one read and no write (guessing 256 bits needs no limit). A real
  // link is then limited per network, per allocation and for the service.
  const t = await openToken(env, body && body.token, now);
  if (!t) return bad(NOT_VALID, 410);
  const full = await counted(env, [['resetcheck:' + await rateKey(request, env, now), 30, 'hour'], ['resetcheck48:' + await wideKey(request, env, now), 60, 'hour'], ['resetcheck:all', 60, 'hour']], now, 'password_links');
  if (full) return full;
  return t ? reply({ ok: true, username: t.username, displayName: t.display_name, purpose: t.purpose }) : bad(NOT_VALID, 410);
}

export async function resetPassword(request, env, now) {
  if (!sameSite(request)) return bad('not from this site', 403);
  const read = await readJson(request, 4096, PRIVATE);
  if (read.refused) return read.refused;
  const body = read.body;
  const t = await openToken(env, body && body.token, now);
  if (!t) return bad(NOT_VALID, 410);
  const full = await counted(env, [['reset:' + await rateKey(request, env, now), 20, 'hour'], ['reset48:' + await wideKey(request, env, now), 40, 'hour'], ['reset:all', 30, 'hour']], now, 'password_links');
  if (full) return full;
  const problem = passwordProblem(body.password, t.username);
  if (problem) return bad(problem);    // the link is not used up by a password that is refused
  let hash;
  try { hash = await hashPassword(body.password, iterations(env)); } catch (e) { return bad('Passwords cannot be set right now. Try again later.', 503); }
  // Claim the link first: only one request can win, so a link works once.
  const claim = await env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE token_hash = ? AND used = 0 AND expires > ?').bind(t.token_hash, now).run();
  if (!claim.meta || claim.meta.changes !== 1) return bad(NOT_VALID, 410);
  await env.DB.batch([
    env.DB.prepare("UPDATE moderators SET pw_hash = ?, status = 'active' WHERE id = ? AND status <> 'suspended'").bind(hash, t.moderator_id),
    env.DB.prepare('DELETE FROM mod_sessions WHERE moderator_id = ?').bind(t.moderator_id),
    env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE moderator_id = ?').bind(t.moderator_id),
    env.DB.prepare("UPDATE reset_requests SET state = 'issued' WHERE moderator_id = ? AND state = 'open'").bind(t.moderator_id),
    auditRow(env, now, t.username, t.purpose === 'invite' ? 'invite accepted' : 'password reset', 'moderator', t.username)
  ]);
  return reply({ ok: true, username: t.username });
}

// ---- signed in: change my own password ----
export async function changePassword(request, env, now, w, body) {
  if (w.role !== 'moderator') return bad('The owner password is set with tools/pool-set-password, not here.', 400);
  if (!(await allow(env, 'pw:' + w.id, 10, now, 'hour'))) return slowDown(now, 'hour', 'password_changes');
  const row = await env.DB.prepare('SELECT pw_hash FROM moderators WHERE id = ?').bind(w.id).first();
  let ok = false;
  try { ok = !!row && typeof body.old === 'string' && await verifyPassword(body.old, row.pw_hash); } catch (e) { return bad('Passwords cannot be checked right now. Try again later.', 503); }
  if (!ok) return bad('Your current password is not right.', 403);
  const problem = passwordProblem(body.password, w.username);
  if (problem) return bad(problem);
  if (body.password === body.old) return bad('Choose a different password from your current one.');
  const hash = await hashPassword(body.password, iterations(env));
  await env.DB.batch([
    env.DB.prepare('UPDATE moderators SET pw_hash = ? WHERE id = ?').bind(hash, w.id),
    // Every other browser signed in as this person is signed out; this one stays.
    env.DB.prepare('DELETE FROM mod_sessions WHERE moderator_id = ? AND id_hash <> ?').bind(w.id, w.hash || ''),
    // Any open reset or invite link for this person stops working too.
    env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE moderator_id = ?').bind(w.id),
    auditRow(env, now, w.actor, 'password changed', 'moderator', w.username)
  ]);
  return reply({ ok: true });
}

// ---- owner only ----
const issue = async (env, request, now, moderatorId, purpose, by) => {
  const token = randomToken();
  const ms = purpose === 'invite' ? INVITE_MS : RESET_MS;
  await env.DB.batch([
    // an older link for the same person stops working when a new one is made
    env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE moderator_id = ?').bind(moderatorId),
    env.DB.prepare('INSERT INTO reset_tokens (token_hash, moderator_id, purpose, created, expires, created_by) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(await tokenHash(token), moderatorId, purpose, now, now + ms, by)
  ]);
  return { link: new URL(request.url).origin + '/reset?token=' + token, expires: now + ms };
};

export async function overview(env) {
  const all = async (q) => (await env.DB.prepare(q).all()).results;
  return reply({
    // clash: someone else is waiting for the same username; taken: an account already has it.
    applications: (await all("SELECT a.id, a.username, a.display_name AS displayName, a.reason, a.contact, a.created, a.adult = 1 AS adult, " +
      "(SELECT COUNT(*) FROM applications b WHERE b.status = 'pending' AND b.username = a.username) > 1 AS clash, " +
      "EXISTS (SELECT 1 FROM moderators m WHERE m.username = a.username) AS taken FROM applications a WHERE a.status = 'pending' ORDER BY a.id"))
      .map((a) => ({ ...a, adult: !!a.adult, clash: !!a.clash, taken: !!a.taken })),
    moderators: await all('SELECT id, username, display_name AS displayName, status, created, approved_by AS approvedBy, last_login AS lastLogin, suspend_reason AS suspendReason, contact, adult = 1 AS adult FROM moderators ORDER BY id'),
    requests: await all("SELECT r.id, r.moderator_id AS moderatorId, m.username, m.display_name AS displayName, r.ts FROM reset_requests r JOIN moderators m ON m.id = r.moderator_id " +
      "WHERE r.state = 'open' ORDER BY r.id")
  });
}

// contact: how the applicant asked to be reached. Kept with the account for the owner only (never in a public answer).
async function createAccount(env, now, by, username, displayName, contact = null, adult = null) {
  try {
    const r = await env.DB.prepare("INSERT INTO moderators (username, display_name, status, created, approved_by, contact, adult) VALUES (?, ?, 'pending', ?, ?, ?, ?)").bind(username, displayName, now, by, contact, adult).run();
    return r.meta && r.meta.last_row_id ? r.meta.last_row_id : (await env.DB.prepare('SELECT id FROM moderators WHERE username = ?').bind(username).first()).id;
  } catch (e) { return 0; }
}

export async function ownerAction(request, env, path, now, w, body) {
  const by = w.actor;
  if (path === '/admin/moderators/create') {
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const displayName = clean(body.displayName, 40);
    if (!USERNAME.test(username) || RESERVED.includes(username)) return bad('Username: 3 to 20 letters, numbers, - or _ (not a reserved name).');
    if (displayName.length < 2) return bad('Enter a display name.');
    const id = await createAccount(env, now, by, username, displayName);
    if (!id) return bad('That username is already taken.', 409);
    await auditRow(env, now, by, 'moderator created', 'moderator', username).run();
    return reply({ ok: true, id, ...(await issue(env, request, now, id, 'invite', by)) });
  }
  if (path === '/admin/applications/decide') {
    const app = Number.isInteger(body.id) ? await env.DB.prepare("SELECT id, username, display_name, contact, adult FROM applications WHERE id = ? AND status = 'pending'").bind(body.id).first() : null;
    if (!app) return bad('No waiting application with that number.', 404);
    if (body.decision === 'decline') {
      // A declined applicant never became a moderator: the log names the application by number, never the username, and the contact goes at once.
      await env.DB.batch([env.DB.prepare("UPDATE applications SET status = 'declined', decided = ?, decided_by = ?, contact = NULL WHERE id = ?").bind(now, by, app.id),
        auditRow(env, now, by, 'application declined', 'application', String(app.id))]);
      return reply({ ok: true });
    }
    if (body.decision !== 'approve') return bad('decision must be approve or decline');
    const id = await createAccount(env, now, by, app.username, app.display_name, app.contact || null, app.adult === 1 ? 1 : null);
    if (!id) return bad('That username is already in use. Decline this application, or ask them to apply with another name.', 409);
    await env.DB.batch([env.DB.prepare("UPDATE applications SET status = 'approved', decided = ?, decided_by = ?, contact = NULL WHERE id = ?").bind(now, by, app.id),
      auditRow(env, now, by, 'application approved', 'moderator', app.username, null, 'application ' + app.id)]);
    return reply({ ok: true, id, username: app.username, ...(await issue(env, request, now, id, 'invite', by)) });
  }
  const target = Number.isInteger(body.id) ? await env.DB.prepare('SELECT id, username, pw_hash, status FROM moderators WHERE id = ?').bind(body.id).first() : null;
  if (path === '/admin/requests/dismiss') {
    await env.DB.prepare("UPDATE reset_requests SET state = 'dismissed' WHERE id = ? AND state = 'open'").bind(Number.isInteger(body.id) ? body.id : -1).run();
    return reply({ ok: true });
  }
  if (!target) return bad('No reviewer with that number.', 404);
  if (path === '/admin/moderators/status') {
    if (body.status === 'suspended') {
      // Pausing an account always says why (the owner's words, kept with the account and in the log).
      const why = clean(typeof body.reason === 'string' && body.reason.trim() ? body.reason : body.note, 300);
      if (why.length < 3) return bad('Say why this account is being paused (a few words).');
      // So the owner can look over what they did recently (History, filtered by this name; tools/pool-admin revert undoes it).
      const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM audit WHERE actor = ? AND ts > ? AND "before" IS NOT NULL').bind(target.username, now - 7 * 86400000).first();
      await env.DB.batch([env.DB.prepare("UPDATE moderators SET status = 'suspended', suspend_reason = ? WHERE id = ?").bind(why, target.id),
        env.DB.prepare('DELETE FROM mod_sessions WHERE moderator_id = ?').bind(target.id),      // signed out at once
        env.DB.prepare('UPDATE reset_tokens SET used = 1 WHERE moderator_id = ?').bind(target.id),
        env.DB.prepare("UPDATE reset_requests SET state = 'dismissed' WHERE moderator_id = ? AND state = 'open'").bind(target.id),
        auditRow(env, now, by, 'moderator suspended', 'moderator', target.username, null, null, { note: why })]);
      return reply({ ok: true, username: target.username, decisions7d: Number(recent && recent.n) || 0 });
    }
    if (body.status === 'active') {
      if (target.status !== 'suspended') return bad('That reviewer is not suspended.');
      await env.DB.batch([env.DB.prepare('UPDATE moderators SET status = ?, suspend_reason = NULL WHERE id = ?').bind(target.pw_hash ? 'active' : 'pending', target.id),
        auditRow(env, now, by, 'moderator reactivated', 'moderator', target.username)]);
      return reply({ ok: true });
    }
    // There is no deleting an account (its decisions stay in the log under its name); its contact can be forgotten.
    if (body.contact === null && body.status === undefined) {
      await env.DB.batch([env.DB.prepare('UPDATE moderators SET contact = NULL WHERE id = ?').bind(target.id),
        auditRow(env, now, by, 'moderator contact removed', 'moderator', target.username)]);
      return reply({ ok: true });
    }
    return bad('status must be suspended or active');
  }
  if (path === '/admin/moderators/reset') {
    if (target.status === 'suspended') return bad('Reactivate this reviewer first.');
    const purpose = target.pw_hash ? 'reset' : 'invite';
    const made = await issue(env, request, now, target.id, purpose, by);
    await env.DB.batch([env.DB.prepare("UPDATE reset_requests SET state = 'issued' WHERE moderator_id = ? AND state = 'open'").bind(target.id),
      auditRow(env, now, by, purpose === 'invite' ? 'invite link issued' : 'reset link issued', 'moderator', target.username)]);
    return reply({ ok: true, username: target.username, purpose, ...made });
  }
  return bad('not found', 404);
}

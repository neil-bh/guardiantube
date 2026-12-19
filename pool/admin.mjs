// SPDX-License-Identifier: AGPL-3.0-only
// The reviewer's API. Every route needs the token; every decision goes to the audit log.
import { CATEGORIES, VID, json, num, validSubject, auditRow, limits, readJson, configured, ipHash, netHash } from './common.mjs';
import { REASONS, REASONS_FOR, NOTE_MIN } from './public.mjs';
import { tally, published, forgetList } from './list.mjs';
import { DISPUTE_COOL_OFF_MS } from './report.mjs';
import { titles } from './titles.mjs';
import { resolve } from './links.mjs';
import { who, sameSite, login, logout, status, passwordSetUp } from './session.mjs';
import { forgot, resetCheck, resetPassword, changePassword, ownerAction, overview } from './moderators.mjs';

const PRIVATE = { 'cache-control': 'no-store' };
const reply = (data, status = 200) => json(data, status, PRIVATE);
const bad = (why) => reply({ error: why }, 400);
const rows = async (env, sql) => (await env.DB.prepare(sql).all()).results;
const list = (text) => { try { const v = JSON.parse(text || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
// Every audit row says who did it: a reviewer's username, 'owner' or 'owner (token)'.
const logged = (env, now, actor, action, type, id, category, reason, extra) => auditRow(env, now, actor, action, type, id, category, reason, extra);
const isReason = (v) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(REASONS, v);
const HOUR_MS = 3600000, DAY_MS = 86400000;
// The reason for one action: null when it is fine, or the 400 to send. `other` always needs a note that says why.
const reasonFor = (action, reason, note, w) => {
  if (!REASONS_FOR[action].includes(reason)) return reply({ error: 'a reason is needed: one of ' + REASONS_FOR[action].join(', '), code: 'bad_reason', reasons: REASONS_FOR[action] }, 400);
  // (The owner's command-line token is not held to the note: there is nobody else for it to explain itself to.)
  if (reason === 'other' && !(w && w.kind === 'token') && (!note || note.length < NOTE_MIN)) return reply({ error: 'the reason "other" needs a note of at least ' + NOTE_MIN + ' characters', code: 'note_required' }, 400);
  return null;
};

const named = (item, meta) => {
  const m = meta[item.id];
  if (m && m.title) item.title = m.title;
  if (m && item.type === 'video' && m.channel_id) { item.channelId = m.channel_id; item.channelTitle = m.channel_title; }
  if (item.evidence) {
    const t = {};
    for (const v of item.evidence) if (meta[v] && meta[v].title) t[v] = meta[v].title;
    if (Object.keys(t).length) item.evidenceTitles = t;
  }
  return item;
};

async function withTitles(env, items, now) {
  const subjects = items.map((i) => ({ type: i.type, id: i.id }));
  for (const i of items) for (const v of i.evidence || []) subjects.push({ type: 'video', id: v });
  const meta = await titles(env, subjects, now);
  return items.map((i) => named(i, meta));
}

// How many of a list get titles looked up, to stay within the Worker's limits as the lists grow.
const TITLED = 500;
const titled = async (env, items, now) => [...await withTitles(env, items.slice(0, TITLED), now), ...items.slice(TITLED)];

// Search (?q=): at most 80 characters, matched against the title, channel name and ID with LIKE. The text is only ever
// bound as a parameter, and % _ and \\ in it are escaped so they match themselves. Returns null for no search, or a
// test for one item. Items without a looked-up title still match on their ID.
const likeOf = (text) => '%' + text.replace(/[\\%_]/g, '\\$&') + '%';
async function finder(env, query) {
  const q = String(query.get('q') || '').trim().slice(0, 80);
  if (!q) return null;
  const like = likeOf(q);
  const hit = new Set((await env.DB.prepare("SELECT id FROM meta WHERE type IN ('channel', 'video') AND " +
    "(title LIKE ? ESCAPE '\\' OR channel_title LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\' OR channel_id LIKE ? ESCAPE '\\') LIMIT 5000")
    .bind(like, like, like, like).all()).results.map((r) => r.id));
  const low = q.toLowerCase();
  return (id) => hit.has(id) || id.toLowerCase().includes(low);
}

const KINDS = ['all', 'channel', 'video', 'word'];
// Page sizes the reviewer page may ask for. Anything else is refused rather than trusted.
export const PAGE_SIZES = [10, 20, 50, 100];
// Sort orders for the queue: the client sends a key, never SQL. Ties break on the ID so paging stays stable.
// 'priority' (the default) is oldest first, with what two or more households reported ahead of the rest, so one
// network's flood of made-up IDs sits behind the reports that have independent support.
const SORTS = { newest: 'added DESC, id ASC', oldest: 'added ASC, id ASC', priority: 'added ASC, id ASC' };
export const REREPORT_HOUSEHOLDS = 5;
// The queue, one page at a time: ?kind=all|channel|video|word & offset & limit (default: up to TITLED, as before).
async function pending(env, now, query, w = null) {
  const sort = query.get('sort') === null ? 'priority' : query.get('sort');
  if (!Object.prototype.hasOwnProperty.call(SORTS, sort)) return reply({ error: 'sort must be priority, newest or oldest' }, 400);
  const asked = query.get('limit');
  if (asked !== null && !PAGE_SIZES.map(String).includes(asked)) return reply({ error: 'limit must be one of ' + PAGE_SIZES.join(', ') }, 400);
  const t = await tally(env);
  // When each subject first came into the system: its earliest report, or earliest blocked-word hit.
  const order = {}, addedAt = {};
  (await rows(env, 'SELECT id, MIN(ts) AS added FROM (SELECT id, ts FROM concerns UNION ALL SELECT video AS id, ts FROM word_hits) GROUP BY id ORDER BY ' + SORTS[sort]))
    .forEach((r, i) => { order[r.id] = i; addedAt[r.id] = r.added; });
  const byAdded = (a, b) => (order[a.id] === undefined ? 1e9 : order[a.id]) - (order[b.id] === undefined ? 1e9 : order[b.id]);
  // Undecided, a decision undone, or taken down and reported again since.
  const hits = {};
  for (const r of await rows(env, 'SELECT video, COUNT(*) AS n, MAX(ts) AS last FROM word_hits GROUP BY video')) hits[r.video] = r;
  // A "Don't block" is not for ever: enough NEW households reporting it since brings it back, marked as seen before.
  const again = {}, need = num(env.REREPORT_HOUSEHOLDS, REREPORT_HOUSEHOLDS);
  for (const r of (await env.DB.prepare('SELECT c.id, COUNT(DISTINCT COALESCE(c.net_hash, c.ip_hash)) AS n FROM concerns c JOIN labels l ON l.type = c.type AND l.id = c.id ' +
    "WHERE l.state = 'rejected' AND c.vote = 1 AND COALESCE(c.first_ts, c.ts) > l.ts GROUP BY c.id HAVING COUNT(DISTINCT COALESCE(c.net_hash, c.ip_hash)) >= ?").bind(need).all()).results) again[r.id] = r.n;
  const ids = Object.keys(t).filter((id) => {
    const l = t[id].label;
    return !l || (l.state === 'undone' && (t[id].up + t[id].down > 0 || hits[id])) || (l.state === 'removed' && t[id].last > l.removed_ts) || (l.state === 'rejected' && again[id]);
  }).sort((a, b) => (t[b].up - t[b].down) - (t[a].up - t[a].down) || t[b].last - t[a].last);
  // A video only ever reported by a blocked word has no votes or label yet: it still waits for a reviewer's look.
  const wordOnly = Object.keys(hits).filter((id) => !t[id] && VID.test(id)).sort((a, b) => hits[b].n - hits[a].n || hits[b].last - hits[a].last);
  const match = await finder(env, query);
  const queue = [...ids.map((id) => ({ id, type: t[id].type, word: !!hits[id] })), ...wordOnly.map((id) => ({ id, type: 'video', word: true }))]
    .filter((q) => !match || match(q.id));
  queue.sort(byAdded);
  if (sort === 'priority') {
    const backed = (q) => (t[q.id] && t[q.id].households >= 2 ? 0 : 1);
    queue.sort((a, b) => backed(a) - backed(b));   // stable: oldest first within each group
  }
  const counts = { all: queue.length, channel: queue.filter((q) => q.type === 'channel').length,
    video: queue.filter((q) => q.type === 'video').length, word: queue.filter((q) => q.word).length };
  const kind = KINDS.includes(query.get('kind')) ? query.get('kind') : 'all';
  const offset = Math.max(0, Math.floor(Number(query.get('offset'))) || 0);
  const limit = asked === null ? TITLED : Number(asked);
  const chosen = queue.filter((q) => kind === 'all' || (kind === 'word' ? q.word : q.type === kind));
  const page = chosen.slice(offset, offset + limit);
  // A reviewer's own reports (sent from the network they are on now) are left out of what they are shown: the counts,
  // the households and the evidence offered. `ownReports` says how many were left out, so the page can say so.
  const own = {}, mine = !!w && w.role !== 'owner' && !!w.ip;
  if (mine && page.length) {
    const idsOf = page.map((q) => q.id);
    for (const r of (await env.DB.prepare('SELECT id, SUM(vote = 1) AS up, SUM(vote = -1) AS down FROM concerns WHERE id IN (' + marks(idsOf) + ') AND (ip_hash = ? OR net_hash = ?) GROUP BY id')
      .bind(...idsOf, w.ip, w.net || '').all()).results) own[r.id] = { up: r.up, down: r.down, words: 0 };
    for (const r of (await env.DB.prepare('SELECT video AS id, COUNT(*) AS n FROM word_hits WHERE video IN (' + marks(idsOf) + ') AND (ip_hash = ? OR net_hash = ?) GROUP BY video').bind(...idsOf, w.ip, w.net || '').all()).results) {
      (own[r.id] || (own[r.id] = { up: 0, down: 0, words: 0 })).words = r.n;
    }
  }
  const seen = {};
  if (page.some((q) => q.type === 'channel')) {
    const evidence = mine
      ? (await env.DB.prepare("SELECT cv.channel, cv.video, COUNT(*) AS n FROM concern_videos cv JOIN concerns c ON c.user_hash = cv.user_hash AND c.type = 'channel' AND c.id = cv.channel WHERE " + ELSEWHERE +
        ' GROUP BY cv.channel, cv.video ORDER BY n DESC, cv.video').bind(w.ip, w.net || '').all()).results
      : await rows(env, 'SELECT channel, video, COUNT(*) AS n FROM concern_videos GROUP BY channel, video ORDER BY n DESC, video');
    for (const r of evidence) (seen[r.channel] || (seen[r.channel] = [])).push(r.video);
  }
  const items = page.map((q) => {
    const s = t[q.id];
    const item = s ? { type: s.type, id: q.id, category: s.category, categories: s.categories, up: s.up, down: s.down, households: s.households, ts: s.last,
      evidence: s.type === 'video' ? [q.id] : (seen[q.id] || []).slice(0, 10), removed: !!s.label && s.label.state === 'removed' }
      : { type: 'video', id: q.id, category: null, categories: {}, up: 0, down: 0, households: 0, ts: hits[q.id].last, evidence: [q.id], removed: false };
    if (hits[q.id]) item.wordHits = hits[q.id].n;
    const o = own[q.id];
    if (o) {
      item.up = Math.max(0, item.up - o.up); item.down = Math.max(0, item.down - o.down);
      if (o.up > 0) item.households = Math.max(0, item.households - 1);
      if (item.wordHits) item.wordHits = Math.max(0, item.wordHits - o.words);
      item.ownReports = o.up + o.down + o.words;
    }
    item.added = addedAt[q.id] || item.ts || null;
    // What the page sends back as `expect` with its decision, so two reviewers cannot silently overwrite each other.
    item.labelTs = s && s.label ? s.label.ts : null;
    if (s && s.label && s.label.state === 'rejected') { item.previously = 'rejected'; item.newHouseholds = again[q.id]; }
    return item;
  });
  const found = await withTitles(env, items, now);
  // So a reported video of an already listed channel says so.
  for (const i of found) {
    const channel = i.type === 'video' && i.channelId && t[i.channelId];
    if (channel && channel.label && channel.label.state === 'published') i.channelListed = true;
  }
  return reply({ min: num(env.MIN_VOTES, 5), kind, sort, q: String(query.get('q') || '').trim().slice(0, 80), offset, limit, total: chosen.length, counts,
    ownReports: found.reduce((n, i) => n + (i.ownReports || 0), 0), items: found });
}

// How many installs had a blocked word hide each video (counts only, never a word).
const wordCounts = async (env) => {
  const n = {};
  for (const r of await rows(env, 'SELECT video, COUNT(*) AS n FROM word_hits GROUP BY video')) n[r.video] = r.n;
  return n;
};

async function labels(env, now, query) {
  const match = await finder(env, query);
  const t = await tally(env), live = published(t, env);
  const first = {}, words = await wordCounts(env);
  for (const r of await rows(env, 'SELECT id, MIN(ts) AS added FROM concerns GROUP BY id')) first[r.id] = r.added;
  const items = [...Object.keys(live.channels), ...Object.keys(live.videos)].map((id) => {
    const s = t[id], l = s.label;
    return { type: s.type, id, category: s.category, up: s.up, down: s.down, evidence: l ? list(l.evidence) : [],
      reason: (l && l.reason) || null, note: (l && l.note) || null, by: (l && l.decided_by) || null, ts: l ? l.ts : null, added: l ? l.ts : first[id] || null, auto: !l, wordHits: words[id] || 0 };
  }).filter((i) => !match || match(i.id)).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  return reply({ items: await titled(env, items, now) });
}

async function rejected(env, now, query) {
  const match = await finder(env, query);
  const t = await tally(env), words = await wordCounts(env);
  const items = Object.keys(t).filter((id) => t[id].label && t[id].label.state === 'rejected').map((id) => {
    const s = t[id];
    return { type: s.type, id, category: s.category, up: s.up, down: s.down, reason: s.label.reason || null, note: s.label.note || null, by: s.label.decided_by || null, ts: s.label.ts, added: s.label.ts, wordHits: words[id] || 0 };
  }).filter((i) => !match || match(i.id)).sort((a, b) => b.ts - a.ts);
  return reply({ items: await titled(env, items, now) });
}

// History, newest first, paged. ?actor= (a username), ?action= (one action), ?id= (one channel or video: "who decided
// this, and why"), ?group= decisions|accounts|signins|skips. Without a filter, sign-ins and skips are left out so they do
// not bury the decisions. The lists for the filters come back with every page.
// Who sees what: the owner sees everything. A reviewer sees every decision (the record of the list is shared), but
// sign-ins, account changes and skips only when they are their own or about them.
// Rows that carry a "before" state: the decisions restore can undo.
const UNDOABLE = ['approve', 'reject', 'clear', 'restore', 'relist', 'dispute upheld'];
const GROUPS = {
  decisions: ['approve', 'reject', 'clear', 'restore', 'relist', 'dispute upheld', 'dispute dismissed', 'revert'],
  accounts: ['moderator created', 'application approved', 'application declined', 'moderator suspended', 'moderator reactivated', 'moderator contact removed', 'reset requested',
    'reset link issued', 'invite link issued', 'password reset', 'invite accepted', 'password changed', 'limit reached', 'sessions cleared'],
  signins: ['login', 'login failed'],
  skips: ['skip']
};
const marks = (list) => list.map(() => '?').join(',');
const whole = (v, max) => { const n = Number(v); return Number.isSafeInteger(n) && n >= 0 ? Math.min(n, max) : 0; };
async function log(env, now, query, w) {
  const limit = Math.min(100, Math.max(1, whole(query.get('limit'), 100) || 50));
  const offset = whole(query.get('offset'), 1e9);
  const where = [], binds = [];
  const actor = String(query.get('actor') || '').slice(0, 40), action = String(query.get('action') || '').slice(0, 40), group = query.get('group');
  const id = String(query.get('id') || '').slice(0, 40);
  const known = group && Object.prototype.hasOwnProperty.call(GROUPS, group);
  if (group && !known) return bad('group must be one of ' + Object.keys(GROUPS).join(', '));
  if (actor) { where.push('actor = ?'); binds.push(actor); }
  if (id) { where.push('id = ?'); binds.push(id); }
  if (action) { where.push('action = ?'); binds.push(action); }
  else if (known) { where.push('action IN (' + marks(GROUPS[group]) + ')'); binds.push(...GROUPS[group]); }
  else if (!id) { where.push("action NOT IN ('login', 'login failed', 'skip')"); }
  // The reviewer's view, as one more condition on every query below.
  let scope = '', scopeBinds = [];
  if (w.role !== 'owner') {
    scope = '(action IN (' + marks(GROUPS.decisions) + ") OR actor = ? OR (type = 'moderator' AND id = ?))";
    scopeBinds = [...GROUPS.decisions, w.actor, w.username];
    where.push(scope); binds.push(...scopeBinds);
  }
  const cond = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const total = (await env.DB.prepare('SELECT COUNT(*) AS n FROM audit' + cond).bind(...binds).first()).n;
  const items = await env.DB.prepare('SELECT n, ts, actor, action, type, id, category, reason, note, evidence, "before" IS NOT NULL AS undoable FROM audit' + cond +
    ' ORDER BY n DESC LIMIT ? OFFSET ?').bind(...binds, limit, offset).all();
  const only = scope ? ' WHERE ' + scope : '';
  const actors = (await env.DB.prepare('SELECT DISTINCT actor FROM audit' + only + ' ORDER BY actor').bind(...scopeBinds).all()).results.map((r) => r.actor);
  const actions = (await env.DB.prepare('SELECT DISTINCT action FROM audit' + only + ' ORDER BY action').bind(...scopeBinds).all()).results.map((r) => r.action);
  // A reviewer may only undo a decision that is still the last word on its entry: found for the page in one query.
  const last = {};
  const mine = w.role === 'owner' ? [] : items.results.filter((i) => i.undoable && i.actor === w.actor && i.ts > now - DAY_MS);
  if (mine.length) {
    for (const r of (await env.DB.prepare('SELECT type, id, MAX(n) AS n FROM audit WHERE "before" IS NOT NULL AND id IN (' + marks(mine) + ') GROUP BY type, id')
      .bind(...mine.map((i) => i.id)).all()).results) last[r.type + ' ' + r.id] = r.n;
  }
  for (const i of items.results) {
    i.undoable = !!i.undoable && UNDOABLE.includes(i.action);
    // What this person may hand to restore: the owner any such row, a reviewer their own from the last 24 hours.
    i.canUndo = i.undoable && (w.role === 'owner' || (i.actor === w.actor && i.ts > now - DAY_MS && last[i.type + ' ' + i.id] === i.n));
    if (i.evidence) i.evidence = list(i.evidence); else delete i.evidence;
    if (i.reason && isReason(i.reason)) i.reasonText = REASONS[i.reason];
  }
  // Account rows name a person, not a video: no title lookup for them.
  const subjects = items.results.filter((i) => i.type === 'channel' || i.type === 'video');
  const named = await withTitles(env, subjects, now);
  const by = new Map(subjects.map((s, i) => [s, named[i]]));
  return reply({ total, offset, limit, actors, actions, groups: Object.keys(GROUPS), items: items.results.map((i) => by.get(i) || i) });
}

// Who listed an entry: the label says since 18 Dec 2026; older labels are looked up in the audit log.
async function listerOf(env, type, id, label) {
  if (!label || label.state !== 'published') return null;
  if (label.decided_by) return label.decided_by;
  const row = await env.DB.prepare("SELECT actor FROM audit WHERE id = ? AND type = ? AND action IN ('approve', 'relist', 'restore') ORDER BY n DESC LIMIT 1").bind(id, type).first();
  return row ? row.actor : null;
}
// Somebody other than this reviewer who could settle a dispute: the owner (a password or token is set) or another active reviewer.
async function someoneElse(env, w) {
  if (passwordSetUp(env) || env.ADMIN_TOKEN) return true;
  const other = await env.DB.prepare("SELECT 1 AS x FROM moderators WHERE status = 'active' AND username <> ? LIMIT 1").bind(w.username).first();
  return !!other;
}

async function disputes(env, now, w) {
  const items = await rows(env, "SELECT n, type, id, contact, grounds, state, ts, decided_ts, reason, note, decided_by AS decidedBy FROM disputes ORDER BY state = 'open' DESC, n DESC LIMIT 200");
  const owner = !!w && w.role === 'owner';
  const by = {};
  for (const l of await rows(env, "SELECT l.id, l.decided_by FROM labels l JOIN disputes d ON d.type = l.type AND d.id = l.id WHERE d.state = 'open' AND l.state = 'published'")) by[l.id] = l.decided_by;
  const others = owner ? true : await someoneElse(env, w);
  for (const i of items) {
    // The contact is the owner's to see; reviewers never get the key at all. An empty one is null for the owner.
    if (owner) i.contact = i.contact || null; else delete i.contact;
    if (i.reason && isReason(i.reason)) i.reasonText = REASONS[i.reason];
    // A second appeal about an entry within 30 days of one being dismissed: the one further try the person gets.
    if (items.some((d) => d.type === i.type && d.id === i.id && d.n !== i.n && d.state === 'dismissed' && d.reason !== 'not_an_appeal' && d.decided_ts < i.ts && d.decided_ts > i.ts - DISPUTE_COOL_OFF_MS)) i.repeat = true;
    if (i.state === 'open') {
      i.listedBy = by[i.id] || null;
      // False when this person listed the entry themselves: someone else has to settle it.
      i.canSettle = owner || !(others && i.listedBy && i.listedBy === w.actor);
    }
  }
  return reply({ open: items.filter((i) => i.state === 'open').length, items: await withTitles(env, items, now) });
}

// Takes a published label down (tombstone kept), or forgets a rejection so the subject is pending again.
// The label then carries the reason and note of the removal, never the ones left from when it was listed.
const clearStatements = (env, now, label, type, id, actor, reason = null, note = null) => {
  if (!label) return [];
  if (label.state === 'published' || label.removed_ts) {
    return [env.DB.prepare("UPDATE labels SET state = 'removed', category = NULL, evidence = '[]', reason = ?, note = ?, ts = ?, removed_ts = ?, decided_by = ? WHERE type = ? AND id = ?")
      .bind(reason, note, now, label.state === 'published' ? now : label.removed_ts, actor || null, type, id)];
  }
  return [env.DB.prepare('DELETE FROM labels WHERE type = ? AND id = ?').bind(type, id)];
};
// Undoing a decision puts the subject back in the queue. A published label still leaves its tombstone ('undone').
const undoStatements = (env, now, label, type, id, actor) => {
  if (label && (label.state === 'published' || label.removed_ts)) {
    return [env.DB.prepare("UPDATE labels SET state = 'undone', category = NULL, evidence = '[]', reason = NULL, note = NULL, ts = ?, removed_ts = ?, decided_by = ? WHERE type = ? AND id = ?")
      .bind(now, label.state === 'published' ? now : label.removed_ts, actor || null, type, id)];
  }
  return clearStatements(env, now, label, type, id, actor);
};
const labelOf = (env, type, id) => env.DB.prepare('SELECT state, category, evidence, reason, note, decided_by, ts, removed_ts FROM labels WHERE type = ? AND id = ?').bind(type, id).first();
const STATES = ['published', 'rejected', 'removed', 'undone'];
const stamp = (v) => Number.isSafeInteger(v) && v >= 0;
const text300 = (v) => v === null || v === undefined || (typeof v === 'string' && v.length <= 300);
// A label exactly as it stood before a decision, so that undoing the decision can put it back: null when there was none.
// It is kept by the SERVER, in the audit row of the decision; the browser is never trusted to say what "before" was.
const snapshot = (l) => (l ? { state: l.state, category: l.state === 'published' ? l.category || null : null, evidence: list(l.evidence), reason: l.reason || null,
  note: l.note || null, by: l.decided_by || null, ts: l.ts, removed_ts: l.removed_ts || null } : null);
// The checked statement that writes a stored snapshot back (or deletes the label for null); undefined when it is not one.
function restoreStatement(env, type, id, to) {
  if (to === null) return env.DB.prepare('DELETE FROM labels WHERE type = ? AND id = ?').bind(type, id);
  if (!to || typeof to !== 'object' || !STATES.includes(to.state) || !stamp(to.ts)) return undefined;
  const listed = to.state === 'published';
  if (listed ? !CATEGORIES.includes(to.category) : to.category !== null && to.category !== undefined) return undefined;
  if (to.removed_ts !== null && to.removed_ts !== undefined && !stamp(to.removed_ts)) return undefined;
  if (!text300(to.reason) || !text300(to.note) || !text300(to.by)) return undefined;
  const evidence = to.evidence === undefined || to.evidence === null ? [] : to.evidence;
  if (!Array.isArray(evidence) || evidence.length > 20 || !evidence.every((v) => typeof v === 'string' && VID.test(v))) return undefined;
  if (type === 'video' && listed && !(evidence.length === 1 && evidence[0] === id)) return undefined;
  return env.DB.prepare('INSERT OR REPLACE INTO labels (type, id, state, category, evidence, reason, note, decided_by, ts, removed_ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(type, id, to.state, listed ? to.category : null, JSON.stringify(listed ? evidence : []), to.reason || null, to.note || null, to.by || null, to.ts, listed ? null : to.removed_ts || null);
}

// Limits on one reviewer, so a stolen or careless account cannot rewrite the list in minutes. Never for the owner.
// Returns { writes } to put in the decision's batch, or { refused } (429 with Retry-After; one audit row an hour says so).
export const UPHELD_HOLD_MS = 90 * DAY_MS;
export const MOD_LIMITS = (env) => ({ decisionsHourly: num(env.MOD_DECISIONS_HOURLY, 120), unlistDaily: num(env.MOD_UNLIST_DAILY, 40),
  listDaily: num(env.MOD_LIST_DAILY, 200), newListDaily: num(env.MOD_NEW_LIST_DAILY, 25), unreportedDaily: num(env.MOD_UNREPORTED_DAILY, 20) });
// An account is "new" for its first 14 days: it lists far fewer entries a day.
export const MOD_NEW_MS = 14 * DAY_MS;
// What a reviewer needs to list a whole channel: this many evidence videos, or a note this long.
export const CHANNEL_EVIDENCE = 3, CHANNEL_NOTE_MIN = 30;
const WHAT = { md: 'decisions this hour', mu: 'entries taken off the list today', ml: 'entries listed today', mn: 'entries listed today that nobody reported' };
// A report that did not come from the reviewer's own network (w.ip, w.net: set for a reviewer's request).
const ELSEWHERE = "c.ip_hash <> ? AND COALESCE(c.net_hash, '') <> ?";
// lists: null, or { type, id } of an entry this decision puts ON the list.
async function capped(env, now, w, unlists, lists = null) {
  if (w.role === 'owner') return { writes: [] };
  const L = MOD_LIMITS(env);
  const checks = [['md:' + w.username, L.decisionsHourly, 'hour', 1], ['mu:' + w.username, L.unlistDaily, 'day', unlists ? 1 : 0]];
  if (lists) {
    const m = await env.DB.prepare('SELECT created FROM moderators WHERE username = ?').bind(w.username).first();
    // "Reported" means by somebody else: a report from the network this reviewer is on now does not count.
    const reported = await env.DB.prepare('SELECT 1 AS x FROM concerns c WHERE c.type = ? AND c.id = ? AND c.vote = 1 AND ' + ELSEWHERE +
      (lists.type === 'video' ? ' UNION ALL SELECT 1 FROM word_hits c WHERE c.video = ? AND ' + ELSEWHERE : '') + ' LIMIT 1')
      .bind(lists.type, lists.id, w.ip || '', w.net || '', ...(lists.type === 'video' ? [lists.id, w.ip || '', w.net || ''] : [])).first();
    checks.push(['ml:' + w.username, m && m.created > now - MOD_NEW_MS ? Math.min(L.newListDaily, L.listDaily) : L.listDaily, 'day', 1],
      ['mn:' + w.username, L.unreportedDaily, 'day', reported ? 0 : 1]);
  }
  const gate = await limits(env, checks, now);
  // Counted before the work, in a batch of its own, so a burst of parallel requests cannot pass the limit together.
  if (gate.ok && await gate.take()) return { writes: [] };
  const span = gate.window === 'hour' ? HOUR_MS : DAY_MS;
  const retryAfter = Math.max(1, Math.ceil((span - (now % span)) / 1000));
  const what = WHAT[String(gate.key || '').slice(0, 2)] || (gate.window === 'hour' ? WHAT.md : 'decisions today');
  // The owner is told through History: one row per reviewer per hour at most, so hammering the limit writes nothing more.
  await env.DB.prepare("INSERT INTO audit (ts, actor, action, type, id, reason) SELECT ?, ?, 'limit reached', 'moderator', ?, ? WHERE NOT EXISTS " +
    "(SELECT 1 FROM audit WHERE actor = ? AND action = 'limit reached' AND ts > ?)").bind(now, w.actor, w.username, what, w.actor, now - HOUR_MS).run();
  return { refused: json({ error: 'limit reached: ' + what, code: 'limit', retryAfter }, 429, { ...PRIVATE, 'retry-after': String(retryAfter) }) };
}
// After a dispute about an entry was upheld, no reviewer lists it again for 90 days: only the owner.
const HELD = () => reply({ error: 'a dispute about this entry was upheld: only the owner can list it again for 90 days', code: 'dispute_upheld' }, 403);
const held = async (env, now, w, type, id) => w.role !== 'owner' && !!(await env.DB.prepare("SELECT 1 AS x FROM disputes WHERE type = ? AND id = ? AND state = 'upheld' AND decided_ts > ? LIMIT 1")
  .bind(type, id, now - UPHELD_HOLD_MS).first());
const auditNumber = async (env, now, actor, id) => {
  const row = await env.DB.prepare('SELECT n FROM audit WHERE actor = ? AND ts = ? AND id = ? AND "before" IS NOT NULL ORDER BY n DESC LIMIT 1').bind(actor, now, id).first();
  return row ? row.n : null;
};
// A guard for the head of a decision's batch: it writes nothing when the label is still as it was read (same ts, or
// still absent), and otherwise breaks a NOT NULL rule, which makes the database undo the whole batch.
const unchanged = (env, type, id, label) => env.DB.prepare("INSERT INTO rate (day, key, n) SELECT 'guard', 'guard', NULL WHERE COALESCE((SELECT ts FROM labels WHERE type = ? AND id = ?), -1) <> ?")
  .bind(type, id, label ? label.ts : -1);
// Runs such a batch: false when the guard stopped it (someone else decided first), and nothing was written.
// Whether a failed batch was the guard: the usual wording says so at once; with any other wording the label is read
// once more (only then). Its ts is no longer the one decided on: someone else was first. Unchanged, and not a
// constraint error: a real failure, passed on.
async function written(env, statements, type, id, label) {
  try { await env.DB.batch(statements); return true; } catch (e) {
    if (/NOT NULL|constraint/i.test(String(e && e.message))) return false;
    const now = await env.DB.prepare('SELECT ts FROM labels WHERE type = ? AND id = ?').bind(type, id).first();
    if ((now ? now.ts : -1) !== (label ? label.ts : -1)) return false;
    throw e;
  }
}
const conflict = (label) => reply({ error: 'already decided', by: (label && label.decided_by) || null, state: label ? label.state : null }, 409);

// Undo: puts back the label as it stood before one decision, read from that decision's audit row.
async function restore(env, body, now, w) {
  if (body.to !== undefined) return bad('restore takes audit: the number of the decision to undo (a label sent by the browser is not accepted)');
  if (!Number.isSafeInteger(body.audit) || body.audit < 1) return bad('restore needs audit: the number of the decision to undo');
  const row = await env.DB.prepare('SELECT n, ts, actor, action, type, id, "before" FROM audit WHERE n = ?').bind(body.audit).first();
  if (!row || row.before === null || row.before === undefined || !UNDOABLE.includes(row.action) || !validSubject(row.type, row.id)) {
    return reply({ error: 'no decision with that number can be undone' }, 404);
  }
  if ((body.id !== undefined && body.id !== row.id) || (body.type !== undefined && body.type !== row.type)) return bad('that decision is about a different entry');
  const { type, id } = row;
  const label = await labelOf(env, type, id);
  if (w.role !== 'owner') {
    if (row.actor !== w.actor) return reply({ error: 'you can only undo your own decisions' }, 403);
    if (row.ts <= now - DAY_MS) return reply({ error: 'that decision is more than 24 hours old: ask the owner' }, 403);
    // Only while it is still the last word on the entry: nobody undoes past someone else's later decision.
    const latest = await env.DB.prepare('SELECT n, actor FROM audit WHERE id = ? AND type = ? AND "before" IS NOT NULL ORDER BY n DESC LIMIT 1').bind(id, type).first();
    if (latest && latest.n !== row.n) return reply({ error: 'already decided', by: latest.actor, state: label ? label.state : null }, 409);
  }
  let to;
  try { to = JSON.parse(row.before); } catch (e) { to = undefined; }
  const statement = restoreStatement(env, type, id, to);
  if (!statement) return reply({ error: 'no decision with that number can be undone' }, 404);
  // A restore that puts an entry back ON the list is logged as that ('relist', with its category), never as a plain undo.
  const relist = !!to && to.state === 'published';
  if (relist && await held(env, now, w, type, id)) return HELD();
  // Taking a listed entry off, or moving it back to an earlier category, counts as an un-listing.
  const listed = !!label && label.state === 'published';
  const cap = await capped(env, now, w, listed && (!relist || label.category !== to.category), relist && !listed ? { type, id } : null);
  if (cap.refused) return cap.refused;
  const done = await written(env, [unchanged(env, type, id, label), statement, ...cap.writes, logged(env, now, w.actor, relist ? 'relist' : 'restore', type, id, relist ? to.category : null, to ? to.state : 'none',
    { before: JSON.stringify(snapshot(label)), note: 'undo of entry ' + row.n, evidence: relist ? JSON.stringify(to.evidence || []) : undefined })], type, id, label);
  if (!done) return conflict(await labelOf(env, type, id));
  return reply({ ok: true, before: snapshot(label), state: to ? to.state : null, audit: await auditNumber(env, now, w.actor, id) });
}

async function decide(env, body, now, w) {
  const { decision, category } = body;
  if (decision === 'restore') return restore(env, body, now, w);
  const actor = w.actor;
  const type = body.type || (body.channel ? 'channel' : undefined);
  const id = body.id || body.channel;
  if (!validSubject(type, id) || !['approve', 'reject', 'clear'].includes(decision)) return bad('bad subject or decision');
  const reason = body.reason === undefined || body.reason === '' ? null : body.reason;
  if (reason !== null && !isReason(reason)) return bad('bad reason');
  if (!text300(body.note)) return bad('bad note');
  const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null;
  const label = await labelOf(env, type, id);
  // The page says what it was looking at (the label's ts, or null for none): if someone decided in between, say so.
  if (body.expect !== undefined) {
    if (body.expect !== null && !stamp(body.expect)) return bad('bad expect');
    if ((label ? label.ts : null) !== body.expect) return conflict(label);
  } else if (label && w.kind === 'session') {
    // A signed-in page must say which state it was looking at, or two people overwrite each other without knowing.
    return reply({ error: 'this entry already has a decision: send expect (the ts of the decision you were shown)', code: 'expect_required', state: label.state, ts: label.ts }, 400);
  }
  // Moving a listed entry to another category takes it off the category families chose, so it counts as taking it off.
  const moves = !!label && label.state === 'published' && decision === 'approve' && label.category !== category;
  const unlists = !!label && label.state === 'published' && (decision !== 'approve' || label.category !== category);
  const needs = decision === 'reject' ? 'reject' : moves ? 'recategorise' : unlists ? 'unlist' : null;
  const wrong = needs ? reasonFor(needs, reason, note, w) : reason === 'other' ? reasonFor('approve', reason, note, w) : null;
  if (wrong) return wrong;
  const statements = [];
  let evidence;
  if (decision === 'approve') {
    if (!CATEGORIES.includes(category)) return bad('approve needs a category');
    if (await held(env, now, w, type, id)) return HELD();
    evidence = [id];
    if (type === 'channel') {
      // A reviewer lists a whole channel on evidence: videos really reported for it (or known to be its videos), or
      // failing any, a note that says why. An evidence ID that is neither is refused, so nothing made up is recorded.
      const given = body.evidence === undefined || body.evidence === null ? [] : body.evidence;
      if (!Array.isArray(given) || !given.every((v) => typeof v === 'string' && VID.test(v))) return bad('evidence must be video IDs');
      evidence = [...new Set(given)];
      if (evidence.length > 20) return bad('a channel takes at most 20 evidence video IDs');
      if (w.role !== 'owner') {
        if (evidence.length) {
          // Reported for this channel by somebody not on the reviewer's own network, or looked up as this channel's video.
          const known = new Set((await env.DB.prepare("SELECT cv.video AS v FROM concern_videos cv JOIN concerns c ON c.user_hash = cv.user_hash AND c.type = 'channel' AND c.id = cv.channel " +
            'WHERE cv.channel = ? AND cv.video IN (' + marks(evidence) + ') AND ' + ELSEWHERE + " UNION SELECT id FROM meta WHERE type = 'video' AND channel_id = ? AND id IN (" + marks(evidence) + ')')
            .bind(id, ...evidence, w.ip || '', w.net || '', id, ...evidence).all()).results.map((r) => r.v));
          const unknown = evidence.filter((v) => !known.has(v));
          if (unknown.length) return reply({ error: 'evidence must be videos reported for this channel', code: 'bad_evidence', unknown }, 400);
        }
        // A whole channel takes three videos somebody else reported, or failing that a note that really says why.
        if (evidence.length < CHANNEL_EVIDENCE) {
          if (!note || note.length < CHANNEL_NOTE_MIN) {
            return reply({ error: 'listing a channel needs ' + CHANNEL_EVIDENCE + ' evidence videos reported for it, or a note of at least ' + CHANNEL_NOTE_MIN + ' characters that says why',
              code: 'evidence_required', evidence: CHANNEL_EVIDENCE, note: CHANNEL_NOTE_MIN }, 400);
          }
          if (new Set(note.toLowerCase().replace(/\s/g, '')).size < 3) return reply({ error: 'the note must say why in words', code: 'bad_note' }, 400);
        }
        // A new account (under 14 days) does not list a channel that nobody elsewhere has reported: that is the owner's.
        const m = await env.DB.prepare('SELECT created FROM moderators WHERE username = ?').bind(w.username).first();
        if (m && m.created > now - MOD_NEW_MS && !(label && label.state === 'published')) {
          const elsewhere = await env.DB.prepare("SELECT 1 AS x FROM concerns c WHERE c.type = 'channel' AND c.id = ? AND c.vote = 1 AND " + ELSEWHERE + ' LIMIT 1').bind(id, w.ip || '', w.net || '').first();
          if (!elsewhere) return reply({ error: 'needs_owner', code: 'needs_owner', message: 'In its first 14 days an account cannot list a channel that nobody has reported: ask the owner.' }, 403);
        }
      }
    }
    statements.push(env.DB.prepare("INSERT INTO labels (type, id, state, category, evidence, reason, note, decided_by, ts) VALUES (?, ?, 'published', ?, ?, ?, ?, ?, ?) " +
      'ON CONFLICT(type, id) DO UPDATE SET state = excluded.state, category = excluded.category, evidence = excluded.evidence, ' +
      'reason = excluded.reason, note = excluded.note, decided_by = excluded.decided_by, ts = excluded.ts, removed_ts = NULL').bind(type, id, category, JSON.stringify(evidence), reason, note, actor, now));
  } else if (decision === 'reject') {
    const gone = label ? (label.state === 'published' ? now : label.removed_ts) : null;
    statements.push(env.DB.prepare("INSERT INTO labels (type, id, state, reason, note, decided_by, ts, removed_ts) VALUES (?, ?, 'rejected', ?, ?, ?, ?, ?) " +
      "ON CONFLICT(type, id) DO UPDATE SET state = excluded.state, category = NULL, evidence = '[]', reason = excluded.reason, note = excluded.note, " +
      'decided_by = excluded.decided_by, ts = excluded.ts, removed_ts = excluded.removed_ts').bind(type, id, reason, note, actor, now, gone));
  } else {
    statements.push(...(body.undo === true ? undoStatements(env, now, label, type, id, actor) : clearStatements(env, now, label, type, id, actor, reason, note)));
  }
  const cap = await capped(env, now, w, unlists, decision === 'approve' && !(label && label.state === 'published') ? { type, id } : null);
  if (cap.refused) return cap.refused;
  statements.push(...cap.writes, logged(env, now, actor, decision, type, id, decision === 'approve' ? category : null,
    reason || (decision === 'approve' && body.source === 'links' ? 'added by link' : null) || (decision === 'clear' && body.undo === true ? 'undo' : null),
    { before: JSON.stringify(snapshot(label)), note, evidence: decision === 'approve' ? JSON.stringify(evidence) : undefined }));
  // The decision is written only if the label is still the one read above: of two people deciding at once, one gets 409.
  if (!(await written(env, [unchanged(env, type, id, label), ...statements], type, id, label))) return conflict(await labelOf(env, type, id));
  return reply({ ok: true, before: snapshot(label), audit: await auditNumber(env, now, actor, id) });
}

// An upheld dispute takes the label down; a dismissed one leaves it. A reason code is needed either way (the disputer
// can read it with their reference code), and a reviewer does not settle a dispute about an entry they listed.
async function settle(env, body, now, w) {
  const { n, outcome } = body;
  if (!Number.isInteger(n) || !['upheld', 'dismissed'].includes(outcome)) return bad('bad dispute or outcome');
  if (!text300(body.note)) return bad('bad note');
  const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null;
  const wrong = reasonFor(outcome, body.reason, note, w);
  if (wrong) return wrong;
  // Turning an appeal down always comes with words the person can read, not a code alone (junk, 'not_an_appeal', says it all).
  if (outcome === 'dismissed' && body.reason !== 'not_an_appeal' && w.kind === 'session' && (!note || note.length < NOTE_MIN)) {
    return reply({ error: 'dismissing an appeal needs a note of at least ' + NOTE_MIN + ' characters', code: 'note_required' }, 400);
  }
  const d = await env.DB.prepare("SELECT type, id FROM disputes WHERE n = ? AND state = 'open'").bind(n).first();
  if (!d) return reply({ error: 'no open dispute with that number' }, 404);
  const label = await labelOf(env, d.type, d.id);
  if (w.role !== 'owner' && (await listerOf(env, d.type, d.id, label)) === w.actor && await someoneElse(env, w)) {
    return reply({ error: 'someone else must settle a dispute about an entry you listed' }, 403);
  }
  const unlists = outcome === 'upheld' && !!label && label.state === 'published';
  const cap = await capped(env, now, w, unlists);
  if (cap.refused) return cap.refused;
  // Two people settling one dispute at the same moment: the batch is headed by guards (the dispute is still open; when
  // the entry comes off the list, its label is still the one read above), so one of them is written and the other gets 409.
  const statements = [
    env.DB.prepare("INSERT INTO rate (day, key, n) SELECT 'guard', 'guard', NULL WHERE NOT EXISTS (SELECT 1 FROM disputes WHERE n = ? AND state = 'open')").bind(n),
    ...(unlists ? [unchanged(env, d.type, d.id, label)] : []),
    env.DB.prepare("UPDATE disputes SET state = ?, decided_ts = ?, reason = ?, note = ?, decided_by = ? WHERE n = ? AND state = 'open'").bind(outcome, now, body.reason, note, w.actor, n), ...cap.writes];
  if (unlists) statements.push(...clearStatements(env, now, label, d.type, d.id, w.actor, body.reason, note));
  statements.push(logged(env, now, w.actor, 'dispute ' + outcome, d.type, d.id, null, body.reason, { before: unlists ? JSON.stringify(snapshot(label)) : undefined, note }));
  try { await env.DB.batch(statements); } catch (e) {
    // Whether it was a guard is read, not taken from the wording of the error: the dispute is no longer open, or the label has changed.
    const still = await env.DB.prepare("SELECT 1 AS x FROM disputes WHERE n = ? AND state = 'open'").bind(n).first();
    const after = unlists ? await env.DB.prepare('SELECT ts FROM labels WHERE type = ? AND id = ?').bind(d.type, d.id).first() : null;
    if (!still || (unlists && (after ? after.ts : -1) !== label.ts)) return reply({ error: 'already decided' }, 409);
    throw e;
  }
  return reply({ ok: true });
}

// Owner only: walk one actor's decisions back. For every entry they decided since `since`, the label goes back to how
// it stood before their FIRST decision in that time, but only where their decision is still the last word (an entry
// someone else has decided since is left alone and reported). At most REVERT_BATCH entries a call; `more` says to call again.
export const REVERT_BATCH = 40;
async function revert(env, body, now, w) {
  const actor = typeof body.actor === 'string' ? body.actor.trim().slice(0, 40) : '';
  const since = typeof body.since === 'string' ? Date.parse(body.since) : body.since;
  if (!actor) return bad('revert needs actor: a username');
  if (!stamp(since)) return bad('revert needs since: a time (ISO 8601, or milliseconds)');
  const mine = (await env.DB.prepare('SELECT n, type, id, action, "before" FROM audit WHERE actor = ? AND ts >= ? AND "before" IS NOT NULL AND action IN (' + marks(UNDOABLE) + ') ORDER BY n ASC LIMIT 5000')
    .bind(actor, since, ...UNDOABLE).all()).results;
  const first = new Map(), last = new Map();
  for (const r of mine) { if (!first.has(r.id)) first.set(r.id, r); last.set(r.id, r.n); }
  const ids = [...first.keys()];
  // The latest decision on each of those entries, by anyone: one query whatever the number of entries.
  const latest = {};
  for (const r of (await env.DB.prepare('SELECT id, n, actor FROM audit WHERE n IN (SELECT MAX(n) FROM audit WHERE "before" IS NOT NULL AND id IN ' +
    '(SELECT id FROM audit WHERE actor = ? AND ts >= ? AND "before" IS NOT NULL AND action IN (' + marks(UNDOABLE) + ')) GROUP BY id)').bind(actor, since, ...UNDOABLE).all()).results) latest[r.id] = r;
  const todo = [], skipped = [];
  for (const id of ids) {
    const r = first.get(id);
    if (latest[id] && latest[id].n !== last.get(id)) skipped.push({ type: r.type, id, decidedSinceBy: latest[id].actor });
    else todo.push(r);
  }
  const dry = body.dryRun === true;
  const batch = dry ? todo : todo.slice(0, REVERT_BATCH);
  const statements = [], reverted = [];
  // The labels as they stand now, for this round's entries (40 at most), in one query.
  const current = {};
  if (!dry && batch.length) {
    for (const l of (await env.DB.prepare('SELECT type, id, state, category, evidence, reason, note, decided_by, ts, removed_ts FROM labels WHERE id IN (' + marks(batch) + ')')
      .bind(...batch.map((r) => r.id)).all()).results) current[l.type + ' ' + l.id] = l;
  }
  for (const r of batch) {
    let to;
    try { to = JSON.parse(r.before); } catch (e) { to = undefined; }
    const statement = validSubject(r.type, r.id) ? restoreStatement(env, r.type, r.id, to) : undefined;
    if (!statement) { skipped.push({ type: r.type, id: r.id, error: 'stored state not usable' }); continue; }
    reverted.push({ type: r.type, id: r.id, to: to ? to.state : 'none', audit: r.n });
    if (dry) continue;
    const label = current[r.type + ' ' + r.id] || null;
    statements.push(statement, logged(env, now, w.actor, 'revert', r.type, r.id, to && to.state === 'published' ? to.category : null, to ? to.state : 'none',
      { before: JSON.stringify(snapshot(label)), note: 'revert of ' + actor + ' (entry ' + r.n + ')' }));
  }
  if (statements.length) await env.DB.batch(statements);
  return reply({ ok: true, dryRun: dry, actor, since, reverted, skipped, more: !dry && todo.length > batch.length });
}

const readBody = async (request, limit = 40000) => readJson(request, limit, PRIVATE);
const OWNER_ROUTES = ['/admin/moderators/create', '/admin/moderators/status', '/admin/moderators/reset', '/admin/applications/decide', '/admin/requests/dismiss',
  '/admin/revert', '/admin/sessions/clear'];
// Every route and the methods it takes, so a known path with the wrong method answers 405 with Allow.
const GETS = ['/admin/session', '/admin/pending', '/admin/labels', '/admin/disputes', '/admin/rejected', '/admin/log', '/admin/moderators'];
const POSTS = ['/admin/login', '/admin/logout', '/admin/forgot', '/admin/reset-check', '/admin/reset', '/admin/password', '/admin/skip', '/admin/decide', '/admin/dispute',
  '/admin/resolve', ...OWNER_ROUTES];
export const adminAllow = (path) => (GETS.includes(path) ? 'GET, HEAD, OPTIONS' : POSTS.includes(path) ? 'POST, OPTIONS' : null);

export async function admin(request, env, path, now) {
  const url = new URL(request.url);
  const allowed = adminAllow(path);
  if (allowed && !allowed.split(', ').includes(request.method)) return json({ error: 'method not allowed' }, 405, { ...PRIVATE, allow: allowed });
  // Sign-in, sign-out and "am I signed in" are the only routes that need no credentials, with the two password-link routes.
  if (path === '/admin/session' && request.method === 'GET') return status(request, env, now);
  // Sign-in and "forgot my password" store a hash of the network: without the secret salt that could be turned back
  // into an address, so they wait for it like the public write routes do.
  if (request.method === 'POST' && ['/admin/login', '/admin/forgot', '/admin/reset-check', '/admin/reset'].includes(path) && !configured(env)) return json({ error: 'not configured' }, 503, PRIVATE);
  if (path === '/admin/login' && request.method === 'POST') return login(request, env, now);
  if (path === '/admin/logout' && request.method === 'POST') return logout(request, env, now);
  if (request.method === 'POST' && path === '/admin/forgot') return forgot(request, env, now);
  if (request.method === 'POST' && path === '/admin/reset-check') return resetCheck(request, env, now);
  if (request.method === 'POST' && path === '/admin/reset') return resetPassword(request, env, now);
  const w = await who(request, env, now);
  if (!w) return reply({ error: 'no' }, 401);
  // The network a reviewer is on now: their own reports from it do not count as somebody's report (see capped()).
  if (w.role !== 'owner') { w.ip = await ipHash(request, env); w.net = await netHash(request, env); }
  // A cookie is sent by the browser on its own, so a change made with one must come from our own page.
  if (w.kind === 'session' && request.method !== 'GET' && !sameSite(request)) return reply({ error: 'not from this site' }, 403);
  if (request.method === 'GET') {
    if (path === '/admin/pending') return pending(env, now, url.searchParams, w);
    if (path === '/admin/labels') return labels(env, now, url.searchParams);
    if (path === '/admin/disputes') return disputes(env, now, w);
    if (path === '/admin/rejected') return rejected(env, now, url.searchParams);
    if (path === '/admin/log') return log(env, now, url.searchParams, w);
    if (path === '/admin/moderators') return w.role === 'owner' ? overview(env) : reply({ error: 'owner only' }, 403);
  }
  if (request.method === 'POST' && (OWNER_ROUTES.includes(path) || path === '/admin/password' || path === '/admin/skip')) {
    if (OWNER_ROUTES.includes(path) && w.role !== 'owner') return reply({ error: 'owner only' }, 403);
    const read = await readBody(request);
    if (read.refused) return read.refused;
    if (path === '/admin/password') return changePassword(request, env, now, w, read.body);
    if (path === '/admin/skip') {
      if (!validSubject(read.body.type, read.body.id)) return bad('bad subject');
      // A skip is a row in the log, so it counts towards the reviewer's hourly limit like a decision.
      const cap = await capped(env, now, w, false);
      if (cap.refused) return cap.refused;
      await env.DB.batch([...cap.writes, logged(env, now, w.actor, 'skip', read.body.type, read.body.id)]);
      return reply({ ok: true });
    }
    if (path === '/admin/revert') {
      const res = await revert(env, read.body, now, w);
      if (res.status === 200) await forgetList(url.origin);
      return res;
    }
    if (path === '/admin/sessions/clear') {
      // Signs everyone out, the owner included: used after the admin token or the owner password is changed.
      await env.DB.batch([env.DB.prepare('DELETE FROM sessions'), env.DB.prepare('DELETE FROM mod_sessions'),
        logged(env, now, w.actor, 'sessions cleared', 'moderator', 'everyone')]);
      return reply({ ok: true });
    }
    return ownerAction(request, env, path, now, w, read.body);
  }
  if (request.method === 'POST' && (path === '/admin/decide' || path === '/admin/dispute' || path === '/admin/resolve')) {
    const read = await readBody(request);
    if (read.refused) return read.refused;
    const body = read.body;
    // Looking links up decides nothing: the list stays as it is.
    if (path === '/admin/resolve') {
      const found = await resolve(env, body.text, now);
      return found ? reply(found) : bad('text must be a string of links or IDs');
    }
    const res = path === '/admin/decide' ? await decide(env, body, now, w) : await settle(env, body, now, w);
    if (res.status === 200) await forgetList(url.origin);
    return res;
  }
  return reply({ error: 'not found' }, 404);
}

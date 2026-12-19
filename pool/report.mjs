// SPDX-License-Identifier: AGPL-3.0-only
// The public writes: a parent's report, and a dispute about a listed entry.
import { CATEGORIES, UC, VID, HEX32, json, sha256, num, ipHash, netHash, rateKey, wideKey, budget, budgets, limits, slowDown, readWrite, validSubject, COUNTER_ROWS, REPORT_ROWS } from './common.mjs';

const given = (v) => v !== undefined && v !== null && v !== '';
const short = (v, max) => v === undefined || v === null || (typeof v === 'string' && v.length <= max);

// One report, checked: {item} with the clean fields, or {error}.
function check(raw) {
  if (!raw || typeof raw !== 'object') return { error: 'bad report' };
  const { channel, video, category, vote, kind } = raw;
  if (given(kind) && kind !== 'word') return { error: 'bad kind' };
  if (kind === 'word') {
    // A video hidden by a blocked word: the video ID alone, never a channel, category, word or profile.
    if (!(typeof video === 'string' && VID.test(video)) || given(channel) || given(category)) return { error: 'bad word report' };
    if (vote !== 0 && vote !== 1) return { error: 'bad vote' };
  }
  if (given(channel) && !(typeof channel === 'string' && UC.test(channel))) return { error: 'bad channel' };
  if (given(video) && !(typeof video === 'string' && VID.test(video))) return { error: 'bad video' };
  if (!given(channel) && !given(video)) return { error: 'need a channel or a video' };
  if (vote !== 0 && vote !== 1 && vote !== -1) return { error: 'bad vote' };
  if (vote === 1 && kind !== 'word' && !CATEGORIES.includes(category)) return { error: 'bad category' };
  return { item: { channel, video, category, vote, kind } };
}

export const MAX_BATCH = 10;
export const MAX_REPORT_BYTES = 4096;
// The limits, with the defaults wrangler.toml also states. All are per UTC day unless they say per hour.
export const LIMITS = (env) => ({
  installDaily: num(env.USER_DAILY, 100), networkDaily: num(env.HOUSEHOLD_DAILY, 300),
  wordInstallHourly: num(env.WORD_USER_HOURLY, 60), wordNetworkHourly: num(env.WORD_HOUSEHOLD_HOURLY, 200),
  newSubjectsNetworkDaily: num(env.NEW_SUBJECTS_DAILY, 30), newSubjectsWideDaily: num(env.NEW_SUBJECTS_WIDE_DAILY, 90), newSubjectsDaily: num(env.NEW_SUBJECTS_TOTAL_DAILY, 2000),
  newWordVideosNetworkDaily: num(env.NEW_WORD_SUBJECTS_DAILY, 60), newWordVideosDaily: num(env.NEW_WORD_SUBJECTS_TOTAL_DAILY, 2000),
  disputesNetworkDaily: num(env.DISPUTE_DAILY, 5), disputesDaily: num(env.DISPUTE_TOTAL_DAILY, 100), openPerEntry: 3
});

const marks = (list) => list.map(() => '?').join(',');
// Which of these subjects the service has never heard of (no report, no word hit, no decision): one read.
async function unknown(env, items) {
  const channels = [...new Set(items.filter((i) => given(i.channel)).map((i) => i.channel))];
  const videos = [...new Set(items.filter((i) => !given(i.channel)).map((i) => i.video))];
  const parts = [], binds = [];
  if (channels.length) {
    parts.push("SELECT id FROM concerns WHERE type = 'channel' AND id IN (" + marks(channels) + ')', "SELECT id FROM labels WHERE type = 'channel' AND id IN (" + marks(channels) + ')');
    binds.push(...channels, ...channels);
  }
  if (videos.length) {
    parts.push("SELECT id FROM concerns WHERE type = 'video' AND id IN (" + marks(videos) + ')', "SELECT id FROM labels WHERE type = 'video' AND id IN (" + marks(videos) + ')',
      'SELECT video AS id FROM word_hits WHERE video IN (' + marks(videos) + ')');
    binds.push(...videos, ...videos, ...videos);
  }
  if (!parts.length) return new Set();
  const known = new Set((await env.DB.prepare(parts.join(' UNION ')).bind(...binds).all()).results.map((r) => r.id));
  return new Set([...channels, ...videos].filter((id) => !known.has(id)));
}

// A report is one body, or {user, client, version, reports: [up to 10 of them]} to save requests.
// Cost: two reads, then ONE batch of writes when everything is admitted; a refused request writes nothing at all.
export async function report(request, env, now) {
  const { body, refused } = await readWrite(request, MAX_REPORT_BYTES);
  if (refused) return refused;
  const { user, client, version } = body;
  if (typeof user !== 'string' || !HEX32.test(user)) return json({ error: 'bad user' }, 400);
  if (!short(client, 32) || !short(version, 16)) return json({ error: 'bad client' }, 400);
  const batch = body.reports !== undefined;
  const raws = batch ? body.reports : [body];
  if (!Array.isArray(raws) || raws.length < 1 || raws.length > MAX_BATCH) return json({ error: 'bad batch' }, 400);
  let items = [];
  for (const raw of raws) {
    // In a batch the TV states kind, vote and category once, beside `reports`; an item may still carry its own.
    const c = check(batch && raw && typeof raw === 'object' && !Array.isArray(raw) ? { kind: body.kind, vote: body.vote, category: body.category, ...raw } : raw);
    if (c.error) return json({ error: c.error }, 400);
    items.push(c.item);
  }
  const userHash = await sha256('user:' + user);
  const ip = await ipHash(request, env);       // kept with the report: counts distinct households per subject
  const net = await netHash(request, env);     // coarser: an IPv6 /48 (one customer's many /64s count once); an IPv4 address as it is
  const rk = await rateKey(request, env, now);  // for today's counters only
  const wk = await wideKey(request, env, now);
  const L = LIMITS(env);
  // A subject nobody has reported before is one more item in the reviewers' queue: those are limited per network and
  // for the whole service each day, so the queue cannot be buried under made-up IDs. Withdrawals are never "new".
  const fresh = await unknown(env, items.filter((i) => i.vote !== 0));
  const idOf = (i) => (given(i.channel) ? i.channel : i.video);
  const newBlocks = new Set(items.filter((i) => i.kind !== 'word' && fresh.has(idOf(i))).map(idOf));
  let newWords = new Set(items.filter((i) => i.kind === 'word' && fresh.has(i.video) && !newBlocks.has(i.video)).map((i) => i.video));
  let skipped = 0;
  if (newWords.size) {
    // Word hits are sent by the TV on its own, so a family over this limit is not refused: the new videos are left out.
    const room = await limits(env, [['nw:' + rk, L.newWordVideosNetworkDaily, 'day', newWords.size], ['nw:all', L.newWordVideosDaily, 'day', newWords.size]], now);
    if (!room.ok) {
      const before = items.length;
      items = items.filter((i) => !(i.kind === 'word' && newWords.has(i.video)));
      skipped = before - items.length;
      newWords = new Set();
    }
  }
  // What this install has already said (one read; none when every subject is new to the service). An item that would
  // store nothing (the same report sent again within a day, a withdrawal of nothing) is answered as accepted and is
  // neither counted nor drawn from the budget: a TV that sends its reports again costs no write at all.
  const said = items.some((i) => i.vote === 0 || !fresh.has(idOf(i))) ? await already(env, userHash, items) : null;
  const storing = said ? items.filter((i) => stores(said, i, now)) : items;
  // Word reports have their own, more generous hourly limits; block reports keep the strict daily ones.
  const words = storing.filter((i) => i.kind === 'word').length, blocks = storing.length - words;
  const statements = [];
  for (const item of storing) statements.push(...save(env, { ...item, client, version }, userHash, ip, net, now));
  const checks = [
    ['h:' + rk, L.networkDaily, 'day', blocks], ['u:' + userHash, L.installDaily, 'day', blocks],
    ['wh:' + rk, L.wordNetworkHourly, 'hour', words], ['wu:' + userHash, L.wordInstallHourly, 'hour', words],
    ['ns:' + rk, L.newSubjectsNetworkDaily, 'day', newBlocks.size], ['ns48:' + wk, L.newSubjectsWideDaily, 'day', newBlocks.size],
    ['ns:all', L.newSubjectsDaily, 'day', newBlocks.size],
    ['nw:' + rk, L.newWordVideosNetworkDaily, 'day', newWords.size], ['nw:all', L.newWordVideosDaily, 'day', newWords.size]];
  // The day's write budget for the public routes, in billed rows: this request's counters (2 each; the budget's own
  // three are added by budgets()) and its data rows (3 each: the table, its key, its index).
  // A request that stores nothing (every word video left out, or all of it said before) draws nothing.
  checks.push(...(statements.length ? budgets(env, COUNTER_ROWS * checks.filter((c) => c[3] > 0).length + REPORT_ROWS * statements.length, rk, wk) : []));
  const gate = await limits(env, checks, now);
  if (!gate.ok) return slowDown(now, gate.window, gate.key);
  // Counted first, in its own batch: a parallel burst cannot get more stored than the limits allow.
  if (!(await gate.take())) return slowDown(now, gate.window, gate.key);
  if (statements.length) await env.DB.batch(statements);
  // `accepted` is how many of the request were dealt with (the TV checks it equals what it sent, and would otherwise
  // send the batch again for ever); `skipped` says how many of those were left out as over the new-video allowance.
  const out = batch ? { ok: true, accepted: items.length + skipped } : { ok: true };
  if (skipped) out.skipped = skipped;
  return json(out);
}

// What this install has on record for the subjects of these items: { c: {id: row}, v: {'channel video': ts}, w: {video: ts} }.
async function already(env, userHash, items) {
  const subjects = [...new Set(items.filter((i) => i.kind !== 'word').map((i) => (given(i.channel) ? i.channel : i.video)))];
  const channels = [...new Set(items.filter((i) => i.kind !== 'word' && given(i.channel)).map((i) => i.channel))];
  const wordVideos = [...new Set(items.filter((i) => i.kind === 'word').map((i) => i.video))];
  const parts = [], binds = [];
  if (subjects.length) {
    parts.push("SELECT 'c' AS k, id AS a, '' AS b, category, vote, ts FROM concerns WHERE user_hash = ? AND type IN ('channel', 'video') AND id IN (" + marks(subjects) + ')');
    binds.push(userHash, ...subjects);
  }
  if (channels.length) {
    parts.push("SELECT 'v' AS k, channel AS a, video AS b, NULL AS category, NULL AS vote, ts FROM concern_videos WHERE user_hash = ? AND channel IN (" + marks(channels) + ')');
    binds.push(userHash, ...channels);
  }
  if (wordVideos.length) {
    parts.push("SELECT 'w' AS k, video AS a, '' AS b, NULL AS category, NULL AS vote, ts FROM word_hits WHERE user_hash = ? AND video IN (" + marks(wordVideos) + ')');
    binds.push(userHash, ...wordVideos);
  }
  const out = { c: {}, v: {}, w: {} };
  for (const r of (await env.DB.prepare(parts.join(' UNION ALL ')).bind(...binds).all()).results) {
    if (r.k === 'c') out.c[r.a] = r; else if (r.k === 'v') out.v[r.a + ' ' + r.b] = r.ts; else out.w[r.a] = r.ts;
  }
  return out;
}
// Whether storing this item would change anything: the same conditions the statements in save() carry.
function stores(said, { channel, video, category, vote, kind }, now) {
  const recent = (ts) => ts !== undefined && ts !== null && ts >= now - 86400000;
  if (kind === 'word') return vote === 0 ? said.w[video] !== undefined : !recent(said.w[video]);
  const id = given(channel) ? channel : video, row = said.c[id];
  if (vote === 0) return !!row || (given(channel) && Object.keys(said.v).some((k) => k.startsWith(id + ' ')));
  if (!row || row.vote !== vote || row.category !== (CATEGORIES.includes(category) ? category : CATEGORIES[0]) || !recent(row.ts)) return true;
  return given(channel) && vote === 1 && given(video) && !recent(said.v[id + ' ' + video]);
}

// The statements that store one report (the caller runs them in one batch).
// A repeat that changes nothing writes nothing: the row is only touched when the vote or category differs, or once a
// day to keep it from expiring. So a client (or anyone) sending the same reports again and again costs no row writes.
const STALE = ' - 86400000';
function save(env, { channel, video, category, vote, kind, client, version }, userHash, ip, net, now) {
  // With a channel the report is about the channel and the video is its evidence.
  if (kind === 'word') {
    if (vote === 0) return [env.DB.prepare('DELETE FROM word_hits WHERE user_hash = ? AND video = ?').bind(userHash, video)];
    return [env.DB.prepare('INSERT INTO word_hits (user_hash, video, ip_hash, net_hash, ts) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(user_hash, video) DO UPDATE SET ts = excluded.ts, net_hash = excluded.net_hash WHERE word_hits.ts < excluded.ts' + STALE).bind(userHash, video, ip, net, now)];
  }
  const type = given(channel) ? 'channel' : 'video';
  const id = given(channel) ? channel : video;
  if (vote === 0) {
    const out = [env.DB.prepare('DELETE FROM concerns WHERE user_hash = ? AND type = ? AND id = ?').bind(userHash, type, id)];
    if (type === 'channel') out.push(env.DB.prepare('DELETE FROM concern_videos WHERE user_hash = ? AND channel = ?').bind(userHash, id));
    return out;
  }
  // first_ts stays as it was on a repeat, so "new since a decision" cannot be faked by reporting again.
  const out = [env.DB.prepare('INSERT INTO concerns (user_hash, type, id, category, vote, ip_hash, net_hash, client, version, ts, first_ts) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_hash, type, id) DO UPDATE SET category = excluded.category, ' +
    'vote = excluded.vote, client = excluded.client, version = excluded.version, ts = excluded.ts, first_ts = COALESCE(first_ts, ts) ' +
    'WHERE concerns.category <> excluded.category OR concerns.vote <> excluded.vote OR concerns.ts < excluded.ts' + STALE)
    .bind(userHash, type, id, CATEGORIES.includes(category) ? category : CATEGORIES[0], vote, ip, net, client || null, version || null, now, now)];
  if (type === 'channel' && vote === 1 && given(video)) {
    out.push(env.DB.prepare('INSERT INTO concern_videos (user_hash, channel, video, ts) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(user_hash, channel, video) DO UPDATE SET ts = excluded.ts WHERE concern_videos.ts < excluded.ts' + STALE).bind(userHash, id, video, now));
  }
  return out;
}

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0 O 1 I: read aloud or copied by hand
const REF = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const newRef = () => { const b = crypto.getRandomValues(new Uint8Array(12)); return [0, 4, 8].map((o) => [0, 1, 2, 3].map((i) => REF_ALPHABET[b[o + i] & 31]).join('')).join('-'); };
const refHash = (ref) => sha256('dispute:' + ref);
export const DISPUTE_COOL_OFF_MS = 30 * 86400000;
// The most a dispute's request body may be, in bytes.
export const MAX_DISPUTE_BYTES = 12000;

// A dispute about a listed entry. Contact is optional: the answer carries a reference code (shown once; only its
// SHA-256 is kept) with which the outcome can be looked up, so nobody has to give a contact detail to object.
export async function dispute(request, env, now) {
  const { body, refused } = await readWrite(request, MAX_DISPUTE_BYTES);
  if (refused) return refused;
  const { type, id } = body;
  if (body.contact !== undefined && body.contact !== null && typeof body.contact !== 'string') return json({ error: 'bad contact' }, 400);
  const contact = typeof body.contact === 'string' ? body.contact.trim() : '';
  const grounds = typeof body.grounds === 'string' ? body.grounds.trim() : '';
  if (!validSubject(type, id)) return json({ error: 'bad subject' }, 400);
  if (contact.length > 200) return json({ error: 'bad contact' }, 400);
  if (!grounds || grounds.length > 2000) return json({ error: 'bad grounds' }, 400);
  const L = LIMITS(env);
  const ip = await rateKey(request, env, now);
  // The limits are read first (a network over its allowance is refused here, nothing written) and counted only when
  // the dispute is really taken: a try refused as not listed (404) or as already open or recently decided (409) uses
  // up none of the network's five a day. Which IDs are listed is public anyway (the list itself).
  const gate = await limits(env, [['d:' + ip, L.disputesNetworkDaily], ['d:all', L.disputesDaily], budget(env, 3 * COUNTER_ROWS + REPORT_ROWS)], now);
  if (!gate.ok) return slowDown(now, 'day', gate.key || 'd');
  const listed = await env.DB.prepare("SELECT id FROM labels WHERE type = ? AND id = ? AND state = 'published'").bind(type, id).first();
  if (!listed) return json({ error: 'not listed' }, 404);
  // Up to three open disputes per entry (so a made-up one cannot shut out the person it really concerns), and a pause
  // after one is dismissed, so the same objection is not filed again and again.
  // The pause is not absolute: after one dismissal ONE further dispute is taken (a real objection must not be shut out
  // for a month by one quick dismissal); the reviewers see it marked as a repeat. After two dismissals inside 30 days
  // the answer says when it reopens. A dispute dismissed as 'not_an_appeal' (junk) counts for nothing here, so junk
  // cannot close the form to the person the entry really concerns. Open ones are held to three per entry, no more.
  const since = now - DISPUTE_COOL_OFF_MS;
  const other = await env.DB.prepare("SELECT SUM(state = 'open') AS open, SUM(state = 'dismissed' AND decided_ts > ? AND COALESCE(reason, '') <> 'not_an_appeal') AS dismissed, " +
    "MIN(CASE WHEN state = 'dismissed' AND decided_ts > ? AND COALESCE(reason, '') <> 'not_an_appeal' THEN decided_ts END) AS first " +
    'FROM disputes WHERE type = ? AND id = ?').bind(since, since, type, id).first();
  if (other && other.open >= L.openPerEntry) return json({ error: 'already open' }, 409);
  if (other && other.dismissed >= 2) {
    // It reopens when the older of the dismissals is 30 days old (one further dispute is then taken again).
    const reopens = other.first + DISPUTE_COOL_OFF_MS;
    return json({ error: 'recently decided', reopens: new Date(reopens).toISOString(), retryAfterDays: Math.max(1, Math.ceil((reopens - now) / 86400000)) }, 409);
  }
  if (!(await gate.take())) return slowDown(now, 'day', gate.key || 'd');
  const ref = newRef();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO disputes (type, id, contact, grounds, ts, ref_hash) VALUES (?, ?, ?, ?, ?, ?)').bind(type, id, contact, grounds, now, await refHash(ref))]);
  return json({ ok: true, ref });
}

// GET /api/v1/disputes/status?ref=CODE: where a dispute stands. The code is the only key; nothing else is returned.
export async function disputeStatus(env, url, reasons) {
  const ref = String(url.searchParams.get('ref') || '').trim().toUpperCase();
  const PRIVATE = { 'cache-control': 'no-store' };
  if (!REF.test(ref)) return json({ error: 'bad ref' }, 400, PRIVATE);
  const d = await env.DB.prepare("SELECT d.state, d.reason, d.note, d.decided_ts, (SELECT 1 FROM labels l WHERE l.type = d.type AND l.id = d.id AND l.state = 'published') AS relisted " +
    'FROM disputes d WHERE d.ref_hash = ?').bind(await refHash(ref)).first();
  if (!d) return json({ error: 'not found' }, 404, PRIVATE);
  const out = { state: d.state, reason: d.reason || null, reasonText: (d.reason && reasons[d.reason]) || null,
    decided: d.decided_ts ? new Date(d.decided_ts).toISOString() : null };
  // An upheld dispute took the entry off the list; if it is on the list now (listed again, or the uphold was undone,
  // which puts the old label back with its old time), the person who objected is told.
  if (d.state === 'upheld' && d.relisted) out.relisted = true;
  // What the reviewer wrote when turning it down, for the holder of the reference only: plain text, 500 characters at most.
  if (d.state === 'dismissed' && typeof d.note === 'string' && d.note.trim()) out.note = d.note.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 500);
  return json(out, 200, PRIVATE);
}

// SPDX-License-Identifier: AGPL-3.0-only
// What the service stands at, and the published list in the format the TV downloads.
import { CATEGORIES, TIE_ORDER, num, sha256, validSubject, remembered, remember, forgetMemo, epochOf } from './common.mjs';

const rank = (c) => { const i = TIE_ORDER.indexOf(c); return i === -1 ? TIE_ORDER.length : i; };
const all = async (env, sql) => (await env.DB.prepare(sql).all()).results;

// Per subject ID (channel and video IDs differ in length, so they never collide): votes for and against,
// networks, the categories reported, the leading one, and the reviewer's label if any.
export async function tally(env) {
  const rows = await all(env,
    'SELECT type, id, SUM(CASE WHEN vote = 1 THEN 1 ELSE 0 END) AS up, SUM(CASE WHEN vote = -1 THEN 1 ELSE 0 END) AS down, ' +
    'COUNT(DISTINCT CASE WHEN vote = 1 THEN COALESCE(net_hash, ip_hash) END) AS households, MAX(CASE WHEN vote = 1 THEN ts END) AS last ' +
    'FROM concerns GROUP BY type, id');
  const cats = await all(env, 'SELECT id, category, COUNT(*) AS n FROM concerns WHERE vote = 1 GROUP BY type, id, category ORDER BY id, n DESC, category');
  const labels = await all(env, 'SELECT type, id, state, category, evidence, reason, note, decided_by, ts, removed_ts FROM labels');
  const out = {};
  for (const r of rows) out[r.id] = { type: r.type, up: r.up, down: r.down, households: r.households, last: r.last || 0, category: null, categories: {}, label: null };
  for (const c of cats) {
    const s = out[c.id];
    s.categories[c.category] = c.n;
    if (!s.category || c.n > s.categories[s.category] || (c.n === s.categories[s.category] && rank(c.category) < rank(s.category))) s.category = c.category;
  }
  for (const l of labels) {
    const s = out[l.id] || (out[l.id] = { type: l.type, up: 0, down: 0, households: 0, last: 0, category: null, categories: {}, label: null });
    s.label = l;
    if (l.category) s.category = l.category;
  }
  return out;
}

export function published(t, env) {
  const min = num(env.MIN_VOTES, 5), homes = num(env.MIN_HOUSEHOLDS, 3);
  const out = { channels: {}, videos: {} };
  for (const id of Object.keys(t).sort()) {
    const s = t[id];
    if (!validSubject(s.type, id) || !CATEGORIES.includes(s.category)) continue;
    // Votes alone publish nothing unless AUTO_PUBLISH is switched on, and never against a reviewer's say.
    const voted = !s.label && env.AUTO_PUBLISH === '1' && s.up - s.down >= min && s.households >= homes;
    if (voted || (s.label && s.label.state === 'published')) {
      out[s.type === 'video' ? 'videos' : 'channels'][id] = { action: 'block', categories: [s.category] };
    }
  }
  return out;
}

async function current(env) {
  if (env.AUTO_PUBLISH === '1') return published(await tally(env), env);
  // Only labels count, so the reports need not be read at all.
  const t = {};
  for (const l of await all(env, "SELECT type, id, state, category FROM labels WHERE state = 'published'")) {
    t[l.id] = { type: l.type, category: l.category, label: l };
  }
  return published(t, env);
}

// The terms travel with the list, so a copy keeps them. Additive fields only: `schema` stays 1 and the TV ignores them.
export const LICENCE = 'CC BY-SA 4.0';
export const LICENCE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';
export const ATTRIBUTION = 'GuardianSupportBlock contributors';
export const ABOUT = 'Channels and videos that volunteer reviewers judged unsuitable for young children. A listing is an opinion ' +
  'about suitability for children; it is not a claim of wrongdoing or of breaking any platform rule.';

export async function buildList(env, now) {
  const { channels, videos } = await current(env);
  // The version names the entries alone, so adding a field here does not make every TV download the list again.
  const version = 'pool-' + (await sha256(JSON.stringify({ channels, videos }))).slice(0, 12);
  const file = JSON.stringify({ schema: 1, version, licence: LICENCE, attribution: ATTRIBUTION, about: ABOUT, channels, videos });
  const counts = { version, channels: Object.keys(channels).length, videos: Object.keys(videos).length };
  // The manifest's hash is taken over the file exactly as it is served: that is what the TV checks.
  const digest = await sha256(file);
  // `changed`: when a label last changed (null when there is none). `updated` is when this copy was built.
  const newest = await env.DB.prepare('SELECT MAX(ts) AS ts FROM labels').first();
  const manifest = JSON.stringify({ version, file: 'rules-v1.json', sha256: digest, channels: counts.channels, videos: counts.videos, updated: now,
    changed: (newest && newest.ts) || null, licence: LICENCE, attribution: ATTRIBUTION });
  return { file, manifest, counts, sha256: digest, built: now, changed: (newest && newest.ts) || null };
}

const csvCell = (v) => (/[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
// The published list as a download: the same entries as rules-v1.json, with the terms and when it was made.
export function exportJson(built, origin, source) {
  const list = JSON.parse(built.file);
  return JSON.stringify({ schema: 1, version: list.version, generated: new Date(built.built).toISOString(), licence: LICENCE, licenceUrl: LICENCE_URL,
    attribution: ATTRIBUTION, about: ABOUT, source: origin + '/list/rules-v1.json', code: source || null, channels: list.channels, videos: list.videos });
}
export function exportCsv(built, origin) {
  const list = JSON.parse(built.file);
  const lines = ['# GuardianSupportBlock published list, version ' + list.version, '# generated: ' + new Date(built.built).toISOString(),
    '# licence: ' + LICENCE + ' (' + LICENCE_URL + ')', '# attribution: ' + ATTRIBUTION, '# source: ' + origin + '/list/rules-v1.json', '# ' + ABOUT,
    'type,id,action,categories'];
  for (const [type, key] of [['channel', 'channels'], ['video', 'videos']]) {
    for (const id of Object.keys(list[key])) lines.push([type, id, list[key][id].action, list[key][id].categories.join(' ')].map(csvCell).join(','));
  }
  return lines.join('\n') + '\n';
}

const cacheKey = (origin) => new Request(origin + '/__list-v3');
const edge = () => (typeof caches !== 'undefined' ? caches.default : null);

// Cached briefly: every TV asks once a day.
export async function cachedList(env, origin, now, ctx) {
  const cache = edge();
  const hit = cache && await cache.match(cacheKey(origin));
  if (hit) return hit.json();
  // Under the edge cache, this isolate's own copy (common.mjs, remembered): the database is read at most every ten minutes.
  const held = remembered(env, 'list', now);
  if (held) return held;
  // A decision made while this build was running has already asked for the list to be forgotten: such a build is
  // answered with, but not kept (here or at the edge), so the next request builds again.
  const epoch = epochOf('list');
  const built = await buildList(env, now);
  if (epoch !== epochOf('list')) return built;
  remember(env, 'list', now, built);
  if (cache) {
    const store = new Response(JSON.stringify(built), { headers: { 'cache-control': 'max-age=600' } });
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(cacheKey(origin), store)); else await cache.put(cacheKey(origin), store);
  }
  return built;
}

export async function forgetList(origin) {
  forgetMemo('list');
  const cache = edge();
  if (cache) await cache.delete(cacheKey(origin));
}

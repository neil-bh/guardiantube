// SPDX-License-Identifier: AGPL-3.0-only
// Public statistics: counts only, from what is already public or safe to count. Never an ID, never a hash.
// Cached for ten minutes (like the list) so a busy page costs the database almost nothing.
import { DAY_MS, remembered, remember } from './common.mjs';

const WEEKS = 12;
const edge = () => (typeof caches !== 'undefined' ? caches.default : null);
const key = (origin) => new Request(origin + '/__stats-v1');

// Installs are shown rounded down to the nearest ten, and "fewer than ten" below that, so a small number never singles anyone out.
export function rounded(n) {
  if (n < 10) return 'fewer than 10';
  return 'about ' + Math.floor(n / 10) * 10;
}

export async function extras(env, now) {
  const week = 7 * DAY_MS;
  const since = now - WEEKS * week;
  const rows = (await env.DB.prepare("SELECT type, ts FROM labels WHERE state = 'published' AND ts IS NOT NULL").all()).results;
  const added = Array(WEEKS).fill(0);
  let before = 0, thisWeek = 0, thisMonth = 0;
  for (const r of rows) {
    if (r.ts < since) before++;
    else added[Math.min(WEEKS - 1, Math.floor((r.ts - since) / week))]++;
    if (r.ts >= now - week) thisWeek++;
    if (r.ts >= now - 30 * DAY_MS) thisMonth++;
  }
  const sharing = (await env.DB.prepare('SELECT COUNT(DISTINCT user_hash) AS n FROM concerns WHERE vote = 1').first()) || { n: 0 };
  return { weeks: added, before, thisWeek, thisMonth, sharing: Number(sharing.n) || 0, since };
}

export async function cachedExtras(env, origin, now, ctx) {
  const cache = edge();
  const hit = cache && await cache.match(key(origin));
  if (hit) return hit.json();
  const held = remembered(env, 'stats', now);
  if (held) return held;
  const built = remember(env, 'stats', now, await extras(env, now));
  if (cache) {
    const store = new Response(JSON.stringify(built), { headers: { 'cache-control': 'max-age=600' } });
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key(origin), store)); else await cache.put(key(origin), store);
  }
  return built;
}

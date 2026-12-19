// SPDX-License-Identifier: AGPL-3.0-only
// Channel and video titles for the reviewer, from the YouTube Data API, cached in D1. Without the
// YOUTUBE_API_KEY secret nothing is fetched and the page shows IDs. Whole-batch SQL (json_each) keeps a
// request within D1's per-invocation query limit.
import { DAY_MS, UC } from './common.mjs';

const API = 'https://www.googleapis.com/youtube/v3/';

const remember = (env, fresh, now) => env.DB.prepare("INSERT OR REPLACE INTO meta (type, id, title, channel_id, channel_title, ts) " +
  "SELECT json_extract(value, '$.type'), json_extract(value, '$.id'), json_extract(value, '$.title'), " +
  "json_extract(value, '$.channel_id'), json_extract(value, '$.channel_title'), ? FROM json_each(?)")
  .bind(now, JSON.stringify(fresh)).run();

export async function titles(env, subjects, now) {
  const found = {};
  const wanted = [...new Map(subjects.map((s) => [s.type + ':' + s.id, s])).values()];
  if (!wanted.length) return found;
  const rows = (await env.DB.prepare('SELECT type, id, title, channel_id, channel_title FROM meta WHERE ts > ? AND id IN (SELECT value FROM json_each(?))')
    .bind(now - 30 * DAY_MS, JSON.stringify(wanted.map((s) => s.id))).all()).results;
  for (const r of rows) found[r.id] = r;
  if (!env.YOUTUBE_API_KEY) return found;
  const fresh = [];
  for (const [type, resource] of [['channel', 'channels'], ['video', 'videos']]) {
    const ids = wanted.filter((s) => s.type === type && !found[s.id]).map((s) => s.id).slice(0, 500);
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      try {
        const res = await fetch(API + resource + '?part=snippet&maxResults=50&id=' + encodeURIComponent(batch.join(',')),
          { headers: { 'x-goog-api-key': env.YOUTUBE_API_KEY } });
        if (!res.ok) break;
        const items = new Map(((await res.json()).items || []).map((it) => [it.id, it.snippet || {}]));
        for (const id of batch) {
          const s = items.get(id) || {};   // gone or private: remembered as untitled, not asked again today
          const row = { type, id, title: s.title || '', channel_id: s.channelId || '', channel_title: s.channelTitle || '' };
          fresh.push(row);
          found[id] = row;
        }
      } catch (e) {
        break;   // titles are a convenience: the page works on IDs
      }
    }
  }
  if (fresh.length) await remember(env, fresh, now);
  return found;
}

// The channel behind each @handle (lower case, with the @): {id, title}. Cached in meta as type 'handle'. Each one
// not in the cache costs one request to YouTube, so at most `most` are asked in one go; the rest are
// {later: true}. A handle YouTube does not know is {missing: true}; one it could not be asked about (no key, or the
// request failed) is absent from the answer.
export async function handles(env, names, now, most) {
  const found = {};
  const wanted = [...new Set(names)];
  if (!wanted.length) return found;
  const rows = (await env.DB.prepare("SELECT id, title, channel_id FROM meta WHERE type = 'handle' AND ts > ? AND id IN (SELECT value FROM json_each(?))")
    .bind(now - 30 * DAY_MS, JSON.stringify(wanted)).all()).results;
  for (const r of rows) if (UC.test(r.channel_id || '')) found[r.id] = { id: r.channel_id, title: r.title || '' };
  if (!env.YOUTUBE_API_KEY) return found;
  const fresh = [], unknown = wanted.filter((n) => !found[n]);
  for (const name of unknown.slice(most)) found[name] = { later: true };
  for (const name of unknown.slice(0, most)) {
    try {
      const res = await fetch(API + 'channels?part=snippet&maxResults=1&forHandle=' + encodeURIComponent(name),
        { headers: { 'x-goog-api-key': env.YOUTUBE_API_KEY } });
      if (!res.ok) break;
      const it = ((await res.json()).items || [])[0];
      if (!it || !UC.test(it.id || '')) { found[name] = { missing: true }; continue; }
      const title = (it.snippet && it.snippet.title) || '';
      found[name] = { id: it.id, title };
      fresh.push({ type: 'handle', id: name, title, channel_id: it.id, channel_title: '' });
      fresh.push({ type: 'channel', id: it.id, title, channel_id: '', channel_title: '' });
    } catch (e) {
      break;
    }
  }
  if (fresh.length) await remember(env, fresh, now);
  return found;
}

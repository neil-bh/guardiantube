// SPDX-License-Identifier: AGPL-3.0-only
// "Add links": what the reviewer pasted, read as channel and video IDs. An address is only ever taken apart
// as text, and only YouTube's own hosts count. Nothing the reviewer typed is fetched: the only requests go to
// the YouTube Data API (titles.mjs), with IDs and @handles that passed the patterns here.
import { UC, VID } from './common.mjs';
import { titles, handles } from './titles.mjs';

// One check takes this many links, and looks up this many @handles not seen before (one request to YouTube
// each): a free Worker allows 50 outgoing requests and 50 database queries per call.
export const MAX_LINKS = 100;
export const MAX_HANDLES = 20;

const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be',
  'youtube-nocookie.com', 'www.youtube-nocookie.com']);
const HANDLE = /^@[\p{L}\p{N}_.\-·]{3,30}$/u;
const no = (why) => ({ why });
const decoded = (part) => { try { return decodeURIComponent(part); } catch (e) { return part; } };
const video = (id) => (VID.test(id || '') && id !== 'videoseries' ? { type: 'video', id } : no('No video ID in that address'));

// One pasted entry: {type: 'channel' | 'video' | 'handle', id} or {why} when it is not something to block.
export function parseLink(raw) {
  const text = String(raw).trim();
  if (UC.test(text)) return { type: 'channel', id: text };
  if (VID.test(text)) return { type: 'video', id: text };
  if (HANDLE.test(text)) return { type: 'handle', id: text.toLowerCase() };
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : 'https://' + text); } catch (e) { return no('Not a YouTube address or ID'); }
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !HOSTS.has(host)) return no('Not a YouTube address or ID');
  const parts = u.pathname.split('/').filter(Boolean).map(decoded);
  const first = parts[0] || '';
  if (host === 'youtu.be') return video(first);
  if (first === 'watch') return video(u.searchParams.get('v'));
  if (['shorts', 'live', 'embed', 'v'].includes(first)) return video(parts[1]);
  if (first === 'channel') return UC.test(parts[1] || '') ? { type: 'channel', id: parts[1] } : no('No channel ID in that address');
  if (first[0] === '@') return HANDLE.test(first) ? { type: 'handle', id: first.toLowerCase() } : no('Not a channel handle');
  if (first === 'c' || first === 'user') return no('An old-style channel name: use the channel\'s @handle or /channel/UC... address');
  if (first === 'playlist') return no('A playlist cannot be blocked: add its videos or its channel');
  return no('No video or channel in that address');
}

const inList = (env, sql, ids, tail = '') => env.DB.prepare(sql + ' IN (SELECT value FROM json_each(?))' + tail).bind(JSON.stringify(ids)).all().then((r) => r.results);

// The preview for the page: every recognised entry once, with its title and how it stands now, and the rest
// with the reason it was left out. Nothing is decided here. undefined when text is not a string.
export async function resolve(env, text, now) {
  if (typeof text !== 'string') return undefined;
  const all = text.split(/[\s,]+/).filter(Boolean);
  const entries = all.slice(0, MAX_LINKS).map((input) => ({ input: input.slice(0, 200), ...parseLink(input) }));
  const unknown = [];
  const named = await handles(env, entries.filter((e) => e.type === 'handle').map((e) => e.id), now, MAX_HANDLES);
  const subjects = new Map();
  for (const e of entries) {
    let type = e.type, id = e.id, handle;
    if (type === 'handle') {
      const h = named[id];
      handle = id;
      if (h && h.id) { type = 'channel'; id = h.id; }
      else {
        e.why = h && h.missing ? 'YouTube has no channel with that handle' : h && h.later ? 'Not looked up yet: ' + MAX_HANDLES + ' new handles at a time. Check again for the rest' :
          !env.YOUTUBE_API_KEY ? 'A handle cannot be looked up without the YouTube key: use the /channel/UC... address' : 'YouTube could not be asked about that handle. Try again';
      }
    }
    if (e.why) { unknown.push({ input: e.input, why: e.why }); continue; }
    const key = type + ':' + id;
    if (subjects.has(key)) { subjects.get(key).repeats++; continue; }
    subjects.set(key, { type, id, input: e.input, handle, repeats: 0 });
  }
  const items = [...subjects.values()];
  const meta = await titles(env, items, now);
  const channelOf = (i) => (i.type === 'video' && meta[i.id] && UC.test(meta[i.id].channel_id || '') ? meta[i.id].channel_id : null);
  const ids = [...new Set(items.flatMap((i) => [i.id, channelOf(i)]).filter(Boolean))];
  const labels = {}, votes = {};
  if (ids.length) {
    for (const l of await inList(env, 'SELECT id, state, category, ts FROM labels WHERE id', ids)) labels[l.id] = l;
    for (const c of await inList(env, 'SELECT id, COUNT(*) AS n FROM concerns WHERE vote = 1 AND id', ids, ' GROUP BY id')) votes[c.id] = c.n;
  }
  let duplicates = 0;
  for (const i of items) {
    const m = meta[i.id], l = labels[i.id], channel = channelOf(i);
    duplicates += i.repeats;
    delete i.repeats;
    if (!i.handle) delete i.handle;
    // found: true with a title, false when YouTube does not have it (deleted or private), null when it was not asked.
    i.found = m ? !!m.title : null;
    if (m && m.title) i.title = m.title;
    if (channel) { i.channelId = channel; i.channelTitle = m.channel_title || ''; }
    i.state = !l || l.state === 'undone' ? 'new' : l.state === 'published' ? 'blocked' : l.state;
    if (l && l.state === 'published') i.category = l.category;
    if (l) i.labelTs = l.ts;
    if (channel && labels[channel] && labels[channel].state === 'published') i.channelListed = true;
    if (votes[i.id]) i.reports = votes[i.id];
  }
  return { key: !!env.YOUTUBE_API_KEY, max: MAX_LINKS, over: Math.max(0, all.length - MAX_LINKS), duplicates, items, unknown };
}

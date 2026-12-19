// SPDX-License-Identifier: AGPL-3.0-only
// GuardianSupportBlock: a community service for child-safety labels on a free Cloudflare Worker + D1.
// No accounts. An install has a random private ID; the server keeps only its hash. Parents report a channel or
// video ID with a category; nothing is published until a reviewer has approved it (AUTO_PUBLISH is off).
// The published list is the format the TV already downloads (manifest.json + rules-v1.json, SHA-256 checked).
// Design: open code and an open API, but every entry is decided by a person.
import { CATEGORIES, CORS, SAFE, DAY_MS, json, day, configured, sourceOf, remembered, remember } from './common.mjs';
import { report, dispute, disputeStatus } from './report.mjs';
import { admin } from './admin.mjs';
import { cachedList, exportJson, exportCsv } from './list.mjs';
import * as pages from './pages.mjs';
import { backup, pruneBackups } from './backup.mjs';
import { tidy } from './session.mjs';
import { apply } from './moderators.mjs';
import { transparency, openapi, securityTxt, robotsTxt, sitemapXml, FAVICON_SVG, REASONS, VERSION_INFO } from './public.mjs';

export { CATEGORIES, sha256 } from './common.mjs';
export { tally, published } from './list.mjs';

// How long things are kept (the privacy page states these; change them here and there together).
export const KEEP = { reportsDays: 365, wordHitsDays: 365, decidedDisputesDays: 365, disputeContactDays: 30, titlesDays: 30, decidedApplicationsDays: 90,
  waitingApplicationsDays: 60, resetLinksDays: 1, resetRequestsDays: 30, signInLogDays: 90, suspendedContactDays: 90, countersDays: 2, backupsUnusedDays: 397 };

const STALE_CONTACT = "status = 'suspended' AND contact IS NOT NULL AND COALESCE((SELECT MAX(a.ts) FROM audit a WHERE a.action = 'moderator suspended' AND a.type = 'moderator' AND a.id = moderators.username), 0) < ?";
// Daily tidy-up: what is no longer needed is not kept.
export async function prune(env, now) {
  const year = now - KEEP.reportsDays * DAY_MS;
  if (env.BACKUPS) {
    // A backup nobody has saved or restored for 13 months goes; so do the daily counters.
    await env.BACKUPS.batch([env.BACKUPS.prepare('DELETE FROM rate WHERE day < ?').bind(day(now - KEEP.countersDays * DAY_MS)), ...pruneBackups(env, now)]);
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rate WHERE day < ?').bind(day(now - KEEP.countersDays * DAY_MS)),
    env.DB.prepare('DELETE FROM concerns WHERE ts < ?').bind(year),
    env.DB.prepare('DELETE FROM concern_videos WHERE ts < ?').bind(year),
    env.DB.prepare('DELETE FROM word_hits WHERE ts < ?').bind(now - KEEP.wordHitsDays * DAY_MS),
    env.DB.prepare("DELETE FROM disputes WHERE state <> 'open' AND decided_ts < ?").bind(now - KEEP.decidedDisputesDays * DAY_MS),
    // A disputer's contact detail is only needed to tell them the outcome: it goes 30 days after the decision.
    env.DB.prepare("UPDATE disputes SET contact = '' WHERE state <> 'open' AND contact <> '' AND decided_ts < ?").bind(now - KEEP.disputeContactDays * DAY_MS),
    env.DB.prepare('DELETE FROM meta WHERE ts < ?').bind(now - KEEP.titlesDays * DAY_MS),
    // A paused reviewer's contact detail goes 90 days after the pause (the time is the 'moderator suspended' row in
    // the log); the log says that it went, first, in the same batch.
    env.DB.prepare("INSERT INTO audit (ts, actor, action, type, id, reason) SELECT ?, 'service', 'moderator contact removed', 'moderator', username, '90 days after the pause' FROM moderators WHERE " + STALE_CONTACT).bind(now, now - KEEP.suspendedContactDays * DAY_MS),
    env.DB.prepare('UPDATE moderators SET contact = NULL WHERE ' + STALE_CONTACT).bind(now - KEEP.suspendedContactDays * DAY_MS),
    // Applications go 90 days after the owner decided, and after 60 days if nobody decided; used or expired links and old requests are not kept.
    env.DB.prepare("DELETE FROM applications WHERE status <> 'pending' AND decided < ?").bind(now - KEEP.decidedApplicationsDays * DAY_MS),
    env.DB.prepare("DELETE FROM applications WHERE status = 'pending' AND created < ?").bind(now - KEEP.waitingApplicationsDays * DAY_MS),
    env.DB.prepare('DELETE FROM reset_tokens WHERE expires < ?').bind(now - KEEP.resetLinksDays * DAY_MS),
    env.DB.prepare("DELETE FROM reset_requests WHERE state <> 'open' AND ts < ?").bind(now - KEEP.resetRequestsDays * DAY_MS),
    // The log of decisions is the record of the list and is kept. Sign-ins, failed sign-ins, skips and limit notices
    // say when a person was at their screen, not what the list is: they go after 90 days.
    env.DB.prepare("DELETE FROM audit WHERE action IN ('login', 'login failed', 'skip', 'limit reached') AND ts < ?").bind(now - KEEP.signInLogDays * DAY_MS),
    ...await tidy(env, now)
  ]);
}

const POSTS = ['/api/v1/report', '/api/v1/apply', '/api/v1/backup', '/api/v1/backup/get', '/api/v1/backup/delete'];
const GETS = ['/list/manifest.json', '/list/rules-v1.json', '/list/export.json', '/list/export.csv', '/api/v1/status', '/api/v1/transparency', '/openapi.json',
  '/api/v1/openapi.json', '/.well-known/security.txt', '/robots.txt', '/sitemap.xml', '/favicon.svg', '/favicon.ico'];
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const edge = () => (typeof caches !== 'undefined' ? caches.default : null);
const file = (body, type, extra = {}) => new Response(body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=600', ...SAFE, ...CORS, ...extra } });
// A file with an ETag: 304 when the caller already holds this copy.
function tagged(request, body, type, etag) {
  const held = (request.headers.get('if-none-match') || '').split(',').map((t) => t.trim().replace(/^W\//, ''));
  if (held.includes(etag.replace(/^W\//, '')) || held.includes('*')) return new Response(null, { status: 304, headers: { etag, 'cache-control': 'public, max-age=600', ...SAFE, ...CORS } });
  return file(body, type, { etag });
}

async function cachedTransparency(env, origin, now, ctx) {
  const cache = edge(), key = new Request(origin + '/__transparency-v1');
  const hit = cache && await cache.match(key);
  if (hit) return hit.json();
  const held = remembered(env, 'transparency', now);
  if (held) return held;
  const built = remember(env, 'transparency', now, await transparency(env, now));
  if (cache) {
    const store = new Response(JSON.stringify(built), { headers: { 'cache-control': 'max-age=600' } });
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, store)); else await cache.put(key, store);
  }
  return built;
}

async function publicGet(request, env, ctx, url, path, now) {
  const origin = url.origin;
  if (path.startsWith('/list/')) {
    const built = await cachedList(env, origin, now, ctx);
    if (path === '/list/manifest.json') return tagged(request, built.manifest, 'application/json', 'W/"m-' + built.sha256 + '"');
    if (path === '/list/rules-v1.json') return tagged(request, built.file, 'application/json', '"' + built.sha256 + '"');
    const attach = (name) => ({ 'content-disposition': 'attachment; filename="' + name + '"' });
    if (path === '/list/export.json') {
      const res = tagged(request, exportJson(built, origin, sourceOf(env) || undefined), 'application/json', 'W/"j-' + built.sha256 + '"');
      if (res.status === 200) res.headers.set('content-disposition', attach('guardiansupportblock-list.json')['content-disposition']);
      return res;
    }
    if (path === '/list/export.csv') {
      const res = tagged(request, exportCsv(built, origin), 'text/csv; charset=utf-8', 'W/"c-' + built.sha256 + '"');
      if (res.status === 200) res.headers.set('content-disposition', attach('guardiansupportblock-list.csv')['content-disposition']);
      return res;
    }
    return null;
  }
  if (path === '/api/v1/status') {
    const built = await cachedList(env, origin, now, ctx);
    return json({ ok: true, list: built.counts, ...VERSION_INFO, time: new Date(now).toISOString(), source: sourceOf(env) || null }, 200, { 'cache-control': 'no-store' });
  }
  if (path === '/api/v1/transparency') return json(await cachedTransparency(env, origin, now, ctx), 200, { 'cache-control': 'public, max-age=600' });
  if (path === '/openapi.json' || path === '/api/v1/openapi.json') return json(openapi(origin, env), 200, { 'cache-control': 'public, max-age=600' });
  if (path === '/api/v1/disputes/status' && env.PUBLIC_DISPUTES === '1') return disputeStatus(env, url, REASONS);
  if (path === '/.well-known/security.txt') return file(securityTxt(env, origin), 'text/plain; charset=utf-8', { 'cache-control': 'public, max-age=86400' });
  if (path === '/robots.txt') return file(robotsTxt(origin), 'text/plain; charset=utf-8', { 'cache-control': 'public, max-age=86400' });
  if (path === '/sitemap.xml') return file(sitemapXml(origin, pages.PUBLIC_PATHS), 'application/xml; charset=utf-8', { 'cache-control': 'public, max-age=86400' });
  if (path === '/favicon.svg') return file(FAVICON_SVG, 'image/svg+xml', { 'cache-control': 'public, max-age=604800' });
  if (path === '/favicon.ico') return new Response(null, { status: 301, headers: { location: '/favicon.svg', 'cache-control': 'public, max-age=604800', ...SAFE } });
  return pages.page(env, path, now, origin, ctx);
}

// A person in a browser gets a page for "not found" and "something went wrong"; programs get JSON, as before.
const wantsPage = (request, path) => (request.method === 'GET' || request.method === 'HEAD') && (request.headers.get('accept') || '').includes('text/html') &&
  !path.startsWith('/api/') && !path.startsWith('/admin/') && !path.startsWith('/list/');
async function htmlError(make, env, status) {
  if (typeof make !== 'function') return null;
  try {
    const res = await make(env);
    return res instanceof Response ? res : new Response(String(res), { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...SAFE } });
  } catch (e) { return null; }
}

async function route(request, env, ctx, url, path, now) {
  const method = request.method;
  if (path.startsWith('/admin/')) return admin(request, env, path, now);
  const disputesOn = env.PUBLIC_DISPUTES === '1';
  const posts = disputesOn ? [...POSTS, '/api/v1/disputes'] : POSTS;
  if (posts.includes(path)) {
    if (method !== 'POST') return json({ error: 'method not allowed' }, 405, { allow: 'POST, OPTIONS' });
    // No secret salt, no stored network hashes: they could be turned back into addresses.
    if (!configured(env)) return json({ error: 'not configured' }, 503);
    if (path === '/api/v1/report') return report(request, env, now);
    if (path === '/api/v1/apply') return apply(request, env, now);
    if (path === '/api/v1/disputes') return dispute(request, env, now);
    return backup(request, env, now, { '/api/v1/backup': 'save', '/api/v1/backup/get': 'get', '/api/v1/backup/delete': 'delete' }[path]);
  }
  if (method === 'GET') {
    const found = await publicGet(request, env, ctx, url, path, now);
    if (found) return found;
  } else if (GETS.includes(path) || (disputesOn && path === '/api/v1/disputes/status') || (pages.PUBLIC_PATHS || []).includes(path) || path === '/moderate' || path.startsWith('/assets/')) {
    return json({ error: 'method not allowed' }, 405, { allow: 'GET, HEAD, OPTIONS' });
  }
  return (wantsPage(request, path) && await htmlError(pages.notFoundPage, env, 404)) || json({ error: 'not found' }, 404);
}

// The last word on every answer: the safety headers are there whatever made it, /admin/ answers carry no CORS (only
// this site's own pages and the tools use them), and HEAD gets the headers without the body.
function finish(res, request, path) {
  let out = res;
  try { out.headers.set('x-content-type-options', 'nosniff'); } catch (e) { out = new Response(res.body, res); out.headers.set('x-content-type-options', 'nosniff'); }
  const html = (out.headers.get('content-type') || '').includes('text/html');
  for (const [k, v] of Object.entries(SAFE)) {
    if (k === 'content-security-policy' ? !html && !out.headers.has(k) : k === 'strict-transport-security' || !out.headers.has(k)) out.headers.set(k, v);
  }
  if (path.startsWith('/admin/')) {
    for (const k of Object.keys(CORS)) out.headers.delete(k);
    out.headers.set('cache-control', 'no-store');
  }
  return request.method === 'HEAD' ? new Response(null, { status: out.status, headers: out.headers }) : out;
}

export default {
  async fetch(request, env, ctx) {
    const now = Date.now();
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    // Plain http is never served: a read is sent to https, anything else is refused (a write would already have
    // travelled in the clear). Loopback is left alone so the service can be run on a developer's own machine.
    if ((url.protocol === 'http:' || request.headers.get('x-forwarded-proto') === 'http') && !LOOPBACK.includes(url.hostname)) {
      if (request.method === 'GET' || request.method === 'HEAD') {
        return finish(new Response(null, { status: 301, headers: { location: 'https://' + url.host + url.pathname + url.search } }), request, path);
      }
      return finish(json({ error: 'https only' }, 400), request, path);
    }
    if (request.method === 'OPTIONS') return finish(new Response(null, { status: 204, headers: CORS }), request, path);
    try {
      // HEAD is GET without the body.
      const asked = request.method === 'HEAD' ? new Request(request.url, { method: 'GET', headers: request.headers }) : request;
      return finish(await route(asked, env, ctx, url, path, now), request, path);
    } catch (e) {
      console.error(e && e.stack || e);
      return finish((wantsPage(request, path) && await htmlError(pages.errorPage, env, 500)) || json({ error: 'server error' }, 500), request, path);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(prune(env, Date.now()));
  }
};

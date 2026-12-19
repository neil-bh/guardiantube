// SPDX-License-Identifier: AGPL-3.0-only
// The public website: every public page is a complete, honest, self-contained document.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');

// The same stand-in for D1 that tests/pool-service.test.js uses.
const sql = (file) => fs.readFileSync(__dirname + '/../pool/' + file, 'utf8');
function d1(db) {
  const ops = (q, args) => ({
    run: async () => { const r = db.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    all: async () => ({ results: db.prepare(q).all(...args).map((r) => ({ ...r })) }),
    first: async () => { const r = db.prepare(q).get(...args); return r ? { ...r } : null; } });
  return { raw: db, prepare: (q) => ({ ...ops(q, []), bind: (...args) => ops(q, args) }),
    batch: async (list) => { db.exec('BEGIN'); try { for (const s of list) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
function fresh() {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('schema.sql'));
  const dir = __dirname + '/../pool/migrations/';
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) db.exec(sql('migrations/' + f));
  if (fs.existsSync(dir + 'after')) for (const f of fs.readdirSync(dir + 'after').filter((n) => n.endsWith('.sql')).sort()) db.exec(sql('migrations/after/' + f));
  return d1(db);
}
const ORIGIN = 'https://pool.test';
const env = (over = {}) => ({ DB: fresh(), SALT: 's', ...over });
const load = () => import('../pool/worker.mjs');
const get = async (e, path, headers = { accept: 'text/html' }) => (await load()).default.fetch(new Request(ORIGIN + path, { headers }), e, {});
const pagesModule = () => import('../pool/pages.mjs');

// The only addresses on other sites that a page may link to (plain links for people to follow, never assets).
const OUTBOUND = ['https://creativecommons.org/licenses/by-sa/4.0/', 'https://report.iwf.org.uk/', 'https://www.ceop.police.uk/Safety-Centre/'];
const SET = { OPERATOR: 'Example Operator', CONTACT: 'hello@example.org', SOURCE_URL: 'https://code.example.org/guardiantube' };
const FORBIDDEN = [/sponsorblock/i, /DRAFT/, /allow list always wins/i, /allow list/i, /Placeholder/i, /lorem/i, /always wins?\b/i, /\bopen source\b(?! YouTube app)/i];
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const attrs = (body, name) => [...body.matchAll(new RegExp('\\s' + name + '="([^"]*)"', 'g'))].map((m) => m[1]);

for (const [label, vars] of [['empty', {}], ['set', SET], ['disputes open', { ...SET, PUBLIC_DISPUTES: '1' }]]) {
  test('every public page is complete and self-contained (operator, contact and source ' + label + ')', async () => {
    const { PUBLIC_PATHS } = await pagesModule();
    assert.ok(PUBLIC_PATHS.length >= 19);
    for (const must of ['/start', '/about', '/status', '/transparency', '/data', '/security', '/appeal', '/moderators/handbook', '/code-of-conduct']) assert.ok(PUBLIC_PATHS.includes(must), must);
    const e = env(vars), titles = new Set(), descs = new Set(), routed = new Map();
    const resolves = async (path) => { if (!routed.has(path)) routed.set(path, (await get(e, path)).status); return routed.get(path); };
    for (const path of PUBLIC_PATHS) {
      const res = await get(e, path), body = await res.text();
      assert.equal(res.status, 200, path);
      assert.match(res.headers.get('content-type'), /^text\/html/, path);
      assert.equal(res.headers.get('content-security-policy'), CSP, path + ' policy');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path);
      assert.match(body, /^<!doctype html><html lang="en-GB">/, path);
      assert.equal((body.match(/<h1[\s>]/g) || []).length, 1, path + ' has one h1');
      const title = (body.match(/<title>([^<]+)<\/title>/) || [])[1];
      assert.match(title || '', / - GuardianTube$/, path + ' title');
      assert.ok(!titles.has(title), path + ' title is unique'); titles.add(title);
      const desc = (body.match(/<meta name="description" content="([^"]+)">/) || [])[1];
      assert.ok(desc && desc.length >= 50 && desc.length <= 200, path + ' description: ' + (desc || '').length);
      assert.ok(!descs.has(desc), path + ' description is unique'); descs.add(desc);
      assert.ok(body.includes('<link rel="canonical" href="' + ORIGIN + path + '">'), path + ' canonical');
      for (const tag of ['og:title', 'og:description', 'og:type', 'og:url']) assert.ok(body.includes('<meta property="' + tag + '"'), path + ' ' + tag);
      assert.ok(!body.includes('og:image'), path);
      assert.equal((body.match(/<meta name="theme-color"/g) || []).length, 2, path);
      assert.ok(body.includes('<link rel="icon" href="/favicon.svg"'), path);
      assert.ok(body.includes('Last updated 18 Dec 2026'), path + ' footer date');
      assert.match(body, /<button type="button" class="nav-open" id="nav-open" aria-expanded="false" aria-controls="nav" hidden>/, path);
      assert.doesNotMatch(body, /<script(?![^>]*\ssrc="\/assets\/)|\son[a-z]+="|\sstyle=|<iframe|<video|@import|url\(/i, path + ' has nothing inline');
      const visible = body.replace(/<[^>]+>/g, ' ');
      for (const word of FORBIDDEN) assert.doesNotMatch(visible, word, path);
      assert.doesNotMatch(body, /http:\/\//, path);
      // Headings never skip a level.
      let last = 1;
      for (const m of body.matchAll(/<h([1-6])[\s>]/g)) { const n = Number(m[1]); assert.ok(n <= last + 1, path + ' heading h' + n + ' after h' + last); last = n; }
      // Assets come from this site only; links go to routed paths, mailto, or the short list above.
      for (const src of attrs(body, 'src')) assert.match(src, /^\/assets\/[a-z.-]+$/, path + ' src ' + src);
      for (const href of attrs(body, 'href')) {
        if (href.startsWith('#')) { assert.ok(body.includes(' id="' + href.slice(1) + '"'), path + ' anchor ' + href); continue; }
        if (href === ORIGIN + path) continue;
        if (href.startsWith('mailto:')) { assert.equal(href, 'mailto:' + vars.CONTACT, path); continue; }
        if (/^https:/.test(href)) { assert.ok(OUTBOUND.includes(href) || href === vars.SOURCE_URL, path + ' links off-site to ' + href); continue; }
        assert.match(href, /^\/[^/]/.test(href) || href === '/' ? /^\// : /x^/, path + ' href ' + href);
        const target = href.split('#')[0].split('?')[0];
        assert.equal(await resolves(target), 200, path + ' links to ' + href);
      }
      // Honest about who runs it.
      if (vars.OPERATOR) { assert.ok(body.includes('Run by Example Operator.'), path); assert.ok(body.includes('mailto:hello@example.org'), path); assert.ok(body.includes(vars.SOURCE_URL), path); }
      else {
        assert.ok(body.includes('No contact address is published yet.'), path);
        assert.ok(body.includes('name is not published yet'), path);
        assert.ok(body.includes('It is not public yet.'), path);
        assert.doesNotMatch(body, /mailto:|https:\/\/(?!pool\.test|creativecommons\.org|report\.iwf\.org\.uk|www\.ceop\.police\.uk)/, path);
      }
    }
  });
}

test('the naming sentence is on the home page and in every footer, and the app version is the one in VERSION', async () => {
  const { APP_VERSION, PUBLIC_PATHS } = await pagesModule();
  assert.equal(APP_VERSION, fs.readFileSync(__dirname + '/../VERSION', 'utf8').trim(), 'bump APP_VERSION in pool/pages.mjs when VERSION changes');
  const e = env();
  const home = await (await get(e, '/')).text();
  assert.match(home, /GuardianTube is the app you use\. GuardianSupportBlock is the community-driven service behind it/);
  for (const path of PUBLIC_PATHS) {
    const foot = (await (await get(e, path)).text()).match(/<footer class="bottom">[\s\S]*<\/footer>/)[0];
    assert.match(foot, /<strong>GuardianTube<\/strong> is the app\. <strong>GuardianSupportBlock<\/strong> is the community-driven service behind it/, path);
    assert.match(foot, /not made by, endorsed by or affiliated with YouTube, Google or Samsung/, path);
    assert.ok(foot.includes('app ' + APP_VERSION), path);
  }
});

test('what the pages promise is what the software does', async () => {
  const e = env();
  const page = async (p) => (await (await get(e, p)).text());
  const start = await page('/using');
  for (const id of ['presets', 'blocking', 'limits', 'child', 'pin', 'backup']) assert.ok(start.includes('id="' + id + '"'), id);
  for (const say of ['own YouTube app', 'web browser', 'Casting', 'speed bump', 'Pause all blocks', '13 months', 'Blocked by GuardianTube']) assert.ok(start.includes(say), say);
  for (const row of ['Enable: GuardianSupportBlock', 'Use the shared block list', 'Share my blocks', 'Share word-hidden videos', 'Content filters', 'Age preset', 'Categories to block',
    'Blocked words', 'Blocked channels', 'Enable Shorts', 'PIN and startup', 'Stay unlocked for', 'Lock now', 'Backup and restore', 'Turn on backup', 'Show my backup code',
    'Back up after every change', 'Back up now', 'Restore from a backup code', 'Delete backup']) assert.ok(start.includes(row), 'TV menu name: ' + row);
  const setup = await page('/start');
  for (const say of ['Apps2Samsung', 'Lock now', 'Up, Up, Down, Down, Left, Right, Left, Right', 'own (parent) account first']) assert.ok(setup.includes(say), say);
  assert.ok(((await (await get(e, '/start')).text()).match(/<main[\s\S]*<\/main>/)[0].match(/<li>/g) || []).length <= 10, 'the set-up guide stays short');
  assert.doesNotMatch(setup, /developer mode|sideload/i, 'no developer jargon on the parents\' set-up guide');
  const install = await page('/install');
  assert.match(install, /not ready yet/i); assert.match(install, /Apps2Samsung/); assert.match(install, /For developers/); assert.match(install, /Tizen 9/);
  assert.doesNotMatch(install, /standalone\.md|clients\/tizen/);
  const privacy = await page('/privacy');
  for (const say of ['about every 15 minutes', 'install code', 'one-way hash', 'salted hash of the network address', '13 months', '90 days', '60 days', 'id="applications"', 'id="reviewers"', 'id="backups"', 'id="check"']) assert.ok(privacy.includes(say), say);
  assert.doesNotMatch(privacy, /salted (one-way )?hash of the install/i, 'the install code is hashed without a salt, and the page says so');
  const faq = await page('/faq');
  assert.match(faq, /Families have no accounts/); assert.match(faq, /switch off that category, or the whole shared list/);
  assert.doesNotMatch(await page('/parents'), />Nothing\. /);
  const api = await page('/api-docs');
  for (const say of ['curl ' + ORIGIN + '/api/v1/status', 'urllib.request', 'User-Agent', 'await fetch(&#39;' + ORIGIN, 'sha256sum', '/api/v1/backup/delete', '/openapi.json', 'additive only', '6 months', 'Sunset',
    'access-control-allow-origin: *', 'json only', 'origin not allowed', 'retryAfter', 'need a channel or a video']) assert.ok(api.includes(say), say);
  const limits = await (await get(env({ USER_DAILY: '7', WORD_USER_HOURLY: '311' }), '/api-docs')).text();
  assert.match(limits, /data-limit="installDaily">7</); assert.match(limits, /data-limit="wordInstallHourly">311</);
  const book = await page('/moderators/handbook');
  for (const say of ['at least three recent videos', 'Do not list', 'Borderline', 'report.iwf.org.uk', 'CEOP', 'call 999', 'do not screenshot', 'You never have to watch to the end', 'Skip freely',
    'Not unsuitable for children', 'Wrong category', 'Could not be viewed', 'Duplicate', 'Listed by mistake', 'id="conflicts"', 'id="suspension"']) assert.ok(book.includes(say), say);
  assert.match(await page('/data'), /it is not a claim of wrongdoing or of breaking YouTube&#39;s rules|It is not a claim of wrongdoing or of breaking YouTube's rules/);
  assert.match(await page('/security'), /no bounty/i);
});

test('the limits table on the developer page shows the numbers the service enforces', async () => {
  const { LIMITS } = await import('../pool/report.mjs');
  const { BACKUP_LIMITS } = await import('../pool/backup.mjs');
  for (const vars of [{}, { USER_DAILY: '7', WORD_USER_HOURLY: '311', NEW_SUBJECTS_DAILY: '13', BACKUP_READ_DAILY: '17', DISPUTE_DAILY: '3' }]) {
    const e = env(vars), want = { ...LIMITS(e), ...BACKUP_LIMITS(e) };
    const body = await (await get(e, '/api-docs')).text();
    const shown = [...body.matchAll(/<td class="n" data-limit="([A-Za-z]+)">(\d+)/g)];
    assert.equal(shown.length, 11, 'eleven enforced numbers are in the table');
    assert.ok(body.includes('<span data-limit="newSubjectsWideDaily">' + want.newSubjectsWideDaily + '</span> per allocation'));
    for (const [, key, n] of shown) assert.equal(Number(n), want[key], key);
    for (const key of ['newSubjectsDaily', 'newWordVideosDaily', 'newDaily', 'disputesDaily']) assert.ok(body.includes('(' + want[key] + ' for the whole service)'), key);
    assert.match(body, /Every <code>429<\/code> carries <code>Retry-After<\/code>/);
  }
});

test('the parent journey matches the TV: a parent account sets the PIN, the shared list starts on, Lock now is on the main menu', async () => {
  const e = env(), page = async (p) => (await (await get(e, p)).text()).replace(/<[^>]+>/g, '');
  const { PUBLIC_PATHS } = await pagesModule();
  for (const path of PUBLIC_PATHS) {
    const text = await page(path);
    assert.doesNotMatch(text, /whoever opens|Switch on Use the shared block list|Lock now under PIN|with your child's supervised account if they have one\.\s*Open the parent/i, path);
    assert.doesNotMatch(text, /re-checked|Reviewers re-check|wrong category is corrected/i, path);
  }
  const start = (await page('/using')) + (await page('/start'));
  for (const say of ['with your own (parent) account first', '4 to 8 presses', '1 minute, then 5, then 15, then 60', 'Paused until', 'New or reset install', 'leave the Default profile as the most restrictive one', 'on from first start', 'top row of the GuardianTube menu',
    'PIN to switch to a looser profile', 'It ships off', 'at least 3 different presses', 'with your own (parent) account, open the parent menu and choose a new PIN', 'not a safety net', 'when the app restarts']) assert.ok(start.includes(say), say);
  assert.ok((await page('/install')).includes('your own (parent) account first'));
  assert.ok((await page('/faq')).includes('1 minute, then 5, then 15, then 60'));
  const privacy = await page('/privacy');
  assert.match(privacy, /one-way hash of the install code and a salted hash of the network address/); assert.match(privacy, /YouTube key/);
  const about = await page('/about');
  for (const say of ['How this is run', 'no successor plan yet', 'No promise yet', 'no working route to contest a listing yet']) assert.ok(about.includes(say), say);
  assert.ok((await (await get(env({ PUBLIC_DISPUTES: '1' }), '/about')).text()).includes('A listing can be <a href="/appeal">contested</a>'));
  const book = await page('/moderators/handbook');
  for (const say of ['Other', 'Fits the category it is listed under', 'The channel as a whole fits the category', 'only the owner can see it', 'national hotline', 'Reports sent from your own network do not count']) assert.ok(book.includes(say), say);
  const api = await page('/api-docs');
  for (const say of ['POST /api/v1/apply', 'reasonText', 'not in the OpenAPI description']) assert.ok(api.includes(say), say);
});

test('every error the API description names is explained on the developer page, and the examples carry every manifest field', async () => {
  const { openapi } = await import('../pool/public.mjs');
  const e = env({ PUBLIC_DISPUTES: '1' }), doc = openapi(ORIGIN, e);
  const body = (await (await get(e, '/api-docs')).text()).replace(/&quot;/g, '"');
  const errors = new Set();
  const walk = (node, key) => {
    if (typeof node === 'string') { if (key === 'error') errors.add(node); return; }
    if (!node || typeof node !== 'object') return;
    if (key === 'error' && Array.isArray(node.enum)) for (const v of node.enum) errors.add(v);
    if (key === 'error' && typeof node.const === 'string') errors.add(node.const);
    for (const [k, v] of Object.entries(node)) walk(v, Array.isArray(node) ? key : k);
  };
  walk(doc, '');
  assert.ok(errors.size >= 5, 'found the error strings: ' + [...errors].join(', '));
  const missing = [...errors].filter((text) => !body.includes(text.replace(/^limit reached: .*/, 'limit reached')));
  assert.deepEqual(missing, [], 'not on /api-docs');
  for (const field of Object.keys(doc.components.schemas.Manifest.properties)) assert.ok((body.match(new RegExp('"' + field + '":', 'g')) || []).length >= 2, 'manifest example field ' + field);
  for (const say of ['already open', 'recently decided', 'bad ref', 'relisted', 'write_budget_accounts_network', 'write_budget_accounts_allocation', 'stores nothing, draws nothing from the budget and counts against no limit', 'uses none of the 5 a day', 'neither is deleting a backup', 'about every 10 minutes', 'bytes for an appeal', 'data-limit="newSubjectsWideDaily"']) assert.ok(body.includes(say), say);
  // Figures and fraction words both come from the functions that enforce them, so a change of share cannot leave the page behind.
  const { budgets, adminBudgets } = await import('../pool/common.mjs');
  const { budgetFacts } = await import('../pool/pages.mjs');
  const { B, K, A, part } = budgetFacts(e), n = (x) => x.toLocaleString('en-GB');
  assert.deepEqual([B.net, B.wide, B.all], budgets(e, 1, '', '').map((b) => b[1]));
  assert.deepEqual([A.net, A.wide, A.all], adminBudgets(e, 1, '', '').map((b) => b[1]));
  const share = Number(/budgets\(env, rows, ip, wk, (\d+)\)/.exec(sql('backup.mjs'))[1]);
  assert.deepEqual([K.net, K.wide, K.all], budgets(e, 1, '', '', share).map((b) => b[1]), 'the backups divisor on the page is the one backup.mjs passes');
  for (const [k, v] of [['service', B.all], ['network', B.net], ['allocation', B.wide], ['backups', K.all], ['accounts', A.all]]) assert.ok(body.includes('<span data-budget="' + k + '">' + n(v) + '</span>'), 'enforced figure: ' + k);
  for (const words of ['One network may use ' + part(B.all, B.net) + ' of that', 'one allocation ' + part(B.all, B.wide) + ' (', 'Backups have ' + part(B.all, K.all) + ' of that again', '(one network ' + part(A.all, A.net) + ', one allocation ' + part(A.all, A.wide) + ')']) {
    assert.ok(body.includes(words), words);
    assert.ok(!words.includes('a share'), 'a fraction with no word: ' + words);
  }
  assert.doesNotMatch(body, /a share of that/);
  const { MAX_DISPUTE_BYTES } = await import('../pool/report.mjs');
  assert.ok(body.includes(MAX_DISPUTE_BYTES.toLocaleString('en-GB') + ' bytes for an appeal'));
});

test('the moderation rules on the pages are the ones the service enforces, and transparency shows the split figures', async () => {
  const { CHANNEL_EVIDENCE, CHANNEL_NOTE_MIN, MOD_LIMITS } = await import('../pool/admin.mjs');
  const { LIMIT_NAMES } = await import('../pool/common.mjs').then((m) => ({ LIMIT_NAMES: m.LIMIT_NAMES || null }));
  const e = env({ PUBLIC_DISPUTES: '1' }), text = async (p) => (await (await get(e, p)).text()).replace(/<[^>]+>/g, ''), L = MOD_LIMITS(e);
  const book = await text('/moderators/handbook');
  for (const say of [CHANNEL_EVIDENCE + ' of its reported videos ticked', 'a note of ' + CHANNEL_NOTE_MIN + ' characters or more', 'In your first 14 days you cannot list a channel that nobody else has reported',
    'up to ' + L.newListDaily + ' entries a day; after that, ' + L.listDaily + ' a day', 'limited to ' + L.unreportedDaily + ' a day', 'write a note of at least 10 characters saying why the entry stays',
    'removed 90 days after the account is paused', 'Accounts are not deleted']) assert.ok(book.includes(say), say);
  assert.ok((await text('/guidelines')).includes(CHANNEL_EVIDENCE + ' reported videos ticked as evidence, or a written reason of ' + CHANNEL_NOTE_MIN + ' characters'));
  const { PUBLIC_PATHS } = await pagesModule();
  for (const path of PUBLIC_PATHS) assert.doesNotMatch(await text(path), /suspend or remove|suspending or removing/i, path);
  for (const path of ['/privacy', '/apply']) assert.match(await text(path), /removed 90 days after the account is paused/, path);
  for (const path of ['/appeal', '/apply']) assert.match(await text(path), /aim to answer within 14 days/, path);
  for (const path of ['/appeal', '/moderators/handbook']) assert.match(await text(path), /After two dismissals in 30 days/, path);
  assert.match(await text('/appeal'), /one further appeal about the same entry may be sent/);
  assert.match(book, /Not an appeal \(spam, a test, or nothing to answer\).{0,3}, which needs no note/);
  const t = await text('/transparency');
  for (const say of ['Listed (new entries)', 'Moved to another category', 'Put back as it was by the owner', 'Reasons for not listing', 'Reasons for keeping an entry listed', 'Fits the category it is listed under',
    'Oldest appeal still waiting', 'Oldest reviewer application still waiting', 'None waiting']) assert.ok(t.includes(say), say);
  assert.doesNotMatch(t, /NaN|undefined/);
  const api = await text('/api-docs');
  for (const say of ['reopens', 'retryAfterDays', 'recategorised', 'reverted', 'reasonsNotListed', 'reasonsKept', 'oldestAppealDays', 'oldestApplicationDays', 'write_budget_allocation', 'new_subjects_allocation', 'disputes_service', 'write_budget_accounts', '5,000 database rows a day', '60 checks and 30 uses an hour', 'not_an_appeal']) assert.ok(api.includes(say), say);
  if (LIMIT_NAMES) for (const name of Object.values(LIMIT_NAMES)) assert.ok(api.includes(name), name);
  const doc = fs.readFileSync(__dirname + '/../docs/API.md', 'utf8');
  for (const say of ['reopens', 'retryAfterDays', 'recategorised', 'reasonsKept', 'oldestApplicationDays', 'write_budget_accounts', 'ADMIN_WRITE_BUDGET_DAILY', 'not_an_appeal']) assert.ok(doc.includes(say), 'docs/API.md: ' + say);
  const { MODERATE_JS } = await import('../pool/moderate.mjs');
  new vm.Script(MODERATE_JS);
  assert.match(MODERATE_JS, /pick\.value !== 'not_an_appeal'/);
  for (const say of ['New reviewers cannot list a channel that nobody else has reported during their first 14 days. Ask the owner.', 'Repeat appeal', 'from your own network', 'listed by reviewers this week', 'The note has to say why in words.']) assert.ok(MODERATE_JS.includes(say), say);
  assert.doesNotMatch(MODERATE_JS, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/);
  const js = await (await get(e, '/assets/dispute.js')).text();
  new vm.Script(js); assert.match(js, /d\.reopens/);
});

test('the appeal page: closed says so plainly; open shows the form with an optional contact and a look-up', async () => {
  const shut = env();
  const closed = await (await get(shut, '/appeal')).text();
  assert.match(closed, /The appeal form is not open yet\./); assert.doesNotMatch(closed, /<form|dispute\.js/);
  assert.equal((await get(shut, '/dispute')).status, 404);
  const on = env({ PUBLIC_DISPUTES: '1' });
  const open = await (await get(on, '/appeal')).text();
  assert.match(open, /<form id="dispute"/); assert.match(open, /<form id="lookup"/); assert.match(open, /src="\/assets\/dispute\.js"/);
  assert.match(open, /<input id="d-contact" name="contact" maxlength="200"/, 'contact is not required');
  assert.match(open, /aria-describedby="d-contact-hint"/);
  const alias = await get(on, '/dispute');
  assert.equal(alias.status, 200); assert.ok((await alias.text()).includes('<link rel="canonical" href="' + ORIGIN + '/appeal">'));
  const js = await (await get(on, '/assets/dispute.js')).text();
  new vm.Script(js);
  assert.match(js, /\/api\/v1\/disputes\/status\?ref=/); assert.match(js, /d\.ref/);
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|\.style\b|localStorage|sessionStorage/);
});

test('transparency and status render with no data, with data, and when the figures are missing', async () => {
  const e = env();
  const empty = await (await get(e, '/transparency')).text();
  assert.match(empty, /<table class="data">|not available on this copy/);
  assert.match(empty, /What is not published, and why/);
  assert.doesNotMatch(empty, /UC[0-9A-Za-z_-]{22}|NaN|undefined/);
  const status = await (await get(e, '/status')).text();
  assert.match(status, /List version/); assert.match(status, /\(UK time\)/); assert.doesNotMatch(status, /NaN|undefined/);
  e.DB.raw.prepare("INSERT INTO labels (type, id, state, category, evidence, ts) VALUES ('channel', ?, 'published', 'adult_themes', '[]', ?)").run('UC' + 'a'.repeat(22), Date.now());
  const e2 = { ...e };
  const stats = await (await get(e2, '/stats')).text();
  assert.match(stats, /channels on the list/); assert.doesNotMatch(stats, /UC[0-9A-Za-z_-]{22}/);
});

test('a wrong address and a fault get whole pages, never cached', async () => {
  const { notFoundPage, errorPage } = await pagesModule();
  for (const [make, status, say] of [[notFoundPage, 404, 'Page not found'], [errorPage, 500, 'Something went wrong']]) {
    const res = await make({}), body = await res.text();
    assert.equal(res.status, status); assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-type'), /^text\/html/); assert.equal(res.headers.get('content-security-policy'), CSP);
    assert.ok(body.includes('<h1>' + say + '</h1>')); assert.match(body, /<header class="top">[\s\S]*<footer class="bottom">/);
    assert.match(body, /<meta name="robots" content="noindex">/); assert.doesNotMatch(body, /rel="canonical"/);
  }
});

test('accessibility in the stylesheet: borders reach 3:1 in both themes, nothing animates for ever, the menu script is small and safe', async () => {
  const e = env();
  const css = await (await get(e, '/assets/style.css')).text();
  const lum = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const themes = [...css.matchAll(/--bg: (#[0-9a-f]{6}); --surface: (#[0-9a-f]{6}); --raised: (#[0-9a-f]{6});\s*--ink: #[0-9a-f]{6}; --muted: #[0-9a-f]{6}; --line: #[0-9a-f]{6}; --edge: (#[0-9a-f]{6});/g)];
  assert.equal(themes.length, 2, 'light and dark');
  for (const [, bg, surface, raised, edge] of themes) for (const under of [bg, surface, raised]) assert.ok(ratio(edge, under) >= 3, edge + ' on ' + under + ' is ' + ratio(edge, under).toFixed(2));
  for (const rule of [/(^|\n)input, select, textarea \{[^}]*border: 1px solid var\(--edge\)/, /(^|\n)\.card \{[^}]*border: 1px solid var\(--edge\)/, /(^|\n)\.panel \{[^}]*border: 1px solid var\(--edge\)/]) assert.match(css, rule);
  const own = css.slice(0, css.indexOf('/* added 18 Dec 2026') + 6000);
  assert.doesNotMatch(own.slice(0, own.length), /animation:[^;}]*infinite/, 'no endless animation in the public rules');
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.step \.step-ico \{ animation: none/);
  assert.match(css, /header\.top nav a \{[^}]*min-height: 2\.75rem/); assert.match(css, /footer\.bottom li a \{ min-height: 2\.75rem; \}/);
  assert.match(css, /:focus-visible \{ outline: 3px solid var\(--accent\)/);
  // A wide table scrolls inside its own box; position: relative keeps its screen-reader-only header text from widening the page.
  assert.match(css, /(^|\n)\.scroll \{ position: relative; overflow-x: auto; min-width: 0; max-width: 100%; \}/);
  const js = await (await get(e, '/assets/site.js')).text();
  new vm.Script(js);
  assert.match(js, /aria-expanded/); assert.match(js, /Escape/);
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|\.style\b|localStorage|sessionStorage/);
});

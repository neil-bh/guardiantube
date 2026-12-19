// SPDX-License-Identifier: AGPL-3.0-only
// The public pages, the dump, and the shell the reviewer pages sit in. No external assets, thumbnails or embeds.
// Copy rules: GuardianTube is the TV app and
// GuardianSupportBlock is its shared block list; nothing here names a person, an address or a repository that the
// operator has not set (env.OPERATOR, env.CONTACT, env.SOURCE_URL), and every page reads honestly when they are empty.
import { cachedList } from './list.mjs';
import { CATEGORIES, CATEGORY_NAMES, CORS, adminBudgets, budgets, json, num, remember, remembered } from './common.mjs';
import { STYLE, DISPUTE_JS, SITE_JS } from './assets.mjs';
import { MODERATE_JS, MODERATE_STYLE, MODERATE_MAIN } from './moderate.mjs';
import { CHANNEL_EVIDENCE, CHANNEL_NOTE_MIN, MOD_LIMITS } from './admin.mjs';
import { tv, flow, tour, promises, listCard } from './art.mjs';
import { cachedExtras, rounded } from './stats.mjs';
import { LIMITS as REPORT_LIMITS, MAX_REPORT_BYTES, MAX_DISPUTE_BYTES } from './report.mjs';
import { BACKUP_LIMITS } from './backup.mjs';
import { SHOTS } from './shots.mjs';
import { APPLY_MAIN, RESET_MAIN, ACCOUNT_MAIN, MODERATORS_MAIN, ACCOUNTS_STYLE, ACCOUNTS_JS } from './accounts.mjs';

// The TV app version these pages describe (tests/pool-pages.test.js keeps it equal to the VERSION file), and the
// day the copy was last checked against the software.
export const APP_VERSION = '0.22.6';
export const UPDATED = '18 Dec 2026';
// The open-source app GuardianTube is built on. Named once on /about, /install and /privacy, as its licence asks.
const UPSTREAM = 'TizenTube';

// The wording of data/categories.json (tests/pool.test.js keeps them the same).
export const DEFINITIONS = {
  adult_humour_language: 'Swearing, sexual jokes or crude humour aimed at adults or teenagers, including in videos that look made for children.',
  violence_horror: "Gore, realistic violence, jump scares or frightening imagery likely to upset a young child, including horror versions of children's characters.",
  adult_themes: 'Sexual content, drugs, self-harm, suicide, abuse or other subjects meant for adults.',
  dangerous_behaviour: 'Stunts, pranks or challenges that a child could copy and be hurt by, or that show cruelty to people or animals as entertainment.',
  low_quality_synthetic: "Mass-produced videos with incoherent, repetitive or misleading content, often using children's characters to attract young viewers. Using AI tools is never a reason on its own: the problem must be in what the child sees or hears."
};

// Every public page, in the order the sitemap lists them (the Service core reads this for /sitemap.xml).
export const PUBLIC_PATHS = ['/', '/start', '/install', '/using', '/how-it-works', '/parents', '/faq', '/about', '/guidelines',
  '/appeal', '/transparency', '/stats', '/data', '/privacy', '/security', '/status', '/api-docs', '/apply',
  '/moderators/handbook', '/code-of-conduct'];

export const esc = (v) => String(v === null || v === undefined ? '' : v)
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SECURE = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'cross-origin-opener-policy': 'same-origin'
};

const text = (body, type, cache = 'public, max-age=300', extra = {}, status = 200) =>
  new Response(body, { status, headers: { 'content-type': type + '; charset=utf-8', 'cache-control': cache, ...SECURE, ...extra } });

// './public.mjs' belongs to the Service core (seam 1). It is loaded when first needed and its absence is tolerated,
// so these pages work on a copy that does not have it: the figures it would give are then said to be unavailable.
let publicModule;
const pub = async () => {
  if (publicModule === undefined) publicModule = await import('./public.mjs').catch(() => null);
  return publicModule;
};
const REASONS_FALLBACK = { not_an_appeal: 'Not an appeal (spam, a test, or nothing to answer)', meets_category: 'Fits the category it is listed under', channel_pattern: 'The channel as a whole fits the category', not_unsuitable: 'Not unsuitable for children', wrong_category: 'Wrong category',
  cannot_view: 'Could not be viewed', duplicate: 'Duplicate', mistake: 'Listed by mistake', other: 'Other' };
let serviceVersion = '';

// What the operator has published about themselves. Empty means not published: nothing is ever made up.
const clean = (v) => String(v || '').trim();
const sourceOf = (env) => (/^https:\/\/[^\s"'<>]+$/.test(clean(env.SOURCE_URL)) ? clean(env.SOURCE_URL) : '');
const out = (href, label) => '<a href="' + esc(href) + '" rel="noopener noreferrer">' + esc(label) + '</a>';
function contactHtml(env) {
  const c = clean(env.CONTACT);
  if (!c) return '';
  if (/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(c)) return '<a href="mailto:' + esc(c) + '">' + esc(c) + '</a>';
  if (/^https:\/\/[^\s"'<>]+$/.test(c)) return out(c, c);
  return esc(c);
}
const contactLine = (env) => (clean(env.CONTACT) ? 'Contact: ' + contactHtml(env) + '.' : 'No contact address is published yet.');
const operatorLine = (env) => (clean(env.OPERATOR) ? 'Run by ' + esc(clean(env.OPERATOR)) + '.' : 'The operator\'s name is not published yet.');
const sourceLine = (env) => (sourceOf(env)
  ? 'The code is published: ' + out(sourceOf(env), 'source code') + ' (service AGPL-3.0-only, app GPL-3.0-only).'
  : 'The code will be published under free licences (service AGPL-3.0-only, app GPL-3.0-only). It is not public yet.');

// Dates are shown in UK time, the way the people who run this read them.
const london = (ts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts)) + ' (UK time)';
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

// Our own mark, a shield. Drawn here, so no image file and nothing from another site.
const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2l8 3v6c0 5-3.4 9.2-8 11-4.6-1.8-8-6-8-11V5z"/>' +
  '<path d="M8.5 12.2l2.5 2.5 4.6-5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const FOOT = [
  ['For families', [['/start', 'Set-up guide'], ['/install', 'How to install'], ['/using', 'Using GuardianTube'], ['/parents', 'For parents'], ['/faq', 'Questions'], ['/privacy', 'Privacy']]],
  ['The shared list', [['/guidelines', 'Guidelines'], ['/appeal', 'Contest a listing'], ['/transparency', 'Transparency'], ['/stats', 'Stats'], ['/data', 'Open data']]],
  ['Community', [['/about', 'About'], ['/apply', 'Become a reviewer'], ['/moderators/handbook', 'Reviewer handbook'], ['/code-of-conduct', 'Code of conduct']]],
  ['Developers', [['/api-docs', 'API and developers'], ['/status', 'Service status'], ['/security', 'Report a security problem']]]
];

// The one layout every page uses (public pages, the reviewer page and its sign-in): the same header, menu and footer.
// `c` carries the request's env and origin. `here` is the path, so the menu can show where you are and the page can
// name its canonical address. `desc` is the one-sentence description search engines and link previews show.
function shell(c, title, main, { script, cache, kind, here, heading = true, frames, desc, head, status, noindex, canonical } = {}) {
  const env = c.env;
  const left = [['/', 'Home'], ['/how-it-works', 'How it works'], ['/parents', 'For parents'], ['/start', 'Set-up guide'], ['/faq', 'FAQ']];
  const right = [['/stats', 'Stats'], ['/api-docs', 'For developers']];
  if (env.PUBLIC_DISPUTES === '1') left.push(['/appeal', 'Appeal']);
  if (env.PUBLIC_BROWSE === '1') left.push(['/browse', 'Browse']);
  const link = ([h, n]) => '<a href="' + h + '"' + (h === here ? ' aria-current="page"' : '') + '>' + n + '</a>';
  const full = (head || title) + ' - GuardianTube';
  const url = c.origin && (canonical || here) ? c.origin + (canonical || here) : '';
  const meta = '<meta name="description" content="' + esc(desc || '') + '">' +
    (url && !noindex ? '<link rel="canonical" href="' + esc(url) + '">' : '') +
    (noindex ? '<meta name="robots" content="noindex">' : '') +
    '<meta property="og:title" content="' + esc(head || title) + '"><meta property="og:description" content="' + esc(desc || '') + '">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="GuardianTube">' +
    (url ? '<meta property="og:url" content="' + esc(url) + '">' : '') +
    '<meta name="theme-color" content="#f6f7fb" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0e1014" media="(prefers-color-scheme: dark)">' +
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">';
  const source = sourceOf(env);
  const foot = '<div class="foot-cols">' + FOOT.map(([t, links], i) => '<div><h2>' + t + '</h2><ul>' +
    links.map(([h, n]) => '<li><a href="' + h + '">' + n + '</a></li>').join('') +
    (i === 3 && source ? '<li>' + out(source, 'Source code') + '</li>' : '') + '</ul></div>').join('') + '</div>' +
    '<p><strong>GuardianTube</strong> is the app. <strong>GuardianSupportBlock</strong> is the community-driven service behind it, with a shared block list that apps can use. ' +
    'Free: no charge, no adverts, no analytics. Families have no accounts; only reviewers sign in.</p>' +
    '<p>An independent project: not made by, endorsed by or affiliated with YouTube, Google or Samsung. YouTube is a trademark of Google LLC. ' +
    operatorLine(env) + ' ' + contactLine(env) + '</p>' +
    '<p>' + sourceLine(env) + ' The shared list is licensed CC BY-SA 4.0.</p>' +
    '<p>Last updated ' + UPDATED + ' · app ' + APP_VERSION + (serviceVersion ? ' · service ' + esc(serviceVersion) : '') + ' · API v1</p>';
  return text('<!doctype html><html lang="en-GB"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + esc(full) + '</title>' + meta + '<link rel="stylesheet" href="/assets/style.css">' +
    '</head><body' + (kind ? ' class="' + kind + '"' : '') + '>' +
    '<a class="skip" href="#main">Skip to content</a>' +
    '<header class="top"><a class="brand" href="/">' + MARK + 'GuardianTube</a>' +
    '<input type="checkbox" id="nav-toggle" class="nav-toggle" aria-label="Menu"><label for="nav-toggle" class="nav-btn" aria-hidden="true"></label>' +
    '<button type="button" class="nav-open" id="nav-open" aria-expanded="false" aria-controls="nav" hidden><span class="sr">Menu</span></button>' +
    '<nav id="nav" aria-label="Main"><div class="nav-l">' + left.map(link).join('') + '</div><div class="nav-r">' + right.map(link).join('') +
    '<div class="acct" id="acct"><a class="signin" id="signin" href="/moderate"' + (here === '/moderate' ? ' aria-current="page"' : '') + '>Reviewer sign in</a></div></div></nav></header>' +
    '<main id="main">' + (heading ? '<h1>' + esc(title) + '</h1>' : '') + main + '</main>' +
    '<footer class="bottom">' + foot + '</footer>' +
    '<script src="/assets/site.js"></script>' + (script ? '<script src="' + script + '"></script>' : '') + '</body></html>', 'text/html', cache,
  frames ? { 'content-security-policy': SECURE['content-security-policy'].replace("frame-ancestors 'none'", "frame-src https://www.youtube-nocookie.com; frame-ancestors 'none'") } : {},
  status);
}
const html = shell;

// Small pieces of markup used by several pages.
const next = (links) => '<p class="next"><strong>Next:</strong> ' + links.map(([h, n]) => '<a href="' + h + '">' + n + '</a>').join(' · ') + '</p>';
const toc = (items) => '<nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>' +
  items.map(([id, n]) => '<li><a href="#' + id + '">' + n + '</a></li>').join('') + '</ol></nav>';
const pre = (code, cls) => '<pre' + (cls ? ' class="' + cls + '"' : '') + '><code>' + esc(code) + '</code></pre>';
const counts = async (c) => (await cachedList(c.env, c.origin, c.now, c.ctx)).counts;
const sizeLine = (n) => 'Today the shared list holds ' + plural(n.channels, 'channel', 'channels') + ' and ' + plural(n.videos, 'video', 'videos') + '.';

// What GuardianTube does not stop, and what a parent can do about each. Shown in full on /start, linked from elsewhere.
const LIMITS = [
  ['The TV\'s own YouTube app is still there', 'Samsung\'s YouTube app stays installed and is not filtered. To a child it is one tile away.',
    'Lock it with the TV\'s own app lock (on Samsung TVs: the Apps screen, then its settings, then Lock), and change the TV\'s PIN from the factory default so the lock means something.'],
  ['The TV\'s web browser', 'The Internet app can open YouTube\'s website, unfiltered.', 'Lock the Internet app the same way.'],
  ['Casting and voice', 'Sending a video from a phone or tablet, or asking for one by voice, may open the TV\'s own YouTube app and not GuardianTube. We have not tested which app the TV opens.',
    'Locking the TV\'s YouTube app covers this. On the child\'s own phone or tablet, use a supervised Google account.'],
  ['Other apps and inputs', 'Other video apps, games consoles and anything plugged in are outside GuardianTube altogether.', 'Use each one\'s own parental controls, or the TV\'s app lock.'],
  ['The PIN is a speed bump', 'Anyone who learns or guesses the PIN can change everything. The menus also stay unlocked for a while after the PIN is entered (you choose how long).',
    'Pick a PIN your child does not know from elsewhere, choose a short time for Stay unlocked for (under PIN and startup), and choose Lock now, the top row of the GuardianTube menu, when you finish. Wrong PINs lock the menu for 1 minute, then 5, then 15, then 60.'],
  ['Pause all blocks', 'This row switches every block off for a limited time, for every profile. It asks for the PIN first and shows a label on screen while it runs. It ends by itself at the time shown, when the profile changes, or when the app restarts.', 'While a pause runs the row reads "Paused until" and the time, and a row under it ends the pause at once. Check it before you hand the remote back.'],
  ['Deleting the app', 'Removing GuardianTube and installing it again, or clearing its storage, wipes the PIN and your blocks. A wiped app starts on its strictest settings and says "New or reset install", and only a parent account can choose the new PIN, but your own blocks are gone until you restore them.',
    'Lock app installing and deleting with the TV\'s PIN if your TV offers it, and switch on Backup and restore so that your blocks can be brought back.'],
  ['More than one profile', 'Each YouTube profile has its own filters. A child can choose another profile on the Who\'s watching screen.', 'Under GuardianTube Settings, PIN and startup, switch on <strong>PIN to switch to a looser profile</strong>. It ships off. When it is on, the stricter profile\'s blocks stay in force after a switch until the PIN is entered, and the app also asks at start. Any parent with a child on the same TV should turn it on. Also give every child\'s profile its own age preset, and leave the Default profile as the most restrictive one: it is what applies to guests, to a signed-out TV and to any child without settings of their own.'],
  ['Videos nobody has listed yet', 'GuardianTube does not judge videos by itself. A new or unlisted channel shows as normal unless one of your own blocks or blocked words catches it.',
    'Keep the child on a supervised Google account (Family Link): YouTube\'s own age settings do the broad work. Block what you meet as you go.']
];
const limitsList = () => '<ol class="todo">' + LIMITS.map(([t, gap, fix]) => '<li><strong>' + t + '</strong><span class="gap">' + gap + '</span><span class="do"><b>What to do:</b> ' + fix + '</span></li>').join('') + '</ol>' +
  '<p class="note">Menu names differ between Samsung models and years, and we have checked these steps on one TV only. If your TV words them differently, look for "Lock" in the Apps settings.</p>';

// What the age presets and categories really do: they choose among the shared list's entries, Shorts and starter words.
const presetsTruth = (n) => '<p>An age preset is a starting point, not an age rating. It does three things: it chooses which categories of the shared list apply, ' +
  'it switches Shorts on or off, and it adds a short list of starter words that hide videos with those words in the title. The starter words are a few obvious ones, not a safety net: a video with a different spelling, or with nothing telling in its title, is not hidden by them. You can read and remove them under Blocked words. The preset applies to the Default profile as well as to a child\'s own. ' + sizeLine(n) +
  ' So a category such as <strong>Violence &amp; horror</strong> hides the listed entries in that category: it does not recognise violent videos by itself. YouTube\'s supervised account does the age rating.</p>' +
  '<div class="scroll"><table class="data"><caption>The three age presets</caption><thead><tr><th scope="col">Preset</th><th scope="col">Shared list categories</th><th scope="col">Shorts</th></tr></thead><tbody>' +
  '<tr><th scope="row">Under 9</th><td>All five</td><td>Hidden</td></tr><tr><th scope="row">9 to 12</th><td>All five</td><td>Shown</td></tr>' +
  '<tr><th scope="row">13 and over</th><td>All except Bad language &amp; crude humour</td><td>Shown</td></tr></tbody></table></div>';

const whatItIs = () => '<p>GuardianTube is an unofficial YouTube app with parental controls added. Today it is available for Samsung smart TVs, where it is built on ' + UPSTREAM +
  ', an open-source YouTube app for those TVs. You sign in to YouTube inside it as you would in the ordinary app; GuardianTube does not handle your Google password. ' +
  'The TV\'s own YouTube app is left untouched. Unofficial apps are outside YouTube\'s terms of service, and this one may stop working when YouTube changes something.</p>';

async function home(c) {
  const n = await counts(c);
  return html(c, 'GuardianTube', '<div class="hero"><div class="hero-text"><h1>Hide the YouTube channels and videos you do not want your child to see</h1>' +
  '<p class="lead">GuardianTube is a free app that shows YouTube with what you block left out: channels, single videos, words in titles and, if you choose, Shorts. ' +
  'It can also use a shared list of channels and videos that other parents reported and a volunteer reviewer checked.</p>' +
  '<p class="naming"><strong>Two names, one project.</strong> GuardianTube is the app you use. GuardianSupportBlock is the community-driven service behind it: a shared block list that GuardianTube, and other apps in future, can use.</p>' +
  '<p><a class="btn" href="/start">Set-up guide</a><a class="btn ghost" href="/install">How to install</a><a class="btn ghost" href="/how-it-works">How it works</a></p></div>' + tv() + '</div>' +
  '<h2>The short answers</h2>' +
  '<div class="grid"><div class="card"><h3>Who is it for?</h3><p>Parents and guardians of a child who has outgrown YouTube Kids but is not ready for the whole of YouTube, even on a supervised account.</p></div>' +
  '<div class="card"><h3>Which devices?</h3><p>Available today: Samsung smart TVs (the Tizen system), tested so far on one Samsung TV running Tizen 9. More devices are planned, including Android.</p></div>' +
  '<div class="card"><h3>What does it cost?</h3><p>Nothing. No charge, no adverts, no paid version, and no account for your family.</p></div>' +
  '<div class="card"><h3>Can I install it today?</h3><p>Not yet. We are setting up a simple, guided install through Apps2Samsung, so that you will not need technical steps. <a href="/install">How installing will work</a>.</p></div></div>' +
  '<h2>What it does</h2>' +
  '<div class="grid"><div class="card"><h3>Your own blocks</h3><p>Hold OK on a video to block its channel, or add a word to hide every video with that word in the title. These stay on your device and need nothing from us.</p></div>' +
  '<div class="card"><h3>The shared list</h3><p>From first start the app hides blocked content using GuardianSupportBlock. You can switch off any category, or the whole list (<strong>Use the shared block list</strong>), at any time.</p></div>' +
  '<div class="card"><h3>A person decides</h3><p>Sharing is optional and off until you turn it on. Sharing the videos hidden by your blocked words is a separate, optional switch, and the words themselves never leave your device. Reports only join a queue: nothing is listed until a volunteer reviewer has checked it against the <a href="/guidelines">guidelines</a>.</p></div></div>' +
  '<h2>A growing community</h2><p class="early">GuardianSupportBlock grows with the families who share and the reviewers who check. ' + sizeLine(n) + ' Your own blocks and blocked words do most of the work today, and YouTube\'s supervised account does the age rating. ' +
  'Your input helps everyone get the most from it: share what you block, <a href="/apply">become a reviewer</a>, or tell us what would help. <a href="/transparency">See what the reviewers have done</a>.</p>' +
  '<h2>What it does not do</h2><p>It is a speed bump, not a lock. It works inside GuardianTube, which is one of the apps that support GuardianSupportBlock today. Other YouTube apps, the TV\'s web browser and casting from a phone are not filtered unless you lock them. ' +
  'It does not watch or rate videos by itself. <a href="/using#limits">The lock-down checklist</a> lists each gap and what to do about it.</p>' +
  '<h2>What next</h2><ul><li><a href="/start">Set-up guide</a>: a few short steps to get going.</li>' +
  '<li><a href="/parents">For parents</a>: the plain-words version, including what is kept about you.</li>' +
  '<li><a href="/about">About</a>: why this exists and who runs it.</li>' +
  '<li><a href="/apply">Become a reviewer</a>, or read the <a href="/moderators/handbook">reviewer handbook</a> first.</li>' +
  '<li><a href="/api-docs">For developers</a>: the open API, the <a href="/data">list as open data</a> and how to help.</li></ul>',
  { here: '/', heading: false, head: 'Parental controls for YouTube',
    desc: 'GuardianTube is a free app that hides the YouTube channels, videos and words you block, available today on Samsung smart TVs. It can also use a shared block list that a person checks.' });
}

const howItWorks = (c) => html(c, 'How it works', '<p class="lead">From one parent\'s block to every app that uses the list, in four steps.</p>' + flow() +
  '<h2>What it looks like on the TV</h2><p>The shared list is one row in the parent menu, next to your own controls.</p>' + tour() +
  '<div class="two">' + promises() +
  '<div class="panel"><h2>What it cannot do</h2><p>It is a speed bump, not a lock. A new channel will not be on the list yet, and the app does not judge videos by itself. ' +
  'Other YouTube apps and the TV\'s web browser are not filtered unless you lock them. Keep a supervised Google account (Family Link) on, and keep talking with your children about what they watch.</p>' +
  '<p>Think an entry is wrong? <a href="/appeal">How to contest a listing</a>.</p>' +
  '<p><a class="btn" href="/using#limits">The lock-down checklist</a><a class="btn ghost" href="/faq">Read the FAQ</a></p></div></div>',
  { here: '/how-it-works', desc: 'How GuardianTube and its shared block list work: a parent blocks a channel, a volunteer checks the report, and apps that use the list hide it.' });

async function parents(c) {
  return html(c, 'For parents', '<p class="lead">The short version, in plain words.</p>' +
  '<div class="grid"><div class="card"><h2>What is it?</h2><p>GuardianTube is a YouTube app that leaves out what you block. It can also use a shared list from GuardianSupportBlock: channels and videos other parents reported and a volunteer reviewer checked.</p></div>' +
  '<div class="card"><h2>What does my child see?</h2><p>A blocked video is hidden, or covered with the words "Blocked by GuardianTube", and will not play. Nothing says who reported it or why.</p></div>' +
  '<div class="card"><h2>What do you know about me?</h2><p>Very little, and never your name. <a href="/privacy">Exactly what is kept</a>.</p></div></div>' +
  '<h2>What it hides</h2><ul><li>What you block yourself: channels, single videos and words in titles.</li>' +
  '<li>What is on the shared list, in the categories you leave on.</li>' +
  '<li>Shorts, if you choose.</li></ul>' +
  '<p>It does not judge videos by itself, and it is not a lock. It is one helpful layer, next to a supervised Google account (Family Link) and talking with your child.</p>' +
  '<div class="two"><div class="panel tint"><h2>Setting it up</h2><ol class="steps"><li>Get the app: <a href="/install">how installing will work</a>.</li>' +
  '<li>Sign in to YouTube with your own (parent) account and choose a PIN.</li>' +
  '<li>Choose an age preset for your child.</li></ol>' +
  '<p><a class="btn" href="/start">Open the set-up guide</a></p></div>' +
  '<div class="panel"><h2>You are in control</h2><ul><li>Every switch can be turned off at any time.</li>' +
  '<li>Sharing is off until you turn it on.</li>' +
  '<li>The app works fully without the shared list.</li>' +
  '<li>Think an entry is wrong? You can <a href="/appeal">contest it</a>.</li></ul></div></div>' +
  '<h2>Who decides what goes on the list?</h2><p>A person. Reports from parents only start a review, and the <a href="/guidelines">guidelines</a> say what can be listed. Disliking a creator is not a reason.</p>' +
  '<p><a class="btn" href="/start">Set-up guide</a><a class="btn ghost" href="/using">Using GuardianTube</a><a class="btn ghost" href="/faq">Read the FAQ</a></p>',
  { here: '/parents', desc: 'GuardianTube for parents and guardians in plain words: what it hides, what your child sees, what is kept about you, and how to set it up.' });
}

const QA = (c, n) => [
  ['What is the difference between GuardianTube and GuardianSupportBlock?', 'GuardianTube is the app you use. GuardianSupportBlock is the community-driven service behind it: a shared block list that GuardianTube, and other apps in future, can use, run from this website. You can use the app without the list.'],
  ['What exactly is GuardianTube?', 'An unofficial YouTube app with parental controls added, available today for Samsung smart TVs. On those TVs it is built on an open-source YouTube app. You sign in to YouTube inside it as in the ordinary app. The TV\'s own YouTube app stays installed and untouched, so <a href="/using#limits">lock it</a>. Unofficial apps are outside YouTube\'s terms of service, and it may stop working when YouTube changes something.'],
  ['Do I need an account?', 'No. Families have no accounts and there is no sign-up. The app makes a random install code for itself, and the service keeps only a one-way hash of it. The "Reviewer sign in" at the top is for the volunteers who review reports.'],
  ['Is it free?', 'Yes. No charge, no adverts and no paid version. It is a volunteer project that costs very little to host.'],
  ['Which devices does it work on?', 'Available today: Samsung smart TVs, which run a system called Tizen. It has been tested on one Samsung TV running Tizen 9, so other models may behave differently. More devices are planned, including Android; until then it does not run on other makes of TV, phones or tablets.'],
  ['How do I install it?', 'We are setting up a simple, guided install through Apps2Samsung, so you will not need technical steps. It is not ready yet, so there is no public download today. <a href="/install">How installing will work</a>.'],
  ['Who decides what is on the list?', 'A person. Reports from parents only go into a queue. A volunteer reviewer looks at each one and decides, following the <a href="/guidelines">guidelines</a>. Nothing is listed automatically.'],
  ['Will it block everything unsuitable?', 'No. ' + sizeLine(n) + ' New channels and videos appear all the time, and the app does not judge videos by itself. It helps, but it is not a lock. Keep a supervised Google account (Family Link) on too, and see <a href="/using#limits">what it does not stop</a>.'],
  ['What do the age presets do?', 'They choose which categories of the shared list apply, switch Shorts on or off, and add a few starter words that hide videos by title. They are a starting point, not an age rating. <a href="/using#presets">The set-up guide</a> has the table.'],
  ['A video is hidden, but I think it is fine. What do I do?', 'If it was your own block or blocked word, remove it under Content filters. If the shared list hides it, you can switch off that category, or the whole shared list: allowing a single listed channel is not possible on the TV yet. You can also <a href="/appeal">contest the listing</a>.'],
  ['What gets sent when I share a block?', 'The channel or video ID, a category, the app name and version, and the app\'s random install code. Never a word you blocked, a title, a profile name or what your family watches. The <a href="/privacy">privacy page</a> has the full list.'],
  ['Does the app contact you when sharing is off?', 'Yes, for one thing: it checks for a newer shared list when it starts and about every 15 minutes while it is on. That request carries no install code, but like any web request it shows the service a network address and a time. Nothing else is sent unless you switch sharing or backup on.'],
  ['Can you see what my children watch?', 'No. The app never sends a watch history. If you switch on <strong>Share word-hidden videos</strong>, it sends the ID of a video that one of your blocked words hid, which can include a video your child tried to open. The words themselves never leave your TV.'],
  ['What is "Share word-hidden videos"?', 'It is optional and off by default. If you turn it on, the app sends only the ID of a video that one of your blocked words hid, so a reviewer can take a look. It never sends the word.'],
  ['What happens if I forget the PIN?', 'Nobody can look it up or reset it: it never leaves the TV. Delete the app and install it again. That clears the PIN and your blocks, and you can bring the blocks back with your backup code if backup was on. <a href="/using#pin">More in the set-up guide</a>.'],
  ['What happens after a wrong PIN?', 'The PIN is 4 to 8 presses. After wrong tries the menu locks for 1 minute, then 5, then 15, then 60. Only a parent (adult) YouTube account can set or change the PIN.'],
  ['What does "Pause all blocks" do?', 'It switches every block off for a limited time, for every profile, for example while an adult watches. It asks for the PIN first. While it runs the row reads "Paused until" and the time, and a row under it ends the pause at once.'],
  ['What if someone deletes the app or wipes it?', 'The PIN and your blocks go with it. The app then starts on its strictest settings, says "New or reset install", and waits for a parent account to set a PIN and restore the backup. Lock app deleting with the TV\'s own PIN if your TV offers it.'],
  ['Who runs this?', operatorLine(c.env) + ' ' + contactLine(c.env) + ' <a href="/about">About this project</a>.'],
  ['Who are the reviewers?', 'Approved volunteers, each with their own sign-in, chosen by the owner of the service. Every decision is logged with who made it. The <a href="/moderators/handbook">handbook</a> is public, and you can <a href="/apply">apply to help</a>.'],
  ['Can I see the whole list?', 'Yes, as a file: <a href="/data">Open data</a> has the downloads and what a listing means. There is no page for browsing it yet. <a href="/stats">Stats</a> shows how many entries there are in each category.'],
  ['Can I use the list in my own project?', 'Yes. It is shared under CC BY-SA 4.0: credit GuardianSupportBlock and share your changes the same way. See <a href="/data">Open data</a>.'],
  ['Can I run my own copy?', (sourceOf(c.env) ? 'Yes. The code is published under AGPL-3.0-only.' : 'You will be able to. The code will be published under AGPL-3.0-only; it is not public yet.') + ' If you run a changed copy for other people, you share your changes the same way. See <a href="/api-docs">For developers</a>.']
];
async function faq(c) {
  const n = await counts(c);
  return html(c, 'Questions and answers', '<p class="lead">Short answers to the things people ask most.</p><div class="faq">' +
  QA(c, n).map(([q, a]) => '<details><summary>' + q + '</summary><p>' + a + '</p></details>').join('') + '</div>' +
  '<p>Still stuck? ' + (clean(c.env.CONTACT) ? 'Write to ' + contactHtml(c.env) + '.' : 'No contact address is published yet, so for now the <a href="/start">set-up guide</a> and <a href="/how-it-works">How it works</a> are the places to look.') + '</p>',
  { here: '/faq', head: 'FAQ', desc: 'Answers about GuardianTube and the GuardianSupportBlock shared list: cost, which TVs, installing, privacy, the PIN and who decides what is listed.' });
}

const rungs = (n, most) => 'w' + Math.round(n / most * 20) * 5;
const bar = (n, most) => '<span class="bar" aria-hidden="true"><span class="' + rungs(n, most) + '"></span></span>';

async function stats(c) {
  const { env, origin, now, ctx } = c;
  const built = await cachedList(env, origin, now, ctx);
  const list = JSON.parse(built.file);
  const ex = await cachedExtras(env, origin, now, ctx);
  const by = {}; let channels = 0, videos = 0;
  for (const [kind, set] of [['channel', list.channels], ['video', list.videos]]) {
    for (const entry of Object.values(set || {})) {
      for (const cat of (entry.categories && entry.categories.length ? entry.categories : ['other'])) {
        by[cat] = by[cat] || { channel: 0, video: 0 };
        by[cat][kind]++;
      }
      if (kind === 'channel') channels++; else videos++;
    }
  }
  const total = channels + videos;
  const sum = (k) => (by[k] ? by[k].channel + by[k].video : 0);
  const ranked = [...CATEGORIES].sort((x, y) => sum(y) - sum(x));
  const most = Math.max(1, ...CATEGORIES.map(sum));
  const top = ranked.map((k) => '<li><span class="cat">' + esc(CATEGORY_NAMES[k]) + '</span><span class="cnt" data-count="' + sum(k) + '">' + sum(k) + '</span>' + bar(sum(k), most) + '</li>').join('');
  const body = ranked.map((k) => '<tr><th scope="row">' + esc(CATEGORY_NAMES[k]) + '</th><td class="n">' + (by[k] ? by[k].channel : 0) + '</td><td class="n">' + (by[k] ? by[k].video : 0) + '</td></tr>').join('');
  const chShare = total ? Math.round(channels / total * 20) * 5 : 0;
  const weeks = ex.weeks || [], peak = Math.max(1, ...weeks);
  const W = 360, H = 120, bw = W / Math.max(1, weeks.length);
  const bars = weeks.map((v, i) => { const h = Math.max(v ? 3 : 1, Math.round(v / peak * 100));
    return '<rect class="col" x="' + (i * bw + 3).toFixed(1) + '" y="' + (110 - h) + '" width="' + (bw - 6).toFixed(1) + '" height="' + h + '" rx="3"/>'; }).join('');
  let run = ex.before || 0; const totals = weeks.map((v) => (run += v));
  const hi = Math.max(1, ...totals, ex.before || 0);
  const pts = totals.map((t, i) => ((i + .5) * bw).toFixed(1) + ',' + (110 - Math.round(t / hi * 100))).join(' ');
  const growth = '<svg class="art chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Entries added in each of the last 12 weeks, oldest first: ' + weeks.join(', ') + '"><path class="axis" d="M0 110.5H' + W + '"/>' + bars + '</svg>';
  const line = '<svg class="art chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Entries on the list at the end of each of the last 12 weeks, oldest first: ' + totals.join(', ') + '"><path class="axis" d="M0 110.5H' + W + '"/>' + (totals.length ? '<polyline class="spark" pathLength="100" points="' + pts + '"/>' : '') + '</svg>';
  const card = (v, label) => '<div class="card stat"><span class="stat-n" data-count="' + v + '">' + v + '</span><p>' + label + '</p></div>';
  // Charts of a list that is a few weeks old are one bar and a spike: shown once four weeks have something in them.
  const enough = weeks.filter((v) => v > 0).length >= 4;
  return html(c, 'Stats', '<p class="lead">Counts of what is on the shared list today. No names, no IDs, nothing about any family. These are not counts of blocked channels on anyone\'s TV.</p>' +
    '<div class="grid">' + card(channels, 'channels on the list') + card(videos, 'videos on the list') + card(ex.thisWeek || 0, 'entries added in the last 7 days') + card(ex.thisMonth || 0, 'entries added in the last 30 days') + '</div>' +
    '<p class="early">The list is still growing. List version <code>' + esc(built.counts.version) + '</code>, built ' + esc(london(JSON.parse(built.manifest).updated)) + '. ' +
    'What the reviewers decided, and how often they said no, is on the <a href="/transparency">transparency page</a>.</p>' +
    '<div class="two"><div class="panel tint"><h2>Entries by category</h2><ol class="cats">' + top + '</ol></div>' +
    '<div class="panel"><h2>Channels and videos</h2><p class="split" role="img" aria-label="' + channels + ' channels and ' + videos + ' videos"><span class="splitbar" aria-hidden="true"><span class="' + (total ? 'w' + chShare : 'w0') + '"></span></span></p>' +
    '<p class="note"><strong>' + channels + '</strong> channels, <strong>' + videos + '</strong> videos.</p>' +
    '<h2>Installs that have shared a block</h2><p class="stat-n small">' + esc(rounded(ex.sharing || 0)) + '</p><p class="note">A rounded figure: fewer than ten is not shown exactly, so nobody stands out.</p></div></div>' +
    (enough ? '<div class="two"><div class="panel"><h2>Added each week</h2>' + growth + '<p class="note">Entries added in each of the last 12 weeks, oldest on the left.</p></div>' +
    '<div class="panel"><h2>Size of the list</h2>' + line + '<p class="note">The size of the list over the same 12 weeks.</p></div></div>'
      : '<p class="note">Weekly charts will appear here once the list has entries in at least four different weeks.</p>') +
    '<h2>By category</h2><div class="scroll"><table class="data"><caption class="sr">Entries on the shared list by category</caption><thead><tr><th scope="col">Category</th><th scope="col" class="n">Channels</th><th scope="col" class="n">Videos</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
    '<p class="note">These counts come straight from the list that apps download. The list itself is on <a href="/data">Open data</a>.</p>',
  { here: '/stats', cache: 'public, max-age=300', desc: 'How many channels and videos are on the GuardianSupportBlock shared list today, by category. Counts only.' });
}

const install = (c) => html(c, 'How to install', '<p class="lead">A simple, guided install is being set up through Apps2Samsung, so that you will not need technical steps. It is not ready yet.</p>' +
  '<div class="card warn"><h2>Not available to install yet</h2><p>GuardianTube is not in Samsung\'s app store, and no download is published yet. ' +
  'We are setting up the install through Apps2Samsung, which helps put apps on a Samsung smart TV. We will say here, in plain words, the day it works.</p></div>' +
  '<h2 id="what">What GuardianTube is</h2>' + whatItIs() +
  '<h2 id="need">What you will need</h2><ul>' +
  '<li><strong>A Samsung smart TV</strong> (the Tizen system). Tested so far on one Samsung TV running Tizen 9; other models and years are untested and may not work.</li>' +
  '<li><strong>Your phone or computer</strong>, on the same home network as the TV.</li>' +
  '<li><strong>About ten minutes</strong>, and your own YouTube (parent) account.</li></ul>' +
  '<h2 id="steps">How it will work</h2><ol class="steps"><li><strong>Follow the guided install</strong> through Apps2Samsung. This page will link to it when it is ready.</li>' +
  '<li><strong>Open GuardianTube on the TV</strong> and sign in to YouTube inside it with your own (parent) account first.</li>' +
  '<li><strong>Choose your PIN.</strong> The <a href="/start">set-up guide</a> takes it from here.</li></ol>' +
  '<h2 id="update">Updating and removing</h2><p>Updates will come through the same install. Removing GuardianTube works like any other TV app, and it takes the PIN and your blocks off that TV. <a href="/using#backup">Back up your blocks</a> first if you may want them again.</p>' +
  '<div class="card warn"><h2>Keep the other protections on</h2><p>GuardianTube is a speed bump, not a lock. Keep a supervised Google account (Family Link) switched on, and go through the <a href="/using#limits">lock-down checklist</a> after installing: the TV\'s own YouTube app is still there.</p></div>' +
  '<h2 id="developers">For developers</h2><details class="ex"><summary>The manual route, for people who build the app themselves</summary>' +
  (sourceOf(c.env) ? '<p>The app is built from the ' + out(sourceOf(c.env), 'source code') + '.</p>' : '<p>The app is built from the project\'s code, which is not public yet.</p>') +
  '<p>This is how it is put on a TV today, without Apps2Samsung. It is technical and meant for developers, not for families.</p>' +
  '<ol class="steps"><li>Switch on the TV\'s developer mode: open Apps, type 12345 on the remote, switch Developer mode on, enter your computer\'s network address, and restart the TV. It is a Samsung setting for app developers, not a hack, and it can be switched off again.</li>' +
  '<li>Send the app file (a <code>.wgt</code> file) to the TV from a computer on the same network, with a tool that sideloads apps to a Samsung TV in developer mode. The app has to be signed for your TV; the tool does this.</li>' +
  '<li>Restart the TV, open GuardianTube and sign in to YouTube inside it with your own (parent) account first, then choose the PIN.</li></ol>' +
  '<p>To update, send the newer app file the same way. Switch on Backup and restore first and note your backup code, in case the update clears the app\'s storage.</p></details>' +
  '<p class="note">Current app version: ' + APP_VERSION + '. Not made by, endorsed by or affiliated with YouTube, Google or Samsung.</p>' +
  next([['/start', 'Set-up guide'], ['/faq', 'Questions and answers']]),
  { here: '/install', desc: 'How GuardianTube will be installed on a Samsung smart TV: a simple, guided install through Apps2Samsung, which is being set up and is not ready yet.' });

async function start(c) {
  return html(c, 'Set-up guide for parents', '<p class="lead">A few short steps, about ten minutes. Once it is set up, <a href="/using">Using GuardianTube</a> covers everything else.</p>' +
  '<ol class="steps"><li><strong>Get the app.</strong> A guided install through Apps2Samsung is being set up: see <a href="/install">how installing will work</a>. Come back here when GuardianTube opens on the TV.</li>' +
  '<li><strong>Sign in to YouTube with your own (parent) account first.</strong> Only an adult\'s account can choose the PIN. On a child\'s account, or a signed-out TV, the app says that the parent profile has to set it.</li>' +
  '<li><strong>Open the parent menu.</strong> On the remote press Up, Up, Down, Down, Left, Right, Left, Right. The button sequence is not a secret: the PIN is what keeps children out.</li>' +
  '<li><strong>Choose a PIN</strong> your child does not know from elsewhere. It is 4 to 8 presses of the arrow and number buttons.</li>' +
  '<li><strong>Choose an age preset</strong> under <strong>Content filters</strong>. The shared list is on from the start.</li>' +
  '<li><strong>Add your child\'s profile</strong> on the TV\'s Who\'s watching screen, with their supervised Google account if they have one, and give that profile its own age preset.</li>' +
  '<li><strong>Lock up.</strong> Choose <strong>Lock now</strong>, the top row of the GuardianTube menu, before you hand the remote back.</li></ol>' +
  '<div class="card warn"><h2>One more thing</h2><p>The TV\'s own YouTube app is still there, and a child can open it. <a href="/using#limits">The lock-down checklist</a> shows how to lock it. It takes a few minutes.</p></div>' +
  next([['/using', 'Using GuardianTube'], ['/parents', 'For parents'], ['/faq', 'Questions and answers']]),
  { here: '/start', head: 'Set-up guide', desc: 'A short set-up guide for parents: get GuardianTube, sign in, choose a PIN and an age preset, add your child and lock up.' });
}

async function using(c) {
  const n = await counts(c);
  return html(c, 'Using GuardianTube', '<p class="lead">How to run and change GuardianTube once it is set up. The <a href="/start">set-up guide</a> comes first.</p>' +
  toc([['presets', 'What the age presets do'], ['blocking', 'Blocking as you go'], ['limits', 'The lock-down checklist'], ['child', 'What your child sees'], ['pin', 'If you forget the PIN'], ['backup', 'Back up your blocks']]) +
  '<h2 id="presets">What the age presets do</h2>' + presetsTruth(n) +
  '<h2 id="blocking">Blocking as you go</h2><p>Hold OK on any video to open a small menu with <strong>Block</strong> for its channel and <strong>Block a word</strong>. Both ask for the PIN. This is how most of your blocking will happen: when you meet something you do not want, block it there and then.</p>' +
  '<p>In the parent menu: <strong>Content filters</strong> holds the <strong>Age preset</strong>, <strong>Categories to block</strong>, <strong>Blocked words</strong>, <strong>Blocked channels</strong> and <strong>Enable Shorts</strong>. ' +
  '<strong>PIN and startup</strong> holds <strong>Stay unlocked for</strong>: the menus stay open that long after the PIN is entered, so choose a short time. ' +
  '<strong>Enable: GuardianSupportBlock</strong> holds <strong>Use the shared block list</strong>, which is on from first start, and two optional switches that are off until you turn them on: <strong>Share my blocks</strong> and <strong>Share word-hidden videos</strong>. ' +
  'Sharing the videos hidden by your blocked words is its own switch, and the words themselves never leave your TV.</p>' +
  '<h2 id="limits">The lock-down checklist: what it does not stop, and what to do about each</h2>' +
  '<p>GuardianTube only works inside its own app, and its PIN is a speed bump. A five-year-old does not need to get round anything if the ordinary YouTube tile is next to it. Go through these once.</p>' + limitsList() +
  '<h2 id="child">What your child sees</h2><ul>' +
  '<li>A blocked channel or video is hidden from lists, or its tile is covered with the words "Blocked by GuardianTube".</li>' +
  '<li>A blocked video that is opened another way does not play, and says "Blocked by GuardianTube".</li>' +
  '<li>Holding OK on a video shows the Block rows to anyone. Choosing one asks for the PIN.</li>' +
  '<li>Nothing on the TV says who reported a channel, why it was listed, or that a shared list exists, outside the PIN-locked parent menu.</li></ul>' +
  '<p>It is worth telling an older child plainly that some things are blocked and why. A filter they understand works better than one they are trying to beat.</p>' +
  '<h2 id="pin">If you forget the PIN</h2><p>There is no reset question and nobody can look the PIN up: it never leaves the TV, and it is not in the backup. A PIN is 4 to 8 presses, with at least 3 different presses and not a run such as 1234 or 2580. Wrong PINs lock the menu for 1 minute, then 5, then 15, then 60.</p>' +
  '<ol class="steps"><li>Delete GuardianTube from the TV and install it again. This clears the PIN and every block on that TV.</li>' +
  '<li>Sign in to YouTube with your own (parent) account, open the parent menu and choose a new PIN. A child\'s account cannot set it.</li>' +
  '<li>If backup was on: <strong>Backup and restore</strong>, then <strong>Restore from a backup code</strong>, and enter the code you wrote down.</li></ol>' +
  '<p>This is also why a child who can delete and reinstall apps can remove the PIN: see the checklist above.</p>' +
  '<h2 id="backup">Back up your blocks</h2><p>Backup is optional and off until you turn it on. Under <strong>Backup and restore</strong>:</p><ul>' +
  '<li><strong>Turn on backup</strong> shows a backup code. Write it on paper and keep it away from the TV. <strong>Show my backup code</strong> shows it again.</li>' +
  '<li><strong>Back up after every change</strong> keeps the backup current; <strong>Back up now</strong> does it once.</li>' +
  '<li><strong>Restore from a backup code</strong> brings your blocked channels, videos and filter settings back, on this TV or another. The PIN is never in the backup.</li>' +
  '<li><strong>Delete backup</strong> removes it from the service.</li></ul>' +
  '<p>The TV encrypts the backup before it is sent, and the code never leaves the TV, so the service cannot read your backup and nobody can recover a lost code. A backup that is not used for 13 months is deleted.</p>' +
  next([['/start', 'Set-up guide'], ['/parents', 'For parents'], ['/faq', 'Questions and answers'], ['/privacy', 'Privacy']]),
  { here: '/using', head: 'Using GuardianTube', desc: 'Using GuardianTube day to day: what the age presets do, blocking as you go, the lock-down checklist of what it does not stop, the PIN and backups.' });
}

const about = (c) => html(c, 'About this project', '<p class="lead">What this is, who it is for, and why it exists.</p>' +
  '<h2 id="what">What it is</h2><p><strong>GuardianTube</strong> is the app you use. <strong>GuardianSupportBlock</strong> is the community-driven service behind it: a shared block list, and the small service behind this website that collects reports and publishes the list. Other apps can use it too.</p>' + whatItIs() +
  '<h2 id="why">Why it exists</h2><p>It began with one parent and a gap. YouTube Kids was too simple for a young child who was ahead of it. A supervised YouTube account, set to its youngest level, still showed things that parent did not want a five-year-old to meet: ' +
  'frightening versions of children\'s characters, crude commentary dressed as cartoons, and endless mass-produced videos. YouTube\'s own app on the TV gave no way to say "never show this channel again" that held. So the parent built one.</p>' +
  '<p>The shared list came second: if one family has already found a channel like that and a careful person has checked it, the next family should not have to find it the hard way.</p>' +
  '<h2 id="who">Who it is for</h2><ul><li><strong>Parents and guardians</strong> of children between YouTube Kids and the whole of YouTube. The age presets cover under 9, 9 to 12, and 13 and over.</li>' +
  '<li><strong>Volunteers</strong> who are willing to review what parents report: see the <a href="/moderators/handbook">reviewer handbook</a>.</li>' +
  '<li><strong>Developers</strong> who want to use the list in another app, or improve this one: see <a href="/api-docs">For developers</a>.</li></ul>' +
  '<h2 id="run">Who runs it</h2><p>' + operatorLine(c.env) + ' ' + contactLine(c.env) + ' It is an unpaid volunteer project, with no company behind it and nothing for sale.</p>' +
  (clean(c.env.OPERATOR) && clean(c.env.CONTACT) ? '' : '<p class="early">We know that a child-safety service should say who runs it and how to reach them. Until that is published here, treat this as a young project: use the app\'s own blocks freely, and think before you switch sharing on. The <a href="/privacy">privacy page</a> says exactly what sharing sends.</p>') +
  '<h2 id="open">How it stays honest</h2><ul><li>A person decides every entry, following public <a href="/guidelines">guidelines</a>, and the counts are on the <a href="/transparency">transparency page</a>.</li>' +
  '<li>The list is <a href="/data">open data</a> under CC BY-SA 4.0, so anyone can check what is on it.</li>' +
  '<li>' + (c.env.PUBLIC_DISPUTES === '1' ? 'A listing can be <a href="/appeal">contested</a> with a form, by anyone, without giving a name.' : 'There is no working route to contest a listing yet: the <a href="/appeal">appeal form</a> is written but switched off. We say so because a list like this should have one.') + '</li>' +
  '<li>' + sourceLine(c.env) + '</li></ul>' +
  '<h2 id="governance">How this is run</h2><ul>' +
  '<li><strong>Who decides.</strong> Today one person, the owner, runs the service, approves reviewers and has the last word on any entry. There is no committee and no vote.</li>' +
  '<li><strong>Reviewers</strong> are volunteers who <a href="/apply">apply</a> and are approved by the owner. They decide entries under the public <a href="/moderators/handbook">handbook</a>; every decision is logged under their name and the owner can undo it.</li>' +
  '<li><strong>Pausing a reviewer.</strong> The owner can pause (suspend) an account for breaking the <a href="/code-of-conduct">code of conduct</a> or the handbook. <a href="/moderators/handbook#suspension">How that works, and how to appeal</a>.</li>' +
  '<li><strong>How fast things happen.</strong> No promise yet. One volunteer reviews reports, applications and appeals in spare time. We aim to answer an appeal or an application within 14 days, and the <a href="/transparency">transparency page</a> shows how long the oldest one has waited.</li>' +
  '<li><strong>If the owner stops.</strong> There is no successor plan yet. The app keeps working without the shared list, on your own blocks. The list stays reusable by anyone as <a href="/data">open data</a> under CC BY-SA 4.0 for as long as a copy exists, and the code is to be published under free licences so that someone else could run the service.</li></ul>' +
  '<h2 id="help">Ways to help today</h2><ul><li>Use the app and switch on <strong>Share my blocks</strong>, if you are happy with what it sends.</li>' +
  '<li><a href="/apply">Apply to review</a>, after reading the <a href="/moderators/handbook">handbook</a>.</li>' +
  '<li>' + (sourceOf(c.env) ? 'Report a bug or suggest a change in the ' + out(sourceOf(c.env), 'repository') + '.' : 'Bug reports and code changes will be possible when the code is published; there is no public issue tracker yet.') + '</li>' +
  '<li>Tell us about a security problem: <a href="/security">how to report one</a>.</li></ul>' +
  '<h2 id="not">What it is not</h2><p>An independent project: not made by, endorsed by or affiliated with YouTube, Google or Samsung. It is not a replacement for supervision, for a supervised Google account, or for talking with your child.</p>' +
  next([['/start', 'Set-up guide'], ['/code-of-conduct', 'Code of conduct']]),
  { here: '/about', head: 'About', desc: 'Why GuardianTube and the GuardianSupportBlock shared list exist, who they are for, who runs them and how the project stays honest.' });

const MEANING = 'A listing means that a volunteer judged this channel or video unsuitable for young children, in one category. It is not a claim of wrongdoing or of breaking YouTube\'s rules, and it says nothing about what a creator is like.';

const guidelines = (c) => html(c, 'Guidelines', '<p class="lead">What can go on the shared list, what cannot, and what a listing means. Last changed ' + UPDATED + '.</p>' +
  '<h2 id="meaning">What a listing means</h2><p>' + MEANING + ' The list is for families with young children: the reference is a child under 9 meeting the video unsupervised on the family TV.</p>' +
  '<h2 id="categories">Categories</h2><p>The names are the ones parents see on the TV. The code beside each name is its fixed id in the list file.</p><dl>' +
  CATEGORIES.map((k) => '<dt><strong>' + esc(CATEGORY_NAMES[k]) + '</strong> <code>' + esc(k) + '</code></dt><dd>' + esc(DEFINITIONS[k]) + '</dd>').join('') + '</dl>' +
  '<p>The <a href="/moderators/handbook">reviewer handbook</a> gives examples for each category: what to list, what not to list, and the borderline cases.</p>' +
  '<h2 id="how">How listing works</h2><ul><li>A reviewer reviews every report and decides before anything is listed. Reports never list anything by themselves.</li>' +
  '<li>A video is its own evidence. A reviewer can list a whole channel on their own judgement, but only where the problem is a pattern: at least three recent videos, or the channel\'s own stated purpose. The tool asks for ' + CHANNEL_EVIDENCE + ' reported videos ticked as evidence, or a written reason of ' + CHANNEL_NOTE_MIN + ' characters or more. A reviewer in their first 14 days cannot list a channel that nobody else has reported. Otherwise the video is listed, not the channel.</li>' +
  '<li>Each decision is logged under the reviewer\'s name, and the owner can undo it. The tool does not ask for a second reviewer, so a whole-channel listing rests on one person and the owner\'s review.</li>' +
  '<li>Disliking a creator is not a reason. Neither are politics, religion, an accent, or how a video was made.</li>' +
  '<li>Entries that no longer meet these rules are removed.</li></ul>' +
  '<h2 id="wrong">If you think a listing is wrong</h2><p><a href="/appeal">How to contest a listing</a>, for creators and for parents.</p>' +
  next([['/moderators/handbook', 'Reviewer handbook'], ['/appeal', 'Contest a listing'], ['/transparency', 'Transparency']]),
  { here: '/guidelines', desc: 'The GuardianSupportBlock guidelines: the five categories, what a listing means and does not mean, and how a channel or video comes to be listed.' });

// The numbers the Worker enforces, from the same functions its handlers call: the table cannot drift from the code.
// The write budgets as the service enforces them: [network, allocation, service] limits for reports, backups (the
// same function with the backups' divisor) and accounts, and the fraction one figure is of another, in words.
export const budgetFacts = (env) => {
  const three = (rows) => ({ net: rows[0][1], wide: rows[1][1], all: rows[2][1] });
  const part = (whole, n) => ({ 2: 'a half', 3: 'a third', 4: 'a quarter', 5: 'a fifth', 10: 'a tenth', 20: 'a twentieth' }[Math.round(whole / n)] || 'a share');
  return { B: three(budgets(env, 1, '', '')), K: three(budgets(env, 1, '', '', BACKUP_SHARE)), A: three(adminBudgets(env, 1, '', '')), part };
};
const BACKUP_SHARE = 4;   // pool/backup.mjs passes 4 to budgets(); a test compares this with that file
export const apiLimits = (env) => ({ ...REPORT_LIMITS(env), ...BACKUP_LIMITS(env) });
const UA = 'Mozilla/5.0 (compatible; my-client/1.0)';
const ex3 = (curl, js, py) => '<details class="ex" open><summary>curl</summary>' + pre(curl) + '</details>' +
  '<details class="ex"><summary>JavaScript (fetch)</summary>' + pre(js) + '</details>' +
  '<details class="ex"><summary>Python (urllib)</summary>' + pre(py) + '</details>';
const ep = (verb, path, body) => '<section class="endpoint"><h3><span class="verb' + (verb === 'POST' ? ' post' : '') + '">' + verb + '</span><code>' + path + '</code></h3>' + body + '</section>';

function apiDocs(c) {
  const o = c.origin, L = apiLimits(c.env), { B, K, A, part } = budgetFacts(c.env), open = c.env.PUBLIC_DISPUTES === '1';
  const statusEx = ex3(`curl ${o}/api/v1/status`,
`const res = await fetch('${o}/api/v1/status');
const status = await res.json();
console.log(status.ok, status.list.version, status.list.channels, status.list.videos);`,
`import json, urllib.request

req = urllib.request.Request('${o}/api/v1/status', headers={'User-Agent': '${UA}'})
with urllib.request.urlopen(req, timeout=20) as res:
    status = json.load(res)
print(status['ok'], status['list']['version'])`);
  const listEx = ex3(`curl -s ${o}/list/manifest.json
# {"version":"pool-...","file":"rules-v1.json","sha256":"<64 hex>","channels":7,"videos":9,"updated":1797560828421,"changed":1797474428421,"licence":"CC BY-SA 4.0","attribution":"GuardianSupportBlock contributors"}

curl -s -o rules-v1.json ${o}/list/rules-v1.json
sha256sum rules-v1.json    # must equal the manifest's sha256`,
`const base = '${o}/list/';
const manifest = await (await fetch(base + 'manifest.json')).json();
const bytes = await (await fetch(base + manifest.file)).arrayBuffer();
const digest = await crypto.subtle.digest('SHA-256', bytes);
const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
if (hex !== manifest.sha256) throw new Error('the list did not arrive intact: keep the old copy');
const list = JSON.parse(new TextDecoder().decode(bytes));
if (list.schema !== 1) throw new Error('a newer list format: keep the old copy');
console.log(Object.keys(list.channels).length, 'channels');`,
`import hashlib, json, urllib.request

BASE = '${o}/list/'
UA = {'User-Agent': '${UA}'}

def get(name):
    with urllib.request.urlopen(urllib.request.Request(BASE + name, headers=UA), timeout=20) as res:
        return res.read()

manifest = json.loads(get('manifest.json'))
body = get(manifest['file'])
if hashlib.sha256(body).hexdigest() != manifest['sha256']:
    raise SystemExit('the list did not arrive intact: keep the old copy')
rules = json.loads(body)
assert rules['schema'] == 1
print(len(rules['channels']), 'channels', len(rules['videos']), 'videos')`);
  const reportBody = `{"user":"0123456789abcdef0123456789abcdef","video":"VIDEO_ID_11","category":"violence_horror","vote":1,"client":"my-client","version":"1.0"}`;
  const reportEx = ex3(`curl -s -X POST ${o}/api/v1/report \\
  -H 'content-type: application/json' \\
  -d '${reportBody}'
# {"ok":true}`,
`const res = await fetch('${o}/api/v1/report', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ user: installCode, video: 'VIDEO_ID_11', category: 'violence_horror', vote: 1, client: 'my-client', version: '1.0' })
});
if (res.status === 429) {
  const wait = Number(res.headers.get('retry-after'));   // seconds
  // try again after that long, not before
} else if (!res.ok) {
  console.error((await res.json()).error);
}`,
`import json, secrets, urllib.request, urllib.error

install_code = secrets.token_hex(16)   # make it once, keep it, never share it
body = json.dumps({'user': install_code, 'video': 'VIDEO_ID_11', 'category': 'violence_horror',
                   'vote': 1, 'client': 'my-client', 'version': '1.0'}).encode()
req = urllib.request.Request('${o}/api/v1/report', data=body, method='POST',
                             headers={'content-type': 'application/json', 'User-Agent': '${UA}'})
try:
    with urllib.request.urlopen(req, timeout=20) as res:
        print(json.load(res))                       # {'ok': True}
except urllib.error.HTTPError as e:
    print(e.code, e.headers.get('retry-after'), e.read().decode())`);
  const backupEx = ex3(`# id: 64 lower-case hex characters that your client derives from its restore code
# data: your own ciphertext, base64, up to 28,000 characters
curl -s -X POST ${o}/api/v1/backup -H 'content-type: application/json' \\
  -d '{"id":"<64 hex>","data":"<base64>"}'            # {"ok":true}
curl -s -X POST ${o}/api/v1/backup/get -H 'content-type: application/json' \\
  -d '{"id":"<64 hex>"}'                              # {"ok":true,"data":"<base64>","updated":1797560828421}
curl -s -X POST ${o}/api/v1/backup/delete -H 'content-type: application/json' \\
  -d '{"id":"<64 hex>"}'                              # {"ok":true}`,
`const call = (path, body) => fetch('${o}/api/v1/' + path, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
}).then((r) => r.json().then((d) => ({ status: r.status, ...d })));

await call('backup', { id, data });            // save or replace
const saved = await call('backup/get', { id }); // { status: 200, ok: true, data, updated } or { status: 404, error: 'not found' }
await call('backup/delete', { id });`,
`import json, urllib.request

def call(path, body):
    req = urllib.request.Request('${o}/api/v1/' + path, data=json.dumps(body).encode(), method='POST',
                                 headers={'content-type': 'application/json', 'User-Agent': '${UA}'})
    with urllib.request.urlopen(req, timeout=20) as res:
        return json.load(res)

call('backup', {'id': backup_id, 'data': ciphertext_b64})
print(call('backup/get', {'id': backup_id})['updated'])
call('backup/delete', {'id': backup_id})`);
  return html(c, 'API and developers', '<p class="lead">A small JSON API over HTTPS. No key and no account are needed to read the list or to send a report.</p>' +
  toc([['quick', 'Quick start'], ['rules', 'Versioning and stability'], ['conventions', 'Conventions, CORS and errors'], ['limits', 'Rate limits'], ['endpoints', 'Endpoints'], ['client', 'Writing another client'], ['host', 'Running your own copy'], ['contribute', 'Contributing'], ['safe', 'How it is kept safe']]) +
  '<h2 id="quick">Quick start</h2><dl class="kv"><dt>Base URL</dt><dd><code>' + esc(o) + '</code></dd>' +
  '<dt>The list</dt><dd><code>/list/manifest.json</code> and <code>/list/rules-v1.json</code></dd>' +
  '<dt>The API</dt><dd><code>/api/v1/...</code></dd>' +
  '<dt>Machine-readable description</dt><dd><a href="/openapi.json">/openapi.json</a> (OpenAPI 3.1)</dd>' +
  '<dt>The list as a download</dt><dd><a href="/data">Open data</a>: JSON and CSV, with the licence</dd></dl>' +
  '<p>Fetch the manifest, fetch the file it names, check the SHA-256, and use the list. Ask again no more often than every 10 minutes: the list is cached for that long, so asking sooner returns the same answer.</p>' + listEx +
  '<h2 id="rules">Versioning and stability</h2><ul>' +
  '<li><strong>Outside the v1 contract:</strong> <code>POST /api/v1/apply</code> is the endpoint behind the <a href="/apply">reviewer application form</a>. It is a form endpoint for this site, is not in the OpenAPI description, and may change without notice. The same goes for everything under <code>/admin/</code>.</li>' +
  '<li><strong>v1 is additive only.</strong> Fields and endpoints may be added. Nothing in v1 is removed or changes meaning. Ignore fields you do not know.</li>' +
  '<li><strong>The list file\'s <code>schema</code> stays 1.</strong> If you ever read another number, keep your last good copy and stop updating: that is what the TV app does.</li>' +
  '<li><strong>Deprecation:</strong> anything that is to be withdrawn is announced on this page at least 6 months before, and its responses carry a <code>Sunset</code> header with the date during that time. A breaking change gets a new path (<code>/api/v2</code>, <code>rules-v2.json</code>) beside the old one.</li>' +
  '<li>The service version and the time are in <code>/api/v1/status</code>. Health for people: <a href="/status">Service status</a>.</li></ul>' +
  '<h2 id="conventions">Conventions, CORS and errors</h2><ul>' +
  '<li><strong>Reads</strong> (<code>GET</code>, and <code>HEAD</code>) send <code>access-control-allow-origin: *</code>: any website or tool may read the list and the status.</li>' +
  '<li><strong>Writes</strong> are <code>POST</code> with <code>content-type: application/json</code>; anything else gets <code>415 {"error":"json only"}</code>. A browser request whose <code>Origin</code> is another website gets <code>403 {"error":"origin not allowed"}</code>. (The reviewer pages answer <code>403 {"error":"not from this site"}</code> in the same case.) Server-side clients send no <code>Origin</code> and are not affected. So a web page on another site can read, but cannot report on a visitor\'s behalf.</li>' +
  '<li><strong>Errors</strong> are JSON: <code>{"error":"short reason"}</code> with a 4xx or 5xx status. The reasons are listed under each endpoint. A known path with the wrong method gets <code>405</code> and an <code>Allow</code> header; an unknown path gets <code>404 {"error":"not found"}</code>.</li>' +
  '<li><strong>Times</strong> (<code>updated</code>, and so on) are Unix time in milliseconds, UTC.</li>' +
  '<li><strong>IDs:</strong> a channel ID is <code>UC</code> plus 22 characters; a video ID is 11 characters. The install code (<code>user</code>) is 32 lower-case hex characters that your client makes at random once and keeps.</li>' +
  '<li><strong>Categories:</strong> ' + CATEGORIES.map((k) => '<code>' + k + '</code>').join(', ') + '. What each means is in the <a href="/guidelines">guidelines</a>.</li>' +
  '<li><strong>User-Agent:</strong> the host this runs on refuses some default script agents (Python\'s urllib among them) with 403 before the request reaches the service. Send a browser-like <code>User-Agent</code> that names your client, as the Python examples do.</li></ul>' +
  '<h2 id="limits">Rate limits</h2><p>Limits are counted per install code and per network. A network is one IPv4 address, or one IPv6 /64. Daily windows end at midnight UTC and hourly ones on the hour. ' +
  'A refused request gets <code>429</code>, a <code>Retry-After</code> header in seconds, and <code>{"error":"slow down","retryAfter":N}</code>; it does not use up any allowance. The body also names the limit that refused, for example <code>"limit":"reports_network"</code>: the names are <code>reports_install</code>, <code>reports_network</code>, <code>word_reports_install</code>, <code>word_reports_network</code>, <code>new_subjects_network</code>, <code>new_subjects_allocation</code>, <code>new_subjects_service</code>, <code>new_word_videos_network</code>, <code>new_word_videos_service</code>, <code>write_budget_network</code>, <code>write_budget_allocation</code>, <code>write_budget_service</code>, <code>backup_saves_network</code>, <code>backup_reads_network</code>, <code>backup_deletes_network</code>, <code>backup_new_allocation</code>, <code>backup_new_service</code>, <code>disputes_network</code>, <code>disputes_service</code>, <code>write_budget_accounts</code>, <code>write_budget_accounts_network</code> and <code>write_budget_accounts_allocation</code>. The last three are not about the public API: reviewer sign-in, forgotten-password requests and applications to review share their own allowance of ' + A.all.toLocaleString('en-GB') + ' database rows a day, apart from the public write budget, and password-reset links are limited for the whole service to 60 checks and 30 uses an hour. Treat a name you do not know as "wait for <code>Retry-After</code>".</p>' +
  '<div class="scroll"><table class="data"><caption>The limits this copy of the service enforces</caption><thead><tr><th scope="col">What</th><th scope="col" class="n">Per install</th><th scope="col" class="n">Per network</th><th scope="col">Window</th></tr></thead><tbody>' +
  '<tr><th scope="row">Block reports</th><td class="n" data-limit="installDaily">' + L.installDaily + '</td><td class="n" data-limit="networkDaily">' + L.networkDaily + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Word-hidden video reports</th><td class="n" data-limit="wordInstallHourly">' + L.wordInstallHourly + '</td><td class="n" data-limit="wordNetworkHourly">' + L.wordNetworkHourly + '</td><td>hour</td></tr>' +
  '<tr><th scope="row">Channels and videos the service has not seen before</th><td class="n">' + '-' + '</td><td class="n" data-limit="newSubjectsNetworkDaily">' + L.newSubjectsNetworkDaily + ' (<span data-limit="newSubjectsWideDaily">' + L.newSubjectsWideDaily + '</span> per allocation, ' + L.newSubjectsDaily + ' for the whole service)' + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Word-hidden videos the service has not seen before</th><td class="n">' + '-' + '</td><td class="n" data-limit="newWordVideosNetworkDaily">' + L.newWordVideosNetworkDaily + ' (' + L.newWordVideosDaily + ' for the whole service)' + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Backup: save</th><td class="n">' + '-' + '</td><td class="n" data-limit="savesNetworkDaily">' + L.savesNetworkDaily + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Backup: get</th><td class="n">' + '-' + '</td><td class="n" data-limit="readsNetworkDaily">' + L.readsNetworkDaily + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Backup: delete</th><td class="n">' + '-' + '</td><td class="n" data-limit="deletesNetworkDaily">' + L.deletesNetworkDaily + '</td><td>day</td></tr>' +
  '<tr><th scope="row">New backups</th><td class="n">' + '-' + '</td><td class="n" data-limit="newNetworkDaily">' + L.newNetworkDaily + ' (' + L.newDaily + ' for the whole service)' + '</td><td>day</td></tr>' +
  '<tr><th scope="row">Appeals</th><td class="n">' + '-' + '</td><td class="n" data-limit="disputesNetworkDaily">' + L.disputesNetworkDaily + ' (' + L.disputesDaily + ' for the whole service)' + '</td><td>day</td></tr></tbody></table></div>' +
  '<p><strong>The daily write budget.</strong> Writes are counted in billed database rows: a stored report costs several rows (the row, its key, its index and the counters), so this is not a count of reports. Reports and appeals together may use <span data-budget="service">' + B.all.toLocaleString('en-GB') + '</span> rows a day. One network may use ' + part(B.all, B.net) + ' of that (<span data-budget="network">' + B.net.toLocaleString('en-GB') + '</span>) and one allocation ' + part(B.all, B.wide) + ' (<span data-budget="allocation">' + B.wide.toLocaleString('en-GB') + '</span>). An allocation is the block a provider hands one customer: an IPv6 /48 or an IPv4 /24. Backups have ' + part(B.all, K.all) + ' of that again (<span data-budget="backups">' + K.all.toLocaleString('en-GB') + '</span>), in their own database, with the same shares. Reviewer sign-in, forgotten-password requests and applications have an accounts allowance of <span data-budget="accounts">' + A.all.toLocaleString('en-GB') + '</span> rows a day (one network ' + part(A.all, A.net) + ', one allocation ' + part(A.all, A.wide) + '). When a share is spent, writes from that source answer <code>429</code> until midnight UTC. Reading the list is never limited by the budget, and neither is deleting a backup.</p>' +
  '<p><strong>Sending a report again costs nothing.</strong> A report that is already stored, sent again within a day, stores nothing, draws nothing from the budget and counts against no limit. A refused appeal (<code>404</code> or <code>409</code>) uses none of the ' + L.disputesNetworkDaily + ' a day.</p>' +
  '<p><strong>Polling.</strong> Ask for <code>/list/manifest.json</code> about every 10 minutes at most (it is cached for that long), and download the list file only when <code>version</code> has changed.</p>' +
  '<p>Every <code>429</code> carries <code>Retry-After</code>. The two "not seen before" rows limit how many new channels or videos one network, and the service as a whole, can add to the review queue in a day; reports about entries the service already knows are not counted there. The service also stops taking new backups at ' + L.maxStored.toLocaleString('en-GB') + ' stored.</p>' +
  '<p>Request bodies are capped: ' + MAX_REPORT_BYTES.toLocaleString('en-GB') + ' bytes for a report, ' + MAX_DISPUTE_BYTES.toLocaleString('en-GB') + ' bytes for an appeal, about 28,200 bytes for a backup save (<code>413 {"error":"too large"}</code>). A batch counts as the number of reports in it. A copy of the service that has not been given its secret salt refuses every write with <code>503 {"error":"not configured"}</code>.</p>' +
  '<h2 id="endpoints">Endpoints</h2>' +
  ep('GET', '/api/v1/status', '<p>Is the service up, and what does the list stand at?</p>' +
    pre('{"ok":true,"api":"v1","service":"1.0.0","time":"2026-12-18T08:16:58.149Z","source":null,\n "list":{"version":"pool-456c1c647854","channels":7,"videos":9}}', 'wrap') +
    '<p><code>source</code> is the address of this copy\'s source code, or <code>null</code> when none is published. Not cached.</p>' + statusEx) +
  ep('GET', '/list/manifest.json', '<p>The current list\'s version, file name, SHA-256, counts and build time. Cached for 10 minutes; sends an <code>ETag</code>, so <code>If-None-Match</code> gets <code>304</code>.</p>' +
    pre('{"version":"pool-456c1c647854","file":"rules-v1.json","sha256":"<64 hex>","channels":7,"videos":9,"updated":1797560828421,"changed":1797474428421,"licence":"CC BY-SA 4.0","attribution":"GuardianSupportBlock contributors"}', 'wrap')) +
  ep('GET', '/list/rules-v1.json', '<p>The list. The SHA-256 of the exact bytes equals the manifest\'s <code>sha256</code>. An entry that is no longer there has been removed, so drop it from your copy.</p>' +
    pre('{"schema":1,"version":"pool-456c1c647854",\n "channels":{"UC...":{"action":"block","categories":["violence_horror"]}},\n "videos":{"VIDEO_ID_11":{"action":"block","categories":["adult_themes"]}}}', 'wrap') +
    '<p>The same data with the licence and attribution inside the file: <code>/list/export.json</code> and <code>/list/export.csv</code>, described on <a href="/data">Open data</a>.</p>') +
  ep('POST', '/api/v1/report', '<p>A parent\'s report that a channel or video is unsuitable, or the withdrawal of one. It joins a reviewer\'s queue; it never lists anything by itself.</p>' +
    pre(reportBody.replace(/,"/g, ',\n "'), 'wrap') +
    '<ul><li>Give <code>channel</code>, <code>video</code> or both. With both, the report is about the channel and the video is its evidence.</li>' +
    '<li><code>vote</code>: <code>1</code> should be listed (needs a <code>category</code>), <code>-1</code> should not be, <code>0</code> withdraws your earlier report about the same subject and deletes it.</li>' +
    '<li><code>VIDEO_ID_11</code> in the examples stands for a real 11-character video ID.</li><li><code>client</code> (up to 32 characters) and <code>version</code> (up to 16) name your software. Optional, but please send them.</li>' +
    '<li><strong>Batch:</strong> <code>{"user","client","version","reports":[...]}</code> with 1 to 10 reports, each shaped like the single body without <code>user</code>. All are checked first: one bad report refuses the whole batch. The answer is <code>{"ok":true,"accepted":N}</code>.</li>' +
    '<li><strong>Word reports:</strong> <code>{"kind":"word","video":"...","vote":1}</code> says that a family\'s own blocked word hid this video. Only the video ID: no channel, no category, never the word. It adds the video to the review queue and counts as no vote.</li></ul>' +
    '<h4>Answers</h4><p><code>200 {"ok":true}</code>. <code>400</code> with one of: <code>bad json</code>, <code>bad user</code>, <code>bad client</code>, <code>bad batch</code>, <code>bad report</code>, <code>bad kind</code>, <code>bad word report</code>, <code>bad channel</code>, <code>bad video</code>, <code>need a channel or a video</code>, <code>bad vote</code>, <code>bad category</code>. ' +
    '<code>403 origin not allowed</code>, <code>413 too large</code>, <code>415 json only</code>, <code>429 slow down</code>.</p>' + reportEx) +
  ep('POST', '/api/v1/backup', '<p>Three calls for a client to keep an encrypted copy of its own settings: <code>/api/v1/backup</code> (save or replace), <code>/api/v1/backup/get</code> and <code>/api/v1/backup/delete</code>. ' +
    'The client encrypts before sending and never sends its restore code, so the service stores a blob it cannot read. All three are <code>POST</code>, so the id stays out of addresses and logs.</p>' +
    '<ul><li><code>id</code>: 64 lower-case hex characters, derived by the client from the restore code. Anyone who has it can read, replace or delete that backup, so derive it well.</li>' +
    '<li><code>data</code>: base64, up to 28,000 characters.</li><li>A backup that is not saved or fetched for 13 months is deleted.</li></ul>' +
    '<h4>Answers</h4><p><code>200 {"ok":true}</code>; get adds <code>data</code> and <code>updated</code>. <code>400 bad id</code>, <code>400 bad data</code>, <code>404 not found</code> (get), <code>413 too large</code>, <code>415 json only</code>, <code>429 slow down</code>, and <code>503 backups are full</code> with <code>Retry-After</code> when the service holds as many backups as it will store.</p>' + backupEx) +
  ep('POST', '/api/v1/disputes', '<p>' + (open ? '' : '<strong>Not open on this copy yet.</strong> While it is closed this path answers <code>404</code>. ') + 'An appeal against a listed entry: <code>{"type":"channel"|"video","id":"...","grounds":"up to 2,000 characters","contact":"optional, up to 200"}</code>. ' +
    'The answer carries a reference code, <code>{"ok":true,"ref":"..."}</code>. <code>GET /api/v1/disputes/status?ref=CODE</code> then gives <code>{"state":"open"|"upheld"|"dismissed"}</code> and, once it is decided, <code>reason</code> (a code), <code>reasonText</code> (the same in words) and <code>decided</code> (a time). <code>relisted: true</code> is added when an appeal was upheld and the entry has since been listed again. A code in the wrong shape gets <code>400 {"error":"bad ref"}</code>.</p>' +
    '<p>Sending an appeal can also answer <code>409 {"error":"already open"}</code> (' + L.openPerEntry + ' appeals about that entry are already waiting) or <code>409 {"error":"recently decided","reopens":"2027-01-17T10:00:00.000Z","retryAfterDays":12}</code>. After a dismissal one further appeal about the same entry is accepted; after two dismissals in 30 days this answer says when the entry reopens for appeals (<code>reopens</code>, a time) and how many days that is (<code>retryAfterDays</code>). A dismissal with the reason <code>not_an_appeal</code> does not count.</p>' +
    '<p><code>400 bad subject</code>, <code>400 bad grounds</code>, <code>400 bad contact</code>, <code>404 not listed</code>, <code>429 slow down</code>. The page for people is <a href="/appeal">Contest a listing</a>.</p>') +
  ep('GET', '/api/v1/transparency', '<p>Counts of what the reviewers did in the last 90 days: decisions by kind, by category and by reason, appeals, active reviewers and the queue. No IDs and no names. <code>decisions</code> has <code>blocked</code> (new listings), <code>notBlocked</code>, <code>removed</code>, <code>restored</code>, <code>recategorised</code> and <code>reverted</code>. <code>reasons</code> counts every reason together; <code>reasonsNotListed</code> and <code>reasonsKept</code> split them into why something is not on the list and why an appealed entry stayed. <code>oldestAppealDays</code> and <code>oldestApplicationDays</code> are whole days, or <code>null</code> when nothing is waiting. The page for people is <a href="/transparency">Transparency</a>.</p>') +
  '<h2 id="client">Writing another client</h2><p>GuardianTube is the first app to use the service, not the only possible one. A browser extension, a phone app or a home network filter can use the same list. A good client:</p><ul>' +
  '<li>downloads the manifest, then the file, checks the SHA-256, and keeps its last good copy when anything fails;</li>' +
  '<li>asks no more often than every 10 minutes (GuardianTube asks about every 15), and sends <code>If-None-Match</code>;</li>' +
  '<li>treats an entry that has gone from the file as removed;</li>' +
  '<li>lets the user choose categories, and keeps the user\'s own choices above the list;</li>' +
  '<li>makes its own random install code, never reuses another client\'s, and sends reports only after the user has clearly switched sharing on;</li>' +
  '<li>never sends titles, search words, watch history or anything about a child;</li>' +
  '<li>obeys <code>Retry-After</code>, and names itself in <code>client</code> and in its <code>User-Agent</code>;</li>' +
  '<li>credits the list as the <a href="/data">licence</a> asks.</li></ul>' +
  '<h2 id="host">Running your own copy</h2><p>The service is one Cloudflare Worker with two D1 databases, and fits a free plan. ' +
  (sourceOf(c.env) ? 'The code and a self-hosting guide are in the ' + out(sourceOf(c.env), 'repository') + '.' : 'The code and a self-hosting guide will be published with it; it is not public yet.') +
  ' The licence is AGPL-3.0-only: if you run a changed copy for other people, you offer them your changes under the same licence. A copy names its own operator, contact and source address through three settings (<code>OPERATOR</code>, <code>CONTACT</code>, <code>SOURCE_URL</code>), so that it never speaks in someone else\'s name.</p>' +
  '<h2 id="contribute">Contributing</h2><p>' + (sourceOf(c.env) ? 'Bug reports, fixes, tests, translations and wording changes are welcome in the ' + out(sourceOf(c.env), 'repository') + '. Open an issue first for anything large. Every change is reviewed before it is merged.'
    : 'There is no public repository or issue tracker yet. When the code is published, bug reports, fixes, tests, translations and wording changes will be welcome there, and every change will be reviewed before it is merged.') +
  ' Please leave out anything personal, and never include a child\'s details. The <a href="/code-of-conduct">code of conduct</a> applies everywhere the project is discussed.</p>' +
  '<p>What you can do without the code: use the API, build a client, <a href="/apply">review</a>, or <a href="/security">report a security problem</a>.</p>' +
  '<h2 id="safe">How it is kept safe</h2><ul><li>Every page sends a strict content security policy: scripts and styles only from this site, no outside images, fonts or trackers.</li>' +
  '<li>An install code is stored only as a one-way hash, and a network address only as a salted hash.</li>' +
  '<li>Reviewers sign in with a password, stored as a salted, deliberately slow hash. Sessions are stored as hashes and end after 12 hours. Sign-in attempts are rate-limited.</li>' +
  '<li>Nothing is listed without a person\'s decision, and every decision is logged.</li></ul>' +
  next([['/data', 'Open data'], ['/status', 'Service status'], ['/security', 'Report a security problem']]),
  { here: '/api-docs', head: 'For developers', desc: 'The GuardianSupportBlock API: endpoints, examples in curl, JavaScript and Python, rate limits, CORS, the versioning promise and how to write another client.' });
}

function privacy(c) {
  const env = c.env, named = clean(env.OPERATOR), reach = clean(env.CONTACT);
  return html(c, 'Privacy', '<p class="lead">What leaves your TV, what this service keeps, for how long, and what it never sees. Last updated ' + UPDATED + '.</p>' +
  '<div class="card warn"><h2>What is still missing from this notice</h2><p>' +
  (named ? 'The service is run by ' + esc(named) + ', who decides how the information below is used.' : 'The name of the operator, who is the person responsible for this information, is not published yet.') + ' ' +
  (reach ? 'For any question or request about your information, write to ' + contactHtml(env) + '.' : 'No contact address is published yet, so there is no address to send a question or a deletion request to.') +
  (named && reach ? '' : ' Those parts of this notice wait for the operator. Everything else on this page describes what the software does today.') +
  ' This notice has not had a legal review.</p></div>' +
  toc([['leaves', 'What leaves the TV'], ['check', 'The list check and the install code'], ['reports', 'Reports'], ['words', 'Word-hidden videos'], ['backups', 'Backups'], ['appeals', 'Appeals'], ['applications', 'Applying to be a reviewer'], ['reviewers', 'Reviewer accounts'], ['others', 'Other services involved'], ['choices', 'Your choices']]) +
  '<h2 id="leaves">What leaves the TV, and when</h2>' +
  '<div class="scroll"><table class="data"><caption>Everything the GuardianTube app sends to this service</caption><thead><tr><th scope="col">What</th><th scope="col">When</th><th scope="col">What is sent</th><th scope="col">Kept for</th></tr></thead><tbody>' +
  '<tr><th scope="row">List check</th><td>Always: when the app starts and about every 15 minutes while it is on, even with all sharing off</td><td>A request for the list file. No install code, nothing about your family.</td><td>Not stored by us</td></tr>' +
  '<tr><th scope="row">A report</th><td>Only with <strong>Share my blocks</strong> on, when you block or unblock</td><td>The install code, a channel ID or video ID, a category, the app name and version</td><td>365 days</td></tr>' +
  '<tr><th scope="row">A word-hidden video</th><td>Only with <strong>Share word-hidden videos</strong> on</td><td>The install code and the 11-character video ID. Never the word.</td><td>365 days</td></tr>' +
  '<tr><th scope="row">A backup</th><td>Only with backup on</td><td>Your blocks and filter settings, encrypted on the TV, and an identifier derived from your backup code</td><td>Until you delete it, or 13 months without use</td></tr></tbody></table></div>' +
  '<p>Never sent: a blocked word, a video title, a profile name, your PIN, watch history, a search, or free text. Families have no accounts, and the pages of this site set no cookies for visitors.</p>' +
  '<h2 id="check">The list check and the install code</h2><p>With every switch off, the app still asks this service for the shared list when it starts and about every 15 minutes while it is on, so that it can tell you whether an update exists. ' +
  'Like any web request, that shows the service a network address and a time, which is enough to tell when a TV is in use. We do not store it. It passes through Cloudflare, the company whose network delivers this service, which processes requests, network addresses included, in order to deliver them.</p>' +
  '<p>The install code is 32 random characters that the app makes for itself. It is not tied to a name, an account or a device serial number. It is sent only with reports. The service stores a one-way hash of it, never the code itself, so that one install cannot be counted twice and can withdraw its own reports.</p>' +
  '<h2 id="reports">Reports</h2><p>For each report we store: the one-way hash of the install code, a salted hash of the network address, the channel or video ID, the category, the app name and version, and the time. ' +
  'No names, accounts, profiles, watch history or free text. A set of channels that one family reported, held against one install hash, is still information about that family, which is why it is deleted after 365 days and is never published. ' +
  'The counters that limit how many reports one install or network can send are deleted after about 2 days. Unblocking on the TV withdraws the report, which deletes it.</p>' +
  '<h2 id="words">Videos hidden by a blocked word (optional)</h2><p>Off by default, and separate from sharing blocks. If a parent switches on <strong>Share word-hidden videos</strong>, the app sends only the 11-character ID of a video that the family\'s blocked words hid. ' +
  'That can include a video your child tried to open and was refused. It is stored with the one-way hash of the install code and a salted hash of the network address for 365 days, and it only adds the video to a reviewer\'s review queue. Never the word, the title, a profile or the channel.</p>' +
  '<h2 id="backups">Backups (optional)</h2><p>Off unless a parent turns it on, and separate from sharing. The TV encrypts the backup (blocked channels and ' +
  'videos with their names, and filter settings; never the PIN or allowed channels) before sending it. The backup code is never sent to us, ' +
  'so we cannot read the backup or recover a lost code. Anyone who has the code can restore or delete it.</p>' +
  '<p>We store the encrypted data, a one-way hash of an identifier derived from the code, and the time last saved. A salted hash of the network ' +
  'address is kept in daily limit counters for about 2 days. A backup is kept until you choose Delete backup on the TV, which removes it from ' +
  'the database, or until it has not been saved or restored for 13 months, when it is deleted. Cloudflare\'s database recovery history may hold the encrypted copy for up to 30 days after that.</p>' +
  '<h2 id="appeals">Appeals against a listing</h2><p>' + (env.PUBLIC_DISPUTES === '1'
    ? 'When you <a href="/appeal">contest a listing</a> we store the channel or video ID, the reasons you type, and a contact detail if you choose to give one (it is optional). A reviewer reads the reasons; only the owner sees the contact detail. You get a reference code to look up the outcome. A closed appeal is deleted after 365 days.'
    : 'The appeal form is not open yet, so nothing is collected through it. When it opens, it will store the channel or video ID, the reasons typed, and a contact detail only if one is given; a closed appeal will be deleted after 365 days. <a href="/appeal">What exists today</a>.') + '</p>' +
  '<h2 id="applications">Applying to moderate</h2><p>The <a href="/apply">application form</a> stores the username and display name you ask for, your reasons, and a contact detail only if you give one. No email address is asked for, and no network address is stored with the request. ' +
  'Only the owner reads applications. A request is deleted 90 days after the owner decides it, or after 60 days if it is never decided. If you are approved, the contact detail moves to your reviewer account.</p>' +
  '<h2 id="reviewers">Reviewer accounts</h2><p>For each reviewer we store a username, a display name, a password as a salted and deliberately slow hash (never the password), when the account was made and last signed in, and whether it is active or suspended. The contact detail from an approved application is kept on the account while it is active, so that the owner can reach the reviewer; only the owner sees it. It is removed 90 days after the account is paused, or sooner if the reviewer asks. The reason given for a pause is kept. ' +
  'Signing in sets two cookies: one that keeps the reviewer signed in for 12 hours, which scripts cannot read, and a marker that only tells the page to show the account menu. Sessions are stored as hashes. Failed sign-ins are counted against a salted hash of the network address for a short time, to slow guessing. Sign-in records are deleted after 90 days.</p>' +
  '<p>Every moderation decision is kept in a log with the reviewer\'s username, the entry, the action, the reason and the time. Other reviewers and the owner can read that log. This decision history is kept, with no end date, so that decisions can be checked and undone. It is not published: the <a href="/transparency">transparency page</a> shows counts only.</p>' +
  '<h2 id="others">Other services involved</h2><ul><li><strong>Cloudflare</strong> delivers this site and stores its databases. It processes every request, including network addresses, to do that.</li>' +
  '<li><strong>YouTube and Google.</strong> GuardianTube shows YouTube, so the TV talks to YouTube as the ordinary app does, under the account you sign in with and Google\'s own privacy policy. This service is not part of that and sees none of it.</li>' +
  '<li><strong>YouTube, for titles in the review queue.</strong> So that a reviewer can see what a report is about, this service can ask YouTube\'s public data service for the title of a reported channel or video. It does so only when the operator has set it up with a YouTube key. The request holds the channel or video ID and nothing about the family that reported it; the title is kept for up to 30 days.</li>' +
  '<li><strong>The app GuardianTube is built on</strong> (' + UPSTREAM + ') has features of its own that are separate from GuardianTube, some of which ask other servers about the video being played, and it checks for its own updates. They can be switched off in that app\'s settings on the TV. This service receives nothing from them.</li>' +
  '<li>These pages carry no advertising and no analytics, and load nothing from other sites.</li></ul>' +
  '<h2 id="choices">Your choices</h2><ul><li>Leave sharing off: the app works fully without it, and nothing but the list check is sent.</li>' +
  '<li>Switch sharing off at any time. Unblocking a channel withdraws and deletes its report.</li>' +
  '<li>Choose <strong>Delete backup</strong> on the TV to remove a backup at once.</li>' +
  '<li>' + (reach ? 'To ask what is held against your install, or to have it deleted, write to ' + contactHtml(env) + '. Because we hold only a hash, you will need to tell us the install code from your TV.'
    : 'To have everything from your install deleted before the year is up, you would need to write to the operator. No contact address is published yet, so that route does not exist today: we would rather say so than imply otherwise.') + '</li></ul>' +
  next([['/start', 'Set-up guide'], ['/security', 'Report a security problem'], ['/about', 'About']]),
  { here: '/privacy', desc: 'What the GuardianTube app sends to the GuardianSupportBlock service, what is stored, for how long, and what never leaves the TV.' });
}

const disputeForm = () => '<form id="dispute" class="card form-wide"><h3>Send an appeal</h3>' +
  '<label for="d-type">Is it a channel or a video?</label><select id="d-type" name="type"><option value="channel">Channel</option><option value="video">Video</option></select>' +
  '<label for="d-id">Channel or video ID</label><input id="d-id" name="id" required maxlength="24" autocomplete="off" spellcheck="false" aria-describedby="d-id-hint">' +
  '<p class="fhint" id="d-id-hint">A channel ID starts with UC and has 24 characters. A video ID is the 11 characters after "v=" in the video\'s address.</p>' +
  '<label for="d-grounds">Why the entry is wrong</label><textarea id="d-grounds" name="grounds" required maxlength="2000" rows="6" aria-describedby="d-grounds-hint"></textarea>' +
  '<p class="fhint" id="d-grounds-hint">Up to 2,000 characters. Do not include anything about a child.</p>' +
  '<label for="d-contact">How to reach you (optional)</label><input id="d-contact" name="contact" maxlength="200" autocomplete="email" aria-describedby="d-contact-hint">' +
  '<p class="fhint" id="d-contact-hint">You do not have to give one. Without it, your reference code is the only way to learn the outcome. Only the owner sees it.</p>' +
  '<button type="submit" class="primary">Send appeal</button><p id="result" role="status" tabindex="-1"></p></form>' +
  '<form id="lookup" class="card form-wide"><h3>Look up an appeal</h3><label for="l-ref">Reference code</label><input id="l-ref" name="ref" required maxlength="40" autocomplete="off" spellcheck="false">' +
  '<button type="submit">Look up</button><p id="lookup-result" role="status"></p></form>' +
  '<noscript><p class="warn">These forms need JavaScript.</p></noscript>';

function appeal(c) {
  const env = c.env, open = env.PUBLIC_DISPUTES === '1';
  return html(c, 'Contest a listing', '<p class="lead">For a creator whose channel or video is on the shared list, and for a parent who thinks an entry is wrong.</p>' +
  '<h2 id="meaning">What a listing means</h2><p>' + MEANING + '</p>' +
  '<p>A listing hides the channel or video in the GuardianTube app on TVs whose parents use the shared list and have left that category on. It does nothing on YouTube itself, and nothing on any other TV or device.</p>' +
  '<h2 id="check">Is my channel or video listed?</h2><p>The whole list is public as a file: <a href="/data">Open data</a> has the downloads. Search the file for your channel ID (it starts with UC) or your video ID. There is no look-up page yet.</p>' +
  '<h2 id="how">How to contest a listing</h2>' +
  (open ? '<p>Use the form below. You do not have to say who you are. A reviewer reads your reasons and checks the entry against the <a href="/guidelines">guidelines</a>. ' +
    'If the appeal is upheld, the entry comes off the list and TVs drop it at their next list check. We aim to answer within 14 days; it is one volunteer, so it is an aim and not a promise.</p>' +
    '<p>If an appeal is dismissed, one further appeal about the same entry may be sent. After two dismissals in 30 days, the form gives the date on which the entry reopens for appeals. A dismissal as "not an appeal" (spam, a test, or nothing to answer) does not count towards the two.</p>' + disputeForm()
    : '<p class="early"><strong>The appeal form is not open yet.</strong> It is switched off until this service names who holds the details people type into it.</p>' +
      '<p>What exists today:</p><ul>' +
      '<li>' + (clean(env.CONTACT) ? 'Write to ' + contactHtml(env) + ' with the channel or video ID and your reasons.' : 'No contact address is published yet, so today there is no working route for a creator to contest a listing. We say so plainly, because a list like this should have one.') + '</li>' +
      '<li>A reviewer who notices that an entry no longer meets the guidelines can take it off the list; the <a href="/transparency">transparency page</a> counts removals. There is no scheduled re-check of entries.</li>' +
      '<li>A parent can switch off a category, or the whole shared list, on their own TV at any time.</li></ul>' +
      '<p>When the form opens it will work like this: contact details optional, a reference code when you send, and a look-up of the outcome with that code. The aim will be an answer within 14 days. After a dismissed appeal one further appeal may be sent; after two dismissals in 30 days the entry reopens for appeals on a date the form gives.</p>') +
  '<h2 id="after">What a reviewer looks at</h2><ul><li>Whether the video, or the pattern across a channel\'s videos, meets the category\'s definition.</li>' +
  '<li>Whether a whole channel was listed where only one video should have been.</li>' +
  '<li>Whether the category is the right one. An entry in the wrong category is taken off the list; it can be listed again under the right category if it is reported and reviewed again.</li>' +
  '<li>If the appeal is dismissed, the outcome carries a reason: "Fits the category it is listed under" or "The channel as a whole fits the category".</li>' +
  '<li>Not looked at: how popular the creator is, who reported it, or how many reports there were.</li></ul>' +
  next([['/guidelines', 'Guidelines'], ['/data', 'Open data'], ['/transparency', 'Transparency']]),
  { here: '/appeal', script: open ? '/assets/dispute.js' : undefined, desc: 'What a listing on the GuardianSupportBlock shared list means, how to check whether a channel or video is listed, and how to contest it.' });
}

function data(c) {
  const o = c.origin;
  return html(c, 'The list as open data', '<p class="lead">The shared list is free for anyone to read, check and reuse.</p>' +
  '<h2 id="licence">Licence and credit</h2><p>The GuardianSupportBlock shared list is licensed under ' + out('https://creativecommons.org/licenses/by-sa/4.0/', 'Creative Commons Attribution-ShareAlike 4.0 International') + ' (CC BY-SA 4.0). ' +
  'You may copy, share and adapt it, for any purpose, as long as you give credit and share what you make from it under the same licence.</p>' +
  '<p>Credit it like this:</p>' + pre('GuardianSupportBlock shared list, CC BY-SA 4.0, ' + o + '/data', 'wrap') +
  '<h2 id="meaning">What a listing means, and does not mean</h2><p>' + MEANING + '</p>' +
  '<p>If you show the list to people, keep that sentence with it. Please do not present a listing as an accusation, and do not use the list to harass anyone. Listings change: a reviewer can take an entry off the list, and an upheld <a href="/appeal">appeal</a> removes one, so refresh your copy and drop what has gone.</p>' +
  listCard(esc(CATEGORY_NAMES[CATEGORIES[0]])) +
  '<h2 id="downloads">Downloads</h2><div class="scroll"><table class="data"><caption class="sr">Files</caption><thead><tr><th scope="col">File</th><th scope="col">What it is</th></tr></thead><tbody>' +
  '<tr><th scope="row"><a href="/list/export.json">/list/export.json</a></th><td>The list as JSON, with <code>licence</code>, <code>attribution</code> and <code>generated</code> fields inside the file.</td></tr>' +
  '<tr><th scope="row"><a href="/list/export.csv">/list/export.csv</a></th><td>The same as a spreadsheet file, with the licence in a comment at the top.</td></tr>' +
  '<tr><th scope="row"><a href="/list/rules-v1.json">/list/rules-v1.json</a></th><td>The file apps download. Check it against the SHA-256 in <a href="/list/manifest.json">/list/manifest.json</a>.</td></tr>' +
  '<tr><th scope="row"><a href="/openapi.json">/openapi.json</a></th><td>A machine-readable description of the API (OpenAPI 3.1).</td></tr></tbody></table></div>' +
  '<h2 id="fields">What is in it</h2><dl class="kv"><dt>Channel or video ID</dt><dd>YouTube\'s own public identifier. A channel ID starts with UC; a video ID has 11 characters.</dd>' +
  '<dt>Category</dt><dd>One of ' + CATEGORIES.map((k) => '<code>' + k + '</code>').join(', ') + '. Defined in the <a href="/guidelines">guidelines</a>.</dd>' +
  '<dt>Action</dt><dd>Always <code>block</code> today.</dd></dl>' +
  '<p>Not in it: titles, channel names, who reported an entry, how many reports there were, which reviewer decided, or anything about any family. Entries that were removed are simply absent.</p>' +
  '<h2 id="warranty">No warranty</h2><p>The list is made by volunteers and is small. It is offered as it is, with no promise that it is complete or right for your purpose. It is a help for parents, not a rating system.</p>' +
  next([['/api-docs', 'API and developers'], ['/guidelines', 'Guidelines'], ['/appeal', 'Contest a listing']]),
  { here: '/data', head: 'Open data', desc: 'Download the GuardianSupportBlock shared list as JSON or CSV under CC BY-SA 4.0, with the attribution line and what a listing does and does not mean.' });
}

async function statusPage(c) {
  const p = await pub();
  let built = null;
  try { built = await cachedList(c.env, c.origin, c.now, c.ctx); } catch (e) { built = null; }
  const info = (p && p.VERSION_INFO) || {};
  const m = built ? JSON.parse(built.manifest) : null;
  return html(c, 'Service status', '<p class="lead">' + (built ? '<span class="ok-dot" aria-hidden="true"></span>The service is answering, and the shared list can be built.'
    : '<span class="ok-dot bad" aria-hidden="true"></span>The service is answering, but the shared list could not be read just now. TVs keep the copy they already have.') + '</p>' +
  '<dl class="kv"><dt>Checked</dt><dd>' + esc(london(c.now)) + '</dd>' +
  (built ? '<dt>List version</dt><dd><code>' + esc(built.counts.version) + '</code></dd>' +
    '<dt>On the list</dt><dd>' + plural(built.counts.channels, 'channel', 'channels') + ' and ' + plural(built.counts.videos, 'video', 'videos') + '</dd>' +
    '<dt>List last built</dt><dd>' + esc(london(m.updated)) + '. The list is rebuilt at most every 10 minutes; its version changes only when an entry does.</dd>' : '') +
  '<dt>API</dt><dd>' + esc(info.api || 'v1') + '</dd>' +
  '<dt>Service version</dt><dd>' + (info.service ? esc(info.service) : 'Not reported by this copy') + '</dd>' +
  '<dt>TV app described here</dt><dd>' + APP_VERSION + '</dd>' +
  '<dt>Source code</dt><dd>' + (sourceOf(c.env) ? out(sourceOf(c.env), sourceOf(c.env)) : 'Not published yet') + '</dd></dl>' +
  '<p>This page reads the same data as <a href="/api-docs#endpoints"><code>GET /api/v1/status</code></a>, which is the one to use from a script. There is no history of past incidents here: the service does not record any.</p>' +
  '<p class="note">If your TV says the service is busy, it has been asked to slow down for a while and will try again by itself. Nothing is lost.</p>' +
  next([['/api-docs', 'API and developers'], ['/transparency', 'Transparency']]),
  { here: '/status', cache: 'public, max-age=60', desc: 'Whether the GuardianSupportBlock service is up, the current shared list version and size, when it was last built, and the service version.' });
}

const edge = () => (typeof caches !== 'undefined' ? caches.default : null);
// The transparency figures, cached at the edge for ten minutes (seam 1: the caller caches). null when unavailable.
async function cachedTransparency(c) {
  const p = await pub();
  if (!p || typeof p.transparency !== 'function') return null;
  const cache = edge(), key = new Request(c.origin + '/__transparency-v1');
  const hit = cache && await cache.match(key);
  if (hit) return hit.json();
  // The same ten-minute memo the API route uses, so a miss at the edge does not walk the tables again.
  const held = remembered(c.env, 'transparency', c.now);
  if (held) return held;
  let figures;
  try { figures = remember(c.env, 'transparency', c.now, await p.transparency(c.env, c.now)); } catch (e) { console.error(e && e.stack || e); return null; }
  if (cache && figures) {
    const store = new Response(JSON.stringify(figures), { headers: { 'cache-control': 'max-age=600' } });
    if (c.ctx && c.ctx.waitUntil) c.ctx.waitUntil(cache.put(key, store)); else await cache.put(key, store);
  }
  return figures;
}

async function transparencyPage(c) {
  const p = await pub(), t = await cachedTransparency(c);
  const reasons = (p && p.REASONS) || REASONS_FALLBACK;
  const N = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0; };
  const table = (caption, head, rows) => { const most = Math.max(1, ...rows.map((r) => r[1]));
    return '<div class="scroll"><table class="data"><caption>' + caption + '</caption><thead><tr><th scope="col">' + head + '</th><th scope="col" class="n">Count</th><th scope="col"><span class="sr">Share</span></th></tr></thead><tbody>' +
      rows.map(([label, v]) => '<tr><th scope="row">' + esc(label) + '</th><td class="n">' + v + '</td><td>' + bar(v, most) + '</td></tr>').join('') + '</tbody></table></div>'; };
  const notPublished = '<h2 id="not">What is not published, and why</h2><ul>' +
    '<li><strong>Reports that were turned down, by ID.</strong> Publishing them would repeat an accusation that a reviewer did not accept.</li>' +
    '<li><strong>Who reported what.</strong> The service never knows who a family is; it holds only a one-way hash of an install code, and that stays private.</li>' +
    '<li><strong>Reviewers\' names, and counts per reviewer.</strong> They are volunteers. Their names are in the internal log so that decisions can be checked; with a small team, public counts would identify them.</li>' +
    '<li><strong>The text of appeals</strong> and any contact details, which are private to the person who sent them.</li>' +
    '<li><strong>The list as a web page.</strong> The list itself is public as a file on <a href="/data">Open data</a>.</li></ul>';
  let main;
  if (!t) {
    main = '<p class="early">The figures are not available on this copy of the service at the moment. What is on the list today is on the <a href="/stats">Stats page</a>.</p>' +
      '<h2 id="will">What this page shows when they are</h2><ul><li>How many decisions the reviewers made in the last 90 days, and of which kind: listed, not listed, removed, restored.</li>' +
      '<li>Listings by category, and the reasons given when something was not listed or was removed.</li>' +
      '<li>Appeals: waiting, upheld and dismissed.</li><li>How many reviewers are active, and how long the oldest report has waited.</li></ul>' + notPublished;
  } else {
    const d = t.decisions || {}, dq = t.disputes || {}, q = t.queue || {}, days = N(t.days) || 90;
    const decided = [['Listed (new entries)', N(d.blocked)], ['Not listed', N(d.notBlocked)], ['Removed from the list', N(d.removed)], ['Restored to the list', N(d.restored)],
      ['Moved to another category', N(d.recategorised)], ['Put back as it was by the owner', N(d.reverted)]];
    const total = decided.reduce((s, r) => s + r[1], 0);
    const cats = CATEGORIES.map((k) => [CATEGORY_NAMES[k], N((t.byCategory || {})[k])]);
    const split = t.reasonsNotListed && t.reasonsKept;
    const rows = (counts) => Object.keys(counts || {}).map((k) => [reasons[k] || REASONS_FALLBACK[k] || k, N(counts[k])]);
    const why = Object.keys(reasons).map((k) => [reasons[k], N((t.reasons || {})[k])]);
    const appeals = [['Waiting', N(dq.open)], ['Upheld (entry removed)', N(dq.upheld)], ['Dismissed (entry stays)', N(dq.dismissed)]];
    const waited = (v, none) => (v === null || v === undefined ? none : plural(N(v), 'day', 'days'));
    const card = (v, label) => '<div class="card stat"><span class="stat-n">' + v + '</span><p>' + label + '</p></div>';
    main = '<div class="grid">' + card(total, 'decisions in the last ' + days + ' days') + card(N(t.moderators), N(t.moderators) === 1 ? 'active reviewer, the owner included' : 'active reviewers, the owner included') +
      card(N(q.waiting), 'reports waiting for a decision') + card(N(q.waiting) ? plural(N(q.oldestDays), 'day', 'days') : '-', 'the oldest report has waited') + '</div>' +
      (total === 0 ? '<p class="early">No decisions were made in the last ' + days + ' days. The tables below are empty for that reason, not because something is hidden.</p>' : '') +
      '<h2 id="decisions">Decisions</h2><p>Every report is decided by a person. "Not listed" means a reviewer looked and said no. "Listed" counts new entries only: an entry moved to another category is counted on its own line, and so is an entry that the owner put back as it was when undoing one account\'s decisions.</p>' + table('Decisions in the last ' + days + ' days', 'Decision', decided) +
      '<h2 id="categories">Listings by category</h2>' + table('Entries listed in the last ' + days + ' days, by category', 'Category', cats) +
      (split ? '<h2 id="reasons">Reasons for not listing</h2><p>A reviewer gives one of these reasons when a report is turned down or an entry is taken off the list.</p>' + table('Reasons for not listing, last ' + days + ' days', 'Reason', rows(t.reasonsNotListed)) +
        '<h2 id="kept">Reasons for keeping an entry listed</h2><p>Given when an appeal is dismissed and the entry stays on the list.</p>' + table('Reasons for keeping an entry, last ' + days + ' days', 'Reason', rows(t.reasonsKept))
        : '<h2 id="reasons">Reasons for saying no, or for removing</h2><p>A reviewer gives one of these reasons when a report is turned down or an entry is taken off the list.</p>' + table('Reasons given in the last ' + days + ' days', 'Reason', why)) +
      '<h2 id="appeals">Appeals</h2>' + (c.env.PUBLIC_DISPUTES === '1' ? '' : '<p>The appeal form is not open yet, so these are expected to be zero. <a href="/appeal">What exists today</a>.</p>') + table('Appeals in the last ' + days + ' days', 'State', appeals) +
      '<h2 id="waiting">How long people are waiting</h2><dl class="kv"><dt>Oldest appeal still waiting</dt><dd>' + waited(t.oldestAppealDays, 'None waiting') + '</dd><dt>Oldest reviewer application still waiting</dt><dd>' + waited(t.oldestApplicationDays, 'None waiting') + '</dd></dl><p>The aim is an answer within 14 days.</p>' +
      notPublished +
      '<p class="note">Counts only. Figures generated ' + esc(london(t.generated || c.now)) + ' and refreshed about every 10 minutes. The same figures as data: <code>GET /api/v1/transparency</code>.</p>';
  }
  return html(c, 'Transparency', '<p class="lead">What the reviewers did, in numbers. No names and no IDs.</p>' + main +
    next([['/guidelines', 'Guidelines'], ['/moderators/handbook', 'Reviewer handbook'], ['/stats', 'Stats']]),
  { here: '/transparency', cache: 'public, max-age=300', desc: 'Reviewing in numbers: decisions in the last 90 days by kind, category and reason, appeals, active reviewers and how long reports wait.' });
}

const security = (c) => html(c, 'Report a security problem', '<p class="lead">If you have found a way to break this service or the TV app, please tell us privately first.</p>' +
  '<h2 id="how">How to report</h2><p>' + (clean(c.env.CONTACT)
    ? 'Write to ' + contactHtml(c.env) + '. Say what you found, how to reproduce it, and what you think it allows. Please do not put the details in a public place until it is fixed.'
    : 'No contact address is published yet, so there is no private route today. We would rather say that than point you at an address nobody reads. ' +
      (sourceOf(c.env) ? 'If the ' + out(sourceOf(c.env), 'repository') + ' offers private vulnerability reporting, use that. ' : '') + 'This page, and <a href="/.well-known/security.txt">/.well-known/security.txt</a>, will carry the address as soon as there is one.') + '</p>' +
  '<h2 id="scope">What is in scope</h2><ul><li>This website and its API: reports, the list files, backups, appeals, reviewer sign-in and the reviewer pages.</li>' +
  '<li>The GuardianTube TV app\'s own code: the filter, the PIN, the parent menu, backup encryption.</li>' +
  '<li>Anything that would let someone list or unlist entries without being a reviewer, read another family\'s backup or reports, or take over a reviewer\'s account.</li></ul>' +
  '<h2 id="out">What is out of scope</h2><ul><li>YouTube, Google, Samsung and Cloudflare themselves: report those to them.</li>' +
  '<li>Flooding the service, or any test that slows it for other people.</li><li>Tricking or pressuring reviewers or the operator.</li>' +
  '<li>That a child can leave the app, or that the PIN is short: these are known limits, listed on the <a href="/using#limits">lock-down checklist</a>. A way round the PIN that we have not listed is in scope.</li></ul>' +
  '<h2 id="rules">While you test</h2><ul><li>Use your own install code, your own backups and your own account. Do not read, change or delete anyone else\'s data.</li>' +
  '<li>Stop as soon as you have shown the problem, and do not keep data you came across.</li>' +
  '<li>Stay inside the <a href="/api-docs#limits">rate limits</a>.</li></ul>' +
  '<h2 id="promise">What we promise</h2><ul><li>This is a volunteer project. We aim to answer within a week, and will tell you if a fix will take longer.</li>' +
  '<li>If you follow the rules above in good faith, we will not make a complaint about you or ask anyone else to.</li>' +
  '<li>We will credit you when the fix is published, if you would like that.</li>' +
  '<li>There is no bounty: nobody here is paid.</li></ul>' +
  next([['/api-docs', 'API and developers'], ['/privacy', 'Privacy']]),
  { here: '/security', desc: 'How to report a security vulnerability in GuardianTube or the GuardianSupportBlock service: scope, rules for testing, and what the project promises in return.' });

// Examples for each category: list, do not list, borderline. `band` says which age presets hide the category.
const ALL_PRESETS = 'Hidden by every age preset';
const EXAMPLES = {
  low_quality_synthetic: { band: ALL_PRESETS,
    yes: ['Mass-produced videos with incoherent or looping plots that use well-known children\'s characters to draw a young viewer in.', 'A title and thumbnail that promise a children\'s episode and deliver something else.', 'Machine-made nursery rhyme or "learning" videos with garbled words, wrong facts or disturbing glitches.'],
    no: ['A video only because it was made with AI tools, or cheaply, or by a small creator.', 'Simple, repetitive but coherent videos for toddlers. Repetition is normal at that age.', 'A video you find dull or annoying.'],
    edge: ['One odd upload from an otherwise careful channel: list the video.', 'A channel that uploads many near-identical videos a day: use the channel rule, and save three of them as evidence.'] },
  adult_themes: { band: ALL_PRESETS,
    yes: ['Sexual content, sexualised dancing or sexualised thumbnails.', 'Drug or alcohol use shown as fun or normal.', 'Self-harm, suicide or eating-disorder content, and abuse described or shown.'],
    no: ['Body, puberty or staying-safe education that is made for children.', 'A calm, made-for-children explanation of a hard subject, such as a death in the family.', 'People kissing or holding hands in a family film clip.'],
    edge: ['News or a documentary that handles one of these subjects responsibly: list the video only if a young child would be likely to be upset by it, never the whole news channel.', 'A music video: list the video, not the artist\'s channel, unless the channel rule is met.'] },
  violence_horror: { band: ALL_PRESETS,
    yes: ['Gore or realistic injury shown on screen.', 'Horror versions of children\'s characters, and jump-scare videos.', 'Realistic fights or weapon violence shown as entertainment.'],
    no: ['Cartoon slapstick with no injury detail.', 'Mild adventure peril in a clip from a children\'s film.', 'Friendly Halloween crafts and costumes; calm history made for schools.'],
    edge: ['Block-building and other games with mild, bloodless combat: not by themselves. List a video that adds horror or gore.', 'A channel that mixes ordinary videos with horror ones: list the videos.'] },
  adult_humour_language: { band: 'Hidden by the Under 9 and 9 to 12 presets; shown by 13 and over',
    yes: ['Frequent strong swearing in a video whose title, thumbnail or characters would draw a young child.', 'Sexual jokes or innuendo as the main humour.', 'Crude commentary aimed at teenagers but dressed as a cartoon or a children\'s game video.'],
    no: ['An occasional mild word in an otherwise family video.', 'Toilet humour made for children.', 'A loud or irritating presenter with nothing crude in the video.'],
    edge: ['A gaming channel where some videos swear and most do not: list the videos.', 'Bleeped swearing: list only when it is constant and the meaning is unmistakable.'] },
  dangerous_behaviour: { band: ALL_PRESETS,
    yes: ['Challenges that injure when copied: choking, fire, climbing roofs, swallowing things.', 'Pranks that frighten or hurt someone, above all a child.', 'Cruelty to animals shown as entertainment.'],
    no: ['Science experiments made for children, with the safety steps shown.', 'Ordinary sport, playground play, or skating with protective gear.', 'Cooking with an adult.'],
    edge: ['Stunts by trained people: list the video if it is presented as a dare to the viewer.', 'A prank channel that mixes harmless and frightening pranks: list the videos.'] }
};

function handbook(c) {
  const reasons = (publicModule && publicModule.REASONS) || REASONS_FALLBACK, ML = MOD_LIMITS(c.env);
  const group = (cls, title, items) => '<div class="' + cls + '"><h4>' + title + '</h4><ul>' + items.map((i) => '<li>' + i + '</li>').join('') + '</ul></div>';
  return html(c, 'Reviewer handbook', '<p class="lead">How to decide, what counts as evidence, what to do with the worst content, and how to look after yourself. Public, so that parents and creators can read the same rules reviewers follow. Last changed ' + UPDATED + '.</p>' +
  toc([['test', 'The test'], ['categories', 'Category by category'], ['channel', 'Channel or video?'], ['evidence', 'Evidence'], ['reasons', 'Reasons for saying no'], ['conflicts', 'Conflicts of interest'], ['second', 'When you are unsure'], ['illegal', 'Illegal content'], ['wellbeing', 'Looking after yourself'], ['suspension', 'Suspension and appeal']]) +
  '<h2 id="test">The test</h2><p>Ask one question: would this be unsuitable for a young child, under 9, who met it unsupervised on the family TV? If yes, and it fits a category below, list it. If you are not sure, list less: the video and not the channel, or nothing.</p>' +
  '<p>' + MEANING + ' You are describing what is on the screen, not judging a person. This work is for adults: do not apply if you are under 18.</p>' +
  '<h2 id="categories">Category by category</h2><p>Each category shows what to list, what not to list, and the borderline cases. The examples are types of video, not real channels.</p>' +
  CATEGORIES.map((k) => '<h3 id="cat-' + k + '">' + esc(CATEGORY_NAMES[k]) + ' <span class="band">' + EXAMPLES[k].band + '</span></h3><p>' + esc(DEFINITIONS[k]) + '</p>' +
    '<div class="rules">' + group('yes', 'List', EXAMPLES[k].yes) + group('no', 'Do not list', EXAMPLES[k].no) + group('edge', 'Borderline', EXAMPLES[k].edge) + '</div>').join('') +
  '<p>Never a reason in any category: disliking a creator, politics, religion, an accent or a language, how popular a channel is, how a video was made, or how many people reported it.</p>' +
  '<h2 id="channel">Channel or video?</h2><p>Listing a channel hides everything it has made and everything it will make, so it needs more than one bad video.</p><ul>' +
  '<li><strong>List the channel</strong> only when the problem is a pattern across at least three recent videos, or is the channel\'s own stated purpose (its name, its description, or what nearly every title promises).</li>' +
  '<li><strong>Otherwise list the video.</strong> One bad upload on a mixed channel is a video listing.</li>' +
  '<li>When you list a channel, save the videos you watched with the entry, so that the next person can see why.</li>' +
  '<li>The tool asks for this: listing a channel needs ' + CHANNEL_EVIDENCE + ' of its reported videos ticked as evidence, or a note of ' + CHANNEL_NOTE_MIN + ' characters or more that says in words what you saw.</li>' +
  '<li>In your first 14 days you cannot list a channel that nobody else has reported. Ask the owner to look at it.</li>' +
  '<li>There is no scheduled re-check of entries. ' + (c.env.PUBLIC_DISPUTES === '1' ? 'When a parent or creator <a href="/appeal">appeals</a>, the entry is looked at again.' : 'The public appeal form is not open yet.') + ' If you see that a listed channel has changed, take it off the list.</li></ul>' +
  '<h2 id="evidence">Evidence</h2><ul><li><strong>Counts:</strong> the video itself, at the moment that matters; for a channel, three recent videos or its stated purpose; a thumbnail or title when the problem is that it misleads.</li>' +
  '<li><strong>Does not count:</strong> the number of reports, what commenters say, the creator\'s reputation, something the creator did elsewhere, or a description of the video by someone else.</li>' +
  '<li>Reports sent from your own network do not count: the tool leaves them out of "reported" and out of the videos you can tick as evidence, so that nobody can report something at home and then approve it.</li>' +
  '<li>If you cannot view it (private, removed, blocked where you are), do not guess: say no with the reason "' + esc(reasons.cannot_view) + '".</li></ul>' +
  '<h2 id="reasons">Reasons for saying no, or for removing an entry</h2><p>When you decide not to list something, or take an entry off the list, give one of these reasons. The counts are published on the <a href="/transparency">transparency page</a>.</p><ul>' +
  ['not_unsuitable', 'wrong_category', 'cannot_view', 'duplicate', 'mistake', 'other'].map((k) => '<li><strong>' + esc(reasons[k] || REASONS_FALLBACK[k]) + '</strong>: ' + {
    not_unsuitable: 'you looked, and it does not meet any category.', wrong_category: 'it may be unsuitable, but not in the category it was reported or listed under.',
    cannot_view: 'the video or channel could not be watched.', duplicate: 'it is already listed, or already decided.', mistake: 'an entry that should not have been listed.', other: 'none of the above. The tool asks for a short note saying why.' }[k] + '</li>').join('') + '</ul>' +
  '<p>When an appeal against a listing is dismissed, give one of these two reasons, and write a note of at least 10 characters saying why the entry stays. The person who appealed sees the reason when they look up the outcome; the note stays in the log. For spam, a test, or a message with nothing to answer, use "' + esc(reasons.not_an_appeal || REASONS_FALLBACK.not_an_appeal) + '", which needs no note.</p>' +
  '<p>After a dismissal the same entry can be appealed once more. After two dismissals in 30 days it is closed to appeals until the date the form gives. A dismissal as "not an appeal" does not count, so junk cannot close the form to the person the entry really concerns.</p><ul>' +
  ['meets_category', 'channel_pattern'].map((k) => '<li><strong>' + esc(reasons[k] || REASONS_FALLBACK[k]) + '</strong>: ' + {
    meets_category: 'you looked again, and the entry meets the definition of its category.', channel_pattern: 'the appeal was about a channel, and the pattern across its videos meets the category, even if single videos do not.' }[k] + '</li>').join('') + '</ul>' +
  '<h3 id="limits">Daily limits</h3><ul><li>Any one reviewer can make ' + ML.decisionsHourly + ' decisions an hour, and take ' + ML.unlistDaily + ' entries off the list a day (moving an entry to another category counts as one).</li><li>In your first 14 days you can list up to ' + ML.newListDaily + ' entries a day; after that, ' + ML.listDaily + ' a day.</li>' +
  '<li>Entries that nobody reported, which you add yourself, are limited to ' + ML.unreportedDaily + ' a day.</li>' +
  '<li>The limits are there to contain a mistake or a stolen password, not to measure you.</li></ul>' +
  '<h2 id="conflicts">Conflicts of interest</h2><p>Skip, and leave it to someone else, when the report is about your own channel, a channel run by someone you know, a rival of either, or something you reported from your own TV. If a conflict is unavoidable because nobody else is there, tell the owner before you decide.</p>' +
  '<h2 id="second">When you are unsure</h2><ul><li>Skip it. A skip is not a decision and leaves the report for another reviewer.</li>' +
  '<li>Ask the owner for a second opinion before listing a whole channel you are unsure about.</li>' +
  '<li>The tool does not require two reviewers for any decision. The check is that every decision is logged under your name, other reviewers can see the log, and the owner reviews it and can undo anything.</li></ul>' +
  '<div class="urgent" id="illegal"><h2>Illegal content</h2><p>You may, rarely, meet something that is not just unsuitable but illegal: sexual images of children, an adult grooming a child, or a threat to someone\'s life.</p><ol>' +
  '<li><strong>Stop watching.</strong> Do not download it, do not screenshot it, and do not send the link to anyone except through the reports below. Copying such material can itself be an offence.</li>' +
  '<li><strong>Report it to YouTube</strong> with the Report option on the video or channel, and to your national hotline for illegal content online.</li>' +
  '<li><strong>In the UK</strong> that means: child sexual abuse material to the Internet Watch Foundation (' + out('https://report.iwf.org.uk/', 'report.iwf.org.uk') + '), and grooming or sexual approaches to a child to CEOP (' + out('https://www.ceop.police.uk/Safety-Centre/', 'ceop.police.uk') + ').</li>' +
  '<li><strong>If someone is in immediate danger, call 999.</strong> Outside the UK, call your local emergency number and use your country\'s reporting hotline.</li>' +
  '<li>Then list the entry so that it is hidden, and tell the owner that you made a report. Do not describe the content in the note.</li></ol></div>' +
  '<h2 id="wellbeing">Looking after yourself</h2><ul><li><strong>Skip freely.</strong> You never have to review a report you would rather not open, and you do not have to say why.</li>' +
  '<li><strong>You never have to watch to the end.</strong> Watch enough to decide, with the sound low if that helps, and stop.</li>' +
  '<li><strong>Take breaks.</strong> Short sessions are better than long ones. Stop when something stays with you.</li>' +
  '<li>Some categories are harder than others. It is fine to leave those to other reviewers.</li>' +
  '<li>You are a volunteer. You can step back for a while, or for good, at any time: tell the owner so that the queue is covered.</li>' +
  '<li>If something you saw keeps troubling you, talk to someone you trust or to your doctor. This project cannot offer counselling, and says so plainly.</li></ul>' +
  '<h2 id="suspension">Suspension and appeal</h2><ul><li>The owner can pause (suspend) a reviewer\'s account. Accounts are not deleted. The sign-in then stops working; past decisions stay in the log and may be reviewed or undone.</li>' +
  '<li>Reasons for suspension: breaking the <a href="/code-of-conduct">code of conduct</a>, repeated decisions against this handbook, sharing what is in the queue, or deciding where there was a conflict of interest that was not declared.</li>' +
  '<li>The owner tells you the reason, through the contact detail you gave when you applied. That detail is kept while the account is active and only the owner can see it; it is removed 90 days after the account is paused, or sooner if you ask. The reason for the pause is kept. If you gave none, there is no way to tell you, which is a known gap.</li>' +
  '<li>To appeal, reply to the owner by the same route and say what you think was misunderstood. ' + (clean(c.env.CONTACT) ? 'You can also write to ' + contactHtml(c.env) + '. ' : 'There is no published contact address yet. ') + 'The owner decides, and says why.</li></ul>' +
  next([['/guidelines', 'Guidelines'], ['/code-of-conduct', 'Code of conduct'], ['/apply', 'Become a reviewer']]),
  { here: '/moderators/handbook', desc: 'The GuardianSupportBlock reviewer handbook: examples for every category, the channel rule, evidence, illegal content, wellbeing, and suspension.' });
}

const conduct = (c) => html(c, 'Code of conduct', '<p class="lead">For everyone who takes part: reviewers, contributors, and anyone who writes to the project.</p>' +
  '<h2 id="first">Children\'s safety comes first</h2><ul><li>Decisions and discussions are about what a young child would see or hear, not about personal taste.</li>' +
  '<li>Never include a child\'s name, picture or details anywhere: not in a report, an appeal, an issue or a message.</li></ul>' +
  '<h2 id="people">How we treat people</h2><ul><li>Be kind, patient and constructive, and assume good faith.</li>' +
  '<li>A label describes a video or a channel\'s videos. It is never a statement about what a creator is like. Do not name and shame, and do not encourage anyone to contact a creator about a listing.</li>' +
  '<li>No harassment, insults, threats or personal attacks, in any place where the project is discussed.</li>' +
  '<li>No discrimination: a creator\'s or a person\'s race, religion, nationality, sex, sexuality, disability, age or politics is never a reason for anything here.</li></ul>' +
  '<h2 id="reviewers">For reviewers as well</h2><ul><li>Follow the <a href="/guidelines">guidelines</a> and the <a href="/moderators/handbook">handbook</a>, and say no when in doubt.</li>' +
  '<li>What you see in the queue is private. Do not share it or talk about it outside the reviewer pages.</li>' +
  '<li>Declare a conflict of interest and skip the report.</li><li>Keep your sign-in to yourself.</li></ul>' +
  '<h2 id="contributors">For contributors as well</h2><ul><li>Report security problems <a href="/security">privately</a>, not in public.</li>' +
  '<li>Do not add tracking, advertising or anything that sends more from a family\'s TV than the <a href="/privacy">privacy page</a> says.</li></ul>' +
  '<h2 id="enforce">When this is broken</h2><p>The owner may remove content, undo decisions, and pause (suspend) a reviewer\'s account. Accounts are paused, not deleted, so that the record of past decisions stays whole. The <a href="/moderators/handbook#suspension">handbook</a> says how suspension and appeal work. ' +
  (clean(c.env.CONTACT) ? 'To raise a concern about someone\'s conduct, write to ' + contactHtml(c.env) + '.' : 'No contact address is published yet, so there is no route today for raising a concern about conduct from outside the reviewer team.') + '</p>' +
  next([['/moderators/handbook', 'Reviewer handbook'], ['/about', 'About']]),
  { here: '/code-of-conduct', desc: 'The GuardianTube and GuardianSupportBlock code of conduct for reviewers, contributors and everyone who takes part.' });

const NOINDEX = 'A page for reviewers of the GuardianSupportBlock shared list.';
const moderatePage = (c) => html(c, 'Reviewing', MODERATE_MAIN, { script: '/assets/moderate.js', cache: 'no-store', kind: 'mod', here: '/moderate', frames: true, noindex: true, desc: NOINDEX });
const applyPage = (c) => html(c, 'Become a reviewer', APPLY_MAIN, { script: '/assets/accounts.js', kind: 'mod', here: '/apply',
  desc: 'Apply to become a volunteer reviewer of the GuardianSupportBlock shared list: what a reviewer does, the code of conduct and the request form.' });
const resetPage = (c) => html(c, 'Set your password', RESET_MAIN, { script: '/assets/accounts.js', kind: 'mod', cache: 'no-store', here: '/reset', noindex: true, desc: NOINDEX });
const accountPage = (c) => html(c, 'My account', ACCOUNT_MAIN, { script: '/assets/accounts.js', kind: 'mod', cache: 'no-store', here: '/moderate/account', noindex: true, desc: NOINDEX });
const moderatorsPage = (c) => html(c, 'Reviewers', MODERATORS_MAIN, { script: '/assets/accounts.js', kind: 'mod', cache: 'no-store', here: '/moderate/moderators', noindex: true, desc: NOINDEX });

// Full pages for a wrong address and for a fault (seam 3). The worker serves them to browsers; scripts get JSON.
const HELP = '<ul><li><a href="/">Home</a></li><li><a href="/start">Set-up guide</a></li><li><a href="/how-it-works">How it works</a></li><li><a href="/faq">Questions and answers</a></li><li><a href="/api-docs">For developers</a></li></ul>';
export const notFoundPage = (env) => html({ env: env || {}, origin: '' }, 'Page not found',
  '<p class="lead">There is no page at this address. It may have moved, or the link may be mistyped.</p><p>Try one of these:</p>' + HELP,
  { cache: 'no-store', status: 404, noindex: true, desc: 'There is no page at this address.' });
export const errorPage = (env) => html({ env: env || {}, origin: '' }, 'Something went wrong',
  '<p class="lead">The service hit a fault while making this page. It is not something you did.</p><p>Please try again in a minute. Your TV is not affected: it keeps the list it already has. The <a href="/status">status page</a> shows whether the service is answering.</p>' + HELP,
  { cache: 'no-store', status: 500, noindex: true, desc: 'The service hit a fault while making this page.' });

const confirmed = async (env) => (await env.DB.prepare(
  "SELECT type, id, category, evidence, ts FROM labels WHERE state = 'published' ORDER BY ts DESC, id").all()).results;
const evidenceOf = (t) => { try { const v = JSON.parse(t || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const date = (ts) => new Date(ts).toISOString().slice(0, 10);

async function browse(c) {
  const env = c.env, rows = await confirmed(env);
  const body = rows.map((r) => '<tr><td>' + esc(r.type) + '</td><td><code>' + esc(r.id) + '</code></td><td>' + esc(CATEGORY_NAMES[r.category] || r.category) + '</td><td>' +
    evidenceOf(r.evidence).map((v) => '<code>' + esc(v) + '</code>').join(' ') + '</td><td>' + esc(date(r.ts)) + '</td><td>' +
    (env.PUBLIC_DISPUTES === '1' ? '<a href="/appeal?type=' + encodeURIComponent(r.type) + '&amp;id=' + encodeURIComponent(r.id) + '">Appeal</a>' : '') + '</td></tr>').join('');
  return html(c, 'Browse the list', '<p class="lead">' + plural(rows.length, 'entry', 'entries') + ' on the shared list. <a href="/v1/dumps/labels.json">Download as JSON</a>.</p><p>' + MEANING + '</p>' +
    '<div class="scroll"><table class="data"><caption class="sr">Entries on the shared list</caption><thead><tr><th scope="col">Type</th><th scope="col">ID</th><th scope="col">Category</th><th scope="col">Evidence videos</th><th scope="col">Reviewed</th><th scope="col"><span class="sr">Appeal</span></th></tr></thead>' +
    '<tbody>' + body + '</tbody></table></div>', { here: '/browse', desc: 'Every entry on the GuardianSupportBlock shared list, with its category and the date it was reviewed.' });
}

// Confirmed labels and tombstones (ID and date only). Never reports, hashes, rejections or reasons.
async function dump(env, now) {
  const labels = (await confirmed(env)).map((r) => ({ type: r.type, id: r.id, category: r.category, evidence: evidenceOf(r.evidence), reviewed: date(r.ts) }));
  const removed = (await env.DB.prepare("SELECT type, id, removed_ts FROM labels WHERE state <> 'published' AND removed_ts IS NOT NULL ORDER BY removed_ts DESC").all())
    .results.map((r) => ({ type: r.type, id: r.id, removed: date(r.removed_ts) }));
  return json({ schema: 1, generated: now, licence: 'CC BY-SA 4.0', attribution: 'GuardianSupportBlock contributors', labels, removed },
    200, { 'cache-control': 'public, max-age=600', ...CORS });
}

export async function page(env, path, now, origin, ctx) {
  if (path === '/assets/style.css') return text(STYLE + MODERATE_STYLE + ACCOUNTS_STYLE, 'text/css', 'no-cache');
  if (path.startsWith('/assets/tv-') && SHOTS[path.slice(8)]) {
    const [type, b64] = SHOTS[path.slice(8)];
    return new Response(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)), { headers: { 'content-type': type, 'cache-control': 'public, max-age=86400', ...SECURE } });
  }
  if (path === '/assets/site.js') return text(SITE_JS, 'text/javascript');
  if (path === '/assets/accounts.js') return text(ACCOUNTS_JS, 'text/javascript', 'no-cache');
  if (path === '/assets/dispute.js') return text(DISPUTE_JS, 'text/javascript');
  if (path === '/assets/moderate.js') return text(MODERATE_JS, 'text/javascript', 'no-cache');
  // The footer of every page names the service version, when the Service core's module reports one.
  const p = await pub();
  serviceVersion = (p && p.VERSION_INFO && clean(p.VERSION_INFO.service)) || '';
  const c = { env, origin, now, ctx };
  if (path === '/') return home(c);
  if (path === '/start') return start(c);
  if (path === '/install') return install(c);
  if (path === '/using') return using(c);
  if (path === '/how-it-works') return howItWorks(c);
  if (path === '/parents') return parents(c);
  if (path === '/faq') return faq(c);
  if (path === '/about') return about(c);
  if (path === '/guidelines') return guidelines(c);
  if (path === '/appeal') return appeal(c);
  // The old address of the appeal form, kept working where the form is open.
  if (path === '/dispute' && env.PUBLIC_DISPUTES === '1') return appeal(c);
  if (path === '/transparency') return transparencyPage(c);
  if (path === '/stats') return stats(c);
  if (path === '/data') return data(c);
  if (path === '/privacy') return privacy(c);
  if (path === '/security') return security(c);
  if (path === '/status') return statusPage(c);
  if (path === '/api-docs') return apiDocs(c);
  if (path === '/moderators/handbook') return handbook(c);
  if (path === '/code-of-conduct') return conduct(c);
  if (path === '/moderate') return moderatePage(c);
  if (path === '/apply') return applyPage(c);
  if (path === '/reset') return resetPage(c);
  if (path === '/moderate/account') return accountPage(c);
  if (path === '/moderate/moderators') return moderatorsPage(c);
  if (env.PUBLIC_BROWSE === '1') {
    if (path === '/browse') return browse(c);
    if (path === '/v1/dumps/labels.json') return dump(env, now);
  }
  return null;
}

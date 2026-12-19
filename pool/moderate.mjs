// SPDX-License-Identifier: AGPL-3.0-only
// The reviewer page: its markup, styles and browser script. The script is plain text here: no backticks or
// dollar-braces inside it, and only textContent, never HTML.
// Wording: the two decisions are "Block" (goes on the shared list, TVs hide it) and "Don't block" (the report is
// dismissed, it stays viewable); "Skip" decides nothing. The API values stay approve / reject / clear.
import { CATEGORIES, CATEGORY_NAMES } from './common.mjs';
import { MAX_LINKS } from './links.mjs';
import { PAGE_SIZES, CHANNEL_EVIDENCE, CHANNEL_NOTE_MIN } from './admin.mjs';
import { REASONS, REASONS_FOR, NOTE_MIN } from './public.mjs';

// Our own line icons, 24 x 24, drawn with a stroke. One path each.
const ICONS = {
  ban: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M5.7 5.7l12.6 12.6',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
  eyeoff: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M4 4l16 16',
  play: 'M5 4v16l14-8z',
  video: 'M3 5h18v14H3z M10 9v6l5-3z',
  channel: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M4.5 20a7.5 7.5 0 0 1 15 0z',
  word: 'M2.5 17L7 6l4.5 11 M4 13h6 M14.5 17v-5a2.5 2.5 0 0 1 5 0v5 M14.5 14.5h5 M3 21L21 3',
  external: 'M14 4h6v6 M20 4l-9 9 M18 14v5H5V6h5',
  skip: 'M5 5l8 7-8 7z M17 5v14',
  undo: 'M8 6L3 11l5 5 M3 11h11a5 5 0 0 1 0 10h-3',
  key: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M12 11v5 M12 8v.01',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.6 M20 4v5h-5',
  close: 'M6 6l12 12 M18 6L6 18',
  plus: 'M12 5v14 M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M16.5 16.5L21 21',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  check: 'M4 12.5l5 5L20 6.5',
  people: 'M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M3 20v-1a5 5 0 0 1 10 0v1 M16 5.5a3 3 0 0 1 0 5.5 M18 14a5 5 0 0 1 3 5v1',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z M5 17a3 3 0 0 1 3-3h11',
  dismiss: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M9 9l6 6 M15 9l-6 6',
  sort: 'M8 4v16 M4 16l4 4 4-4 M16 20V4 M12 8l4-4 4 4'
};
const svg = (name) => '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' + ICONS[name] + '"/></svg>';

const viewButton = (view, name) => '<button type="button" role="tab" data-view="' + view + '"><span>' + name + '</span><span class="count"></span></button>';
const kindButton = (kind, name) => '<button type="button" role="tab" data-kind="' + kind + '"><span>' + name + '</span><span class="count"></span></button>';

export const MODERATE_MAIN =
  '<noscript><p class="card warn">The reviewer page needs JavaScript.</p></noscript>' +
  '<section id="signin-card" class="card login" hidden><h2>Reviewer sign-in</h2>' +
  '<p id="login-note">For the approved volunteers who review reports. Use your username and password.</p>' +
  '<form id="login"><label>Username <input id="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" required></label>' +
  '<label>Password <input id="password" type="password" autocomplete="current-password" required></label>' +
  '<button type="submit" class="primary wide">Sign in</button></form>' +
  '<p id="status" role="status"></p>' +
  '<details id="forgot-box"><summary>Forgot your password?</summary>' +
  '<form id="forgot"><p class="note">Enter your username. The owner will see your request and send you a one-time link. There is no email.</p>' +
  '<label>Username <input id="forgot-name" type="text" autocomplete="username" autocapitalize="none" maxlength="40" required></label>' +
  '<button type="submit" class="wide">Ask for a reset link</button><p id="forgot-status" role="status"></p></form></details>' +
  '<details id="token-box"><summary>Service owner sign-in</summary>' +
  '<form id="token-login"><label>Token <input id="token" type="password" autocomplete="off" required></label>' +
  '<button type="submit" class="wide">Sign in with token</button></form></details>' +
  '<p class="note apply-note">Not a reviewer yet? <a href="/apply">Apply to help</a>.</p></section>' +
  '<div id="app" hidden>' +
  '<p id="alerts" class="card warn" role="status" hidden></p>' +
  '<details id="chalerts" class="card chalerts" hidden><summary></summary><ul></ul></details>' +
  '<section id="welcome" class="card welcome" aria-labelledby="welcome-title" hidden><h2 id="welcome-title">Welcome</h2>' +
  '<p>Before your first decision, read the <a href="/moderators/handbook" target="_blank" rel="noopener">reviewer handbook</a>: what to block, what to leave alone, and what to do with illegal material. ' +
  'You can always find it again under Handbook. Look after yourself: you can stop at any time, and skipping is always fine.</p>' +
  '<button type="button" id="welcome-ok" class="primary">Got it</button></section>' +
  '<div class="toolbar"><form class="search" id="searchform" role="search">' + svg('search') +
  '<input id="q" type="search" maxlength="80" placeholder="Search title, channel or ID" aria-label="Search by title, channel name or ID" autocomplete="off"></form>' +
  '<div class="tool-btns"><a class="btnlink" id="handbook" href="/moderators/handbook" target="_blank" rel="noopener">' + svg('book') + '<span>Handbook</span></a><details class="keybox"><summary>' + svg('key') + '<span>Key</span></summary><div class="legend" aria-label="Icon key"><span class="k-video">' + svg('video') + 'Video</span><span class="k-channel">' + svg('channel') + 'Channel</span><span class="k-word">' + svg('word') + 'Contains blocked word</span></div></details><button type="button" id="add">' + svg('plus') + '<span>Add links</span></button>' +
    '<button type="button" id="reload" aria-label="Refresh">' + svg('refresh') + '<span class="hide-s">Refresh</span></button></div></div>' +
  '<div class="views" role="tablist" aria-label="Lists">' + viewButton('pending', 'To review') + viewButton('listed', 'Blocked') +
  viewButton('rejected', 'Not blocked') + viewButton('disputes', 'Disputes') + viewButton('history', 'History') + '</div>' +
  '<div class="subbar"><div class="kinds" role="tablist" aria-label="Filter the queue" id="kinds">' + kindButton('all', 'All') + kindButton('channel', 'Channels') +
  kindButton('video', 'Videos') + kindButton('word', 'Hidden by word') + '</div>' +
  '' +
  '<p id="summary" class="summary" role="status"></p>' +
  '<label class="psize">Per page <select id="psize" aria-label="Items per page">' + PAGE_SIZES.map((n) => '<option value="' + n + '">' + n + '</option>').join('') + '</select></label></div>' +
  '<div class="histfilters" id="histfilters" hidden><label>Show <select id="hgroup"><option value="decisions">Decisions</option><option value="accounts">Account changes</option><option value="signins">Sign-ins</option><option value="skips">Skips</option></select></label><label>Reviewer <select id="hactor"><option value="">Everyone</option></select></label>' +
  '<label>Action <select id="haction"><option value="">All decisions and changes</option></select></label><p id="hid" class="note" hidden></p></div>' +
  '<div id="failures" class="card warn" role="alert" hidden></div>' +
  '<div class="colhead" id="colhead"><button type="button" id="bulk" class="soft sortbtn">' + svg('dismiss') + '<span>Don\'t block all on this page</span></button><button type="button" id="sortadded" class="soft sortbtn" aria-label="Sort by date added">' + svg('sort') + '<span id="sorttext">Added: newest first</span></button></div>' +
  '<div id="items" class="queue"></div>' +
  '<nav class="pager" id="pager" aria-label="Pages"><button type="button" id="prev">' + svg('prev') + '<span>Previous</span></button>' +
  '<span id="where" role="status"></span><button type="button" id="next"><span>Next</span>' + svg('next') + '</button></nav>' +
  '<div id="toast" class="toast" hidden><span id="toast-text" role="status"></span><button type="button" id="undo">' + svg('undo') + '<span>Undo</span></button>' +
  '<button type="button" id="toast-close" aria-label="Close message">' + svg('close') + '</button></div>' +
  '<dialog id="sheet" aria-labelledby="sheet-title"></dialog></div>';

export const MODERATE_STYLE = String.raw`
body.mod { padding-bottom: 7rem; }
.mod .ico { width: 1.1rem; height: 1.1rem; flex: none; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.mod button, .mod select, .mod input:not([type=checkbox]), .mod textarea { font: inherit; font-size: .95rem; }
.mod button:not(.nav-open) { display: inline-flex; align-items: center; justify-content: center; gap: .4rem; min-height: 2.75rem; margin: 0; padding: 0 1rem; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--ink); font-weight: 600; cursor: pointer; white-space: nowrap; }
.mod button:hover:not(:disabled) { background: var(--raised); }
.mod button:disabled { opacity: .45; cursor: default; }
.mod button.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.mod button.primary:hover:not(:disabled) { background: var(--accent); filter: brightness(1.1); }
.mod button.block { background: var(--block-solid); border-color: var(--block-solid); color: #fff; }
.mod button.block:hover:not(:disabled) { background: var(--block-solid); filter: brightness(.9); }
.mod button.keep { color: var(--keep); border-color: color-mix(in srgb, var(--keep) 55%, var(--line)); }
.mod button.soft { background: none; color: var(--muted); }
.mod button.wide { width: 100%; }
.mod input:not([type=checkbox]), .mod select, .mod textarea { min-height: 2.75rem; width: 100%; padding: 0 .75rem; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--ink); }
.mod textarea { padding: .6rem .75rem; min-height: 8rem; }
.mod [aria-invalid="true"] { border-color: var(--block); outline: 2px solid var(--block); }

.mod .login { max-width: 24rem; margin: 2.5rem auto; padding: 1.4rem; box-shadow: var(--shadow); }
.mod .login h2 { margin: 0 0 .4rem; font-size: 1.25rem; }
.mod .login details { margin-top: 1rem; border-top: 1px solid var(--line); padding-top: .6rem; }
.mod .login summary { cursor: pointer; color: var(--muted); font-size: .92rem; padding: .3rem 0; }
.mod #status { margin: .8rem 0 0; min-height: 1.2rem; color: var(--block); }
.mod #status:empty { display: none; }

.mod .views, .mod .kinds { display: flex; flex-wrap: wrap; gap: .25rem; }
.mod .views { border-bottom: 1px solid var(--line); margin-bottom: .5rem; }
.mod .views button { min-height: 2.3rem; }
.mod .views button { border: 0; border-bottom: 3px solid transparent; border-radius: 0; background: none; color: var(--muted); padding: 0 .8rem; }
.mod .views button[aria-selected="true"] { color: var(--accent); border-bottom-color: var(--accent); }
.mod .kinds { padding: .2rem; border-radius: 12px; background: var(--raised); }
.mod .kinds button { min-height: 2.4rem; border: 0; border-radius: 9px; background: none; color: var(--muted); padding: 0 .75rem; }
.mod .kinds button[aria-selected="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 4px #0003; }
.mod .count { min-width: 1.4rem; padding: 0 .4rem; border-radius: 1rem; background: var(--raised); color: var(--ink); font-size: .75rem; line-height: 1.4rem; text-align: center; font-variant-numeric: tabular-nums; }
.mod .kinds .count { background: var(--bg); }
.mod .count:empty { display: none; }
/* the toolbar sits above the tabs, apart from them: search on the left, buttons on the right */
.mod .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem 1rem; margin: .2rem 0 1rem; padding: .55rem; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
.mod .search { position: relative; flex: 1 1 16rem; max-width: 30rem; margin: 0; }
.mod .search .ico { position: absolute; left: .75rem; top: 50%; translate: 0 -50%; color: var(--muted); pointer-events: none; }
.mod .search input { margin: 0; padding-left: 2.3rem; min-height: 2.5rem; }
.mod .tool-btns { display: flex; gap: .4rem; margin-left: auto; }
.mod .tool-btns button { min-height: 2.5rem; }
.mod .subbar { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem 1rem; margin: 0 0 .3rem; }
.mod .subbar .summary { margin: 0 0 0 auto; }
.mod .summary { margin: .4rem 0 .1rem; color: var(--muted); font-size: .92rem; }
.mod .summary button { min-height: 2rem; padding: 0 .5rem; margin-left: .3rem; border: 0; background: none; color: var(--accent); text-decoration: underline; }
.mod .kinds button { min-height: 2rem; }

.mod .queue { display: grid; }
.mod .item { position: relative; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.mod .item:focus-visible { outline: 3px solid var(--accent); outline-offset: 1px; }
.mod .item.open { border-color: var(--accent); }
.mod .rowline { display: grid; grid-template-columns: 1.7rem 2.7rem minmax(0, 1fr) 8.4rem 14.5rem 2.6rem max-content; align-items: center; gap: .4rem; min-height: 2.3rem; padding: .1rem .5rem; }
.mod .rowline.plain { grid-template-columns: 1.7rem 2.7rem minmax(0, 1fr) auto 8.4rem auto; }
.mod .added { text-align: right; font-size: .82rem; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.mod .colhead { display: flex; justify-content: flex-end; margin: .2rem 0; }
.mod .colhead[hidden] { display: none; }
.mod .sortbtn { min-height: 1.85rem; padding: 0 .6rem; font-size: .82rem; }
.mod .kind-ico { display: grid; place-items: center; width: 1.6rem; height: 1.6rem; border-radius: 8px; background: color-mix(in srgb, var(--k) 14%, var(--surface)); color: var(--k); border: 1px solid color-mix(in srgb, var(--k) 35%, var(--line)); }
.mod .kind-ico.k-video, .mod .legend .k-video { --k: #c0392b; }
.mod .kind-ico.k-channel, .mod .legend .k-channel { --k: #6b3fc4; }
@media (prefers-color-scheme: dark) { .mod .kind-ico.k-video, .mod .legend .k-video { --k: #ff8a7a; } .mod .kind-ico.k-channel, .mod .legend .k-channel { --k: #c3a6ff; } }
.mod .keybox { position: relative; }
.mod .keybox summary { list-style: none; display: inline-flex; align-items: center; gap: .4rem; min-height: 2.5rem; padding: 0 .8rem; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--ink); font-size: .95rem; font-weight: 600; cursor: pointer; }
.mod .keybox summary::-webkit-details-marker { display: none; }
.mod .keybox[open] summary { background: var(--raised); }
.mod .keybox .legend { position: absolute; right: 0; top: calc(100% + .35rem); z-index: 15; display: grid; gap: .45rem; width: max-content; max-width: 80vw; padding: .7rem .9rem; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); box-shadow: var(--shadow); font-size: .85rem; color: var(--ink); }
.mod .legend { color: var(--muted); }
.mod .legend > span { display: inline-flex; align-items: center; gap: .3rem; }
.mod .legend .ico { width: 1rem; height: 1rem; }
.mod .legend .k-video, .mod .legend .k-channel { color: var(--k); }
.mod .legend .k-word { color: var(--warn); }
.mod .kind-ico .ico { width: 1.05rem; height: 1.05rem; }
.mod .ttl-btn { display: flex; width: 100%; align-items: baseline; gap: .5rem; min-width: 0; min-height: 1.85rem; padding: 0 .2rem; justify-content: flex-start; border: 0; background: none; color: var(--ink); font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
.mod .ttl-btn:hover { color: var(--accent); }
.mod .ttl-btn { align-items: center; }
.mod .ttl { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .93rem; }
.mod .rowline select { min-height: 1.85rem; padding: 0 .4rem; font-size: .85rem; border-radius: 8px; }
.mod .num { display: inline-flex; align-items: center; gap: .25rem; font-size: .82rem; color: var(--muted); font-variant-numeric: tabular-nums; }
.mod .num .ico { width: .95rem; height: .95rem; }
.mod .badge { flex: none; display: inline-flex; align-items: center; gap: .2rem; padding: .05rem .4rem; border-radius: 999px; background: color-mix(in srgb, var(--warn) 14%, var(--surface)); color: var(--warn); border: 1px solid color-mix(in srgb, var(--warn) 40%, var(--line)); font-size: .75rem; font-weight: 700; }
.mod .watch.none { visibility: hidden; }
.mod .badge.none { visibility: hidden; }
.mod .badge { justify-self: start; }
.mod .badge .ico { width: 1rem; height: 1rem; }
.mod .rowline .actions { display: flex; gap: .3rem; margin: 0; max-width: none; }
.mod .rowline .actions button, .mod .rowline .watch { min-height: 2rem; padding: 0 .5rem; gap: .3rem; font-size: .82rem; font-weight: 600; border-radius: 8px; }
.mod .rowline .actions .ibtn { width: 2.5rem; padding: 0; }
.mod .rowline .actions .ibtn .ico { width: 1.15rem; height: 1.15rem; }
.mod .rowline .actions .pass, .mod .rowline .actions .watch { color: var(--muted); }
.mod .rowline .actions .ico, .mod .rowline .watch .ico { width: 1rem; height: 1rem; }
.mod .rowline .actions button, .mod .rowline .watch, .mod .rowline select { min-height: 2.5rem; }
.mod .detail { padding: .9rem 1rem 1rem; border-top: 1px solid var(--line); background: color-mix(in srgb, var(--raised) 45%, var(--surface)); border-radius: 0 0 10px 10px; }
.mod .dgrid { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(15rem, 1fr); gap: 1.2rem; align-items: start; }
.mod .dgrid .dleft { min-width: 0; }
.mod .dl { display: grid; grid-template-columns: 7.5rem minmax(0, 1fr); gap: .45rem .8rem; margin: 0; font-size: .9rem; }
.mod .dl dt { margin: 0; color: var(--muted); font-weight: 600; }
.mod .dl dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.mod .dl dd.id { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .85rem; }
.mod .dl dd.chips { display: flex; flex-wrap: wrap; gap: .3rem; }
.mod .detail[hidden] { display: none; }
.mod .facts { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .5rem; margin: .5rem 0 0; font-size: .85rem; color: var(--muted); }
.mod .chip { display: inline-flex; align-items: center; gap: .3rem; padding: .05rem .55rem; border-radius: 999px; background: var(--raised); color: var(--ink); font-size: .8rem; font-weight: 600; }
.mod .chip { max-width: 100%; white-space: normal; text-align: left; overflow-wrap: anywhere; }
.mod .chip.t-block { color: var(--block); }
.mod .chip.t-keep { color: var(--keep); }
.mod .note { margin: .3rem 0 0; font-size: .88rem; color: var(--muted); }
.mod .item > .note { padding: 0 .7rem .5rem 3rem; margin: 0; }
.mod .item > .facts { padding: 0 .7rem .5rem 3rem; margin: 0; }
.mod .looks { display: flex; flex-wrap: wrap; gap: .4rem; margin: 0 0 .6rem; }
.mod .looks a, .mod .looks button { min-height: 2rem; padding: 0 .7rem; font-size: .85rem; border-radius: 8px; }
.mod .looks a { display: inline-flex; align-items: center; gap: .4rem; border: 1px solid var(--line); color: var(--accent); font-weight: 600; text-decoration: none; }
.mod .looks a:hover { background: var(--raised); }
.mod .player:empty { display: none; }
.mod .player { margin: 0; width: 100%; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden; background: #000; }
.mod .player iframe { width: 100%; height: 100%; border: 0; display: block; }
.mod .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.mod .rowline { min-height: 3.6rem; padding: .45rem .7rem; }
.mod .queue { gap: .6rem; }
.mod .ttl { font-size: 1.02rem; }
.mod .psize { margin-left: auto; display: inline-flex; align-items: center; gap: .4rem; font-size: .85rem; color: var(--muted); }
.mod .psize select { width: auto; min-height: 2.1rem; padding: 0 .4rem; }
.mod .empty { padding: 2.5rem 1rem; text-align: center; color: var(--muted); }
.mod .empty .ico { width: 2.4rem; height: 2.4rem; color: var(--keep); }
.mod .log { display: grid; grid-template-columns: 11rem 8.5rem 8rem minmax(0, 1fr); gap: .2rem .8rem; padding: .7rem 1rem; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); font-size: .9rem; }
.mod .log .when { color: var(--muted); font-variant-numeric: tabular-nums; }
.mod .log .who { font-weight: 600; overflow-wrap: anywhere; }
.mod .histfilters { display: flex; flex-wrap: wrap; gap: .5rem 1rem; margin: .4rem 0; }
.mod .histfilters label { display: inline-flex; align-items: center; gap: .4rem; font-size: .88rem; color: var(--muted); }
.mod .histfilters select { width: auto; min-width: 11rem; min-height: 2.3rem; }
.mod .login label { display: block; margin: .5rem 0; font-size: .92rem; }
.mod .login .note { color: var(--muted); font-size: .88rem; }
.mod .login form + details, .mod .login #status + details { margin-top: .8rem; }

.mod .pager { display: flex; align-items: center; justify-content: center; gap: 1rem; margin: 1.5rem 0 0; }
.mod .pager[hidden] { display: none; }
.mod #where { min-width: 8.5rem; text-align: center; color: var(--muted); font-variant-numeric: tabular-nums; }
.mod .toast { position: fixed; left: 50%; bottom: 1rem; translate: -50% 0; z-index: 5; display: flex; align-items: center; gap: .5rem; max-width: calc(100vw - 1.5rem); padding: .5rem .6rem .5rem 1rem; border-radius: 14px; background: var(--ink); color: var(--bg); box-shadow: var(--shadow); }
.mod .toast[hidden] { display: none; }
.mod .toast button { min-height: 2.4rem; background: none; border: 1px solid #fff5; color: inherit; }
.mod dialog { width: min(40rem, calc(100vw - 1.5rem)); max-height: 90vh; padding: 1.2rem; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); color: var(--ink); }
.mod dialog::backdrop { background: #0009; }
.mod dialog h2 { margin: 0 0 .6rem; font-size: 1.2rem; }
.mod .rows { display: grid; gap: .5rem; margin: .8rem 0; }
.mod .row { display: grid; grid-template-columns: auto minmax(0, 1fr) 12rem; gap: .5rem .7rem; align-items: center; padding: .6rem; border: 1px solid var(--line); border-radius: 12px; }
.mod .row input[type=checkbox] { width: 1.3rem; height: 1.3rem; accent-color: var(--accent); }
.mod .row .what { min-width: 0; overflow-wrap: anywhere; }
.mod .buttons { display: flex; flex-wrap: wrap; gap: .5rem; justify-content: flex-end; margin-top: .8rem; }
@media (max-width: 40rem) {
  .mod .log { grid-template-columns: 1fr; }
  .mod .row { grid-template-columns: auto minmax(0, 1fr); }
  .mod .row select { grid-column: 1 / -1; }
  .mod .hide-s { display: none; }
  .mod .pager { gap: .5rem; }
  .mod #where { min-width: 0; }
  .mod .search { max-width: none; }
  .mod .tool-btns { margin-left: 0; width: 100%; }
  .mod .tool-btns button, .mod .tool-btns .keybox { flex: 1; padding: 0 .5rem; min-width: 0; }
  .mod .tool-btns .keybox summary { justify-content: center; }
  .mod .subbar .summary { margin-left: 0; }
  .mod .rowline { grid-template-columns: 1.6rem 3.3rem minmax(0, 1fr); row-gap: .25rem; padding: .35rem .4rem; }
  .mod .rowline.plain { grid-template-columns: 1.6rem 3.3rem minmax(0, 1fr); }
  .mod .rowline .ttl-btn { grid-column: 3; }
  .mod .rowline .added { grid-column: 1 / -1; text-align: left; }
  .mod .rowline.plain .added, .mod .rowline.plain .chip { grid-column: 3; justify-self: start; }
  .mod .rowline select { grid-column: 1 / 3; width: 100%; padding: 0 .3rem; font-size: .8rem; text-overflow: ellipsis; }
  .mod .rowline .num { display: none; }
  .mod .rowline .actions { grid-column: 3; display: flex; justify-content: flex-end; gap: .25rem; }
  .mod .rowline .actions .ibtn { width: 2.3rem; }
  .mod .keybox .legend { right: auto; left: 0; }
  .mod .tool-btns { flex-wrap: wrap; }
  .mod .tool-btns > button, .mod .tool-btns > .keybox, .mod .tool-btns > a { flex: 1 1 6.5rem; min-width: 6rem; }
  .mod .tool-btns > #reload { flex: 0 0 3rem; min-width: 0; }
  .mod .keybox summary, .mod .btnlink { justify-content: center; white-space: nowrap; }
  .mod .keybox summary { padding: 0 .6rem; }
  .mod .subbar { gap: .3rem .6rem; }
  .mod .kinds button { padding: 0 .55rem; }
  .mod .rowline.plain .actions button { flex: 1 1 0; }
  .mod .dgrid { grid-template-columns: minmax(0, 1fr); gap: .8rem; }
  .mod .dl { grid-template-columns: 6.5rem minmax(0, 1fr); }
  .mod .item > .note, .mod .item > .facts { padding-left: .8rem; }
  .mod .views button { padding: 0 .55rem; font-size: .88rem; }
}
/* round 1b: handbook link, welcome, reasons, evidence, labelled buttons, phone widths */
.mod .btnlink { display: inline-flex; align-items: center; gap: .4rem; min-height: 2.5rem; padding: 0 .8rem; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--ink); font-size: .95rem; font-weight: 600; text-decoration: none; }
.mod .btnlink:hover { background: var(--raised); }
.mod .welcome { max-width: 40rem; margin: .5rem 0 1rem; border-color: var(--accent); }
.mod .welcome h2 { margin: 0 0 .4rem; font-size: 1.1rem; }
.mod .views .count.alert, .mod .count.alert { background: var(--accent); color: var(--on-accent); }
.mod .btn-text { display: inline; }
.mod .rowline .actions { gap: .5rem; }
.mod .rowline .actions button, .mod .rowline .watch, .mod .rowline select { min-height: 2.75rem; }
.mod .rowline .actions .ibtn { width: auto; padding: 0 .75rem; }
.mod .colhead { gap: .5rem; flex-wrap: wrap; }
.mod .reasonbox { margin: 0 0 .8rem; padding: .7rem .8rem; border: 1px solid var(--accent); border-radius: 12px; background: var(--surface); }
.mod .reasonbox p { margin: 0 0 .4rem; }
.mod .reasonbox label { display: block; margin: .4rem 0; font-size: .88rem; color: var(--muted); }
.mod .reasonbox textarea { min-height: 4rem; padding: .5rem .7rem; }
.mod .reasonbox .buttons { margin-top: .5rem; }
.mod .watched { margin: .6rem 0 0; padding: .6rem .7rem; border: 1px solid var(--line); border-radius: 12px; }
.mod .watched legend { padding: 0 .3rem; font-size: .88rem; font-weight: 600; }
.mod .watched label { display: flex; align-items: flex-start; gap: .5rem; margin: .3rem 0; font-size: .88rem; overflow-wrap: anywhere; }
.mod .watched input[type=checkbox], .mod .tick { width: 1.2rem; height: 1.2rem; min-height: 0; accent-color: var(--accent); flex: none; }
.mod .whynote { display: block; margin: .6rem 0 0; font-size: .88rem; color: var(--muted); }
.mod .whynote textarea { min-height: 3.5rem; padding: .5rem .7rem; margin-top: .2rem; }
.mod .row .whyline { grid-column: 2 / -1; }
.mod .row .whyline input { min-height: 2.4rem; }
.mod .log .what { min-width: 0; overflow-wrap: anywhere; }
.mod .log .what .note { margin: .15rem 0 0; }
.mod .log .what button { min-height: 2.2rem; margin-top: .3rem; }
.mod .dleft .more { margin: .6rem 0 0; }
.mod .dleft .more button { min-height: 2.2rem; }
.mod .hint-line { margin: .4rem 0 0; }
.mod .chalerts summary { cursor: pointer; font-weight: 650; min-height: 2.75rem; display: flex; align-items: center; }
.mod .chalerts ul { margin: .3rem 0 0; padding-left: 1.2rem; }
.mod .chalerts li { margin: .2rem 0; overflow-wrap: anywhere; }
.mod .chalerts button { min-height: 2.5rem; font-family: ui-monospace, monospace; font-size: .85rem; }
@media (min-width: 40.01rem) and (max-width: 80rem) {
  .mod .rowline:not(.plain) { grid-template-columns: 1.7rem 2.7rem minmax(0, 1fr) 11.5rem 2.6rem max-content; }
  .mod .rowline:not(.plain) .added { display: none; }
}
@media (min-width: 40.01rem) and (max-width: 64rem) {
  .mod .toolbar .search { flex: 1 1 100%; }
  .mod .tool-btns { margin-left: 0; flex-wrap: wrap; }
  .mod .views, .mod .kinds { flex-wrap: wrap; }
  .mod .rowline:not(.plain) { grid-template-columns: 1.7rem 2.7rem minmax(0, 1fr) 2.6rem; row-gap: .3rem; }
  .mod .rowline:not(.plain) select { grid-column: 1 / 4; width: 100%; }
  .mod .rowline:not(.plain) .actions { grid-column: 1 / -1; justify-content: flex-end; flex-wrap: wrap; }
  .mod .rowline .ttl-btn { min-width: 0; }
}
@media (max-width: 40rem) {
  .mod .toast { left: .75rem; right: .75rem; translate: 0; max-width: none; }
  .mod .rowline select { grid-column: 1 / -1; width: 100%; min-height: 2.75rem; font-size: .95rem; }
  .mod .rowline .actions { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(2, 1fr); gap: .5rem; }
  .mod .rowline.plain .actions { grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr)); }
  .mod .row .whyline { grid-column: 1 / -1; }
}
`;

const SCRIPT = String.raw`
  var PAGE = 20, SIZES = [10, 20, 50, 100], BLOCK = 'Block', KEEP = "Don't block", NS = 'http://www.w3.org/2000/svg';
  var VIEWS = { pending: 'To review', listed: 'Blocked', rejected: 'Not blocked', disputes: 'Disputes', history: 'History' };
  var SOURCES = { listed: '/admin/labels', rejected: '/admin/rejected', disputes: '/admin/disputes', history: '/admin/log' };
  var hactor = '', haction = '', hgroup = 'decisions', hid = '', me = {}, waiting = {}, view = 'pending', kind = 'all', pendingAll, sort = 'priority', page = 0, q = '', data = {}, total = 0, counts = {}, skipped = new Set(), picks = {}, undoBody = null, generation = 0, asked = 0;
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, text, parent, cls) {
    var e = document.createElement(tag);
    if (text !== null && text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function icon(name, parent) {
    var s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('class', 'ico'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    p.setAttribute('d', ICONS[name]); s.appendChild(p);
    if (parent) parent.appendChild(s);
    return s;
  }
  function button(parent, text, ico, onClick, cls) {
    var b = el('button', null, parent, cls);
    b.type = 'button';
    if (ico) icon(ico, b);
    el('span', text, b);
    b.addEventListener('click', onClick);
    return b;
  }
  // An icon-only button: a clear icon, a name for screen readers and a tooltip.
  function ibtn(parent, label, ico, onClick, cls) {
    var b = el('button', null, parent, 'ibtn ' + (cls || ''));
    b.type = 'button'; b.title = label; b.setAttribute('aria-label', label);
    icon(ico, b);
    el('span', label, b, 'btn-text');
    b.addEventListener('click', onClick);
    return b;
  }
  var ownReports = 0;
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
  function name(category) { return NAMES[category] || 'No category yet'; }
  function key(item) { return item.n !== undefined ? 'n:' + item.n : item.type + ':' + item.id; }
  function title(item) { return item.title || (item.type === 'video' ? 'Video ' : 'Channel ') + item.id; }
  var LONDON = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function stamp(ts) {
    if (!ts) return '';
    var m = {};
    LONDON.formatToParts(new Date(ts)).forEach(function (p) { m[p.type] = p.value; });
    return m.day + ' ' + m.month + ' ' + m.year + ', ' + m.hour + ':' + m.minute;
  }
  function addedCell(line, ts) {
    var c = el('span', stamp(ts), line, 'added');
    if (ts) c.title = 'Added ' + new Date(ts).toISOString();
    return c;
  }
  function when(ts) { return ts ? new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; }
  function channelUrl(id) { return 'https://www.youtube.com/channel/' + encodeURIComponent(id); }
  function videoUrl(id) { return 'https://www.youtube.com/watch?v=' + encodeURIComponent(id); }
  // Only what the reviewer chose: the reporters' categories are a hint, never a default.
  function categoryOf(item) { return picks[key(item)] || ''; }
  function topCategory(item) {
    var best = '', n = 0, c = item.categories || {};
    Object.keys(c).forEach(function (k) { if (c[k] > n) { best = k; n = c[k]; } });
    return best ? { id: best, n: n } : null;
  }
  function reasonName(code) { return REASONS[code] || code || ''; }
  function clock(seconds) {
    var parts = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(Date.now() + (seconds || 3600) * 1000))
      .forEach(function (p) { parts[p.type] = p.value; });
    return parts.hour + ':' + parts.minute;
  }
  // What to tell the reviewer when the service says no: the limit, someone else's earlier decision, or its own words.
  function explain(e) {
    var d = e.data || {}, c = e.code;
    if (e.status === 429) {
      var what = String(d.error || '').replace(/^limit reached: /, '');
      return 'You have reached today’s limit for ' + (what || 'decisions') + '. Try again at ' + clock(d.retryAfter) + '.';
    }
    if (e.status === 409 && d.error === 'already decided') return 'Already decided by ' + (d.by || 'someone else') + '. Reloading.';
    if (c === 'dispute_upheld') return 'A dispute about this entry was upheld. Only the owner can list it again for 90 days.';
    if (c === 'expect_required') return 'This entry has changed since you loaded it. The list has been refreshed: look again and decide again.';
    if (c === 'bad_evidence') return 'Some of the ticked videos were not reported for this channel. Untick them, or write a note of at least ' + CHANNEL_NOTE_MIN + ' characters.';
    if (c === 'needs_owner') return 'New reviewers cannot list a channel that nobody else has reported during their first 14 days. Ask the owner.';
    if (c === 'evidence_required') return 'To block a whole channel, tick ' + (d.evidence || CHANNEL_EVIDENCE) + ' reported videos you watched, or write a note of at least ' + (d.note || CHANNEL_NOTE_MIN) + ' characters saying why.';
    if (c === 'bad_note') return 'The note has to say why in words.';
    if (c === 'note_required') return /appeal/.test(String(d.error || '')) ? 'Keeping an entry blocked after an appeal needs a note of at least ' + NOTE_MIN + ' characters.' : 'The reason “Other” needs a note of at least ' + NOTE_MIN + ' characters.';
    if (c === 'bad_reason') return 'Choose one of the reasons offered for this action.';
    return e.message;
  }
  // The toast for a failed decision; refreshes the list when the entry has moved on.
  function failed(e, prefix) {
    if (e.message === 'signed out') return;
    var plain = e.status === 429 || e.status === 409 || !!e.code;
    toast((plain ? '' : (prefix || 'Not saved: ')) + explain(e), false);
    if (e.status === 409 || e.code === 'expect_required') return load(true);
  }
  function options(select, first) {
    el('option', first, select).value = '';
    IDS.forEach(function (k) { el('option', NAMES[k], select).value = k; });
  }

  // ---- talking to the service (the session cookie goes along by itself; x-gsb marks it as our own page) ----
  function api(path, body) {
    var init = { method: body === undefined ? 'GET' : 'POST', headers: { 'x-gsb': '1' } };
    if (body !== undefined) { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(body); }
    return fetch(path, init).then(function (r) {
      if (r.status === 401) { showLogin('Please sign in again.'); throw new Error('signed out'); }
      return r.json().then(function (out) {
        if (!r.ok) { var err = new Error(out.error || 'error ' + r.status); err.status = r.status; err.data = out; err.code = out.code; throw err; }
        return out;
      }, function () { throw new Error('error ' + r.status); });
    });
  }

  // ---- sign in and out ----
  function showLogin(message) {
    $('app').hidden = true; $('signin-card').hidden = false;
    $('status').textContent = message || '';
  }
  function showApp() {
    $('signin-card').hidden = true; $('app').hidden = false; $('status').textContent = '';
    welcome();
    session();
    load();
  }
  // Who is signed in and what is waiting for them (counts on the Disputes tab and on the header's Reviewers entry).
  function session() {
    fetch('/admin/session', { headers: { 'x-gsb': '1' } }).then(function (r) { return r.json(); }).then(function (s) {
      me = s || {}; waiting = me.waiting || {};
      var al = $('alerts');
      al.hidden = !(me.role === 'owner' && me.alerts > 0);
      if (!al.hidden) { al.textContent = plural(me.alerts, 'reviewer') + ' reached a limit in the last 7 days: see '; button(al, 'History', null, function () { openHistory('', 'accounts'); }, 'soft'); al.appendChild(document.createTextNode('.')); }
      var ca = $('chalerts'), found = me.role === 'owner' && me.channelAlerts && me.channelAlerts.count > 0 ? me.channelAlerts : null;
      ca.hidden = !found;
      if (found) {
        var ul = ca.querySelector('ul');
        ca.querySelector('summary').textContent = plural(found.count, 'channel') + ' listed by reviewers this week';
        ul.textContent = '';
        (found.items || []).forEach(function (x) {
          var li = el('li', null, ul);
          button(li, x.id, null, function () { openHistory(x.id); }, 'soft').setAttribute('aria-label', 'History of channel ' + x.id);
          el('span', ' ' + (NAMES[x.category] || x.category || '') + ', by ' + (x.by || 'a reviewer'), li);
        });
      }
      render(); badges();
      setTimeout(badges, 1000);
    }, function () { });
  }
  function badges() {
    var a = document.querySelector('a[href="/moderate/moderators"]');
    if (!a || me.role !== 'owner') return;
    var n = (waiting.applications || 0) + (waiting.resetRequests || 0), b = a.querySelector('.count.alert');
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = el('span', null, a, 'count alert'); b.setAttribute('role', 'img'); }
    b.textContent = String(n);
    b.setAttribute('aria-label', plural(waiting.applications || 0, 'application') + ' and ' + plural(waiting.resetRequests || 0, 'reset request') + ' waiting');
  }
  // A one-time welcome for a first sign-in; dismissal is remembered in this browser only.
  function welcome() {
    var seen = false;
    try { seen = localStorage.getItem('gsb-welcome') === '1'; } catch (e) { }
    $('welcome').hidden = seen;
  }
  function start() {
    fetch('/admin/session', { headers: { 'x-gsb': '1' } }).then(function (r) { return r.json(); }).then(function (s) {
      if (s.signedIn) { showApp(); return; }
      $('signin-card').hidden = false;
      if (!s.tokenSignIn) $('token-box').hidden = true;
      $('username').focus();
    }, function () { $('signin-card').hidden = false; $('status').textContent = 'Could not reach the service.'; });
  }
  function signIn(body, field) {
    var go = $('status');
    go.textContent = 'Checking...';
    fetch('/admin/login', { method: 'POST', headers: { 'x-gsb': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (out) {
        field.value = '';
        if (r.ok) { showApp(); return; }
        if (r.status === 503 && (out.code === 'not_configured' || /not configured|not set up/i.test(out.error || ''))) { go.textContent = 'The service is not fully set up yet.'; return; }
        if (r.status >= 500 && body.password !== undefined) { go.textContent = 'Password sign-in is not available right now. Try again later.'; return; }
        if (r.status === 403 && out.code === 'paused') { go.textContent = out.reason ? 'This account is paused. Reason: ' + out.reason + '.' : 'This account is paused. Contact the owner.'; return; }
        go.textContent = r.status === 429 ? 'Too many tries. Wait 15 minutes and try again.' : r.status === 401 ? 'That username or password was not right. Try again.' : out.error || 'Could not sign in.';
        field.focus();
      });
    }, function () { go.textContent = 'Could not reach the service.'; });
  }

  // ---- loading ----
  function load(quiet) {
    var mine = ++generation;
    if (!quiet) { $('summary').textContent = 'Loading...'; }
    var qs = q ? '&q=' + encodeURIComponent(q) : '';
    var path = view === 'pending' ? '/admin/pending?kind=' + kind + '&sort=' + sort + '&limit=' + PAGE + '&offset=' + page * PAGE + qs
      : view === 'history' ? SOURCES.history + '?limit=' + PAGE + '&offset=' + page * PAGE + '&group=' + hgroup + (hid ? '&id=' + encodeURIComponent(hid) : '') + (hactor ? '&actor=' + encodeURIComponent(hactor) : '') + (haction ? '&action=' + encodeURIComponent(haction) : '')
      : SOURCES[view] + (q && (view === 'listed' || view === 'rejected') ? '?q=' + encodeURIComponent(q) : '');
    return api(path).then(function (out) {
      if (mine !== generation) return;
      data[view] = out.items;
      ownReports = view === 'pending' ? Number(out.ownReports) || 0 : 0;
      if (view === 'pending') {
        total = out.total; counts = out.counts; pendingAll = out.counts.all;
        var last = Math.max(0, Math.ceil(total / PAGE) - 1);
        if (page > last) { page = last; return load(true); }
      } else if (view === 'history') {
        total = out.total; counts = {};
        fill($('hactor'), out.actors, hactor, 'Everyone', function (a) { return a === 'moderator' ? 'reviewer (before accounts)' : a; });
        fill($('haction'), out.actions, haction, 'All decisions and changes', function (a) { return ACTIONS[a] || a; });
        var lastH = Math.max(0, Math.ceil(total / PAGE) - 1);
        if (page > lastH) { page = lastH; return load(true); }
      } else {
        counts = tally(out.items); total = out.items.filter(kindOf).length;
        var end = Math.max(0, Math.ceil(total / PAGE) - 1);
        if (page > end) page = end;
      }
      render();
    }).catch(function (e) { if (e.message !== 'signed out') $('summary').textContent = 'Could not load: ' + e.message; });
  }
  // The kind filter for the lists the browser holds whole (Blocked, Not blocked, Disputes); the queue is filtered by the service.
  function kindOf(x) { return view === 'history' || kind === 'all' || (kind === 'word' ? !!x.wordHits : x.type === kind); }
  function held() {
    var all = data[view] || [];
    if (view === 'listed' || view === 'rejected') {
      all = all.slice().sort(function (a, b) { return sort === 'oldest' ? (a.added || 0) - (b.added || 0) : (b.added || 0) - (a.added || 0); });
    }
    return all;
  }
  function tally(items) {
    return { all: items.length, channel: items.filter(function (x) { return x.type === 'channel'; }).length,
      video: items.filter(function (x) { return x.type === 'video'; }).length, word: items.filter(function (x) { return !!x.wordHits; }).length };
  }
  function pageItems() {
    if (view === 'history') return data.history || [];
    if (view === 'pending') return (data.pending || []).filter(function (x) { return !skipped.has(key(x)); });
    return held().filter(kindOf).slice(page * PAGE, page * PAGE + PAGE);
  }

  // ---- decisions ----
  function toast(message, canUndo) {
    $('toast-text').textContent = message;
    $('undo').hidden = !canUndo;
    $('toast').hidden = false;
  }
  // What the page was looking at: the label's time, so two reviewers cannot silently overwrite each other (null: no label yet).
  function expectOf(item) {
    if (item.labelTs !== undefined) return item.labelTs;
    if (view === 'listed' || view === 'rejected') return item.ts === undefined ? null : item.ts;
    return undefined;
  }
  function decide(item, body, message) {
    var seen = expectOf(item);
    if (seen !== undefined) body.expect = seen;
    return api('/admin/decide', body).then(function (out) {
      undoBody = out.audit ? { type: item.type, id: item.id, decision: 'restore', audit: out.audit } : null;
      toast(message + ': ' + title(item), !!out.audit);
      if (view === 'pending') { data.pending = data.pending.filter(function (x) { return key(x) !== key(item); }); render(); }
      return load(true);
    }).catch(function (e) { return failed(e); });
  }
  function subject(item, decision, extra) {
    var body = { type: item.type, id: item.id, decision: decision };
    Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
    return body;
  }
  // A small inline form in the open row: choose why (required, from the codes the service accepts for this action),
  // add a note (needed for "Other"), and for a change of category choose the new one. opt.set names the list in REASONS_FOR.
  function reasonPanel(item, r, opt) {
    if (openRow !== r) expand(r);
    var old = r.detail.querySelector('.reasonbox');
    if (old) old.remove();
    var box = el('div', null, null, 'reasonbox');
    r.detail.insertBefore(box, r.detail.firstChild);
    el('p', opt.title, box, 'note');
    var cat = null;
    if (opt.categories) { cat = el('select', null, el('label', 'New category', box)); options(cat, 'Choose a category'); cat.setAttribute('aria-label', 'New category'); }
    var pick = el('select', null, el('label', 'Why?', box)), n = el('textarea', null, el('label', opt.needNote ? 'Note (needed: ' + NOTE_MIN + ' to 300 characters, unless the reason is “Not an appeal”. The person who appealed does not see it)' : 'Note (300 characters at most; at least ' + NOTE_MIN + ' if the reason is Other)', box));
    REASONS_FOR[opt.set].forEach(function (k) { el('option', REASONS[k], pick).value = k; });
    pick.value = opt.reason; pick.setAttribute('aria-label', 'Reason');
    n.maxLength = 300; n.setAttribute('aria-label', 'Note');
    var msg = el('p', null, box, 'note'); msg.setAttribute('role', 'alert');
    var row = el('div', null, box, 'buttons');
    button(row, 'Cancel', null, function () { box.remove(); });
    var go = button(row, opt.label, opt.icon, function () {
      var note = n.value.trim();
      msg.textContent = '';
      if (cat && (!cat.value || cat.value === opt.current)) { msg.textContent = 'Choose a different category.'; cat.focus(); return; }
      if (pick.value === 'other' && note.length < NOTE_MIN) { msg.textContent = 'The reason “Other” needs a note of at least ' + NOTE_MIN + ' characters.'; n.setAttribute('aria-invalid', 'true'); n.focus(); return; }
      if (opt.needNote && pick.value !== 'not_an_appeal' && note.length < NOTE_MIN) { msg.textContent = 'Write a note of at least ' + NOTE_MIN + ' characters saying why it stays blocked.'; n.setAttribute('aria-invalid', 'true'); n.focus(); return; }
      n.removeAttribute('aria-invalid');
      go.disabled = true;
      var extra = { reason: pick.value };
      if (note) extra.note = note;
      if (cat) extra.category = cat.value;
      Object.keys(opt.extra || {}).forEach(function (k) { extra[k] = opt.extra[k]; });
      opt.run(extra).then(function () { go.disabled = false; });
    }, opt.cls);
    pick.focus();
    return box;
  }
  // Which of the reported videos the reviewer says they watched (the channel's evidence), and why a whole channel is blocked.
  function blockItem(item, select, r) {
    var c = categoryOf(item);
    if (!c) { select.setAttribute('aria-invalid', 'true'); select.focus(); toast('Choose a category first.', false); return; }
    var extra = { category: c };
    if (item.type === 'channel') {
      var seen = r.ticks.filter(function (t) { return t.checked; }).map(function (t) { return t.value; }), why = r.why.value.trim();
      if (!seen.length && why.length < NOTE_MIN) {
        if (openRow !== r) expand(r);
        r.why.setAttribute('aria-invalid', 'true'); r.why.focus();
        toast('Tick a reported video you watched, or write a note of at least ' + NOTE_MIN + ' characters saying why you are blocking the whole channel.', false);
        return;
      }
      extra.evidence = seen;
      if (why) extra.note = why;
    }
    decide(item, subject(item, 'approve', extra), 'Blocked');
  }
  function skipItem(item) {
    // Recorded in History (who skipped what); a failure here must not stop the reviewer, except the limit.
    api('/admin/skip', { type: item.type, id: item.id }).catch(function (e) {
      if (e.status === 429) { skipped.delete(key(item)); render(); toast(explain(e), false); }
    });
    skipped.add(key(item));
    render();
    var shown = pageItems().length;
    toast('Skipped. It stays in the queue.', false);
    if (!shown && total > (page + 1) * PAGE) { page++; load(); }
  }

  // ---- one row (a dense line; the details open under it on a click, one at a time) ----
  var openRow = null;
  function closeRow() {
    if (!openRow) return;
    openRow.art.classList.remove('open'); openRow.detail.hidden = true; openRow.player.textContent = '';
    var rb = openRow.detail.querySelector('.reasonbox');
    if (rb) rb.remove();
    openRow.toggle.setAttribute('aria-expanded', 'false');
    openRow = null;
  }
  function expand(r) {
    if (openRow === r) { closeRow(); return; }
    closeRow();
    r.art.classList.add('open'); r.detail.hidden = false; r.toggle.setAttribute('aria-expanded', 'true');
    openRow = r;
  }
  function looks(parent, item, player) {
    var row = el('div', null, null, 'looks'), open = null;
    parent.insertBefore(row, player);
    function watch(id, label) {
      var b = button(row, label, 'play', function () {
        if (open === id) { player.textContent = ''; open = null; b.querySelector('span').textContent = label; return; }
        player.textContent = '';
        var f = document.createElement('iframe');
        f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id);
        f.title = 'Video ' + id;
        f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        f.setAttribute('allow', 'fullscreen');
        f.setAttribute('allowfullscreen', '');
        f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
        player.appendChild(f);
        open = id;
        b.querySelector('span').textContent = 'Close player';
      });
      b.setAttribute('data-watch', id);
      return b;
    }
    function link(href, label) {
      var a = el('a', null, row);
      a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      icon('external', a); el('span', label, a);
    }
    if (item.type === 'video') { watch(item.id, 'Watch'); link(videoUrl(item.id), 'Open on YouTube'); }
    else {
      link(channelUrl(item.id), 'Open channel');
      (item.evidence || []).slice(0, 3).forEach(function (v, i) { watch(v, 'Watch reported video ' + (i + 1)); });
    }
    return row;
  }
  // The shared top of a row: kind icon and a title button that opens the details.
  function rowTop(parent, item, plain) {
    var art = el('article', null, parent, 'item'), line = el('div', null, art, 'rowline' + (plain ? ' plain' : ''));
    var isVideo = item.type === 'video', kindIco = el('span', null, line, 'kind-ico k-' + (isVideo ? 'video' : 'channel'));
    kindIco.title = isVideo ? 'Video' : 'Channel'; kindIco.setAttribute('role', 'img'); kindIco.setAttribute('aria-label', kindIco.title);
    icon(isVideo ? 'video' : 'channel', kindIco);
    {
      // Its own fixed column, so the icons line up down the page. The word itself is never known here.
      var badge = el('span', null, line, 'badge' + (item.wordHits ? '' : ' none'));
      if (item.wordHits) {
        badge.title = 'Contains blocked word'; badge.setAttribute('role', 'img'); badge.setAttribute('aria-label', badge.title);
        icon('word', badge); el('span', String(item.wordHits), badge);
      }
    }
    var toggle = el('button', null, line, 'ttl-btn'), full = title(item) + ' (' + (item.type === 'video' ? 'video ' : 'channel ') + item.id + ')';
    toggle.type = 'button'; toggle.title = full;
    toggle.setAttribute('aria-expanded', 'false');
    el('span', title(item), toggle, 'ttl');
    var detail = el('div', null, art, 'detail'), grid = el('div', null, detail, 'dgrid');
    var left = el('div', null, grid, 'dleft'), right = el('dl', null, grid, 'dl'), player = el('div', null, left, 'player');
    detail.hidden = true;
    var r = { art: art, line: line, toggle: toggle, detail: detail, player: player, left: left, dl: right };
    toggle.addEventListener('click', function () { expand(r); });
    return r;
  }
  function fact(dl, label, value, cls) {
    el('dt', label, dl);
    return el('dd', value, dl, cls);
  }
  // A link in the open row to History for this one entry ("who decided this, and why").
  function historyLink(r, item) {
    var more = el('div', null, r.left, 'more');
    button(more, 'History for this entry', 'search', function () { openHistory(item.id); }, 'soft');
  }
  function card(parent, item) {
    var r = rowTop(parent, item, false), art = r.art, line = r.line;
    art.setAttribute('aria-label', title(item));
    if (item.previously === 'rejected') el('span', 'Previously not blocked', r.toggle, 'chip t-keep');
    addedCell(line, item.added || item.ts);
    var select = el('select', null, line), hint = topCategory(item);
    options(select, 'Choose a category');
    select.setAttribute('aria-label', 'Category for ' + title(item));
    if (hint) select.title = 'Reporters most often said: ' + name(hint.id);
    select.value = categoryOf(item);
    var num = el('span', null, line, 'num');
    icon('people', num); el('span', String(item.up || 0), num);
    num.title = plural(item.up || 0, 'install') + (item.households ? ' on ' + plural(item.households, 'network') : '') + ' reported this' + (item.down ? ', ' + plural(item.down, 'install') + ' disagree' : '');
    if (item.ownReports > 0) num.title += '. ' + plural(item.ownReports, 'report') + ' from your own network ' + (item.ownReports === 1 ? 'is' : 'are') + ' not counted';
    var actions = el('div', null, line, 'actions');
    var watchBtn = ibtn(actions, 'Watch', 'play', function () {
      if (openRow !== r) expand(r);
      var w = r.looksRow.querySelector('[data-watch]');
      if (w && !r.player.firstChild) w.click();
    }, 'watch');
    var blockBtn = ibtn(actions, 'Block', 'ban', function () { blockItem(item, select, r); }, 'block');
    blockBtn.disabled = !categoryOf(item);
    select.addEventListener('change', function () { picks[key(item)] = select.value; select.removeAttribute('aria-invalid'); blockBtn.disabled = !select.value; });
    ibtn(actions, "Don't block", 'dismiss', function () {
      reasonPanel(item, r, { set: 'reject', title: 'Why is this not blocked? It goes to Not blocked, and the reason is kept in History.', reason: 'not_unsuitable', label: "Don't block", icon: 'dismiss', cls: 'keep',
        run: function (extra) { return decide(item, subject(item, 'reject', extra), 'Not blocked'); } });
    }, 'keep');
    ibtn(actions, 'Skip', 'skip', function () { skipItem(item); }, 'pass');
    // The details, in a two-column grid next to the player: labels on the left, values on the right.
    var isVideo = item.type === 'video';
    fact(r.dl, 'Type', isVideo ? 'Video' : 'Channel');
    fact(r.dl, 'ID', item.id, 'id');
    if (isVideo && item.channelTitle) fact(r.dl, 'Channel', item.channelTitle);
    if (item.added || item.ts) fact(r.dl, 'Added', stamp(item.added || item.ts));
    var up = item.up || 0;
    fact(r.dl, 'Reported by', up ? plural(up, 'install') + (item.households ? ' on ' + plural(item.households, 'network') : '') + (item.down ? ', ' + item.down + ' disagree' : '')
      : item.down ? plural(item.down, 'install') + ' disagree' : 'Nobody yet');
    if (item.households === 1 && up > 3) fact(r.dl, 'Networks', 'All from one network, so this may be one household and not independent reports.', 'quiet');
    if (item.wordHits) fact(r.dl, 'Hidden by word', plural(item.wordHits, 'install'));
    var cats = Object.keys(item.categories || {});
    if (cats.length) {
      var dd = fact(r.dl, 'Categories', '', 'chips');
      cats.forEach(function (c) { el('span', name(c) + ' (' + item.categories[c] + ')', dd, 'chip'); });
    }
    if (item.channelListed || item.previously) {
      var st = fact(r.dl, 'Status', '', 'chips');
      if (item.channelListed) el('span', 'Channel already blocked', st, 'chip t-block');
      if (item.previously) el('span', 'Previously not blocked' + (item.newHouseholds ? ', ' + plural(item.newHouseholds, 'new network') + ' reported it since' : ''), st, 'chip t-keep');
    }
    r.looksRow = looks(r.left, item, r.player);
    if (!r.looksRow.querySelector('[data-watch]')) { watchBtn.disabled = true; watchBtn.classList.add('none'); }
    if (hint) el('p', 'Reporters most often said: ' + name(hint.id) + ' (' + hint.n + '). Choose the category yourself.', r.left, 'note hint-line');
    // Channels: which reported videos did you watch? Without one, say why the whole channel is blocked.
    r.ticks = [];
    if (!isVideo) {
      var fs = el('fieldset', null, r.left, 'watched');
      el('legend', 'Reported videos you watched', fs);
      if (!(item.evidence || []).length) el('p', 'No reported videos are recorded for this channel.', fs, 'note');
      (item.evidence || []).forEach(function (v) {
        var lab = el('label', null, fs), box = el('input', null, lab);
        box.type = 'checkbox'; box.value = v; r.ticks.push(box);
        el('span', ((item.evidenceTitles || {})[v] || 'Video') + ' (' + v + ')', lab);
      });
      var why = el('label', 'Why block the whole channel? Needed if you have not ticked a video you watched.', r.left, 'whynote');
      r.why = el('textarea', null, why); r.why.maxLength = 300;
      r.why.addEventListener('input', function () { r.why.removeAttribute('aria-invalid'); });
    }
    historyLink(r, item);
    art.row = r;
    return art;
  }
  function plainCard(parent, item) {
    var r = rowTop(parent, item, true), line = r.line;
    var cat = el('span', item.category ? name(item.category) : '', line, item.category ? 'chip' : null);
    if (item.added || item.ts) addedCell(line, item.added || item.ts);
    else el('span', item.auto ? 'By votes' : '', line, 'added');
    r.art.actionBox = el('div', null, line, 'actions');
    var plainVideo = item.type === 'video';
    fact(r.dl, 'Type', plainVideo ? 'Video' : 'Channel');
    fact(r.dl, 'ID', item.id, 'id');
    if (item.category) fact(r.dl, 'Category', name(item.category));
    if (item.added || item.ts) fact(r.dl, 'Added', stamp(item.added || item.ts));
    if (item.up !== undefined) fact(r.dl, 'Reported by', plural(item.up || 0, 'install') + (item.down ? ', ' + item.down + ' disagree' : ''));
    if (item.wordHits) fact(r.dl, 'Hidden by word', plural(item.wordHits, 'install'));
    if (item.auto) fact(r.dl, 'On the list', 'By votes');
    if (view !== 'disputes') {
      if (item.by) fact(r.dl, view === 'listed' ? 'Blocked by' : view === 'rejected' ? 'Not blocked by' : 'Decided by', item.by);
      if (item.reason) fact(r.dl, 'Reason', reasonName(item.reason));
      if (item.note) fact(r.dl, 'Note', item.note);
    }
    if (item.listedBy) fact(r.dl, 'Listed by', item.listedBy);
    r.looksRow = looks(r.left, item, r.player);
    historyLink(r, item);
    r.art.row = r;
    return r.art;
  }
  // Moves a listed entry to another category: takes it off the category it was under, so the service asks why.
  function recategorise(item, art) {
    button(art.actionBox, 'Change category', 'refresh', function () {
      reasonPanel(item, art.row, { set: 'recategorise', categories: true, current: item.category, title: 'Which category does it belong under, and why is it changing? The reason is kept in History.',
        reason: 'wrong_category', label: 'Change category', icon: 'refresh', cls: 'keep',
        extra: item.type === 'channel' ? { evidence: item.evidence || [] } : {},
        run: function (extra) { return decide(item, subject(item, 'approve', extra), 'Category changed'); } });
    });
  }
  // Takes an entry off the list or back to review, asking why when the service needs a reason.
  function unlist(item, art, decision, extra) {
    button(art.actionBox, 'Unblock', 'close', function () {
      reasonPanel(item, art.row, { set: 'unlist', title: 'Why is this being taken off the list? The reason is kept in History.', reason: 'mistake', label: 'Unblock', icon: 'close', cls: 'keep',
        extra: extra, run: function (more) { return decide(item, subject(item, decision, more), 'Unblocked'); } });
    }, 'keep');
  }

  // ---- the lists ----
  var DRAW = {
    pending: function (parent, item) { card(parent, item); },
    listed: function (parent, item) {
      var art = plainCard(parent, item), a = art.actionBox;
      unlist(item, art, item.auto ? 'reject' : 'clear', {});
      if (item.category && !item.auto) recategorise(item, art);
    },
    rejected: function (parent, item) {
      var art = plainCard(parent, item);
      button(art.actionBox, 'Back to review', 'undo', function () { decide(item, subject(item, 'clear', { undo: true }), 'Back in To review'); });
    },
    disputes: function (parent, item) {
      var art = plainCard(parent, item), a = art.actionBox;
      el('p', item.grounds, art, 'note');
      // The contact is the owner's: reviewers never get one.
      if (item.contact) el('p', 'Contact: ' + item.contact, art, 'note');
      el('span', item.state, art.actionBox.previousSibling, 'chip');
      if (item.repeat) el('span', 'Repeat appeal', art.actionBox.previousSibling, 'chip t-keep').title = 'An appeal about this entry was dismissed in the last 30 days';
      if (item.decidedBy) el('p', 'Settled by ' + item.decidedBy + (item.reason ? ': ' + reasonName(item.reason) : '') + (item.note ? '. Note: ' + item.note : ''), art, 'note');
      if (item.state !== 'open') return;
      if (item.canSettle === false) { el('p', 'Someone else must decide this: you listed it.', art, 'note'); return; }
      function settle(outcome, label, ico, cls, reason) {
        button(a, label, ico, function () {
          reasonPanel(item, art.row, { set: outcome === 'upheld' ? 'upheld' : 'dismissed', title: 'Why? The person who disputed it can read this reason.', reason: reason, label: label, icon: ico, cls: cls, needNote: outcome === 'dismissed', extra: { n: item.n, outcome: outcome },
            run: function (extra) {
              return api('/admin/dispute', extra).then(function () { toast('Dispute ' + outcome, false); return load(true); }, function (e) { return failed(e); });
            } });
        }, cls);
      }
      settle('upheld', 'Unblock it', 'close', 'keep', 'mistake');
      settle('dismissed', 'Keep blocked', 'ban', 'block', 'meets_category');
    },
    history: function (parent, item) {
      var row = el('div', null, parent, 'log');
      var t = el('span', stamp(item.ts), row, 'when');
      t.title = new Date(item.ts).toISOString();
      el('span', item.actor === 'moderator' ? 'reviewer (before accounts)' : item.actor, row, 'who');
      el('strong', (item.action === 'clear' && item.reason === 'undo' ? 'Undid a block' : ACTIONS[item.action]) || item.action, row);
      var what = el('div', null, row, 'what'), label = item.type === 'moderator' ? 'Account: ' + item.id : item.type === 'application' ? 'Application ' + item.id : title(item);
      var why = item.reasonText || (item.reason && item.reason !== 'undo' ? item.reason : '');
      el('span', label + (item.category ? ' · ' + name(item.category) : '') + (why ? ' · ' + why : ''), what);
      if (item.note) el('p', 'Note: ' + item.note, what, 'note');
      if (item.evidence && item.evidence.length) el('p', plural(item.evidence.length, 'video') + ' recorded as watched.', what, 'note');
      if (item.canUndo) {
        button(what, 'Undo', 'undo', function () {
          api('/admin/decide', { decision: 'restore', audit: item.n }).then(function () { toast('Undone.', false); return load(true); },
            function (e) { return failed(e, 'Could not undo: '); });
        }, 'soft');
      }
    }
  };
  var ACTIONS = { approve: 'Blocked', reject: "Didn't block", clear: 'Unblocked', restore: 'Undone', skip: 'Skipped', 'dispute upheld': 'Dispute upheld', 'dispute dismissed': 'Dispute dismissed',
    login: 'Signed in', 'login failed': 'Failed sign-in', 'moderator created': 'Reviewer added', 'application approved': 'Application approved', 'application declined': 'Application declined',
    'moderator suspended': 'Suspended', 'moderator reactivated': 'Reactivated', 'reset requested': 'Asked for reset', 'reset link issued': 'Reset link made', 'invite link issued': 'Invite link made',
    'password reset': 'Password reset', 'invite accepted': 'Joined', 'password changed': 'Password changed', relist: 'Put back on the list', revert: 'Reverted by the owner',
    'limit reached': 'Reached the limit', 'sessions cleared': 'Everyone signed out' };
  function fill(select, list, current, first, label) {
    select.textContent = '';
    el('option', first, select).value = '';
    (list || []).forEach(function (v) { el('option', label(v), select).value = v; });
    select.value = current;
  }
  var EMPTY = { pending: 'Nothing waiting for review.', listed: 'Nothing is blocked yet.', rejected: 'Nothing here.', disputes: 'No disputes.', history: 'Nothing has been decided yet.' };

  function render() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-view]'), function (b) {
      var v = b.getAttribute('data-view'), c = b.querySelector('.count');
      b.setAttribute('aria-selected', v === view ? 'true' : 'false');
      var n = v === view ? (view === 'pending' ? pendingAll : view === 'disputes' ? (data.disputes || []).filter(function (x) { return x.state === 'open'; }).length : (data[v] || []).length)
        : v === 'pending' && pendingAll !== undefined ? pendingAll : v !== 'pending' && data[v] ? (v === 'disputes' ? data[v].filter(function (x) { return x.state === 'open'; }).length : data[v].length) : '';
      // Open disputes are known from sign-in, before the tab has been opened.
      if (v === 'disputes' && !data.disputes && waiting.disputes) n = waiting.disputes;
      c.textContent = n ? String(n) : '';
      c.classList.toggle('alert', v === 'disputes' && !!n);
      if (v === 'disputes') c.setAttribute('aria-label', plural(n || 0, 'open dispute'));
    });
    $('kinds').hidden = view === 'history';
    $('histfilters').hidden = view !== 'history';
    $('hid').hidden = !hid;
    if (hid) { $('hid').textContent = 'Showing only entry ' + hid + '. '; button($('hid'), 'Show everything', null, function () { hid = ''; page = 0; load(); }, 'soft'); }
    $('hgroup').value = hgroup;
    document.querySelector('.keybox').hidden = view === 'history' || view === 'disputes';
    document.querySelector('[data-kind="word"]').hidden = view === 'disputes';
    $('colhead').hidden = !(view === 'pending' || view === 'listed' || view === 'rejected');
    $('bulk').hidden = view !== 'pending' || !pageItems().length;
    $('sorttext').textContent = view === 'pending' && sort === 'priority' ? 'Priority: reports from several networks first' : sort === 'oldest' ? 'Added: oldest first' : 'Added: newest first';
    $('searchform').hidden = view === 'disputes' || view === 'history';
    Array.prototype.forEach.call(document.querySelectorAll('[data-kind]'), function (b) {
      var k = b.getAttribute('data-kind');
      b.setAttribute('aria-selected', k === kind ? 'true' : 'false');
      b.querySelector('.count').textContent = counts[k] ? String(counts[k]) : '';
    });
    var box = $('items'), items = pageItems(), hidden = view === 'pending' ? (data.pending || []).length - items.length : 0;
    closeRow();
    box.textContent = '';
    items.forEach(function (x) { DRAW[view](box, x); });
    if (!items.length) {
      var e = el('div', null, box, 'empty');
      icon('check', e);
      el('p', hidden ? 'Everything on this page is skipped.' : EMPTY[view], e);
    }
    var pages = Math.max(1, Math.ceil(total / PAGE));
    $('pager').hidden = pages < 2;
    $('where').textContent = 'Page ' + (page + 1) + ' of ' + pages;
    $('prev').disabled = page <= 0;
    $('next').disabled = page + 1 >= pages;
    var s = $('summary');
    s.textContent = total ? plural(total, view === 'pending' ? 'item' : 'entry', view === 'pending' ? 'items' : 'entries') + (view === 'pending' ? ' to review' : '') + '.' : '';
    if (view === 'pending' && ownReports > 0) s.appendChild(document.createTextNode(' ' + plural(ownReports, 'report') + ' from your own network ' + (ownReports === 1 ? 'is' : 'are') + ' not counted.'));
    if (hidden > 0) {
      s.appendChild(document.createTextNode(' ' + hidden + ' skipped.'));
      button(s, 'Show skipped', null, function () { skipped.clear(); render(); });
    }
  }
  function openHistory(id, group) { view = 'history'; hid = id || ''; hactor = ''; haction = ''; hgroup = group || 'decisions'; page = 0; skipped.clear(); load(); window.scrollTo(0, 0); }
  function goto(p) { page = p; load(); window.scrollTo(0, 0); }
  function closeSheet() { var s = $('sheet'); asked++; if (s.open) s.close(); s.textContent = ''; }

  // ---- Don't block everything on this page: the same one-by-one decisions, one reason, stops at a limit ----
  function bulkKeep() {
    var items = pageItems();
    if (!items.length) return;
    var s = $('sheet'); s.textContent = '';
    el('h2', "Don't block all on this page", s).id = 'sheet-title';
    el('p', plural(items.length, 'item') + ' will each be marked Not blocked, one at a time, with the same reason. It stops if you reach a limit or an item has changed since you loaded it. Each one can be undone in History.', s, 'note');
    var pick = el('select', null, el('label', 'Why?', s)), n = el('textarea', null, el('label', 'Note (optional; at least ' + NOTE_MIN + ' characters if the reason is Other)', s)), msg = el('p', null, s, 'note');
    REASONS_FOR.reject.forEach(function (k) { el('option', REASONS[k], pick).value = k; });
    pick.value = 'not_unsuitable'; pick.setAttribute('aria-label', 'Reason'); n.maxLength = 300; n.setAttribute('aria-label', 'Note');
    msg.setAttribute('role', 'status');
    var row = el('div', null, s, 'buttons'), go;
    button(row, 'Close', null, closeSheet);
    go = button(row, "Don't block " + items.length, 'dismiss', function () {
      var note = n.value.trim();
      if (pick.value === 'other' && note.length < NOTE_MIN) { msg.textContent = 'The reason \u201cOther\u201d needs a note of at least ' + NOTE_MIN + ' characters.'; return; }
      var jobs = items.slice(), done = 0, stop = '';
      go.disabled = true;
      (function next() {
        var it = jobs.shift();
        if (!it || stop) { closeSheet(); toast("Not blocked: " + done + (stop ? '. ' + stop : ''), false); load(true); return; }
        msg.textContent = 'Working: ' + done + ' of ' + items.length + '...';
        var extra = { reason: pick.value };
        if (note) extra.note = note;
        if (it.labelTs !== undefined) extra.expect = it.labelTs;
        api('/admin/decide', subject(it, 'reject', extra)).then(function () { done++; }, function (e) { stop = e.message === 'signed out' ? 'Signed out.' : explain(e); }).then(next);
      })();
    }, 'keep');
    s.showModal();
    pick.focus();
  }

  // ---- Add links ----
  function addLinks() {
    var s = $('sheet'); s.textContent = '';
    el('h2', 'Add links', s).id = 'sheet-title';
    el('p', 'Paste YouTube addresses, channel IDs or video IDs (up to ' + MAX_LINKS + '). Nothing is blocked until you choose.', s, 'note');
    var box = el('textarea', null, s);
    box.setAttribute('aria-label', 'Links to check');
    var out = el('div', null, s);
    var row = el('div', null, s, 'buttons');
    button(row, 'Close', null, closeSheet);
    button(row, 'Check links', 'search', function () {
      var mine = ++asked;
      api('/admin/resolve', { text: box.value }).then(function (found) { if (mine === asked) preview(found, out, row, box); },
        function (e) { out.textContent = ''; el('p', 'Could not check: ' + e.message, out, 'note'); });
    }, 'primary');
    s.showModal();
    box.focus();
  }
  function preview(found, out, buttons, box) {
    out.textContent = '';
    if (!found.key) el('p', 'Titles cannot be looked up here, but IDs can still be blocked.', out, 'note');
    if (found.over) el('p', 'Only the first ' + found.max + ' were checked. Add the rest in another go.', out, 'note');
    var lines = found.items.map(function (x) {
      return { item: x, on: x.state === 'new' && !x.channelListed && x.found !== false, category: '' };
    });
    var all = el('select', null, out);
    all.setAttribute('aria-label', 'Category for all');
    options(all, 'Category for all');
    var rows = el('div', null, out, 'rows'), go;
    lines.forEach(function (line) {
      var r = el('div', null, rows, 'row'), tick = el('input', null, r);
      tick.type = 'checkbox'; tick.checked = line.on; tick.disabled = line.item.state === 'blocked';
      tick.setAttribute('aria-label', 'Block ' + title(line.item));
      var what = el('div', null, r, 'what');
      el('strong', title(line.item), what);
      el('div', (line.item.type === 'video' ? 'Video ' : 'Channel ') + line.item.id + (line.item.state !== 'new' ? ' · ' + (line.item.state === 'blocked' ? 'already blocked' : line.item.state) : '') +
        (line.item.found === false ? ' · not on YouTube' : ''), what, 'note');
      var sel = el('select', null, r);
      options(sel, 'Choose a category');
      sel.setAttribute('aria-label', 'Category for ' + title(line.item));
      if (line.item.type === 'channel') {
        // No reported video was watched here, so a whole-channel block says why (needed before it can be blocked).
        var why = el('input', null, r, 'whyline');
        why.type = 'text'; why.maxLength = 300; why.placeholder = 'Why block the whole channel? (' + NOTE_MIN + '+ characters, needed)'; why.setAttribute('aria-label', 'Why block the channel ' + title(line.item));
        why.addEventListener('input', function () { line.why = why.value.trim(); check(); });
      }
      tick.addEventListener('change', function () { line.on = tick.checked; check(); });
      sel.addEventListener('change', function () { line.category = sel.value; check(); });
      line.sel = sel;
    });
    found.unknown.forEach(function (u) { el('p', 'Left out: ' + u.input + ' (' + u.why + ')', rows, 'note'); });
    all.addEventListener('change', function () { lines.forEach(function (l) { l.category = all.value; l.sel.value = all.value; }); check(); });
    function chosen() { return lines.filter(function (l) { return l.on && l.category && (l.item.type !== 'channel' || (l.why || '').length >= NOTE_MIN); }); }
    function check() {
      var n = chosen().length;
      go.disabled = !n;
      go.querySelector('span').textContent = n ? BLOCK + ' ' + n : BLOCK;
    }
    go = button(buttons, BLOCK, 'ban', function () {
      var jobs = chosen(), done = 0, failed = 0, limit = '', problem = '';
      go.disabled = true;
      (function next() {
        var l = jobs.shift();
        if (!l) { closeSheet(); toast('Blocked ' + done + (failed ? ', ' + failed + ' failed' : '') + (limit ? '. ' + limit : '') + (problem ? '. ' + problem : ''), false); load(true); return; }
        var extra = { category: l.category };
        extra.source = 'links';
        if (l.item.type === 'channel') extra.note = l.why;
        if (l.item.labelTs !== undefined) extra.expect = l.item.labelTs;
        var body = subject(l.item, 'approve', extra);
        // An entry whose decision was undone shows as new, but still has a label: the service wants its time, so ask again once with it.
        api('/admin/decide', body).catch(function (e) {
          if (e.code === 'expect_required' && e.data && e.data.state === 'undone') { body.expect = e.data.ts; return api('/admin/decide', body); }
          throw e;
        }).then(function () { done++; }, function (e) {
          failed++;
          if (e.status === 429) { jobs.length = 0; limit = explain(e); }
          else if (e.code === 'dispute_upheld') problem = explain(e);
          else if (e.code === 'expect_required') problem = 'Some entries changed since the preview: check them again.';
        }).then(next);
      })();
    }, 'block');
    check();
  }

  // ---- wiring ----
  $('login').addEventListener('submit', function (ev) { ev.preventDefault(); signIn({ username: $('username').value, password: $('password').value }, $('password')); });
  $('forgot').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var note = $('forgot-status');
    note.textContent = 'Sending...';
    fetch('/admin/forgot', { method: 'POST', headers: { 'x-gsb': '1', 'content-type': 'application/json' }, body: JSON.stringify({ username: $('forgot-name').value }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (out) { note.textContent = r.ok ? out.message : r.status === 503 ? 'The service is not fully set up yet.' : r.status === 429 ? 'Too many requests. Try again in an hour.' : 'Could not send the request.'; }); },
        function () { note.textContent = 'Could not reach the service.'; });
  });
  $('token-login').addEventListener('submit', function (ev) { ev.preventDefault(); signIn({ token: $('token').value }, $('token')); });
  var timer = null;
  function searchNow() {
    clearTimeout(timer);
    var v = $('q').value.trim().slice(0, 80);
    if (v === q) return;
    q = v; page = 0; data = {}; counts = {};
    load();
  }
  $('q').addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(searchNow, 300); });
  $('searchform').addEventListener('submit', function (ev) { ev.preventDefault(); searchNow(); });
  $('reload').addEventListener('click', function () { load(); });
  $('sortadded').addEventListener('click', function () { sort = view === 'pending' ? (sort === 'priority' ? 'newest' : sort === 'newest' ? 'oldest' : 'priority') : sort === 'oldest' ? 'newest' : 'oldest'; page = 0; if (view === 'pending') load(); else render(); });
  $('add').addEventListener('click', addLinks);
  $('bulk').addEventListener('click', bulkKeep);
  $('hgroup').addEventListener('change', function () { hgroup = $('hgroup').value; haction = ''; page = 0; load(); });
  $('welcome-ok').addEventListener('click', function () { $('welcome').hidden = true; try { localStorage.setItem('gsb-welcome', '1'); } catch (e) { } });
  $('hactor').addEventListener('change', function () { hactor = $('hactor').value; page = 0; load(); });
  $('haction').addEventListener('change', function () { haction = $('haction').value; page = 0; load(); });
  $('prev').addEventListener('click', function () { goto(page - 1); });
  $('next').addEventListener('click', function () { goto(page + 1); });
  $('toast-close').addEventListener('click', function () { $('toast').hidden = true; });
  $('undo').addEventListener('click', function () {
    var body = undoBody;
    if (!body) return;
    undoBody = null;
    $('toast').hidden = true;
    api('/admin/decide', body).then(function () { toast('Undone.', false); return load(true); }, function (e) { return failed(e, 'Could not undo: '); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-view]'), function (b) {
    b.addEventListener('click', function () { view = b.getAttribute('data-view'); if (view !== 'history') hid = ''; if (view === 'disputes' && kind === 'word') kind = 'all'; page = 0; skipped.clear(); $('toast').hidden = true; load(); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-kind]'), function (b) {
    b.addEventListener('click', function () { kind = b.getAttribute('data-kind'); page = 0; if (view === 'pending') load(); else { total = (data[view] || []).filter(kindOf).length; render(); } });
  });
  // How many rows a page holds: remembered in this browser only (a number, nothing private).
  var savedSize = 0;
  try { savedSize = Number(localStorage.getItem('gsb-pagesize')); } catch (e) { }
  if (SIZES.indexOf(savedSize) >= 0) PAGE = savedSize;
  $('psize').value = String(PAGE);
  $('psize').addEventListener('change', function () {
    var n = Number($('psize').value);
    if (SIZES.indexOf(n) < 0) return;
    PAGE = n; page = 0;
    try { localStorage.setItem('gsb-pagesize', String(n)); } catch (e) { }
    load();
  });
  start();
`;

export const MODERATE_JS = "'use strict';\n(function () {\n  var IDS = " + JSON.stringify(CATEGORIES) + ';\n  var NAMES = ' +
  JSON.stringify(CATEGORY_NAMES) + ';\n  var ICONS = ' + JSON.stringify(ICONS) + ';\n  var MAX_LINKS = ' + MAX_LINKS + ';\n  var REASONS = ' + JSON.stringify(REASONS) + ';\n  var REASONS_FOR = ' + JSON.stringify(REASONS_FOR) + ';\n  var NOTE_MIN = ' + NOTE_MIN + ';\n  var CHANNEL_EVIDENCE = ' + CHANNEL_EVIDENCE + ';\n  var CHANNEL_NOTE_MIN = ' + CHANNEL_NOTE_MIN + ';\n' + SCRIPT + '})();\n';

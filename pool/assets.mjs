// SPDX-License-Identifier: AGPL-3.0-only
// The stylesheet, the appeal form's script and the small script every page loads (the reviewer page's script is in moderate.mjs), served from our own origin (the pages allow no inline code).
// Scripts are plain text here: no backticks or dollar-braces inside them, and only textContent, never HTML.
export const STYLE = String.raw`
/* One design for every page: public pages, the reviewer page and the sign-in. Tokens first, then layout. */
:root {
  color-scheme: light dark;
  --bg: #f6f7fb; --surface: #ffffff; --raised: #ebedf3;
  --ink: #171a21; --muted: #4f5665; --line: #d5d9e2; --edge: #7b8394;
  --accent: #2f43c4; --on-accent: #ffffff;
  --block: #b3261e; --block-solid: #b3261e; --keep: #0d6537;
  --warn: #7a4f00; --shadow: 0 6px 24px #1a1f2e1f;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; line-height: 1.6;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0e1014; --surface: #171a21; --raised: #222631;
    --ink: #e9ebf1; --muted: #a9b0bf; --line: #2e3340; --edge: #7d8596;
    --accent: #a9b5ff; --on-accent: #0e1014;
    --block: #ff9d93; --block-solid: #c4372d; --keep: #74d6a0;
    --warn: #f1c56a; --shadow: 0 6px 24px #00000080;
  }
}
* { box-sizing: border-box; }
html { background: var(--bg); color: var(--ink); }
/* One width for every page: the header, the divider line under the menu, the content and the footer all share it. */
body { margin: 0 auto; max-width: 69rem; padding: 0 1.25rem 2.5rem; overflow-wrap: anywhere; }
a { color: var(--accent); text-underline-offset: 3px; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.skip { position: absolute; left: .5rem; top: -4rem; padding: .5rem .8rem; background: var(--surface); border: 2px solid var(--accent); border-radius: 8px; z-index: 10; }
.skip:focus { top: .5rem; }
header.top { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem 1rem; padding: .8rem 0; border-bottom: 1px solid var(--line); }
.brand { display: inline-flex; align-items: center; min-height: 2.75rem; gap: .55rem; font-weight: 700; font-size: 1.1rem; color: var(--ink); text-decoration: none; letter-spacing: -.01em; white-space: nowrap; }
.brand svg { width: 1.7rem; height: 1.7rem; fill: var(--accent); }
header.top nav { flex: 1; display: flex; align-items: center; gap: .3rem .6rem; min-width: 0; }
header.top .nav-l, header.top .nav-r { display: flex; align-items: center; gap: .1rem .2rem; }
header.top .nav-r { margin-left: auto; gap: .1rem .1rem; padding-left: .6rem; border-left: 1px solid var(--line); }
header.top nav a { display: inline-flex; align-items: center; min-height: 2.75rem; padding: .4rem .55rem; border-radius: 8px; color: var(--muted); text-decoration: none; font-size: .95rem; white-space: nowrap; }
header.top nav a:hover { background: var(--raised); color: var(--ink); }
header.top nav a[aria-current="page"] { color: var(--accent); font-weight: 650; background: var(--raised); }
/* The phone menu. With script: a real button (aria-expanded) that opens the menu. Without: the checkbox and its label do the same. */
.nav-toggle { display: none; position: absolute; opacity: 0; width: 2.75rem; height: 2.75rem; right: 0; margin: 0; }
.nav-btn, button.nav-open { display: none; width: 2.75rem; height: 2.75rem; min-height: 0; margin: 0 0 0 auto; padding: 0; border: 1px solid var(--edge); border-radius: 10px; background: var(--surface); cursor: pointer; place-items: center; }
.nav-btn::before, button.nav-open::before { content: ""; width: 1.1rem; height: 2px; background: var(--ink); box-shadow: 0 -6px var(--ink), 0 6px var(--ink); }
button.nav-open[aria-expanded="true"]::before { box-shadow: none; transform: rotate(45deg); }
button.nav-open[aria-expanded="true"]::after { content: ""; position: absolute; width: 1.1rem; height: 2px; background: var(--ink); transform: rotate(-45deg); }
button.nav-open { position: relative; }
.nav-toggle:focus-visible + .nav-btn { outline: 3px solid var(--accent); outline-offset: 2px; }
main { padding-top: .5rem; }
h1 { font-size: 1.9rem; line-height: 1.2; letter-spacing: -.02em; margin: 1.3rem 0 .6rem; }
h2 { font-size: 1.3rem; line-height: 1.3; margin: 2rem 0 .5rem; }
h3 { font-size: 1.05rem; margin: 1.2rem 0 .3rem; }
main > p, main > ul, main > ol:not(.flow), main > dl, main > pre, main > noscript { max-width: none; }
.lead { font-size: 1.15rem; color: var(--muted); }
footer.bottom { margin-top: 3rem; padding-top: 1rem; border-top: 1px solid var(--line); font-size: .9rem; color: var(--muted); }
footer.bottom a { color: var(--muted); }
footer.bottom .foot-cols { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem 1.5rem; }
footer.bottom h2 { font-size: .8rem; margin: .4rem 0 .2rem; text-transform: uppercase; letter-spacing: .05em; color: var(--ink); }
footer.bottom ul { list-style: none; margin: 0; padding: 0; }
footer.bottom li a { display: inline-flex; align-items: center; min-height: 2rem; padding: .1rem 0; }
footer.bottom p { max-width: none; margin: .7rem 0; }
pre { overflow-x: auto; background: var(--raised); padding: .8rem 1rem; border-radius: 10px; white-space: pre-wrap; font-size: .9rem; }
code { background: var(--raised); padding: .05rem .35rem; border-radius: 5px; font-size: .9em; }
pre code { background: none; padding: 0; }
label { display: block; margin: .8rem 0; font-weight: 550; }
input, select, textarea, button { font: inherit; padding: .5rem .7rem; max-width: 100%; color: var(--ink); }
input, select, textarea { width: 100%; margin-top: .25rem; background: var(--surface); border: 1px solid var(--edge); border-radius: 8px; font-weight: 400; }
button { cursor: pointer; margin: .2rem .4rem .2rem 0; min-height: 2.75rem; border: 1px solid var(--edge); border-radius: 8px; background: var(--surface); }
button.primary, .btn { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 650; }
.btn { display: inline-block; padding: .65rem 1.2rem; border-radius: 10px; text-decoration: none; margin: .3rem .4rem .3rem 0; }
.btn.ghost { background: none; color: var(--accent); }
button[aria-current="true"] { font-weight: bold; text-decoration: underline; }
[hidden] { display: none !important; }
.card { background: var(--surface); border: 1px solid var(--edge); border-radius: 14px; padding: 1rem 1.2rem; margin: .9rem 0; }
.card h2, .card h3 { font-size: 1.05rem; margin: 0 0 .3rem; }
.card p { margin: .2rem 0; color: var(--muted); }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: .9rem; margin: 1rem 0; }
.grid .card { margin: 0; }
.hero h1 { font-size: 2.5rem; margin-top: 0; }
.steps { counter-reset: s; list-style: none; padding: 0; }
.steps li { counter-increment: s; position: relative; margin: .7rem 0; padding-left: 2.6rem; }
.steps li::before { content: counter(s); position: absolute; left: 0; top: .05rem; width: 1.9rem; height: 1.9rem; border-radius: 50%; background: var(--accent); color: var(--on-accent); font-weight: 700; text-align: center; line-height: 1.9rem; }
.stat-n { display: block; font-size: 2.2rem; font-weight: 750; line-height: 1.1; letter-spacing: -.02em; color: var(--ink); font-variant-numeric: tabular-nums; }
.bar { display: block; height: .6rem; border-radius: 1rem; background: var(--raised); overflow: hidden; }
.bar > span { display: block; height: 100%; background: var(--accent); }
.w0 { width: 0 } .w10 { width: 10% } .w20 { width: 20% } .w30 { width: 30% } .w40 { width: 40% } .w50 { width: 50% }
.w60 { width: 60% } .w70 { width: 70% } .w80 { width: 80% } .w90 { width: 90% } .w100 { width: 100% }
.warn { border-left: 4px solid var(--warn); padding-left: .8rem; }
.scroll { position: relative; overflow-x: auto; min-width: 0; max-width: 100%; }
main { min-width: 0; }
table { border-collapse: collapse; width: 100%; }
th, td { border-bottom: 1px solid var(--line); text-align: left; padding: .5rem .4rem; vertical-align: top; }
th { white-space: nowrap; }
dt { margin-top: .8rem; } dd { margin-left: 0; color: var(--muted); }
@media (max-width: 40rem) { h1, .hero h1 { font-size: 1.7rem; } body { padding: 0 1rem 2rem; } }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }

/* account control in the header: a distinct button */
header.top .acct { display: flex; gap: .4rem; align-items: center; margin-left: .4rem; }
header.top .acct a, header.top .acct button { min-height: 2.5rem; margin: 0; padding: .35rem 1rem; border: 1px solid var(--accent); border-radius: 999px; background: var(--accent); color: var(--on-accent); font-size: .92rem; font-weight: 650; text-decoration: none; display: inline-flex; align-items: center; }
header.top .acct a:hover { background: var(--accent); color: var(--on-accent); filter: brightness(1.1); }
header.top .acct a[aria-current="page"] { background: var(--accent); color: var(--on-accent); }
header.top .acct button { background: var(--surface); color: var(--ink); border-color: var(--line); font-weight: 600; }
header.top .acct button:hover { background: var(--raised); }
/* profile card: initials, name and a menu */
header.top .acct .profile { position: relative; }
header.top .acct .profile-btn { display: inline-flex; align-items: center; gap: .55rem; padding: .2rem .8rem .2rem .25rem; border-radius: 999px; background: var(--surface); color: var(--ink); border-color: var(--line); }
header.top .acct .avatar { display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; background: var(--accent); color: var(--on-accent); font-size: .8rem; font-weight: 700; letter-spacing: .02em; }
header.top .acct .pwho { display: grid; text-align: left; line-height: 1.15; }
header.top .acct .pname { font-size: .88rem; font-weight: 650; max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
header.top .acct .prole { font-size: .72rem; color: var(--muted); font-weight: 500; }
header.top .acct .pmenu { position: absolute; right: 0; top: calc(100% + .4rem); z-index: 20; min-width: 12.5rem; padding: .35rem; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); box-shadow: var(--shadow); display: grid; }
header.top .acct .pmenu a, header.top .acct .pmenu button { display: flex; justify-content: flex-start; width: 100%; min-height: 2.5rem; padding: .4rem .7rem; border: 0; border-radius: 8px; background: none; color: var(--ink); font-weight: 550; text-decoration: none; }
header.top .acct .pmenu a:hover, header.top .acct .pmenu button:hover { background: var(--raised); filter: none; color: var(--ink); }
.muted { color: var(--muted); }
.note { color: var(--muted); font-size: .95rem; }
.pill { display: inline-block; padding: .1rem .65rem; border-radius: 999px; background: var(--raised); color: var(--ink); font-size: .82rem; font-weight: 600; }
.pill.block { background: color-mix(in srgb, var(--block) 14%, var(--surface)); color: var(--block); }

/* pictures */
.art { display: block; width: 100%; height: auto; }
.art.tv { max-width: 26rem; margin: 0 auto; }
.f-accent { fill: var(--accent); } .f-raised { fill: var(--raised); } .f-surface { fill: var(--surface); } .f-line { fill: var(--line); }
.f-keep { fill: var(--keep); } .f-warnsoft { fill: color-mix(in srgb, var(--block) 14%, var(--surface)); }
.s-on { stroke: var(--on-accent); } .s-accent { stroke: var(--accent); } .s-line { stroke: var(--line); } .s-block { stroke: var(--block); }
.hero { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 1.5rem 2.5rem; align-items: center; padding: 2rem 0 1rem; }
.hero-text .lead { margin-top: 0; }
.flow { list-style: none; padding: 0; margin: 2rem 0 2.5rem; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.6rem; counter-reset: f; }
.step { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: .55rem; padding: 1.6rem 1.3rem 1.3rem; background: var(--surface); border: 1px solid var(--edge); border-radius: 18px; box-shadow: 0 1px 0 var(--line); }
.step .num, .tour-steps .num { position: absolute; top: -.8rem; left: 1.2rem; display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 50%; background: var(--accent); color: var(--on-accent); font-weight: 750; font-size: .95rem; line-height: 1; box-shadow: 0 0 0 4px var(--bg); }
.step + .step::before { content: ""; position: absolute; left: -1.45rem; top: 3.2rem; width: 1.3rem; height: 2px; background: var(--accent); opacity: .55; }
.step + .step::after { content: ""; position: absolute; left: -.55rem; top: calc(3.2rem - 4px); width: 9px; height: 9px; border-top: 2px solid var(--accent); border-right: 2px solid var(--accent); transform: rotate(45deg); opacity: .8; }
.step strong { font-size: 1.08rem; line-height: 1.3; }
.step .why { color: var(--muted); font-size: .93rem; line-height: 1.5; flex: 1; }
.step .tag { margin-top: .3rem; padding: .2rem .65rem; border-radius: 10px; background: var(--raised); color: var(--ink); font-size: .8rem; font-weight: 650; }
.step-ico { width: 4.2rem; height: 4.2rem; margin-top: .3rem; }
.f-tile { fill: color-mix(in srgb, var(--accent) 12%, var(--surface)); }
/* The step pictures lift once, one after the other, when the page opens. Nothing on these pages moves for ever. */
.step .step-ico { animation: lift 1.2s ease-in-out 1 both; transform-origin: 50% 60%; }
.s2 .step-ico { animation-delay: .5s; } .s3 .step-ico { animation-delay: 1s; } .s4 .step-ico { animation-delay: 1.5s; }
@keyframes lift { 0%, 100% { transform: none; } 40%, 60% { transform: translateY(-4px) scale(1.06); } }
.tour { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 1.5rem 2.5rem; align-items: center; margin: 1.2rem 0 2.5rem; padding: 1.5rem; border: 1px solid var(--edge); border-radius: 20px; background: var(--surface); }
.tour-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: .7rem; }
.tour-steps label { position: relative; display: flex; gap: .9rem; margin: 0; padding: .9rem 1rem .9rem 3.3rem; border: 1px solid var(--edge); border-radius: 14px; cursor: pointer; font-weight: 400; background: var(--bg); transition: border-color .2s, background .2s; }
.tour-steps .num { top: .85rem; left: .9rem; box-shadow: none; background: var(--muted); }
.tour-steps strong { display: block; }
.tour-steps .why { display: block; color: var(--muted); font-size: .9rem; line-height: 1.45; margin-top: .15rem; }
#tour1:checked ~ .tour-steps li:nth-child(1) label, #tour2:checked ~ .tour-steps li:nth-child(2) label, #tour3:checked ~ .tour-steps li:nth-child(3) label { border-color: var(--accent); background: var(--surface); box-shadow: 0 0 0 2px var(--accent) inset; }
#tour1:checked ~ .tour-steps li:nth-child(1) .num, #tour2:checked ~ .tour-steps li:nth-child(2) .num, #tour3:checked ~ .tour-steps li:nth-child(3) .num { background: var(--accent); }
.tour .sr:focus-visible ~ .tour-steps { outline: 3px solid var(--accent); outline-offset: 4px; border-radius: 12px; }
.tvfig { margin: 0; min-width: 0; max-width: 100%; }
.tour > *, .two > *, .hero > * { min-width: 0; }
.tvfig figcaption { margin-top: .6rem; text-align: center; font-size: .85rem; color: var(--muted); }
.tvbox { position: relative; width: 100%; aspect-ratio: 1000 / 645; filter: drop-shadow(0 14px 18px #0005); }
.tvbox img { position: absolute; display: block; }
.tvbox .frame { inset: 0; width: 100%; height: 100%; pointer-events: none; }
.tvbox .shot { left: 1.45%; top: 2.16%; width: 97.37%; height: 84.62%; object-fit: cover; opacity: 0; transition: opacity .5s ease; background: #111; }
.tvbox .gloss { position: absolute; left: 1.45%; top: 2.16%; width: 97.37%; height: 84.62%; background: linear-gradient(115deg, #ffffff14 0, #ffffff05 38%, transparent 39%); pointer-events: none; }
#tour1:checked ~ .tvfig .sh1, #tour2:checked ~ .tvfig .sh2, #tour3:checked ~ .tvfig .sh3 { opacity: 1; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem 3rem; }
.two h2:first-child { margin-top: 0; }
@media (prefers-reduced-motion: reduce) { .step .step-ico { animation: none !important; } .tvbox .shot { transition: none; } }
.mock { margin: 1.2rem 0; }
.mock figcaption { margin-top: .5rem; font-size: .88rem; color: var(--muted); }
.tvmenu { max-width: 34rem; padding: 1rem; border-radius: 16px; background: #14161c; color: #f1f3f8; border: 3px solid var(--line); }
.tvmenu-head { font-size: 1.1rem; font-weight: 700; padding: .3rem .6rem .7rem; }
.tvrow { display: flex; justify-content: space-between; gap: 1rem; padding: .6rem .8rem; border-radius: 8px; font-size: .95rem; }
.tvrow + .tvrow { margin-top: .15rem; }
.tvrow.focus { background: #f1f3f8; color: #14161c; font-weight: 650; }
.tvval { color: #aab2c3; white-space: nowrap; } .tvval.on { color: #74d6a0; font-weight: 700; }
.tvrow.focus .tvval { color: #14161c; } .tvrow.focus .tvval.on { color: #0d6537; }
.entry { max-width: 30rem; padding: 1rem 1.2rem; background: var(--surface); border: 1px solid var(--edge); border-radius: 14px; }
.entry-top { display: flex; align-items: center; gap: .8rem; }
.entry-top > div { flex: 1; min-width: 0; }
.entry-ico { display: grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: 10px; background: var(--raised); color: var(--accent); }
.entry-ico svg { width: 1.5rem; height: 1.5rem; }
.entry-meta { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .8rem; margin: .7rem 0 .2rem; }
.entry p { margin: .3rem 0 0; font-size: .92rem; }
.faq details { background: var(--surface); border: 1px solid var(--edge); border-radius: 12px; margin: .6rem 0; padding: 0 1.1rem; }
.faq summary { cursor: pointer; padding: .85rem 0; font-weight: 650; }
.faq details[open] summary { color: var(--accent); }
.faq details p { margin: 0 0 1rem; color: var(--muted); }
@media (max-width: 52rem) {
  .hero, .tour, .two { grid-template-columns: minmax(0, 1fr); }
  .flow { grid-template-columns: 1fr 1fr; }
  .step + .step::before, .step + .step::after { display: none; }
}
@media (max-width: 52rem) {
  .nav-btn { display: grid; } .nav-toggle { display: block; }
  html.js .nav-toggle, html.js .nav-btn { display: none; }
  html.js button.nav-open { display: grid; }
  header.top nav { display: none; flex-basis: 100%; flex-direction: column; align-items: stretch; gap: .5rem; padding-top: .4rem; }
  .nav-toggle:checked ~ nav, header.top nav.open { display: flex; }
  footer.bottom .foot-cols { grid-template-columns: 1fr 1fr; }
  footer.bottom li a { min-height: 2.75rem; }
  header.top .nav-l, header.top .nav-r { flex-direction: column; align-items: stretch; }
  header.top .nav-r { margin: 0; padding: .5rem 0 0; border-left: 0; border-top: 1px solid var(--line); }
  header.top nav a { display: flex; padding: .6rem .7rem; }
  header.top .acct { margin: .3rem 0 0; }
  header.top .acct a, header.top .acct button { justify-content: center; flex: 1; }
  header.top .acct .profile { flex: 1; }
  header.top .acct .profile-btn { width: 100%; justify-content: flex-start; }
  header.top .acct .pmenu { position: static; box-shadow: none; margin-top: .3rem; }
}
@media (max-width: 34rem) { .flow { grid-template-columns: 1fr; } .brand { font-size: .98rem; } }


/* panels, lighter tints and soft gradients */
.panel { padding: 1.3rem 1.5rem; margin: 1.2rem 0; border: 1px solid var(--edge); border-radius: 18px; background: var(--surface); }
.panel > h2:first-child { margin-top: 0; }
.panel.tint, .tour { background: linear-gradient(145deg, color-mix(in srgb, var(--accent) 7%, var(--surface)), color-mix(in srgb, var(--keep) 5%, var(--surface))); border-color: color-mix(in srgb, var(--accent) 30%, var(--edge)); }
.tour { padding: 1.5rem; }
.tour-steps label { background: color-mix(in srgb, var(--surface) 80%, transparent); }
.tvbox { filter: drop-shadow(0 10px 14px #0003); }
.community { text-align: left; }
.two .panel { margin: 0; }
.two { align-items: stretch; margin: 1.2rem 0; }
.see { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 1.5rem 2.5rem; align-items: center; margin: 1.5rem 0; }
.see h2 { margin-top: 0; }
.ticks { list-style: none; padding: 0; margin: .8rem 0; }
.ticks li { position: relative; padding-left: 1.8rem; margin: .45rem 0; }
.ticks li::before { content: ""; position: absolute; left: .15rem; top: .35rem; width: .7rem; height: .4rem; border-left: 2.5px solid var(--keep); border-bottom: 2.5px solid var(--keep); transform: rotate(-45deg); }
.livestats { display: flex; flex-wrap: wrap; gap: .6rem; margin: 1rem 0 .3rem; }
.livestats > div { flex: 1 1 7rem; padding: .7rem .9rem; border-radius: 14px; background: color-mix(in srgb, var(--accent) 7%, var(--surface)); border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--edge)); }
.livestats .stat-n { font-size: 1.7rem; }
.livestats .stat-n.small, .stat-n.small { font-size: 1.15rem; line-height: 1.6; }
.livestats > div > span:last-child { display: block; color: var(--muted); font-size: .85rem; }
.tvbox.one .shot { opacity: 1; }
.facts { margin: .6rem 0 0; display: grid; grid-template-columns: 8rem minmax(0, 1fr); gap: .5rem 1.2rem; }
.facts dt { margin: 0; font-weight: 650; }
.facts dd { margin: 0; color: var(--muted); }
.promises { list-style: none; margin: 0; padding: 0; display: grid; gap: .9rem; }
.promises li { display: flex; gap: .8rem; align-items: flex-start; }
.promises svg { flex: none; width: 1.7rem; height: 1.7rem; margin-top: .1rem; }
.promises strong { display: block; }
.promises .why { display: block; color: var(--muted); font-size: .93rem; line-height: 1.5; }
.card.stat { text-align: left; }
.cats { list-style: none; margin: 0; padding: 0; display: grid; gap: .8rem; }
.cats li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .25rem .8rem; align-items: baseline; }
.cats .cnt { font-weight: 700; font-variant-numeric: tabular-nums; }
.cats .bar { grid-column: 1 / -1; }
.splitbar { display: block; height: 1.1rem; border-radius: 1rem; background: color-mix(in srgb, var(--keep) 35%, var(--raised)); overflow: hidden; }
.splitbar > span { display: block; height: 100%; background: var(--accent); transform-origin: left; animation: grow 1s ease-out both; }
.chart { max-width: 100%; }
.chart .axis { stroke: var(--line); stroke-width: 1; fill: none; }
.chart .col { fill: var(--accent); opacity: .85; transform-box: fill-box; transform-origin: bottom; animation: rise .8s ease-out both; }
.chart .spark { fill: none; stroke: var(--accent); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 100; stroke-dashoffset: 0; animation: draw 1.4s ease-out both; }
.bar > span { transform-origin: left; animation: grow 1s ease-out both; }
.cats li:nth-child(2) .bar > span { animation-delay: .1s; } .cats li:nth-child(3) .bar > span { animation-delay: .2s; }
.cats li:nth-child(4) .bar > span { animation-delay: .3s; } .cats li:nth-child(5) .bar > span { animation-delay: .4s; }
@keyframes grow { from { transform: scaleX(0); } to { transform: none; } }
@keyframes rise { from { transform: scaleY(0); } to { transform: none; } }
@keyframes draw { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) { .bar > span, .splitbar > span, .chart .col, .chart .spark { animation: none !important; } }
@media (max-width: 52rem) { .see { grid-template-columns: 1fr; } .facts { grid-template-columns: 1fr; gap: .1rem; } .facts dd { margin-bottom: .6rem; } }

/* TV pictures sit on a light backdrop so the black bezel stands out; paragraphs in panels fill the panel */
.tvfig { padding: clamp(.8rem, 3vw, 1.7rem); border-radius: 20px; background: linear-gradient(145deg, #f4f7fd, #dbe3f3 70%, #cfd9ee); border: 1px solid #c5cfe4; box-shadow: 0 8px 24px #1a1f2e26, inset 0 1px 0 #fff; }
.tvfig figcaption { color: #4a5368; }
.tvbox { filter: drop-shadow(0 12px 14px #0000004d); }
.panel p, .panel dl, .panel ul, .card p { max-width: none; }
.livestats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .6rem; }
.livestats > div { display: flex; flex-direction: column-reverse; gap: .1rem; padding: .6rem .8rem; }
.livestats > div > span:last-child { color: var(--ink); font-size: .78rem; font-weight: 650; text-transform: uppercase; letter-spacing: .04em; line-height: 1.25; }
.livestats .stat-n.small { font-size: 1.3rem; line-height: 1.3; }
@media (max-width: 40rem) {
  body { padding: 0 .85rem 1.5rem; }
  h1, .hero h1 { margin-top: .8rem; } h2 { margin: 1.3rem 0 .4rem; }
  .hero { padding: .8rem 0 .4rem; gap: .8rem; }
  .art.tv { max-width: 14rem; }
  .lead { font-size: 1.05rem; }
  .grid { grid-template-columns: 1fr 1fr; gap: .6rem; }
  .grid .card { padding: .7rem .8rem; } .grid .card:last-child:nth-child(odd) { grid-column: 1 / -1; }
  .card p { font-size: .92rem; }
  .panel { padding: 1rem; margin: .9rem 0; border-radius: 14px; }
  .flow { grid-template-columns: 1fr 1fr; gap: 1.1rem .6rem; margin: 1.2rem 0 1.5rem; }
  .step { padding: 1.2rem .7rem .8rem; gap: .35rem; border-radius: 14px; }
  .step-ico { width: 2.8rem; height: 2.8rem; }
  .step strong { font-size: .95rem; } .step .why { font-size: .82rem; line-height: 1.4; } .step .tag { font-size: .72rem; }
  .tour { padding: .8rem; gap: .8rem; margin: .8rem 0 1.2rem; }
  .tour-steps label { padding: .6rem .7rem .6rem 3rem; } .tour-steps .num { left: .6rem; top: .6rem; }
  .tour-steps .why { font-size: .82rem; }
  .tvfig { padding: .6rem; border-radius: 14px; }
  .tour .tvscroll { overflow-x: auto; max-width: 100%; }
  .see { gap: .8rem; margin: 1rem 0; }
  .livestats { gap: .4rem; } .livestats > div { padding: .45rem .5rem; } .livestats .stat-n { font-size: 1.35rem; } .livestats .stat-n.small { font-size: 1.05rem; }
  .livestats > div > span:last-child { font-size: .68rem; }
  .two { gap: .8rem; }
  .faq details { padding: 0 .8rem; } .faq summary { padding: .65rem 0; }
  .facts dd { margin-bottom: .4rem; }
  .btn { padding: .55rem 1rem; }
}

.w5 { width: 5% } .w15 { width: 15% } .w25 { width: 25% } .w35 { width: 35% } .w45 { width: 45% } .w55 { width: 55% } .w65 { width: 65% } .w75 { width: 75% } .w85 { width: 85% } .w95 { width: 95% } 

/* added 18 Dec 2026: set-up guide, developer page, transparency, handbook */
html { scroll-padding-top: 1rem; }
h2[id], h3[id], section[id] { scroll-margin-top: 1rem; }
.tvscroll:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 8px; }
.tvfig .zoom { display: block; margin-top: .4rem; }
.tvfig .zoom a { display: inline-flex; align-items: center; min-height: 2.75rem; padding: 0 .5rem; color: #2f43c4; font-weight: 600; }
.naming { margin: .8rem 0 0; padding: .6rem .9rem; border-left: 4px solid var(--accent); background: var(--raised); border-radius: 0 10px 10px 0; color: var(--ink); }
.early { border-left: 4px solid var(--warn); padding: .6rem .9rem; background: color-mix(in srgb, var(--warn) 8%, var(--surface)); border-radius: 0 10px 10px 0; }
.toc { margin: 1rem 0 1.5rem; padding: .8rem 1.1rem; border: 1px solid var(--edge); border-radius: 14px; background: var(--surface); }
.toc h2 { font-size: 1rem; margin: 0 0 .3rem; }
.toc ol, .toc ul { margin: 0; padding-left: 1.3rem; columns: 2; column-gap: 2rem; }
.toc li { break-inside: avoid; }
.toc a { display: inline-flex; align-items: center; min-height: 2rem; }
.todo { list-style: none; margin: 1rem 0; padding: 0; display: grid; gap: .7rem; }
.todo > li { position: relative; padding: .9rem 1.1rem .9rem 3.2rem; border: 1px solid var(--edge); border-radius: 14px; background: var(--surface); }
.todo > li::before { content: ""; position: absolute; left: 1rem; top: 1rem; width: 1.3rem; height: 1.3rem; border: 2px solid var(--edge); border-radius: 5px; }
.todo strong { display: block; }
.todo .gap { color: var(--muted); display: block; margin: .15rem 0 .3rem; }
.todo .do { display: block; }
.todo .do b { color: var(--keep); }
main > table, main > .scroll { max-width: none; }
table.data th, table.data td { padding: .55rem .6rem; }
table.data thead th { border-bottom: 2px solid var(--edge); font-size: .9rem; }
table.data td.n, table.data th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
table.data td .bar { min-width: 6rem; }
@media (max-width: 40rem) { table.data td .bar { min-width: 2.5rem; } table.data th, table.data td { padding: .5rem .35rem; } }
table.data caption { text-align: left; font-weight: 650; padding: .3rem 0; }
.kv { display: grid; grid-template-columns: minmax(8rem, 14rem) minmax(0, 1fr); gap: .1rem 1.2rem; margin: .8rem 0; }
.kv dt { margin: 0; padding: .45rem 0; font-weight: 650; border-top: 1px solid var(--line); }
.kv dd { margin: 0; padding: .45rem 0; color: var(--ink); border-top: 1px solid var(--line); }
.ok-dot { display: inline-block; width: .7rem; height: .7rem; margin-right: .45rem; border-radius: 50%; background: var(--keep); }
.ok-dot.bad { background: var(--block-solid); border-radius: 2px; }
.endpoint { margin: 1.4rem 0; padding: 1rem 1.2rem; border: 1px solid var(--edge); border-radius: 14px; background: var(--surface); }
.endpoint h3 { margin: 0 0 .4rem; font-size: 1.05rem; }
.endpoint h4 { margin: .9rem 0 .2rem; font-size: .92rem; }
.endpoint p, .endpoint ul { margin: .3rem 0; }
.verb { display: inline-block; min-width: 3.2rem; margin-right: .4rem; padding: .05rem .45rem; border-radius: 6px; background: var(--accent); color: var(--on-accent); font-size: .8rem; font-weight: 700; text-align: center; letter-spacing: .03em; }
.verb.post { background: var(--keep); }
pre { white-space: pre; tab-size: 2; }
pre.wrap { white-space: pre-wrap; }
.ex { margin: .5rem 0; }
.ex > summary { cursor: pointer; padding: .55rem 0; min-height: 2.75rem; font-weight: 650; }
.ex pre { margin: .2rem 0 .6rem; }
.rules { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .8rem; margin: .6rem 0 1.2rem; }
.rules > div { padding: .8rem 1rem; border: 1px solid var(--edge); border-radius: 12px; background: var(--surface); }
.rules h4 { margin: 0 0 .3rem; font-size: .9rem; text-transform: uppercase; letter-spacing: .04em; }
.rules .yes h4 { color: var(--block); } .rules .no h4 { color: var(--keep); } .rules .edge h4 { color: var(--warn); }
.rules ul { margin: 0; padding-left: 1.1rem; } .rules li { margin: .25rem 0; }
.urgent { padding: 1rem 1.2rem; border: 2px solid var(--block); border-radius: 14px; background: color-mix(in srgb, var(--block) 6%, var(--surface)); }
.urgent h3 { margin-top: 0; }
.next { margin-top: 2rem; padding-top: 1rem; border-top: 1px solid var(--line); }
.band { display: inline-block; margin-left: .4rem; padding: .05rem .55rem; border-radius: 999px; background: var(--raised); font-size: .8rem; font-weight: 600; max-width: 100%; }
.fhint { display: block; margin: .2rem 0 .8rem; color: var(--muted); font-size: .9rem; font-weight: 400; }
label + .fhint { margin-top: -.5rem; }
.form-wide { max-width: 40rem; }
.ref { font-size: 1.3rem; font-weight: 750; letter-spacing: .08em; font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; }
@media (max-width: 52rem) { .rules { grid-template-columns: 1fr; } .toc ol, .toc ul { columns: 1; } .kv { grid-template-columns: 1fr; } .kv dd { border-top: 0; padding-top: 0; } }
@media (max-width: 40rem) { .todo > li { padding: .8rem .8rem .8rem 2.8rem; } .todo > li::before { left: .8rem; } .endpoint { padding: .8rem; } pre { font-size: .8rem; padding: .7rem; } }
@media print { header.top nav, .nav-btn, .nav-open, .skip, footer.bottom .foot-cols { display: none !important; } body { max-width: none; } .todo > li::before { border-color: #000; } }
`;

// The appeal form (/appeal, when disputes are open): send an appeal, show its reference code, look one up later.
export const DISPUTE_JS = String.raw`'use strict';
(function () {
  var form = document.getElementById('dispute'), result = document.getElementById('result');
  var look = document.getElementById('lookup'), found = document.getElementById('lookup-result');
  var query = new URLSearchParams(location.search);
  var STATES = { open: 'Waiting for a reviewer.', upheld: 'Upheld: the entry was taken off the list.', dismissed: 'Dismissed: the entry stays on the list.' };
  function say(box, lines) {
    while (box.firstChild) box.removeChild(box.firstChild);
    lines.forEach(function (line) {
      var p = document.createElement(line.code ? 'strong' : 'span');
      if (line.code) p.className = 'ref';
      p.textContent = line.text;
      box.appendChild(p);
      box.appendChild(document.createElement('br'));
    });
  }
  if (form) {
    if (query.get('type') === 'video') form.elements.type.value = 'video';
    if (query.get('id')) form.elements.id.value = query.get('id');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = form.elements, body = { type: f.type.value, id: f.id.value.trim(), grounds: f.grounds.value };
      if (f.contact.value.trim()) body.contact = f.contact.value.trim();
      say(result, [{ text: 'Sending...' }]);
      fetch('/api/v1/disputes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (r.ok) {
              var ref = d.ref || d.reference || d.code;
              form.reset();
              if (ref) {
                say(result, [{ text: 'Received. Your reference code is:' }, { text: String(ref), code: true },
                  { text: 'Write it down now. It is the only way to look up the outcome, and it is not shown again.' }]);
                if (look) look.elements.ref.value = String(ref);
              } else say(result, [{ text: 'Received. A reviewer will look at it.' }]);
              result.focus();
              return;
            }
            say(result, [{ text: r.status === 404 ? 'That ID is not on the list, so there is nothing to appeal.'
              : r.status === 409 && d.error === 'already open' ? 'Not sent. Appeals about this entry are already waiting for a decision.'
              : r.status === 409 ? 'Not sent. An appeal about this entry was decided recently, and one more has already been sent.' + (d.reopens ? ' It reopens for appeals on ' + new Date(d.reopens).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) + '.' : '')
              : r.status === 429 ? 'Too many appeals from this network today. Please try again tomorrow.'
              : d.error === 'bad contact' ? 'Not sent. The contact detail is too long, or this copy of the service still needs one.'
              : d.error === 'bad grounds' ? 'Not sent. Please say why the entry is wrong, in up to 2,000 characters.'
              : 'Not sent. Check the ID: a channel ID starts with UC and has 24 characters; a video ID has 11.' }]);
          });
        })
        .catch(function () { say(result, [{ text: 'Not sent: no connection.' }]); });
    });
  }
  if (look) {
    if (query.get('ref')) look.elements.ref.value = query.get('ref');
    look.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var ref = look.elements.ref.value.trim();
      if (!ref) return;
      say(found, [{ text: 'Looking...' }]);
      fetch('/api/v1/disputes/status?ref=' + encodeURIComponent(ref), { headers: { accept: 'application/json' } })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (!r.ok) {
              say(found, [{ text: r.status === 404 ? 'No appeal has that code. Check it, or it may have been deleted (closed appeals are deleted after a year).'
                : r.status === 429 ? 'Too many look-ups. Try again later.' : 'The look-up did not work. Try again later.' }]);
              return;
            }
            var state = d.state || d.status;
            var lines = [{ text: state === 'upheld' && d.relisted === true ? 'This entry was put back on the list after your appeal was upheld. You can appeal again.' : STATES[state] || ('State: ' + String(state || 'unknown')) }];
            if (d.reasonText || d.reason || d.note) lines.push({ text: 'Reason given: ' + [d.reasonText || d.reason, d.note].filter(function (x) { return typeof x === 'string' && x; }).join('. ') });
            say(found, lines);
          });
        })
        .catch(function () { say(found, [{ text: 'The look-up did not work: no connection.' }]); });
    });
  }
})();
`;

// On every page: the phone menu button; and when this browser holds a sign-in, the header's sign-in link becomes a small profile card (initials and
// name) with a menu. The marker is a plain cookie that grants nothing; the real session cookie is HttpOnly and only the
// server reads it. The name comes from the server; a failed look-up leaves the plain Sign in link as it was.
export const SITE_JS = String.raw`'use strict';
// The phone menu: with script, a real button says whether the menu is open (the checkbox is the no-script fallback).
(function () {
  var btn = document.getElementById('nav-open'), nav = document.getElementById('nav');
  document.documentElement.className = 'js';
  if (!btn || !nav) return;
  btn.hidden = false;
  function set(open) {
    nav.className = open ? 'open' : '';
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  btn.addEventListener('click', function () { set(btn.getAttribute('aria-expanded') !== 'true'); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') { set(false); btn.focus(); }
  });
})();
(function () {
  var box = document.getElementById('acct'), link = document.getElementById('signin');
  if (!box || !link || document.cookie.split('; ').indexOf('gsb_in=1') === -1) return;
  function item(parent, text, href, onClick) {
    var a = document.createElement(href ? 'a' : 'button');
    if (href) a.href = href; else a.type = 'button';
    a.textContent = text; a.setAttribute('role', 'menuitem');
    if (onClick) a.addEventListener('click', onClick);
    parent.appendChild(a);
    return a;
  }
  function initials(name) {
    var w = String(name || '?').trim().split(/\s+/);
    return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
  }
  fetch('/admin/session', { headers: { 'x-gsb': '1' } }).then(function (r) { return r.json(); }).then(function (s) {
    if (!s.signedIn) return;
    link.remove();
    var card = document.createElement('div');
    card.className = 'profile';
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'profile-btn';
    btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
    var av = document.createElement('span'); av.className = 'avatar'; av.textContent = initials(s.displayName); av.setAttribute('aria-hidden', 'true');
    var nm = document.createElement('span'); nm.className = 'pname'; nm.textContent = s.displayName || s.username;
    var role = document.createElement('span'); role.className = 'prole'; role.textContent = s.role === 'owner' ? 'Administrator' : 'Reviewer';
    var who = document.createElement('span'); who.className = 'pwho'; who.appendChild(nm); who.appendChild(role);
    btn.appendChild(av); btn.appendChild(who);
    var menu = document.createElement('div');
    menu.className = 'pmenu'; menu.hidden = true; menu.setAttribute('role', 'menu');
    item(menu, 'Moderate', '/moderate');
    if (s.role === 'owner') item(menu, 'Reviewers', '/moderate/moderators');
    item(menu, 'Change password', '/moderate/account');
    item(menu, 'Sign out', null, function (ev) {
      ev.target.disabled = true;
      fetch('/admin/logout', { method: 'POST', headers: { 'x-gsb': '1' } })
        .then(function () { location.assign('/moderate'); }, function () { ev.target.disabled = false; });
    });
    function close() { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function (ev) { ev.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', menu.hidden ? 'false' : 'true'); });
    document.addEventListener('click', function (ev) { if (!card.contains(ev.target)) close(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { close(); btn.focus(); } });
    card.appendChild(btn); card.appendChild(menu);
    box.appendChild(card);
  }).catch(function () { });
})();

// Numbers with data-count count up from zero once, unless the visitor prefers less motion.
(function () {
  var items = document.querySelectorAll('[data-count]');
  if (!items.length || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  Array.prototype.forEach.call(items, function (el) {
    var end = Number(el.getAttribute('data-count'));
    if (!isFinite(end) || end <= 0) return;
    var t0 = null;
    function step(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / 900);
      el.textContent = String(Math.round(end * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step); else el.textContent = String(end);
    }
    el.textContent = '0';
    requestAnimationFrame(step);
  });
})();
`;

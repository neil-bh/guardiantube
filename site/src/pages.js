// SPDX-License-Identifier: GPL-3.0-only
// The GuardianTube website pages. Each page is { path, title, head, desc, body } and tools/build-site wraps it in the shared layout.
const C = require('./config.js');
const gsb = (p) => C.GSB_SITE_URL + (p || '');
const ext = (href, label) => '<a href="' + href + '" rel="noopener noreferrer">' + label + '</a>';
const next = (links) => '<p class="next"><strong>Next:</strong> ' + links.map((l) => '<a href="' + l[0] + '">' + l[1] + '</a>').join(' · ') + '</p>';
const toc = (items) => '<nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>' + items.map((i) => '<li><a href="#' + i[0] + '">' + i[1] + '</a></li>').join('') + '</ol></nav>';
const { mark } = require('../../tools/mark.js');
const svg = (cls, view, inner) => '<svg class="' + cls + '" viewBox="' + view + '" aria-hidden="true" focusable="false">' + inner + '</svg>';
const tile = '<rect class="f-tile" x="2" y="2" width="60" height="60" rx="16"/>';
const ICON = {
  download: svg('step-ico', '0 0 64 64', tile + '<path class="s-accent" fill="none" d="M32 14v24M22 29l10 10 10-10M16 48h32" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  install: svg('step-ico', '0 0 64 64', tile + '<rect class="f-surface s-accent" x="10" y="14" width="44" height="29" rx="4" stroke-width="2.5"/><path class="s-accent" d="M24 51h16M32 43v8" stroke-width="2.5" stroke-linecap="round"/><path class="s-accent" d="M32 19v13m-6-6 6 6 6-6" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'),
  open: svg('step-ico', '0 0 64 64', tile + '<rect class="f-surface s-accent" x="10" y="14" width="44" height="29" rx="4" stroke-width="2.5"/><path class="s-accent" d="M24 51h16M32 43v8" stroke-width="2.5" stroke-linecap="round"/><circle class="f-accent" cx="32" cy="25" r="5"/><path class="f-accent" d="M22 38c0-5 4.5-7 10-7s10 2 10 7z"/>'),
  age: svg('step-ico', '0 0 64 64', tile + '<path class="s-accent" d="M14 22h36M14 32h36M14 42h36" stroke-width="2.5" stroke-linecap="round"/><circle class="f-accent" cx="24" cy="22" r="5"/><circle class="f-accent" cx="40" cy="32" r="5"/><circle class="f-accent" cx="28" cy="42" r="5"/>'),
  parent: svg('step-ico', '0 0 64 64', tile + '<circle class="f-accent" cx="32" cy="23" r="8"/><path class="f-accent" d="M17 49c0-9 6.7-14 15-14s15 5 15 14z"/>'),
  review: svg('step-ico', '0 0 64 64', tile + '<rect class="f-surface s-accent" x="16" y="13" width="26" height="34" rx="4" stroke-width="2.5"/><path class="s-accent" d="M22 22h14M22 29h14M22 36h8" stroke-width="2.5" stroke-linecap="round"/><circle class="f-accent" cx="43" cy="43" r="8"/><path class="s-on" d="m39.5 43 2.5 2.5 4.5-5" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  list: svg('step-ico', '0 0 64 64', tile + '<rect class="f-surface s-accent" x="17" y="11" width="30" height="42" rx="5" stroke-width="2.5"/><path class="s-accent" d="M24 23h16M24 32h16M24 41h10" stroke-width="2.5" stroke-linecap="round"/>'),
  tv: svg('step-ico', '0 0 64 64', tile + '<rect class="f-surface s-accent" x="11" y="15" width="42" height="28" rx="4" stroke-width="2.5"/><path class="s-accent" d="M24 50h16M32 43v7" stroke-width="2.5" stroke-linecap="round"/>')
};
const heroArt = svg('art', '0 0 360 250', '<rect fill="var(--raised)" stroke="var(--line)" x="10" y="10" width="340" height="200" rx="14" stroke-width="3"/><rect fill="var(--surface)" x="24" y="24" width="312" height="172" rx="6"/>' +
  [0, 1, 2].map((c) => [0, 1].map((r) => { const x = 36 + c * 98, y = 38 + r * 74, hid = c === 1 && r === 0;
    return hid ? '<rect fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="5 4" x="' + x + '" y="' + y + '" width="88" height="50" rx="6"/><path d="M' + (x + 30) + ' ' + (y + 36) + 'L' + (x + 58) + ' ' + (y + 14) + '" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>' +
      '<rect fill="var(--line)" x="' + x + '" y="' + (y + 56) + '" width="60" height="6" rx="3"/>'
      : '<rect fill="var(--raised)" x="' + x + '" y="' + y + '" width="88" height="50" rx="6"/><path fill="var(--line)" d="M' + (x + 36) + ' ' + (y + 17) + 'v16l15-8z"/><rect fill="var(--line)" x="' + x + '" y="' + (y + 56) + '" width="' + (r ? 70 : 78) + '" height="6" rx="3"/>'; }).join('')).join('') +
  '<rect fill="var(--raised)" x="140" y="212" width="80" height="12" rx="4"/><rect fill="var(--raised)" x="108" y="224" width="144" height="12" rx="6"/>' +
  '<g transform="translate(250 134) scale(.09)">' + mark('h') + '</g>');

// GitHub sends /latest/ to the newest release, so these never name a version.
const RELEASE_URL = C.GT_REPO_URL + '/releases/latest';
const DOWNLOAD_URL = RELEASE_URL + '/download/GuardianTube.wgt';
const OLD_URL = RELEASE_URL + '/download/GuardianTube-Old-Untested.wgt';
const ANDROID_URL = RELEASE_URL + '/download/GuardianTube-AndroidTV-Untested.apk';
const ANDROID64_URL = RELEASE_URL + '/download/GuardianTube-AndroidTV-64bit-Untested.apk';
const WHICH_TV_URL = C.GT_REPO_URL + '/blob/main/docs/WHICH-TV.md';
// Samsung's own list: developer.samsung.com/smarttv/develop/specifications/tv-model-groups.html
const TV_YEARS = [
  ['Samsung, 2021 to 2026', 'Q60<b>A</b>, QN85<b>B</b>, Q60<b>C</b>, <b>C</b>U7100, S90<b>D</b>, U8000<b>F</b>', '<a href="' + DOWNLOAD_URL + '" rel="noopener noreferrer">GuardianTube.wgt</a>', '<a href="#samsung">Samsung steps</a>'],
  ['Samsung, 2017 to 2020', '<b>M</b>U6400, <b>N</b>U7100, Q60<b>R</b>, Q80<b>T</b>, <b>T</b>U7100', '<a href="' + OLD_URL + '" rel="noopener noreferrer">GuardianTube-Old-Untested.wgt</a>', '<a href="#older">Samsung steps</a> (Untested)'],
  ['Android TV or Google TV', 'Has the Google Play Store and its own remote: many Sony, TCL, Philips and Hisense TVs, and sticks and boxes', '<a href="' + ANDROID_URL + '" rel="noopener noreferrer">GuardianTube-AndroidTV-Untested.apk</a>', '<a href="#android">Android TV steps</a> (Untested)'],
  ['Samsung, 2016 or earlier', '<b>K</b>S7000, <b>J</b>U6400, <b>H</b>U7500', 'None', 'GuardianTube does not run on it'],
  ['Anything else', 'Fire TV, Roku, LG, Apple TV, phones and tablets', 'None yet', 'Fire TV, Roku, and Android phones and tablets are planned']
];
// One card for each version, the same size, so that no make of TV looks like the only one.
const DEVICES = [
  ['Samsung TV, 2021 or later', 'Tested on one TV, a 2023 model. Installed from a computer or phone.', '#samsung', 'Samsung steps'],
  ['Android TV or Google TV', '<strong>Untested.</strong> TVs, sticks and boxes with Android 7 or later, the Play Store and a remote.', '#android', 'Android TV steps'],
  ['Samsung TV, 2017 to 2020', '<strong>Untested.</strong> Older Samsung TVs need a file of their own.', '#older', 'Older Samsung steps']
];
const deviceCards = '<div class="grid devices">' + DEVICES.map((d) => '<div class="card">' + ICON.tv + '<h3>' + d[0] + '</h3><p>' + d[1] + '</p><p><a class="btn ghost" href="' + d[2] + '">' + d[3] + '</a></p></div>').join('') + '</div>';
const FIRST_START = '<strong>First-time set-up</strong> leads you through three steps: sign in with your own (parent) account, choose a PIN, and add your child';
const DEVICE_REPORT_URL = C.GT_REPO_URL + '/issues/new?template=device_support.yml';
const DISCUSS_URL = C.GT_REPO_URL + '/discussions';
const INSTALL_LINE = 'Choose your TV on the <a href="/set-up">install page</a>, download its file and follow the steps for it.';

const LIMITS = [
  ['The TV\'s own YouTube app is still there', 'The ordinary YouTube app stays installed and is not filtered. To a child it is one tile away.',
    'Lock it with the TV\'s own app lock or parental controls, if it has them (on Samsung TVs: the Apps screen, then its settings, then Lock), and change the TV\'s PIN from the factory default so the lock means something.'],
  ['The TV\'s web browser', 'A web browser on the TV (on Samsung TVs, the Internet app) can open YouTube\'s website, unfiltered.', 'Lock the browser the same way, or remove it if the TV lets you.'],
  ['Casting and voice', 'Sending a video from a phone or tablet, or asking for one by voice, may open the TV\'s own YouTube app and not GuardianTube. We have not tested which app the TV opens.',
    'Locking the TV\'s YouTube app covers this. On the child\'s own phone or tablet, use a supervised Google account.'],
  ['Other apps and inputs', 'Other video apps, games consoles and anything plugged in are outside GuardianTube altogether.', 'Use each one\'s own parental controls, or the TV\'s app lock.'],
  ['The PIN is a speed bump', 'Anyone who learns or guesses the PIN can change everything. The menus also stay unlocked for a while after the PIN is entered (you choose how long).',
    'Pick a PIN your child does not know from elsewhere, choose a short time for Stay unlocked for (under PIN security), and choose Lock now (also under PIN security) when you finish. After five wrong tries the menu locks for 1 minute, then 5, 15 and 60.'],
  ['Pause all blocks', 'This row, under Content filters, switches every block off for a limited time, for every profile. It asks for the PIN first and shows a label on screen while it runs. It ends by itself at the time shown, when the profile changes, or when the app restarts.', 'While a pause runs the row reads "Paused until" and the time, and choosing it ends the pause at once, as does the row at the top of the GuardianTube menu. Check it before you hand the remote back.'],
  ['Deleting and reinstalling the app', 'A child who can delete and reinstall apps removes the PIN and every block.', 'Lock app deleting with the TV\'s own PIN if your TV offers it.']
];
const limitsList = '<ol class="todo">' + LIMITS.map((l) => '<li><strong>' + l[0] + '</strong><span class="gap">' + l[1] + '</span><span class="do"><b>What to do:</b> ' + l[2] + '</span></li>').join('') + '</ol>' +
  '<p class="note">Menu names differ between makes, models and years, and these steps have been checked on one Samsung TV only. On another TV, look for "Lock" or "Parental controls" in its settings.</p>';

const TVS = [['tv-settings.webp', 'The GuardianTube settings menu on a TV: GuardianSupportBlock Settings, Content filters, PIN security, Backup and restore, Support and About.'],
  ['tv-sharing.webp', 'The GuardianSupportBlock menu on a TV: Enable GuardianSupportBlock is ticked; Suggest my blocks for review and Share word-hidden videos are not.'],
  ['tv-words.webp', 'The Blocked words menu on a TV: Add a word or phrase, and Review and remove words.']];
const tour = () => {
  const steps = [['Open the parent menu', 'On the remote press Up, Up, Down, Down, Left, Right, Left, Right, then your PIN. The shared list sits among your own controls, such as Content filters.'],
    ['The shared list switches', 'Enable GuardianSupportBlock is on from first start and can be switched off. Suggest my blocks for review and Share word-hidden videos are off until you turn them on.'],
    ['Keep your own rules', 'Blocked words and channels are yours and work without the shared list. A blocked word is never sent: for a word hit the TV sends only a video ID, and only if you allow it.']];
  return '<div class="tour">' + steps.map((s, i) => '<input type="radio" name="tour" id="tour' + (i + 1) + '" class="sr"' + (i === 0 ? ' checked' : '') + ' aria-label="Show screen ' + (i + 1) + ': ' + s[0] + '">').join('') +
    '<ol class="tour-steps">' + steps.map((s, i) => '<li><label for="tour' + (i + 1) + '"><span class="num" aria-hidden="true">' + (i + 1) + '</span><span><strong>' + s[0] + '</strong><span class="why">' + s[1] + '</span></span></label></li>').join('') + '</ol>' +
    '<figure class="tvfig"><div class="tvscroll" tabindex="0" role="group" aria-label="TV screen pictures"><div class="tvbox">' +
    TVS.map((t, i) => '<img class="shot sh' + (i + 1) + '" src="/assets/' + t[0] + '" width="960" height="540" alt="' + t[1] + '"' + (i ? ' loading="lazy"' : '') + ' decoding="async">').join('') +
    '<img class="frame" src="/assets/tv-frame.png" width="1000" height="645" alt=""></div></div>' +
    '<figcaption>The GuardianTube menu on a TV, captured on a computer and shown in a drawn TV frame. Pick a step to change the picture. The home screen behind the menu is a simple drawing made for this page, not a picture of YouTube.</figcaption></figure></div>';
};

const flow = '<ol class="flow" aria-label="From one parent\'s block to every app that uses the list">' + [
  ['parent', 'A parent blocks a channel', 'On their own TV. Telling other families is a separate switch (Suggest my blocks for review), off until they turn it on.'],
  ['review', 'A person reviews it', 'A volunteer reviewer checks the report against the guidelines. Reports never list anything by themselves.'],
  ['list', 'It joins the shared list', 'A small file of channel and video IDs, each with a category, kept by GuardianSupportBlock.'],
  ['tv', 'Apps that use the list hide it', 'GuardianTube hides listed entries in the categories a parent has left on. Any category, or the whole list, can be switched off.']]
  .map((s, i) => '<li class="step s' + (i + 1) + '"><span class="num" aria-hidden="true">' + (i + 1) + '</span>' + ICON[s[0]] + '<strong>' + s[1] + '</strong><span class="why">' + s[2] + '</span></li>').join('') + '</ol>';

const presets = '<p>An age preset is a starting point, not an age rating. It does three things: it chooses which categories of the shared list apply, it switches Shorts on or off, and it adds a short list of starter words that hide videos with those words in the title. ' +
  'The starter words are a few obvious ones, not a safety net. You can read and remove them under Blocked words. The preset applies to the Default profile as well as to a child\'s own. ' +
  'A category such as <strong>Violence &amp; horror</strong> hides the listed entries in that category: it does not recognise violent videos by itself. YouTube\'s supervised account does the age rating.</p>' +
  '<div class="scroll"><table class="data"><caption>The three age presets</caption><thead><tr><th scope="col">Preset</th><th scope="col">Shared list categories</th><th scope="col">Shorts</th></tr></thead><tbody>' +
  '<tr><th scope="row">Under 9</th><td>All five</td><td>Hidden</td></tr><tr><th scope="row">9 to 12</th><td>All five</td><td>Shown</td></tr>' +
  '<tr><th scope="row">13 and over</th><td>All except Bad language &amp; crude humour</td><td>Shown</td></tr></tbody></table></div>';

const pages = [];
pages.push({ path: '/', title: 'GuardianTube', head: 'Parental controls for YouTube', hero: true,
  desc: 'GuardianTube is a free app that hides the YouTube channels, videos and words you block, with a profile for each child.',
  body: '<div class="hero"><div class="hero-text"><h1>Hide the YouTube channels and videos you do not want your child to see</h1>' +
    '<p class="lead">GuardianTube is a free app that shows YouTube with what you block left out: channels, single videos, words in titles and, if you choose, Shorts.</p>' +
    '<p><a class="btn" href="/set-up">Download and install</a><a class="btn ghost" href="/how-it-works">How it works</a></p></div>' + heroArt + '</div>' +
    '<h2>The short answers</h2><div class="grid">' +
    '<div class="card"><h3>Who is it for?</h3><p>Parents and guardians of a child who has outgrown YouTube Kids but is not ready for the whole of YouTube, even on a supervised account.</p></div>' +
    '<div class="card"><h3>Which devices?</h3><p>Smart TVs. <a href="/set-up#samsung">Samsung TVs from 2021</a> (tested on one TV), <a href="/set-up#android">Android TV and Google TV</a> (untested), and <a href="/set-up#older">Samsung TVs from 2017 to 2020 (untested)</a>. Android phones and tablets, Fire TV, Roku and others are planned.</p></div>' +
    '<div class="card"><h3>What does it cost?</h3><p>Nothing. No charge, no adverts, no paid version, and no account for your family.</p></div>' +
    '<div class="card"><h3>Can I install it today?</h3><p>Yes. ' + INSTALL_LINE + '</p></div></div>' +
    '<h2>What it does</h2><div class="grid">' +
    '<div class="card"><h3>Your own blocks</h3><p>Hold OK on a video to block its channel, or add a word to hide every video with that word in the title. These stay on your TV and need nothing from anyone.</p></div>' +
    '<div class="card"><h3>A shared list, if you want it</h3><p>GuardianTube can also hide what GuardianSupportBlock lists: channels and videos that other parents reported and a volunteer reviewer checked. You can switch off any category, or the whole list, at any time.</p></div>' +
    '<div class="card"><h3>A speed bump, not a lock</h3><p>It works inside GuardianTube only. The TV\'s own YouTube app and web browser are not filtered unless you lock them: the <a href="/guide#limits">lock-down checklist</a> shows how.</p></div></div>' +
    '<p class="next"><strong>Next:</strong> <a href="/set-up">Install</a> · <a href="/for-parents">For parents</a> · <a href="/guide">User guide</a> · <a href="/faq">FAQ</a></p>' });

pages.push({ path: '/how-it-works', title: 'How it works', desc: 'How GuardianTube hides what you block, and how the optional shared block list from GuardianSupportBlock works.',
  body: '<p class="lead">From one parent\'s block to every app that uses the list, in four steps.</p>' + flow +
    '<h2>What it looks like on the TV</h2><p>The shared list is one row in the parent menu, next to your own controls.</p>' + tour() +
    '<div class="two"><div class="panel tint"><h2>Your privacy</h2><ul><li><strong>No accounts for families, no names.</strong> The app makes a random install code for itself.</li>' +
    '<li><strong>Never a watch history.</strong> Of your blocks, only one you choose to share is sent.</li><li><strong>An anonymous count.</strong> Once a day the TV says that it is in use, and once a month which features are on, to help improve the app. No ID, and you can switch it off.</li><li><strong>Your words stay readable only to you.</strong> A blocked word is never sent in readable form: for a word hit the TV sends only the video ID, and a backup is encrypted on the TV with a key the service never holds.</li></ul>' +
    '<p class="note"><a href="/privacy">Read exactly what leaves the TV, and when</a></p></div>' +
    '<div class="panel"><h2>What it cannot do</h2><p>It is a speed bump, not a lock. A new channel will not be on the list yet, and the app does not judge videos by itself. Other YouTube apps and the TV\'s web browser are not filtered unless you lock them. Keep a supervised Google account (Family Link) on, and keep talking with your children about what they watch.</p>' +
    '<p>Think a listing is wrong? ' + ext(gsb('/appeal'), 'How to contest it') + ' on the GuardianSupportBlock site.</p>' +
    '<p><a class="btn" href="/guide#limits">The lock-down checklist</a><a class="btn ghost" href="/faq">Read the FAQ</a></p></div></div>' +
    '<p>The service behind the shared list has its own site: ' + ext(gsb('/guidelines'), 'what can be listed') + ', ' + ext(gsb('/transparency'), 'what reviewers have done') + ' and ' + ext(gsb('/apply'), 'how to become a reviewer') + '.</p>' });

pages.push({ path: '/for-parents', title: 'For parents', desc: 'GuardianTube for parents and guardians in plain words: what it hides, what your child sees, and how to get going.',
  body: '<p class="lead">The short version, in plain words.</p><div class="grid">' +
    '<div class="card"><h2>What is it?</h2><p>A YouTube app on your TV that leaves out what you block.</p></div>' +
    '<div class="card"><h2>What does my child see?</h2><p>A blocked video is hidden, or covered with "Blocked by GuardianTube", and will not play.</p></div>' +
    '<div class="card"><h2>What do you know about me?</h2><p>Very little, and never your name. <a href="/privacy">Exactly what is kept</a>.</p></div></div>' +
    '<div class="two"><div class="panel tint"><h2>It hides</h2><ul><li>What you block yourself: channels, single videos and words in titles.</li><li>What is on the shared list, in the categories you leave on.</li><li>Shorts, if you choose.</li></ul>' +
    '<p>It is one helpful layer, next to a supervised Google account (Family Link) and talking with your child. It is not a lock.</p></div>' +
    '<div class="panel"><h2>You are in control</h2><ul><li>Every switch can be turned off at any time.</li><li>Sharing is off until you turn it on.</li><li>The app works fully without the shared list.</li></ul></div></div>' +
    '<p>Who decides what goes on the shared list? A person. Reports from parents only start a review, and ' + ext(gsb('/guidelines'), 'public guidelines') + ' say what can be listed.</p>' +
    '<p><a class="btn" href="/set-up">Download and install</a><a class="btn ghost" href="/guide">User guide</a><a class="btn ghost" href="/faq">FAQ</a></p>' });

pages.push({ path: '/set-up', title: 'Install GuardianTube', head: 'Download and install', desc: 'Download GuardianTube for your TV and install it, step by step: Samsung TVs, Android TV and Google TV.',
  body: '<p class="lead">Each make of TV has its own file and its own steps. Choose yours to begin.</p>' +
    '<h2 id="devices">Choose your TV</h2>' + deviceCards +
    '<p class="note">Not sure? <a href="#which">How to tell which TV you have</a>. Every file is free and comes straight from ' + ext(RELEASE_URL, 'the latest release on GitHub') + ', which also lists what is new. The files are for TVs, not for phones or tablets.</p>' +
    '<h2>How it goes, on every TV</h2>' +
    '<ol class="big3"><li><span class="num" aria-hidden="true">1</span>' + ICON.download + '<strong>Download</strong><p>Save the <a href="#which">file for your TV</a> on a computer or phone.</p></li>' +
    '<li><span class="num" aria-hidden="true">2</span>' + ICON.install + '<strong>Install</strong><p>Send it to the TV with a free tool: <a href="#samsung">Samsung</a> or <a href="#android">Android TV</a>.</p></li>' +
    '<li><span class="num" aria-hidden="true">3</span>' + ICON.age + '<strong>Open and set up</strong><p>Sign in, choose a PIN and add your child.</p></li></ol>' +
    '<h2 id="which">Which TV do I have?</h2>' +
    '<ul><li><strong>Android TV or Google TV:</strong> the TV, stick or box has the Google Play Store. In Settings, open System or Device Preferences, then About, and find the Android TV OS version: it must be 7 or later.</li>' +
    '<li><strong>Samsung:</strong> open Settings, then Support, then About This TV, and find the model code, such as QE50<strong>Q60C</strong>AUXXU. Skip the first two letters and the screen size, then match the rest to the table. The bold letter shows the year.</li></ul>' +
    '<div class="scroll"><table class="data whole"><caption>Which file to install</caption><thead><tr><th scope="col">Your TV</th><th scope="col">Looks like</th><th scope="col">File</th><th scope="col">How to install</th></tr></thead><tbody>' +
    TV_YEARS.map((r) => '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' +
    '<p class="note">Not sure, or your TV is not like these? See the ' + ext(WHICH_TV_URL, 'full guide on GitHub') + '.</p>' +
    '<h2 id="samsung">Samsung TVs, 2021 or later</h2><p>Samsung TVs take the file from a free tool called ' + ext(C.APPS2SAMSUNG_URL, 'Apps2Samsung') + '.</p>' +
    '<p><a class="btn" href="' + DOWNLOAD_URL + '" rel="noopener noreferrer">Download for Samsung TVs</a></p><ol class="steps">' +
    '<li><strong>Download the file</strong> above, GuardianTube.wgt, on the computer or phone you will install from. It must be on the same home network as the TV.</li>' +
    '<li><strong>Get Apps2Samsung on the same computer or phone.</strong> It is free and runs on Windows, Mac, Linux, Android and iPhone: ' + ext(C.APPS2SAMSUNG_URL + '#get-it', 'how to get Apps2Samsung') + '.</li>' +
    '<li><strong>Turn on Developer Mode on the TV.</strong> Samsung TVs only take apps from outside their own store in this mode: ' + ext(C.APPS2SAMSUNG_URL + '/wiki/FAQ#-how-to-enable-developer-mode-on-your-tv', 'how to turn it on') + '.</li>' +
    '<li><strong>Install.</strong> Open Apps2Samsung, pick your TV, choose the file you saved and press Install. The first time, it asks you to sign in to your Samsung account, to make the certificate the TV needs.</li>' +
    '<li><strong>Open it.</strong> Restart the TV, then open GuardianTube from the TV\'s apps. On a new TV, ' + FIRST_START + '.</li></ol>' +
    '<p>Stuck on steps 2 to 4? Those belong to Apps2Samsung, a separate project with its own ' + ext(C.APPS2SAMSUNG_URL + '/wiki/FAQ', 'help page') + '.</p>' +
    '<div class="card warn" id="older"><h2>Older Samsung TVs, 2017 to 2020: Untested</h2>' +
    '<p>There is a separate version for Samsung TVs from 2017 to 2020 (Tizen 3 to 5.5). <strong>It is untested: it has only been tried in old web browsers on a computer, never on a real TV.</strong> It may not install, start or play videos, so check that it blocks what you expect before a child uses it.</p>' +
    '<p>If you have one of these TVs, you are very welcome to try it and tell us how it went, good or bad. Install it with <a href="#samsung">the same steps</a>, using this file instead.</p>' +
    '<p><a class="btn ghost" href="' + OLD_URL + '" rel="noopener noreferrer">Download the untested version</a>' +
    '<a class="btn ghost" href="' + DEVICE_REPORT_URL + '" rel="noopener noreferrer">Tell us how it went</a></p>' +
    '<p class="note">The report form is on GitHub and is public, so leave out names and your PIN. To ask something first, use ' + ext(DISCUSS_URL, 'Discussions') + '.</p></div>' +
    '<div class="card warn" id="android"><h2>Android TV and Google TV: Untested</h2>' +
    '<p>There is a version for TVs, sticks and boxes that run Android TV or Google TV (Android 7 or later) and have a remote. <strong>It is untested: it has only run in Google\'s TV simulators, never on a real TV.</strong> It may not install, start or play videos, so check that it blocks what you expect before a child uses it. It is not for phones or tablets.</p>' +
    '<ol class="steps"><li>On the TV, install the free app <strong>Send Files to TV</strong> from the Play Store, and put the same app on your phone or computer.</li>' +
    '<li>On the phone or computer, download the file below and send it to the TV.</li>' +
    '<li>Open the file on the TV. If the TV asks, allow that app to install unknown apps, then choose Install. If the TV refuses the file, try the 64-bit one.</li>' +
    '<li>Open GuardianTube. ' + FIRST_START + '.</li></ol>' +
    '<p><a class="btn ghost" href="' + ANDROID_URL + '" rel="noopener noreferrer">Download the untested version</a>' +
    '<a class="btn ghost" href="' + ANDROID64_URL + '" rel="noopener noreferrer">64-bit file</a>' +
    '<a class="btn ghost" href="' + DEVICE_REPORT_URL + '" rel="noopener noreferrer">Tell us how it went</a></p>' +
    '<p class="note">Testers are very welcome, whether it works or not. The report form is on GitHub and is public, so leave out names and your PIN. To ask something first, use ' + ext(DISCUSS_URL, 'Discussions') + '. When you have finished setting up, turn unknown apps off again.</p></div>' +
    '<h2 id="settings">After the set-up, on every TV</h2><p>Choose <strong>Choose what is allowed</strong> and pick an age preset for your child. The strictest rules and the shared list are on from the start. The <a href="/guide">user guide</a> explains each setting.</p>' +
    '<h2 id="update">Updating</h2><p>Download the new file for your TV and install it over the old one, in the same way as the first time. Your PIN and blocks should stay as they are, but <a href="/guide#backup">make a backup</a> first to be safe.</p>' +
    '<ul><li><strong>Samsung:</strong> use the same computer or phone as before, and restart the TV afterwards. From a different one, the TV may refuse until you delete the old app, which also clears its settings.</li>' +
    '<li><strong>Android TV or Google TV:</strong> any phone or computer will do.</li></ul>' +
    '<div class="card warn"><h2>One more thing</h2><p>The TV\'s own YouTube app is still there, and a child can open it. The <a href="/guide#limits">lock-down checklist</a> shows how to lock it, and takes a few minutes.</p></div>' +
    '<p class="note">Tested on one Samsung TV (a 2023 model running Tizen 9); other models are untested. The app sends an anonymous count of TVs in use and which features are on, with no ID, to help improve it. You can switch it off: <a href="/privacy#counts">what is sent</a>.</p>' +
    next([['/guide', 'User guide'], ['/for-parents', 'For parents'], ['/faq', 'FAQ']]) });

pages.push({ path: '/guide', title: 'User guide', desc: 'Using GuardianTube day to day: the parent menu, age presets, blocking as you go, the lock-down checklist, what your child sees, the PIN and backups.',
  body: '<p class="lead">How to run and change GuardianTube once it is set up. <a href="/set-up">Download and install</a> comes first.</p>' +
    toc([['menu', 'Open the parent menu and choose a PIN'], ['presets', 'What the age presets do'], ['blocking', 'Blocking as you go'], ['profiles', 'Your child\'s profile'], ['limits', 'The lock-down checklist'], ['child', 'What your child sees'], ['pin', 'If you forget the PIN'], ['backup', 'Back up your blocks']]) +
    '<h2 id="menu">Open the parent menu and choose a PIN</h2><p>Sign in to YouTube with your own (parent) account first: only an adult\'s account can choose the PIN. On a child\'s account, or a signed-out TV, the app says that the parent profile has to set it. ' +
    'On a new TV, <strong>First-time set-up</strong> leads you through this. Later, to open the parent menu, press Up, Up, Down, Down, Left, Right, Left, Right on the remote. The button sequence is not a secret: the PIN is what keeps children out. ' +
    'A PIN is 4 digits, chosen on a number pad on the screen, so it works with any remote. Pick one your child does not know from elsewhere, and enter it out of their sight.</p>' +
    '<h2 id="presets">What the age presets do</h2>' + presets +
    '<h2 id="blocking">Blocking as you go</h2><p>Hold OK on any video to open a small menu with <strong>Block</strong> for its channel and <strong>Block a word</strong>. Both ask for the PIN; after that, more blocks need none for the <strong>Stay unlocked for</strong> time. This is how most of your blocking will happen.</p>' +
    '<p>In the parent menu: <strong>Content filters</strong> holds the <strong>Age preset</strong>, <strong>Categories to block</strong>, <strong>Blocked words</strong>, <strong>Blocked channels</strong>, <strong>Enable Shorts</strong> and <strong>Pause all blocks</strong>. ' +
    '<strong>PIN security</strong> holds <strong>Stay unlocked for</strong>: the menus stay open that long after the PIN or your last choice in them, so choose a short time. <strong>Lock now</strong> closes them at once. <strong>PIN to relax a profile</strong>, off until you turn it on, keeps the stricter rules when somebody switches to a less strict profile, until the PIN is entered. <strong>PIN to open a parent\'s profile</strong>, also off until you turn it on, asks for the PIN before your own profile, or watching as a guest, opens. ' +
    'On your own profile, <strong>Parents\' profiles</strong> under <strong>Content filters</strong> can be set to <strong>Nothing blocked</strong>: no filter and Shorts on, for parents\' profiles only, and always behind the PIN. ' +
    '<strong>GuardianSupportBlock Settings</strong> holds <strong>Enable GuardianSupportBlock</strong>, which is on from first start, and two optional switches that are off until you turn them on: <strong>Suggest my blocks for review</strong> and <strong>Share word-hidden videos</strong>. The words themselves are never sent in readable form. <strong>Share usage anonymously</strong>, under <strong>About GuardianTube</strong>, is on until you turn it off: at most once a day it tells us that a TV is in use, and once a month which features are on. It starts the day after you first open the app on your own profile. <a href="/privacy#counts">What is sent</a>.</p>' +
    '<h2 id="profiles">Your child\'s profile</h2><p>Add your child\'s profile on the TV\'s Who\'s watching screen, with their supervised Google account if they have one. On a Samsung TV, choose YouTube\'s <strong>Sign in with your remote</strong> and type your child\'s email address and password on the screen: a phone may offer only your own accounts. Then give that profile its own age preset. When you finish, choose <strong>Lock now</strong> under <strong>PIN security</strong> before you hand the remote back.</p>' +
    '<h2 id="limits">The lock-down checklist: what it does not stop, and what to do about each</h2><p>GuardianTube only works inside its own app, and its PIN is a speed bump. Go through these once.</p>' + limitsList +
    '<h2 id="child">What your child sees</h2><ul><li>A blocked channel or video is hidden from lists, or its tile is covered with the words "Blocked by GuardianTube".</li>' +
    '<li>A blocked video that is opened another way does not play, and says "Blocked by GuardianTube".</li>' +
    '<li>Holding OK on a video shows the Block rows to anyone. Choosing one asks for the PIN.</li>' +
    '<li>Nothing on the TV says who reported a channel, why it was listed, or that a shared list exists, outside the PIN-locked parent menu.</li></ul>' +
    '<p>It is worth telling an older child plainly that some things are blocked and why. A filter they understand works better than one they are trying to beat.</p>' +
    '<h2 id="pin">If you forget the PIN</h2><p>There is no reset question and nobody can look the PIN up: it never leaves the TV, and it is not in the backup. A PIN is 4 digits, at least 3 of them different, and is not a run such as 1234 or 2580. After five wrong tries the menu locks for 1 minute, then 5, 15 and 60.</p>' +
    '<ol class="steps"><li>Delete GuardianTube from the TV and install it again. This clears the PIN and every block on that TV.</li>' +
    '<li>Sign in to YouTube with your own (parent) account, open the parent menu and choose a new PIN.</li>' +
    '<li>If backup was on: <strong>Backup and restore</strong>, then <strong>Restore from a backup code</strong>, and enter the code you wrote down.</li></ol>' +
    '<h2 id="backup">Back up your blocks</h2><p>Backup is optional and off until you turn it on. Under <strong>Backup and restore</strong>:</p><ul>' +
    '<li><strong>Turn on backup</strong> shows a backup code. Write it on paper and keep it away from the TV. <strong>Show my backup code</strong> shows it again.</li>' +
    '<li><strong>Back up after every change</strong> keeps the backup current; <strong>Back up now</strong> does it once.</li>' +
    '<li><strong>Restore from a backup code</strong> brings your blocked channels, videos and filter settings back, on this TV or another. The PIN is never in the backup.</li>' +
    '<li><strong>Delete backup</strong> removes it from the service.</li></ul>' +
    '<p>The TV encrypts the backup before it is sent, and the code never leaves the TV, so nobody else can read your backup or recover a lost code. A backup that is not used for 13 months is deleted.</p>' +
    next([['/set-up', 'Install'], ['/for-parents', 'For parents'], ['/faq', 'FAQ'], ['/privacy', 'Privacy']]) });

const QA = [
  ['What is the difference between GuardianTube and GuardianSupportBlock?', 'GuardianTube is the app you use. GuardianSupportBlock is a separate, community-driven service with a shared block list that GuardianTube, and other apps, can use. Each has its own repository and its own website. You can use the app without the list.'],
  ['What exactly is GuardianTube?', 'An unofficial YouTube app for smart TVs, with parental controls added. It is a fork of ' + ext(C.UPSTREAM_URL, 'TizenTube') + ', an open-source YouTube app by reisxd and contributors. On Android TV and Google TV it runs inside ' + ext('https://github.com/reisxd/TizenTubeCobalt', 'TizenTube Cobalt') + ', from the same author. If you do not need parental controls, use those instead. You sign in to YouTube inside it as in the ordinary app. The TV\'s own YouTube app stays installed and untouched, so <a href="/guide#limits">lock it</a>. Unofficial apps are outside YouTube\'s terms of service, and it may stop working when YouTube changes something.'],
  ['Can I install it today?', 'Yes, on the TVs below. ' + INSTALL_LINE],
  ['Do I need an account?', 'No. Families have no accounts and there is no sign-up. The app makes a random install code for itself.'],
  ['Is it free?', 'Yes. No charge, no adverts and no paid version. It is a volunteer project that costs very little to run.'],
  ['Which devices does it work on?', 'Smart TVs, with a separate file for each kind: <a href="/set-up#samsung">Samsung TVs from 2021 or later</a>, tested on one TV, so other models may behave differently; <a href="/set-up#android">Android TV and Google TV</a>, untested; and <a href="/set-up#older">Samsung TVs from 2017 to 2020, untested</a>. Android phones and tablets, Fire TV, Roku and others are planned; until then it does not run on them.'],
  ['Who decides what is on the shared list?', 'A person. Reports from parents only go into a queue. A volunteer reviewer looks at each one and decides, following the ' + ext(gsb('/guidelines'), 'guidelines') + '. Nothing is listed automatically.'],
  ['Will it block everything unsuitable?', 'No. New channels and videos appear all the time, and the app does not judge videos by itself. It helps, but it is not a lock. Keep a supervised Google account (Family Link) on too, and see <a href="/guide#limits">what it does not stop</a>.'],
  ['What do the age presets do?', 'They choose which categories of the shared list apply, switch Shorts on or off, and add a few starter words that hide videos by title. They are a starting point, not an age rating. <a href="/guide#presets">The user guide</a> has the table.'],
  ['A video is hidden, but I think it is fine. What do I do?', 'If it was your own block or blocked word, remove it under Content filters. If the shared list hides it, you can switch off that category, or the whole shared list. You can also ' + ext(gsb('/appeal'), 'contest the listing') + ' on the GuardianSupportBlock site.'],
  ['What gets sent when I share a block?', 'The channel or video ID, a category, the app name and version, and the app\'s random install code. Never a word you blocked, a title, a profile name or what your family watches. The <a href="/privacy">privacy page</a> has the full list.'],
  ['Does the app contact anyone when sharing is off?', 'Yes, for up to three things: it checks for a newer shared list when it starts and about every 15 minutes while it is on, it asks this website for the newest GuardianTube version number (a tiny file, at most every 12 hours; a parent can switch that off in Settings, GuardianTube Settings), and it sends an anonymous count at most once a day (with which features are on, once a month), starting the day after a parent first opens the app on their own profile (<a href="/privacy#counts">what is in it</a>; it can be switched off). None of these carries an install code, but like any web request it shows the service a network address and a time. Nothing else is sent unless you switch sharing or backup on.'],
  ['Can you see what my children watch?', 'No. The app never sends a watch history. If you switch on <strong>Share word-hidden videos</strong>, it sends the ID of a video that one of your blocked words hid, which can include a video your child tried to open. The words themselves are never sent in readable form.'],
  ['What happens if I forget the PIN?', 'Nobody can look it up or reset it: it never leaves the TV. Delete the app and install it again. That clears the PIN and your blocks, and you can bring the blocks back with your backup code if backup was on. <a href="/guide#pin">More in the user guide</a>.'],
  ['What does "Pause all blocks" do?', 'It switches every block off for a limited time, for every profile, for example while an adult watches. It asks for the PIN first, and it can be ended at once from the GuardianTube menu.'],
  ['Who runs this?', C.AUTHOR + ' makes GuardianTube. Contact: <a href="mailto:' + C.CONTACT_EMAIL + '">' + C.CONTACT_EMAIL + '</a>. The code is on ' + ext(C.GT_REPO_URL, 'GitHub') + '.'],
  ['Can I help?', 'Yes. To review what parents report, see ' + ext(gsb('/apply'), 'how to become a reviewer') + ' on the GuardianSupportBlock site. To work on the app, see <a href="/for-developers">for developers</a>.']
];
pages.push({ path: '/faq', title: 'Questions and answers', head: 'FAQ', desc: 'Answers about GuardianTube: cost, which TVs, installing, privacy, the PIN and who decides what is listed.',
  body: '<p class="lead">Short answers to the things people ask most.</p><div class="faq">' + QA.map((q) => '<details><summary>' + q[0] + '</summary><p>' + q[1] + '</p></details>').join('') + '</div>' +
    '<p>Still stuck? Write to <a href="mailto:' + C.CONTACT_EMAIL + '">' + C.CONTACT_EMAIL + '</a>.</p>' });

pages.push({ path: '/privacy', title: 'Privacy', desc: 'What the GuardianTube app sends, when, and what never leaves your TV.',
  body: '<p class="lead">What leaves your TV, and when. This website sets no cookies, has no adverts or analytics and loads nothing from other sites. The app sends an anonymous count of TVs in use and which features are on, which you can switch off.</p>' +
    '<p>GuardianTube is made by ' + C.AUTHOR + '. For any question about your information, write to <a href="mailto:' + C.CONTACT_EMAIL + '">' + C.CONTACT_EMAIL + '</a>. This notice has not had a legal review.</p>' +
    '<h2>What the app sends</h2><div class="scroll"><table class="data"><caption>Everything the GuardianTube app sends to this website and to the GuardianSupportBlock service</caption><thead><tr><th scope="col">What</th><th scope="col">When</th><th scope="col">What is sent</th></tr></thead><tbody>' +
    '<tr><th scope="row">List check</th><td>Always: when the app starts and about every 15 minutes while it is on, even with all sharing off</td><td>A request for the list file. No install code, nothing about your family.</td></tr>' +
    '<tr><th scope="row">Version check</th><td>On by default: when the app starts and when it wakes, at most every 12 hours. A parent can switch it off: Settings, GuardianTube Settings, About GuardianTube, Check for updates automatically</td><td>A request to this website for one tiny file holding the newest version number. No install code, nothing about your family. It only tells a parent that an update exists; it never installs anything.</td></tr><tr><th scope="row">A report</th><td>Only with <strong>Suggest my blocks for review</strong> on, when you block or unblock</td><td>The install code, a channel ID or video ID, a category, the app name and version</td></tr>' +
    '<tr><th scope="row">Anonymous count</th><td>On by default, at most once a day, starting the day after a parent first opens the app on their own profile. The app says so, and a parent can switch it off at any time, in Settings, GuardianTube Settings, About GuardianTube, <strong>Share usage anonymously</strong></td><td>The app name and version, the TV\'s software version, and whether this is the TV\'s first count ever, this week or this month. No install code, nothing about your family.</td></tr>' +
    '<tr><th scope="row">Feature counts</th><td>Part of <strong>Share usage anonymously</strong>, once a month. On a TV set up before version 1.2.0 it stays off until a parent switches that row off and on again (unless Share feature counts was on)</td><td>Yes or no for sharing, blocked words, backup and Shorts hiding, and roughly how many blocks the TV has (none, 1 to 9, 10 to 49, 50 or more). Never the words or the channels.</td></tr>' +
    '<tr><th scope="row">A word-hidden video</th><td>Only with <strong>Share word-hidden videos</strong> on</td><td>The install code and the 11-character video ID. Never the word.</td></tr>' +
    '<tr><th scope="row">A backup</th><td>Only with backup on</td><td>Your blocks and filter settings, including your blocked words and the allowed channels and videos on each profile, encrypted on the TV, and an identifier derived from your backup code. Never the PIN or the install code.</td></tr></tbody></table></div>' +
    '<p>Never sent in readable form: a blocked word (a word hit sends only the video ID; a backup holds the words, encrypted on the TV with a key the service never has). Never sent at all: a video title, a profile name, your PIN, watch history, a search, or free text. Families have no accounts.</p>' +
    '<h2 id="counts">Anonymous counts</h2><p>We count how many TVs use GuardianTube, which versions, and which features are on, for one purpose: to decide what to fix and improve. The TV itself remembers when it was last counted and sends no ID, so the service can only add one to a few totals. It keeps no record of any one TV. ' +
    'Like any web request, the message shows the service a network address; it is not stored with the counts (a scrambled form of it is kept apart from them for about 2 days, only to stop false counts). The counts are not sold or shared, and only the owner of the service sees them. They never include what was watched or searched for, which channels, videos or words are blocked, or a profile name.</p>' +
    '<h2>What the service keeps</h2><p>The service that receives these requests is GuardianSupportBlock. How long it keeps each thing, and how reviewers and their accounts are handled, is in its own privacy notice: ' + ext(gsb('/privacy'), 'GuardianSupportBlock privacy') + '.</p>' +
    '<h2>Other services involved</h2><ul><li><strong>YouTube and Google.</strong> GuardianTube shows YouTube, so the TV talks to YouTube as the ordinary app does, under the account you sign in with and Google\'s own privacy policy. GuardianTube does not handle your Google password.</li>' +
    '<li><strong>TizenTube</strong>, the app GuardianTube is a fork of, has features of its own, some of which ask other servers about the video being played, for example SponsorBlock and DeArrow. They can be switched off in TizenTube Settings on the TV, behind the same PIN. The TizenTube version inside is fixed; a new one comes with a GuardianTube update.</li></ul>' +
    '<h2>Your choices</h2><ul><li>Leave sharing off: the app works fully without it, and only the list check, the version check and the anonymous count are sent. The last two can be switched off in Settings.</li><li>Switch off <strong>Share usage anonymously</strong> at any time: both counts stop. Nothing else in the app changes.</li><li>Switch sharing off at any time. Unblocking a channel withdraws its report.</li><li>Choose <strong>Delete backup</strong> on the TV to remove a backup at once.</li></ul>' });

pages.push({ path: '/for-developers', title: 'For developers', desc: 'Build GuardianTube from source, build the TV package, contribute, and find the GuardianSupportBlock API documentation.',
  body: '<p class="lead">GuardianTube is open source under ' + C.LICENCE + '. Source: ' + ext(C.GT_REPO_URL, 'the GuardianTube repository') + ', a fork of ' + ext(C.UPSTREAM_URL, 'TizenTube') + ' by reisxd and contributors that keeps its history.</p>' +
    '<h2>Install from source</h2><pre><code>git clone ' + C.GT_REPO_URL + '.git\ncd guardiantube\ntools/check          # the gate: syntax, invariants, all tests\ntools/build          # writes dist/userScript.js</code></pre>' +
    '<p>You need Node 22.13 or newer, Python 3, <code>curl</code>, <code>sha256sum</code> and <code>zip</code>.</p>' +
    '<h2>Build the TV packages</h2><p><strong>Samsung:</strong> <code>tools/build-standalone</code> builds TizenTube from the source in the repository, with GuardianTube in front, into an unsigned <code>dist/GuardianTube.wgt</code> (add <code>--old</code> for the untested package for 2017 to 2020 TVs). ' + ext(C.APPS2SAMSUNG_URL, 'Apps2Samsung') + ' installs it on a TV and signs it for you.</p>' +
    '<p><strong>Android TV and Google TV (untested):</strong> <code>tools/build-android arm</code> or <code>arm64</code> puts the same script inside TizenTube Cobalt and writes an APK. It needs the Android SDK; the notes are in <code>clients/android/</code>.</p>' +
    '<h2>Other platforms</h2><p>The filter engine in <code>core/</code> is platform-neutral. The repository has clients for Samsung TVs and, untested, for Android TV and Google TV. Fire TV, Roku, phones and tablets are planned. A client for another platform is a welcome contribution.</p>' +
    '<h2>Contribute</h2><p>Read <code>CONTRIBUTING.md</code> and <code>CODE_OF_CONDUCT.md</code> in the repository, run <code>tools/check</code> before you send a change, and use the issue templates for bugs and ideas. To report a security problem privately, see <code>SECURITY.md</code> or write to <a href="mailto:' + C.CONTACT_EMAIL + '">' + C.CONTACT_EMAIL + '</a>.</p>' +
    '<h2>The shared list and its API</h2><p>The block list is a separate project, GuardianSupportBlock, with its own website, ' + ext(gsb('/api-docs'), 'API documentation') + ' and open data.</p>' });

// The Sponsor page. A function of the config so a test can try a funding address; the button shows only for a non-empty https address.
// Markup and classes match the GuardianSupportBlock sponsor page; the styling is the SPONSOR-PAGE block in style.css.
const heartPath = (cx, cy, k) => {
  const f = (x, y) => (cx + x * k).toFixed(1) + ' ' + (cy + y * k).toFixed(1);
  return 'M' + f(0, 4) + 'C' + f(-6, -1) + ' ' + f(-6, -6) + ' ' + f(-3, -6) + 'C' + f(-1.5, -6) + ' ' + f(0, -4.5) + ' ' + f(0, -4.5) +
    'C' + f(0, -4.5) + ' ' + f(1.5, -6) + ' ' + f(3, -6) + 'C' + f(6, -6) + ' ' + f(6, -1) + ' ' + f(0, 4) + 'Z';
};
const SP_ICONS = {
  cloud: '<path d="M7 18a4 4 0 0 1-.6-7.95A6 6 0 0 1 18 9.5 4.3 4.3 0 0 1 17.5 18z"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 5.3a3 3 0 0 1 0 5.4M17.5 14a5.5 5.5 0 0 1 3 5"/>',
  code: '<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14"/>',
  tick: '<path d="M4 12.5l5 5L20 6.5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  devices: '<rect x="3" y="5" width="18" height="11" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
};
const spIcon = (d) => '<span class="sp-ico"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + d + '</svg></span>';
// Decorative picture: the logo and a heart, with small hearts rising. Moves only for visitors who have not asked for less motion.
const spArt = () => '<svg class="sp-art" viewBox="0 0 240 240" aria-hidden="true" focusable="false">' +
  '<circle class="sp-ring" cx="120" cy="124" r="108"/>' +
  '<g class="sp-hearts">' + [[48, 190, .8], [190, 200, 1], [30, 120, .6], [205, 130, .7], [150, 215, .6]].map(([x, y, k]) => '<path class="sp-float" d="' + heartPath(x, y, k) + '"/>').join('') + '</g>' +
  '<g class="sp-bob"><g transform="translate(32 32) scale(.2)">' + mark('s') + '</g><path class="sp-hold" d="' + heartPath(184, 176, 5) + '"/></g>' + '</svg>';
const spCard = (icon, title, text, href, external) => (href ? '<a class="sp-card" href="' + href + '"' + (external ? ' rel="noopener noreferrer"' : '') + '>' : '<div class="sp-card">') + spIcon(SP_ICONS[icon]) + '<h3>' + title + '</h3><p>' + text + '</p>' + (href ? '</a>' : '</div>');
const GH_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';
const HEART_SVG = '<svg class="sp-heart" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 14.5C-4 7 2.5-.5 8 4.2 13.5-.5 20 7 8 14.5z"/></svg>';
const STAR_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 1l2.1 4.4 4.9.7-3.5 3.4.8 4.8L8 12l-4.3 2.3.8-4.8L1 6.1l4.9-.7z"/></svg>';
const COFFEE_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2 5h10v1h.5a2.5 2.5 0 0 1 0 5h-.8A4 4 0 0 1 8 13.5H6a4 4 0 0 1-4-4zm10 2.5v2h.5a1 1 0 0 0 0-2zM4.3 1h1.4v2.6H4.3zm3.5 0h1.4v2.6H7.8z"/></svg>';
const sponsorBody = (cfg) => {
  const safe = (url) => typeof url === 'string' && /^https:\/\/[^\s"<>]+$/.test(url) ? url : '';
  const coffeeUrl = safe(cfg.COFFEE_URL), sponsorUrl = safe(cfg.FUNDING_URL), funding = coffeeUrl || sponsorUrl;
  const host = sponsorUrl ? new URL(sponsorUrl).hostname : '';
  const gh = host === 'github.com';
  const label = gh ? 'Sponsor on GitHub' : 'Sponsor on ' + host;
  // Buy Me a Coffee is the preferred way; the other funding page is second, or first when it is the only one.
  // Buy Me a Coffee's own button, made by its generator in this site's colours and served from here, so nobody is sent to
  // it before they click. An address on another service gets a plain button.
  const bmc = coffeeUrl && /^(www\.)?buymeacoffee\.com$/.test(new URL(coffeeUrl).hostname);
  const coffee = !coffeeUrl ? '' : '<a class="btn' + (bmc ? ' sp-bmc' : '') + '" href="' + coffeeUrl + '" rel="noopener noreferrer">' + (bmc
    ? '<picture><source media="(prefers-color-scheme: dark)" srcset="/assets/coffee-dark.svg"><img src="/assets/coffee-light.svg" alt="Buy me a coffee" width="180" height="50"></picture>'
    : COFFEE_SVG + '<span>Buy me a coffee</span>') + '</a>';
  const button = sponsorUrl ? '<a class="btn' + (coffee ? ' ghost' : '') + '" href="' + sponsorUrl + '" rel="noopener noreferrer">' + (gh ? GH_SVG : '') + '<span>' + label + '</span>' + HEART_SVG + '</a>' : '';
  const star = '<a class="btn ghost" href="' + cfg.GT_REPO_URL + '" rel="noopener noreferrer">' + STAR_SVG + '<span>Star it on GitHub</span></a>';
  const hero = '<section class="sp-hero"><div><p class="sp-eyebrow">Sponsor</p><h1>Help keep it free</h1>' +
    '<p class="lead">GuardianTube is a free app that keeps YouTube suitable for your child. Sponsors help keep it free.' + (funding ? '' : ' There is nothing to pay for today.') + ' A star on GitHub costs nothing and helps other parents find it.</p></div>' +
    '<div class="sp-give"><div class="sp-actions">' + coffee + button + star + '</div><a class="sp-quiet" href="#help">Other ways to help</a>' +
    (funding ? '<p class="note">' + (coffee && button ? 'These open ' + new URL(coffeeUrl).hostname + ' and ' + host : 'This opens ' + new URL(funding).hostname) + ' in your browser. Payment is handled there, never on this site.</p>' : '') +
    '</div>' + spArt() + '</section>';
  const goes = '<h2 class="sp-h2" id="goes">Where your support goes</h2><div class="sp-cards">' +
    spCard('cloud', 'Running costs', 'This website runs on Cloudflare\'s free tier, so there is little to pay today. Support helps if that changes.') +
    spCard('devices', 'More devices', 'Android phones and tablets, Fire TV and Roku are planned. Sponsorship does not guarantee dates or features.') +
    spCard('code', 'Keeping it open and safe', 'Public source, tests and security fixes, so anyone can check the work.') + '</div>';
  const help = '<h2 class="sp-h2" id="help">Other ways to help</h2><p class="sp-sub">Money is not the only way, and it is not needed first.</p><div class="sp-cards">' +
    spCard('share', 'Tell other parents', 'Pass it on to a family that would find it useful.', '/for-parents') +
    spCard('chat', 'Report a problem or suggest something', 'Found a mistake or have an idea? Open an issue on GitHub.', cfg.GT_REPO_URL + '/issues', true) +
    spCard('tick', 'Become a reviewer', 'Help check reports for the shared block list, on the GuardianSupportBlock site.', cfg.GSB_SITE_URL + '/apply', true) + '</div>';
  const know = '<div class="sp-know" id="rules"><h2>Good to know</h2><ul>' +
    (funding ? '' : '<li>There is nothing to donate to at the moment, and no money is being asked for.</li>') +
    '<li>Sponsoring buys no features and no priority.</li>' +
    (funding ? '<li>Payments are handled by ' + [coffee && 'Buy Me a Coffee', button && (gh ? 'GitHub Sponsors' : host)].filter(Boolean).join(' or ') + (coffee && button ? ', separate sites with their own privacy policies.' : ', a separate site with its own privacy policy.') + '</li>' : '<li>If that changes, giving would be a plain link to a page run by the platform, never a form on this site.</li>') +
    '<li>Nothing is tracked on this website, and there are no adverts.</li></ul></div>';
  return hero + goes + help + know;
};
pages.push({ path: '/sponsor', title: 'Sponsor', desc: 'GuardianTube is free. How to support it: buy me a coffee, star it on GitHub, tell other parents, report bugs, help review the shared list.', body: sponsorBody(C) });
pages.sponsorBody = sponsorBody;

module.exports = pages;

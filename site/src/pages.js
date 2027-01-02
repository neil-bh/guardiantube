// SPDX-License-Identifier: GPL-3.0-only
// The GuardianTube website pages. Each page is { path, title, head, desc, body } and tools/build-site wraps it in the shared layout.
const C = require('./config.js');
const gsb = (p) => C.GSB_SITE_URL + (p || '');
const ext = (href, label) => '<a href="' + href + '" rel="noopener noreferrer">' + label + '</a>';
// The address may break before its @ on a narrow screen, never inside a word.
const MAIL = C.CONTACT_EMAIL.replace('+', '+<wbr>').replace('@', '<wbr>@');
const next = (links) => '<p class="next"><strong>Next:</strong> ' + links.map((l) => '<a href="' + l[0] + '">' + l[1] + '</a>').join('<span aria-hidden="true"> · </span>') + '</p>';
const toc = (items) => '<nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>' + items.map((i) => '<li><a href="#' + i[0] + '">' + i[1] + '</a></li>').join('') + '</ol></nav>';
const { mark } = require('../../tools/mark.js');
// Icons on coloured tiles (site/src/icons.js). Decoration only, so no text for screen readers.
const ICONS = require('./icons.js');
const pic = (name, cls) => '<span class="i3 t-' + ICONS[name][0] + (cls ? ' ' + cls : '') + '" aria-hidden="true"><svg viewBox="0 0 256 256" focusable="false">' + ICONS[name][1] + '</svg></span>';
const ICON = { download: pic('download'), install: pic('package'), age: pic('sliders'), parent: pic('home', 'step-ico'), review: pic('reviewer', 'step-ico'), list: pic('list', 'step-ico'), tv: pic('devices', 'step-ico') };
// Makers' logos, from Simple Icons (CC0 for the drawings; the marks stay their owners'). Only to say which devices the app is for.
const MAKER = {
  samsung: '<svg class="maker-samsung" viewBox="0 9 24 6" role="img" aria-label="Samsung" focusable="false"><path d="M19.8166 10.2808l.0459 2.6934h-.023l-.7793-2.6934h-1.2837v3.3925h.8481l-.0458-2.785h.023l.8366 2.785h1.2264v-3.3925zm-16.149 0l-.6418 3.427h.9284l.4699-3.1175h.0229l.4585 3.1174h.9169l-.6304-3.4269zm5.1805 0l-.424 2.6132h-.023l-.424-2.6132H6.5788l-.0688 3.427h.8596l.023-3.0832h.0114l.573 3.0831h.8711l.5731-3.083h.023l.0228 3.083h.8596l-.0802-3.4269zm-7.2664 2.4527c.0343.0802.0229.1949.0114.2522-.0229.1146-.1031.2292-.3324.2292-.2177 0-.3438-.126-.3438-.3095v-.3323H0v.2636c0 .7679.6074.9971 1.2493.9971.6189 0 1.1346-.2178 1.2149-.7794.0458-.298.0114-.4928 0-.5616-.1605-.722-1.467-.9283-1.5588-1.3295-.0114-.0688-.0114-.1375 0-.1834.023-.1146.1032-.2292.3095-.2292.2063 0 .321.126.321.3095v.2063h.8595v-.2407c0-.745-.6762-.8596-1.1576-.8596-.6074 0-1.1117.2063-1.2034.7564-.023.149-.0344.2866.0114.4585.1376.7106 1.364.9169 1.5358 1.3524m11.152 0c.0343.0803.0228.1834.0114.2522-.023.1146-.1032.2292-.3324.2292-.2178 0-.3438-.126-.3438-.3095v-.3323h-.917v.2636c0 .7564.596.9857 1.2379.9857.6189 0 1.1232-.2063 1.2034-.7794.0459-.298.0115-.4814 0-.5616-.1375-.7106-1.4327-.9284-1.5243-1.318-.0115-.0688-.0115-.1376 0-.1835.0229-.1146.1031-.2292.3094-.2292.1948 0 .321.126.321.3095v.2063h.848v-.2407c0-.745-.6647-.8596-1.146-.8596-.6075 0-1.1004.1948-1.192.7564-.023.149-.023.2866.0114.4585.1376.7106 1.341.9054 1.513 1.3524m2.8882.4585c.2407 0 .3094-.1605.3323-.2522.0115-.0343.0115-.0917.0115-.126v-2.533h.871v2.4642c0 .0688 0 .1948-.0114.2292-.0573.6419-.5616.8482-1.192.8482-.6303 0-1.1346-.2063-1.192-.8482 0-.0344-.0114-.1604-.0114-.2292v-2.4642h.871v2.533c0 .0458 0 .0916.0115.126 0 .0917.0688.2522.3095.2522m7.1518-.0344c.2522 0 .3324-.1605.3553-.2522.0115-.0343.0115-.0917.0115-.126v-.4929h-.3553v-.5043H24v.917c0 .0687 0 .1145-.0115.2292-.0573.6303-.596.8481-1.2034.8481-.6075 0-1.1461-.2178-1.2034-.8481-.0115-.1147-.0115-.1605-.0115-.2293v-1.444c0-.0574.0115-.172.0115-.2293.0802-.6419.596-.8482 1.2034-.8482s1.1347.2063 1.2034.8482c.0115.1031.0115.2292.0115.2292v.1146h-.8596v-.1948s0-.0803-.0115-.1261c-.0114-.0802-.0802-.2521-.3438-.2521-.2521 0-.321.1604-.3438.2521-.0115.0458-.0115.1032-.0115.1605v1.5702c0 .0458 0 .0916.0115.126 0 .0917.0917.2522.3323.2522"/></svg>',
  android: '<svg class="maker-android" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18.4395 5.5586c-.675 1.1664-1.352 2.3318-2.0274 3.498-.0366-.0155-.0742-.0286-.1113-.043-1.8249-.6957-3.484-.8-4.42-.787-1.8551.0185-3.3544.4643-4.2597.8203-.084-.1494-1.7526-3.021-2.0215-3.4864a1.1451 1.1451 0 0 0-.1406-.1914c-.3312-.364-.9054-.4859-1.379-.203-.475.282-.7136.9361-.3886 1.5019 1.9466 3.3696-.0966-.2158 1.9473 3.3593.0172.031-.4946.2642-1.3926 1.0177C2.8987 12.176.452 14.772 0 18.9902h24c-.119-1.1108-.3686-2.099-.7461-3.0683-.7438-1.9118-1.8435-3.2928-2.7402-4.1836a12.1048 12.1048 0 0 0-2.1309-1.6875c.6594-1.122 1.312-2.2559 1.9649-3.3848.2077-.3615.1886-.7956-.0079-1.1191a1.1001 1.1001 0 0 0-.8515-.5332c-.5225-.0536-.9392.3128-1.0488.5449zm-.0391 8.461c.3944.5926.324 1.3306-.1563 1.6503-.4799.3197-1.188.0985-1.582-.4941-.3944-.5927-.324-1.3307.1563-1.6504.4727-.315 1.1812-.1086 1.582.4941zM7.207 13.5273c.4803.3197.5506 1.0577.1563 1.6504-.394.5926-1.1038.8138-1.584.4941-.48-.3197-.5503-1.0577-.1563-1.6504.4008-.6021 1.1087-.8106 1.584-.4941z"/></svg>'
};
// The home page's TV: made-up videos, one of them covered the way the app covers a blocked one.
const SHOWS = [['tiger', 'Wild tigers'], ['stars', 'The Milky Way'], null, ['pancakes', 'Berry pancakes'], ['football', 'Match day'], ['reef', 'Life on the reef']];
const heroArt = '<div class="scene" role="img" aria-label="A TV on a living-room wall showing six videos. One of them is covered and says Blocked."><img class="room" src="/assets/i/room.webp" width="744" height="616" alt=""><div class="screen">' +
  SHOWS.map((s) => (s ? '<div><img src="/assets/i/' + s[0] + '.webp" width="301" height="169" alt=""><span class="name">' + s[1] + '</span></div>'
    : '<div><div class="hid"><svg viewBox="0 0 880 880" aria-hidden="true" focusable="false">' + mark('h') + '</svg></div><span class="name">Blocked</span></div>')).join('') + '</div></div>';
const makers = '<ul class="logos three" aria-label="Devices it runs on, and those planned"><li>' + MAKER.samsung + '<span>Samsung TVs<small>2021 or later</small></span></li>' +
  '<li>' + MAKER.android + '<span>Android TV and Google TV<small>Experimental</small></span></li><li>' + pic('devices') + '<span>Phones, tablets and more<small>Planned</small></span></li></ul>';

// GitHub sends /latest/ to the newest release, so these never name a version.
const RELEASE_URL = C.GT_REPO_URL + '/releases/latest';
const DOWNLOAD_URL = RELEASE_URL + '/download/GuardianTube.wgt';
const OLD_URL = RELEASE_URL + '/download/GuardianTube-Old-Experimental.wgt';
const ANDROID_URL = RELEASE_URL + '/download/GuardianTube-AndroidTV-Experimental.apk';
const ANDROID64_URL = RELEASE_URL + '/download/GuardianTube-AndroidTV-64bit-Experimental.apk';
const WHICH_TV_URL = C.GT_REPO_URL + '/blob/main/docs/WHICH-TV.md';
// Samsung's own list: developer.samsung.com/smarttv/develop/specifications/tv-model-groups.html
const TV_YEARS = [
  ['Samsung, 2017 to 2020', '<b>M</b>U6400, <b>N</b>U7100, Q60<b>R</b>, Q80<b>T</b>, <b>T</b>U7100', '<a href="' + OLD_URL + '" rel="noopener noreferrer">File for 2017 to 2020</a>', '<a href="#older">Older Samsung steps</a> (Experimental)'],
  ['Samsung, 2021 to 2026', 'Q60<b>A</b>, QN85<b>B</b>, Q60<b>C</b>, <b>C</b>U7100, S90<b>D</b>, U8000<b>F</b>', '<a href="' + DOWNLOAD_URL + '" rel="noopener noreferrer">File for 2021 or later</a>', '<a href="#samsung">Samsung steps</a>'],
  ['Android TV or Google TV', 'Has the Google Play Store and its own remote: many Sony, TCL, Philips and Hisense TVs, and sticks and boxes', '<a href="' + ANDROID_URL + '" rel="noopener noreferrer">File for Android TV</a>', '<a href="#android">Android TV steps</a> (Experimental)'],
  ['Samsung, 2016 or earlier', '<b>K</b>S7000, <b>J</b>U6400, <b>H</b>U7500', 'None', 'GuardianTube does not run on it'],
  ['Anything else', 'Android phones and tablets, Fire TV, Roku, LG, Apple TV', 'None yet', 'Android phones and tablets, Fire TV and Roku are planned']
];
// One card for each version, the same size: Samsung TVs by year, then Android TV. [name, status, text, where its steps are, button, logo]
const DEVICES = [
  ['Samsung TV, 2017 to 2020', 'Experimental', 'Needs a file of its own. Tried in old web browsers, not yet on a real TV.', '#older', 'Older Samsung steps', 'samsung'],
  ['Samsung TV, 2021 or later', 'Tested', 'Works on a 2023 model, the one TV tested so far. Other models may differ.', '#samsung', 'Samsung steps', 'samsung'],
  ['Android TV or Google TV', 'Experimental', 'TVs, sticks and boxes. Tried in Google\'s simulators, not yet on a real TV.', '#android', 'Android TV steps', 'android']
];
const deviceCards = '<div class="grid devices">' + DEVICES.map((d) => '<div class="card"><div class="maker">' + MAKER[d[5]] + '<span class="status' + (d[1] === 'Tested' ? ' ok' : '') + '">' + d[1] + '</span></div><h3>' + d[0] + '</h3><p>' + d[2] + '</p><p><a class="btn ghost" href="' + d[3] + '">' + d[4] + '</a></p></div>').join('') + '</div>';
const FIRST_START = '<strong>First-time set-up</strong> leads you through three steps: sign in with your own (parent) account, choose a PIN, and add your child';
const DEVICE_REPORT_URL = C.GT_REPO_URL + '/issues/new?template=device_support.yml';
const DISCUSS_URL = C.GT_REPO_URL + '/discussions';
const INSTALL_LINE = 'Choose your device on the <a href="/set-up">install page</a> and follow its steps.';

const LIMITS = [
  ['The device\'s own YouTube app is still there', 'The ordinary YouTube app stays installed and is not filtered. To a child it is one press away.',
    'Lock it with the device\'s own app lock or parental controls, if it has them (on Samsung TVs: the Apps screen, then its settings, then Lock), and change the device\'s PIN from the factory default so the lock means something.'],
  ['The web browser', 'A web browser on the device (on Samsung TVs, the Internet app) can open YouTube\'s website, unfiltered.', 'Lock the browser the same way, or remove it if the device lets you.'],
  ['Casting and voice', 'Sending a video from a phone or tablet, or asking for one by voice, may open the ordinary YouTube app and not GuardianTube. We have not tested which one opens.',
    'Locking the ordinary YouTube app covers this. On the child\'s own phone or tablet, use a supervised Google account.'],
  ['Other apps and inputs', 'Other video apps, games consoles and anything plugged in are outside GuardianTube altogether.', 'Use each one\'s own parental controls, or the device\'s app lock.'],
  ['The PIN is a speed bump', 'Anyone who learns or guesses the PIN can change everything. The menus also stay unlocked for a while after the PIN is entered (you choose how long).',
    'Pick a PIN your child does not know from elsewhere, choose a short time for Stay unlocked for (under PIN security), and choose Lock now (also under PIN security) when you finish. After five wrong tries the menu locks for 1 minute, then 5, 15 and 60.'],
  ['Pause all blocks', 'This row, under Content filters, switches every block off for a limited time, for every profile. It asks for the PIN first and shows a label on screen while it runs. It ends by itself at the time shown, when the profile changes, or when the app restarts.', 'While a pause runs the row reads "Paused until" and the time, and choosing it ends the pause at once, as does the row at the top of the GuardianTube menu. Check it before you hand the device or remote back.'],
  ['Deleting and reinstalling the app', 'A child who can delete and reinstall apps removes the PIN and every block.', 'Lock app deleting with the device\'s own PIN, if it offers that.']
];
const limitsList = '<ol class="todo">' + LIMITS.map((l) => '<li><strong>' + l[0] + '</strong><span class="gap">' + l[1] + '</span><span class="do"><b>What to do:</b> ' + l[2] + '</span></li>').join('') + '</ol>' +
  '<p class="note">Menu names differ between makes, models and years, and these steps have been checked on one Samsung TV only. On another device, look for "Lock" or "Parental controls" in its settings.</p>';

const TVS = [['tv-settings.webp', 'The GuardianTube settings menu on a TV: GuardianSupportBlock Settings, Content filters, PIN security, Backup and restore, Support and About.'],
  ['tv-sharing.webp', 'The GuardianSupportBlock menu on a TV: Enable GuardianSupportBlock is ticked; Suggest my blocks for review and Share word-hidden videos are not.'],
  ['tv-words.webp', 'The Blocked words menu on a TV: Add a word or phrase, and Review and remove words.']];
const tour = () => {
  const steps = [['Open the parent menu', 'On a remote, press Up, Up, Down, Down, Left, Right, Left, Right, then your PIN. The shared list sits among your own controls, such as Content filters.'],
    ['The shared list switches', 'Enable GuardianSupportBlock is on from first start and can be switched off. Suggest my blocks for review and Share word-hidden videos are off until you turn them on.'],
    ['Keep your own rules', 'Blocked words and channels are yours and work without the shared list. A blocked word is never sent: for a word hit the app sends only a video ID, and only if you allow it.']];
  return '<div class="tour">' + steps.map((s, i) => '<input type="radio" name="tour" id="tour' + (i + 1) + '" class="sr"' + (i === 0 ? ' checked' : '') + ' aria-label="Show screen ' + (i + 1) + ': ' + s[0] + '">').join('') +
    '<ol class="tour-steps">' + steps.map((s, i) => '<li><label for="tour' + (i + 1) + '"><span class="num" aria-hidden="true">' + (i + 1) + '</span><span><strong>' + s[0] + '</strong><span class="why">' + s[1] + '</span></span></label></li>').join('') + '</ol>' +
    '<figure class="tvfig"><div class="tvscroll" tabindex="0" role="group" aria-label="TV screen pictures"><div class="tvbox">' +
    TVS.map((t, i) => '<img class="shot sh' + (i + 1) + '" src="/assets/' + t[0] + '" width="960" height="540" alt="' + t[1] + '"' + (i ? ' loading="lazy"' : '') + ' decoding="async">').join('') +
    '<img class="frame" src="/assets/tv-frame.png" width="1000" height="645" alt=""></div></div>' +
    '<figcaption>The GuardianTube menu on a TV, captured on a computer and shown in a drawn TV frame. Pick a step to change the picture. The home screen behind the menu is a simple drawing made for this page, not a picture of YouTube.</figcaption></figure></div>';
};

const flow = '<ol class="flow" aria-label="From one parent\'s block to every app that uses the list">' + [
  ['parent', 'A parent blocks it', 'A channel or a video, on their own device. Sharing the block is a separate switch, off at first.'],
  ['review', 'A person reviews it', 'A volunteer checks the report against the guidelines. Nothing is listed automatically.'],
  ['list', 'It joins the shared list', 'A small public file of channel and video IDs, each with a category, for any app to use.'],
  ['tv', 'Apps hide it', 'GuardianTube hides what is listed, in the categories a parent has left switched on.']]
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
    '<p class="lead">GuardianTube is a free YouTube app with parental controls. Choose the channels, videos and words to block, switch off Shorts if you like, and give each child their own profile.</p>' +
    '<p><a class="btn" href="/set-up">Download and install</a><a class="btn ghost" href="/how-it-works">How it works</a></p></div>' + heroArt + '</div>' + makers +
    '<h2>The short answers</h2><div class="grid">' +
    '<div class="card">' + pic('family') + '<h3>Who is it for?</h3><p>Parents whose child has outgrown YouTube Kids but is not ready for all of YouTube.</p></div>' +
    '<div class="card">' + pic('devices') + '<h3>Which devices?</h3><p>Samsung TVs, Android TV and Google TV now. Phones, tablets, Fire TV and Roku are planned.</p></div>' +
    '<div class="card">' + pic('free') + '<h3>What does it cost?</h3><p>Nothing. There are no adverts, no paid version and no account with us for your family to make.</p></div>' +
    '<div class="card">' + pic('download') + '<h3>Ready to start?</h3><p>Choose your device on the <a href="/set-up">install page</a>, download its file, then follow the steps from start to finish.</p></div></div>' +
    '<h2>What it does</h2><div class="grid">' +
    '<div class="card">' + pic('block') + '<h3>Your own blocks</h3><p>Block a channel from any of its videos, or add a word to hide every video with that word in the title. Your blocks stay on your device unless you share them.</p></div>' +
    '<div class="card">' + pic('share') + '<h3>A shared list, if you want it</h3><p>GuardianTube can also hide channels and videos that other parents reported and a volunteer checked. Switch off any category, or the whole list.</p></div>' +
    '<div class="card">' + pic('shield') + '<h3>A speed bump, not a lock</h3><p>It works inside GuardianTube only. Other YouTube apps and web browsers are not filtered unless you lock them. The <a href="/guide#limits">lock-down checklist</a> shows how.</p></div></div>' +
    next([['/set-up', 'Install'], ['/for-parents', 'For parents'], ['/guide', 'User guide'], ['/faq', 'FAQ']]) });

pages.push({ path: '/how-it-works', title: 'How it works', desc: 'How GuardianTube hides what you block, and how the optional shared block list from GuardianSupportBlock works.',
  body: '<p class="lead">From one parent\'s block to every app that uses the list, in four steps.</p>' + flow +
    '<h2>What it looks like</h2><p>The shared list is one row in the parent menu, next to your own controls.</p>' + tour() +
    '<div class="two"><div class="panel tint"><h2>Your privacy</h2><ul><li><strong>No accounts for families, no names.</strong> The app makes a random install code for itself.</li>' +
    '<li><strong>Never a watch history.</strong> Your blocks are sent only if you choose to share them.</li><li><strong>An anonymous count.</strong> Once a day the app says that it is in use, and once a month which features are on. No ID, and you can switch it off.</li><li><strong>Your words stay readable only to you.</strong> A blocked word leaves the device only inside a backup, encrypted with a key the service never holds.</li></ul>' +
    '<p class="note"><a href="/privacy">Read exactly what leaves the device, and when</a></p></div>' +
    '<div class="panel"><h2>What it cannot do</h2><p>It is a speed bump, not a lock. A new channel will not be on the list yet, and the app does not judge videos by itself. Other YouTube apps and web browsers on the device are not filtered unless you lock them. Keep a supervised Google account (Family Link) on, and keep talking with your children about what they watch.</p>' +
    '<p>Think a listing is wrong? ' + ext(gsb('/appeal'), 'How to contest it') + ' on the GuardianSupportBlock site.</p>' +
    '<p><a class="btn" href="/guide#limits">The lock-down checklist</a><a class="btn ghost" href="/faq">Read the FAQ</a></p></div></div>' +
    '<p>The service behind the shared list has its own site: ' + ext(gsb('/guidelines'), 'what can be listed') + ', ' + ext(gsb('/transparency'), 'what reviewers have done') + ' and ' + ext(gsb('/apply'), 'how to become a reviewer') + '.</p>' });

pages.push({ path: '/for-parents', title: 'For parents', desc: 'GuardianTube for parents and guardians in plain words: what it hides, what your child sees, and how to get going.',
  body: '<p class="lead">The short version, in plain words.</p><div class="grid">' +
    '<div class="card">' + pic('devices') + '<h2>What is it?</h2><p>A free YouTube app that leaves out the channels, single videos and words in titles that you choose to block.</p></div>' +
    '<div class="card">' + pic('eye') + '<h2>What does my child see?</h2><p>A blocked video is hidden, or covered with "Blocked by GuardianTube", and will not play.</p></div>' +
    '<div class="card">' + pic('lock') + '<h2>What is kept about me?</h2><p>Very little, and never your name. Families have no accounts. <a href="/privacy">Exactly what is kept</a>.</p></div></div>' +
    '<div class="two"><div class="panel tint"><h2>It hides</h2><ul><li>What you block yourself: channels, single videos and words in titles.</li><li>What is on the shared list, in the categories you leave on.</li><li>Shorts, if you choose.</li></ul>' +
    '<p>It is one helpful layer, next to a supervised Google account (Family Link) and talking with your child. It is not a lock. <a href="/block-youtube-channels">What YouTube\'s own controls can do</a>.</p></div>' +
    '<div class="panel"><h2>You are in control</h2><ul><li>Every switch can be turned off at any time.</li><li>Sharing is off until you turn it on.</li><li>The app works fully without the shared list, or with only the categories you want.</li></ul><p>Your settings sit behind a PIN that you choose, and each child can have their own profile with their own rules.</p></div></div>' +
    '<p>Who decides what goes on the shared list? A person. Reports from parents only start a review, and ' + ext(gsb('/guidelines'), 'public guidelines') + ' say what can be listed.</p>' +
    '<p><a class="btn" href="/set-up">Download and install</a><a class="btn ghost" href="/guide">User guide</a><a class="btn ghost" href="/faq">FAQ</a></p>' });

// The answer to what parents type into a search engine. YouTube's own free controls come first: they may be all a family needs.
// Checked against YouTube Help on 2 Jan 2027 (answers 13887963 and 13877231).
const YT_HELP = 'https://support.google.com/youtube/answer/';
pages.push({ path: '/block-youtube-channels', title: 'How to block YouTube channels on a TV', desc: 'How to block YouTube channels, words and Shorts for your child on a Samsung TV, Android TV or Google TV: first with YouTube\'s own controls, then with GuardianTube.',
  body: '<p class="lead">There are two free ways, and they work well together. Start with YouTube\'s own controls: they may be all you need.</p>' +
    '<h2 id="youtube">1. With YouTube\'s own controls</h2><p>These need a ' + ext(YT_HELP + '10314074', 'supervised account') + ' for your child. You change them on your own phone, signed in as the parent.</p>' +
    '<h3>Block a channel</h3><ol><li>In the YouTube app, open the channel\'s page.</li><li>Tap <strong>More</strong>, then <strong>Block channel for children</strong>.</li><li>Tap <strong>Block</strong> next to your child\'s name, then <strong>Done</strong>.</li></ol>' +
    '<h3>Limit Shorts</h3><ol><li>In the YouTube app, tap <strong>You</strong>, then <strong>Settings</strong>, then <strong>Family Centre</strong>.</li><li>Choose your child, then <strong>Time management</strong>.</li><li>Set the daily <strong>Shorts Feed limit</strong>.</li></ol>' +
    '<p class="note">YouTube can move these buttons. Its own help pages: ' + ext(YT_HELP + '13887963', 'blocking channels') + ' and ' + ext(YT_HELP + '13877231', 'all the controls') + '.</p>' +
    '<h2 id="guardiantube">2. With GuardianTube, on the TV itself</h2><p>GuardianTube is a free YouTube app for TVs, with parental controls added. It is worth the extra set-up if you want to:</p>' +
    '<ul><li><strong>Block a word.</strong> Every video with that word in its title is hidden, whichever channel it is on.</li>' +
    '<li><strong>Block from the sofa.</strong> Hold OK on a video, choose <strong>Block</strong> and enter your PIN.</li>' +
    '<li><strong>Hide Shorts for one child</strong> and leave them on for another.</li>' +
    '<li><strong>Use a shared list</strong> of channels and videos that other parents reported and a volunteer checked. You can switch it off.</li></ul>' +
    '<p><a class="btn" href="/set-up">Download and install</a><a class="btn ghost" href="/how-it-works">How it works</a></p>' +
    '<h3>Before you choose it</h3><ul><li>It works on Samsung TVs from 2021 or later, tested on one model so far. The versions for Samsung TVs from 2017 to 2020, and for Android TV and Google TV, are experimental.</li>' +
    '<li>It is not in the TV\'s app store. You install it from a computer or phone.</li><li>It is an unofficial app, outside YouTube\'s terms of service, and it may stop working when YouTube changes something.</li></ul>' +
    '<h2 id="both">Whichever you use</h2><p>No filter catches everything. New channels appear all the time, and blocking one does not block copies of its videos elsewhere. With GuardianTube, also lock the TV\'s own YouTube app and web browser: the <a href="/guide#limits">lock-down checklist</a> shows how.</p>' +
    next([['/for-parents', 'For parents'], ['/set-up', 'Install'], ['/faq', 'FAQ']]) });

pages.push({ path: '/set-up', title: 'Install GuardianTube', head: 'Download and install', desc: 'Download GuardianTube for your device and install it, step by step: Samsung TVs, Android TV and Google TV.',
  body: '<p class="lead">Each kind of device has its own version and its own steps. Choose yours to begin.</p>' +
    '<h2 id="devices">Choose your device</h2>' + deviceCards +
    '<p class="note"><strong>Experimental</strong> means that nobody has told us yet how it runs on a real device. It may not install, start or play videos. <a href="#which">Which device do I have?</a></p>' +
    '<p class="note">Every file is free and comes straight from ' + ext(RELEASE_URL, 'the latest release on GitHub') + '. Android phones and tablets are planned; these files are for TVs only.</p>' +
    '<h2>How it goes, on every device</h2>' +
    '<ol class="big3"><li><span class="num" aria-hidden="true">1</span>' + ICON.download + '<strong>Get ready</strong><p>Get the free tool or file <a href="#devices">for your device</a> on a computer or phone.</p></li>' +
    '<li><span class="num" aria-hidden="true">2</span>' + ICON.install + '<strong>Install</strong><p>Send GuardianTube to the TV: <a href="#samsung">Samsung steps</a> or <a href="#android">Android TV steps</a>.</p></li>' +
    '<li><span class="num" aria-hidden="true">3</span>' + ICON.age + '<strong>Open and set up</strong><p>Sign in with your own account, choose a PIN and add your child.</p></li></ol>' +
    '<h2 id="which">Which device do I have?</h2>' +
    '<ul><li><strong>Samsung:</strong> open Settings, then Support, then About This TV, and find the model code, such as QE50<strong>Q60C</strong>AUXXU. Skip the first two letters and the screen size, then match the rest to the table. The bold letter shows the year.</li>' +
    '<li><strong>Android TV or Google TV:</strong> the TV, stick or box has the Google Play Store. In Settings, open System or Device Preferences, then About, and find the Android TV OS version: it must be 7 or later.</li></ul>' +
    '<div class="scroll"><table class="data stack"><caption>Which version to install</caption><thead><tr><th scope="col">Your device</th><th scope="col">Looks like</th><th scope="col">File</th><th scope="col">How to install</th></tr></thead><tbody>' +
    TV_YEARS.map((r) => '<tr>' + r.map((c, i) => i ? '<td>' + c + '</td>' : '<th scope="row">' + c + '</th>').join('') + '</tr>').join('') + '</tbody></table></div>' +
    '<p class="note">Not sure, or yours is not like these? See the ' + ext(WHICH_TV_URL, 'full guide on GitHub') + '.</p>' +
    '<h2 id="samsung">Samsung TVs, 2021 or later</h2><p>GuardianTube is in the app list of ' + ext(C.APPS2SAMSUNG_URL, 'Apps2Samsung') + ', a free tool that puts apps on Samsung TVs. There is no file to download first.</p>' +
    '<p><a class="btn" href="' + C.APPS2SAMSUNG_URL + '#get-it" rel="noopener noreferrer">Get Apps2Samsung</a></p><ol class="steps">' +
    '<li><strong>Put Apps2Samsung on a computer or phone</strong> that is on the same home network as the TV. It runs on Windows, Mac, Linux, Android and iPhone. A computer or an Android phone is easiest: an iPhone needs extra steps.</li>' +
    '<li><strong>Turn on Developer Mode on the TV.</strong> Samsung TVs only take apps from outside their own store in this mode. Apps2Samsung shows you the steps when you press Fix Developer Mode, or read ' + ext(C.APPS2SAMSUNG_URL + '/wiki/FAQ#-how-to-enable-developer-mode-on-your-tv', 'how to turn it on') + '.</li>' +
    '<li><strong>Find GuardianTube.</strong> In Apps2Samsung, pick your TV, then type GuardianTube in the search box and open it.</li>' +
    '<li><strong>Choose &ldquo;2021 or later&rdquo;, then press Install.</strong> Check this choice: the version for older TVs may be selected already. The first time, you are asked to sign in to your Samsung account, to make the certificate the TV needs.</li>' +
    '<li><strong>Open it.</strong> Restart the TV, then open GuardianTube from the TV\'s apps. On a new TV, ' + FIRST_START + '.</li></ol>' +
    '<h3 id="file">Or install from a file</h3><p>If you cannot find GuardianTube in the list, <a href="' + DOWNLOAD_URL + '" rel="noopener noreferrer">download GuardianTube.wgt</a> on the same computer or phone. In Apps2Samsung, choose &ldquo;Install a file&hellip;&rdquo; and pick it. The other steps are the same.</p>' +
    '<p>Stuck on Apps2Samsung or Developer Mode? It is a separate project with its own ' + ext(C.APPS2SAMSUNG_URL + '/wiki/FAQ', 'help page') + '.</p>' +
    '<div class="card warn" id="older"><h2>Older Samsung TVs, 2017 to 2020: Experimental</h2>' +
    '<p>There is a separate version for Samsung TVs from 2017 to 2020 (Tizen 3 to 5.5). <strong>It is experimental: it has been tried in old web browsers on a computer, but not yet on a real TV.</strong> It may not install, start or play videos, so check that it blocks what you expect before a child uses it.</p>' +
    '<p>If you have one of these TVs, you are very welcome to try it and tell us how it went, good or bad. Follow <a href="#samsung">the same steps</a>, but choose &ldquo;2017 to 2020, experimental&rdquo; before you press Install. You can also install it from this file.</p>' +
    '<p><a class="btn ghost" href="' + OLD_URL + '" rel="noopener noreferrer">Download (experimental)</a>' +
    '<a class="btn ghost" href="' + DEVICE_REPORT_URL + '" rel="noopener noreferrer">Tell us how it went</a></p>' +
    '<p class="note">The report form is on GitHub and is public, so leave out names and your PIN. To ask something first, use ' + ext(DISCUSS_URL, 'Discussions') + '.</p></div>' +
    '<div class="card warn" id="android"><h2>Android TV and Google TV: Experimental</h2>' +
    '<p>There is a version for TVs, sticks and boxes that run Android TV or Google TV (Android 7 or later) and have a remote. <strong>It is experimental: it has run in Google\'s TV simulators, but not yet on a real TV.</strong> It may not install, start or play videos, so check that it blocks what you expect before a child uses it. It is not for phones or tablets.</p>' +
    '<ol class="steps"><li>On the TV, install the free app <strong>Send Files to TV</strong> from the Play Store, and put the same app on your phone or computer.</li>' +
    '<li>On the phone or computer, download the file below and send it to the TV.</li>' +
    '<li>Open the file on the TV. If the TV asks, allow that app to install unknown apps, then choose Install. If the TV refuses the file, try the 64-bit one.</li>' +
    '<li>Open GuardianTube. ' + FIRST_START + '.</li></ol>' +
    '<p><a class="btn ghost" href="' + ANDROID_URL + '" rel="noopener noreferrer">Download (experimental)</a>' +
    '<a class="btn ghost" href="' + ANDROID64_URL + '" rel="noopener noreferrer">64-bit file</a>' +
    '<a class="btn ghost" href="' + DEVICE_REPORT_URL + '" rel="noopener noreferrer">Tell us how it went</a></p>' +
    '<p class="note">Testers are very welcome, whether it works or not. The report form is on GitHub and is public, so leave out names and your PIN. To ask something first, use ' + ext(DISCUSS_URL, 'Discussions') + '. When you have finished setting up, turn unknown apps off again.</p></div>' +
    '<h2 id="settings">After the set-up, on every device</h2><p>Open <strong>Choose what is allowed</strong> and pick an age preset for your child. The strictest rules and the shared list are on from the start. The <a href="/guide">user guide</a> explains each setting.</p>' +
    '<h2 id="update">Updating</h2><p><strong>Samsung TVs:</strong> open Apps2Samsung, go to On the TV and press Update beside GuardianTube. A new version can take a few hours to appear there. If you first installed GuardianTube from a file, install it from the list once, with the right choice for your TV, before you use Update. <strong>Android TV:</strong> download the new file and install it over the old one, in the same way as the first time.</p><p>Your PIN and blocks should stay as they are, but <a href="/guide#backup">make a backup</a> first to be safe.</p>' +
    '<ul><li><strong>Samsung:</strong> use the same computer or phone as before, and restart the TV afterwards. From a different one, the TV may refuse until you delete the old app, which also clears its settings.</li>' +
    '<li><strong>Android TV or Google TV:</strong> any phone or computer will do.</li></ul>' +
    '<div class="card warn"><h2>One more thing</h2><p>The device\'s own YouTube app is still there, and a child can open it. The <a href="/guide#limits">lock-down checklist</a> shows how to lock it, and takes a few minutes.</p></div>' +
    '<p class="note">Tested on one Samsung TV, a 2023 model running Tizen 9. The app sends an anonymous count of devices in use and which features are on, with no ID, to help improve it. You can switch it off: <a href="/privacy#counts">what is sent</a>.</p>' +
    next([['/guide', 'User guide'], ['/for-parents', 'For parents'], ['/faq', 'FAQ']]) });

pages.push({ path: '/guide', title: 'User guide', desc: 'Using GuardianTube day to day: the parent menu, age presets, blocking as you go, the lock-down checklist, what your child sees, the PIN and backups.',
  body: '<p class="lead">How to run and change GuardianTube once it is set up. <a href="/set-up">Download and install</a> comes first.</p>' +
    toc([['menu', 'Open the parent menu and choose a PIN'], ['presets', 'What the age presets do'], ['blocking', 'Blocking as you go'], ['profiles', 'Your child\'s profile'], ['limits', 'The lock-down checklist'], ['child', 'What your child sees'], ['pin', 'If you forget the PIN'], ['backup', 'Back up your blocks']]) +
    '<h2 id="menu">Open the parent menu and choose a PIN</h2><p>Sign in to YouTube with your own (parent) account first: only an adult\'s account can choose the PIN. On a child\'s account, or when signed out, the app says that the parent profile has to set it. ' +
    'On a new device, <strong>First-time set-up</strong> leads you through this. Later, to open the parent menu, press Up, Up, Down, Down, Left, Right, Left, Right on the remote. The button sequence is not a secret: the PIN is what keeps children out. ' +
    'A PIN is 4 digits, chosen on a number pad on the screen, so it works with any remote. Pick one your child does not know from elsewhere, and enter it out of their sight.</p>' +
    '<h2 id="presets">What the age presets do</h2>' + presets +
    '<h2 id="blocking">Blocking as you go</h2><p>Hold OK on any video to open a small menu with <strong>Block</strong> for its channel and <strong>Block a word</strong>. Both ask for the PIN; after that, more blocks need none for the <strong>Stay unlocked for</strong> time. This is how most of your blocking will happen.</p>' +
    '<h3>What is in the parent menu</h3><ul class="menu-list"><li><strong>Content filters:</strong> the age preset, the categories to block, blocked words, blocked channels, Enable Shorts, and Pause all blocks. ' +
    'On your own profile it also has <strong>Parents\' profiles</strong>, which can be set to <strong>Nothing blocked</strong>: no filter and Shorts on, for parents\' profiles only, and always behind the PIN.</li>' +
    '<li><strong>PIN security:</strong><ul><li><strong>Stay unlocked for</strong> keeps the menus open that long after the PIN or your last choice in them, so choose a short time. <strong>Lock now</strong> closes them at once.</li>' +
    '<li><strong>PIN to relax a profile</strong> keeps the stricter rules when somebody switches to a less strict profile, until the PIN is entered. It is off until you turn it on.</li>' +
    '<li><strong>PIN to open a parent\'s profile</strong> asks for the PIN before your own profile, or watching as a guest, opens. It is off until you turn it on.</li></ul></li>' +
    '<li><strong>GuardianSupportBlock Settings:</strong> <strong>Enable GuardianSupportBlock</strong> is on from first start. <strong>Suggest my blocks for review</strong> and <strong>Share word-hidden videos</strong> are off until you turn them on. The words themselves are never sent in readable form.</li>' +
    '<li><strong>About GuardianTube:</strong> <strong>Share usage anonymously</strong> is on until you turn it off. At most once a day it tells us that a device is in use, and once a month which features are on. It starts the day after you first open the app on your own profile. <a href="/privacy#counts">What is sent</a>.</li></ul>' +
    '<h2 id="profiles">Your child\'s profile</h2><p>Add your child\'s profile on the Who\'s watching screen, with their supervised Google account if they have one. On a Samsung TV, choose YouTube\'s <strong>Sign in with your remote</strong> and type your child\'s email address and password on the screen: a phone may offer only your own accounts. Then give that profile its own age preset. When you finish, choose <strong>Lock now</strong> under <strong>PIN security</strong> before you hand the remote back.</p>' +
    '<h2 id="limits">The lock-down checklist: what it does not stop, and what to do about each</h2><p>GuardianTube only works inside its own app, and its PIN is a speed bump. Go through these once.</p>' + limitsList +
    '<h2 id="child">What your child sees</h2><ul><li>A blocked channel or video is hidden from lists, or its tile is covered with the words "Blocked by GuardianTube".</li>' +
    '<li>A blocked video that is opened another way does not play, and says "Blocked by GuardianTube".</li>' +
    '<li>Holding OK on a video shows the Block rows to anyone. Choosing one asks for the PIN.</li>' +
    '<li>Nothing on the screen says who reported a channel, why it was listed, or that a shared list exists, outside the PIN-locked parent menu.</li></ul>' +
    '<p>It is worth telling an older child plainly that some things are blocked and why. A filter they understand works better than one they are trying to beat.</p>' +
    '<h2 id="pin">If you forget the PIN</h2><p>There is no reset question and nobody can look the PIN up: it never leaves the device, and it is not in the backup. A PIN is 4 digits, at least 3 of them different, and is not a run such as 1234 or 2580. After five wrong tries the menu locks for 1 minute, then 5, 15 and 60.</p>' +
    '<ol class="steps"><li>Delete GuardianTube and install it again. This clears the PIN and every block on that device.</li>' +
    '<li>Sign in to YouTube with your own (parent) account, open the parent menu and choose a new PIN.</li>' +
    '<li>If backup was on: <strong>Backup and restore</strong>, then <strong>Restore from a backup code</strong>, and enter the code you wrote down.</li></ol>' +
    '<h2 id="backup">Back up your blocks</h2><p>Backup is optional and off until you turn it on. Under <strong>Backup and restore</strong>:</p><ul>' +
    '<li><strong>Turn on backup</strong> shows a backup code. Write it on paper and keep it out of your child\'s reach. <strong>Show my backup code</strong> shows it again.</li>' +
    '<li><strong>Back up after every change</strong> keeps the backup current; <strong>Back up now</strong> does it once.</li>' +
    '<li><strong>Restore from a backup code</strong> brings your blocked channels, videos and filter settings back, on this device or another. The PIN is never in the backup.</li>' +
    '<li><strong>Delete backup</strong> removes it from the service.</li></ul>' +
    '<p>The app encrypts the backup before it is sent, and the code never leaves the device, so nobody else can read your backup or recover a lost code. A backup that is not used for 13 months is deleted.</p>' +
    next([['/set-up', 'Install'], ['/for-parents', 'For parents'], ['/faq', 'FAQ'], ['/privacy', 'Privacy']]) });

const QA = [
  ['What is the difference between GuardianTube and GuardianSupportBlock?', 'GuardianTube is the app you use. GuardianSupportBlock is a separate, community-driven service with a shared block list that GuardianTube, and other apps, can use. Each has its own repository and its own website. You can use the app without the list.'],
  ['What exactly is GuardianTube?', 'An unofficial YouTube app with parental controls, for smart TVs today and for more devices later. It is a fork of ' + ext(C.UPSTREAM_URL, 'TizenTube') + ', an open-source YouTube app by reisxd and contributors. On Android TV and Google TV it runs inside ' + ext('https://github.com/reisxd/TizenTubeCobalt', 'TizenTube Cobalt') + ', from the same author. If you do not need parental controls, use those instead. You sign in to YouTube inside it as in the ordinary app. The device\'s own YouTube app stays installed and untouched, so <a href="/guide#limits">lock it</a>. Unofficial apps are outside YouTube\'s terms of service, and it may stop working when YouTube changes something.'],
  ['Can I install it today?', 'Yes, on Samsung TVs, Android TV and Google TV. ' + INSTALL_LINE],
  ['Do I need an account?', 'No. Families have no accounts and there is no sign-up. The app makes a random install code for itself.'],
  ['Is it free?', 'Yes. No charge, no adverts and no paid version. It is a volunteer project that costs very little to run.'],
  ['Which devices does it work on?', '<strong>Tested:</strong> <a href="/set-up#samsung">Samsung TVs from 2021 or later</a>, on one model so far. <strong>Experimental:</strong> <a href="/set-up#older">Samsung TVs from 2017 to 2020</a>, and <a href="/set-up#android">Android TV and Google TV</a>; neither has been tried on a real TV yet. <strong>Planned:</strong> Android phones and tablets, Fire TV, Roku and others. It does not run on those yet.'],
  ['Who decides what is on the shared list?', 'A person. Reports from parents only go into a queue. A volunteer reviewer looks at each one and decides, following the ' + ext(gsb('/guidelines'), 'guidelines') + '. Nothing is listed automatically.'],
  ['Will it block everything unsuitable?', 'No. New channels and videos appear all the time, and the app does not judge videos by itself. It helps, but it is not a lock. Keep a supervised Google account (Family Link) on too, and see <a href="/guide#limits">what it does not stop</a>.'],
  ['Can YouTube\'s own controls do this?', 'Partly. With a supervised account you can block channels and limit Shorts from your own phone. GuardianTube adds blocking by word, blocking from the TV and a shared list. <a href="/block-youtube-channels">How to do both</a>.'],
  ['What do the age presets do?', 'They choose which categories of the shared list apply, switch Shorts on or off, and add a few starter words that hide videos by title. They are a starting point, not an age rating. <a href="/guide#presets">The user guide</a> has the table.'],
  ['A video is hidden, but I think it is fine. What do I do?', 'If it was your own block or blocked word, remove it under Content filters. If the shared list hides it, you can switch off that category, or the whole shared list. You can also ' + ext(gsb('/appeal'), 'contest the listing') + ' on the GuardianSupportBlock site.'],
  ['What gets sent when I share a block?', 'The channel or video ID, a category, the app name and version, and the app\'s random install code. Never a word you blocked, a title, a profile name or what your family watches. The <a href="/privacy">privacy page</a> has the full list.'],
  ['Does the app contact anyone when sharing is off?', 'Yes, for up to three things: it checks for a newer shared list when it starts and about every 15 minutes while it is on, it asks this website for the newest GuardianTube version number (a tiny file, at most every 12 hours; a parent can switch that off in Settings, GuardianTube Settings), and it sends an anonymous count at most once a day (with which features are on, once a month), starting the day after a parent first opens the app on their own profile (<a href="/privacy#counts">what is in it</a>; it can be switched off). None of these carries an install code, but like any web request it shows the service a network address and a time. Nothing else is sent unless you switch sharing or backup on.'],
  ['Can you see what my children watch?', 'No. The app never sends a watch history. If you switch on <strong>Share word-hidden videos</strong>, it sends the ID of a video that one of your blocked words hid, which can include a video your child tried to open. The words themselves are never sent in readable form.'],
  ['What happens if I forget the PIN?', 'Nobody can look it up or reset it: it never leaves the device. Delete the app and install it again. That clears the PIN and your blocks, and you can bring the blocks back with your backup code if backup was on. <a href="/guide#pin">More in the user guide</a>.'],
  ['What does "Pause all blocks" do?', 'It switches every block off for a limited time, for every profile, for example while an adult watches. It asks for the PIN first, and it can be ended at once from the GuardianTube menu.'],
  ['Who runs this?', C.AUTHOR + ' makes GuardianTube. Contact: <a href="mailto:' + C.CONTACT_EMAIL + '">' + MAIL + '</a>. The code is on ' + ext(C.GT_REPO_URL, 'GitHub') + '.'],
  ['Can I help?', 'Yes. To review what parents report, see ' + ext(gsb('/apply'), 'how to become a reviewer') + ' on the GuardianSupportBlock site. To work on the app, see <a href="/for-developers">for developers</a>.']
];
pages.push({ path: '/faq', title: 'Questions and answers', head: 'FAQ', desc: 'Answers about GuardianTube: cost, which devices, installing, privacy, the PIN and who decides what is listed.',
  body: '<p class="lead">Short answers to the things people ask most.</p><div class="faq">' + QA.map((q) => '<details><summary>' + q[0] + '</summary><p>' + q[1] + '</p></details>').join('') + '</div>' +
    '<p>Still stuck? Write to <a href="mailto:' + C.CONTACT_EMAIL + '">' + MAIL + '</a>.</p>' });

pages.push({ path: '/privacy', title: 'Privacy', desc: 'What the GuardianTube app sends, when, and what never leaves your device.',
  body: '<p class="lead">What leaves your device, and when. This website sets no cookies, has no adverts or analytics and loads nothing from other sites. The app sends an anonymous count of devices in use and which features are on, which you can switch off.</p>' +
    '<p>GuardianTube is made by ' + C.AUTHOR + '. For any question about your information, write to <a href="mailto:' + C.CONTACT_EMAIL + '">' + MAIL + '</a>. This notice has not had a legal review.</p>' +
    '<h2>What the app sends</h2><div class="scroll"><table class="data stack"><caption>Everything the GuardianTube app sends to this website and to the GuardianSupportBlock service</caption><thead><tr><th scope="col">What</th><th scope="col">When</th><th scope="col">What is sent</th></tr></thead><tbody>' +
    '<tr><th scope="row">List check</th><td>Always: when the app starts and about every 15 minutes while it is on, even with all sharing off</td><td>A request for the list file. No install code, nothing about your family.</td></tr>' +
    '<tr><th scope="row">Version check</th><td>On by default: when the app starts and when it wakes, at most every 12 hours. A parent can switch it off: Settings, GuardianTube Settings, About GuardianTube, Check for updates automatically</td><td>A request to this website for one tiny file holding the newest version number. No install code, nothing about your family. It only tells a parent that an update exists; it never installs anything.</td></tr><tr><th scope="row">A report</th><td>Only with <strong>Suggest my blocks for review</strong> on, when you block or unblock</td><td>The install code, a channel ID or video ID, a category, the app name and version</td></tr>' +
    '<tr><th scope="row">Anonymous count</th><td>On by default, at most once a day, starting the day after a parent first opens the app on their own profile. The app says so, and a parent can switch it off at any time, in Settings, GuardianTube Settings, About GuardianTube, <strong>Share usage anonymously</strong></td><td>The app name and version, the device\'s software version, and whether this is the device\'s first count ever, this week or this month. No install code, nothing about your family.</td></tr>' +
    '<tr><th scope="row">Feature counts</th><td>Part of <strong>Share usage anonymously</strong>, once a month. On a device set up before version 1.2.0 it stays off until a parent switches that row off and on again (unless Share feature counts was on)</td><td>Yes or no for sharing, blocked words, backup and Shorts hiding, and roughly how many blocks the device has (none, 1 to 9, 10 to 49, 50 or more). Never the words or the channels.</td></tr>' +
    '<tr><th scope="row">A word-hidden video</th><td>Only with <strong>Share word-hidden videos</strong> on</td><td>The install code and the 11-character video ID. Never the word.</td></tr>' +
    '<tr><th scope="row">A backup</th><td>Only with backup on</td><td>Your blocks and filter settings, including your blocked words and the allowed channels and videos on each profile, encrypted on the device, and an identifier derived from your backup code. Never the PIN or the install code.</td></tr></tbody></table></div>' +
    '<p>Never sent in readable form: a blocked word (a word hit sends only the video ID; a backup holds the words, encrypted on the device with a key the service never has). Never sent at all: a video title, a profile name, your PIN, watch history, a search, or free text. Families have no accounts.</p>' +
    '<h2 id="counts">Anonymous counts</h2><p>We count how many devices use GuardianTube, which versions, and which features are on, for one purpose: to decide what to fix and improve. The device itself remembers when it was last counted and sends no ID, so the service can only add one to a few totals. It keeps no record of any one device. ' +
    'Like any web request, the message shows the service a network address; it is not stored with the counts (a scrambled form of it is kept apart from them for about 2 days, only to stop false counts). The counts are not sold or shared, and only the owner of the service sees them. They never include what was watched or searched for, which channels, videos or words are blocked, or a profile name.</p>' +
    '<h2>What the service keeps</h2><p>The service that receives these requests is GuardianSupportBlock. How long it keeps each thing, and how reviewers and their accounts are handled, is in its own privacy notice: ' + ext(gsb('/privacy'), 'GuardianSupportBlock privacy') + '.</p>' +
    '<h2>Other services involved</h2><ul><li><strong>YouTube and Google.</strong> GuardianTube shows YouTube, so the device talks to YouTube as the ordinary app does, under the account you sign in with and Google\'s own privacy policy. GuardianTube does not handle your Google password.</li>' +
    '<li><strong>TizenTube</strong>, the app GuardianTube is a fork of, has features of its own, some of which ask other servers about the video being played, for example SponsorBlock and DeArrow. They can be switched off in TizenTube Settings, behind the same PIN. The TizenTube version inside is fixed; a new one comes with a GuardianTube update.</li></ul>' +
    '<h2>Your choices</h2><ul><li>Leave sharing off: the app works fully without it, and only the list check, the version check and the anonymous count are sent. The last two can be switched off in Settings.</li><li>Switch off <strong>Share usage anonymously</strong> at any time: both counts stop. Nothing else in the app changes.</li><li>Switch sharing off at any time. Unblocking a channel withdraws its report.</li><li>Choose <strong>Delete backup</strong> to remove a backup at once.</li></ul>' });

pages.push({ path: '/for-developers', title: 'For developers', desc: 'Build GuardianTube from source, build the TV package, contribute, and find the GuardianSupportBlock API documentation.',
  body: '<p class="lead">GuardianTube is open source under ' + C.LICENCE + '. Source: ' + ext(C.GT_REPO_URL, 'the GuardianTube repository') + ', a fork of ' + ext(C.UPSTREAM_URL, 'TizenTube') + ' by reisxd and contributors that keeps its history.</p>' +
    '<h2>Install from source</h2><pre><code>git clone ' + C.GT_REPO_URL + '.git\ncd guardiantube\ntools/check          # the gate: syntax, invariants, all tests\ntools/build          # writes dist/userScript.js</code></pre>' +
    '<p>You need Node 22.13 or newer, Python 3, <code>curl</code>, <code>sha256sum</code> and <code>zip</code>.</p>' +
    '<h2>Build the TV packages</h2><p><strong>Samsung:</strong> <code>tools/build-standalone</code> builds TizenTube from the source in the repository, with GuardianTube in front, into an unsigned <code>dist/GuardianTube.wgt</code> (add <code>--old</code> for the experimental package for 2017 to 2020 TVs). ' + ext(C.APPS2SAMSUNG_URL, 'Apps2Samsung') + ' installs it on a TV and signs it for you.</p>' +
    '<p><strong>Android TV and Google TV (experimental):</strong> <code>tools/build-android arm</code> or <code>arm64</code> puts the same script inside TizenTube Cobalt and writes an APK. It needs the Android SDK; the notes are in <code>clients/android/</code>.</p>' +
    '<h2>Other platforms</h2><p>The filter engine in <code>core/</code> is platform-neutral. The repository has clients for Samsung TVs and, as an experiment, for Android TV and Google TV. Android phones and tablets, Fire TV and Roku are planned. A client for another platform is a welcome contribution.</p>' +
    '<h2>Contribute</h2><p>Read <code>CONTRIBUTING.md</code> and <code>CODE_OF_CONDUCT.md</code> in the repository, run <code>tools/check</code> before you send a change, and use the issue templates for bugs and ideas. To report a security problem privately, see <code>SECURITY.md</code> or write to <a href="mailto:' + C.CONTACT_EMAIL + '">' + MAIL + '</a>.</p>' +
    '<h2>The shared list and its API</h2><p>The block list is a separate project, GuardianSupportBlock, with its own website, ' + ext(gsb('/api-docs'), 'API documentation') + ' and open data.</p>' });

// The Sponsor page. A function of the config so a test can try a funding address; the button shows only for a non-empty https address.
// Markup and classes match the GuardianSupportBlock sponsor page; the styling is the SPONSOR-PAGE block in style.css.
const heartPath = (cx, cy, k) => {
  const f = (x, y) => (cx + x * k).toFixed(1) + ' ' + (cy + y * k).toFixed(1);
  return 'M' + f(0, 4) + 'C' + f(-6, -1) + ' ' + f(-6, -6) + ' ' + f(-3, -6) + 'C' + f(-1.5, -6) + ' ' + f(0, -4.5) + ' ' + f(0, -4.5) +
    'C' + f(0, -4.5) + ' ' + f(1.5, -6) + ' ' + f(3, -6) + 'C' + f(6, -6) + ' ' + f(6, -1) + ' ' + f(0, 4) + 'Z';
};
const SP_ICONS = { cloud: 'cloud', code: 'code', tick: 'tick', chat: 'chat', devices: 'devices', share: 'megaphone' };
// Decorative picture: the logo and a heart, with small hearts rising. Moves only for visitors who have not asked for less motion.
const spArt = () => '<svg class="sp-art" viewBox="0 0 240 240" aria-hidden="true" focusable="false">' +
  '<circle class="sp-ring" cx="120" cy="124" r="108"/>' +
  '<g class="sp-hearts">' + [[48, 190, .8], [190, 200, 1], [30, 120, .6], [205, 130, .7], [150, 215, .6]].map(([x, y, k]) => '<path class="sp-float" d="' + heartPath(x, y, k) + '"/>').join('') + '</g>' +
  '<g class="sp-bob"><g transform="translate(32 32) scale(.2)">' + mark('s') + '</g><path class="sp-hold" d="' + heartPath(184, 176, 5) + '"/></g>' + '</svg>';
const spCard = (icon, title, text, href, external) => (href ? '<a class="sp-card" href="' + href + '"' + (external ? ' rel="noopener noreferrer"' : '') + '>' : '<div class="sp-card">') + pic(SP_ICONS[icon], 'sp-ico') + '<h3>' + title + '</h3><p>' + text + '</p>' + (href ? '</a>' : '</div>');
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
    '<p class="lead">GuardianTube is a free app that helps you choose what your child sees on YouTube. Sponsors help keep it free.' + (funding ? '' : ' There is nothing to pay for today.') + ' A star on GitHub costs nothing and helps other parents find it.</p></div>' +
    '<div class="sp-give"><div class="sp-actions">' + coffee + button + star + '</div><a class="sp-quiet" href="#help">Other ways to help</a>' +
    (funding ? '<p class="note">' + (coffee && button ? 'These open ' + new URL(coffeeUrl).hostname + ' and ' + host : 'This opens ' + new URL(funding).hostname) + ' in your browser. Payment is handled there, never on this site.</p>' : '') +
    '</div>' + spArt() + '</section>';
  const goes = '<h2 class="sp-h2" id="goes">Where your support goes</h2><div class="sp-cards">' +
    spCard('cloud', 'Running costs', 'This website runs on Cloudflare\'s free tier, so there is little to pay today. Support helps if that changes.') +
    spCard('devices', 'More devices', 'Android phones and tablets, Fire TV and Roku are planned. Sponsorship does not guarantee dates or features.') +
    spCard('code', 'Keeping it open and safe', 'Public source, tests and security fixes, so anyone can check the work.') + '</div>';
  const help = '<h2 class="sp-h2" id="help">Other ways to help</h2><p class="sp-sub">Money is not the only way, and it is not needed first.</p><div class="sp-cards">' +
    spCard('share', 'Tell other parents', 'Pass it on to a family that would find it useful.', '/for-parents') +
    spCard('chat', 'Report or suggest something', 'Found a mistake or have an idea? Open an issue on GitHub.', cfg.GT_REPO_URL + '/issues', true) +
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

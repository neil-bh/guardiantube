// SPDX-License-Identifier: AGPL-3.0-only
// Pictures for the public pages: inline SVG and plain markup, drawn here (nothing is loaded from anywhere).
// Colours come from the stylesheet's classes, so they follow light and dark.
const svg = (cls, view, inner, label) => '<svg class="' + cls + '" viewBox="' + view + '" ' + (label ? 'role="img" aria-label="' + label + '"' : 'aria-hidden="true"') + ' focusable="false">' + inner + '</svg>';

// A shield with a tick: our mark, big.
export const shield = () => svg('art shield', '0 0 24 24',
  '<path class="f-accent" d="M12 2l8 3v6c0 5-3.4 9.2-8 11-4.6-1.8-8-6-8-11V5z"/><path class="s-on" d="M8.5 12.2l2.5 2.5 4.6-5" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>');

// A TV showing a grid of videos; one is covered and marked as hidden.
export const tv = () => svg('art tv', '0 0 360 250',
  '<rect class="f-raised s-line" x="10" y="10" width="340" height="200" rx="14" stroke-width="3"/>' +
  '<rect class="f-surface" x="24" y="24" width="312" height="172" rx="6"/>' +
  [0, 1, 2].map((c) => [0, 1].map((r) => {
    const x = 36 + c * 98, y = 38 + r * 74, hidden = c === 1 && r === 0;
    return hidden
      ? '<rect class="f-warnsoft s-block" x="' + x + '" y="' + y + '" width="88" height="50" rx="6" stroke-width="2" stroke-dasharray="5 4"/>' +
        '<g class="s-block" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" transform="translate(' + (x + 32) + ' ' + (y + 11) + ')">' +
        '<path d="M2 14s5-9 14-9 14 9 14 9-5 9-14 9S2 14 2 14z" transform="scale(.9)"/><path d="M4 26L28 4" transform="scale(.9)"/></g>' +
        '<rect class="f-line" x="' + x + '" y="' + (y + 56) + '" width="60" height="6" rx="3"/>'
      : '<rect class="f-raised" x="' + x + '" y="' + y + '" width="88" height="50" rx="6"/><path class="f-line" d="M' + (x + 36) + ' ' + (y + 17) + 'v16l15-8z"/>' +
        '<rect class="f-line" x="' + x + '" y="' + (y + 56) + '" width="' + (r ? 70 : 78) + '" height="6" rx="3"/>';
  }).join('')).join('') +
  '<rect class="f-raised" x="140" y="212" width="80" height="12" rx="4"/><rect class="f-raised" x="108" y="224" width="144" height="12" rx="6"/>' +
  '<g transform="translate(262 150)"><circle class="f-accent" cx="24" cy="24" r="24"/><path class="s-on" d="M24 11l11 4v8c0 7-4.8 12.6-11 15-6.2-2.4-11-8-11-15v-8z M19 24l4 4 7-8" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>',
  'A TV showing a grid of videos, with one video hidden behind a crossed-out eye');

// Four step icons, all the same size and drawing style: a 64 x 64 tile, a 2.5px line, the accent for the main shape.
const icon = (inner) => svg('step-ico', '0 0 64 64', inner);
const ICONS = {
  parent: icon('<rect class="f-tile" x="2" y="2" width="60" height="60" rx="16"/><circle class="f-accent" cx="32" cy="23" r="8"/><path class="f-accent" d="M17 49c0-9 6.7-14 15-14s15 5 15 14z"/><path class="s-block" d="M44 14l8 8M52 14l-8 8" fill="none" stroke-width="3" stroke-linecap="round"/>'),
  review: icon('<rect class="f-tile" x="2" y="2" width="60" height="60" rx="16"/><rect class="f-surface s-accent" x="16" y="13" width="26" height="34" rx="4" stroke-width="2.5"/><path class="s-accent" d="M22 22h14M22 29h14M22 36h8" stroke-width="2.5" stroke-linecap="round" fill="none"/><circle class="f-keep" cx="44" cy="44" r="10"/><path class="s-on" d="M39.5 44l3.4 3.4 6-7" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'),
  list: icon('<rect class="f-tile" x="2" y="2" width="60" height="60" rx="16"/><rect class="f-surface s-accent" x="17" y="11" width="30" height="42" rx="5" stroke-width="2.5"/><path class="s-accent" d="M24 23h16M24 32h16M24 41h10" stroke-width="2.5" stroke-linecap="round" fill="none"/><path class="f-accent" d="M44 6v12l-5-3-5 3V6z" transform="translate(4 0)"/>'),
  tvs: icon('<rect class="f-tile" x="2" y="2" width="60" height="60" rx="16"/><rect class="f-surface s-accent" x="11" y="15" width="42" height="28" rx="4" stroke-width="2.5"/><path class="s-accent" d="M24 50h16M32 43v7" stroke-width="2.5" stroke-linecap="round"/><path class="f-accent" d="M28 23v12l11-6z"/>')
};

// The four-step journey: a parent blocks a channel, a person reviews it, it joins the shared list, apps hide it.
export const flow = () => '<ol class="flow" aria-label="From one parent\'s block to every app that uses the list">' +
  [['parent', 'A parent blocks a channel', 'On their own TV. Telling other families is a separate switch (Share my blocks), off until they turn it on.', 'Sends an ID and a category'],
    ['review', 'A person reviews it', 'A volunteer reviewer checks the report against the guidelines. More reports move it up the queue. Reports never list anything by themselves.', 'A human decision, every time'],
    ['list', 'It joins the shared list', 'A small file of channel and video IDs, each with a category. Apps check that the file arrived undamaged before they use it.', 'IDs and categories only'],
    ['tvs', 'Apps that use the list hide it', 'GuardianTube hides listed entries in the categories a parent has left on. A parent can switch off a category, or the whole shared list, at any time.', 'Your switches decide']]
    .map(([k, t, p, tag], i) => '<li class="step s' + (i + 1) + '"><span class="num" aria-hidden="true">' + (i + 1) + '</span>' + ICONS[k] +
      '<strong>' + t + '</strong><span class="why">' + p + '</span><span class="tag">' + tag + '</span></li>').join('') + '</ol>';

// A TV with a real screenshot inside. The frame is an image served by this Worker (/assets/tv-frame.png); the screen
// is the app's own menu captured running headless (/assets/tv-*.webp), set on a drawn, generic YouTube-style home screen
// (tools/pool-build-shots.py draws it: the signed-out capture would show a Google sign-in page behind the menu).
const TVS = [
  ['tv-settings.webp', 'The GuardianTube settings menu on a TV: Enable: GuardianSupportBlock, Content filters, PIN and startup, Backup and restore and more rows.', 'Parent menu'],
  ['tv-sharing.webp', 'The GuardianSupportBlock menu on a TV: Use the shared block list is ticked; Share my blocks and Share word-hidden videos are not.', 'Shared list switches'],
  ['tv-words.webp', 'The Blocked words menu on a TV: Add a word or phrase, and Review and remove words.', 'Blocked words']
];
export const tour = () => {
  const steps = [['Open the parent menu', 'On the remote press Up, Up, Down, Down, Left, Right, Left, Right, then your PIN. Enable: GuardianSupportBlock sits among your own controls, such as Content filters.'],
    ['The shared list switches', 'Three separate switches. Use the shared block list is on from first start and can be switched off. Share my blocks and Share word-hidden videos are off until you turn them on.'],
    ['Keep your own rules', 'Blocked words and channels are yours and work without the shared list. A blocked word never leaves the TV.']];
  return '<div class="tour">' +
    steps.map(([t], i) => '<input type="radio" name="tour" id="tour' + (i + 1) + '" class="sr"' + (i === 0 ? ' checked' : '') + ' aria-label="Show screen ' + (i + 1) + ': ' + t + '">').join('') +
    '<ol class="tour-steps">' + steps.map(([t, p], i) => '<li><label for="tour' + (i + 1) + '"><span class="num" aria-hidden="true">' + (i + 1) + '</span><span><strong>' + t + '</strong><span class="why">' + p + '</span></span></label></li>').join('') + '</ol>' +
    '<figure class="tvfig"><div class="tvscroll" tabindex="0" role="group" aria-label="TV screen pictures"><div class="tvbox">' +
    TVS.map(([f, alt], i) => '<img class="shot sh' + (i + 1) + '" src="/assets/' + f + '" width="960" height="540" alt="' + alt + '"' + (i ? ' loading="lazy"' : '') + ' decoding="async">').join('') +
    '<img class="frame" src="/assets/tv-frame.png" width="1000" height="645" alt=""><span class="gloss" aria-hidden="true"></span></div></div>' +
    '<figcaption>The GuardianTube menu on a TV, captured on a computer and shown in a drawn TV frame. Pick a step to change the picture. The home screen behind the menu is a simple drawing, not a picture of YouTube.'+
    '</figcaption></figure></div>';
};

// Three privacy promises, each one true as written (the privacy page has the detail).
export const promises = () => '<div class="panel tint"><h2>Your privacy</h2><ul class="promises">' +
  [['No accounts for families, no names', 'The app makes a random install code for itself. The service keeps only a one-way hash of it, and only once you share something.'],
    ['Never a watch history', 'What your child watches is not sent to us. When you share a block, the channel or video ID, a category and the app version are sent with the install code.'],
    ['Your words stay on your TV', 'A blocked word is never sent. Sharing is off until you switch it on, and you can switch it off again at any time.']]
    .map(([t, p]) => '<li>' + svg('tick', '0 0 24 24', '<circle class="f-keep" cx="12" cy="12" r="11"/><path class="s-on" d="M7 12.5l3.2 3.2L17 9" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>') +
      '<span><strong>' + t + '</strong><span class="why">' + p + '</span></span></li>').join('') +
  '</ul><p class="note"><a href="/privacy">Read exactly what leaves the TV, and when</a></p></div>';

// What one entry on the shared list looks like.
export const listCard = (category) => '<figure class="mock" aria-label="Example of an entry on the shared list"><div class="entry">' +
  '<div class="entry-top"><span class="entry-ico">' + svg('', '0 0 24 24', '<path d="M4 9h16v11H4z M7 6h10 M9.5 3.5h5 M10.5 12.3v4.4l3.8-2.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>') + '</span>' +
  '<div><strong>Example channel</strong><div class="muted">Channel</div></div><span class="pill block">Listed</span></div>' +
  '<div class="entry-meta"><span class="pill">' + category + '</span><span class="muted">Checked by a person</span></div>' +
  '<p class="muted">What the list holds: an ID and a category. Not who reported it, not who decided, and not what anyone watched.</p></div>' +
  '<figcaption>Example of an entry on the shared list.</figcaption></figure>';

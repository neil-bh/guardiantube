// SPDX-License-Identifier: GPL-3.0-only
// The GuardianTube brand colours, in one place. They are the website's palette (site/src/style.css): the teal
// accent, a lighter teal for focus on dark screens, and the website's dark surfaces. Everything the app draws
// itself takes its colours from here; tools/mark.js and tools/build-standalone read this file too. ES5.
var GT = typeof GT === 'object' ? GT : {};

(function () {
  GT.BRAND = {
    accent: '#0f766e',       // the teal of the shield and the buttons (white text on it: 5.5 to 1)
    accentStrong: '#0a5a54', // a deeper teal for "on" states
    accentLight: '#5eead4',  // focus and highlight on dark screens (13 to 1 on the dark background)
    accentPale: '#99f6e4',   // a lighter edge for an active key
    onAccent: '#062321',     // dark text on the light teal
    red: '#d3202f',          // the screen in the logo and "Tube" in the name (5 to 1 on the light page)
    redLight: '#f23b43',     // the top of that screen
    redStrong: '#b5121f',    // the bottom of it
    redOnDark: '#ff6b73',    // "Tube" on a dark background (6 to 1)
    bg: '#0b1514',           // the dark screen behind the keypads
    surface: '#25403c',      // a key that is not selected (text on it: 9 to 1; 1.6 to 1 against the screen)
    text: '#e6f3f1',         // text on the dark screen
    muted: '#a3bbb7'         // hints and small print on the dark screen (8 to 1)
  };
})();

if (typeof module === 'object') module.exports = GT;

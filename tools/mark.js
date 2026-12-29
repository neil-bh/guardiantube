// SPDX-License-Identifier: GPL-3.0-only
// The GuardianTube mark, in one place: a teal shield with a white band, a red TV screen with a play button, and a white
// padlock that doubles as the TV's stand. The website, the README pictures, the launcher icons and the Settings icon are
// all drawn from here (tools/make-art, tools/build-site).
// The screen has straight sides and a white frame on purpose: with bulging sides it would be YouTube's own logo.
'use strict';
const BRAND = require('../clients/tizen/brand.js').BRAND;
const RIM = '#2bb8a6'; // a light edge, so the dark shield also stands out on a dark screen
const BOX = 880; // the mark is drawn in an 880 x 880 box

// A shield, symmetrical about x = 440: top point, shoulder (x, y, corner radius), bottom point.
function shield(top, x, y, r, bottom) {
  const X = 2 * 440 - x, side = y + r + 40, bend = side + (bottom - side) * 0.5, low = side + (bottom - side) * 0.87, cx = x + (440 - x) * 0.51;
  const half = [440, 440 - (440 - x) * 0.18];
  return 'M440 ' + top + 'C' + half[1] + ' ' + (top + (y - top) * 0.38) + ' ' + (x + (440 - x) * 0.46) + ' ' + (y - (y - top) * 0.2) + ' ' + (x + r) + ' ' + y +
    'Q' + x + ' ' + (y + r * 0.25) + ' ' + x + ' ' + (y + r * 1.2) + 'V' + side + 'C' + x + ' ' + bend + ' ' + cx + ' ' + low + ' 440 ' + bottom +
    'C' + (880 - cx) + ' ' + low + ' ' + X + ' ' + bend + ' ' + X + ' ' + side + 'V' + (y + r * 1.2) + 'Q' + X + ' ' + (y + r * 0.25) + ' ' + (X - r) + ' ' + y +
    'C' + (880 - x - (440 - x) * 0.46) + ' ' + (y - (y - top) * 0.2) + ' ' + (440 + (440 - x) * 0.18) + ' ' + (top + (y - top) * 0.38) + ' 440 ' + top + 'z';
}
const tidy = (s) => s.replace(/\d+\.\d+/g, (n) => String(Math.round(n * 10) / 10));
const play = (cx, cy, h, r) => { // a triangle with rounded corners: the stroke rounds them
  const w = h * 0.88, x = cx - w * 0.4;
  return '<path d="M' + x + ' ' + (cy - h / 2) + 'V' + (cy + h / 2) + 'L' + (x + w) + ' ' + cy + 'z" fill="#fff" stroke="#fff" stroke-width="' + r + '" stroke-linejoin="round"/>';
};

/** The whole mark. `id` keeps the gradients of two marks on one page apart. */
function mark(id) {
  const g = (n, a, b, v) => '<linearGradient id="' + id + n + '" x1="0" y1="0" x2="' + (v ? 0 : 0.6) + '" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient>';
  const f = (n) => 'fill="url(#' + id + n + ')"';
  return tidy('<defs>' + g('a', '#12897d', '#06443e') + g('b', '#ffffff', '#cfeae5', 1) + g('c', '#14b39f', '#08534c') + g('d', BRAND.redLight, BRAND.redStrong) + g('e', '#ffffff', '#dcebe8', 1) + '</defs>' +
    '<path ' + f('a') + ' stroke="' + RIM + '" stroke-width="9" d="' + shield(12, 56, 160, 40, 867) + '"/>' +
    '<path ' + f('b') + ' d="' + shield(60, 98, 200, 18, 820) + '"/>' +
    '<path ' + f('c') + ' d="' + shield(104, 132, 229, 8, 780) + '"/>' +
    '<rect x="190" y="243" width="500" height="284" rx="34" fill="#fff"/><rect x="203" y="256" width="474" height="258" rx="23" ' + f('d') + '/>' +
    play(440, 366, 122, 22) +
    '<path d="M390 590V540a50 50 0 0 1 100 0V590" fill="none" stroke="' + BRAND.accentStrong + '" stroke-width="50"/>' +
    '<path d="M390 590V540a50 50 0 0 1 100 0V590" fill="none" stroke="#fff" stroke-width="28"/>' +
    '<rect x="355" y="574" width="170" height="122" rx="22" ' + f('e') + '/>' +
    '<path d="M440 606a19 19 0 0 1 10 35.200v19a10 10 0 0 1-20 0v-19A19 19 0 0 1 440 606z" fill="' + BRAND.accentStrong + '"/>');
}

/** For small sizes (a browser tab, the site header): flat colours, a bigger screen and no padlock, which would only blur. */
function small() {
  return tidy('<path fill="' + BRAND.accent + '" stroke="' + RIM + '" stroke-width="24" d="' + shield(20, 64, 166, 40, 858) + '"/>' +
    '<rect x="150" y="238" width="580" height="350" rx="64" fill="#fff"/><rect x="186" y="274" width="508" height="278" rx="34" fill="' + BRAND.red + '"/>' + play(440, 413, 140, 24));
}

/** For the TV's app icon, drawn at about 160 pixels: flat colours and thick lines, but with the padlock. */
function bold() {
  const dark = '#06443e', bow = 'M376 610V562a64 64 0 0 1 128 0V610';
  return tidy('<path fill="' + BRAND.accent + '" stroke="' + dark + '" stroke-width="26" d="' + shield(20, 64, 166, 40, 858) + '"/>' +
    '<rect x="140" y="200" width="600" height="350" rx="60" fill="#fff"/><rect x="172" y="232" width="536" height="286" rx="34" fill="' + BRAND.red + '"/>' + play(440, 358, 132, 26) +
    '<path d="' + bow + '" fill="none" stroke="' + dark + '" stroke-width="84"/><rect x="318" y="582" width="244" height="188" rx="40" fill="' + dark + '"/>' +
    '<path d="' + bow + '" fill="none" stroke="#fff" stroke-width="40"/><rect x="340" y="602" width="200" height="146" rx="26" fill="#fff"/>' +
    '<circle cx="440" cy="664" r="25" fill="' + dark + '"/><rect x="430" y="664" width="20" height="54" rx="8" fill="' + dark + '"/>');
}

// "GuardianTube" as shapes, so it looks the same everywhere: Figtree Black (SIL Open Font License), set slightly tight.
// 1000 units to the em, baseline at 0.
const WORD = { width: 6451, top: -745, guardian: 'M393 12Q285 12 202 -34Q119 -81 72 -162Q25 -244 25 -350Q25 -456 72 -538Q119 -619 202 -666Q285 -712 393 -712Q464 -712 518 -692Q573 -672 613 -638Q653 -603 681 -558L527 -467Q513 -489 492 -506Q470 -523 444 -532Q419 -542 393 -542Q341 -542 301 -518Q261 -493 238 -450Q215 -407 215 -350Q215 -294 237 -250Q259 -206 300 -181Q342 -156 398 -156Q434 -156 463 -168Q492 -180 510 -202Q529 -223 534 -252H380V-392H712V-289Q709 -188 667 -121Q625 -54 554 -21Q484 12 393 12ZM929 12Q868 12 828 -12Q788 -37 768 -87Q749 -137 749 -214V-500H929V-244Q929 -216 936 -197Q942 -178 954 -168Q967 -158 986 -157Q1024 -156 1043 -175Q1062 -194 1062 -234V-500H1242V0H1072L1065 -61Q1041 -26 1006 -7Q971 12 929 12ZM1473 12Q1386 12 1338 -28Q1289 -67 1289 -141Q1289 -219 1338 -256Q1386 -294 1473 -294H1599Q1596 -327 1581 -348Q1566 -368 1525 -368Q1500 -368 1484 -356Q1468 -344 1457 -328L1300 -378Q1321 -419 1352 -449Q1384 -479 1426 -496Q1469 -512 1521 -512Q1601 -512 1658 -483Q1715 -454 1745 -402Q1775 -350 1775 -281V0H1606L1604 -44Q1582 -16 1548 -2Q1515 12 1473 12ZM1520 -114Q1545 -114 1563 -123Q1581 -132 1591 -149Q1601 -166 1601 -188V-191H1544Q1509 -191 1490 -179Q1471 -167 1471 -145Q1471 -130 1484 -122Q1497 -114 1520 -114ZM1842 0V-500H2022V-406Q2054 -453 2102 -478Q2149 -502 2199 -502V-326Q2152 -326 2112 -318Q2071 -309 2046 -292Q2022 -275 2022 -251V0ZM2442 12Q2371 12 2320 -19Q2270 -50 2243 -109Q2216 -168 2216 -250Q2216 -333 2243 -392Q2270 -450 2320 -481Q2371 -512 2442 -512Q2486 -512 2520 -496Q2553 -480 2575 -449V-700H2755V0H2584L2579 -56Q2557 -23 2522 -6Q2488 12 2442 12ZM2490 -154Q2513 -154 2531 -164Q2549 -174 2560 -192Q2572 -211 2575 -234V-266Q2572 -289 2560 -307Q2549 -325 2530 -335Q2512 -345 2489 -345Q2465 -345 2446 -333Q2426 -321 2415 -300Q2404 -278 2404 -250Q2404 -222 2416 -200Q2427 -179 2446 -166Q2466 -154 2490 -154ZM2837 0V-500H3017V0ZM2927 -548Q2887 -548 2857 -578Q2827 -608 2827 -648Q2827 -689 2857 -718Q2887 -748 2927 -748Q2968 -748 2998 -718Q3027 -689 3027 -648Q3027 -608 2998 -578Q2968 -548 2927 -548ZM3258 12Q3171 12 3122 -28Q3074 -67 3074 -141Q3074 -219 3122 -256Q3171 -294 3258 -294H3384Q3381 -327 3366 -348Q3351 -368 3310 -368Q3285 -368 3269 -356Q3253 -344 3242 -328L3085 -378Q3106 -419 3138 -449Q3169 -479 3212 -496Q3254 -512 3306 -512Q3386 -512 3443 -483Q3500 -454 3530 -402Q3560 -350 3560 -281V0H3391L3389 -44Q3367 -16 3334 -2Q3300 12 3258 12ZM3305 -114Q3330 -114 3348 -123Q3366 -132 3376 -149Q3386 -166 3386 -188V-191H3329Q3294 -191 3275 -179Q3256 -167 3256 -145Q3256 -130 3269 -122Q3282 -114 3305 -114ZM3627 0V-500H3797L3804 -439Q3828 -474 3863 -493Q3898 -512 3940 -512Q4001 -512 4041 -488Q4081 -463 4100 -413Q4120 -363 4120 -286V0H3940V-256Q3940 -285 3934 -304Q3927 -322 3914 -332Q3902 -342 3883 -343Q3845 -345 3826 -326Q3807 -307 3807 -266V0Z', tube: 'M4357 0V-530H4159V-700H4739V-530H4542V0ZM4958 12Q4897 12 4857 -12Q4817 -37 4798 -87Q4778 -137 4778 -214V-500H4958V-244Q4958 -216 4964 -197Q4971 -178 4984 -168Q4996 -158 5015 -157Q5053 -156 5072 -175Q5091 -194 5091 -234V-500H5271V0H5101L5094 -61Q5070 -26 5035 -7Q5000 12 4958 12ZM5657 12Q5611 12 5577 -6Q5543 -23 5520 -57L5514 0H5343V-700H5523V-448Q5546 -480 5579 -496Q5612 -512 5657 -512Q5728 -512 5778 -481Q5829 -450 5856 -392Q5883 -333 5883 -250Q5883 -168 5856 -109Q5829 -50 5778 -19Q5728 12 5657 12ZM5609 -154Q5634 -154 5653 -166Q5672 -179 5684 -201Q5695 -222 5695 -250Q5695 -278 5684 -299Q5673 -321 5654 -333Q5635 -345 5610 -345Q5585 -345 5565 -333Q5545 -321 5534 -299Q5523 -278 5523 -250Q5523 -222 5534 -200Q5545 -179 5564 -166Q5584 -154 5609 -154ZM6183 12Q6102 12 6039 -21Q5976 -54 5940 -113Q5905 -172 5905 -250Q5905 -328 5940 -387Q5975 -446 6037 -479Q6099 -512 6180 -512Q6257 -512 6316 -478Q6374 -445 6408 -377Q6441 -309 6441 -205H6091Q6096 -168 6118 -146Q6141 -125 6178 -125Q6211 -125 6236 -140Q6260 -156 6266 -179L6424 -130Q6406 -78 6366 -46Q6327 -15 6278 -2Q6230 12 6183 12ZM6092 -315H6258Q6253 -343 6240 -359Q6227 -375 6210 -382Q6193 -388 6175 -388Q6157 -388 6140 -382Q6123 -375 6110 -359Q6097 -343 6092 -315Z' };
/** The name in two colours, `width` wide, with its baseline at (x, y). */
function word(x, y, width, guardian, tube) {
  return '<g transform="translate(' + x + ' ' + y + ') scale(' + (width / WORD.width).toFixed(4) + ')"><path fill="' + guardian + '" d="' + WORD.guardian + '"/><path fill="' + tube + '" d="' + WORD.tube + '"/></g>';
}

const svg = (inner, size, more) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + BOX + ' ' + BOX + '"' + (size ? ' width="' + size + '" height="' + size + '"' : '') + (more || '') + '>' + inner + '</svg>';

module.exports = { BOX, mark, small, bold, word, svg };

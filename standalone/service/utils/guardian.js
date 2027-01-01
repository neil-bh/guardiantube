// SPDX-License-Identifier: GPL-3.0-only
// What GuardianTube adds to TizenTube Standalone's service, in one place: its script comes from the package instead of
// a CDN and goes first in the page, YouTube is never shown without it, and the proxy only serves this TV.
"use strict";

const fs = require('fs');
const os = require('os');

const LOCAL = '/yt-guardian/userScript.js';
const TYPE = 'application/javascript; charset=utf-8';

// tools/build-standalone puts the script beside the built service.
function script() {
    return fs.readFileSync(__dirname + '/userScript.js', 'utf8');
}

const STOPPED = 'GuardianTube could not start, so YouTube is not shown. Close the app and open it again. ' +
    'If this stays, turn the TV off and on again at the wall.';
// Runs right after our script: if the filter is not there, it stops the page and covers it.
const CHECK = '<script>if(!(window.guardianTube&&window.guardianTube.settings)){if(window.stop)window.stop();(function(d){' +
    'var e=d.createElement("div");e.id="guardiantube-stopped";e.style.cssText="position:fixed;top:0;left:0;width:100%;height:100%;' +
    'z-index:2147483647;background:#0b1513;color:#fff;font:36px sans-serif;padding:20% 10%;box-sizing:border-box;text-align:center";' +
    'e.textContent="' + STOPPED + '";d.body.appendChild(e)})(document)}</script>';

// Our script first in the page's body, before YouTube's own code. A page it cannot be put in is not shown either.
function insert(page) {
    if (page.search(/<body[^>]*>/) === -1) return '<html><body>' + STOPPED + '</body></html>';
    return page.replace(/<body[^>]*>/, tag => tag + '<script src="' + LOCAL + '?ver=' + Date.now() + '"></script>' + CHECK);
}

// Is this one of the TV's own addresses? The proxy listens on every address; only the TV itself may use it.
function own(address) {
    if (!address) return true;
    address = String(address).replace(/^::ffff:/, '');
    if (/^127\./.test(address) || address === '::1') return true;
    try {
        const all = os.networkInterfaces();
        for (const name in all) {
            for (let i = 0; i < all[name].length; i++) if (all[name][i].address === address) return true;
        }
    } catch (e) {
        return true;
    }
    return false;
}

module.exports = { LOCAL, TYPE, script, insert, own };

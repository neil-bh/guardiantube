#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
// support-qr: prints the lines tools/build puts in the bundle for the Support screen: the Sponsor page address and its
// QR code as a PNG data address. The address comes from site/src/config.js, the one place the website's address is kept.
'use strict';
const path = require('path');
const config = require(path.join(__dirname, '..', 'site', 'src', 'config.js'));
const { dataUrl } = require('./qr.js');

if (!/^https:\/\/[\w.-]+$/.test(config.SITE_URL || '')) { console.error('support-qr: SITE_URL in site/src/config.js must be an https address with no path'); process.exit(1); }
const address = config.SITE_URL + '/sponsor/';
console.log('YTG.SPONSOR_URL = ' + JSON.stringify(address) + ';');
console.log('YTG.GUIDE_URL = ' + JSON.stringify(config.SITE_URL + '/guide/') + ';');
console.log('YTG.SETUP_URL = ' + JSON.stringify(config.SITE_URL + '/set-up/') + ';');
console.log('YTG.SUPPORT_QR = ' + JSON.stringify(dataUrl(address, 8)) + ';');

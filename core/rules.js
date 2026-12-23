// SPDX-License-Identifier: GPL-3.0-only
// Guardian rules: one channel ID in, 'allow' | 'warn' | 'block' out. ES5: this runs on old TV engines.
var YTG = typeof YTG === 'object' ? YTG : {};

// The browser's own JSON.parse, taken before the hook replaces it, so reading or copying our own data never runs the
// filter on it. (Loaded first, so in the app this is always the original.)
YTG.rawParse = YTG.rawParse || JSON.parse;
YTG.clone = function (value) { return YTG.rawParse(JSON.stringify(value)); };

// rules = { mode: 'approved' | 'blocklist',
//           categories: ['violence_horror', ...], allow: [ids], block: [ids],
//           channels: { UC...: { categories: [...], action: 'block' | 'warn' } } }
// Channel names compare without case or surrounding space. This is also the form names are STORED in, so it
// must never change: looser matching is done by YTG.nameKey on both sides at the time of comparing.
YTG.norm = function (name) {
  return String(name || '').trim().toLowerCase();
};

// ---- One normaliser for words and names: text that only LOOKS different folds to the same plain form. ----
(function () {
  // Letters of other alphabets (and odd Latin ones) that are drawn like a Latin letter. Applied after lower-casing.
  var LOOK = {
    // Cyrillic
    'а': 'a', 'в': 'b', 'е': 'e', 'і': 'i', 'ј': 'j', 'к': 'k', 'м': 'm',
    'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x',
    'ѕ': 's', 'ԁ': 'd', 'ԛ': 'q', 'ԝ': 'w', 'һ': 'h', 'ү': 'y', 'ґ': 'r',
    // Greek
    'α': 'a', 'β': 'b', 'ε': 'e', 'η': 'n', 'ι': 'i', 'κ': 'k', 'ν': 'v',
    'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'ω': 'w', 'ϲ': 'c',
    'ϳ': 'j',
    // Latin letters that no decomposition turns into a plain one
    'ɡ': 'g', 'ı': 'i', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ß': 'ss', 'æ': 'ae',
    'œ': 'oe', 'ð': 'd', 'ɑ': 'a', 'ǀ': 'l', 'ɩ': 'i', 'ᴀ': 'a', 'ʙ': 'b',
    'ᴄ': 'c', 'ᴅ': 'd', 'ᴇ': 'e', 'ɢ': 'g', 'ʜ': 'h', 'ɪ': 'i', 'ᴊ': 'j',
    'ᴋ': 'k', 'ʟ': 'l', 'ᴍ': 'm', 'ɴ': 'n', 'ᴏ': 'o', 'ᴘ': 'p', 'ʀ': 'r',
    'ꜱ': 's', 'ᴛ': 't', 'ᴜ': 'u', 'ᴠ': 'v', 'ᴡ': 'w', 'ʏ': 'y', 'ᴢ': 'z'
  };
  // For engines with no String.prototype.normalize: the accented Latin letters, by base letter.
  var ACCENTS = { a: 'àáâãäåāăąǎ', c: 'çćĉċč',
    d: 'ď', e: 'èéêëēĕėęě', g: 'ĝğġģ',
    h: 'ĥ', i: 'ìíîïĩīĭįǐ', j: 'ĵ', k: 'ķ',
    l: 'ĺļľ', n: 'ñńņň', o: 'òóôõöōŏőǒ',
    r: 'ŕŗř', s: 'śŝşšſ', t: 'ţť',
    u: 'ùúûüũūŭůűųǔ', w: 'ŵ', y: 'ýÿŷ',
    z: 'źżž' };
  var PLAIN = {};
  Object.keys(ACCENTS).forEach(function (base) {
    ACCENTS[base].split('').forEach(function (c) { PLAIN[c] = base; });
  });
  // Marks that sit on a letter (after decomposition), and characters that take no room at all.
  var MARKS = /[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]/g;
  var UNSEEN = /[­͏؜᠎​-‏‪-‮⁠-⁤︀-️﻿]/g;
  var ASTRAL = /[\ud800-\udbff][\udc00-\udfff]/g;

  // What normalize('NFKD') would do for the forms seen in titles, where the engine has none.
  function byTable(text) {
    return text.replace(ASTRAL, function (pair) {
      // Mathematical letters (bold, italic, script...): 13 alphabets of 52 letters, then digits.
      var cp = (pair.charCodeAt(0) - 0xd800) * 0x400 + (pair.charCodeAt(1) - 0xdc00) + 0x10000;
      if (cp >= 0x1d400 && cp <= 0x1d6a3) {
        var at = (cp - 0x1d400) % 52;
        return String.fromCharCode(at < 26 ? 65 + at : 97 + at - 26);
      }
      if (cp >= 0x1d7ce && cp <= 0x1d7ff) return String.fromCharCode(48 + (cp - 0x1d7ce) % 10);
      // Squared and circled capitals.
      if (cp >= 0x1f130 && cp <= 0x1f149) return String.fromCharCode(65 + cp - 0x1f130);
      if (cp >= 0x1f150 && cp <= 0x1f169) return String.fromCharCode(65 + cp - 0x1f150);
      if (cp >= 0x1f170 && cp <= 0x1f189) return String.fromCharCode(65 + cp - 0x1f170);
      return pair;
    }).replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); })
      .replace(/[Ⓐ-Ⓩ]/g, function (c) { return String.fromCharCode(65 + c.charCodeAt(0) - 0x24b6); })
      .replace(/[ⓐ-ⓩ]/g, function (c) { return String.fromCharCode(97 + c.charCodeAt(0) - 0x24d0); })
      .replace(/　/g, ' ');
  }

  // Lower case, no accents, no unseen characters, full-width and look-alike letters as plain Latin ones.
  // plain = true forces the table (used by the tests to prove the fallback).
  YTG.fold = function (text, plain) {
    var s = String(text == null ? '' : text);
    var native = !plain && typeof s.normalize === 'function';
    if (native) {
      try { s = s.normalize('NFKD'); } catch (e) { native = false; }
    }
    if (!native) s = byTable(s);
    s = s.replace(MARKS, '').replace(UNSEEN, '');
    if (native) {
      // Put back together what must stay together (Korean syllables, Japanese voiced kana).
      try { s = s.normalize('NFC'); } catch (e2) { /* stays decomposed */ }
    }
    s = s.toLowerCase().replace(MARKS, '');
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c >= ' ' && c <= '~') { out += c; continue; }
      out += Object.prototype.hasOwnProperty.call(LOOK, c) ? LOOK[c]
        : Object.prototype.hasOwnProperty.call(PLAIN, c) ? PLAIN[c] : c;
    }
    return out;
  };

  // Letters and digits of the scripts YouTube titles are written in; everything else is a gap between words.
  YTG.LETTERS = 'a-z0-9À-ÖØ-öø-ɏͰ-ϿЀ-ӿ֐-ۿऀ-෿฀-໿぀-ヿ㐀-鿿가-힯';
  var GAPS = new RegExp('[^' + YTG.LETTERS + ']+', 'g');

  // A channel name as it is compared: folded, with decoration, punctuation and extra spaces gone. A renamed
  // channel ("Bad  Channel", "Bad Channel ✔", one Cyrillic letter) still matches its block.
  var keys = {}, kept = 0;
  YTG.nameKey = function (name) {
    var raw = String(name == null ? '' : name);
    if (Object.prototype.hasOwnProperty.call(keys, raw)) return keys[raw];
    var key = YTG.fold(raw).replace(GAPS, ' ').replace(/^ | $/g, '');
    // A name made only of symbols keeps its plain form, so two such names are not taken for each other.
    if (!key) key = YTG.norm(raw);
    if (kept++ > 4000) { keys = {}; kept = 0; }
    keys[raw] = key;
    return key;
  };
  // Whether a shown name is on a list of stored names.
  YTG.nameListed = function (list, name) {
    if (!list || !list.length) return false;
    var key = YTG.nameKey(name);
    if (!key) return false;
    for (var i = 0; i < list.length; i++) if (list[i] === key || YTG.nameKey(list[i]) === key) return true;
    return false;
  };
})();

// name is the channel's shown name. Signed-in TV tiles often carry no ID, so a parent's choices also go
// by name; a name can allow only where there is no ID to check. A block by name matches loosely (nameKey);
// an exception by name only matches the name exactly as stored, so a look-alike never earns one.
YTG.decide = function (channelId, rules, name) {
  var has = function (list) { return !!list && list.indexOf(channelId) !== -1; };
  var n = YTG.norm(name);
  var named = function (list) { return !!n && !!list && list.indexOf(n) !== -1; };
  if (channelId && has(rules.allow)) return 'allow'; // a parent's exception beats everything
  if ((channelId && has(rules.block)) || (!!n && YTG.nameListed(rules.blockNames, name))) return 'block';
  if (!channelId && named(rules.allowNames)) return 'allow';
  if (channelId) {
    var entry = rules.channels && Object.prototype.hasOwnProperty.call(rules.channels, channelId) && rules.channels[channelId];
    if (entry && (entry.categories || []).some(function (c) { return (rules.categories || []).indexOf(c) !== -1; })) {
      if (rules.mode !== 'approved') return entry.action === 'warn' ? 'warn' : 'block';
    }
  }
  return rules.mode === 'approved' ? 'block' : 'allow';
};

// A video on the community list (rules.videos), under a category that is switched on. A channel the family
// allowed wins: by ID, or by name where there is no ID to check.
YTG.videoBlocked = function (videoId, channelId, rules, name) {
  var entry = videoId && rules.videos && Object.prototype.hasOwnProperty.call(rules.videos, videoId) && rules.videos[videoId];
  if (!entry || !(entry.categories || []).some(function (c) { return (rules.categories || []).indexOf(c) !== -1; })) return false;
  if (channelId) return (rules.allow || []).indexOf(channelId) === -1;
  var n = YTG.norm(name);
  return !n || (rules.allowNames || []).indexOf(n) === -1;
};

if (typeof module === 'object') module.exports = YTG;

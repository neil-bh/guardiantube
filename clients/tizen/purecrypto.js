// SPDX-License-Identifier: GPL-3.0-only
// SHA-256, HMAC, PBKDF2 and AES-256-GCM in plain script, for a TV whose engine has no crypto.subtle (or one that
// fails). Byte for byte the same results as WebCrypto, so a backup made on one kind of TV opens on any other;
// tests/backup.test.js holds the known answers and checks both directions against node's WebCrypto.
// Nothing here makes random numbers: the caller supplies the IV. ES5 plus typed arrays; PBKDF2 alone needs Promise.
var YTG = typeof YTG === 'object' ? YTG : require('./loader.js');

(function () {
  if (typeof Uint8Array !== 'function' || typeof Int32Array !== 'function') return; // YTG.pure stays undefined

  // ---- SHA-256 ----
  var K = new Int32Array(64), H0 = new Int32Array(8);
  (function () {
    var found = 0;
    for (var n = 2; found < 64; n++) {
      var prime = true;
      for (var d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
      if (!prime) continue;
      if (found < 8) H0[found] = (Math.pow(n, 1 / 2) % 1) * 4294967296;
      K[found++] = (Math.pow(n, 1 / 3) % 1) * 4294967296;
    }
  })();

  // One block: w[0..15] is the block (w[16..63] is scratch), `from` the state before, `to` the state after.
  function compress(from, w, to) {
    var a = from[0], b = from[1], c = from[2], d = from[3], e = from[4], f = from[5], g = from[6], h = from[7], i, x, y, t1, t2;
    for (i = 16; i < 64; i++) {
      x = w[i - 15];
      y = w[i - 2];
      w[i] = (w[i - 16] + w[i - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) +
        ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10))) | 0;
    }
    for (i = 0; i < 64; i++) {
      t1 = (h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    to[0] = (from[0] + a) | 0; to[1] = (from[1] + b) | 0; to[2] = (from[2] + c) | 0; to[3] = (from[3] + d) | 0;
    to[4] = (from[4] + e) | 0; to[5] = (from[5] + f) | 0; to[6] = (from[6] + g) | 0; to[7] = (from[7] + h) | 0;
  }

  function wordsToBytes(words) {
    var out = new Uint8Array(words.length * 4);
    for (var i = 0; i < words.length; i++) {
      out[i * 4] = words[i] >>> 24; out[i * 4 + 1] = words[i] >>> 16; out[i * 4 + 2] = words[i] >>> 8; out[i * 4 + 3] = words[i];
    }
    return out;
  }

  // Hashes `bytes` on from `state`, which has already taken in `before` bytes (a multiple of 64). -> 8 words.
  function finish(state, before, bytes) {
    var total = before + bytes.length, padded = new Uint8Array(((bytes.length + 8) >> 6) * 64 + 64);
    var st = new Int32Array(state), w = new Int32Array(64), i, j;
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    // The length in bits, as 64 bits: the top word is total / 2^29.
    var bitsHigh = Math.floor(total / 536870912), bitsLow = (total << 3) >>> 0, end = padded.length;
    padded[end - 8] = bitsHigh >>> 24; padded[end - 7] = bitsHigh >>> 16; padded[end - 6] = bitsHigh >>> 8; padded[end - 5] = bitsHigh;
    padded[end - 4] = bitsLow >>> 24; padded[end - 3] = bitsLow >>> 16; padded[end - 2] = bitsLow >>> 8; padded[end - 1] = bitsLow;
    for (i = 0; i < end; i += 64) {
      for (j = 0; j < 16; j++) w[j] = padded[i + j * 4] << 24 | padded[i + j * 4 + 1] << 16 | padded[i + j * 4 + 2] << 8 | padded[i + j * 4 + 3];
      compress(st, w, st);
    }
    return st;
  }
  function sha256(bytes) { return wordsToBytes(finish(H0, 0, bytes)); }

  // ---- HMAC-SHA-256. The key's two padded blocks are hashed once and reused for every message. ----
  function hmacKey(key) {
    if (key.length > 64) key = sha256(key);
    var inner = new Int32Array(8), outer = new Int32Array(8), w = new Int32Array(64), block = new Uint8Array(64), j;
    block.set(key);
    for (j = 0; j < 16; j++) w[j] = (block[j * 4] << 24 | block[j * 4 + 1] << 16 | block[j * 4 + 2] << 8 | block[j * 4 + 3]) ^ 0x36363636;
    compress(H0, w, inner);
    for (j = 0; j < 16; j++) w[j] = (block[j * 4] << 24 | block[j * 4 + 1] << 16 | block[j * 4 + 2] << 8 | block[j * 4 + 3]) ^ 0x5c5c5c5c;
    compress(H0, w, outer);
    return { inner: inner, outer: outer };
  }
  function hmacWords(states, message) { return finish(states.outer, 64, wordsToBytes(finish(states.inner, 64, message))); }
  function hmac(key, message) { return wordsToBytes(hmacWords(hmacKey(key), message)); }

  // ---- PBKDF2-HMAC-SHA-256 ----
  // The work is two hash blocks a round, done on words with no allocation. slice(n) runs up to n rounds and says
  // whether it has finished, so the caller decides how to share the time.
  function pbkdf2Job(password, salt, iterations, length) {
    var states = hmacKey(password), blocks = Math.ceil(length / 32), out = new Uint8Array(blocks * 32);
    var w = new Int32Array(64), u = new Int32Array(8), t = new Int32Array(8), mid = new Int32Array(8);
    var block = 0, round = 0, j;
    function start() {
      var first = new Uint8Array(salt.length + 4);
      first.set(salt);
      first[salt.length] = (block + 1) >>> 24; first[salt.length + 1] = (block + 1) >>> 16;
      first[salt.length + 2] = (block + 1) >>> 8; first[salt.length + 3] = block + 1;
      u.set(hmacWords(states, first));
      t.set(u);
      round = 1;
    }
    return { slice: function (rounds) {
      while (block < blocks) {
        if (round === 0) start();
        for (; round < iterations && rounds > 0; round++, rounds--) {
          // HMAC of a 32-byte message: one block after each of the key's two.
          for (j = 0; j < 8; j++) w[j] = u[j];
          w[8] = 0x80000000 | 0; w[9] = 0; w[10] = 0; w[11] = 0; w[12] = 0; w[13] = 0; w[14] = 0; w[15] = 768;
          compress(states.inner, w, mid);
          for (j = 0; j < 8; j++) w[j] = mid[j];
          w[8] = 0x80000000 | 0; w[9] = 0; w[10] = 0; w[11] = 0; w[12] = 0; w[13] = 0; w[14] = 0; w[15] = 768;
          compress(states.outer, w, u);
          for (j = 0; j < 8; j++) t[j] ^= u[j];
        }
        if (round < iterations) return false;
        out.set(wordsToBytes(t), block * 32);
        block++;
        round = 0;
      }
      return true;
    }, result: function () { return new Uint8Array(out.subarray(0, length)); } };
  }
  function pbkdf2Sync(password, salt, iterations, length) {
    var job = pbkdf2Job(password, salt, iterations, length);
    while (!job.slice(100000)) { /* keep going */ }
    return job.result();
  }
  // In short turns (about 30 ms each), so the screen and the remote stay alive while it runs. defer = how to
  // yield (setTimeout unless given).
  function pbkdf2(password, salt, iterations, length, defer) {
    var later = defer || function (fn) { setTimeout(fn, 0); };
    return new Promise(function (resolve, reject) {
      var job = pbkdf2Job(password, salt, iterations, length);
      var turn = function () {
        try {
          var until = Date.now() + 30;
          do {
            if (job.slice(500)) return resolve(job.result());
          } while (Date.now() < until);
          later(turn);
        } catch (e) {
          reject(e);
        }
      };
      turn();
    });
  }

  // ---- AES (encrypting one block is all GCM needs) ----
  var SBOX = new Uint8Array(256);
  (function () {
    var p = 1, q = 1;
    do {
      p = (p ^ (p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 0xff;
      q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff;
      if (q & 0x80) q ^= 0x09;
      var x = q ^ (q << 1 | q >>> 7) ^ (q << 2 | q >>> 6) ^ (q << 3 | q >>> 5) ^ (q << 4 | q >>> 4);
      SBOX[p] = (x ^ 0x63) & 0xff;
    } while (p !== 1);
    SBOX[0] = 0x63;
  })();
  // -> the round keys as bytes (11, 13 or 15 rounds' worth for a 16, 24 or 32 byte key).
  function aesKey(key) {
    var nk = key.length / 4, rounds = nk + 6, out = new Uint8Array(16 * (rounds + 1)), rcon = 1, i, t0, t1, t2, t3, swap;
    out.set(key);
    for (i = key.length; i < out.length; i += 4) {
      t0 = out[i - 4]; t1 = out[i - 3]; t2 = out[i - 2]; t3 = out[i - 1];
      if ((i / 4) % nk === 0) {
        swap = t0; t0 = SBOX[t1] ^ rcon; t1 = SBOX[t2]; t2 = SBOX[t3]; t3 = SBOX[swap];
        rcon = (rcon << 1 ^ (rcon & 0x80 ? 0x11b : 0)) & 0xff;
      } else if (nk > 6 && (i / 4) % nk === 4) {
        t0 = SBOX[t0]; t1 = SBOX[t1]; t2 = SBOX[t2]; t3 = SBOX[t3];
      }
      out[i] = out[i - key.length] ^ t0; out[i + 1] = out[i - key.length + 1] ^ t1;
      out[i + 2] = out[i - key.length + 2] ^ t2; out[i + 3] = out[i - key.length + 3] ^ t3;
    }
    return out;
  }
  function aesBlock(keys, input, output) {
    var s = new Uint8Array(16), t = new Uint8Array(16), rounds = keys.length / 16 - 1, r, c, i, a0, a1, a2, a3, all;
    for (i = 0; i < 16; i++) s[i] = input[i] ^ keys[i];
    for (r = 1; r <= rounds; r++) {
      // SubBytes and ShiftRows together: byte (row, column) comes from column + row.
      for (c = 0; c < 4; c++) for (i = 0; i < 4; i++) t[c * 4 + i] = SBOX[s[((c + i) & 3) * 4 + i]];
      if (r < rounds) {
        for (c = 0; c < 16; c += 4) {
          a0 = t[c]; a1 = t[c + 1]; a2 = t[c + 2]; a3 = t[c + 3];
          all = a0 ^ a1 ^ a2 ^ a3;
          t[c] = a0 ^ all ^ xtime(a0 ^ a1); t[c + 1] = a1 ^ all ^ xtime(a1 ^ a2);
          t[c + 2] = a2 ^ all ^ xtime(a2 ^ a3); t[c + 3] = a3 ^ all ^ xtime(a3 ^ a0);
        }
      }
      for (i = 0; i < 16; i++) s[i] = t[i] ^ keys[r * 16 + i];
    }
    for (i = 0; i < 16; i++) output[i] = s[i];
  }
  function xtime(x) { return ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff; }

  // ---- GCM, for a 12-byte IV and no extra authenticated data ----
  // x = x times h in GF(2^128); both are four 32-bit words, most significant first.
  function gmult(x, h) {
    var z0 = 0, z1 = 0, z2 = 0, z3 = 0, v0 = h[0], v1 = h[1], v2 = h[2], v3 = h[3], i, low;
    for (i = 0; i < 128; i++) {
      if (x[i >>> 5] & (1 << (31 - (i & 31)))) { z0 ^= v0; z1 ^= v1; z2 ^= v2; z3 ^= v3; }
      low = v3 & 1;
      v3 = v3 >>> 1 | v2 << 31; v2 = v2 >>> 1 | v1 << 31; v1 = v1 >>> 1 | v0 << 31; v0 = v0 >>> 1;
      if (low) v0 ^= 0xe1000000;
    }
    x[0] = z0; x[1] = z1; x[2] = z2; x[3] = z3;
  }
  function word(bytes, at) {
    return (bytes[at] || 0) << 24 | (bytes[at + 1] || 0) << 16 | (bytes[at + 2] || 0) << 8 | (bytes[at + 3] || 0);
  }
  // The 16-byte tag for `sealed` (the ciphertext).
  function gcmTag(keys, iv, sealed) {
    var zero = new Uint8Array(16), hBytes = new Uint8Array(16), j0 = new Uint8Array(16), mask = new Uint8Array(16), i;
    aesBlock(keys, zero, hBytes);
    var h = [word(hBytes, 0), word(hBytes, 4), word(hBytes, 8), word(hBytes, 12)], x = [0, 0, 0, 0];
    for (i = 0; i < sealed.length; i += 16) {
      // Past the end reads as zero, which is the padding GCM asks for.
      x[0] ^= word(sealed, i); x[1] ^= word(sealed, i + 4); x[2] ^= word(sealed, i + 8); x[3] ^= word(sealed, i + 12);
      gmult(x, h);
    }
    x[2] ^= Math.floor(sealed.length / 536870912);
    x[3] ^= sealed.length << 3;
    gmult(x, h);
    j0.set(iv);
    j0[15] = 1;
    aesBlock(keys, j0, mask);
    var tag = wordsToBytes(x);
    for (i = 0; i < 16; i++) tag[i] ^= mask[i];
    return tag;
  }
  // Counter mode from block 2 on (block 1 masks the tag). The same call seals and opens.
  function gcmStream(keys, iv, input) {
    var counter = new Uint8Array(16), pad = new Uint8Array(16), out = new Uint8Array(input.length), n = 2, i, j;
    counter.set(iv);
    for (i = 0; i < input.length; i += 16, n++) {
      counter[12] = n >>> 24; counter[13] = n >>> 16; counter[14] = n >>> 8; counter[15] = n;
      aesBlock(keys, counter, pad);
      for (j = 0; j < 16 && i + j < input.length; j++) out[i + j] = input[i + j] ^ pad[j];
    }
    return out;
  }
  // -> ciphertext followed by its 16-byte tag, as WebCrypto's AES-GCM gives it.
  function gcmEncrypt(key, iv, plain) {
    if (iv.length !== 12) throw new Error('the IV must be 12 bytes');
    var keys = aesKey(key), sealed = gcmStream(keys, iv, plain), out = new Uint8Array(sealed.length + 16);
    out.set(sealed);
    out.set(gcmTag(keys, iv, sealed), sealed.length);
    return out;
  }
  // -> the plain bytes, or null when the tag does not match (another key, or changed text).
  function gcmDecrypt(key, iv, data) {
    if (iv.length !== 12 || data.length < 16) return null;
    var keys = aesKey(key), sealed = data.subarray(0, data.length - 16), tag = gcmTag(keys, iv, sealed), differ = 0;
    for (var i = 0; i < 16; i++) differ |= tag[i] ^ data[sealed.length + i];
    return differ ? null : gcmStream(keys, iv, sealed);
  }

  YTG.pure = { sha256: sha256, hmac: hmac, pbkdf2: pbkdf2, pbkdf2Sync: pbkdf2Sync, gcmEncrypt: gcmEncrypt, gcmDecrypt: gcmDecrypt };

  // ---- The PIN at rest: PBKDF2 with its own random salt, never the presses themselves. A PIN is short, so this
  // stops it being READ from storage or from the app's file; it cannot stop someone with a computer and a copy of
  // the record from trying every PIN. family.json may carry such a record as pinHash. ----
  YTG.PIN_ROUNDS = 4000;
  function ascii(text) {
    var out = new Uint8Array(text.length);
    for (var i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
    return out;
  }
  function unhex(text) {
    var out = new Uint8Array(text.length >> 1);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(text.substr(i * 2, 2), 16);
    return out;
  }
  function tohex(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return out;
  }
  YTG.hex = tohex;
  // salt = 32 hex characters (16 random bytes).
  YTG.pinRecord = function (pin, salt, rounds) {
    rounds = rounds || YTG.PIN_ROUNDS;
    return { v: 1, salt: salt, rounds: rounds,
      hash: tohex(pbkdf2Sync(ascii('guardiantube-pin:' + String(pin)), unhex(salt), rounds, 32)) };
  };
  // Whether `entry` is the PIN the record was made from. The whole hash is always compared.
  YTG.pinCheck = function (record, entry) {
    if (!YTG.pinRecordOk(record)) return false;
    var got = YTG.pinRecord(entry, record.salt, Number(record.rounds)).hash, differ = 0;
    for (var i = 0; i < 64; i++) differ |= got.charCodeAt(i) ^ String(record.hash).charCodeAt(i);
    return differ === 0;
  };
  // Random bytes that are fit to make an ID or a salt from. The TV's own generator when it has one. Without it:
  // a generator of our own (HMAC-SHA-256 in counter mode) keyed from everything here that an outsider cannot
  // know or repeat: the clock to the millisecond, a fine timer, how long a fixed piece of work took (several
  // times over), Math.random (as one input among many, never the answer by itself) and whatever `more` holds.
  // Weaker than the TV's own, far stronger than Math.random alone. -> { bytes, source: 'crypto' | 'mixed' }
  YTG.randomBytes = function (crypto, n, more) {
    var out = new Uint8Array(n), i;
    try {
      if (crypto && typeof crypto.getRandomValues === 'function') {
        crypto.getRandomValues(out);
        return { bytes: out, source: 'crypto' };
      }
    } catch (e) { /* fall through to our own */ }
    var seed = [String(more || ''), String(new Date().getTime())], spin = 0;
    for (i = 0; i < 16; i++) {
      var t = new Date().getTime(), turns = 0;
      while (new Date().getTime() === t && turns < 200000) turns++;
      spin += turns;
      seed.push(String(turns), String(Math.random()));
      if (typeof performance === 'object' && performance && typeof performance.now === 'function') seed.push(String(performance.now()));
    }
    seed.push(String(spin));
    var key = sha256(ascii(unescape(encodeURIComponent(seed.join('|'))))), made = 0, counter = 0;
    while (made < n) {
      var block = hmac(key, ascii('guardiantube-random:' + (counter++)));
      for (i = 0; i < block.length && made < n; i++) out[made++] = block[i];
    }
    return { bytes: out, source: 'mixed' };
  };
})();

if (typeof module === 'object') module.exports = YTG;

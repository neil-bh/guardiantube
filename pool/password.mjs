// SPDX-License-Identifier: AGPL-3.0-only
// Password hashing for the reviewer sign-in, shared by the Worker (check) and tools/pool-set-password (make).
// Stored as one string: pbkdf2$<iterations>$<salt, base64>$<hash, base64> (PBKDF2 with HMAC-SHA-256, 32-byte result).
// The Worker only ever holds this string (secret ADMIN_PASSWORD_HASH), never the password.
// 20,000 keeps one sign-in inside the free Workers plan's small CPU allowance (100,000 took ~72 ms in Node; the limit is ~10 ms).
// The trade-off (weaker against offline cracking if the hash leaks) is explained in pool/README.md.
export const DEFAULT_ITERATIONS = 20000;
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export async function hashPassword(password, iterations = DEFAULT_ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return 'pbkdf2$' + iterations + '$' + b64(salt) + '$' + b64(await derive(password, salt, iterations));
}

// The parts of a stored hash, or null when it is not in the format.
export function parseHash(stored) {
  const m = /^pbkdf2\$(\d{4,7})\$([A-Za-z0-9+/]+=*)\$([A-Za-z0-9+/]+=*)$/.exec(String(stored || ''));
  if (!m) return null;
  const iterations = Number(m[1]);
  if (iterations < 10000 || iterations > 2000000) return null;
  try { return { iterations, salt: unb64(m[2]), hash: unb64(m[3]) }; } catch (e) { return null; }
}

// Constant time: every byte is compared whatever the first difference.
export function same(a, b) {
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a[i] || 0) ^ (b[i] || 0);
  return d === 0;
}

// true / false; throws only if the runtime cannot do that many iterations.
export async function verifyPassword(password, stored) {
  const p = parseHash(stored);
  if (!p || typeof password !== 'string' || password.length === 0 || password.length > 200) return false;
  return same(await derive(password, p.salt, p.iterations), p.hash);
}

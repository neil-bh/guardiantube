# Which profile is active on youtube.com/tv?

Researched 14 Dec 2026. "Code" means read in the public, signed-out TV client script or a source repository (E1). **Nothing here has been seen on a signed-in TV.**

## Answer in short

The client stores the selected identity in `localStorage` under `yt.leanback.default::last-identity-used`, and the identity carries a type. That is the best signal. Use it only to *lift* filtering for profiles a parent has explicitly marked; everything else stays filtered.

## Confirmed in code

From the [TV page](https://www.youtube.com/tv)'s `kabuki` scripts (minified, internal, can change without notice):

- Keys: `...::last-identity-used` and `...::available-identities`. [TizenTube](https://github.com/reisxd/TizenTube) reads this namespace and shows a `{data, expiration, creation}` wrapper on such entries.
- Fields: `identityType`, `gaiaDelegationType`, `effectiveObfuscatedGaiaId`, `allowedAccesses`, and `identityCredentials`. **The last holds sign-in tokens: never log or display the whole object.**
- Types: `CORE_ID` (ordinary account), `UNICORN_LITE_PROFILE`, `FULL_UNICORN`, `PERSONA_CHILD`, `SUPEX`, and unauthenticated types including `..._GUEST` and `..._GUEST_KID`. The client itself treats `SUPEX`, `PERSONA_CHILD`, `FULL_UNICORN` and `UNICORN_LITE_PROFILE` as child or supervised.
- Supervision **is** flagged. `/youtubei/v1/account/accounts_list` items carry tokens; `registeredGaiaServices` containing `..._IS_UNICORN_CHILD_ACCOUNT`, `..._IS_UNICORN_OVER_13_IN_EU` or `..._HAS_GRIFFIN_POLICY` makes the client classify the account as `FULL_UNICORN` or `SUPEX`.
- That response has `accountItem.isSelected`, but the client also rewrites it and caches the list, so it is a weaker signal than storage. [YouTube.js](https://github.com/LuanRT/YouTube.js/blob/main/src/parser/classes/AccountItem.ts) parses the same field.
- `ytcfg.get('DATASYNC_ID')` identifies the account (`delegated||user`); responses may carry `responseContext.mainAppWebResponseContext.datasyncId` ([yt-dlp](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/youtube/_base.py), [issue](https://github.com/yt-dlp/yt-dlp/issues/12517): sometimes empty). Neither says "supervised".

## Guesses, unproven

- Which type a Family Link account gets on a TV (`UNICORN_LITE_PROFILE`, `FULL_UNICORN` or `SUPEX`).
- The stored value changes as soon as a profile is picked, with no page reload. So read it on every filtered response, not once.
- `ytcfg` may stay stale after an in-app switch.
- `responseContext` on TV may carry nothing useful for this.

## Traps

- At the "Who's watching" screen the stored identity is probably still the previous one.
- TizenTube suppresses that screen unless its setting is on, so the app may reopen as whoever used it last, including an adult.
- Guest and signed-out must be filtered. YouTube's [TV parent code](https://support.google.com/youtubekids/answer/6172308) can also gate guest and adult accounts.

## Rule to build

Unfiltered only if **all** hold: the value parses, `identityType === "CORE_ID"`, and a hash of `effectiveObfuscatedGaiaId` is on a list a parent set from the PIN panel ("don't filter this profile"). Missing key, unknown type, new format or any exception: filtered. The exception case needs its own handling, because today a filter error leaves the response unfiltered.

Type alone is not enough: an older child's unsupervised account is also `CORE_ID`.

## Smallest diagnostic for the real TV

One read-only line in the existing PIN panel:

```js
var w = JSON.parse(localStorage['yt.leanback.default::last-identity-used'] || 'null');
var d = (w && (w.data || w)) || {};
var id = d.effectiveObfuscatedGaiaId || '';
var cfg = (window.ytcfg && ytcfg.get('DATASYNC_ID')) || '';
show([d.identityType, d.gaiaDelegationType, String(d.allowedAccesses),
      shortHash(id), id ? cfg.split('||')[0] === id : '-'].join(' | '));
```

(`show` and `shortHash` stand for the panel's text output and any small local hash.)

Open the panel and note the line: (1) as each profile, switching inside the app; (2) as guest; (3) at "Who's watching", if the panel opens there; (4) after closing and reopening the app. That settles the type of the supervised profile, whether the value follows a switch, and whether `ytcfg` follows too.

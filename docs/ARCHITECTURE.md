# Architecture

GuardianTube (this repository) and GuardianSupportBlock (a separate project with its own repository) talk over HTTPS only when a parent allows it. GuardianSupportBlock's own documents describe the service from its side.

- **The app** (Samsung TVs; also Android TV, experimental, inside TizenTube Cobalt: `clients/android/`): ES5 JavaScript (`core/`, `clients/tizen/`) bundled in front of TizenTube's script, built from `mods/`. This repository is a fork of TizenTube. It
  filters YouTube's own TV responses on the device. It works fully offline and without the service.
- **The service, GuardianSupportBlock** (its own repository): a Cloudflare Worker with two D1 (SQLite) databases. It takes
  opt-in reports, lets reviewers review them, publishes the reviewed list, stores encrypted backups and serves the
  website and the API.

## Data flow

```mermaid
flowchart LR
  TV["TV app<br/>(a parent turned sharing on)"] -- "POST /api/v1/report<br/>channel or video ID + category" --> API["Worker<br/>report.mjs"]
  API --> Q[("D1 DB<br/>review queue:<br/>concerns, word_hits")]
  Q --> MOD["Reviewer<br/>/moderate (admin.mjs)"]
  MOD -- "block / don't block,<br/>reason + audit row" --> L[("D1 DB<br/>labels + audit")]
  L --> PUB["list.mjs<br/>manifest + rules-v1.json<br/>edge cache 10 min"]
  PUB -- "GET /list/*, SHA-256 checked,<br/>last good list kept" --> TVS["Every TV with<br/>'Enable GuardianSupportBlock' on"]
  TV -. "encrypted blob<br/>/api/v1/backup" .-> BK[("D1 DB BACKUPS<br/>ciphertext only")]
  BK -. "restore code on another TV" .-> TV
  L --> SITE["Public pages and downloads<br/>/stats /data /list/export.*"]
```

The service never lists anything on votes alone (`AUTO_PUBLISH` stays off). Reports only queue an item; a
person decides, and every decision is written to an audit log that can be reverted.

## What is stored where

| Data | Where | Notes |
|---|---|---|
| PIN, a parent's blocks and allows, profiles, word list, mode | the TV's browser storage (`yt-guardian-settings`, etc.), over the built-in `family.json` | never leaves the TV except in an encrypted backup the parent turns on |
| The downloaded shared list | TV storage `yt-guardian-list`, with its manifest version | replaced only when its SHA-256 matches |
| When this TV was last counted | TV storage `yt-guardian-count` | the switch and dates; never sent, only "first", "this week", "this month" |
| Usage totals | service DB `DB`, `usage_counts` | one number per total per day; no row per TV |
| Random install ID | TV storage | the service stores only a one-way SHA-256 hash |
| Reports (channel or video ID, category, vote) | service DB `DB`, tables for concerns and word hits | channels and videos only; deleted after a year; no names, titles, words or profiles |
| Decisions and the published list | service DB `DB`, labels and audit tables | the audit row stores the before-state so a decision can be reverted |
| Reviewer accounts, sessions, applications | service DB `DB` | reviewers sign in with GitHub (no passwords); only the owner's break-glass password exists, as a PBKDF2 hash; sessions only as SHA-256; applications deleted 90 days after a decision |
| Rate-limit counters | service DB `DB`, `rate` table | keyed by salted hashes; pruned daily |
| Encrypted backups | service DB `BACKUPS` | ciphertext keyed by an id derived from the restore code; the service cannot read them |
| Secrets | Worker secret store | `ADMIN_TOKEN`, `SALT`, `ADMIN_PASSWORD_HASH` (break-glass), `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, optional `YOUTUBE_API_KEY` |
| Operator deployment settings | the service's `wrangler.toml` (git-ignored) and, here, `pool.url` (the service address the app is built with) | |

## Backups of the service itself

The service's operation and backups are described in its own `docs/OPERATIONS.md`. The TV's own backup (encrypted block list) is a
separate, opt-in feature described in `docs/API.md#backup-format` in the service's repository.

## How filtering works (TV)

`hook.js` wraps `JSON.parse` before TizenTube does, so TizenTube only sees filtered data. `core/youtube-tv.js` removes
blocked tiles from a TV response and refuses the player response of a blocked channel; `core/rules.js` decides
`allow` / `warn` / `block` for one ID (a parent's allow beats everything). Filtering is on the data, not the page, so
layout changes do not matter. A failed update keeps the last good list; a filter error removes the tiles it could not judge
and counts it (fail closed: a tile that cannot be checked is not shown).

**Modes.** *Approved* shows only listed channels; *blocklist* hides listed channels and categories.
**Names as well as IDs.** Signed-in tiles often carry no channel ID, so a parent's choice stores the name as well;
playback refusal is by ID once learned. **Profiles.** Every profile is filtered; a parent can pause all blocks, for every
profile on the TV, for a limited time (15 minutes to 2 hours; the PIN is asked first and the pause can be ended at once).

## Module map

### `core/` (ES5, shared logic)
| File | Job |
|---|---|
| `rules.js` | one ID and the rules in, `allow`/`warn`/`block` out; word matching |
| `youtube-tv.js` | applies rules to one parsed YouTube TV response |

### `clients/tizen/` (ES5, runs on the TV)
| File | Job |
|---|---|
| `loader.js` | turns stored settings into rules; checks the manifest about every 14 minutes and downloads and verifies the shared list only when its `version` changes (other clients: poll about every 10 minutes); timed pause |
| `hook.js` | installs the filter ahead of TizenTube |
| `after.js` | runs after TizenTube so entries reach the menus TizenTube builds |
| `menu.js` | the hold-OK menu entry, the player button, the settings icon |
| `brand.js` | the brand colours (the website's teal palette), the one place the app's own screens take them from |
| `panel.js` | the PIN-protected parent panel, profiles, age presets, lists, keypad. About 2,000 lines; the PIN pad (`// ---- The PIN pad`) and the backup screens could be their own files |
| `setup.js` | the first set-up on a new TV: a line above YouTube's sign-in page and "Who's watching", and a menu per step (PIN, add a child, all set) |
| `shortsmenu.js` | hides the Shorts entry when Family Link's "Shorts off" is set |
| `count.js` | the anonymous daily count: message, switches and sending |
| `pool.js` | opt-in sharing queue (paced, batched, per-kind back-off) and list URL handling |
| `backup.js` | encrypted backup and restore with a restore code |
| `purecrypto.js` | SHA-256, HMAC, PBKDF2, AES-GCM in plain script for TVs without `crypto.subtle` |
| `standalone.md` | installing the packaged `.wgt` |

### `mods/`, `service/`, `standalone/`
TizenTube's own folders. `mods/` is never edited here, so that TizenTube's changes merge without conflict; what GuardianTube needs from it is done from outside, in `clients/tizen/`. `standalone/` has our app id, names and ports, and `standalone/service/utils/guardian.js`: our script from the package, first in the page, and a proxy for this TV only.

### `site/`
The GuardianTube website: a static site. `src/pages.js` holds the pages, `src/config.js` the names, addresses and links, `src/style.css` the style and `assets/` the TV pictures. `tools/build-site` writes `site/dist`; `tools/build-shots` redraws the pictures.

### The service
The Worker modules, databases, migrations and the service website belong to GuardianSupportBlock. See its `README.md` and `docs/ARCHITECTURE.md`.

### `tools/`
| File | Job |
|---|---|
| `check` | the gate |
| `build`, `build-standalone` | `dist/userScript.js`; `dist/GuardianTube.wgt`, or with `--old` `dist/GuardianTube-Old-Experimental.wgt` |
| `build-android`, `android-run` | `dist/GuardianTube-AndroidTV-Experimental.apk` and `dist/GuardianTube-AndroidTV-64bit-Experimental.apk`; drive a test build in an emulator ([clients/android](../clients/android/README.md)) |
| `data-build`, `channel-id`, `family-import` | offline list format, channel ID lookup, import channel IDs into `family.json` |
| `tv-run.js` | run the bundle on youtube.com/tv headless (needs Playwright, see [DEVELOPMENT](DEVELOPMENT.md)) |
| `old-tv-run.js` | run the older-TV package in an old Chromium (see [DEVELOPMENT](DEVELOPMENT.md)) |
| `mark.js`, `make-art` | the logo as code, and the tool that redraws every picture that shows it (README pictures, launcher icons, Settings icon) |
| `qr.js`, `support-qr.js` | the QR encoder and the build step that writes the Sponsor page QR into the bundle |

### `data/`
The offline seed format (see [CONTRIBUTING](../CONTRIBUTING.md)): `categories.json` (the category IDs shared with
the service), an empty `channels.json`, the schema and invented examples. Kept for the tests and for people who serve
a static list from their own server.

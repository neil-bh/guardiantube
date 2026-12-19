# Architecture

GuardianTube has two halves that talk over HTTPS only when a parent allows it.

- **The TV app**: ES5 JavaScript (`core/`, `clients/tizen/`) bundled in front of a pinned copy of TizenTube. It
  filters YouTube's own TV responses on the device. It works fully offline and without the service.
- **The service, GuardianSupportBlock** (`pool/`): a Cloudflare Worker with two D1 (SQLite) databases. It takes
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
  PUB -- "GET /list/*, SHA-256 checked,<br/>last good list kept" --> TVS["Every TV with<br/>'Use the shared block list' on"]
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
| Random install ID | TV storage | the service stores only its salted hash |
| Reports (channel or video ID, category, vote) | service DB `DB`, tables for concerns and word hits | channels and videos only; deleted after a year; no names, titles, words or profiles |
| Decisions and the published list | service DB `DB`, labels and audit tables | the audit row stores the before-state so a decision can be reverted |
| Reviewer accounts, sessions, applications | service DB `DB` | passwords only as PBKDF2 hashes; sessions only as SHA-256; applications deleted 90 days after a decision |
| Rate-limit counters | service DB `DB`, `rate` table | keyed by salted hashes; pruned daily |
| Encrypted backups | service DB `BACKUPS` | ciphertext keyed by an id derived from the restore code; the service cannot read them |
| Secrets | Worker secret store | `ADMIN_TOKEN`, `SALT`, `ADMIN_PASSWORD_HASH`, optional `YOUTUBE_API_KEY` |
| Operator deployment settings | `pool/wrangler.toml` (git-ignored; template `pool/wrangler.example.toml`) and `pool.url` | |

## Backups of the service itself

Both D1 databases can be exported with `wrangler d1 export`, and `tools/pool-deploy` saves a copy of the main
database before every migration. See [OPERATIONS.md](OPERATIONS.md). The TV's own backup (encrypted block list) is a
separate, opt-in feature described in [API.md](API.md#backup-format).

## How filtering works (TV)

`hook.js` wraps `JSON.parse` before TizenTube does, so TizenTube only sees filtered data. `core/youtube-tv.js` removes
blocked tiles from a TV response and refuses the player response of a blocked channel; `core/rules.js` decides
`allow` / `warn` / `block` for one ID (a parent's allow beats everything). Filtering is on the data, not the page, so
layout changes do not matter. A failed update keeps the last good list; a filter error removes the tiles it could not judge
and counts it (fail closed: a tile that cannot be checked is not shown).

**Modes.** *Approved* shows only listed channels; *blocklist* hides listed channels and categories.
**Names as well as IDs.** Signed-in tiles often carry no channel ID, so a parent's choice stores the name as well;
playback refusal is by ID once learned. **Profiles.** Every profile is filtered; a grown-up can pause filtering on
their own profile for a limited time (15 minutes to 2 hours; changing profile ends it).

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
| `panel.js` | the PIN-protected parent panel, profiles, age presets, lists, keypad. About 2,000 lines, known to be too large: a split is a welcome contribution, for instance the PIN pad (`// ---- The PIN pad`) and the backup screens into their own files |
| `shortsmenu.js` | hides the Shorts entry when Family Link's "Shorts off" is set |
| `pool.js` | opt-in sharing queue (paced, batched, per-kind back-off) and list URL handling |
| `backup.js` | encrypted backup and restore with a restore code |
| `purecrypto.js` | SHA-256, HMAC, PBKDF2, AES-GCM in plain script for TVs without `crypto.subtle` |
| `tizentube.pin` | the pinned TizenTube version and checksum |
| `standalone.md` | installing the packaged `.wgt` |

### `pool/` (the service, AGPL-3.0-only, modern JavaScript)
| File | Job |
|---|---|
| `worker.mjs` | routes, caching, daily prune (`scheduled`) |
| `common.mjs` | shared helpers: validation, hashing, rate limiting, JSON replies |
| `report.mjs` | public report and dispute routes |
| `backup.mjs` | the three backup routes |
| `list.mjs` | builds, caches and serves the manifest and the list |
| `admin.mjs` | reviewer and owner API (`/admin/*`): queue, decide, history, disputes |
| `session.mjs`, `password.mjs` | sign-in, sessions, password hashing |
| `moderators.mjs`, `accounts.mjs` | reviewer accounts, applications, reset links; their pages |
| `moderate.mjs` | the `/moderate` queue page |
| `stats.mjs`, `titles.mjs`, `links.mjs` | aggregate counts; video titles via the YouTube API (optional); evidence links |
| `pages.mjs`, `assets.mjs`, `art.mjs`, `shots.mjs` | the public website, stylesheet, inline artwork, screenshots. `pages.mjs` (about 1,000 lines) is known to be too large: a split is a welcome contribution, for instance the shared layout and helpers in one file and the reviewer pages in another |
| `public.mjs` | transparency data, the OpenAPI document (as the service grows) |
| `schema.sql`, `backups-schema.sql`, `migrations/` | databases; migrations carry older ones forward |
| `wrangler.example.toml` | template configuration |

### `tools/`
| File | Job |
|---|---|
| `check` | the gate |
| `build`, `build-standalone` | `dist/userScript.js`; `dist/GuardianTube.wgt` |
| `pool-dev` | run the service locally on `node:sqlite` |
| `pool-deploy`, `pool-set-password`, `pool-admin` | deploy, set the reviewer password, command-line moderation |
| `data-build`, `channel-id`, `family-import` | offline list format, channel ID lookup, import channel IDs into `family.json` |
| `tv-run.js` | run the bundle on youtube.com/tv headless (needs Playwright, see [DEVELOPMENT](DEVELOPMENT.md)) |
| `make-icon.py`, `pool-build-shots.py` | regenerate the shield icon and website screenshots (need Pillow) |

### `data/`
The offline seed format (see [CONTRIBUTING](../CONTRIBUTING.md)): `categories.json` (the category IDs shared with
the service), an empty `channels.json`, the schema and invented examples. Kept for the tests and for people who serve
a static list from their own server.

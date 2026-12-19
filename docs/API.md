# API

The GuardianSupportBlock service has a public read API (the list), a small public write API (reports, backups,
reviewer applications) and a private admin API for reviewers. This page is a guide; **the contract is the
service itself**:

- `GET /openapi.json` (also `/api/v1/openapi.json`): the OpenAPI 3.1 description of every public route.
- `GET /api-docs`: a page for people with examples, written alongside the spec (the spec is the contract).

If this page and the served spec disagree, the spec wins; please report the difference.

## Base address

Use the address of the service you are targeting (the public one is shown on the project's website; a self-hosted
copy has its own). `GET /api/v1/status` answers `{ ok, list: {version, channels, videos}, api, service, time, source }`
and is safe to poll sparingly. `source` is where the running copy's source can be read.

## Versioning and deprecation policy

- **v1 is additive only.** New routes, new optional request fields and new response fields may appear at any time.
  Existing fields, routes and meanings do not change or disappear. **Clients must ignore fields they do not know.**
- The list's `schema` number is `1`. A client that sees any other value must keep using its last good list and
  not apply the new one. (The TV app does exactly this.)
- A breaking change gets a new version path (`/api/v2/...`). `v1` keeps working for **at least 6 months** after a
  successor is announced, and from the day removal is decided its responses carry a `Sunset` header with the
  date, plus a `Deprecation` header. Announcements go in `CHANGELOG.md` and on the website.
- Error bodies are always JSON `{ "error": "<short message>" }`; 429 also carries `retryAfter` (seconds), `limit` (the
  name of the limit that refused) and a `Retry-After` header. Treat the message text as for humans and the HTTP status as the contract.
- Known paths answer other methods with 405 and an `Allow` header; unknown paths 404.

## Reading the list (writing another client)

1. `GET /list/manifest.json` -> `{ version, file, sha256, channels, videos, updated, changed, licence, attribution }`
   (the manifest has no `schema` field; the list file does). If `version` equals what you
   already have, stop. Compare versions for equality, not order.
2. `GET /list/rules-v1.json` -> `{ schema, version, channels: { "UC...": { action, categories: [..] } }, videos: { "<11 chars>": {...} } }`.
3. Compute the SHA-256 of the body **exactly as received** and compare it with the manifest's `sha256`. On mismatch,
   keep your last good list and try again later. Use HTTPS only.
4. Apply: an ID present in `channels` or `videos` is listed; `action` is `block` today (a client should also be
   ready for `warn`); absent means removed. A parent's own allow/block settings always come first.
5. Poll `/list/manifest.json` about every 10 minutes (GuardianTube uses 14) and download the list only when `version` changes; honour `Cache-Control`, `ETag` and `If-None-Match` (304). Keep the last good list
   offline.

For downloads with licence metadata, `GET /list/export.json` and `/list/export.csv` carry `licence`, `attribution`
and `generated`. The list is **CC BY-SA 4.0**: credit GuardianSupportBlock and share adaptations alike.

CORS is open (`*`) for the read routes and `GET` status. `HEAD` works on every `GET`.

## Reporting (opt-in, from a client)

`POST /api/v1/report`, JSON, body up to 4,096 bytes:

    { "user": "<32 lowercase hex>", "channel": "UC...", "video": "<11 chars>", "category": "<id>", "vote": 1,
      "client": "<your client name, <= 32>", "version": "<<= 16>" }

- `user` is a random install ID your client generates once and keeps; the service stores only a salted hash.
  Never derive it from anything personal.
- At least one of `channel` / `video`. With both, the report is about the channel and the video is its evidence.
  `vote`: `1` (should be blocked), `-1`, or `0` (withdraw; names the same subject).
- `category` is one of the IDs in `data/categories.json` (required when `vote` is 1 for a block report).
- Word-hidden videos: `{ "kind": "word", "video": "...", "vote": 1 }` and nothing else about the video: no word,
  title, channel or category.
- Batch: `{ user, client, version, reports: [ up to 10 of the above ] }` answers `{ ok, accepted: n }`.
- `client`: use your own product name (`guardiantube` is the TV app's); do not impersonate another client.
- Browsers: a cross-origin browser may only call it from youtube.com (403 otherwise); a native client sends no
  `Origin` header and is unaffected.
- Limits (defaults; the operator can change them, and `/openapi.json` always states the live numbers). Per UTC day
  unless it says hour; a batch counts each report in it:
  - **Block reports:** 100 per install and 300 per network.
  - **Word reports:** 60 per install and 200 per network per **hour**.
  - **New subjects** (a channel or video nobody has reported before; withdrawals never count): 30 per network, 90 per
    wider allocation (an IPv6 /48 or an IPv4 /24, so one customer's many networks count once) and 2,000 for the whole
    service. A client reporting many different new channels or videos hits this before the 100 a day. New
    **word-hidden** videos: 60 per network and 2,000 for the service; over that the new videos are left out and
    counted in `skipped` (not refused).
  - **The service's daily write budget** is counted in billed database rows (a stored report costs several: the
    row, its key, its index and the counters), so it is not a count of reports. Reports and appeals may use 30,000
    rows a day in all. When it is spent every public write answers 429 with `Retry-After` set to the next 00:00 UTC
    (reading the list still works). One network may use a fifth of it and one allocation a quarter, so one source
    cannot spend it for everybody. Backups have a quarter of that again (7,500), in their own database, with the
    same shares. Deleting a backup is never limited by the budget.
  - **Every 429 body names the limit:** `{"error": "slow down", "limit": "reports_network"}`. `limit` is a short
    stable name (for example `reports_install`, `new_subjects_allocation`, `write_budget_network`,
    `write_budget_service`, `write_budget_accounts`, `write_budget_accounts_network`,
    `write_budget_accounts_allocation`, `backup_saves_network`, `sign_in`); treat an unknown name as "wait for `Retry-After`".
  - **The accounts allowance** (`write_budget_accounts`, `ADMIN_WRITE_BUDGET_DAILY`, 5,000 rows a day) is apart
    from the public write budget: reviewer sign-in, forgotten-password requests and `POST /api/v1/apply` share it.
    One network may use a tenth of it (`write_budget_accounts_network`) and one allocation a fifth
    (`write_budget_accounts_allocation`).
    Password-reset links are also limited for the whole service: 60 checks and 30 uses an hour.
  - **A repeat costs nothing.** A report that is already stored, sent again within a day, stores nothing, draws
    nothing from the write budget and counts against no limit (a row is touched only when the vote or category
    differs, or once a day to keep it from expiring). A refused appeal (404 or 409) likewise uses none of the
    five a day.
  - Windows are fixed (the day resets at 00:00 UTC, the hour on the hour). A network is an IPv4 address or an IPv6
    /64. Every 429 carries a `Retry-After` header (and `retryAfter` in the body, in seconds); **wait that long**, do
    not retry sooner. A refused request stores nothing: send the same
    request again later.

Nothing reported is listed until a reviewer decides.

## Backup format

Optional, off by default. `POST /api/v1/backup` `{id, data}` saves or replaces; `/api/v1/backup/get` `{id}` ->
`{ok, data, updated}` or 404; `/api/v1/backup/delete` `{id}`. `id` is 64 lowercase hex, `data` at most 28,000
characters (413 otherwise). Limits per network per day: 60 saves, 30 restores, 20 deletes. **New** backups (an id the service has not stored)
are also limited to 3 a day per allocation (an IPv6 /48 or IPv4 /24) and 100 a day for the whole service; at 15,000
backups stored, a new one answers 503 `backups are full` (existing ones still save). Saving a backup again with
unchanged `data` stores nothing (it still counts as in use). A backup neither saved nor restored for 13 months is
deleted. The backups database has a quarter of the daily write budget to itself; with it spent a restore still
answers, it is just not noted.

The key never leaves the client:
- The **restore code** is 12 symbols from `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (no I, L, O, U), shown `XXXX-XXXX-XXXX`:
  11 random symbols (a cryptographic random source) plus one check symbol = `sum((2i+1) * value_i) mod 32`
  (i from 0 over the first 11). Validate the check symbol before any network call.
- Derive 512 bits with PBKDF2-HMAC-SHA-256 over the code (dashes removed, upper case), salt the ASCII string
  `guardiantube-backup-v1`, 100,000 iterations. The first 32 bytes as lowercase hex are `id`; the last 32 bytes are the
  AES-256-GCM key.
- `data` = base64( 12-byte random IV || AES-GCM ciphertext-and-tag ) of the UTF-8 JSON payload `{ "v": 1, ... }`.
- Test vectors are in `tests/backup-crypto.test.js`; the reference implementation is `clients/tizen/backup.js`
  (with `purecrypto.js` for engines without WebCrypto). A second client that follows this restores a TV's backup.
- Restoring adds the backup's blocked channels to those on the device and takes its other settings. The PIN,
  allow lists and install ID are never in a backup.

## Disputes (when the operator has switched them on)

Off by default (`PUBLIC_DISPUTES`): while off, these paths answer 404.

- `POST /api/v1/disputes` `{ type: "channel"|"video", id, grounds (1 to 2,000 chars), contact? (up to 200) }` ->
  `{ ok: true, ref: "XXXX-XXXX-XXXX" }`. The reference code is shown once; only its SHA-256 is kept. 404 `not listed`
  for an entry that is not on the list; 409 `already open` when 3 disputes about the entry are already open, and 409
  `recently decided` with `reopens` (an ISO time) and `retryAfterDays`: after a dismissal one further dispute about
  the same entry is accepted; after two dismissals in 30 days the entry reopens for disputes at `reopens` (30 days
  after the older of the two). A dismissal with the reason `not_an_appeal` does not count. Limits: 5 per network and 100 for the
  service a day. Every try from a network counts towards its 5, including one answered 404 `not listed` or 409
  (the count is taken before the entry is looked up, so addresses cannot probe which IDs are listed); only a request
  that is malformed (400) is not counted.
- `GET /api/v1/disputes/status?ref=CODE` -> `{ state: "open"|"upheld"|"dismissed", reason, reasonText, decided }`, plus
  `relisted: true` (only when true) on an upheld dispute whose entry was put on the list again afterwards. Reason
  codes (`GET /api/v1/transparency` counts them): `not_unsuitable`, `wrong_category`, `cannot_view`, `duplicate`,
  `mistake`, `other` for an upheld dispute; **`meets_category`, `channel_pattern`, `not_an_appeal`, `other`** for a dismissed one.

## Transparency

`GET /api/v1/transparency` gives counts for the last 90 days, never an ID or a name: `{ days, generated,
decisions: { blocked, notBlocked, removed, restored, recategorised, reverted }, byCategory, reasons,
reasonsNotListed, reasonsKept, disputes: { open, upheld, dismissed }, reviewers, queue: { waiting, oldestDays },
oldestAppealDays, oldestApplicationDays }`. `blocked` counts new listings only; an entry moved to another category
is in `recategorised`, and an entry put back by the owner's walk-back of one account's decisions is in `reverted`.
`reasons` counts every reason together, as before; `reasonsNotListed` (why something is not on the list) and
`reasonsKept` (why a disputed entry stayed) split it. `oldestAppealDays` and `oldestApplicationDays` are whole
days, or `null` when nothing is waiting.

## Reviewers and the admin API

`/admin/*` is for signed-in reviewers (a session cookie) or the owner's bearer token, is not part of the public
contract and may change; it is not for third-party clients. Applications to review: `POST /api/v1/apply` is a
form endpoint for the website's application page and sits outside the v1 contract: it is not in `/openapi.json`,
and its errors are plain sentences written for people (for example a message telling the applicant to choose a
username of 3 to 20 letters), not the fixed short strings of the public routes. Validation errors answer 400 with
`{ "error": "<sentence>" }`, a form sent from another site 403, too many applications 429 (with `Retry-After`) and a
full queue 503; success is `{ "ok": true }`, which is also what a robot gets, so the answer tells it nothing.

## Changes

The API's changes are listed in [CHANGELOG.md](../CHANGELOG.md) under "API".

# GuardianSupportBlock service

A Cloudflare Worker with two D1 databases. It is the shared, community-reviewed block list for GuardianTube, and it serves the
website and the API. Licence: **AGPL-3.0-only** (see `LICENSE` in this folder). It is the only part of the repository
under the AGPL; the published list is CC BY-SA 4.0.

How it works: a parent who switches on sharing in the app sends a channel or video ID and a category under a random
install ID (the service keeps only a salted hash). Reports only queue the item. **Nothing is listed until a reviewer
approves it**, every decision is logged and can be reverted, and the list is published at `/list/manifest.json` and
`/list/rules-v1.json`. Optional encrypted backups are stored separately and cannot be read by the service.

## Read next

| Doc | For |
|---|---|
| [../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) | data flow, what is stored where, module map |
| [../docs/API.md](../docs/API.md) | the API, versioning policy, writing a client |
| [../docs/SELF-HOSTING.md](../docs/SELF-HOSTING.md) | running your own copy |
| [../docs/OPERATIONS.md](../docs/OPERATIONS.md) | deploy, verify, roll back, back up, incidents |
| [../docs/SECURITY.md](../docs/SECURITY.md) | security notes |

## Run it locally

    tools/pool-dev     # from the repository root; http://127.0.0.1:8787, in-memory databases

## Tests

    node --test tests/pool*.test.js

## Files

`worker.mjs` routes and the daily prune; `report.mjs`, `backup.mjs`, `list.mjs`, `admin.mjs`, `session.mjs`,
`password.mjs`, `moderators.mjs`, `accounts.mjs`, `moderate.mjs`, `stats.mjs`, `titles.mjs`, `links.mjs`, `common.mjs`, `public.mjs` (open data, OpenAPI, transparency figures);
website: `pages.mjs`, `assets.mjs`, `art.mjs`, `shots.mjs`; databases: `schema.sql`, `backups-schema.sql`,
`migrations/`; configuration template: `wrangler.example.toml` (copy to the git-ignored `wrangler.toml`).

## Configuration summary

Variables are listed with comments in `wrangler.example.toml`. Secrets (`ADMIN_TOKEN`, `SALT`,
`ADMIN_PASSWORD_HASH`, optional `YOUTUBE_API_KEY`) are set by the deploy tools, never committed.
Source link, contact and operator are configurable (`SOURCE_URL`, `CONTACT`, `OPERATOR`) so a fork can meet the
AGPL's section 13 without changing code.

## Limits worth knowing

- Reviewer password hashing uses PBKDF2 at 20,000 iterations by default because the free Workers plan allows about
  10 ms of CPU per request; stronger settings may fail there (error 1102). The trade-off and the sign-in rate
  limits are in [../docs/SELF-HOSTING.md](../docs/SELF-HOSTING.md).
- Sign-in is limited per 15 minutes, one row per try: 10 per network, 30 per IPv6 /48 or IPv4 /24, 200 for the whole
  service and 100 per reviewer name; a network under its own limits still gets 2 slow tries when the service or name
  cap is used up, with a ceiling of 40 slow tries for the service. A flood from about 40 separate allocations can still
  make cookie sign-in wait until the window passes; the bearer token used by the tools is not affected.
- Public writes share a daily budget of 40,000 rows (`WRITE_BUDGET_DAILY`); past it they answer 429 until 00:00 UTC.
  Word reports are limited to 60 per install and 200 per network an hour, and a /48 or /24 may bring only 90 never-seen
  subjects a day. New backups: 3 per /48 or /24 a day, 100 for the service.
- Deploying: `tools/pool-deploy` saves a copy before each migration (including `0005_round2.sql`), compares the live
  columns before the Worker goes out, stops if the salt file is missing on a live service (unless `GSB_NEW_SALT=1`) and
  takes `GSB_URL` for a custom domain. See [../docs/OPERATIONS.md](../docs/OPERATIONS.md).
- There is no email: a forgotten reviewer password is reset by the owner issuing a one-time link.

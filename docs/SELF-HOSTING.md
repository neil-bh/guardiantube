# Self-hosting the service

You can run your own copy of GuardianSupportBlock for your own community. The code is **AGPL-3.0-only**: if you run
a modified copy for other people you must offer them your source (set `SOURCE_URL`, below). No licence stops
you running a copy; this one asks that it stays open. The published list is CC BY-SA 4.0, and your own list is yours.

You need a Cloudflare account (the free plan is enough to start), Node >= 22.13 and `npx`.

## Try it locally first

    tools/pool-dev

Starts the service on <http://127.0.0.1:8787> with in-memory databases (empty at every start), prints the
path of a mode-600 file holding the admin token for that run (and the `tools/pool-admin` command that uses it) and answers `GET /api/v1/status`. Nothing leaves your machine. See `docs/DEVELOPMENT.md`.

## Deploy

1. **Create a Cloudflare API token** with permissions "Workers Scripts: Edit" and "D1: Edit" (account level), and put
   it in a mode-600 file: `~/.config/yt-guardian/cloudflare.token` (override the path with `CF_TOKEN_FILE`). Never put
   it in git, a chat or a command line.
2. **Copy the configuration:** `cp pool/wrangler.example.toml pool/wrangler.toml`. It is git-ignored. Edit `[vars]`: at
   least `SOURCE_URL` (your fork's address), `OPERATOR` and `CONTACT` if you want pages to name them.
3. **Run `tools/pool-deploy`.** On the first run it sees the `REPLACE_AT_DEPLOY` and `REPLACE_BACKUPS_AT_DEPLOY`
   markers, creates the two D1 databases (`yt-guardian-pool`, `yt-guardian-backups`), writes their ids into your
   `pool/wrangler.toml`, applies the schemas and migrations (saving a copy of the database before each migration),
   deploys the Worker, sets the secrets `ADMIN_TOKEN` and `SALT` (random, kept in mode-600 files under
   `~/.config/yt-guardian/`) and writes the Worker's address to `pool.url`.
   If `pool/wrangler.toml` is missing, the script copies the example first, so step 2 is only needed to edit `[vars]`.
   Before the Worker goes out the tool compares the live database's columns with what the code expects and stops if
   one is missing (the old Worker keeps running). On a service that is already live, a missing
   `~/.config/yt-guardian/pool-salt` stops the deploy rather than make a new salt (a new one changes every stored
   household hash): restore the file, or set `GSB_NEW_SALT=1` on purpose. If you serve the Worker on your own domain
   it prints no `workers.dev` address: run it as `GSB_URL=https://your.domain tools/pool-deploy`. Updating from an
   older copy applies the migrations 0002 to 0006 once each (a saved copy of the database is made first). Details:
   [OPERATIONS.md](OPERATIONS.md).
4. **Optional secret `YOUTUBE_API_KEY`:** a YouTube Data API key in `~/.config/yt-guardian/youtube-api.key` (mode 600)
   gives the reviewer page video titles. Without it everything works; titles are missing.
5. **Set the reviewer password:** put a password of at least 10 characters in a mode-600 file
   (`~/.config/yt-guardian/pool-password`, or `GSB_PASSWORD_FILE`), then `tools/pool-set-password`, then delete the
   file. Only a salted hash is sent to the Worker (secret `ADMIN_PASSWORD_HASH`). The owner signs in at `/moderate`
   with username `owner` (or blank). The optional `GSB_ITERATIONS` (10,000 to 100,000, default 20,000) trades
   strength against the free plan's per-request CPU limit; after setting it, sign in once and watch Cloudflare's
   metrics for `exceededCpu`. Set the same number as the Worker variable `GSB_ITERATIONS` in `pool/wrangler.toml` (a
   commented line is in the example): new reviewer accounts are hashed with the Worker's value, not the tool's.
6. **Point the app at it:** `pool.url` now holds the address. `tools/build` bakes it into the TV app. See
   `docs/DEVELOPMENT.md`.
7. **Check it:** `curl -s https://<your-worker>/api/v1/status`. See `docs/OPERATIONS.md`.

## Variables and secrets

All `[vars]` are optional and documented in `pool/wrangler.example.toml`. New in 0.22.6:
`WORD_USER_HOURLY` (60) and `WORD_HOUSEHOLD_HOURLY` (200) for word reports per hour; `NEW_SUBJECTS_WIDE_DAILY` (90, per
IPv4 /24 or IPv6 /48); `BACKUP_NEW_DAILY` (100), `BACKUP_NEW_NETWORK_DAILY` (3 per /48 or /24), `BACKUP_MAX_STORED`
(15,000); `MOD_DECISIONS_HOURLY` (120), `MOD_UNLIST_DAILY` (40), `MOD_LIST_DAILY` (200), `MOD_NEW_LIST_DAILY` (25),
`MOD_UNREPORTED_DAILY` (20); `WRITE_BUDGET_DAILY` (40,000 rows a day for the public routes; past it they answer 429
until 00:00 UTC); `REREPORT_HOUSEHOLDS` (5). The rules behind the reviewer ones are in OPERATIONS. Secrets are never
in that file:

| Secret | Set by | Purpose |
|---|---|---|
| `ADMIN_TOKEN` | `tools/pool-deploy` | owner's bearer token for `tools/pool-admin` and a sign-in fallback |
| `SALT` | `tools/pool-deploy` | salts the hashes of installs and networks. **Do not change it casually**: see OPERATIONS |
| `ADMIN_PASSWORD_HASH` | `tools/pool-set-password` | the owner's password hash |
| `YOUTUBE_API_KEY` | `tools/pool-deploy` (optional) | video titles for reviewers |

## Free plan limits, honestly

Workers free: 100,000 requests a day, about 10 ms CPU per request. D1 free: 5 million row reads and 100,000 row writes a
day across both databases, 500 MB per database. The list is cached at the edge for 10 minutes, so TV traffic is cheap;
reports and reviewing are small. A large community should expect to move to the paid plan. Watch the Cloudflare
dashboard (see OPERATIONS).

## Reviewers, appeals and the public face

Nothing is listed until a reviewer approves it. Add reviewers from `/moderate/moderators` (owner only); they apply at
`/apply`. Leave `PUBLIC_DISPUTES` at `0` until your `/privacy` page truthfully names who holds contact details.
Leave `PUBLIC_BROWSE` at `0` until you have taken your own legal advice about publishing what you list.

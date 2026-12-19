# Operations

For whoever runs a copy of the service. Setup is in [SELF-HOSTING.md](SELF-HOSTING.md). Commands run from the
repository root; secrets live in mode-600 files under `~/.config/yt-guardian/` and are never printed.
Replace `<service>` with your service's address and `<wrangler>` with `npx --yes wrangler@4.176.0` (the version
`tools/pool-deploy` uses; it takes another through `GSB_WRANGLER`) run inside `pool/`.

## Deploy

    tools/pool-deploy

Re-runnable: applies `schema.sql`, `backups-schema.sql` (both `IF NOT EXISTS`), then each file in
`pool/migrations/` (before the Worker) and `pool/migrations/after/` (after it) exactly once, recorded in the
`migrations` table. **Before applying any migration it exports the main database to a mode-600 file**
(`pool-before-<migration>-<time>.sql` next to the token) and refuses to migrate if that fails. Those copies are never
pruned: delete old ones yourself once you no longer need them. Secrets set earlier survive redeploys.

Release 0.22.6 adds the migrations `0005_round2.sql` and `0006_round3.sql`. `tools/pool-deploy` applies 0002 to 0006 once each (0002, 0004, 0005 and 0006 before the Worker goes out, 0003 after it). `0005_round2.sql` adds nullable columns (`concerns.net_hash`,
`login_fails.name_hash`, `login_fails.net_hash`, `login_fails.slow`, `moderators.contact`, `applications.adult`) and an
index on `login_fails (ts)`; `0006_round3.sql` adds `word_hits.net_hash` and `moderators.adult` and two more `login_fails` indexes. Existing rows are untouched. It runs once, before the new Worker goes out, and a Worker
older than it keeps working on the new schema.

What the tool checks, in order, so a bad deploy stops before it hurts:

1. **The token file** must exist and be mode 600. On a first run `pool/wrangler.toml` is copied from
   `pool/wrangler.example.toml`, and the two databases are created and their ids written in.
2. **A copy of the database is saved** before each pending migration (above).
3. **Live columns are compared before the Worker goes out.** The tool builds the expected shape from `schema.sql` plus
   every migration, reads the live database's columns, and stops with "the live database lacks ...: add a migration.
   Not deploying." if any is missing (the old Worker keeps running). If it cannot read the live columns it says so and
   carries on without the comparison.
4. **The salt.** If `pool.url` exists (the service is already live) but `~/.config/yt-guardian/pool-salt` is missing,
   the deploy stops with exit 2 rather than invent a new salt, because a new salt changes every stored household hash.
   Restore the file from your backup, or run again with `GSB_NEW_SALT=1` to accept a new one on purpose.
5. **The address.** The Worker's `workers.dev` address is read from the deploy output. If you serve the Worker on your
   own domain there is none to read: set `GSB_URL=https://your.domain` and it is written to `pool.url`.

## Verify after a deploy

    curl -s -o /dev/null -w '%{http_code}\n' https://<service>/api/v1/status          # 200
    curl -s https://<service>/api/v1/status                                            # ok:true and list counts
    curl -s -o /dev/null -w '%{http_code}\n' https://<service>/list/manifest.json      # 200
    curl -s -o /dev/null -w '%{http_code}\n' https://<service>/list/rules-v1.json      # 200
    curl -s -o /dev/null -w '%{http_code}\n' https://<service>/                        # 200
    curl -s -o /dev/null -w '%{http_code}\n' https://<service>/admin/pending           # 401 (no credentials)
    curl -s -o /dev/null -w '%{http_code}\n' https://<service>/no-such-page            # 404
    curl -s -o /dev/null -w '%{http_code}\n' -X POST https://<service>/api/v1/report   # 400 or 403, never 500

Check the manifest's `sha256` equals the SHA-256 of `/list/rules-v1.json` as served. Sign in once at `/moderate`.
Look at Cloudflare's Workers metrics for errors (status `exceededCpu` after a password change).

## Roll back

- **Code:** `cd pool && <wrangler> rollback` returns the Worker to its previous deployed version. Or check out the
  previous release tag and run `tools/pool-deploy` again.
- **Database migrations are not rolled back by a code rollback.** Migrations here only add; an older Worker keeps
  working on the newer schema. If a migration itself was wrong, restore from the copy `pool-deploy` saved (below).

### A migration that stopped part-way

`tools/pool-deploy` applies a migration file in one command and the file records itself in the `migrations` table
with its last statement. If the command stops in the middle (a network fault), the next run fails with
"duplicate column name" because some columns already exist. The old Worker keeps running throughout: the deploy
script never changes the Worker before the migrations and the live-column check have passed. To recover:

1. Open the migration file and run, one at a time, the statements that have not been applied yet
   (`npx wrangler d1 execute yt-guardian-pool --remote --command "..."`); a "duplicate column name" answer means that
   one is already there.
2. Record it: `INSERT OR IGNORE INTO migrations (name, ts) VALUES ('<file name without .sql>', <now in ms>)`.
3. Run `tools/pool-deploy` again. Its column check lists anything still missing and stops before the Worker changes.

Never run `wrangler deploy` by hand: a new Worker on a database that lacks its columns answers 500 on reports and
sign-in. Leave `GSB_SKIP_COLUMN_CHECK` unset unless the check itself cannot read the database.

## Back up and restore the databases

Both databases hold things worth keeping: the main one (the list, decisions, reviewers), and the backups one
(families' encrypted blobs).

    cd pool
    <wrangler> d1 export yt-guardian-pool    --remote --output ~/pool-$(date +%F).sql
    <wrangler> d1 export yt-guardian-backups --remote --output ~/backups-$(date +%F).sql
    chmod 600 ~/pool-*.sql ~/backups-*.sql

Keep the files off the machine too. They contain hashes and encrypted data, not plain secrets, but treat them as
private. Do a restore rehearsal before you need one:

    <wrangler> d1 create yt-guardian-pool-restore
    <wrangler> d1 execute yt-guardian-pool-restore --remote --file ~/pool-<date>.sql

To go live on the restored database, put its id in `pool/wrangler.toml` as the `DB` binding and redeploy; check
counts with `/api/v1/status` and the reviewer page; then delete the old database only when sure. Restore the backups
database the same way (binding `BACKUPS`). A restored older copy loses decisions made after the export; the audit
log shows what is missing.

## Daily prune

A cron trigger (`17 3 * * *` UTC) runs `scheduled()`: it deletes counters older than two days, reports and word hits
after a year, settled disputes after a year, old meta, applications 90 days after a decision, expired reset
links and old reset requests, sign-in, failed sign-in, skip and limit rows in History after 90 days (the log of
decisions is kept), and a dispute's contact detail 30 days after the decision. Nothing needs doing. If the database grows, check the cron ran in the Cloudflare
dashboard (Workers, Triggers).

## Rotating secrets

| Secret | How | Consequence |
|---|---|---|
| `ADMIN_TOKEN` | delete `~/.config/yt-guardian/pool-admin.token`, run `tools/pool-deploy` | the old token stops working at once; update anything that held it |
| `ADMIN_PASSWORD_HASH` | `tools/pool-set-password` | every signed-in session ends |
| `SALT` | delete `~/.config/yt-guardian/pool-salt`, run `tools/pool-deploy` | **every install and network hash changes**: existing reports stop matching their installs (a TV's votes no longer count as the same voter, withdrawals stop working), and all rate-limit memory resets. The list and decisions are unaffected. Only rotate for a real compromise. |
| Cloudflare API token | create a new token, replace the file, revoke the old one in Cloudflare | none for visitors |

Never paste a secret into chat or a command line; write it to a mode-600 file.

## Watching quotas

Cloudflare dashboard: Workers & Pages > your Worker > Metrics (requests, errors, CPU), and Storage & Databases > D1
(rows read and written, size). Free plan: Workers 100,000 requests/day; D1 5 M reads and 100,000 writes/day across
both databases. If you approach them: raise `Cache-Control` use by leaving the list edge cache alone, lower the
rate limits in `[vars]`, or move to a paid plan. `GET /api/v1/status` is cheap to monitor from outside.

## Moderating: the rules the service enforces

These are enforced by the service whatever the page does; the numbers are `[vars]` (see `pool/wrangler.example.toml`).

- **Reason codes per action.** Declining (`reject`), taking off the list (`unlist`) and an upheld dispute take one of
  `not_unsuitable`, `wrong_category`, `cannot_view`, `duplicate`, `mistake`, `other`. Moving a listed entry to another
  category takes `wrong_category`, `mistake` or `other`. A dismissed dispute takes `meets_category`,
  `channel_pattern` or `other`; listing may carry `meets_category`, `channel_pattern` or `other`. `other` needs a note
  of at least 10 characters (the owner's command-line token is exempt). The codes are public (`/api/v1/transparency`).
- **A channel is listed on evidence.** Listing a whole channel needs evidence video IDs that were really reported for
  that channel (at most 20), or, failing any, a note of at least 10 characters saying why. An evidence ID that is not
  one of the channel's reported or known videos is refused.
- **`expect`.** A signed-in page must send the `ts` of the decision it was shown; if someone has decided since, the
  answer is 409 with who decided. The `tools/pool-admin` token is exempt.
- **Daily caps per reviewer** (the owner is exempt): `MOD_DECISIONS_HOURLY` 120 decisions an hour; `MOD_UNLIST_DAILY`
  40 entries taken off the list a day, **a move to another category counts**; `MOD_LIST_DAILY` 200 entries listed a
  day, `MOD_NEW_LIST_DAILY` 25 while the account is under 14 days old, and `MOD_UNREPORTED_DAILY` 20 of the listings
  may be of entries nobody reported. Over a cap the answer is 429 with `Retry-After`.
- **`alerts`.** When a reviewer runs into a cap, History gets one "limit reached" row for them (at most one an hour).
  The owner's session status carries `alerts`: how many different reviewers did so in the last 7 days. Look at
  History, filter by that reviewer.
- **After an upheld dispute** an entry stays off the list for reviewers for 90 days; only the owner may list it again,
  and the person who objected sees `relisted` if it comes back.
- **Reviewers' contact details** are what an applicant typed on the form. They are kept with the account for the
  owner only (never in a public answer or for another reviewer), are removed from the application when it is decided
  (declined at once), and the owner can **forget** one at any time: `/moderate/moderators`, "Forget contact". An
  account itself is never deleted (its decisions stay in the log under its name). Applicants must confirm they are 18
  or over; that is recorded.
- **Bulk revert.** `tools/pool-admin revert --actor NAME --since <time> [--dry-run]` (owner only; `POST /admin/revert`)
  puts back what one reviewer decided since a time, 40 entries a call, and skips (and reports) any entry someone
  else has decided since.

## Sign-in limits

Reviewer and owner password sign-in is limited per 15 minutes, one database row per try: 10 per network (an IPv4
address or IPv6 /64), 30 per IPv6 /48 or IPv4 /24, 200 for the whole service and 100 against one reviewer name. When
the service or name cap is used up, a network still under its own limits gets 2 slow tries, and the slow path has a
ceiling of 40 for the whole service. So at most 240 tries a window, 140 against one name. A flood spread over many
allocations can make cookie sign-in wait up to 15 minutes; the owner's bearer token (`tools/pool-admin`) is never
limited by this. Sign-in refuses to run at all until `SALT` is set.

## The service's daily write budget

Public writes are counted in billed database rows (a row, its key, each index and the counters all count, so one
report is several). Reports and disputes may use at most `WRITE_BUDGET_DAILY` a day in all (default 30,000; the free
plan allows 100,000). Past it they answer 429 with `Retry-After` set to the next 00:00 UTC; sign-in,
moderation and reading the list are unaffected. One network may use a fifth of it and one IPv6 /48 or IPv4 /24 allocation a quarter, so one source cannot spend it for everybody. Backups have a quarter of that again (7,500), in their own database. A report sent again within a day stores nothing and draws nothing.
Sign-in tries, forgotten-password requests and applications to moderate have their own allowance, `ADMIN_WRITE_BUDGET_DAILY` (default 5,000 rows a day, answered as 429 `write_budget_accounts`; one network a tenth, one allocation a fifth, answered as `write_budget_accounts_network` and `write_budget_accounts_allocation`), apart from this one. The three allowances total 42,500 counted rows a day: after a week, compare with D1's "rows written" figure in the dashboard. If your community
is large, raise it (and watch D1's row-write metrics) or move to the paid plan. Other public limits (word reports 60 per
install and 200 per network per hour, new subjects 30 per network and 90 per /48 or /24 a day, new backups 3 per /48 or
/24 and 100 a day) are in `[vars]`.

## Incident: a bad reviewer, or a poisoned list

1. **Stop further damage.** Sign in as the owner at `/moderate/moderators` and **suspend** the account. Its sessions
   end at once.
2. **Find what it did.** `/moderate` History, filter by reviewer and action; or `tools/pool-admin log`.
3. **Undo it.** `tools/pool-admin revert --actor <reviewer name> --since <time>` reverts that reviewer's decisions
   from the stored before-state. Add `--dry-run` first to see what would change. The service puts back 40 entries a
   request and the tool asks again until none are left. The same is `POST /admin/revert` for the owner; a single
   decision can still be restored from History with "Restore". Each revert is itself logged.
4. **Purge the cache.** The list is cached at the edge for 10 minutes; wait that long, or purge `/list/*` in the
   Cloudflare dashboard (Caching > Purge) for an immediate effect. TVs fetch about once a day and verify the checksum;
   they take the corrected list at their next fetch, so say so if asked.
5. **Reset the account's credentials** if the person is trusted again, or leave it suspended; consider rotating
   `ADMIN_TOKEN` if the owner token may have been exposed.
6. **Write it down** in your decision log and tell the affected channel owners if they appealed.

## Incident: suspected data exposure

Rotate secrets (above), rotate the Cloudflare token, export both databases for evidence, and follow the reporting
steps in [SECURITY.md](../SECURITY.md). The service stores hashes and ciphertext, no names, titles or emails.

# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/). Versions follow `VERSION`. Dates are 2026, Europe/London.
Each entry says which half changed: **TV** (the app) or **Service** (GuardianSupportBlock, `pool/`), and **API** for
anything a client can see. The API is `v1`, additive only (see docs/API.md).

## [0.22.6] - 18 Dec
Overnight review (four perspectives, a red team and a fresh-eyes reader), three rounds.
### Security
- TV: the PIN is 4 to 8 presses, stored as a salted hash, with a growing lock-out (1, 5, 15, 60 minutes) and
  "Wrong PIN. N tries left". The pad no longer shows the length and needs OK. Only a PIN typed at the settings door
  opens the menus for a while; a PIN typed for one quick block is used once. "Pause all blocks" needs the PIN.
- TV: a tile the filter cannot judge is removed, playback answers are judged at any depth, and setting the TV clock
  back ends a pause or an unlock. The packaged proxy refuses clients that are not the TV itself (not yet proven on a TV).
- Service: a refused request writes nothing; sign-in cannot be closed to everyone by a flood; undo works only from the
  server's own record; per-moderator caps; backup caps; public writes need a proper salt; stricter headers; the
  session cookie is now `__Host-gsb` (everyone is signed out once).
### Added
- TV: "Lock now", "Unlocked until HH:MM", "Paused until HH:MM", "End the pause now", "Finish setting up", "Filter
  errors" count, word matching that sees through accents, look-alike letters and digit swaps.
- Service, API: `/openapi.json`, `/api/v1/transparency`, `/list/export.json`, `/list/export.csv`,
  `/api/v1/disputes/status`, `/.well-known/security.txt`, `/robots.txt`, `/sitemap.xml`, ETag and 304 on the list,
  HEAD, 405 with Allow, reason codes and notes on moderator decisions, `POST /admin/revert`,
  `POST /admin/sessions/clear`.
- Website: set-up guide with a lock-down checklist (`/start`), `/about`, `/status`, `/transparency`, `/data`,
  `/security`, `/appeal`, moderator handbook, code of conduct, proper 404 and error pages.
- Moderator pages: reason chooser, notes, evidence ticks for channel blocks, "Already decided by" on a clash,
  priority sort, history groups, a welcome panel, phone layout.
- Repository: README, CONTRIBUTING, SECURITY, architecture, development, testing, API, operations and self-hosting
  docs, `tools/pool-dev` (run the service locally), CI workflow, SPDX lines, `docs/THREAT-MODEL.md`.
### Changed
- TV: the profile-switch guard ships OFF by default; when switched on it only ever adds the protections of the
  profile used before. A word now also matches with "es" after ch, sh and ss. The monthly backup refresh is in.
  A strict start that fails is retried every 30 seconds.
- Service: the shared write budget is counted per network and a skipped request no longer spends it; reset routes
  are limited per allocation; the deploy script's live-column check fails closed.
- TV: starter words: removed crush, bikini, dating, murder and naked (each hid ordinary children's videos); added sexiest,
  porno, pornhub, pornography, twerking, gory, xxx, nsfw, hentai, onlyfans. A word now matches with a plain "s" only
  (not "es"), so "Battle of the Sexes" is no longer hidden.
- TV: pause lengths are 15 minutes, 30 minutes, 1 hour or 2 hours, and a pause ends when the profile changes.
- TV: a new PIN needs at least 3 different presses and may not be a run like 1234 or 2580. The parent is told "N wrong
  PIN tries since you last unlocked" after the next right PIN.
- TV: "Review and remove words" in the word menus; set-up guide steps 4 to 6 (turn on backup, use Lock now, lock the
  TV's own YouTube app).
- TV: a PIN can only be chosen from a parent profile; a child profile is told "Switch to a parent's YouTube profile
  (Who's watching), then open GuardianTube Settings to choose the PIN."
- Service: data is now deleted on a schedule (reports 12 months; sign-in, skip and limit rows 90 days; backups 13
  months unused). wrangler pinned to an exact version.
### Security (round 2 of the review, 18 Dec)
- TV: **"PIN to switch to a looser profile"** (off by default in this release because it has not yet run on a real TV; a parent turns it on under PIN and startup): after a profile
  change the rules of the profile before stay in force, with a label on screen, until the PIN is entered at
  GuardianTube Settings. Not yet proven on a TV.
- TV: the shared list is held for 24 hours when it shrinks to under half of the highest size it had in the last 7 days
  (so halving it in steps does not get round the hold).
- TV: damaged stored settings fall back to the strictest rules, and a response is still filtered; unknown tile kinds
  that carry a video are judged, and ones with only a picture are removed.
- Service: public writes share a **daily write budget** (`WRITE_BUDGET_DAILY`, 30,000 billed database rows): past it
  they answer 429 with `Retry-After` until 00:00 UTC. A report sent again within a day stores nothing, draws nothing
  and counts against no limit.
- Service, API: word reports are limited to 60 per install and 200 per network an hour (was 300 and 1,000). Never-seen
  subjects are also capped per IPv6 /48 or IPv4 /24 (`NEW_SUBJECTS_WIDE_DAILY`, 90 a day). New backups: 3 a day per
  /48 or /24 and 100 a day for the service (was 500); at the 15,000 ceiling the owner is told in History.
- Service: counters for the whole service are taken only after the caller's own limits pass, so one address cannot
  use up everyone's allowance in a burst. Sign-in: one database row per try, a per-/48 and per-name count, and a
  ceiling of 40 for the slow path.
- Service: disputes: up to 3 open per entry (was 1); `relisted: true` on `GET /api/v1/disputes/status` when an upheld
  entry was listed again; dismissed disputes take reason `meets_category`, `channel_pattern` or `other`.
- Service, moderators: a move to another category counts as an un-listing; daily listing caps (200; 25 for accounts
  under 14 days old; 20 of entries nobody reported); evidence (or a note) is required to list a channel; a signed-in
  page must send `expect`; the owner's session status carries `alerts`; moderators' contact is kept for the owner only
  and can be forgotten ("Forget contact"); applicants confirm they are 18 or over; an upheld entry cannot be listed
  by a moderator again for 90 days.
- Service, deploy: migration `0005_round2.sql`; `tools/pool-deploy` compares the live columns before the Worker goes
  out, stops on a missing salt file for a live service (`GSB_NEW_SALT=1` to accept a new one), takes `GSB_URL` for a
  custom domain and copies `wrangler.example.toml` on a first run. New `[vars]` are listed in
  `pool/wrangler.example.toml`.
- Repository: `.gitignore` also covers `*.token`, `*.sqlite*` and `pool-before-*.sql`; `docs/THREAT-MODEL.md`
  corrected after the round-2 review (V1, V2 and V3 are now "reduced").
### Round 3 of the review (18 Dec)
- API: every 429 body now carries `limit`, the stable name of the limit that refused (for example `reports_install`,
  `write_budget_network`, `write_budget_accounts`); a client that does not know a name waits for `Retry-After`.
- API: a 409 `recently decided` on `POST /api/v1/disputes` carries `reopens` (ISO time) and `retryAfterDays`. After one
  dismissal one more dispute about the entry is taken; after two in 30 days the entry reopens at `reopens`. A
  dismissal with the reason `not_an_appeal` does not count. Every try from a network counts towards its 5 a day,
  also one answered 404 or 409.
- API: `/openapi.json` carries `info.contact` and `externalDocs`. `GET /api/v1/transparency` gains
  `oldestAppealDays` and `oldestApplicationDays` and splits `reasons` into `reasonsNotListed` and `reasonsKept`.
- Service: moderators: an account under 14 days old cannot list a channel nobody has reported; listing a channel
  needs 3 reported videos as evidence or a note of at least 30 characters; reports sent from the moderator's own
  network are ignored in the counts and the evidence ticks. Appeals: one repeat is taken after a dismissal.
- Service: the limit counters are taken as one guarded batch (a parallel burst cannot get more through than the
  limit), and the list, statistics and transparency figures are kept for 10 minutes in the running Worker.
- Service, deploy: new `[vars]` entry `ADMIN_WRITE_BUDGET_DAILY` (5,000 rows a day) for sign-in tries, password
  requests and applications, apart from the public write budget; the public budget also has a share per network (a
  fifth) and per allocation (a quarter), the accounts allowance a tenth and a fifth. Migrations `0005_round2.sql` and `0006_round3.sql`; `tools/pool-deploy` applies 0002 to
  0006 once each (a saved copy of the database first).
- TV: turning the TV off for more than 5 minutes ends a pause and, with the profile-switch guard on, asks for the PIN
  again on an adult profile (Tizen usually suspends the app rather than closing it).
- TV: with the profile-switch guard on, the app is held at start on the strictest stored child profile until the PIN
  when the profile in use has no age preset and is looser. The Default profile now has starter blocked words, and the
  parent is told once after an update. A pause ends when the app starts, and "Blocks paused until HH:MM" shows on
  screen while it lasts.

## [0.22.5] - 18 Dec
### Changed
- TV: sharing is paced: word-hidden videos go in batches of 10, at least 60 seconds apart, never more than 50 an hour,
  and a "service busy" (429) pause is kept separately for word reports and block reports, with each menu row showing
  only its own state. Menu wording unified ("Enable: ..." only on rows without a verb). New shield icon.
- TV: the "Support GuardianTube" and "Social Media Links" screens fit the panel (placeholder content until real
  links exist).
### Fixed
- TV: a 429 on one queue no longer pauses the other.

## [0.22.4] - 18 Dec
### Fixed
- TV: a 429 from the service is honoured (back off instead of re-sending the whole queue on every trigger).
### Changed
- TV, API: word reports are sent as one batch of up to 10 per request (`reports: [...]`); block reports stay single.
- Service: word-hidden videos have their own hourly limits (`WORD_USER_HOURLY`, `WORD_HOUSEHOLD_HOURLY`); 429 answers carry
  `Retry-After` and do not consume the allowance.
### Added
- Service: moderator accounts (apply, approve, suspend, reset links, per-moderator history), owner and moderator roles.

## [0.22.3] and [0.22.2] - 17 Dec
- Service: the website redesigned (one shared layout, light and dark, no external assets), a developers page, privacy page,
  statistics page, moderator page search and paging.
- TV: wording and menu fixes after tests on the TV.

## [0.22.1] to [0.19.0] - 16-17 Dec
- TV: blocked words (a parent's word list hides matching videos) with an on-screen QWERTY keyboard; age presets;
  Shorts handling that follows Family Link; padlock in the side menu; separate viewing rules per profile.

## [0.18.x] to [0.14.0] - 16-17 Dec
- TV: profiles with a Default profile and per-profile blocks; per-profile viewing rules; Shorts switch fixes.

## [0.13.0] and [0.12.0] - 16 Dec
- TV, API: encrypted backup and restore with a typed restore code (`/api/v1/backup`, `/backup/get`, `/backup/delete`).

## [0.11.0] to [0.9.0] - 16 Dec
- Service: GuardianSupportBlock phase 1: moderated list, video reports, moderator page, add evidence links.
- TV: video IDs in reports; acts on the published `videos` list.

## [0.8.x] and earlier - 14-15 Dec
- First builds: filter core (blocklist and approved-only modes, Shorts switch, playback refusal), the TizenTube
  bundle with a pinned and verified upstream, the PIN-protected panel opened from the hold-OK menu or the player,
  blocking by name for tiles without a channel ID, grown-up pause of filtering, community list download with checksum
  and offline cache, channel database format and tools, name changed to GuardianTube (0.8.0).

# Testing

Evidence levels used across the project: **E1** read the code · **E2** a test · **E3** the gate · **E4** seen running
(headless TV, a live request) · **E5** a person used it on a real TV.

## Running

    tools/check                                   # gate + all tests (about 10 s)
    node --test tests/*.test.js                   # tests only
    node --test --test-name-pattern="429" tests/pool-client.test.js    # one file, tests whose name matches

Tests use only Node's built-in runner and `node:sqlite` (Node >= 22.13). The service tests run `pool/worker.mjs`
directly against an in-memory SQLite database that stands in for D1; no network and no Cloudflare account.

## What the files cover

| Files | Area |
|---|---|
| `filter`, `pipeline`, `words`, `profiles` | rules, response filtering, word blocking, profiles and age presets |
| `panel`, `loader`, `shortsmenu` | the panel's logic, settings and list loading, Shorts menu |
| `pool-client`, `pool`, `backup`, `backup-crypto` | sharing queue and back-off, backup flow, crypto test vectors |
| `data`, `family-import` | the offline list format and import tool |
| `pool-service`, `pool-moderators`, `pool-api`, `pool-pages` | the service: migrations, reports, reviewing, accounts, API contract, pages |

## What only a real TV can show

Unit tests and the headless run cannot prove how a Tizen TV draws a screen, what Family Link does to a supervised
profile, or how YouTube changes its pages. The app has been run on one TV (a 2025 Samsung, Tizen 9). Each release
that changes the TV's behaviour ships with a checklist of things to try on the set; results are recorded in the
release notes and the changelog. Treat anything not in a release's "seen on TV" list as unverified on a real TV.

| Area | Tests | Headless run | Real TV |
|---|---|---|---|
| Block, allow, approved mode, playback refusal | yes | yes | yes |
| Home, search, related, Shorts hiding | yes | partly | yes (one set) |
| Parent panel, PIN, keypad, menus | yes (logic) | yes | yes |
| Profiles and Family Link types | yes | no | one set |
| Sharing, list download, backup and restore | yes | no | yes |
| Settings icon, QR screens | pixels checked | yes | not yet |

## Gate invariants

`tools/check` also proves: no secret-looking files; no private hostnames or home paths in tracked files; TV code is
ES5; the offline list obeys its rules; `family.json` is ignored; every test passes, with its output shown on failure.
Each invariant was shown to fail once by planting the thing it forbids. When you add one, do the same.

## Writing tests

Put a test beside its area in `tests/`, keep it deterministic (inject the time, do not wait), and use invented IDs
(`'UC' + 'a'.repeat(22)`). Never put real family, child or credential data in a fixture.

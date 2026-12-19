# Development

## Prerequisites

| Need | Version | For |
|---|---|---|
| Node.js | **>= 22.13** | tests and the service stand-in use `node:sqlite`, unflagged from 22.13 |
| Python 3 | 3.8+ | the gate's syntax pass; `tools/make-icon.py` and `tools/pool-build-shots.py` also need Pillow |
| `curl`, `sha256sum` | any | `tools/build` downloads and verifies TizenTube |
| `zip`, `unzip` | any | `tools/build-standalone` |
| `git`, `bash` | any | the gate |
| Playwright (`playwright-core`) and a headless Chromium | optional | only for `tools/tv-run.js`, which runs the bundle on youtube.com/tv headless |

There is nothing to `npm install`; `package.json` has scripts and an engines line only.

## Commands

| Command | Does |
|---|---|
| `tools/check` (`npm run check`) | the gate: syntax, invariants, every test |
| `node --test tests/*.test.js` (`npm test`) | the tests only |
| `node --test --test-name-pattern="word" tests/words.test.js` | one test file, filtered by name |
| `tools/build` (`npm run build`) | `dist/userScript.js` (needs the network once for the pinned TizenTube) |
| `tools/build-standalone` | `dist/GuardianTube.wgt` (unsigned); see [clients/tizen/standalone.md](../clients/tizen/standalone.md) |
| `tools/pool-dev [--port N] [--disputes]` (`npm run dev`) | the service on <http://127.0.0.1:8787> with an in-memory database; `--disputes` opens the appeal routes. It prints the path of a mode-600 token file and a ready-to-copy `GSB_URL=... GSB_ADMIN_TOKEN_FILE=... tools/pool-admin pending` command to moderate that copy |
| `tools/data-build [--check]` | validate and export the offline list format |
| `tools/channel-id <url or @handle>` | find a channel's ID |
| `tools/family-import FILE [--block]` | add channel IDs from a file (for example Google Takeout `subscriptions.csv`) to `family.json` |
| `tools/tv-run.js OUT [rules.json] [keys]` | run the bundle headless, signed out |

## Family settings

Copy `family.example.json` to `family.json` (ignored by git), then edit it, before `tools/build` to build a PIN, mode
and lists into the app. As shipped it is approved-only with one placeholder channel. Without it nothing is blocked until a parent sets it up on the TV, and the build says so.

## `pool.url`: the service address

The app learns where the service is from a one-line file, `pool.url`, in the repository root (git-ignored). If it
exists and holds an `https://` address, `tools/build` bakes it into the bundle as `YTG_POOL`; the app then offers
the shared list, sharing and backup. **Without `pool.url` those features are absent**: a fresh clone builds a
filter with no shared list. To try your own service, put its address there (for `tools/pool-dev`, which is plain
HTTP on localhost, use a deployed copy or a tunnel: the build accepts only `https`). `tools/pool-deploy` writes
the file for you. A built-in address is a long-term commitment to every TV that installs that build, so choose a
stable domain for a service others will use.

## Running `tools/tv-run.js`

It loads youtube.com/tv in a headless Chromium with the bundle added, to see the filter work without a TV. Install
`playwright-core` somewhere on your `NODE_PATH` and point `CHROMIUM` at a headless Chromium. `CAPTURE=1` saves raw
responses (never commit them); `BUNDLE=` runs another script; `PROBE=` adds one first. Guest mode from a fresh start:
`Enter,ArrowDown,ArrowDown,ArrowDown,Enter`.

## Updating TizenTube

Change the version in `clients/tizen/tizentube.pin`, read the upstream diff, put the new checksum in the pin, run
the gate and a headless run. A mismatched download stops the build.

## Rules of the code

- `core/` and `clients/` stay **ES5** (the gate checks it). `pool/` and `tools/` use modern JavaScript.
- Every source file starts with an SPDX line. The gate fails on a file without one.
- No private material in the tree: the gate fails on private hostnames and home paths.
- The gate needs a git checkout (a downloaded ZIP has none): run `git init` first, because some invariants read git's
  file list.

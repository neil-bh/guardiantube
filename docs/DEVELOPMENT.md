# Development

This is the GuardianTube repository (the app and its website). GuardianSupportBlock, the service, is a separate project with its own repository and its own development guide.

## Prerequisites

| Need | Version | For |
|---|---|---|
| Node.js | **>= 22.13** | tests use `node:sqlite`, unflagged from 22.13 |
| Python 3 | 3.8+ | the gate's syntax pass; `tools/make-art` also needs Pillow, and `rsvg-convert` |
| `curl`, `sha256sum` | any | `tools/build-android` downloads and verifies TizenTube Cobalt |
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
| `tools/build` (`npm run build`) | `dist/userScript.js` (TizenTube is built from `mods/`; the first time npm fetches its build tools) |
| `tools/build-standalone` | `dist/GuardianTube.wgt` (unsigned); see [clients/tizen/standalone.md](../clients/tizen/standalone.md) |
| `tools/build-android` | the two Android TV files (needs Java and an Android SDK: [clients/android](../clients/android/README.md)) |
| `tools/build-standalone --old` | `dist/GuardianTube-Old-Experimental.wgt`, for Samsung TVs from 2017 to 2020 |
| `tools/old-tv-run.js 47\|63\|69 OUT [steps]` | run that package in an old Chromium |
| `tools/data-build [--check]` | validate and export the offline list format |
| `tools/channel-id <url or @handle>` | find a channel's ID |
| `tools/family-import FILE [--block]` | add channel IDs from a file (for example Google Takeout `subscriptions.csv`) to `family.json` |
| `tools/tv-run.js OUT [rules.json] [keys]` | run the bundle headless, signed out |
| `tools/make-art` | redraw every picture that shows the logo: the README pictures, the launcher icons in `clients/tizen/assets/` and the Settings icon in `menu.js`. The logo itself is `tools/mark.js` |
| `tools/support-qr.js` | prints the Sponsor page address and QR code that `tools/build` adds to the bundle (made by `tools/qr.js`, from `SITE_URL` in `site/src/config.js`) |
| `tools/build-site` | build the website (`site/src` to `site/dist`) |
| `tools/build-shots` | redraw the TV pictures used on the website |

## Family settings

Copy `family.example.json` to `family.json` (ignored by git), then edit it, before `tools/build` to build a PIN, mode
and lists into the app. As shipped it is approved-only with one placeholder channel. Without it a new TV starts on the strictest rules, the parent chooses the PIN there, and the build says so.

## `pool.url`: the service address

The app learns where the service is from a one-line file, `pool.url`, in the repository root (git-ignored). If it
exists and holds an `https://` address, `tools/build` bakes it into the bundle as `GT_POOL`; the app then offers
the shared list, sharing and backup. **Without `pool.url` those features are absent**: a fresh clone builds a
filter with no shared list. To try your own service, put its address there (the build accepts only `https`). Take the address from the GuardianSupportBlock project. A built-in address is a long-term commitment to every TV that installs that build, so choose a
stable domain for a service others will use.

## Running `tools/tv-run.js`

It loads youtube.com/tv in a headless Chromium with the bundle added, to see the filter work without a TV. Install
`playwright-core` somewhere on your `NODE_PATH` and point `CHROMIUM` at a headless Chromium. `CAPTURE=1` saves raw
responses (never commit them); `BUNDLE=` runs another script; `PROBE=` adds one first. Guest mode from a fresh start:
`Enter,ArrowDown,ArrowDown,ArrowDown,Enter`.

## Running `tools/old-tv-run.js`

It starts the older-TV package's own service and opens it in the Chromium that generation of TV has (47 for Tizen 3, 63 for 5.0, 69 for 5.5).
It needs `Xvfb` and old Chromium builds in `$OLD_CHROMIUM/<version>/chrome-linux/`. The top of the file lists the steps and settings; `SLOW=700`
makes our script arrive late, as on a slow TV. It does not replace a test on a TV.

## Updating TizenTube

`tools/upstream --look` lists what is new in TizenTube. `tools/upstream` merges it on a branch of its own and
stops there: it runs nothing of the new code, pushes nothing and releases nothing. Read the changes, run the gate, build both packages, and do
a headless run and a TV test before merging that branch.
Never edit `mods/`. A new TizenTube menu waits for the PIN by itself, unless `menu.js` lists it as free. A new TizenTube setting that does
what one of ours does needs the same treatment as Shorts there. A change to TizenTube that would help everybody belongs in
[TizenTube](https://github.com/reisxd/TizenTube), as a pull request.

## Rules of the code

- `core/` and `clients/` stay **ES5** (the gate checks it). `tools/` use modern JavaScript.
- Every source file starts with an SPDX line. The gate fails on a file without one.
- No private material in the tree: the gate fails on private hostnames and home paths.
- The gate needs a git checkout (a downloaded ZIP has none): run `git init` first, because some invariants read git's
  file list.

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.svg">
  <img src="docs/images/banner.svg" alt="GuardianTube: a teal shield holding a red TV screen and a white padlock, and the words Parental controls for YouTube" width="880">
</picture>

**Parental controls for YouTube: block the channels, videos and words you choose, with a profile for each child.**

**[Download and install](https://guardiantube.onedev-uk.workers.dev/set-up)**

[Website](https://guardiantube.onedev-uk.workers.dev/) &nbsp;|&nbsp;
[User guide](https://guardiantube.onedev-uk.workers.dev/guide) &nbsp;|&nbsp;
[FAQ](https://guardiantube.onedev-uk.workers.dev/faq) &nbsp;|&nbsp;
[Sponsor](https://guardiantube.onedev-uk.workers.dev/sponsor)

</div>

## What it does for your family

| | |
|---|---|
| **Age settings** | Pick Under 9, 9 to 12 or 13 and over as a starting point. Each sets the shared-list categories and whether Shorts show. |
| **A profile for each child** | Every child gets their own blocks and rules. |
| **Your own blocks** | Hold OK on a video to block its channel, or add a word to hide every title that contains it. |
| **A PIN you choose** | Only you can change the settings. The PIN is kept as a salted hash on the TV. |
| **Shorts, your choice** | Show them or hide them, per profile. |
| **An optional shared list** | Channels and videos that volunteers have reviewed. On by default, and you can switch it off, whole or by category. |

**Privacy.** No account and no names. A blocked word is never sent in readable form: for a word hit, the TV sends only the 11-character video ID. A backup is encrypted on the TV. The TV is counted once a day, with no ID, to help improve the app; you can [switch it off](https://guardiantube.onedev-uk.workers.dev/privacy/#counts).

**An honest limit.** It is a strong speed bump, not a lock, and it works inside GuardianTube only. Keep a supervised Google account on, and see the lock-down checklist in the [user guide](https://guardiantube.onedev-uk.workers.dev/guide).

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works-dark.svg">
  <img src="docs/images/how-it-works.svg" alt="Three steps: YouTube on your TV, then the GuardianTube filter on the TV with your rules, profiles and PIN, then an optional shared list from GuardianSupportBlock, reviewed by volunteers" width="880">
</picture>

GuardianTube is a fork of [TizenTube](https://github.com/reisxd/TizenTube), with parental controls added: the filter runs on the TV, in front of TizenTube's own script. The filter decides on the TV and GuardianTube sends no watch history. TizenTube's own extras do ask other services about the video being played (SponsorBlock, DeArrow); a parent can switch them off in TizenTube Settings, behind the same PIN. The shared list comes from [GuardianSupportBlock](https://github.com/neil-bh/guardiansupportblock), a separate project.

## On the TV

<p align="center">
  <img src="docs/images/tv-settings.webp" alt="The GuardianTube settings menu on a TV" width="32%">
  <img src="docs/images/tv-words.webp" alt="The blocked words screen with the on-screen keyboard" width="32%">
  <img src="docs/images/tv-sharing.webp" alt="The shared block list settings" width="32%">
</p>

## Get it

**Which file?** It depends on the year your Samsung TV came out, which is in its model code (Settings, Support, About This TV). **[Which TV do I have?](docs/WHICH-TV.md)** shows how to read it.

| Year letter | TV from | File |
|---|---|---|
| A, B, C, D, F, H | 2021 to 2026 | `GuardianTube.wgt` |
| M, N, R, T | 2017 to 2020 | `GuardianTube-Old-Untested.wgt` (**Untested**) |

Download `GuardianTube.wgt` from the [latest release](https://github.com/neil-bh/guardiantube/releases/latest) and put it on a Samsung Tizen TV with [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung). The [install page](https://guardiantube.onedev-uk.workers.dev/set-up) has the steps. It is for Samsung TVs from 2021 or later (Tizen 6 and up), and has been tested on one TV, a 2023 model running Tizen 9; other models are untested.

**Android TV and Google TV: Untested.** For TVs, sticks and boxes with Android 7 or later, a remote and the Play Store: [`GuardianTube-AndroidTV-Untested.apk`](https://github.com/neil-bh/guardiantube/releases/latest/download/GuardianTube-AndroidTV-Untested.apk), or [`GuardianTube-AndroidTV-64bit-Untested.apk`](https://github.com/neil-bh/guardiantube/releases/latest/download/GuardianTube-AndroidTV-64bit-Untested.apk) if the TV refuses the first. It has only run in Google's TV simulators, never on a real TV. The [install page](https://guardiantube.onedev-uk.workers.dev/set-up#android) has the steps. It is not for phones or tablets. Testers are very welcome: [tell us how it went](https://github.com/neil-bh/guardiantube/issues/new?template=device_support.yml), good or bad.

**Older Samsung TVs, 2017 to 2020 (Tizen 3 to 5.5): Untested.** The same release has a separate file, `GuardianTube-Old-Untested.wgt`. It has only been tried in old browsers on a computer, never on a real TV. If you have one, please try it and [tell us how it went](https://github.com/neil-bh/guardiantube/issues/new?template=device_support.yml), good or bad; for questions, use [Discussions](https://github.com/neil-bh/guardiantube/discussions).

## For developers and contributors

| Folder | What is in it |
|---|---|
| `mods/` `service/` | TizenTube itself, unchanged but for a few names and ports in `service/` |
| `standalone/` | TizenTube's app for Samsung TVs, with GuardianTube's identity |
| `core/` | The filter engine: shared, platform-neutral rules (ES5) |
| `clients/tizen/` | The TV hook: parent panel, PIN, profiles, word filter, backup |
| `clients/android/` | What the Android TV app adds around the same hook (untested) |
| `site/` | The website (plain HTML and CSS, built by `tools/build-site`) |
| `data/` | The offline list format |
| `tools/` `tests/` `docs/` | Build scripts, tests and documentation |

```sh
tools/check                   # the gate: syntax, invariants, all tests
node --test tests/*.test.js   # the tests alone
tools/build                   # writes dist/userScript.js
tools/build-standalone        # packages the .wgt for a TV
```

Needs Node 22.13 or newer, Python 3, `curl`, `sha256sum` and `zip`. Read next:
[CONTRIBUTING.md](CONTRIBUTING.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), [SECURITY.md](SECURITY.md) (reporting a vulnerability) and the [GuardianSupportBlock repository](https://github.com/neil-bh/guardiansupportblock) for the list service.

Good first contributions: improving wording and translations, testing on other Tizen TVs, and helping to review entries for the shared list.

## Contributing

Help is welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md); please follow the [Code of Conduct](CODE_OF_CONDUCT.md). Questions go to [SUPPORT.md](SUPPORT.md), security reports to [SECURITY.md](SECURITY.md), and the issue forms cover bugs, ideas and new devices.

## Thanks to TizenTube

[TizenTube](https://github.com/reisxd/TizenTube) and [TizenTube Cobalt](https://github.com/reisxd/TizenTubeCobalt), by reisxd and contributors, are the apps GuardianTube is built on. This repository is a fork of the first and keeps its history: everything in it that is not parental control is their work. If you do not need parental controls, use TizenTube itself.

## Licence

GPL-3.0-only, see [LICENSE](LICENSE). The offline list format in `data/` is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
&copy; One Development. GuardianTube is not affiliated with, endorsed by or sponsored by YouTube, Google, Samsung or TizenTube; those names belong to their owners.
If it helps your family, you can [sponsor the project](https://guardiantube.onedev-uk.workers.dev/sponsor).

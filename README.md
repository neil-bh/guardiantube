# GuardianTube

A parental filter for YouTube, available today on Samsung Tizen TVs. It can use the shared, community-reviewed block list from GuardianSupportBlock, a separate project.

GuardianTube hides channels and videos a parent has blocked, hides videos whose title holds a word the parent chose, hides Shorts, and
refuses to play a blocked video, on the ordinary YouTube TV app. It is built on
[TizenTube](https://github.com/reisxd/TizenTube) and is controlled from a PIN-protected panel on the TV itself.
**GuardianSupportBlock** is a separate project with its own repository and website. It is a
community-driven web service that lets parents share what they block and publishes a list that reviewers check before
anything on it reaches another device. Other apps can use it too.

## Who it is for

- **Parents and guardians** who want more than YouTube Kids offers for an older child on a supervised account,
  and who are comfortable installing an app on their own TV. It is a strong speed bump, not a lock: read
  [what it does not stop](docs/SECURITY.md) and keep Google's supervised account and Family Link on.
- **Community members** who want to help keep the shared list fair and accurate, as reviewers.
- **Developers** who want to build a client for another platform, or improve the app. (Running your own list service, or integrating the list, is in the GuardianSupportBlock repository.)

## Honest status

- The app (see the `VERSION` file) has been run on **one** TV: a 2025 Samsung, Tizen 9. Other models and Tizen versions
  are untested. It can be installed today with the Apps2Samsung project (the way the owner installs it); that project holds the detailed
  steps. There is no app store listing and none is planned.
- It relies on a pinned copy of TizenTube and on how YouTube's TV pages are built today. YouTube can change that
  without warning.
- The shared list service (GuardianSupportBlock) is small. Its API is `v1`; see that project's docs/API.md.
- Nothing here is a child-safety guarantee.

## Repository layout

This repository is **GuardianTube, the app**, with its website. GuardianSupportBlock, the service, is a separate project with its own repository.

| | What | Where | Licence |
|---|---|---|---|
| **Filter engine** | Shared, platform-neutral rules (ES5) | `core/` | GPL-3.0-only |
| **Samsung TV client** (works today) | Parent panel, PIN, profiles, word filter, encrypted backup; runs inside TizenTube | `clients/tizen/` | GPL-3.0-only |
| **Other clients** (planned, not started) | Android phone/tablet/TV, Fire TV, Roku and similar | `clients/android/`, `clients/firetv/`, `clients/roku/` | GPL-3.0-only |
| **Offline list format** | Schema, categories, examples | `data/` | CC BY-SA 4.0 |
| **Website** | Static site for GuardianTube | `site/` | GPL-3.0-only |
| Tests, tools, docs | | `tests/`, `tools/`, `docs/` | GPL-3.0-only |
| **Service** (GuardianSupportBlock) | Cloudflare Worker + D1; the shared list, reviewers, backups, its own website | **its own repository, `guardiansupportblock`** | AGPL-3.0-only |

## Quick start (build and test)

Needs Node 22.13 or newer, Python 3, `curl`, `sha256sum` and `zip`. Details: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

    tools/check          # the gate: syntax, invariants, all tests
    tools/build          # writes dist/userScript.js (downloads the pinned TizenTube once)
    node --test tests/*.test.js

Installing on a TV: use the Apps2Samsung project, which holds the detailed steps; the package this repository builds is described in [clients/tizen/standalone.md](clients/tizen/standalone.md). Running your own list service: see the GuardianSupportBlock repository.

## Documentation

| Read | For |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | how the parts fit, what is stored where, a map of every file |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | prerequisites, build, run one test, the service address |
| [docs/TESTING.md](docs/TESTING.md) | what is tested and how, and what only a real TV can show |
| GuardianSupportBlock repository: `docs/API.md`, `docs/SELF-HOSTING.md`, `docs/OPERATIONS.md` | the service API, running your own copy, deploy and incidents |
| [docs/SECURITY.md](docs/SECURITY.md), [SECURITY.md](SECURITY.md) | what the filter does not stop; how to report a vulnerability |
| [docs/ROADMAP.md](docs/ROADMAP.md) | where this is going |
| [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | how to help |
| [CHANGELOG.md](CHANGELOG.md) | what each release contains |
| [data/README.md](data/README.md) | the offline list format |

## Website

The GuardianTube website is a static site in `site/` (plain HTML and CSS, no server code). `tools/build-site` writes it to `site/dist`;
`tools/build-shots` redraws the TV pictures. `site/wrangler.toml` is its publishing config. Maker: One Development,
onedevelopment.uk+guardiantube@gmail.com.

## Names

**GuardianTube** is the app (this repository). **GuardianSupportBlock** (GSB) is a separate project with its own repository and
website: the community-driven service and shared block list that GuardianTube and other apps can use. `yt-guardian` is the
folder name and storage-key prefix of this project.

## Licences

This repository is GPL-3.0-only ([LICENSE](LICENSE)); the offline list format in `data/` is
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The service (GuardianSupportBlock) is AGPL-3.0-only in its own repository.
Copyright (C) GuardianTube contributors; see [NOTICE](NOTICE).

GuardianTube is not affiliated with, endorsed by or sponsored by YouTube, Google, Samsung or TizenTube. Those names belong to their owners.

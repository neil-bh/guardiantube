# GuardianTube

A parental filter for YouTube, available today on Samsung Tizen TVs, with a shared, community-reviewed block list.

GuardianTube hides channels and videos a parent has blocked, hides videos whose title holds a word the parent chose, hides Shorts, and
refuses to play a blocked video, on the ordinary YouTube TV app. It is built on
[TizenTube](https://github.com/reisxd/TizenTube) and is controlled from a PIN-protected panel on the TV itself.
The sister part, **GuardianSupportBlock**, is a community-driven web service that lets parents share what they block and
publishes a list that reviewers check before anything on it reaches another device. Other apps can use it too.

## Who it is for

- **Parents and guardians** who want more than YouTube Kids offers for an older child on a supervised account,
  and who are comfortable installing an app on their own TV. It is a strong speed bump, not a lock: read
  [what it does not stop](docs/SECURITY.md) and keep Google's supervised account and Family Link on.
- **Community members** who want to help keep the shared list fair and accurate, as reviewers.
- **Developers** who want to build another client, integrate the list, run their own service, or improve either half.

## Honest status

- The app (see the `VERSION` file) has been run on **one** TV: a 2025 Samsung, Tizen 9. Other models and Tizen versions
  are untested. Families will install it through a guided **Apps2Samsung** install, which is being set up and is not ready yet; the
  manual developer route is in the install notes. There is no app store listing and none is planned.
- It relies on a pinned copy of TizenTube and on how YouTube's TV pages are built today. YouTube can change that
  without warning.
- The service is live and small. Its API is `v1`, additive only (see [docs/API.md](docs/API.md)).
- Nothing here is a child-safety guarantee.

## The two halves

| | What | Where | Licence |
|---|---|---|---|
| **App (Samsung TV today)** | Filter engine, parent panel, PIN, profiles, word filter, encrypted backup. ES5 JavaScript that runs inside TizenTube | `core/`, `clients/tizen/` | GPL-3.0-only |
| **Service** (GuardianSupportBlock) | Cloudflare Worker + D1: receives opt-in reports, reviewer review, publishes the list, stores encrypted backups, serves the website | `pool/` | AGPL-3.0-only |
| **The published list** | The reviewed channel and video list | served by the service; offline format in `data/` | CC BY-SA 4.0 |

## Quick start (build and test)

Needs Node 22.13 or newer, Python 3, `curl`, `sha256sum` and `zip`. Details: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

    tools/check          # the gate: syntax, invariants, all tests
    tools/build          # writes dist/userScript.js (downloads the pinned TizenTube once)
    node --test tests/*.test.js
    tools/pool-dev       # the service on http://127.0.0.1:8787, no account needed

Installing on a TV: [clients/tizen/standalone.md](clients/tizen/standalone.md). Running your own service:
[docs/SELF-HOSTING.md](docs/SELF-HOSTING.md).

## Documentation

| Read | For |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | how the parts fit, what is stored where, a map of every file |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | prerequisites, build, run one test, the service address |
| [docs/TESTING.md](docs/TESTING.md) | what is tested and how, and what only a real TV can show |
| [docs/API.md](docs/API.md) | the service API, stability policy, writing another client |
| [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md) | running your own copy of the service |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | deploy, verify, roll back, back up, incidents |
| [docs/SECURITY.md](docs/SECURITY.md), [SECURITY.md](SECURITY.md) | what the filter does not stop; how to report a vulnerability |
| [docs/ROADMAP.md](docs/ROADMAP.md) | where this is going |
| [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | how to help |
| [CHANGELOG.md](CHANGELOG.md) | what changed in each release |
| [data/README.md](data/README.md) | the offline list format |

## Names

**GuardianTube** is the app. **GuardianSupportBlock** (GSB) is the community-driven service behind it, with the shared block list
that GuardianTube and other apps can use. `yt-guardian` is the repository and storage-key prefix, kept so installed TVs keep their settings.

## Licences

Code under `pool/`, the `tools/pool-*` scripts and `tests/pool*.test.js` (except `tests/pool-client.test.js`) is
AGPL-3.0-only ([pool/LICENSE](pool/LICENSE)); everything else is GPL-3.0-only
([LICENSE](LICENSE)); the published list is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Copyright (C) GuardianTube contributors; see [NOTICE](NOTICE).

GuardianTube is not affiliated with, endorsed by or sponsored by YouTube, Google, Samsung or TizenTube. Those names belong to their owners.

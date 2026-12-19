# Security policy

GuardianTube is a child-safety tool, so reports are taken seriously. For what the filter protects against and what it does not, read
[docs/SECURITY.md](docs/SECURITY.md).

## Supported versions

| Part | Supported |
|---|---|
| GuardianTube (app and website) | the latest release only (see the `VERSION` file) |
| Service (GuardianSupportBlock) | a separate repository with its own SECURITY.md; reports about the service go there |

## How to report

**Do not open a public issue** and do not post details in public.

Write to **onedevelopment.uk+guardiantube@gmail.com** (One Development). You can also use GitHub **private
vulnerability reporting** ("Report a vulnerability" under this repository's Security tab). We aim to acknowledge a report within 7 days.

## What to include

- Which part (the app, the website, tools), the version, and where you saw it.
- Steps to reproduce, or a proof of concept that is as small as you can make it.
- What an attacker gains (for example: read another family's data, switch off the filter without the PIN, run script on a page).
- Whether you want to be credited, and under what name.
- Never include real family data, a real PIN, restore code, install ID or token. Use test data. Do not access
  anyone else's data, and do not run load or denial-of-service tests against any live service.

## What to expect

- An acknowledgement within a few days, and a first assessment soon after. This is a small, volunteer-run project:
  these are intentions, not a contract.
- Coordinated disclosure: please give us **90 days** from your report to fix it before publishing details. We will
  tell you when it is fixed, and sooner if we can. If it is being actively exploited, tell us and say so.
- Good-faith research that follows this policy will not be pursued.

## In scope

The code in this repository, the GuardianTube website and the build tools. Out of scope:
YouTube, TizenTube or Samsung software themselves (report those upstream), social engineering of reviewers, and
findings that need physical access to an unlocked TV (the filter is a speed bump, not a lock: see
[docs/SECURITY.md](docs/SECURITY.md)).

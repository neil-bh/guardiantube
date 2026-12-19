# Security policy

GuardianTube is a child-safety tool and its service holds reviewer sign-ins and encrypted family backups, so
reports are taken seriously. For what the filter protects against and what it does not, read
[docs/SECURITY.md](docs/SECURITY.md).

## Supported versions

| Part | Supported |
|---|---|
| TV app | the latest release only (see the `VERSION` file) |
| Service (`pool/`) | the running service and the latest release; self-hosted copies should track the latest release |
| API | `v1` (see [docs/API.md](docs/API.md)) |

## How to report

**Do not open a public issue** and do not post details in public.

No private mailbox is published yet. Use, in this order:

1. The route described on the service's **`/security` page** (also named in its `/.well-known/security.txt`). If it
   shows a contact address, use that; if it says none is published yet, use the next route.
2. GitHub **private vulnerability reporting** ("Report a vulnerability" under this repository's Security tab) once
   the repository is public.

If neither is available to you, there is no way to send a report privately yet: this repository takes no blank
issues, and a public issue is the wrong place for details. Please wait until a contact is published (it will be on the
`/security` page and in `security.txt`) and send the report then. Nothing is lost by waiting a little.

## What to include

- Which part (TV app, service route or page, tools), the version, and where you saw it.
- Steps to reproduce, or a proof of concept that is as small as you can make it.
- What an attacker gains (for example: read another family's backup, publish to the list without review, act as a
  reviewer, run script on a page).
- Whether you want to be credited, and under what name.
- Never include real family data, a real PIN, restore code, install ID or token. Use test data. Do not access
  anyone else's data, and do not run load or denial-of-service tests against the live service.

## What to expect

- An acknowledgement within a few days, and a first assessment soon after. This is a small, volunteer-run project:
  these are intentions, not a contract.
- Coordinated disclosure: please give us **90 days** from your report to fix it before publishing details. We will
  tell you when it is fixed, and sooner if we can. If it is being actively exploited, tell us and say so.
- Good-faith research that follows this policy will not be pursued.

## In scope

The code in this repository, the live service's pages and API, and the build and deploy tools. Out of scope:
YouTube, TizenTube or Samsung software themselves (report those upstream), social engineering of reviewers, and
findings that need physical access to an unlocked TV (the filter is a speed bump, not a lock: see
[docs/SECURITY.md](docs/SECURITY.md)).

# Contributing

Thank you for helping. This project filters what children can watch, so changes are reviewed carefully and small,
well-tested changes are welcome most. Please read the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

Prerequisites and commands are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): Node 22.13+, Python 3, `curl`,
`sha256sum`, `zip`. The build fetches TizenTube's build tools with npm by itself.

    git clone <your fork> && cd <it>
    tools/check                       # must pass before and after your change
    node --test --test-name-pattern="part of a test name" tests/words.test.js    # one test

## The gate

`tools/check` is the only gate. It checks the syntax of our scripts, a set of hard invariants (no secret-looking
files, no private hostnames or paths, ES5 in TV code, the channel data rules), and runs every test. CI runs it
on each push and pull request, plus `tools/build`. A change is ready when the gate passes.

## ES5 only in `clients/` and `core/`

Code that runs on the TV must be ES5: `var`, `function`, no arrow functions, no `let`/`const`, no template
literals, no classes. The TV's browser engine is old, the code is bundled as it is (nothing transpiles it), and
a single syntax error makes the whole filter fail on the device. The gate greps for these; a line that must break
the rule on purpose carries the marker `es5-ok` (expect to be asked why). The tools run on modern Node and use modern JavaScript.

## Code style

- Two-space indent, single quotes, semicolons, `var` in TV code; LF line endings (`.editorconfig` sets these).
- Start each source file with `// SPDX-License-Identifier: GPL-3.0-only`.
- Comments say why something is done, never what changed or when. Delete commented-out code.
- Names are descriptive and in `camelCase`; keep files focused and functions short.
- Follow the style of the file you are editing.

## Pull requests

- One logical change per pull request, with a test. Behaviour that only a real TV can show needs a note on how
  you checked it (see [docs/TESTING.md](docs/TESTING.md)).
- Update the docs and `CHANGELOG.md` when behaviour or settings change. Changes to the service API belong in the
  GuardianSupportBlock repository.
- New source files carry a licence line: `// SPDX-License-Identifier: GPL-3.0-only`.
- Never commit secrets, family settings (`family.json`), PINs, restore codes, install IDs, children's details or
  private hostnames and paths.
- Commit messages say what and why, in the present tense.

## Licence of contributions

By contributing you agree that your contribution is licensed under the licence of the part it changes: GPL-3.0-only
for code in this repository and CC BY-SA 4.0 for list data (the service has its own repository and AGPL-3.0-only licence). You keep your copyright;
the project's notice is "GuardianTube contributors".

## Proposing a channel for the list: not through a pull request

The block list that TVs download is built by the service, not from this repository. Parents opt in to share what
they block from the app (only a channel or video ID and a category are sent); approved **reviewers** review each
item and decide, and every decision is recorded and can be appealed. To help review, apply on the service's
`/apply` page. To contest an entry, use its `/appeal` page, or the "listing" issue form.
Evidence rules for reviewers are on the service's `/guidelines` and `/moderators/handbook` pages.

`data/` in this repository is the **offline seed format**: the schema, categories and examples used by the tests
and by people who serve a static list from their own web server (`tools/data-build`, family settings `listUrl`).
`data/channels.json` ships empty on purpose; do not send entries for the live list there.

## Security problems

Do not open a public issue. See [SECURITY.md](SECURITY.md).

# Guardian community channel list

A shared list of YouTube channels that parents may want blocked or warned about. It ships **empty**: every
entry has to come with evidence and be approved by a reviewer on the service. A parent's own allow and block lists always come
first.

| File | What it is |
|---|---|
| `channels.json` | The list itself |
| `categories.json` | The reasons a channel can be listed |
| `schema/channels.schema.json` | The entry format, for reference |
| `examples/` | Invented entries with fake IDs, showing the format |

`tools/data-build --check` validates. `tools/data-build` writes the published files to `dist/data/`:
`rules-v1.json`, `manifest.json` (version and SHA-256), one ID list per category and `channels.csv`.
Only `approved` entries are published. The date in the version is that of the newest approved entry, not
the day of the build. Compare versions for equality, not for order: after a removal the date can go back.

## Submit

This folder is the offline format only. The live list is decided by reviewers on the service, not by pull
requests: see [CONTRIBUTING.md](../CONTRIBUTING.md) at the root for how to suggest a channel.

## Evidence rules

- Point to specific videos (ID, what happens and where, date you saw it). Titles and thumbnails alone are
  not enough.
- An approved **block** needs confidence `high`, a review date and at least 2 different evidence videos.
- State what is on screen. No insults, no claims about the creator's motives, no personal information.
- AI use alone is never a reason to list a channel.
- Do not copy entries from another list. Each entry is judged on evidence gathered for this one.

## Review

On the service, a reviewer other than the one who received the submission, where there is one, watches the evidence, checks the category and
action, sets `reviewed` and changes `status` to `approved`. Nothing is published automatically, and the
number of requests for a channel does not count as evidence.

## Appeal and removal

Anyone, including the channel owner, can contest an entry: see [CONTRIBUTING.md](../CONTRIBUTING.md) at the root
for the route (the service's appeal page). A reviewer re-checks the evidence. If the entry no longer holds, its `status` becomes `removed` and `reviewed` is
updated. It stays in `channels.json` as a record but is no longer published. Devices drop it when they next
fetch the list.

## Provenance

`added`, `reviewed`, the evidence `seen` dates and the git history of this folder
show where each entry came from and who changed it (on the live service, its audit log does the same). Videos can be edited or deleted, so old evidence
should be re-checked before an entry is relied on again.

## Licence

The list data is licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): reuse it with credit,
and share changes under the same terms. It is separate from the code's licence (GPL-3.0-only).

[AiSList](https://github.com/Override92/AiSList) is **CC BY-NC 4.0** (non-commercial) and must never be
merged into this core list. If it is ever offered, it has to be a separate, optional feed with its own
credit and licence.

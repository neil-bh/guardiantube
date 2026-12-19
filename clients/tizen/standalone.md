# GuardianTube as a standalone Tizen app

`tools/build-standalone` runs `tools/build`, then repackages the official TizenTube Standalone release
(2.1.1, `TizenTubeCobalt.wgt`, pinned by SHA-256) into `dist/GuardianTube.wgt`, **unsigned**.
Upstream: <https://github.com/reisxd/TizenTube>, GPL-3.0. This script is the full list of changes to it.

## Install

1. Run `tools/build-standalone` (family settings in `family.json` are built in).
2. Install the `.wgt` with Apps2Samsung, with a certificate your TV accepts for sideloading (Apps2Samsung signs the package with it; choose "Force Samsung Certificate"). The script leaves the package unsigned on purpose.
3. Restart the TV (the service starts at boot), open **GuardianTube** and sign in again.
4. Press Up Up Down Down Left Right Left Right and choose the parent PIN. Block or approve from that panel.

## What differs from upstream

- Injects the bundle packaged in the app, served as `/yt-guardian/userScript.js`. No CDN.
- App id `GuardnTube.GuardianTube`, name "GuardianTube", package version 0.1.0 (the `version` in `config.xml`; the app's own version is `VERSION`, shown in the parent panel, and the two are not kept in step).
- Phone casting through the app's own DIAL server relaunches this app.
- Cobalt slot `com.samsung.tv.cobalt-app-test` ([PR 770](https://github.com/reisxd/TizenTube/pull/770),
  [issue 753](https://github.com/reisxd/TizenTube/issues/753); open upstream, not merged).
- Launcher icons (`icon.png`, `icon_16b9.png`) are GuardianTube's own (`clients/tizen/assets/`, made by `tools/make-icon.py --all`).
- Upstream signature files are removed.

## Running beside TizenTube

| | TizenTube | Guardian |
|---|---|---|
| Web server | 8100 | 8099 |
| Proxy | 8101 | 8111 |
| DIAL (TVs without Cobalt) | 8095 | 8105 |
| Files in `/home/owner/share` | `tizentube-*` | `yt-guardian-*` |
| Cobalt slot | `cobalt-yt` (also Samsung's YouTube) | `cobalt-app-test` |

If a later TizenTube adopts PR 770, both apps use `cobalt-app-test` and one can open with the other's
engine, so without the filter. Remove TizenTube from the child's TV.

## Limits

- Run on one TV (a 2025 Samsung, Tizen 9); other models are untested. A TV whose firmware has no `cobalt-app-test` slot would fail to open the app.
- On Tizen 6+ casting is handled by Samsung's Cobalt engine (`--dial_name=GuardianTube`), not by the
  DIAL server above; which app a phone then opens is untested. Samsung's YouTube app stays unfiltered.
- The proxy still listens on every network interface (as upstream), but the package patches it to drop any client that
  is not the TV itself (loopback). That refusal is not yet proven on a TV. The script is added at the end of the
  page, after YouTube's own inline data.
- The non-Cobalt and debugger routes are upstream's fallbacks; the debugger one is untested.

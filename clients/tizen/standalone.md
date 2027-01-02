# GuardianTube as a standalone Tizen app

`tools/build-standalone` builds `standalone/` (TizenTube Standalone, <https://github.com/reisxd/TizenTube>, GPL-3.0) with our script inside
into `dist/GuardianTube.wgt`, **unsigned**, starts its service once and checks what must hold in every package.

`tools/build-standalone --old` makes `dist/GuardianTube-Old-Experimental.wgt`, for TVs without Cobalt (Tizen 3 to 5.5, 2017 to 2020).
**Experimental: no TV has run it.** See "The package for older TVs" below.

## Install

1. Run `tools/build-standalone` (family settings in `family.json` are built in).
2. Install the `.wgt` with Apps2Samsung, with a certificate your TV accepts for sideloading (Apps2Samsung signs the package with it; choose "Force Samsung Certificate"). The script leaves the package unsigned on purpose.
3. Restart the TV (the service starts at boot), open **GuardianTube** and sign in again.
4. Press Up Up Down Down Left Right Left Right and choose the parent PIN. Block or approve from that panel.

## What differs from upstream

- Injects the bundle packaged in the app, served as `/yt-guardian/userScript.js`. No CDN.
- App id `GuardnTube.GuardianTube`, name "GuardianTube", package version = `VERSION` (written by `tools/build-standalone`).
- Phone casting through the app's own DIAL server relaunches this app.
- Cobalt slot `com.samsung.tv.cobalt-app-test` ([PR 770](https://github.com/reisxd/TizenTube/pull/770),
  [issue 753](https://github.com/reisxd/TizenTube/issues/753); open upstream, not merged).
- The launcher icon (`icon.png`, 512 px) is GuardianTube's own (`clients/tizen/assets/`, made by `tools/make-art`). TizenTube's 16:9 picture is taken out.
- The script goes first in the page's body, before YouTube's own code, and a check after it stops and covers YouTube if it is not running.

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

- Run on one TV (a 2023 Samsung, Tizen 9); other models are untested. A TV whose firmware has no `cobalt-app-test` slot would fail to open the app.
- On Tizen 6+ casting is handled by Samsung's Cobalt engine (`--dial_name=GuardianTube`), not by the
  DIAL server above; which app a phone then opens is untested. Samsung's YouTube app stays unfiltered.
- The proxy listens on every network interface (as upstream) and drops any client that is not the TV itself (`guardian.js`). That refusal is not yet proven on a TV.
- TizenTube 2.1.2 starts Cobalt over the TV's Wi-Fi address (`standalone/wifi-launcher.js`). Not in our package: it needs the right to close other apps and waits
  for the service before the app opens. Worth a look if a TV shows "A network error has occurred" with the address `127.0.0.2`.
- The TV may open the app again when it is switched on ("Autorun Last App", TizenTube 2.1.2). Not tested here: the filter depends on the TV starting Cobalt with the same settings
  as from the launcher. Check on a TV that a blocked channel stays blocked and the PIN is asked after such a start.
- YouTube's page asks for Home before any script of ours can run. If that answer comes back first, `clients/tizen/hook.js` throws it away.
- The non-Cobalt and debugger routes are upstream's fallbacks; the debugger one is untested.

## The package for older TVs

- It always uses the web route (`http://localhost:8099/tv`). The debugger route would add the script after YouTube has started.
- TizenTube's script dropped the body of YouTube's requests in browsers before Chromium 105, so no video played ([issue 666](https://github.com/reisxd/TizenTube/issues/666)). Patched.
- The launcher page keeps asking for up to a minute while the service starts ([issue 731](https://github.com/reisxd/TizenTube/issues/731)).
- Tried only in Chromium 47, 63 and 69 on a computer, signed out. Reported by TizenTube users on real older TVs and not checked here: videos freezing after
  the Home button, and black pictures when signed in.

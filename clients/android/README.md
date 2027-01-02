# GuardianTube for Android TV and Google TV: experimental

**Status: released as experimental from 1.4.0. No real TV has run it.** It has only been run in Google's Android TV emulators,
signed out. Do not rely on it to protect a child yet. It is for TVs, TV sticks and boxes with a remote: phones and tablets are not supported.

**Testers are very welcome:** [tell us how it went](https://github.com/neil-bh/guardiantube/issues/new?template=device_support.yml), good or bad, or ask in [Discussions](https://github.com/neil-bh/guardiantube/discussions).

## What it is

[TizenTube Cobalt](https://github.com/reisxd/TizenTubeCobalt) 2.0.3 (YouTube's TV app shell, built by the TizenTube
project), changed by `tools/build-android` so that it runs GuardianTube's filter from inside the package:

- **The script is in the package** (`assets/guardiantube/script.js`), the same `dist/userScript.js` the Samsung build makes.
  Upstream downloads its script from the internet at every start; that address is taken out of the program.
- **The filter runs before any script of YouTube's page.** Upstream starts its script when the page has loaded, too late to
  filter the first Home. `boot.js` takes the place of a small script the program already runs first on every page.
- **No filter, no YouTube.** The app's own screen (`Guard.java`) covers the page and takes every key until `boot.js` has seen
  `window.guardianTube.settings`. Otherwise the page is emptied and a message says that GuardianTube could not start.
- **It cannot turn itself into something else:** TizenTube's updater is off, the function that installs an app from an address
  does nothing, and the permission to install apps is removed. There is no update mechanism: a new version is installed by hand.
- **Casting from a phone is off:** upstream's server for it answers anyone on the home network.
- GuardianTube's own addresses (the shared list) are reached through the app, for those addresses only.
- Own package name `uk.onedev.guardiantube`, name, icon and banner; not debuggable; app backup off.

To open the settings: Up, Up, Down, Down, Left, Right, Left, Right on the remote.

## Build

Needs Node, Java 17 or newer, Python 3 with Pillow, `zip`, `unzip`, `curl` and an Android SDK with build-tools and a platform.

    ANDROID_HOME=/path/to/sdk GT_KEYSTORE=/path/to/key.p12 GT_KEYSTORE_PASS_FILE=/path/to/password-file tools/build-android

This makes `dist/GuardianTube-AndroidTV-Experimental.apk` (32-bit, what most TV sticks and TVs run) and
`dist/GuardianTube-AndroidTV-64bit-Experimental.apk`. Without a key the files are unsigned. The same inputs, tools and key give
the same files, byte for byte. Downloads are pinned by SHA-256 and every change
to upstream is counted: anything unexpected stops the build. A family file (`family.json`) is never packed.

Android only updates an app signed with the same key. Changing the key means removing the app, and its settings with it, so
releases always use the project's own release key, which is not in the repository. An app you build yourself cannot update a released one.

## Test

`tools/build-android arm --test` makes a build that `tools/android-run` can look inside, in an emulator only. Never hand that
one out. `--break=syntax`, `throw` or `missing` makes one with a broken script, which must show the message and not YouTube.
`tests/android.test.js` checks the scripts without an SDK.

Seen working in emulators (Android 14 with the 32-bit build, Android 16 with the 64-bit one): install and start, a video
playing, a blocked channel refused at playback. On Android 16 also: a blocked word's results hidden, the PIN pad and settings
menu, the shared list downloaded, links from other apps filtered. On Android 14 also: the message for each broken script. On Android 16: the message for a script that crashes, and Back closing the app from it.

**Not tested:** any real TV, stick or remote; signing in, supervised accounts and profiles; copy-protected (DRM) videos, which
the emulators cannot play (unmodified TizenTube Cobalt cannot either there); 4K, HDR and surround sound; voice search; old Android versions.

## Limits

- A child who can reach the TV's settings can clear the app's data, remove it or open the TV's own YouTube app. Lock those
  with the TV's own restrictions.
- Upstream lets the page contact a few TizenTube-related servers; two of the five are taken out, the others remain.
- Only the main page is filtered, not a player inside a frame. YouTube's TV page is not known to use one.
- If YouTube ever sends the whole page to another site, the screen goes blank without a message. Nothing is shown; open the app again.
- YouTube, TizenTube or a new upstream version can change and break this.

Licences: `NOTICE.txt`, packed with the app. Not connected with YouTube or Google.

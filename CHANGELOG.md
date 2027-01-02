# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/). Versions follow `VERSION`.

## [Unreleased]

## [1.7.2] - 2027-01-02

### Changed
- "Untested" is now "Experimental" in the app and in the file names, for the versions nobody has tried on a real TV yet: `GuardianTube-Old-Experimental.wgt`, `GuardianTube-AndroidTV-Experimental.apk` and `GuardianTube-AndroidTV-64bit-Experimental.apk`. They install over the earlier ones. The main file, `GuardianTube.wgt`, keeps its name.
- Website and README pictures: a calmer, neutral look with teal kept for buttons, links and the logo; photographs and coloured icons (Phosphor Icons,
  MIT) in place of the line drawings; the Samsung and Android logos, credited in the footer.
- Website and README wording: "Experimental" in place of "Untested" for the versions nobody has tried on a real TV yet, and "device" where the text is not
  about a TV only.
- A new social preview picture, in the same look.

## [1.7.1] - 2027-01-02

### Added
- **Parents' profiles**, in **Content filters** on a parent's profile. **Same as Default** is how it was and stays the start. **Nothing blocked** switches off all blocking and shows Shorts on parents' profiles only. Such a profile always asks for the PIN when it is opened, when the app starts and after the TV was off; until the PIN it has the Default's rules. Blocking a channel or word from it still works, for children and guests. This setting is not part of a backup.

### Changed
- **The PIN is asked less often.** The PIN that opens a parent's profile opens the settings too. After the PIN for blocking one channel or word, more blocks need none for the "Stay unlocked for" time; unblocking still asks. That time now starts again with each choice in the menus, so they do not lock while in use (an hour after the PIN at the latest). On a parent's profile, a pause, the backup code and "Nothing blocked" do not ask again within five minutes of a PIN, unless another profile was used since.
- The message at the start says that rules are loaded, such as "Default rules loaded" or "Sam's rules loaded".

## [1.6.9] - 2027-01-01

### Security
- Samsung: the packages inside the app's own service are updated to versions with the known security problems fixed (node-forge, ws, express, proxy-addr, body-parser, qs and others). No way to misuse the old ones in GuardianTube is known. One notice stays open, for uuid, which has no update there; GuardianTube does not use the part it is about.

### Changed
- The website's install page, the README and the guide to TVs start with the kind of TV you have, and give Samsung and Android TV their own steps.

## [1.6.8] - 2027-01-01

GuardianTube is now a real fork of [TizenTube](https://github.com/reisxd/TizenTube), with its history, so its fixes and new features come in by a merge. Thank you, reisxd and contributors. Versions 1.6.0 to 1.6.7 were trials and not released. Releases up to 1.5.0 are in the [archived repository](https://github.com/neil-bh/guardiantube-archive/releases).

### Added
- **First-time set-up** on a new TV: a parent signs in, chooses the PIN and adds a child, in three steps that stay in view.
- Samsung: for a child who has an account, the set-up points to YouTube's own **Sign in with your remote** and names the child's email address.

### Changed
- Samsung: built on TizenTube 2.1.2 (its script: 1.15.3). New from it: the volume and mute keys no longer wake a screen that was turned off, the TV can open the app again by itself with its own "Autorun Last App" setting (not yet tested with GuardianTube: check after the TV has been off that blocks and the PIN still work), touch works on TVs with a touch screen, and translations are newer. Its new way to start over the TV's Wi-Fi address is left out.
- **About GuardianTube** opens on the version and says whether it is the latest. Select it to look for a new version. The main menu says so too when there is one. It also names and thanks TizenTube.
- **Share usage anonymously** moved from GuardianSupportBlock Settings to About GuardianTube. The switch for updates is called **Check for updates automatically**.
- Web addresses are shown with https://.

### Fixed
- TizenTube's own settings could be opened without the PIN, and Shorts switched on there. They now wait for the PIN, and there is one Shorts switch for each profile.
- A change of the Shorts switch could wait until the next start when a TizenTube setting was changed right after it.
- After more than five minutes away, unlocked settings are locked again also on a TV that does not tell the app it was away.
- Samsung: voice search on TVs where it failed (TizenTube's fix). The app's proxy opens only youtube.com and www.youtube.com; every other address passes through unread.
- The Delete key of the PIN's number pad was empty on some TVs: it now says Del.

## [1.5.0]

### Added
- **PIN to open a parent profile**, under PIN security. Off until you turn it on. When it is on, the PIN is asked before a parent's profile, or watching as a guest, opens. A child's profile opens without it.

### Changed
- The PIN's number pad: all keys are the same size, Delete shows the usual arrow and Clear is a C.

### Fixed
- With Shorts switched off, Shorts could still be opened from YouTube's side menu. The entry is now taken out.
- After Back was pressed quickly on the PIN pad, an empty panel could stay on the screen. It now closes by itself.
- Android TV (**Untested**): if YouTube's page for signing in with the remote opens, the app now goes back instead of stopping there.

## [1.4.2]

### Fixed
- Samsung: the app icon was not sharp. It is now drawn for the size the TV shows it at, with bolder shapes and the name GuardianTube under the shield.

### Unchanged
- Everything inside the app works as in 1.4.1.

## [1.4.1]

### Fixed
- Samsung: the logo beside "GuardianTube Settings" was blurred. Its picture is now larger and in full colour.
- Samsung: the app icon is now only the shield, in the middle, so it still fits when the TV cuts icons down to a square. The name was cut off at the sides.

### Unchanged
- Blocking, the PIN and the settings work as in 1.4.0. The Android TV versions, still **Untested**, also get the sharper Settings logo.

## [1.4.0]

### Added
- **Untested:** a version for Android TV and Google TV (Android 7 and up), `GuardianTube-AndroidTV-Untested.apk`, and `GuardianTube-AndroidTV-64bit-Untested.apk` for TVs that refuse the first. It has only run in Google's TV simulators, signed out; no real TV has run it, and testers are welcome. It is for TVs, TV sticks and boxes with a remote, not phones or tablets.

### Unchanged
- The two Samsung versions work as in 1.3.2.

## [1.3.2]

### Changed
- A new logo: a teal shield holding a red TV screen and a white padlock. It is on the TV's app icon, the Settings entry, the website and the GitHub pictures.

### The website
- The install page shows how to tell which Samsung TV you have, and so which file to install. The full guide is in [docs/WHICH-TV.md](docs/WHICH-TV.md).

## [1.3.1]

### Fixed
- The Home screen could be shown unfiltered when the app was slow to start: YouTube's page asks for Home before the filter is running, and an answer that came back
  first was used as it was. That answer is now thrown away and Home is asked for again, through the filter. Blocked videos were still refused when opened.
- The filter now starts before YouTube's own code. If it cannot start, YouTube is stopped and a message says so.

### Added
- **Untested:** a separate package for older Samsung TVs, 2017 to 2020 (Tizen 3 to 5.5), `GuardianTube-Old-Untested.wgt`. No TV has run it yet; testers are welcome.

### The website
- The install page says which file is for which TV, and how to report a test on an older one.
- Sponsor page: Buy Me a Coffee's own button in the site's colours, and the buttons in one row on wide screens.

## [1.3.0]

### Changed
- The PIN is entered on an on-screen number pad, so it works with any remote. Number buttons still work where a remote has them.
- A PIN is 4 digits, and the fourth one finishes it. A PIN from an older version that is not 4 digits no longer works.

### The website
- "Buy me a coffee" is the first button on the Sponsor page, with GitHub Sponsors second.

## [1.2.0]

### The app
- Shorter main menu: GuardianSupportBlock Settings, Content filters, PIN security (was PIN and startup), Backup and restore, Support GuardianTube, About GuardianTube. "Lock now"
  moved to PIN security and "Pause all blocks" to Content filters; while a pause runs, "End the pause now" is at the top of the main menu.
- "Share my blocks" is now "Suggest my blocks for review". "Send anonymous counts" and "Share feature counts" are one switch, "Share usage anonymously".
  A TV that was already counted sends no feature counts until a parent switches it off and on again.
- A PIN is 4 presses. A longer PIN still works once, then the app asks for a new one.
- New backup codes leave out characters that look alike (such as 0 and O, 1 and I, 5 and S). Older codes still work.
- After a new install, two optional steps in place of the seven-step list.
- "Check for GT updates" and "Show GT Welcome Message" are on the About screen.
- Support and About screens: shorter, with "(latest version)" or "(new version available)" after the version.

### The website
- "Buy me a coffee" and "Star it on GitHub" on the Sponsor page; the Support screen on the TV mentions both. The guide, FAQ and privacy page match the new menus.

## [1.1.1]

### Changed
- New "About GuardianTube" screen in GuardianTube Settings: what the app is, the version, and that it is counted anonymously.
- The one-time start-up message about counting is gone. The first count still waits a day after the app is first open on a parent's profile.

## [1.1.0]

### The app
- Anonymous counts: at most once a day the TV tells GuardianSupportBlock that it is in use, with the app version and the TV software version. No ID is
  sent. The app tells a parent once and starts the next day; the "Send anonymous counts" switch stops it.
- "Share feature counts" (off unless a parent turns it on): once a month, which features are on and a rough number of blocks.

### The website
- The privacy page, the user guide and the FAQ explain the counts.

## [1.0.3]

### The app
- Update notice: the app asks this website for the newest version number (`/version.json`, at most every 12 hours, an hour after a failed try; nothing about the TV or family is sent) and tells a parent in the welcome banner and on the Support screen when a newer version is out. It never installs anything. Switch it off in Settings, "Check for GT updates".

## [1.0.2]

### The app
- The backup code screen now says the code cannot be recovered if it is lost.

## [1.0.1]

### The app
- Internal names now say guardiantube / GuardianTube (code identifiers, popup ids, tool paths). Saved settings, PINs and block lists are untouched: the stored keys keep their names, so this installs over 1.0.0.

## [1.0.0]

First public release. The app, the website and the community block list service (GuardianSupportBlock) are open source under their licences.

## [0.22.9]

### The app
- The profile PIN row reads "PIN to relax a profile", short enough to fit on one line.
- The website and service addresses are shorter: guardiantube.onedev-uk.workers.dev and guardiansupportblock.onedev-uk.workers.dev.

## [0.22.8]

### The app
- The app tile on the TV is full-width 16:9 artwork, and the square icon is a shield with a play mark.
- The Support screen lists its text first and the QR code last, so the QR is no longer covered.
- The GuardianSupportBlock menu is "GuardianSupportBlock Settings", with "Enable GuardianSupportBlock" as its first item.
- The Social Media Links screen shows placeholder addresses for X, Facebook and Reddit.
- "Looser profile" reads "PIN to relax a profile" on the TV row (short enough for one line); the longer explanation is in the row's second line.

## [0.22.7] - first release

GuardianTube is a parental filter for YouTube on Samsung Tizen TVs, with its own website.

### The app
- Hides blocked channels, videos and Shorts on YouTube's TV pages, and refuses to play a blocked video. A tile the
  filter cannot judge is removed.
- A PIN-protected parent panel on the TV: 4 to 8 presses, stored as a salted hash, with a growing lock-out (after five wrong tries: 1, 5, 15, then 60
  minutes). "Lock now", "Unlocked until HH:MM", timed "Pause all blocks" (15 minutes to 2 hours), a "Filter errors"
  count and a "Finish setting up" guide.
- Profiles: a built-in Default profile, child profiles with their own blocks and rules, age presets (Under 9, 9 to
  12, 13 and over), and Family Link awareness for Shorts. An optional PIN guard on switching to a less strict profile
  (off by default).
- Blocked words per profile with an on-screen QWERTY keyboard; matching sees through accents, look-alike letters,
  digit swaps and split letters. Starter words for child profiles.
- Opt-in sharing of blocks (channel or video ID and a category only) and a shared block list from
  GuardianSupportBlock (on by default, and a parent can switch it off), checked by SHA-256, held for 24 hours if it shrinks sharply, with the last good list kept.
- Encrypted backup and restore of the block list with a restore code that is never sent. The backup holds blocked channels and videos, blocked words, allowed items and filter settings; never the PIN or the install ID.
- A Support screen with a real QR code and the address of the website's Sponsor page (made at build time from `site/src/config.js`, so the TV asks the network for nothing), and a line that sponsoring is optional and never changes what a child can watch. The Social Media Links screen is a placeholder until there are accounts.
- Branded like the website: the teal shield-and-check icon (Settings entry and launcher icons) and teal highlights on the app's own screens, from one set of colours in `clients/tizen/brand.js`. YouTube's and TizenTube's own menus keep their look.
- Built on a pinned, checksummed, unmodified TizenTube; packaged as a standalone `.wgt` with `tools/build-standalone`.

### The website
- A static site in `site/` (home, how it works, for parents, a three-step set-up page, a user guide, FAQ, privacy,
  sponsor, for developers, an optional Status link in the footer), built by `tools/build-site`. The TV pictures are built by `tools/build-shots`. Names, contact
  and links are in `site/src/config.js`.

### The repository
- `core/` (shared ES5 filter), `clients/tizen/`, placeholders for planned Android, Fire TV and Roku clients,
  `data/` (offline list format), `tools/`, `tests/`, `docs/` (architecture, development, testing, security, threat
  model, roadmap), CI workflow, SPDX lines on every source file, and the gate `tools/check`.

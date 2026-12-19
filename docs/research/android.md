# The same channel lists on Android

Researched 14 Dec 2026, for a young child on a Google supervised account. From documentation and, for SkyTube, source reading. Nothing was installed or tested.

## Options

| Option | Can enforce | Cannot | Licence |
|---|---|---|---|
| **YouTube Kids, "Approve content yourself"** | Only hand-picked videos, channels and collections; no search | Import a list | Proprietary |
| Official YouTube, supervised account | Content level; channels the parent blocks | Import; approved-only mode was not found | Proprietary |
| SkyTube | Channel allow list **or** block list; PIN | Google's supervision; links opened directly (see below) | GPL-3.0 |
| PipePipe | Hide channels and keywords, Shorts | Allow list (none advertised); Google's supervision | GPL-3.0 |
| Firefox for Android + BlockTube | Block by channel ID, password on settings | Allow list; anything outside Firefox | GPL-3.0 |
| Chrome for Android | Family Link site rules | Run extensions | Proprietary |

## Notes

**YouTube Kids.** [Approved content only](https://support.google.com/youtubekids/answer/6172308?co=GENIE.Platform%3DAndroid) is set up inside the YouTube Kids app with the parent password. A parent can also [share channels from YouTube or block them](https://support.google.com/youtubekids/answer/7178746?co=GENIE.Platform%3DAndroid). Every entry is added by hand; no file import is documented. Some content cannot be shared, including Shorts and age-restricted videos.

**Official YouTube.** A linked parent can [block channels one at a time](https://support.google.com/youtubekids/answer/13887963); the block also applies to YouTube Kids on the same account. Re-uploads on other channels are not covered.

**SkyTube** ([repository](https://github.com/SkyTubeTeam/SkyTube), maintained, release 3.006 in December). Has [both list types](https://github.com/SkyTubeTeam/SkyTube#features) and a PIN ([3.000 release notes](https://github.com/SkyTubeTeam/SkyTube/releases/tag/v3.000)). In the current source the blocker is applied where video lists are built; I found no check at playback, so a shared or external link would likely play (E1). It has backup and restore; I found no plain channel-ID import (not checked exhaustively), so using our list means a code change and keeping a fork. It works without a Google account, so the child's content level does not apply.

**PipePipe** ([repository](https://github.com/InfinityLoop1308/PipePipe)): same weakness, block list only.

**BlockTube** ([repository](https://github.com/amitbl/blocktube), [add-on](https://addons.mozilla.org/en-GB/firefox/addon/blocktube/)): runs on `m.youtube.com` in Firefox for Android and takes channel IDs, so our per-category ID lists could be pasted in. Allow-list mode is listed as future work. It does nothing in the YouTube app. [Family Link's web filters](https://support.google.com/families/answer/7087030) cover Chrome and some apps, so do not expect them to apply in Firefox. Whether a child can remove the add-on was not checked.

**Chrome.** The [phone instructions](https://support.google.com/chrome_webstore/answer/2664769?co=GENIE.Platform%3DAndroid) only send an extension to a computer.

## What holds any of this in place

Family Link can [block apps and require approval for new ones](https://support.google.com/families/answer/7103028). Without that, a child simply opens another app or browser. Check on the actual device that the preinstalled YouTube app and browser can be blocked.

## Recommendation

Use **YouTube Kids in "Approve content yourself"**, and in Family Link block the YouTube app and other browsers, block youtube.com in Chrome, and require approval for new apps.

For a young child an approved-only list is safer than any block list, and this one is enforced by Google with nothing to build or repair when YouTube changes. The cost: the lists are entered by hand and do not sync from this project. If useful, the project could generate a readable page of channel names and links to work from.

Revisit only if hand entry proves unworkable or the child outgrows YouTube Kids. The next candidate would then be a SkyTube fork with list import, a playback check and a locked allow list: real ongoing work, and it gives up Google's content level.

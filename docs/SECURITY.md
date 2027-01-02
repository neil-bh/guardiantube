# Security notes (technical)

To report a vulnerability, see [SECURITY.md](../SECURITY.md). This page says what the design protects against and
how.

**What this protects against:** a young child meeting unsuitable channels while browsing or playing on the TV.
**What it does not:** someone who can leave the app (Samsung's own YouTube, another input), remove it, clear its
storage, or use a different device. It is a strong speed bump, not a lock. Keep Google's supervised account and
Family Link on.

## TV app

| Point | Handling |
|---|---|
| Family PIN and lists | Best: choose the PIN on the TV; it then stays in the app's own storage. A PIN or lists in `family.json` (ignored by git) are built into the app, and the app's proxy serves that file to the home network: do not share your build. |
| First use | Until a PIN is chosen, whoever opens the settings from a parent's profile chooses it. Set it straight after installing. TizenTube's own settings wait for the same PIN; until one is chosen, any parent's profile opens them. |
| A parent's profile with nothing blocked | Off until a parent chooses it under **Parents' profiles**. It needs a PIN, and the PIN to open a parent's profile then cannot be switched off. The Default's rules apply until the PIN is given for that account, and again once the profile changes, the app closes or the TV was turned off. YouTube calls every ordinary Google account a parent's, a teenager's own included: the PIN is what tells them apart. |
| Wrong PIN | The PIN can only be chosen from a parent profile. Five wrong tries start a lock; each further lock is longer (waits of 1, 5, 15, then 60 minutes, and 60 from then on) until the right PIN is given. The lock and the wrong-try count are kept in the app's persistent storage (`yt-guardian-locked-until`, `yt-guardian-wrong-pins`), so closing and reopening the app does **not** clear them; clearing the app's storage does. |
| Downloaded list | HTTPS only, SHA-256 (own code: the TV may lack `crypto.subtle`) against the manifest, IDs and fields filtered. The checksum comes from the same server, so it guards against damage, not against a taken-over service; signing is a later step (see [ROADMAP](ROADMAP.md)). A list with a `schema` other than 1 is ignored and the last good list stays. |
| What leaves the TV | The list check and the version check (no ID in either), and an anonymous count at most once a day, starting the day after the app is first open on a parent's profile and until a parent switches it off (the About screen says so): app version, TV software version, and whether it is the first count ever, this week or this month; no ID. Once a month the same switch also sends which features are on (yes/no) and a rough number of blocks; a TV that started before 1.2.0 sends that only after a parent switches it off and on. If a parent switches sharing on, channel or video IDs and a category (never names, titles, words, profiles or watch history) go to the service under a random install ID (the service stores only a one-way SHA-256 hash of it). For a word-hidden video, only the 11-character video ID is sent, never the word. Backup is separate and off by default; the service stores only ciphertext. |
| Backup | Holds the blocks and settings, including blocked words and each profile's allowed channels and videos; never the PIN, the install ID or the restore code. Encrypted on the TV with a key derived from a restore code that is never sent. See `docs/API.md#backup-format` in the GuardianSupportBlock repository. |
| Channel names on screen | Written as text, never as HTML. |
| Third-party code | TizenTube is built from this repository's own source; a new version comes in only by a reviewed merge (`tools/upstream`), its libraries fixed by lock files. It makes its own requests (SponsorBlock, DeArrow, update checks); see its documentation. |
| Google account | On a TV the sign-in is YouTube's own, with its code or with the remote on a page of Google's; the set-up only adds a line that may name the child's email address (kept in memory, sent nowhere). The app never sees a password. No parental-control APIs touched. |

Terms of service: unofficial clients and altering player responses are outside YouTube's terms of service. You
use this at your own risk.

**A wiped TV.** If the app's storage is cleared, the PIN and block list both go, and whoever opens the panel next
chooses the PIN. Building with a `pin` in `family.json` closes this.

**Matching by name.** A blocked name also hides other channels that use the same name, and a blocked channel that
renames itself shows again in lists (playback stays refused once its ID has been learned).

## Service

Summarised here; the fuller threat model, with what is closed, reduced or open, is [THREAT-MODEL.md](THREAT-MODEL.md).

- Nothing is listed until a person approves it (`AUTO_PUBLISH` stays off). Per-install, per-network and per-allocation
  (IPv6 /48, IPv4 /24) rate limits and a daily whole-service write budget bound abuse; installs and networks are stored
  only as salted hashes. Reviewers have daily caps, need evidence to list a channel and give a reason code for every
  decline or un-listing. What is closed, reduced or open is in [THREAT-MODEL.md](THREAT-MODEL.md).
- Reviewers and the owner sign in with GitHub (OAuth, scope `read:user`; accounts are keyed by GitHub's numeric id, and reviewers have no passwords). The owner's break-glass password, hashed with PBKDF2-SHA-256, works only while GitHub sign-in is not set up or `ALLOW_PASSWORD_FALLBACK=1`. Sessions are random, stored only as SHA-256, last
  12 hours, and travel in a `Secure; HttpOnly; SameSite=Strict` cookie. Anything that changes data from a page must
  also send the header `X-GSB: 1`. Sign-in attempts are rate limited per network and per name, and answers do not
  reveal whether a name exists.
- Pages load nothing from other origins and send a strict Content-Security-Policy.
- Every reviewer decision is recorded with who and when; an owner can revert a reviewer's work (see
  `docs/OPERATIONS.md` in the GuardianSupportBlock repository).
- Secrets (`ADMIN_TOKEN`, `SALT`, `ADMIN_PASSWORD_HASH` (break-glass), `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `YOUTUBE_API_KEY`) live only in the Worker's secret store
  and in mode-600 files on the operator's machine; never in git. Rotating them: see `docs/OPERATIONS.md` in the GuardianSupportBlock repository.

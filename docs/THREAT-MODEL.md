# Threat model

Last reviewed 18 Dec 2026. Sources: three review rounds (finding codes such as D, H, M, L and N, kept by the project
owner, not published) and the code. Evidence levels: E1 read, E2 a local test, E4 seen live, E5 a person used it.
**Nothing in this file has been proven on a real TV unless it says E5.**

## What is protected, and from whom

| Asset | Who might attack it |
|---|---|
| A parent's settings on one TV (PIN, blocks, words, profiles) | The child at the TV; a visitor; someone on the home Wi-Fi |
| The shared list every TV downloads | A stranger on the internet; a brigade of installs; a careless, rogue or hijacked reviewer; someone with the owner's password, token or Cloudflare token; a compromised deploy tool |
| The service staying up on free tiers (100,000 requests and 100,000 D1 row writes a day) | A stranger with a script |
| What the service knows about a household (install hash, network hash, reported IDs, backups) | Whoever holds a copy of the database; the operator |
| Reviewer and owner accounts | Password guessers; cross-site pages; a stolen database copy |
| The build a parent installs | A changed upstream (TizenTube), a changed package |

GuardianTube is a **speed bump, not a lock**. It runs inside the YouTube TV page and cannot stop a child who opens
the TV's own YouTube app, the TV browser, casting, or who removes the app. The parent closes those with the TV's
own app lock and a supervised Google account; the GuardianTube site's user guide (`/guide`) lists each route and what to do.

## Threats, controls and what is still open

Status: **closed** = fixed and tested (E2); **reduced** = harder, not gone; **open** = accepted or waiting.

### On the TV

| # | Threat | Control now | Status |
|---|---|---|---|
| T1 | Child guesses the PIN | A new PIN is exactly 4 digits, with at least 3 different ones, and not a run like 1234 or 2580 (`GT.pinProblem`). It is entered on an on-screen number pad in the usual phone layout, so someone watching the screen or the remote's moves can learn it. Five tries, then a lock-out that grows (1, 5, 15, 60 min); "Wrong PIN. N tries left"; PIN kept as a salted hash. After the next right PIN the parent is told "N wrong PIN tries since you last unlocked" | reduced (M8, A9). A clock set FORWARD skips a lock-out wait. The stored hash uses 4,000 rounds (`GT.PIN_ROUNDS`), so a stolen copy of a short PIN's hash falls in seconds |
| T2 | Child changes the TV clock to keep a pause or unlock alive | Highest time seen is remembered; pause, unlock and grant end when the clock goes back | closed E2 (M8) |
| T3 | A PIN typed for one quick block leaves every menu open | Only a PIN at the settings door starts the unlock window; a hold-OK PIN is a single-use grant; "Unlocked until HH:MM" is shown | closed E2 (A1) |
| T4 | "Pause all blocks" pressed by anyone, invisible | Needs the PIN; lengths 15 minutes, 30 minutes, 1 hour or 2 hours; shows "Paused until HH:MM" (Content filters) and "End the pause now" at the top of the main menu; the start toast says so; a pause ends when the profile changes | closed E2 (A2) |
| T5 | Child clears the app's stored data (TV settings) | Cannot be prevented. A wiped install starts on strict **blocklist** rules (all five categories and the starter words) and tells the parent ("New or reset install"; the "Finish setting up" guide), with restore from backup. It is not approved-only, so a channel blocked only by the parent shows again until the backup is restored. A PIN can only be chosen from a parent profile ("Switch to a parent's YouTube profile ... to choose the PIN") | reduced (H2). Whoever opens a parent profile on a wiped install can still set the new PIN |
| T6 | Child picks a less strict profile at Who's watching | Profiles are YouTube's, so a pick cannot be prevented. **"PIN to relax a profile"** (switching to a less strict profile) (off by default because it has not run on a real TV; a parent turns it on under PIN security; when on it only ever adds the earlier profile's protections and also asks at app start): the rules of the profile used before stay in force, the menus are locked and a label says so until the PIN is entered at GuardianTube Settings. The start toast names whose rules apply; Default is the strictest until changed. **"PIN to open a parent's profile"** (off by default on a TV, on by default in the phone and tablet version; a parent can change either) puts the PIN before any profile that is not a supervised child's, guests included | reduced (A7, round 2). **Unproven on a TV (E1 and E2 only; no E4 or E5)** |
| T7 | A YouTube response shape the filter does not know | Player responses judged at any depth (at depth 120 or more the walk counts a fault); every titled tile kind checked; a tile kind never seen before that carries a video is judged by what can be read from it, and one with only a picture (no title, channel or channel ID) is removed; a tile that errors is removed; a failed walk drops tiles but keeps navigation; if the stored settings cannot be used the strictest rules apply and a response is still filtered; the parent sees "Filter errors" | reduced (H3, M9, L7, N2). New shapes will appear: an unknown kind with no video ID is not looked at |
| T8 | Words written to dodge the word filter | Folding of accents, look-alikes, zero-width characters, digit swaps, split letters, simple plurals | reduced (M6). Compounds, doubled letters and description-only words pass |
| T9 | Tile with no channel ID escapes an ID block | Every ID in a tile is judged (the walk reads at most 3,000 nodes and 16 levels of one tile); playback is refused once the ID is learned; a thumbnail-only tile of an unknown kind is removed | reduced (M7). A tile with no ID, named only by a channel the shared list blocks, may still show; the thumbnail may still show |
| T10 | Someone on the home Wi-Fi reads the bundle (and a built-in PIN) through the TV's proxy port 8111, or uses it as an open proxy | The packaged proxy (`standalone/service/utils/guardian.js`, `own`) refuses clients that are not loopback **or one of the TV's own addresses**, and by design lets a connection through when the peer address is missing; `pinHash` is accepted in `family.json`; the build warns on a plain `pin` | reduced, **unproven on a TV** (D1). Any app on the TV itself can still reach the bundle and the proxy |
| T11 | Restore of a backup loosens the rules silently | Restore needs a parent profile and an unlocked menu | **open** (D7): a restore still merges and applies without saying what it loosened |
| T12 | Restore code and settings readable by any script on the page | Third-party code only from this repository's source; "Show my backup code" asks for the PIN, unless it was given in the last five minutes | open, low (D8) |
| T13 | A changed or emptied shared list | The list can only block, never allow; a new list with fewer than half the entries of the highest count held in the last 7 days is held 24 hours (so halving it in many steps does not get round it); a broken or huge list keeps the cached one | reduced (M5, L8, N1). A slow, steady shrink by less than half a week is not held |

### The shared list and its reviewers

| # | Threat | Control now | Status |
|---|---|---|---|
| S1 | Strangers publish an entry | Nothing is listed without a reviewer (`AUTO_PUBLISH=0`) | closed (defended E2) |
| S2 | Brigade buries the queue or fakes consensus | Per-install and per-network limits; never-seen subjects capped at 30 per network, 90 per IPv6 /48 or IPv4 /24 and 2,000 for the service a day; whole-service counters are taken only after the caller's own pass (one address cannot use up everyone's allowance in a burst); households are counted on the coarser network hash (an IPv6 /48) where a report has one; 2+ households sorted first | reduced (M3, B13, R2-1, R2-5). Many separate allocations can still fill 2,000 a day |
| S3 | A reviewer forges history with "restore" | Undo works only from the before-state the server stored; a client-supplied label is refused | closed E2 (B5, M5) |
| S4 | A rogue or hijacked reviewer mass-edits the list | Per reviewer: 120 decisions an hour; 40 un-listings a day (**moving an entry to another category counts as one**); 200 listings a day, 25 while the account is under 14 days old, and 20 of the listings may be of entries nobody reported. Listing a whole channel needs evidence videos reported for it (3 ticked videos, or a note of 30+ characters that says why in words); an account under 14 days old cannot list a channel that nobody else has reported (`needs_owner`); reports from the reviewer's own network, word reports included, are left out of "reported" and of the evidence offered; every decision names its actor and a reason code; a page must send `expect` (the decision it was shown) or the change is refused; `tools/pool-admin revert --actor --since`; suspension ends sessions; the owner sees "alerts" when a reviewer hits a limit | reduced (B4, R2-6). No second-person confirmation yet (B3): it waits for three or more reviewers |
| S5 | Decisions with no reason or evidence | Reason code required to decline or un-list; evidence and note stored in the audit row | closed E2 (B2), once the reviewer page sends them |
| S6 | Unfair disputes | The lister cannot settle their own entry; reason required (dismissals use `meets_category`, `channel_pattern` or `other`); **up to 3 open disputes per entry** (so made-up ones cannot shut out the real owner); 30 days before the same entry can be disputed again after a dismissal; after an upheld dispute only the owner may list the entry again for 90 days, and the person who objected can see `relisted`; reference code and status lookup without contact details | reduced (R2 low). Still switched off (owner). A dismissal still pauses new disputes for 30 days |
| S7 | Stolen owner password or admin token | The owner signs in with GitHub (their numeric id pinned on first sign-in; GitHub's own two-factor applies); the password and token form is closed once GitHub sign-in is set up (`ALLOW_PASSWORD_FALLBACK` reopens it); rate limits, 12-hour sessions, `POST /admin/sessions/clear` | reduced E2 (19 Dec 2026). The admin token (tools) does not expire and has no rotation tool yet (D3) |
| S8 | Stolen Cloudflare token or a bad `wrangler` release | Token in a mode-600 file; wrangler pinned to an exact version | reduced (D2): its dependencies are not locked; the list is not signed offline |
| S9 | Sign-in abuse: forged or replayed GitHub return, another browser's state, open redirect, a squatted or renamed login, a throwaway GitHub account | A reviewer's username is fixed when the account is made (the GitHub login is a label), so a rename or a freed login escapes no limit and inherits no history; every login the owner has used is closed to reviewers; `OWNER_GITHUB` is required (no default); GitHub's token is revoked after one `/user` read; one-time `state` row (10 minutes, used once) bound to the browser by a signed `HttpOnly` `SameSite=Lax` cookie; PKCE; fixed redirect address; code exchange only from the Worker; scope `read:user`; accounts keyed by GitHub's numeric id; the owner's id pinned; invite links work once, for one named login; `next` only from a short list of our own pages; every refusal is the same redirect, so which accounts exist is not shown; the start and the callback are rate-limited per network and allocation, and a callback whose state is valid also draws the shared allowance and the service-wide hourly cap (never for the owner), so a flood of starts or made-up callbacks cannot lock the owner out; applicants' accounts must be 30 days old | closed E2 (tests with a stub of GitHub). Open: GitHub itself, and the OAuth app's secret in Cloudflare's secret store |

### The service

| # | Threat | Control now | Status |
|---|---|---|---|
| V1 | Refused requests burn the daily D1 writes | All the limits for a request are taken in one guarded batch, so a refused request writes nothing, restoring a backup included, even when many arrive at once. The daily budgets are counted in **billed rows** (a row, its key, each index, the counters): reports 30,000, backups 7,500 in their own database, accounts 5,000. A report sent again within a day stores nothing and draws nothing; word reports are limited to 60 per install and 200 per network per hour | **reduced** E2 (H1, R2-2). The three allowances total 42,500 counted rows against the plan's 100,000 a day; the count is the service's own upper estimate, so the owner should compare it with D1's "rows written" after a week. **Still open, said plainly:** one network has a fifth of the report budget and one allocation a quarter, so about 5 networks spread over 4 allocations can spend it for a day. Until midnight UTC new reports, backups' own budget apart, answer 429; TVs keep filtering from their cached list, and sign-in and moderation are not affected. A Cloudflare rate rule (owner) would blunt it further |
| V2 | Sign-in closed to everyone by a flood, or one name locked out | One row per sign-in try, counted by the statement that writes it: 10 per network, 30 per IPv6 /48 or IPv4 /24, 200 for the service and 100 per name in 15 minutes; a network under its own limits keeps 2 slow tries when the service or name cap is hit, and the slow path has a ceiling of 40 for the whole service. Break-glass sign-in tries, the GitHub start and callback, and apply share an accounts allowance of 5,000 billed rows a day (`ADMIN_WRITE_BUDGET_DAILY`), of which one network has a tenth and one allocation a fifth: 33 sign-in tries a day per network, right or wrong. A reviewer has at most 5 open sessions | **reduced** E2 (M1, M2, R2-3). **Still open, said plainly:** about 10 networks in 5 allocations can spend the accounts allowance, and cookie sign-in, password requests and applications then stay closed until midnight UTC. The owner's bearer token and sessions that are already open keep working throughout, and TVs keep filtering from their cached list. **Owner-side fix:** a Cloudflare rate-limit rule on `POST /admin/*` and on `GET /auth/github*` (the start and the callback; dashboard; no code can do it) |
| V3 | Backups filled with junk | New backups: 3 per /48 or /24 a day and 100 a day for the service; 15,000 in all (past it 503 and the owner is told in History); an unchanged re-save stores nothing and does not refresh `updated`; deleted after 13 months unused | **reduced** E2 (M4, R2-4). Many allocations over many days can still reach the ceiling |
| V4 | Plain GET flood on the free request allowance | Edge cache on the list (10 min), and a 10-minute memo in each running copy of the Worker for the list, the stats and the transparency figures, so a miss at the edge does not walk the tables again | open (L10): needs a Cloudflare rate rule (dashboard, owner) |
| V5 | CSRF, XSS, clickjacking, SQL injection | SameSite=Strict `__Host-` cookie, `X-GSB` + Origin check, strict CSP with no inline script, bound parameters, no HTML sinks | closed (defended E2) |
| V6 | Username enumeration, timing | Same answers and statements for unknown names; fixed dummy hash | closed; one timing difference after an iteration change (D14, off by default) |
| V7 | Weak password hashing against a stolen database | Reviewers have no passwords; only the owner's break-glass hash exists (PBKDF2-SHA-256, 20,000 rounds, free-plan CPU limit), and it is not used while GitHub sign-in is set up | closed |
| V8 | Plain http, thin headers on JSON | http refused; HSTS, nosniff, no-referrer and a deny-all CSP on every non-page response; `/admin/*` not open to other origins | closed E2 (D9, D10), live check after deploy |

### Privacy

| # | Threat | Control now | Status |
|---|---|---|---|
| P1 | A network address recovered from its hash | Salted SHA-256; public writes refuse to run without a salt of 16+ characters; counters use a per-day hash | closed E2 (D6), reduced (D13): report rows still share one network hash so households can be counted |
| P2 | Data kept for ever | Reports 12 months; sign-in, skip and limit rows 90 days; applications 90 days after the decision, 60 if undecided; dispute contact 30 days after the decision; backups 13 months unused; decision history kept | reduced (D12). Local database copies made by `tools/pool-deploy` are not pruned |
| P3 | A blocked word leaves the TV | A word hit sends only the 11-character video ID with kind `word`, and only if a parent turned it on. A backup (optional) holds the words, encrypted on the TV with a key the service never has | closed (E1, E2) |
| P5 | Usage counts used to follow a TV or a family | No ID is sent: the TV works out first/week/month from dates it keeps itself (`yt-guardian-count`) and the service adds to totals. Nothing is sent until the day after the app is first open on a parent's profile; one switch stops both counts. Feature counts (yes/no and a rough size) are part of it from 1.2.0; a TV that started before sends none until a parent switches it off and on | closed (E2) |
| P4 | Backup contents read by the operator | Encrypted on the TV (PBKDF2 100,000, AES-256-GCM); the code is never sent | reduced (D5): one fixed salt and a 47-bit code (55-bit for codes made before app version 1.2.0, which left out fewer look-alike characters) |

### Supply chain

| # | Threat | Control now | Status |
|---|---|---|---|
| C1 | Changed TizenTube | Its source is in this repository; a new version comes in only by a merge that a person reads; npm libraries fixed by lock files with checksums, install scripts off | reduced: the libraries are not read |
| C2 | A changed `.wgt` handed to a parent | Downloads come from this repository's GitHub releases, which show a SHA-256 for each file | reduced: a parent has to compare it by hand |
| C3 | CI action changed to bad code | `permissions: contents: read`, no secrets in CI | reduced |

## Owner actions that no code can do

1. Name an operator and a security contact (`OPERATOR`, `CONTACT`), so `/.well-known/security.txt` has an address.
2. Add a Cloudflare rate-limiting rule for POST routes and a request alert (dashboard).
3. Narrow the Cloudflare API token to this account (Workers Scripts edit, D1 edit) with an expiry.
4. Decide on a second factor for the owner (Cloudflare Access in front of `/moderate` and `/admin`).
5. Credential rotations are tracked in the owner's own register, not here.

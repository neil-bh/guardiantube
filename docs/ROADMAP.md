# Roadmap

Where things stand (see `VERSION`): the app filters on one tested TV, has a PIN panel with a growing lock-out,
profiles, word blocking, opt-in sharing and encrypted backup, and has its own website. The shared list service,
GuardianSupportBlock, is a separate project with its own roadmap. The source is licensed (GPL-3.0-only here; see
NOTICE). Nothing below is a promise of a date.

## Next
- **Make the repository public** (it is private for now) and name a contact for security reports.
- **A stable service domain**: the address is compiled into every installed app.
- **Divide `clients/tizen/panel.js`** (about 2,000 lines; seam: the PIN pad and the backup screens). A welcome contribution.
- **Another TV or two** tested for the app (other Tizen versions and models).

## Later
- **Signed lists**, so a client can verify the list came from the project and not just from the server.
- **API conveniences for integrators**: a changes feed, published removals.
- **A reference client** in a second language to prove the API documentation.
- **TizenBrew module** of the same bundle for TVs where sideloading a package is awkward.
- **Android TV**: reports from real TVs, then drop the Untested mark.
- **Android phones and tablets**: a separate app made for touch ([research](research/android.md)).
- **More reviewers**, and a reviewer handbook that evolves with their feedback.
- **A second reviewer's confirmation for listing a channel**, when there are three or more reviewers.

## Not planned
- Anything that sends watch history, titles or names from a TV.
- Listing from votes alone, without a human.
- Handling Google sign-in or touching parental-control APIs.

Suggest changes through an issue ("Feature or integration idea") before building something large.

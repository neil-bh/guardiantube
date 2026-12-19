# Roadmap

Where things stand (see `VERSION`): the TV app filters on one tested TV, has a PIN panel with a growing lock-out,
profiles, word blocking, opt-in sharing and encrypted backup. The service is live with moderated listing, reviewer
accounts, an appeal route and transparency page (built; the appeal switch is off until the privacy notice names who
holds contact details), ETag support on the list and a reviewer handbook. The source is licensed (GPL-3.0-only and
AGPL-3.0-only, see NOTICE) but not public yet. Nothing below is a promise of a date.

## Next
- **Publish the repository** and name a contact for security reports; fill in the website's source link.
- **A stable service domain** before the API is promoted: the address is compiled into every installed app.
- **Switch the appeal route on** (`PUBLIC_DISPUTES`), so a listed channel can contest an entry.
- **Split the two largest files**: `clients/tizen/panel.js` (about 2,000 lines; seam: the PIN pad and the backup screens) and `pool/pages.mjs` (about 1,000 lines; seam: shared layout and helpers apart from the reviewer pages). Known to be too large; a split is a welcome contribution.
- **Another TV or two** tested for the app (other Tizen versions and models).

## Later
- **Signed lists**, so a client can verify the list came from the project and not just from the server.
- **API conveniences for integrators**: a changes feed, published removals.
- **A reference client** in a second language to prove the API documentation.
- **TizenBrew module** of the same bundle for TVs where sideloading a package is awkward.
- **Android** client reading the same list ([research](research/android.md)).
- **More reviewers**, and a reviewer handbook that evolves with their feedback.
- **A second reviewer's confirmation for listing a channel**, when there are three or more reviewers.

## Not planned
- Anything that sends watch history, titles or names from a TV.
- Listing from votes alone, without a human.
- Handling Google sign-in or touching parental-control APIs.

Suggest changes through an issue ("Feature or integration idea") before building something large.

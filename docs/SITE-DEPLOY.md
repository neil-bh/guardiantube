# Website deployment

The website in `site/` is published by Cloudflare Workers Builds: a push to `main` builds it and deploys it to the Worker `guardiantube`. Nobody deploys by hand.

## One-time setup (Cloudflare dashboard)

Workers & Pages, then `guardiantube`, Settings, Builds, Connect, GitHub, repository `neil-bh/guardiantube`.

| Setting | Value |
|---|---|
| Production branch | `main` |
| Root directory | `/` (the build script reads `VERSION` at the repository root) |
| Build command | `node tools/build-site` |
| Deploy command | `npx wrangler deploy --config site/wrangler.toml` |
| Preview builds | off |
| Build watch paths (include) | `*` |

A repository that is renamed or made anew needs Disconnect, then Connect: Cloudflare keeps the old repository under the new name.

The build needs only Node. No API token is stored in GitHub: Cloudflare builds in its own account.

## What a push does

1. A push to `main` starts a build (about a minute).
2. `tools/build-site` writes `site/dist`.
3. `wrangler deploy` publishes it. The build log is in the Worker's Builds tab; a failed build leaves the live site as it was.

Roll back from the Worker's Deployments tab.

## By hand

`tools/build-site`, then `npx wrangler deploy --config site/wrangler.toml` with a Cloudflare API token in `CLOUDFLARE_API_TOKEN`.

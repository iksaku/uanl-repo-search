# Repositorios UANL

Spanish-language discovery of GitHub repositories tagged `uanl`, built with **TanStack Start
and SolidJS**, hosted as one Cloudflare Worker with Static Assets and a SQLite Durable Object.

## Development

```bash
pnpm install --frozen-lockfile
pnpm dev
```

The package manager is pinned to pnpm 12.16.1. Its runtime management installs Node.js 26 LTS
from the version and checksum in `pnpm-lock.yaml`; project scripts use that runtime.

Vite's Cloudflare plugin runs server routes and Durable Objects in the local Workers runtime,
including during development. Repository search runs **in the browser**, calls GitHub's public
REST search directly, and needs no token. Text filters append `topic:uanl`; sorting is performed
by GitHub. Infinite scrolling requests 100 results per page and deduplicates by repository ID.

For statistics, set the server-only `GITHUB_TOKEN` environment variable or copy `.env.example`
to an untracked `.env` and fill it in. Wrangler loads only the required secret named in
`wrangler.jsonc`. Never use a `VITE_` prefix for secrets. Without a token, statistics return 503
but repository search still works. Local state is stored under ignored `.wrangler/`.

## Checks and local production preview

```bash
pnpm build
pnpm check
pnpm lint
pnpm test
pnpm audit
pnpm preview:cloudflare
```

`pnpm build` generates the file route tree, client assets in `dist/client`, and the Worker in
`dist/server`. No GitHub token or network data fetch is required to build. `pnpm check`
regenerates Workers binding/runtime types and checks TypeScript. The compatible TypeScript 6
package exposes `tsc6`, not `tsc`. `pnpm test` builds and runs cache and built-Worker HTTP tests.
`pnpm preview` also serves the production build using the Cloudflare Vite integration.

The stable dependency set is Start 1.170.1, Solid Router 1.170.44, Solid 1.9.20, Vite 8.4.1,
vite-plugin-solid 2.11.17, and Cloudflare Vite plugin 1.72.1. **Do not upgrade Solid to 2 alone:**
this stable Router and Solid plugin require Solid 1. Peer dependency checks are strict.
Tailwind stays on 3; this migration does not redesign the UI or introduce TanStack Query.

## Worker and statistics contract

- `src/routes/api/stats.ts` is a TanStack Start **server route**, forwarding GET requests through
  `STATS`. It returns the Durable Object's Response without reserializing it. The token and
  GraphQL code stay server-only. A missing binding or failed object request returns JSON 503
  with `Cache-Control: no-store`; it never bypasses the shared cache.
- `src/server.ts` is Start's supported custom server entry. It delegates to Start and exports
  the existing `StatisticsCache` class in the **same Worker**. Framework 404 responses use
  `no-store`, including missing assets. The obsolete Svelte adapter/cache workarounds are gone.
- `wrangler.jsonc` retains Worker name `uanl-repo-search`, binding `STATS`, class `StatisticsCache`,
  and migration `v1` with `new_sqlite_classes: ["StatisticsCache"]`. There is no new namespace,
  renamed class, separate Worker, or additional migration.
- The object's name stays `topic:uanl is:public`; its `statistics` key and snapshot/cooldown
  storage format are unchanged. Counts include only public repositories regardless of token
  permissions. No production data transformation is required.
- Statistics are fresh for 24 hours. The first visitor after that starts one background refresh;
  concurrent visitors receive the saved snapshot until all GitHub pages succeed. The first-ever
  request waits for the initial fill.
- Failures retain previous counts and a persisted retry guard: one minute doubling up to an hour,
  or longer when GitHub's `Retry-After` or exhausted-quota reset requires it. Refreshes and retries
  are request-driven, not recurring alarms or GitHub calls while the site is idle.
- GET `/api/stats` (also with a trailing slash) returns `{ authors, languages, repositories }`.
  Fresh responses have `private, max-age=300`; stale responses have `private, no-cache`.
  `ETag` and `X-Stats-Updated-At` identify the saved snapshot. Missing credentials without a saved
  snapshot return non-cacheable JSON 503. A cold upstream failure also supplies `Retry-After`.
  Cached statistics remain available without credentials.

## Deployment preparation

Validate packaging without publishing:

```bash
pnpm build
pnpm exec wrangler deploy --dry-run
```

The Cloudflare Vite plugin writes `.wrangler/deploy/config.json`, pointing Wrangler at
`dist/server/wrangler.json`. **Use that generated configuration:** do not force the source
`wrangler.jsonc` with `--config` for production preview or deployment. It describes source code,
not the built Start modules and asset directory. Never edit generated output.

For a separately authorized deployment, authenticate Wrangler with the intended account or set
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the deployment environment, then build and
run `pnpm exec wrangler deploy`. Later deployments inherit the existing `GITHUB_TOKEN` Worker
secret. A first-ever deployment needs that secret provisioned alongside the code using your
secret manager and Wrangler's secrets-file workflow; a local environment variable does not set
a deployed secret. Do not commit `.env`, `.dev.vars`, or `dist/server/.dev.vars`.

Keep the existing Worker identity and migration history when deploying. Local tests and dry
runs do not verify production account permissions, stored data, domains, or deployment cutover.
Connecting Cloudflare's Git integration can deploy on push and requires separate approval.

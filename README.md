# create-svelte

Everything you need to build a Svelte project, powered by [`create-svelte`](https://github.com/sveltejs/kit/tree/master/packages/create-svelte).

## Creating a project

If you're seeing this, you've probably already done this step. Congrats!

```bash
# create a new project in the current directory
npm init svelte@next

# create a new project in my-app
npm init svelte@next my-app
```

> Note: the `@next` is temporary

## Developing

Install dependencies with pnpm 12.16.1:

```bash
pnpm install
```

The `packageManager` field pins pnpm. During installation, pnpm also downloads Node.js 26 LTS
and records the exact runtime version and checksum in `pnpm-lock.yaml`. Project scripts and
`pnpm exec node` use that runtime; no separate Node version manager is needed.

Start a development server:

```bash
pnpm dev

# or start the server and open the app in a new browser tab
pnpm dev --open
```

## Building

To create a production version of your app:

```bash
pnpm build
```

The Cloudflare adapter produces `.svelte-kit/cloudflare`: a prerendered homepage, static assets,
and a Worker for `/api/stats`. No GitHub token is needed at build time. Run `pnpm check` for
type checks and `pnpm test` for the statistics regression tests.

## Cloudflare Workers

The deployment target is Workers with Static Assets, configured in `wrangler.jsonc`. Static
files are served directly; `/api/*` runs the Worker. The generated `_worker.js` is excluded
from public assets by `static/.assetsignore`.

The adapter is pinned to `1.0.0-next.23` to match this project's SvelteKit prerelease. Newer
adapters require a framework upgrade; that is separate from this hosting migration. Wrangler
is current and runs the generated Worker on the local Cloudflare runtime.

### Local preview

```bash
pnpm preview:cloudflare
```

This builds the app and starts Wrangler locally without deploying or requiring a Cloudflare
account. Set `GITHUB_TOKEN` in your environment or an untracked `.env` file for statistics.
Wrangler loads only the required secret named in `wrangler.jsonc` from those sources. Ordinary
`pnpm dev` uses the same environment variable or `.env`; `pnpm preview` is a framework-only
preview and does not exercise Cloudflare's runtime or cache.

In production, statistics read `platform.env.GITHUB_TOKEN` from a Cloudflare Worker secret.
Repository search remains client-side and needs no token. Statistics use five-minute browser
caching and 24-hour edge caching. Cloudflare's Cache API does not support stale-while-revalidate;
expired entries are fetched again. Missing credentials return a non-cacheable HTTP 503.

### Deployment preparation

Validate the deployment bundle without publishing:

```bash
pnpm build
pnpm exec wrangler deploy --dry-run
```

For a future deployment, authenticate Wrangler with your Cloudflare account or configure
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in your deployment environment. Store
`GITHUB_TOKEN` as a **secret** on the `uanl-repo-search` Worker, not as a plaintext `vars`
entry or a build-time constant. The required-secret configuration prevents deployment without it.
Never commit tokens or local `.env` / `.dev.vars` files.

Once the account and runtime secret are configured, the deployment command is
`pnpm build && pnpm exec wrangler deploy`. For Cloudflare's Git integration, use `pnpm install --frozen-lockfile && pnpm build` as the build command and `pnpm exec wrangler deploy` as the
deploy command. Connecting the repository enables deployments on pushes, so do that only when
ready to switch hosting. This configuration does not move the existing domain or remove Vercel.

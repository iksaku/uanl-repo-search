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
type checks and `pnpm test` for the statistics and Worker routing regression tests.

## Cloudflare Workers

The deployment target is Workers with Static Assets, configured in `wrangler.jsonc`. Static
files are served directly; `/api/*` runs the Worker. The generated `_worker.js` is excluded
from public assets by `static/.assetsignore`. The `worker.js` entrypoint exports the generated
SvelteKit Worker and the `StatisticsCache` Durable Object class.

The adapter is pinned to `1.0.0-next.23` to match this project's SvelteKit prerelease. Newer
adapters require a framework upgrade; that is separate from this hosting migration. Wrangler
is current and runs the generated Worker on the local Cloudflare runtime.

### Dependency maintenance

SvelteKit is pinned to the tested prerelease, and `pnpm-workspace.yaml` retains its Vite 2
plugin: stable plugin 1.x requires Vite 3. Current SvelteKit, Svelte, and adapter releases need
a coordinated framework migration, not a lockfile-only update. The old Vite stack still has
audit findings, including its explicitly constrained Rollup version.

Keep ESLint 8, TypeScript ESLint 5, and TypeScript 5.1 together with the Svelte 3 lint processor.
TypeScript ESLint 8 produces false unused-import and missing-declaration diagnostics in this
setup; its migration needs a newer Svelte lint integration. Svelte Check 4 and the Svelte
Prettier plugin 4 also require newer Svelte. Tailwind 4 needs a CSS/PostCSS migration.

Tailwind 3 includes line-clamp utilities; no separate plugin is required. There is no Svelte
preprocessing configuration because components use plain JavaScript. Image imports are SVGs,
which the removed image plugin never processed; the favicon uses the SVG directly.

Run `pnpm audit` after dependency updates. GitHub alert totals and package-manager findings
are not interchangeable, and a successful build does not establish that every advisory is
inapplicable. The lint command also reports existing formatting and source-rule violations;
dependency updates do not reformat or rewrite unrelated application code.

### Local preview

```bash
pnpm preview:cloudflare
```

This builds the app and starts Wrangler locally without deploying or requiring a Cloudflare
account. Set `GITHUB_TOKEN` in your environment or an untracked `.env` file for statistics.
Wrangler loads only the required secret named in `wrangler.jsonc` from those sources. Ordinary
`pnpm dev` uses the same environment variable or `.env` and fetches statistics directly without
SWR. Use the Wrangler preview to exercise Durable Objects; its local SQLite state persists
under the ignored `.wrangler/` directory. `pnpm preview` is a framework-only preview.

Repository search remains client-side and needs no token. In production, `/api/stats` uses the
`STATS` binding to reach one SQLite-backed Durable Object named for the search, `topic:uanl is:public`.
Only public repositories contribute to the totals, regardless of what the token can read.
The object reads `GITHUB_TOKEN` from the Worker secret and stores the last complete snapshot:

- Statistics remain fresh for 24 hours. The first visitor after that triggers one background
  refresh; concurrent visitors receive the saved counts until every GitHub page succeeds.
- Refresh failures retain the previous snapshot. Persisted cooldowns start at one minute and
  double up to one hour, or longer when GitHub's `Retry-After` or exhausted-quota reset requires
  it. A cooldown is written before each refresh so restarts cannot immediately retry it.
- Refreshes and retries are request-driven: there are no recurring alarms, timers, or GitHub
  calls when the site is unused. The first-ever request waits for the initial fill; without a
  snapshot, failures return a non-cacheable HTTP 503 with `Retry-After`.
- Fresh responses allow five-minute browser caching. Stale responses require browser
  revalidation. Both are private to bypass the adapter's independent edge cache;
  `X-Stats-Updated-At` reports the snapshot timestamp. Cached stats remain available if the
  token is missing; an empty cache without credentials returns HTTP 503.

The SQLite backend works on Workers Free. Each request reaching the object consumes a Durable
Object request, including cache hits; this is separate from GitHub's rate limit. Normal idle
objects do not consume active duration. No separate KV namespace is needed.

### Deployment preparation

Validate the deployment bundle without publishing:

```bash
pnpm build
pnpm exec wrangler deploy --dry-run
```

For a future deployment, authenticate Wrangler with your Cloudflare account or configure
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in your deployment environment. For the
**first deployment** to `workers.dev`, supply the required `GITHUB_TOKEN` Worker secret alongside
the code. A local environment variable alone does not set a deployed secret. Have your secret
manager export `GITHUB_TOKEN` first; do not paste the token into a command or commit an env file.

The following Bash command **publishes** the Worker. It writes only the GitHub token to a
private temporary file, not the entire environment, and removes the file on exit:

```bash
(
  set -eu
  pnpm build
  secrets_file=$(mktemp "${TMPDIR:-/tmp}/uanl-secrets.XXXXXXXX")
  trap 'rm -f "$secrets_file"' EXIT
  pnpm exec node -e '
    const { GITHUB_TOKEN } = process.env
    if (!GITHUB_TOKEN?.trim()) throw new Error("Export GITHUB_TOKEN before deploying")
    process.stdout.write(JSON.stringify({ GITHUB_TOKEN }))
  ' > "$secrets_file"
  pnpm exec wrangler deploy --secrets-file "$secrets_file"
)
```

The first deployment also applies the `v1` migration in `wrangler.jsonc` to create the
SQLite-backed `StatisticsCache` class and its `STATS` binding. No manually provisioned database
or additional token is needed. Local previews and deployment dry runs do not create account
resources.

Later deployments inherit the existing secret: use `pnpm build && pnpm exec wrangler deploy`.
For Cloudflare's Git integration, use `pnpm install --frozen-lockfile && pnpm build` as the
build command and `pnpm exec wrangler deploy` as the deploy command. Connecting the repository
enables deployments on pushes, so do that only when ready. Neither a `workers.dev` deployment
nor this configuration moves the existing domain or removes Vercel.

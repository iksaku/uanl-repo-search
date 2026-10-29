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
ENABLE_VC_BUILD=1 pnpm build
```

The existing Vercel adapter's `edge` and `split` options require `ENABLE_VC_BUILD=1`.
You can preview the production build with `pnpm preview` and type-check with `pnpm check`.

> To deploy your app, you may need to install an [adapter](https://kit.svelte.dev/docs/adapters) for your target environment.

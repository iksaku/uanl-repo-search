import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { StatisticsCache } from '../src/lib/server/stats.ts'

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '$lib/server/stats') {
      return nextResolve(new URL('../src/lib/server/stats.ts', import.meta.url).href, context)
    }
    return nextResolve(specifier, context)
  },
})
const { get } = await import('../src/routes/api/stats.ts')
hooks.deregister()

async function worker(env = { GITHUB_TOKEN: 'worker-token' }, storage = new Map()) {
  let ready
  const pending = []
  const cache = new StatisticsCache(
    {
      storage: {
        async get(key) {
          return structuredClone(storage.get(key))
        },
        async put(key, value) {
          storage.set(key, structuredClone(value))
        },
      },
      blockConcurrencyWhile(callback) {
        ready = callback()
      },
      waitUntil(promise) {
        pending.push(promise)
      },
    },
    env
  )
  await ready
  return {
    get: () => get({ platform: { env: { ...env, STATS: { getByName: () => cache } } } }),
    settled: () => Promise.all(pending),
    restart: () => worker(env, storage),
  }
}

function githubPage(nodes, pageInfo = { hasNextPage: false, endCursor: null }) {
  return {
    data: {
      search: { repositoryCount: nodes.length, nodes, pageInfo },
    },
  }
}

const original = [{ owner: { id: 'author-a' }, primaryLanguage: { id: 'javascript' } }]
const updated = [
  { owner: { id: 'author-b' }, primaryLanguage: { id: 'typescript' } },
  { owner: { id: 'author-c' }, primaryLanguage: { id: 'python' } },
]

test('statistics include every page and count distinct authors and languages', async (t) => {
  const repository = (owner, language) => ({
    owner: { id: owner },
    primaryLanguage: language ? { id: language } : null,
  })
  const pages = new Map([
    [
      null,
      {
        nodes: Array.from({ length: 100 }, (_, i) =>
          repository(i % 2 ? 'author-a' : 'author-b', i % 3 ? 'javascript' : null)
        ),
        pageInfo: { hasNextPage: true, endCursor: 'page-one' },
      },
    ],
    [
      'page-one',
      {
        nodes: Array.from({ length: 100 }, (_, i) =>
          repository(i < 95 ? 'author-a' : 'author-c', i < 99 ? 'javascript' : 'typescript')
        ),
        pageInfo: { hasNextPage: true, endCursor: 'page-two' },
      },
    ],
    [
      'page-two',
      {
        nodes: [
          repository('author-c', 'typescript'),
          repository('author-d', null),
          repository('author-a', 'python'),
        ],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    ],
  ])

  let requests = 0
  t.mock.method(global, 'fetch', async (url, init) => {
    if (url !== 'https://api.github.com/graphql') throw new Error('Unexpected upstream URL')
    if (++requests > 4) throw new Error('Statistics pagination did not terminate')
    assert.ok(
      init.headers.Authorization === 'Bearer worker-token',
      'Uses the Worker secret binding'
    )
    assert.equal(init.headers['User-Agent'], 'uanl-repo-search')
    const { query, variables } = JSON.parse(init.body)
    const after = query.match(/\bafter\s*:\s*(\$\w+|"[^"]*"|null)/)?.[1]
    const cursor = after?.startsWith('$')
      ? variables?.[after.slice(1)]
      : after
      ? JSON.parse(after)
      : null
    const page = pages.get(cursor ?? null)
    if (!page) throw new Error('Unknown pagination cursor')
    // This token can also read one private topic:uanl repository on the last page.
    const publicOnly = /\bis:public\b/.test(query)
    const nodes =
      publicOnly || page.pageInfo.hasNextPage
        ? page.nodes
        : [...page.nodes, repository('private-owner', 'private-language')]
    return Response.json({
      data: { search: { ...page, repositoryCount: publicOnly ? 203 : 204, nodes } },
    })
  })

  const response = await (await worker()).get()

  assert.equal(response.status, 200)
  assert.deepEqual(response.body, { authors: 4, languages: 3, repositories: 203 })
})

test('statistics use the process token during SvelteKit development', async (t) => {
  const originalToken = process.env.GITHUB_TOKEN
  process.env.GITHUB_TOKEN = 'development-token'
  t.after(() => {
    if (originalToken === undefined) delete process.env.GITHUB_TOKEN
    else process.env.GITHUB_TOKEN = originalToken
  })
  t.mock.method(global, 'fetch', async (_url, init) => {
    assert.ok(
      init.headers.Authorization === 'Bearer development-token',
      'Uses the development token'
    )
    return Response.json({
      data: {
        search: {
          repositoryCount: 1,
          nodes: [{ owner: { id: 'author' }, primaryLanguage: null }],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      },
    })
  })

  const response = await get({ platform: undefined })

  assert.equal(response.status, 200)
  assert.deepEqual(response.body, { authors: 1, languages: 0, repositories: 1 })
})

test('statistics without a Worker secret return a non-cacheable unavailable response', async (t) => {
  t.mock.method(global, 'fetch', () => {
    throw new Error('Must not send an unauthenticated request')
  })

  const response = await (await worker({})).get()

  assert.equal(response.status, 503)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.deepEqual(response.body, {
    message: 'Repository statistics require a GITHUB_TOKEN secret.',
  })
})

test('concurrent visitors share cold fills and receive stale stats during one daily refresh', async (t) => {
  let now = Date.UTC(2026, 9, 29)
  t.mock.method(Date, 'now', () => now)
  let requests = 0
  let gate = Promise.withResolvers()
  let started = Promise.withResolvers()
  t.after(() => gate.resolve())
  t.mock.method(global, 'fetch', async () => {
    requests++
    started.resolve()
    await gate.promise
    return Response.json(githubPage(requests === 1 ? original : updated))
  })
  const cache = await worker()
  const cold = Array.from({ length: 12 }, () => cache.get())
  await started.promise
  assert.equal(requests, 1, 'One GitHub request for the concurrent cold fill')
  gate.resolve()
  for (const response of await Promise.all(cold)) {
    assert.equal(response.status, 200)
    assert.deepEqual(response.body, { authors: 1, languages: 1, repositories: 1 })
  }
  await cache.settled()

  now += 24 * 60 * 60 * 1000 - 1
  assert.deepEqual((await cache.get()).body, { authors: 1, languages: 1, repositories: 1 })
  assert.equal(requests, 1, 'Fresh data does not call GitHub')

  now++
  gate = Promise.withResolvers()
  started = Promise.withResolvers()
  const stale = await Promise.all(Array.from({ length: 12 }, () => cache.get()))
  await started.promise
  assert.equal(requests, 2, 'One GitHub request for the concurrent revalidation')
  for (const response of stale) {
    assert.equal(response.status, 200)
    assert.deepEqual(response.body, { authors: 1, languages: 1, repositories: 1 })
    assert.equal(response.headers['cache-control'], 'private, no-cache')
  }

  gate.resolve()
  await cache.settled()
  const restarted = await cache.restart()
  const refreshed = await restarted.get()
  assert.deepEqual(refreshed.body, { authors: 2, languages: 2, repositories: 2 })
  assert.equal(refreshed.headers['cache-control'], 'private, max-age=300')
  assert.equal(refreshed.headers['x-stats-updated-at'], new Date(now).toISOString())
  assert.equal(requests, 2, 'The successful snapshot survives a restart')
})

test('a successful refresh with identical counts gives browsers a new validator', async (t) => {
  let now = Date.UTC(2026, 9, 29)
  t.mock.method(Date, 'now', () => now)
  t.mock.method(global, 'fetch', async () => Response.json(githubPage(original)))
  const cache = await worker()
  const first = await cache.get()
  assert.ok(first.headers.etag)
  now += 24 * 60 * 60 * 1000
  const stale = await cache.get()
  assert.equal(stale.headers.etag, first.headers.etag)
  await cache.settled()
  const refreshed = await cache.get()
  assert.deepEqual(refreshed.body, first.body)
  assert.equal(refreshed.headers['x-stats-updated-at'], new Date(now).toISOString())
  assert.notEqual(refreshed.headers.etag, first.headers.etag)
})

for (const limit of [
  { name: 'HTTP 200 primary limit', status: 200, remaining: '0', reset: 300, wait: 301 },
  {
    name: 'quota exhausted between pages',
    status: 200,
    remaining: '0',
    reset: 300,
    wait: 301,
    paginated: true,
  },
  { name: 'secondary limit with Retry-After', status: 403, retryAfter: '180', wait: 180 },
  { name: 'HTTP-date Retry-After', status: 429, retryAfterDate: 240, wait: 240 },
]) {
  test(`${limit.name} preserves stats and its cooldown across restarts`, async (t) => {
    let now = Date.UTC(2026, 9, 29)
    t.mock.method(Date, 'now', () => now)
    let requests = 0
    let limited = false
    t.mock.method(global, 'fetch', async () => {
      requests++
      if (!limited) return Response.json(githubPage(requests === 1 ? original : updated))
      return Response.json(
        limit.paginated
          ? githubPage(updated, { hasNextPage: true, endCursor: 'next-page' })
          : {
              ...githubPage(updated),
              errors: [{ type: 'RATE_LIMITED', message: 'Rate limit exceeded' }],
            },
        {
          status: limit.status,
          headers: {
            ...(limit.remaining ? { 'x-ratelimit-remaining': limit.remaining } : {}),
            ...(limit.reset ? { 'x-ratelimit-reset': String(now / 1000 + limit.reset) } : {}),
            ...(limit.retryAfter ? { 'retry-after': limit.retryAfter } : {}),
            ...(limit.retryAfterDate
              ? { 'retry-after': new Date(now + limit.retryAfterDate * 1000).toUTCString() }
              : {}),
          },
        }
      )
    })
    const cache = await worker()
    await cache.get()
    now += 24 * 60 * 60 * 1000
    limited = true
    await cache.get()
    await cache.settled()
    const restarted = await cache.restart()

    now += limit.wait * 1000 - 1
    for (const response of await Promise.all(Array.from({ length: 12 }, () => restarted.get()))) {
      assert.equal(response.status, 200)
      assert.deepEqual(response.body, { authors: 1, languages: 1, repositories: 1 })
    }
    assert.equal(requests, 2, 'Traffic during the cooldown must not retry GitHub')

    now++
    limited = false
    assert.deepEqual((await restarted.get()).body, { authors: 1, languages: 1, repositories: 1 })
    await restarted.settled()
    assert.deepEqual((await restarted.get()).body, { authors: 2, languages: 2, repositories: 2 })
    assert.equal(requests, 3, 'Refresh resumes only after the cooldown')
  })
}

test('a failed later page never publishes partial stats and backs off repeated failures', async (t) => {
  let now = Date.UTC(2026, 9, 29)
  t.mock.method(Date, 'now', () => now)
  let requests = 0
  t.mock.method(global, 'fetch', async (_url, init) => {
    requests++
    if (requests === 1) return Response.json(githubPage(original))
    const { variables } = JSON.parse(init.body)
    if (variables.after === null) {
      return Response.json(githubPage(updated, { hasNextPage: true, endCursor: 'next-page' }))
    }
    throw new Error('Upstream connection lost')
  })
  const cache = await worker()
  await cache.get()
  now += 24 * 60 * 60 * 1000
  await cache.get()
  await cache.settled()
  assert.equal(requests, 3)
  const restarted = await cache.restart()
  now += 60_000 - 1
  assert.deepEqual((await restarted.get()).body, { authors: 1, languages: 1, repositories: 1 })
  assert.equal(requests, 3)
  now++
  await restarted.get()
  await restarted.settled()
  assert.equal(requests, 5)
  now += 120_000 - 1
  assert.deepEqual((await restarted.get()).body, { authors: 1, languages: 1, repositories: 1 })
  assert.equal(requests, 5, 'The second failure doubles the cooldown')
})

test('a cold failure returns 503 with Retry-After and does not retry on each visitor', async (t) => {
  let requests = 0
  t.mock.method(global, 'fetch', async () => {
    requests++
    return new Response('Unavailable', { status: 502 })
  })
  const cache = await worker()
  const unavailable = await cache.get()
  assert.equal(unavailable.status, 503)
  assert.equal(unavailable.headers['cache-control'], 'no-store')
  assert.ok(Number(unavailable.headers['retry-after']) > 0)
  const restarted = await cache.restart()
  for (const response of await Promise.all(Array.from({ length: 12 }, () => restarted.get()))) {
    assert.equal(response.status, 503)
  }
  assert.equal(requests, 1)
})

test('a Worker without its Durable Object binding never calls GitHub directly', async (t) => {
  t.mock.method(global, 'fetch', () => {
    throw new Error('Must not bypass the cache')
  })
  const response = await get({ platform: { env: { GITHUB_TOKEN: 'worker-token' } } })
  assert.equal(response.status, 503)
  assert.equal(response.headers['cache-control'], 'no-store')
})

test('a rejected Durable Object request returns non-cacheable JSON without retrying GitHub', async (t) => {
  const github = t.mock.method(global, 'fetch', () => {
    throw new Error('Must not bypass the cache')
  })
  const STATS = {
    getByName: () => ({
      fetch: async () => {
        throw new Error('Object reset')
      },
    }),
  }
  const response = await get({ platform: { env: { STATS, GITHUB_TOKEN: 'worker-token' } } })
  assert.equal(response.status, 503)
  assert.equal(response.headers['content-type'], 'application/json')
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.deepEqual(response.body, { message: 'Repository statistics are temporarily unavailable.' })
  assert.equal(github.mock.callCount(), 0)
})

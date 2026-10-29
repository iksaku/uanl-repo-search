import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '$lib/util') {
      return nextResolve(new URL('../src/lib/util.ts', import.meta.url).href, context)
    }
    return nextResolve(specifier, context)
  },
})
const { get } = await import('../src/routes/api/stats.ts')
hooks.deregister()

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
    const { query, variables } = JSON.parse(init.body)
    const after = query.match(/\bafter\s*:\s*(\$\w+|"[^"]*"|null)/)?.[1]
    const cursor = after?.startsWith('$')
      ? variables?.[after.slice(1)]
      : after
      ? JSON.parse(after)
      : null
    const page = pages.get(cursor ?? null)
    if (!page) throw new Error('Unknown pagination cursor')
    return Response.json({ data: { search: { repositoryCount: 203, ...page } } })
  })

  const response = await get()

  assert.equal(response.status, 200)
  assert.deepEqual(response.body, { authors: 4, languages: 3, repositories: 203 })
})

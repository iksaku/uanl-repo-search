import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

// Exercise browser signals rather than Solid's intentionally static server implementation.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'solid-js' && context.parentURL?.endsWith('/src/lib/search.ts')) {
      return nextResolve(
        new URL('../node_modules/solid-js/dist/solid.js', import.meta.url).href,
        context,
      )
    }
    return nextResolve(specifier, context)
  },
})
const { useSearch } = await import('../src/lib/search.ts')
hooks.deregister()

test('search retains submitted filters across pages, deduplicates IDs, and resets new searches', async (t) => {
  const calls = []
  const search = useSearch()
  const otherPage = useSearch()
  search.setFilters({ q: 'horario', sort: 'stars', order: 'asc' })
  t.mock.method(global, 'fetch', async (input, init) => {
    const url = new URL(input)
    assert.equal(url.origin + url.pathname, 'https://api.github.com/search/repositories')
    assert.equal(new Headers(init.headers).get('Authorization'), null)
    assert.equal(url.searchParams.get('per_page'), '100')
    calls.push(Object.fromEntries(url.searchParams))
    return Response.json({
      total_count: calls.length < 3 ? 101 : 0,
      items:
        calls.length === 1
          ? [
              { id: 8, name: 'first' },
              { id: 3, name: 'second' },
            ]
          : calls.length === 2
            ? [
                { id: 3, name: 'updated' },
                { id: 7, name: 'third' },
              ]
            : [],
    })
  })
  await search.freshFetch()
  assert.deepEqual(
    search.repositories().map((r) => r.id),
    [8, 3],
  )
  assert.equal(search.hasMorePages(), true)
  search.setFilters({ q: 'draft, not submitted' })
  await search.loadMore()
  assert.deepEqual(
    search.repositories().map((r) => [r.id, r.name]),
    [
      [8, 'first'],
      [3, 'updated'],
      [7, 'third'],
    ],
  )
  assert.equal(search.hasMorePages(), false)
  await search.loadMore()
  assert.equal(calls.length, 2)
  assert.deepEqual(
    calls.map(({ q, sort, order, page }) => ({ q, sort, order, page })),
    [
      { q: 'horario topic:uanl', sort: 'stars', order: 'asc', page: '1' },
      { q: 'horario topic:uanl', sort: 'stars', order: 'asc', page: '2' },
    ],
  )
  await search.freshFetch()
  assert.equal(calls[2].q, 'draft, not submitted topic:uanl')
  assert.equal(calls[2].page, '1')
  assert.equal(calls[2].sort, undefined)
  assert.deepEqual(search.repositories(), [])
  assert.deepEqual(otherPage.repositories(), [])
  assert.equal(otherPage.filters().q, '')
})

test('search blocks concurrent requests and recovers after a GitHub failure', async (t) => {
  const search = useSearch()
  const gate = Promise.withResolvers()
  let calls = 0
  t.mock.method(global, 'fetch', async () => {
    calls++
    if (calls === 1) {
      await gate.promise
      return Response.json({ message: 'Rate limited' }, { status: 403 })
    }
    return Response.json({ total_count: 1, items: [{ id: 13, name: 'recovered' }] })
  })
  const pending = search.freshFetch()
  assert.equal(search.isLoading(), true)
  await search.freshFetch()
  await search.loadMore()
  assert.equal(calls, 1)
  gate.resolve()
  await pending
  assert.equal(search.isLoading(), false)
  assert.equal(search.error(), true)
  await search.freshFetch()
  assert.equal(search.error(), false)
  assert.equal(search.isLoading(), false)
  assert.equal(search.repositories()[0].name, 'recovered')
})

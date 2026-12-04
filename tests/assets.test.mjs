import assert from 'node:assert/strict'
import test from 'node:test'
import { createTestHarness } from 'wrangler'

test('Workers serves the homepage bundle and does not cache a missing chunk as immutable', async (t) => {
  const server = createTestHarness({
    workers: [{ configPath: './wrangler.jsonc', secrets: { GITHUB_TOKEN: '' } }],
  })
  t.after(() => server.close())
  await server.listen()

  const home = await server.fetch('/')
  assert.equal(home.status, 200)
  const chunk = (await home.text()).match(/"(\/_app\/immutable\/[^"\s]+\.js)"/)?.[1]
  assert.ok(chunk, 'Expected a JavaScript bundle in the prerendered homepage')
  const existing = await server.fetch(chunk)
  assert.equal(existing.status, 200)
  assert.match(existing.headers.get('content-type'), /javascript/)

  const missing = await server.fetch('/_app/immutable/chunks/missing.js')
  assert.equal(missing.status, 404)
  assert.equal(missing.headers.get('cache-control'), 'no-store')
})

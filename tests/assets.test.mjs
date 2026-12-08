import assert from 'node:assert/strict'
import test from 'node:test'
import { createTestHarness } from 'wrangler'

test('Workers serves the homepage bundle and does not cache a missing chunk as immutable', async (t) => {
  const server = createTestHarness({
    workers: [{ configPath: './dist/server/wrangler.json', secrets: { GITHUB_TOKEN: '' } }],
  })
  t.after(() => server.close())
  await server.listen()

  const home = await server.fetch('/')
  assert.equal(home.status, 200)
  const html = await home.text()
  assert.match(html, /Repositorios UANL/)
  assert.match(html, /lang="es-419"/)
  const chunk = html.match(/"(\/assets\/[^"\s]+\.js)"/)?.[1]
  assert.ok(chunk, 'Expected a JavaScript bundle in the server-rendered homepage')
  const existing = await server.fetch(chunk)
  assert.equal(existing.status, 200)
  assert.match(existing.headers.get('content-type'), /javascript/)

  const missing = await server.fetch('/assets/missing.js')
  assert.equal(missing.status, 404)
  assert.equal(missing.headers.get('cache-control'), 'no-store')

  for (const path of ['/api/stats', '/api/stats/']) {
    const response = await server.fetch(path)
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), {
      message: 'Repository statistics require a GITHUB_TOKEN secret.',
    })
  }

  const head = await server.fetch('/api/stats', { method: 'HEAD' })
  assert.equal(head.status, 503)
  assert.equal(await head.text(), '')
  const unsupported = await server.fetch('/api/stats', { method: 'POST' })
  assert.equal(unsupported.status, 405)
  assert.equal(unsupported.headers.get('allow'), 'GET, HEAD')
})

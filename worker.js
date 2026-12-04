import app from './.svelte-kit/cloudflare/_worker.js'
export { StatisticsCache } from './src/lib/server/stats.ts'

export default {
  async fetch(request, env, context) {
    const { pathname } = new URL(request.url)
    // Preserve the asset binding's 404 instead of the legacy adapter's immutable 200.
    if (pathname.startsWith('/_app/')) {
      const asset = await env.ASSETS.fetch(request)
      if (asset.status !== 404) return asset
      const missing = new Response(asset.body, asset)
      missing.headers.set('Cache-Control', 'no-store')
      return missing
    }
    if (pathname.replace(/\/$/, '') === '/api/stats') {
      // Ignore legacy adapter cache entries as well as preventing new writes.
      const headers = new Headers(request.headers)
      headers.set('Cache-Control', 'no-cache')
      request = new Request(request, { headers })
    }
    return app.fetch(request, env, context)
  },
}

import handler, { createServerEntry } from '@tanstack/solid-start/server-entry'

export { StatisticsCache } from './lib/server/stats'

export default createServerEntry({
  async fetch(request) {
    const response = await handler.fetch(request)
    if (response.status !== 404) return response
    const missing = new Response(response.body, response)
    missing.headers.set('Cache-Control', 'no-store')
    return missing
  },
})

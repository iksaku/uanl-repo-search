import { createFileRoute } from '@tanstack/solid-router'
import { env } from 'cloudflare:workers'
import { statisticsResponse } from '../../lib/server/stats'

export const Route = createFileRoute('/api/stats')({
  server: {
    handlers: {
      GET: () => statisticsResponse(env),
      ANY: () => new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } }),
    },
  },
})

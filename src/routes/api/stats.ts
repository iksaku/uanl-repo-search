import type { RequestEvent, RequestHandlerOutput } from '@sveltejs/kit'
import { fetchStatistics, STATISTICS_SEARCH, unavailable } from '$lib/server/stats'

export async function get({ platform }: RequestEvent): Promise<RequestHandlerOutput> {
  let response: Response
  if (platform?.env.STATS) {
    try {
      response = await platform.env.STATS.getByName(STATISTICS_SEARCH).fetch('https://statistics/')
    } catch {
      response = unavailable('Repository statistics are temporarily unavailable.')
    }
  } else if (platform) {
    // Never bypass the shared cache on a misconfigured Worker.
    response = unavailable(
      platform.env.GITHUB_TOKEN
        ? 'Repository statistics require a STATS Durable Object binding.'
        : 'Repository statistics require a GITHUB_TOKEN secret.'
    )
  } else if (!process.env.GITHUB_TOKEN) {
    response = unavailable('Repository statistics require a GITHUB_TOKEN secret.')
  } else {
    // Framework-only development has no Durable Objects. Use Wrangler for SWR.
    try {
      response = new Response(JSON.stringify(await fetchStatistics(process.env.GITHUB_TOKEN)), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      })
    } catch {
      response = unavailable('Repository statistics are temporarily unavailable.')
    }
  }

  const headers: Record<string, string> = {}
  response.headers.forEach((value, name) => {
    headers[name] = value
  })
  return {
    status: response.status,
    headers,
    body: await response.json(),
  }
}

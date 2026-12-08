export type Statistics = {
  authors: number
  languages: number
  repositories: number
}

type ApiResponse = {
  errors?: unknown[]
  data?: {
    search: {
      repositoryCount: number
      nodes: {
        owner: { id: string }
        primaryLanguage: { id: string } | null
      }[]
      pageInfo: {
        hasNextPage: boolean
        endCursor: string | null
      }
    }
  }
}

type CachedStatistics = {
  snapshot?: { statistics: Statistics; updatedAt: number }
  refreshAfter: number
  failures: number
}

// The storage and lifecycle contract used by this cache, also exercised by its unit tests.
type CacheContext = {
  storage: {
    get<T>(key: string): Promise<T | undefined>
    put(key: string, value: unknown): Promise<void>
  }
  blockConcurrencyWhile(callback: () => Promise<void>): void
  waitUntil(promise: Promise<void>): void
}

export const STATISTICS_SEARCH = 'topic:uanl is:public'
const FRESH_FOR = 24 * 60 * 60 * 1000
const RETRY_MIN = 60 * 1000
const RETRY_MAX = 60 * 60 * 1000

class GitHubError extends Error {
  retryAt: number

  constructor(response: Response) {
    super('GitHub statistics could not be refreshed.')
    const retryAfter = response.headers.get('retry-after')
    const seconds = Number(retryAfter)
    const reset =
      response.headers.get('x-ratelimit-remaining') === '0'
        ? Number(response.headers.get('x-ratelimit-reset')) * 1000 + 1000
        : 0
    this.retryAt = Math.max(
      reset,
      retryAfter
        ? Number.isFinite(seconds)
          ? Date.now() + seconds * 1000
          : Date.parse(retryAfter) || 0
        : 0,
    )
  }
}

export async function fetchStatistics(token: string): Promise<Statistics> {
  const authors = new Set<string>()
  const languages = new Set<string>()
  let repositories = 0
  let after: string | null = null
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30_000)

  try {
    for (;;) {
      const response = await fetch('https://api.github.com/graphql', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'uanl-repo-search',
        },
        body: JSON.stringify({
          query: `query ($after: String) {
            search(first: 100, after: $after, query: "${STATISTICS_SEARCH}", type: REPOSITORY) {
              repositoryCount
              nodes {
                ... on Repository {
                  owner { id }
                  primaryLanguage { id }
                }
              }
              pageInfo {
                hasNextPage
                endCursor
              }
            }
          }`,
          variables: { after },
        }),
      })

      if (!response.ok) throw new GitHubError(response)
      const result = (await response.json().catch(() => {
        throw new GitHubError(response)
      })) as ApiResponse
      const search = result.data?.search
      // GraphQL can return HTTP 200 with rate-limit errors or partial data.
      if (result.errors?.length || !search) throw new GitHubError(response)

      repositories = search.repositoryCount
      for (const repository of search.nodes) {
        authors.add(repository.owner.id)
        if (repository.primaryLanguage) languages.add(repository.primaryLanguage.id)
      }

      if (!search.pageInfo.hasNextPage) break
      if (
        response.headers.get('x-ratelimit-remaining') === '0' ||
        !search.pageInfo.endCursor ||
        search.pageInfo.endCursor === after
      ) {
        throw new GitHubError(response)
      }
      after = search.pageInfo.endCursor
    }
  } finally {
    clearTimeout(timeout)
  }

  return { authors: authors.size, languages: languages.size, repositories }
}

export function unavailable(message: string, retryAt?: number): Response {
  return new Response(JSON.stringify({ message }), {
    status: 503,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...(retryAt
        ? { 'Retry-After': String(Math.max(1, Math.ceil((retryAt - Date.now()) / 1000))) }
        : {}),
    },
  })
}

export class StatisticsCache {
  private cached: CachedStatistics = { refreshAfter: 0, failures: 0 }
  private refreshing?: Promise<void>
  private context: CacheContext
  private env: { GITHUB_TOKEN?: string }

  constructor(context: CacheContext, env: { GITHUB_TOKEN?: string }) {
    this.context = context
    this.env = env
    context.blockConcurrencyWhile(async () => {
      this.cached = (await context.storage.get<CachedStatistics>('statistics')) || this.cached
    })
  }

  async fetch(): Promise<Response> {
    if (!this.env.GITHUB_TOKEN && !this.cached.snapshot) {
      return unavailable('Repository statistics require a GITHUB_TOKEN secret.')
    }

    if (this.env.GITHUB_TOKEN && Date.now() >= this.cached.refreshAfter && !this.refreshing) {
      this.refreshing = this.refresh().finally(() => {
        this.refreshing = undefined
      })
      this.context.waitUntil(this.refreshing)
    }

    // Only the initial fill waits. Existing snapshots remain usable during refreshes.
    if (!this.cached.snapshot && this.refreshing) await this.refreshing
    const snapshot = this.cached.snapshot
    if (!snapshot) {
      return unavailable(
        'Repository statistics are temporarily unavailable.',
        this.cached.refreshAfter,
      )
    }

    const fresh = Date.now() - snapshot.updatedAt < FRESH_FOR
    return new Response(JSON.stringify(snapshot.statistics), {
      headers: {
        'Content-Type': 'application/json',
        // The Durable Object owns freshness; bypass the adapter's independent edge cache.
        'Cache-Control': fresh ? 'private, max-age=300' : 'private, no-cache',
        ETag: `"${snapshot.updatedAt}"`,
        'X-Stats-Updated-At': new Date(snapshot.updatedAt).toISOString(),
      },
    })
  }

  private async refresh(): Promise<void> {
    const failures = Math.min(this.cached.failures + 1, 7)
    const backoff = Math.min(RETRY_MIN * 2 ** (failures - 1), RETRY_MAX)
    // Persist the retry guard before calling GitHub, including for interrupted refreshes.
    this.cached = { ...this.cached, failures, refreshAfter: Date.now() + backoff }
    await this.context.storage.put('statistics', this.cached)

    let next: CachedStatistics
    try {
      const statistics = await fetchStatistics(this.env.GITHUB_TOKEN!)
      const updatedAt = Date.now()
      next = {
        snapshot: { statistics, updatedAt },
        refreshAfter: updatedAt + FRESH_FOR,
        failures: 0,
      }
    } catch (error) {
      next = {
        ...this.cached,
        refreshAfter: Math.max(
          this.cached.refreshAfter,
          Date.now() + backoff,
          error instanceof GitHubError ? error.retryAt : 0,
        ),
      }
      console.warn(
        'Statistics refresh failed; next eligible retry:',
        new Date(next.refreshAfter).toISOString(),
      )
    }

    await this.context.storage.put('statistics', next)
    this.cached = next
  }
}

export async function statisticsResponse(env: {
  GITHUB_TOKEN?: string
  STATS?: { getByName(name: string): { fetch(url: string): Promise<Response> } }
}): Promise<Response> {
  if (!env.STATS) {
    return unavailable(
      env.GITHUB_TOKEN
        ? 'Repository statistics require a STATS Durable Object binding.'
        : 'Repository statistics require a GITHUB_TOKEN secret.',
    )
  }
  try {
    return await env.STATS.getByName(STATISTICS_SEARCH).fetch('https://statistics/')
  } catch {
    return unavailable('Repository statistics are temporarily unavailable.')
  }
}

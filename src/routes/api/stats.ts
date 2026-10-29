import type { RequestEvent, RequestHandlerOutput } from '@sveltejs/kit'
import { api } from '$lib/util'

type Repository = {
  owner: {
    id: string
  }
  primaryLanguage: {
    id: string
  }
}

type ApiResponse = {
  data: {
    search: {
      repositoryCount: number
      nodes: Repository[]
      pageInfo: {
        hasNextPage: boolean
        endCursor: string | null
      }
    }
  }
}

export async function get({ platform }: RequestEvent): Promise<RequestHandlerOutput> {
  const token = platform ? platform.env.GITHUB_TOKEN : process.env.GITHUB_TOKEN

  if (!token) {
    return {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
      body: { message: 'Repository statistics require a GITHUB_TOKEN secret.' },
    }
  }

  const authors = new Set()
  const languages = new Set()
  let repositories = 0

  let cursor = {
    hasNextPage: false,
    endCursor: null,
  }

  do {
    const {
      data: { search },
    } = await api.post<ApiResponse>(
      'https://api.github.com/graphql',
      {
        query: `query ($after: String) {
          search(first: 100, after: $after, query: "topic:uanl", type: REPOSITORY) {
            repositoryCount
            nodes {
              ... on Repository {
                owner {
                  id
                }
                primaryLanguage {
                  id
                }
              }
            }
            pageInfo {
              hasNextPage
              endCursor
            }
          }
        }`,
        variables: { after: cursor.endCursor },
      },
      {
        Authorization: `Bearer ${token}`,
        'User-Agent': 'uanl-repo-search',
      }
    )

    repositories = search.repositoryCount

    for (const repository of search.nodes) {
      authors.add(repository.owner.id)

      if (repository.primaryLanguage) {
        languages.add(repository.primaryLanguage.id)
      }
    }

    cursor = search.pageInfo
  } while (cursor.hasNextPage)

  return {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=300, s-maxage=86400',
    },
    body: {
      authors: authors.size,
      languages: languages.size,
      repositories,
    },
  }
}

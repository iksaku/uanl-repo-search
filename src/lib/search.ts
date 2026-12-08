import { createSignal } from 'solid-js'
import { api } from './util.ts'

export type Repository = {
  id: number
  name: string
  full_name: string
  description: string | null
  owner: { login: string; avatar_url: string }
  html_url: string
  stargazers_count: number
  language?: string | null
  license?: { spdx_id: string } | null
}

type Filters = { q: string; sort?: string; order?: string }
type ApiResponse = { total_count: number; items: Repository[] }
const perPage = 100

// Each mounted page owns its search; no mutable state is shared across SSR requests.
export function useSearch() {
  const [filters, setFilters] = createSignal<Filters>({ q: '' })
  const [repositories, setRepositories] = createSignal<Repository[]>([])
  const [isLoading, setLoading] = createSignal(false)
  const [error, setError] = createSignal(false)
  const [currentPage, setCurrentPage] = createSignal(0)
  const [totalPages, setTotalPages] = createSignal(0)
  let activeFilters: Filters = { q: '' }

  async function fetchRepositories(page: number) {
    setLoading(true)
    setError(false)
    try {
      const response = await api.get<ApiResponse>('https://api.github.com/search/repositories', {
        ...activeFilters,
        q: `${activeFilters.q} topic:uanl`.trim(),
        page,
        per_page: perPage,
      })
      const merged = new Map(repositories().map((repo) => [repo.id, repo]))
      response.items.forEach((repo) => merged.set(repo.id, repo))
      setRepositories([...merged.values()])
      setCurrentPage(page)
      setTotalPages(Math.ceil(response.total_count / perPage))
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  async function freshFetch() {
    if (isLoading()) return
    activeFilters = { ...filters() }
    setRepositories([])
    setCurrentPage(0)
    setTotalPages(0)
    await fetchRepositories(1)
  }

  const hasMorePages = () => currentPage() < totalPages()
  async function loadMore() {
    if (isLoading() || !hasMorePages()) return
    await fetchRepositories(currentPage() + 1)
  }

  return { filters, setFilters, repositories, isLoading, error, hasMorePages, freshFetch, loadMore }
}

export type Search = ReturnType<typeof useSearch>

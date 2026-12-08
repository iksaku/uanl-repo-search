import type { Search } from '../lib/search'

export default function Filters(props: { search: Search }) {
  return (
    <form
      class="grid gap-x-8 gap-y-4 md:grid-cols-2 text-blue-900"
      onSubmit={(event) => {
        event.preventDefault()
        void props.search.freshFetch()
      }}
    >
      <input
        value={props.search.filters().q}
        onInput={(event) =>
          props.search.setFilters((old) => ({ ...old, q: event.currentTarget.value }))
        }
        class="w-full md:max-w-lg bg-gray-100 focus:bg-white placeholder-blue-900 placeholder-opacity-80 border-blue-900 rounded-lg"
        type="search"
        placeholder="Buscar Repositorios"
        aria-label="Buscar Repositorios"
      />
      <label class="min-w-0 flex items-center justify-between md:justify-end space-x-2">
        <span class="whitespace-nowrap">Ordenar por</span>
        <select
          disabled={props.search.isLoading()}
          onChange={(event) => {
            const [sort, order] = event.currentTarget.value.split(':')
            props.search.setFilters((old) => ({ ...old, sort, order }))
            void props.search.freshFetch()
          }}
          class="min-w-0 bg-gray-100 focus:bg-white border-blue-900 rounded-lg truncate pl-2 md:pl-4 py-2"
        >
          <option value="">Mejor resultado</option>
          <option value="stars:desc">Más estrellas</option>
          <option value="stars:asc">Menos estrellas</option>
          <option value="forks:desc">Más copias (Forks)</option>
          <option value="forks:asc">Menos copias (Forks)</option>
          <option value="updated:desc">Actualizaciones recientes</option>
          <option value="updated:asc">Actualizaciones menos recientes</option>
        </select>
      </label>
    </form>
  )
}

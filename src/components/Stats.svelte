<script>
  import { onMount } from 'svelte'

  let stats = null
  let updatedAt = null
  let now = Date.now()
  let pending = true

  const relativeTime = new Intl.RelativeTimeFormat('es', { numeric: 'always' })

  function ageLabel(date, currentTime) {
    const minutes = Math.floor(Math.max(0, currentTime - date.getTime()) / 60_000)
    if (minutes < 1) return 'hace menos de un minuto'
    if (minutes < 60) return relativeTime.format(-minutes, 'minute')
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return relativeTime.format(-hours, 'hour')
    return relativeTime.format(-Math.floor(hours / 24), 'day')
  }

  async function fetchStats(signal) {
    try {
      const response = await fetch('/api/stats', { signal })
      if (!response.ok) throw new Error('Statistics unavailable')
      stats = await response.json()
      const timestamp = response.headers.get('X-Stats-Updated-At')
      const date = timestamp ? new Date(timestamp) : null
      updatedAt = date && Number.isFinite(date.getTime()) ? date : null
      now = Date.now()
    } catch {
      stats = null
    } finally {
      pending = false
    }
  }

  onMount(() => {
    const controller = new AbortController()
    fetchStats(controller.signal)
    // Update the displayed age, not the statistics or the GitHub API.
    const timer = setInterval(() => (now = Date.now()), 60_000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  })
</script>

<section
  class="max-w-screen-xl px-4 sm:px-6 lg:px-8 mx-auto -mt-16"
  aria-label="Estadísticas de GitHub"
>
  <div class="max-w-4xl mx-auto bg-white rounded-lg shadow-lg overflow-hidden">
    <dl
      class="sm:grid sm:grid-cols-3 sm:divide-x divide-y sm:divide-y-0"
      aria-busy={pending}
      aria-describedby="stats-status"
    >
      <!-- Repositories -->
      <div
        class="flex sm:flex-col items-center justify-center text-center p-4 sm:p-6 space-x-2 sm:space-x-0 sm:space-y-2"
        class:animate-pulse={pending}
      >
        <dd class="text-blue-700 text-2xl sm:text-4xl font-medium">
          {stats?.repositories ?? '—'}
        </dd>
        <dt class="text-gray-500 font-medium sm:capitalize">repositorios</dt>
      </div>

      <!-- Languages -->
      <div
        class="flex sm:flex-col items-center justify-center text-center p-4 sm:p-6 space-x-2 sm:space-x-0 sm:space-y-2"
        class:animate-pulse={pending}
      >
        <dd class="text-blue-700 text-2xl sm:text-4xl font-medium">
          {stats?.languages ?? '—'}
        </dd>
        <dt class="text-gray-500 font-medium sm:capitalize">lenguajes</dt>
      </div>

      <!-- Authors -->
      <div
        class="flex sm:flex-col items-center justify-center text-center p-4 sm:p-6 space-x-2 sm:space-x-0 sm:space-y-2"
        class:animate-pulse={pending}
      >
        <dd class="text-blue-700 text-2xl sm:text-4xl font-medium">
          {stats?.authors ?? '—'}
        </dd>
        <dt class="text-gray-500 font-medium sm:capitalize">autores</dt>
      </div>
    </dl>
    <p
      id="stats-status"
      role="status"
      class="border-t border-gray-100 px-4 py-3 text-center text-sm text-gray-600"
    >
      {#if pending}
        Cargando estadísticas de GitHub…
      {:else if !stats}
        Estadísticas no disponibles. La búsqueda de repositorios sigue funcionando.
      {:else if updatedAt}
        Última actualización de GitHub:
        <time datetime={updatedAt.toISOString()}>{ageLabel(updatedAt, now)}</time>.
      {:else}
        Estadísticas de GitHub. Fecha de actualización no disponible.
      {/if}
    </p>
  </div>
</section>

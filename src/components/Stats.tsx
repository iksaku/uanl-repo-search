import { For, Show, createSignal, onCleanup, onMount } from 'solid-js'
import type { Statistics } from '../lib/server/stats'

const relativeTime = new Intl.RelativeTimeFormat('es', { numeric: 'always' })
function ageLabel(date: Date, currentTime: number) {
  const minutes = Math.floor(Math.max(0, currentTime - date.getTime()) / 60_000)
  if (minutes < 1) return 'hace menos de un minuto'
  if (minutes < 60) return relativeTime.format(-minutes, 'minute')
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return relativeTime.format(-hours, 'hour')
  return relativeTime.format(-Math.floor(hours / 24), 'day')
}

export default function Stats() {
  const [stats, setStats] = createSignal<Statistics | null>(null)
  const [updatedAt, setUpdatedAt] = createSignal<Date | null>(null)
  const [now, setNow] = createSignal(Date.now())
  const [pending, setPending] = createSignal(true)

  onMount(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await fetch('/api/stats', { signal: controller.signal })
        if (!response.ok) throw new Error('Statistics unavailable')
        setStats((await response.json()) as Statistics)
        const timestamp = response.headers.get('X-Stats-Updated-At')
        const date = timestamp ? new Date(timestamp) : null
        setUpdatedAt(date && Number.isFinite(date.getTime()) ? date : null)
        setNow(Date.now())
      } catch {
        setStats(null)
      } finally {
        setPending(false)
      }
    })()
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    onCleanup(() => {
      controller.abort()
      clearInterval(timer)
    })
  })

  return (
    <section
      class="max-w-screen-xl px-4 sm:px-6 lg:px-8 mx-auto -mt-16"
      aria-label="Estadísticas de GitHub"
    >
      <div class="max-w-4xl mx-auto bg-white rounded-lg shadow-lg overflow-hidden">
        <dl
          class="sm:grid sm:grid-cols-3 sm:divide-x divide-y sm:divide-y-0"
          aria-busy={pending()}
          aria-describedby="stats-status"
        >
          <For
            each={[
              { key: 'repositories' as const, label: 'repositorios' },
              { key: 'languages' as const, label: 'lenguajes' },
              { key: 'authors' as const, label: 'autores' },
            ]}
          >
            {(item) => (
              <div
                class="flex sm:flex-col items-center justify-center text-center p-4 sm:p-6 space-x-2 sm:space-x-0 sm:space-y-2"
                classList={{ 'animate-pulse': pending() }}
              >
                <dd class="text-blue-700 text-2xl sm:text-4xl font-medium">
                  {stats()?.[item.key] ?? '—'}
                </dd>
                <dt class="text-gray-500 font-medium sm:capitalize">{item.label}</dt>
              </div>
            )}
          </For>
        </dl>
        <p
          id="stats-status"
          role="status"
          class="border-t border-gray-100 px-4 py-3 text-center text-sm text-gray-600"
        >
          <Show when={!pending()} fallback="Cargando estadísticas de GitHub…">
            <Show
              when={stats()}
              fallback="Estadísticas no disponibles. La búsqueda de repositorios sigue funcionando."
            >
              <Show
                when={updatedAt()}
                fallback="Estadísticas de GitHub. Fecha de actualización no disponible."
              >
                {(date) => (
                  <>
                    Última actualización de GitHub:{' '}
                    <time datetime={date().toISOString()}>{ageLabel(date(), now())}</time>.
                  </>
                )}
              </Show>
            </Show>
          </Show>
        </p>
      </div>
    </section>
  )
}

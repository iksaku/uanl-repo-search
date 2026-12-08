import { createFileRoute } from '@tanstack/solid-router'
import { For, Show, onCleanup, onMount } from 'solid-js'
import Filters from '../components/Filters'
import RepoCard from '../components/RepoCard'
import Stats from '../components/Stats'
import { Spinner } from '../components/Icons'
import { useSearch } from '../lib/search'
import logo from '../assets/logo.svg'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  const search = useSearch()
  let sentinel!: HTMLSpanElement
  onMount(() => {
    void search.freshFetch()
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void search.loadMore()
    })
    observer.observe(sentinel)
    onCleanup(() => observer.disconnect())
  })

  return (
    <main class="pb-8">
      <div class="bg-blue-900 py-16 sm:pb-24">
        <div class="text-center px-4 sm:px-6 lg:px-8 pb-10 space-y-4">
          <div class="w-full flex items-center justify-center">
            <img src={logo} alt="" class="h-56 w-56" />
          </div>
          <h1 class="text-white text-4xl sm:text-5xl lg:text-6xl font-semibold">
            Repositorios UANL
          </h1>
          <div class="max-w-xl text-blue-200 space-y-4 mx-auto">
            <p class="text-lg sm:text-xl">
              Descubre proyectos creados por alumnos y docentes de la{' '}
              <a
                href="https://uanl.mx"
                class="hocus:text-blue-500 border-b border-blue-300 hocus:border-blue-600"
                target="_blank"
                rel="noopener"
              >
                Universidad Autónoma de Nuevo León
              </a>
            </p>
            <div>
              <a
                href="https://github.com/iksaku/uanl-repo-search"
                class="hocus:text-blue-500 border-b border-blue-300 hocus:border-blue-600"
                target="_blank"
                rel="noopener"
              >
                Contribuye en Github
              </a>
            </div>
          </div>
        </div>
      </div>
      <Stats />
      <div class="pt-8 sm:pt-16 px-4 sm:px-6 lg:px-8 space-y-8">
        <Filters search={search} />
        <div class="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
          <For each={search.repositories()}>
            {(repository) => <RepoCard repository={repository} />}
          </For>
        </div>
        <Show when={search.error()}>
          <p role="alert" class="text-center text-blue-900">
            No se pudieron cargar los repositorios.{' '}
            <button class="underline" onClick={() => void search.freshFetch()}>
              Reintentar
            </button>
          </p>
        </Show>
        <span ref={sentinel} class="block h-px" aria-hidden="true" />
        <Show when={search.isLoading()}>
          <div
            class="flex items-center justify-center"
            role="status"
            aria-label="Cargando repositorios"
          >
            <Spinner class="w-12 h-12 text-blue-900" />
          </div>
        </Show>
      </div>
    </main>
  )
}

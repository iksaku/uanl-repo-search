import { HeadContent, Scripts, createRootRoute } from '@tanstack/solid-router'
import { HydrationScript } from 'solid-js/web'
import type { JSX } from 'solid-js'
import appCss from '../assets/app.css?url'
import logo from '../assets/logo.svg'

const description =
  'Descubre proyectos creados por alumnos y docentes de la Universidad Autónoma de Nuevo León'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charset: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'UANL Repo Search' },
      { name: 'description', content: description },
      { property: 'og:title', content: 'UANL Repo Search' },
      { property: 'og:description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:image', content: logo },
      { name: 'twitter:card', content: 'summary' },
      { name: 'twitter:site', content: '@iksaku2' },
      { name: 'twitter:creator', content: '@iksaku2' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', type: 'image/svg+xml', href: logo },
    ],
  }),
  shellComponent: (props: { children: JSX.Element }) => (
    <html lang="es-419">
      <head>
        <HydrationScript />
        <HeadContent />
      </head>
      <body class="min-h-screen bg-slate-200">
        {props.children}
        <Scripts />
      </body>
    </html>
  ),
})

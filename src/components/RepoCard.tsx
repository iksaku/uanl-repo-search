import { Show } from 'solid-js'
import type { Repository } from '../lib/search'
import { Icon } from './Icons'

export default function RepoCard(props: { repository: Repository }) {
  return (
    <article class="flex flex-col justify-between bg-white rounded-lg shadow hover:shadow-xl divide-y overflow-hidden transform ease-out duration-200 hover:-translate-y-1">
      <a
        href={props.repository.html_url}
        class="relative block p-4 sm:p-6 group"
        target="_blank"
        rel="noopener"
      >
        <div class="flex flex-col space-y-2">
          <img
            class="w-14 h-14 rounded-full"
            src={props.repository.owner.avatar_url}
            alt="Author's Avatar"
          />
          <h2 class="text-gray-900 text-xl overflow-hidden overflow-ellipsis">
            {props.repository.name}
          </h2>
          <Show when={props.repository.description}>
            <p class="text-gray-700 group-hover:text-gray-900 line-clamp-3 transition-colors ease-out duration-200">
              {props.repository.description}
            </p>
          </Show>
        </div>
        <div class="fixed right-0 top-0 p-4">
          <Icon
            name="external"
            class="opacity-0 group-hover:opacity-100 w-6 h-6 text-gray-500 transition-opacity ease-out duration-200"
          />
        </div>
      </a>
      <div class="grid grid-cols-3 bg-gray-100 text-gray-500 text-xs sm:text-sm font-semibold divide-x">
        <div class="flex items-center justify-center hover:bg-gray-200 hover:text-gray-900 p-4 sm:p-6 space-x-1 group">
          <Icon name="code" class="flex-shrink-0 w-4 sm:w-5 h-4 sm:h-5 group-hover:text-blue-500" />
          <span classList={{ italic: !props.repository.language }}>
            {props.repository.language ?? 'N/A'}
          </span>
        </div>
        <a
          class="flex items-center justify-center hover:bg-gray-200 hover:text-gray-900 p-4 sm:p-6 space-x-1 group"
          href={`${props.repository.html_url}/stargazers`}
          target="_blank"
          rel="noopener"
        >
          <Icon
            name="star"
            class="flex-shrink-0 w-4 sm:w-5 h-4 sm:h-5 group-hover:text-amber-600"
          />
          <span>{props.repository.stargazers_count}</span>
        </a>
        <div class="flex items-center justify-center hover:bg-gray-200 hover:text-gray-900 p-4 sm:p-6 space-x-1 group">
          <Icon name="scale" class="flex-shrink-0 w-4 sm:w-5 h-4 sm:h-5" />
          <span
            classList={{
              italic: !props.repository.license,
              'group-hover:text-gray-500': !props.repository.license,
            }}
          >
            {props.repository.license?.spdx_id ?? 'N/A'}
          </span>
        </div>
      </div>
    </article>
  )
}

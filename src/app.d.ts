/// <reference types="@sveltejs/kit" />

// See https://kit.svelte.dev/docs/types#the-app-namespace
// for information about these interfaces
declare namespace App {
  interface Platform {
    env: {
      GITHUB_TOKEN?: string
      STATS?: {
        getByName(name: string): { fetch(url: string): Promise<Response> }
      }
    }
  }
}

import adapter from '@sveltejs/adapter-cloudflare'
import path from 'path'

import DotEnv from './plugins/dotenv.js'

/** @type {import('@sveltejs/kit').Config} */
const config = {
  kit: {
    adapter: adapter(),

    prerender: {
      default: true,
    },

    vite: () => {
      return {
        resolve: {
          alias: {
            $assets: path.resolve('./src/assets'),
            $components: path.resolve('./src/components'),
          },
        },

        plugins: [DotEnv()],
      }
    },
  },
}

export default config

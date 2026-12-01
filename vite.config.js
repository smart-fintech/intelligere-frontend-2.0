import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

import { S3_DEV_PROXY_PATH, S3_FILES_ORIGIN } from './src/Config/s3DevProxy.js'

/**
 * Development only: rebuilds the pre-bundled dependencies if they vanish while
 * the server is running.
 *
 * node_modules/.vite/deps is shared by everything that starts Vite here. Another
 * Vite on this project with different settings (a test script, say) deletes it
 * and rebuilds it; stopped midway, it leaves the folder gone. This server never
 * notices: what it has already loaded is still served from memory, so the app
 * looks fine, but the first request for anything else - the PDF renderer, which
 * is only loaded when a PDF is made - finds no file and gets a 504 "Outdated
 * Optimize Dep", which the browser reports as "Failed to fetch dynamically
 * imported module". Reloading cannot help, only a restart does, so this does it:
 * the deps are rebuilt, the page reloads, and the next try works.
 *
 * A 504 alone is normal (Vite sends it while it re-bundles, with the folder
 * there), so the folder's metadata being gone is what is checked.
 */
function restoreLostDepsCache() {
  return {
    name: 'restore-lost-deps-cache',
    apply: 'serve',
    configureServer(server) {
      const metadata = path.join(server.config.cacheDir, 'deps', '_metadata.json')
      let restarting = false

      server.middlewares.use((req, res, next) => {
        res.on('finish', () => {
          if (res.statusCode !== 504 || restarting || existsSync(metadata)) return
          restarting = true
          server.config.logger.warn('Pre-bundled dependencies are gone from disk - restarting to rebuild them.')
          server.restart(true)
        })
        next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // The third argument is the prefix filter. '' means "load everything",
  // including variables WITHOUT the VITE_ prefix - which is the point: those
  // are readable here, in Node, but are never put into the browser bundle.
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '')

  return {
    plugins: [
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      tailwindcss(),
      restoreLostDepsCache(),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },

    /**
     * Pre-bundled when the dev server starts. The invoice PDF renderer is only
     * import()-ed when a PDF is first made; found that late, `npm run dev`
     * would re-bundle and reload the page mid-way - losing the invoice being
     * typed. (Development only: a production build bundles it as usual.)
     */
    optimizeDeps: {
      include: ['@react-pdf/renderer'],
    },

    /**
     * Vite only hands VITE_-prefixed variables to the browser. The Cashfree
     * environment keeps the name REACT_APP_CASHFREE_ENV (sandbox | production),
     * so that ONE variable is passed through here - read in Config/env.js.
     * Nothing else with the REACT_APP_ prefix reaches the bundle.
     */
    define: {
      'import.meta.env.REACT_APP_CASHFREE_ENV': JSON.stringify(env.REACT_APP_CASHFREE_ENV ?? ''),
    },

    /* -------------------------------------------------------------- */
    /* Dev-only proxies                                               */
    /* -------------------------------------------------------------- */
    server: {
      proxy: {
        /**
         * FILES ON S3 - DEVELOPMENT ONLY.
         *
         * The bucket sends no CORS headers, so a page may not read its files,
         * which is what saving one under its own name takes (saveFileFromUrl
         * in Utils/fileDownload). A built site has no such proxy: there the
         * bucket itself must allow the site's origin (a GET rule in its CORS
         * settings). Once it does, this is no longer used here either.
         */
        [S3_DEV_PROXY_PATH]: {
          target: S3_FILES_ORIGIN,
          changeOrigin: true,
          rewrite: (path) => path.slice(S3_DEV_PROXY_PATH.length),
        },

        /**
         * THE GST LOOKUP - DEVELOPMENT ONLY.
         *
         * The browser refuses to hand us Alankit's reply because that server
         * sends no Access-Control-Allow-Origin header:
         *
         *   Access to XMLHttpRequest ... has been blocked by CORS policy
         *
         * There is nothing the front-end code can do about that - the header
         * has to come from THEIR server. What we can do is stop the browser
         * making a cross-origin request at all: the page calls /gst-api on
         * our own dev server, and Vite (Node, where CORS does not apply)
         * forwards it to Alankit and passes the answer back.
         *
         * The subscription key is added HERE rather than in the app, so it
         * stays out of the JavaScript bundle. That is why it is read from
         * GST_SUBSCRIPTION_KEY and not VITE_GST_SUBSCRIPTION_KEY - Vite only
         * bundles the VITE_ ones.
         *
         * ------------------------------------------------------------
         * THIS ONLY WORKS IN `npm run dev`
         * ------------------------------------------------------------
         * A built site has no Vite server in front of it, so the same call
         * from production would be blocked again. Before deploying, put the
         * lookup behind our own backend - the old Django GstDetails view
         * already does exactly this - and point VITE_GST_LOOKUP_URL at it.
         * See Services/gstService, which handles that endpoint's response
         * shape as well as this one.
         */
        '/gst-api': {
          target: env.GST_UPSTREAM_URL || 'https://gsp.alankitgst.com',
          changeOrigin: true,
          secure: true,
          rewrite: (path) => path.replace(/^\/gst-api/, ''),
          headers: env.GST_SUBSCRIPTION_KEY
            ? { 'Ocp-Apim-Subscription-Key': env.GST_SUBSCRIPTION_KEY }
            : {},
        },
      },
    },
  }
})

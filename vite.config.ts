/// <reference types="vitest/config" />
import { execSync } from 'node:child_process'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { availableParallelism } from 'node:os'
import { chunks, pageFiles } from './vite.chunks.ts'

/**
 * One id per build, so a running tab can tell whether the deployed site has moved
 * on from the bundle it loaded (see src/services/updateWatch.ts).
 *
 * The id only has to DIFFER between deploys; nothing reads its meaning. Order of
 * preference: an explicit BUILD_ID env var, the git commit (stable across the
 * three vite processes `npm run build` runs: client, SSR, prerender), and finally
 * a timestamp for a checkout with no git, which is what the App Platform build
 * may be. The timestamp still works because the client build is one process:
 * the value baked into the bundle and the value written to version.json always
 * come from the same call.
 */
function resolveBuildId(): string {
  if (process.env.BUILD_ID) return process.env.BUILD_ID
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    return Date.now().toString(36)
  }
}

const BUILD_ID = resolveBuildId()
const VERSION_FILE = 'version.json'
/**
 * `plan_pages`: this site has a page per Library plan (/app/plans/<id>). The API's
 * /post/<id> page reads it before sending anyone there, since the API can go live
 * minutes before the site does (its templates/share/link_preview.html).
 */
const versionBody = JSON.stringify({ build: BUILD_ID, plan_pages: true })

/**
 * Publishes the build id two ways: as the `__BUILD_ID__` constant the bundle is
 * compiled with (`define` below), and as /version.json next to the bundle, which
 * the deployed app polls. The file is emitted by the CLIENT build only; the SSR
 * build has no public output. The dev server answers the same URL with the same
 * id, so a local session never sees a "new version" toast and a missing file
 * never falls through to the SPA catch-all.
 */
function buildVersionPlugin(): Plugin {
  let isSsrBuild = false
  return {
    name: 'build-version',
    configResolved(config) {
      isSsrBuild = Boolean(config.build.ssr)
    },
    generateBundle() {
      if (isSsrBuild) return
      this.emitFile({ type: 'asset', fileName: VERSION_FILE, source: versionBody })
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== `/${VERSION_FILE}`) return next()
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(versionBody)
      })
    },
  }
}

/**
 * Where a gallery post opens in the app: backend gallery.app_path(), by the
 * post's kind. A post the API won't show (hidden, private, unknown, or no API
 * running) goes to the gallery, which says it isn't available, as the deployed
 * link does.
 */
async function postAppPath(apiUrl: string | undefined, id: string): Promise<string> {
  try {
    const response = await fetch(`${apiUrl}/gallery/posts/${id}`)
    if (response.ok) {
      const { kind, event } = (await response.json()) as {
        kind: string
        event: { kind: string; id: number }
      }
      if (kind === 'plan') return `/app/plans/${id}`
      const on = `/app/pvp?event=${event.kind}-${event.id}`
      return kind === 'pvp_guide' ? `${on}&guides=community&guide=${id}` : `${on}&view=gallery&post=${id}`
    }
  } catch {
    // Falls through to the gallery.
  }
  return `/app/pvp?view=gallery&post=${id}`
}

/**
 * A shared plan's link is /plan/<id> (src/utils/appRoutes.ts sharedPlanLinkPath),
 * a guide's is /guide/cm-21 (guideLinkPath), a Timeline banner's /banner/73
 * (bannerLinkPath), a FAQ question's /help/<slug> (faqQuestionLinkPath) and a
 * gallery post's /post/<id> (galleryShareUrl).
 * Deployed, ingress rules send them to the API, which serves the link-preview
 * page and moves people on to /app/<id>, /app/pvp?event=cm-21,
 * /app/timeline?focus=banner-73 or /faq#<slug>. The dev server has no such rules, so
 * without this a link copied locally would render NotFound. It skips the
 * preview (no crawler can reach localhost anyway) and goes straight there.
 * A post's page depends on its kind and event, so that one asks the API first.
 * Dev only: the build has no server to hook.
 */
function sharedPlanLinkPlugin(): Plugin {
  return {
    name: 'shared-plan-link',
    configureServer(server) {
      const apiUrl: string | undefined = server.config.env.VITE_API_URL
      server.middlewares.use((req, res, next) => {
        const [path, query = ''] = (req.url ?? '').split('?')
        const plan = path.match(/^\/plan\/([A-Za-z0-9]{8})\/?$/)
        const guide = path.match(/^\/guide\/((?:cm|loh)-\d+)\/?$/)
        const banner = path.match(/^\/banner\/(\d+)\/?$/)
        const help = path.match(/^\/help\/([A-Za-z0-9_-]+)\/?$/)
        const post = path.match(/^\/post\/([A-Za-z0-9]{8})\/?$/)
        const style = new URLSearchParams(query).get('style')
        const redirect = (to: string) => {
          res.statusCode = 302
          res.setHeader('Location', to)
          res.end()
        }
        let location: string
        if (plan) location = `/app/${plan[1]}`
        else if (guide) location = `/app/pvp?event=${guide[1]}${style ? `&style=${encodeURIComponent(style)}` : ''}`
        else if (banner) location = `/app/timeline?focus=banner-${banner[1]}`
        else if (help) location = `/faq#${help[1]}`
        else if (post) return void postAppPath(apiUrl, post[1]).then(redirect)
        else return next()
        redirect(location)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ isSsrBuild }) => ({
  // The server's build is run once and thrown away: nothing to gather there.
  build: { rollupOptions: { output: isSsrBuild ? {} : chunks } },
  plugins: [react(), tailwindcss(), buildVersionPlugin(), pageFiles(), sharedPlanLinkPlugin()],
  define: {
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    // Vitest's default is one worker per CPU core: 23 on a 24-core machine, at 200
    // to 400 MB each. A few runs at once then use up all the memory. CI has fewer cores.
    maxWorkers: Math.min(6, Math.max(1, availableParallelism() - 1)),
  },
}))

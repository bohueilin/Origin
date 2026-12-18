import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, mergeConfig, type Plugin } from 'vite'
import baseConfig from './vite.config.ts'
import { DEJAVU_FACES, DEJAVU_URL, findDejaVuSans, forcedFontFromEnv, forcedFontHeadTags, type ForcedFont } from './scripts/forced-font.ts'

// The dev server of the fallback-font check (`npm run test:e2e:fonts`; scripts/forced-font.ts
// says what the check is). It is vite.config.ts with three differences:
//
//   1. one font rule is put first in the <head> of every page it serves;
//   2. it watches no files, so nothing can restart it or reload a page under a test;
//   3. it has its own port and its own dependency cache, apart from the suite's servers.
//
// It is a dev server and not a build because two listed specs (motion, proving-ground-
// fallback-type) intercept a source module, which only a dev server serves.

function forcedFont(font: ForcedFont): Plugin {
  // Read once, when the server starts: the DejaVu Sans pass carries the font's bytes.
  const tags = forcedFontHeadTags(font)
  return {
    name: 'origin-forced-font',
    configResolved(config) {
      // A file watcher restarted the first version of this check under four tests (the
      // record: "the font check's server restarted under four tests"). Refuse to start with one.
      if (config.server.watch !== null) throw new Error('vite.fonts.config.ts: the file watcher is on (server.watch is not null). The font check must not watch files.')
    },
    configureServer(server) {
      if (font.key !== 'dejavu') return
      const { dir } = findDejaVuSans()
      server.middlewares.use((req, res, next) => {
        const face = DEJAVU_FACES.find((f) => req.url === DEJAVU_URL + f.file)
        if (!face) return next()
        res.setHeader('Content-Type', 'font/ttf')
        createReadStream(join(dir, face.file)).pipe(res)
      })
    },
    // No `order`: this runs after Vite's own HTML step, so Vite never parses the font's bytes.
    transformIndexHtml: () => tags,
  }
}

export default defineConfig(async (env) => {
  const font = forcedFontFromEnv()
  const base = await (typeof baseConfig === 'function' ? baseConfig(env) : baseConfig)
  const config = mergeConfig(base, {
    plugins: [forcedFont(font)],
    cacheDir: 'node_modules/.vite-e2e-fonts',
    server: { port: font.port, strictPort: true },
  })
  // By assignment: mergeConfig skips an override that is null and would leave the watcher on.
  config.server.watch = null
  return config
})

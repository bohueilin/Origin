// Release 8, M18.2: the built /proving-ground links App.css before the page's own sheet
// (floorPlayback.css), whose rules override it on ties. The order follows the build's chunk
// graph, which the lazily loaded 3D scene can change, so this reads it from dist/ after a build.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const dist = new URL('../dist/', import.meta.url)

test('the built /proving-ground links App.css before the page sheet that overrides it', () => {
  const html = readFileSync(new URL('proving-ground.html', dist), 'utf8')
  const sheets = [...html.matchAll(/<link rel="stylesheet"[^>]*href="\/([^"]+\.css)"/g)]
    .map(([, href]) => readFileSync(new URL(href, dist), 'utf8'))
  const app = sheets.findIndex((css) => /(^|\})\.pg3d-canvas\{/.test(css))
  const page = sheets.findIndex((css) => css.includes('.pg3d .pg3d-canvas{'))
  assert.ok(app >= 0 && page >= 0, `found both sheets among ${sheets.length} links`)
  assert.ok(app < page, `App.css is link ${app + 1}, the page sheet link ${page + 1}`)
})

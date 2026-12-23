// A tiny static server for the BUILT site (dist/) that applies dist/_headers through the same model
// the build uses (scripts/lib/pagesHeaders.mjs), so the script-policy tests run against the policy
// that ships. Pretty URLs as the host serves them: /page serves page.html, /page.html and /page/
// redirect (308) to /page, a percent-encoded path is decoded to find the file, and headers are
// matched on the path as requested. Unknown paths get 404.html with status 404.
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { headersFor, parseHeaders } from '../../scripts/lib/pagesHeaders.mjs'

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url))
const PORT = Number(process.env.PORT ?? 5297)
const rules = parseHeaders(readFileSync(join(DIST, '_headers'), 'utf8'))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.vtt': 'text/vtt' }

const file = (path) => {
  const full = normalize(join(DIST, path))
  return full.startsWith(DIST) && existsSync(full) && statSync(full).isFile() ? full : null
}

createServer((req, res) => {
  const raw = new URL(req.url, 'http://localhost').pathname
  let path
  try { path = decodeURIComponent(raw) } catch { res.writeHead(400).end(); return }
  const send = (status, extra, body = '') => {
    const headers = { ...extra }
    for (const [name, values] of headersFor(rules, raw)) headers[name] = values.join(', ')
    res.writeHead(status, headers).end(req.method === 'HEAD' ? '' : body)
  }
  const clean = path.replace(/(\/index)?\.html$/, '').replace(/(.)\/+$/, '$1') || '/'
  if (clean !== path && file(`${clean === '/' ? '/index' : clean}.html`)) return send(308, { location: clean })
  const found = file(path === '/' ? '/index.html' : path) ?? file(`${path}.html`)
  if (!found) return send(404, { 'content-type': TYPES['.html'] }, readFileSync(join(DIST, '404.html')))
  send(200, { 'content-type': TYPES[extname(found)] ?? 'application/octet-stream' }, readFileSync(found))
}).listen(PORT, '127.0.0.1', () => console.log(`csp static server: dist/ on http://127.0.0.1:${PORT}`))

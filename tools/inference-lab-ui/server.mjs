#!/usr/bin/env node
// inference-lab-ui: a local, read-only viewer for one evaluation bundle. It verifies the files
// named on its command line once, with the lab's own verifier, and serves the result as plain HTML
// on loopback. It answers GET and HEAD only, makes no network request, writes no file and has no
// way to start a run.
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseOptions } from '../inference-lab/lib/cli.mjs'
import { MAX_ATTESTATION_BYTES, MAX_BUNDLE_BYTES } from '../inference-lab/lib/record.mjs'
import { renderPage } from './pages.mjs'
import { buildView } from './view.mjs'

const DEFAULT_PORT = 4610
const MAX_PLAN_BYTES = 1024 * 1024
const CSS = readFileSync(new URL('./app.css', import.meta.url))
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="#202e25"/><circle cx="8" cy="8" r="3.5" fill="none" stroke="#f4f6ee" stroke-width="1.5"/></svg>'
// No script, no inline style, no frame, no other origin.
const HEADERS = {
  'content-security-policy': "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store',
}

/** Serves one view on 127.0.0.1. Resolves with the listening server; port 0 picks a free port. */
export function serve(view, port) {
  const server = createServer((req, res) => {
    const send = (status, type, body, extra = {}) => {
      res.writeHead(status, { ...HEADERS, 'content-type': type, ...extra })
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    // Loopback by name as well as by socket, so a page on another origin cannot reach this
    // server by pointing its own hostname at 127.0.0.1.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return send(421, 'text/plain; charset=utf-8', 'This viewer answers on loopback only.')
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain; charset=utf-8', 'Read-only: GET and HEAD.', { allow: 'GET, HEAD' })
    // A request line such as `//` is not a URL; answer it rather than throw.
    const url = URL.parse(req.url, 'http://127.0.0.1')
    if (!url) return send(400, 'text/plain; charset=utf-8', 'Not a valid address.')
    if (url.pathname === '/app.css') return send(200, 'text/css; charset=utf-8', CSS)
    if (url.pathname === '/favicon.svg') return send(200, 'image/svg+xml', ICON)
    if (url.pathname === '/api/view.json') return send(200, 'application/json; charset=utf-8', JSON.stringify(view))
    const page = renderPage(view, url)
    send(page.status, 'text/html; charset=utf-8', page.html)
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve(server))
  })
}

const USAGE = `Usage:
  node tools/inference-lab-ui/server.mjs BUNDLE --approved-sha256 HEX [--bundle-sha256 HEX] [--attestation FILE] [--pin THUMBPRINT] [--plans DIR] [--port N]

Takes the same evidence and anchors as tools/inference-lab/verify.mjs, verifies them once with that
verifier and serves read-only pages at http://127.0.0.1:N/ (default ${DEFAULT_PORT}). --plans names a directory
of *.manifest.json plan files for the live-run eligibility screen. No network, no writes, no runs.`

const isDigest = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s)

function readInput(path, limit) {
  const stat = statSync(path)
  // A pipe or device reports no size and may never end.
  if (!stat.isFile()) throw new Error('expected a regular file')
  if (stat.size > limit) throw new Error(`input exceeds the ${limit} byte limit`)
  return readFileSync(path)
}

async function main() {
  let args
  try {
    args = parseOptions({ 'approved-sha256': { type: 'string' }, 'bundle-sha256': { type: 'string' }, attestation: { type: 'string' }, pin: { type: 'string' }, plans: { type: 'string' }, port: { type: 'string' }, help: { type: 'boolean', short: 'h' } })
  } catch (e) {
    console.error(`${e.message}\n\n${USAGE}`)
    process.exit(64)
  }
  const { values: o, positionals } = args
  if (o.help) return console.log(USAGE)
  // Digits only: Number('') is 0, which would quietly pick a free port.
  const port = o.port === undefined ? DEFAULT_PORT : /^\d+$/.test(o.port) ? Number(o.port) : NaN
  if (positionals.length !== 1 || !isDigest(o['approved-sha256']) || o.attestation === '' || o.plans === '' ||
      [o.pin, o['bundle-sha256']].some((x) => x !== undefined && !isDigest(x)) || !Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(USAGE)
    process.exit(64)
  }
  try {
    const plans = o.plans ? readdirSync(o.plans).filter((file) => file.endsWith('.manifest.json')).sort().map((file) => ({ file, bytes: readInput(join(o.plans, file), MAX_PLAN_BYTES) })) : []
    const view = await buildView({
      bundleBytes: readInput(positionals[0], MAX_BUNDLE_BYTES), approvedSha256: o['approved-sha256'], bundleSha256: o['bundle-sha256'] ?? null,
      attestationBytes: o.attestation ? readInput(o.attestation, MAX_ATTESTATION_BYTES) : null, pin: o.pin ?? null, plans,
    })
    const server = await serve(view, port)
    console.log(`Origin Inference Lab viewer · verifier verdict ${view.verification.verdict}\nhttp://127.0.0.1:${server.address().port}/\nRead-only, loopback only. Ctrl-C to stop.`)
  } catch (e) {
    console.error(`could not start the viewer (${e.code ?? e.message})`)
    process.exit(1)
  }
}

if (process.argv[1] && process.argv[1] !== '-' && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main()

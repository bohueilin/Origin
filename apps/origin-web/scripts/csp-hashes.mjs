// The last build step that writes files: writes the script hashes into dist/_headers from the built HTML.
// Runs after every HTML rewrite, so the hashes match the bytes that are served. A built page that
// gets the strict policy (no named rule detaches it) has each classic or module inline script
// hashed; an inline event handler, a javascript: link or a script from another host on such a page
// fails the build, as does a script-src with an unsafe keyword in any policy the strict pages get,
// a header line of 2,000 characters or more, or 100 rules or more.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { headersFor, parseHeaders } from './lib/pagesHeaders.mjs'

const DIST = fileURLToPath(new URL('../dist/', import.meta.url))
const TOKEN = '{{inline-script-hashes}}'
const fail = (why) => { console.error(`csp-hashes: ${why}`); process.exit(1) }

const template = readFileSync(join(DIST, '_headers'), 'utf8')
if (!template.includes(` ${TOKEN}`)) fail(`dist/_headers has no ${TOKEN} token to fill`)
const rules = parseHeaders(template)

const pages = readdirSync(DIST, { recursive: true }).filter((f) => f.endsWith('.html')).sort()
const hashes = new Set()
const strictPages = []
for (const file of pages) {
  const route = '/' + relative(DIST, join(DIST, file)).replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')
  const policies = headersFor(rules, route).get('content-security-policy') ?? []
  if (policies.length !== 1) fail(`${route} gets ${policies.length} policies`)
  if (!policies[0].includes(TOKEN)) continue
  strictPages.push(route)
  const html = readFileSync(join(DIST, file), 'utf8')
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const src = attrs.match(/\ssrc\s*=\s*["']?([^"'\s>]+)/i)?.[1]
    if (src) { if (/^(https?:)?\/\//i.test(src)) fail(`${route} loads a script from another host (${src})`); continue }
    const type = attrs.match(/\stype\s*=\s*["']?([^"'\s>]+)/i)?.[1]?.toLowerCase()
    if (type && type !== 'module' && !/javascript|ecmascript/.test(type)) continue // data blocks do not run
    hashes.add(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`)
  }
  const handler = html.match(/<[a-z][^>]*\s(on[a-z]+)\s*=/i)?.[1]
  if (handler) fail(`${route} has an inline handler (${handler}); bind it from a script`)
  if (/\s(href|src|action)\s*=\s*["']?\s*javascript:/i.test(html)) fail(`${route} has a javascript: link`)
}

const out = template.split(` ${TOKEN}`).join([...hashes].sort().map((hash) => ` ${hash}`).join(''))
const lines = out.split('\n')
const longest = Math.max(...lines.map((line) => line.length))
const ruleCount = parseHeaders(out).length
if (longest >= 2000) fail(`a line is ${longest} characters (limit 1,999)`)
if (ruleCount >= 100) fail(`${ruleCount} rules (limit 99)`)
for (const route of strictPages) {
  for (const policy of headersFor(parseHeaders(out), route).get('content-security-policy')) {
    const scriptSrc = policy.split(';').find((d) => /^\s*script-src\s/.test(d)) ?? ''
    if (/unsafe-inline|unsafe-eval/.test(scriptSrc)) fail(`${route}: script-src allows an unsafe keyword`)
  }
}
writeFileSync(join(DIST, '_headers'), out)
console.log(`csp-hashes: ${hashes.size} inline scripts hashed on ${strictPages.length} pages; _headers ${ruleCount} rules, longest line ${longest}`)

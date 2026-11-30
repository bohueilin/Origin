#!/usr/bin/env node
// check-preserved-files — fail when a byte-preserved file of the live site differs from HEAD,
// or when a served page's head text does (its title, meta description, canonical, og: and
// twitter: tags and JSON-LD blocks). A page's body may change; those fields may not.
//
// `make gates-all` rewrites dated evidence (public/trust/gates-summary.json among it), and
// nothing used to check it was restored before an e2e run or a commit. Run this after a gate
// run and before committing: node scripts/check-preserved-files.mjs. There is no waiver flag.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const PRESERVED = [
  'apps/origin-web/public/trust/',
  'apps/origin-web/public/proof/',
  'apps/origin-web/public/legal/',
  'apps/origin-web/public/robots.txt',
  'apps/origin-web/public/sitemap.xml',
  'apps/origin-web/insforge.toml',
  'apps/origin-web/public/og/',
  'apps/origin-web/public/og-cover.jpg',
]
// Served pages: the app's root-level entries and every page under public/.
const PAGES = [':(glob)apps/origin-web/*.html', ':(glob)apps/origin-web/public/**/*.html']

/** The head fields of one page, as "field" -> every value it has, in order. */
function headFields(page) {
  // Only the head: an inline SVG's <title> in the body is body text.
  const html = page.split(/<\/head>/i)[0]
  const fields = new Map()
  const add = (field, value) => fields.set(field, [...(fields.get(field) ?? []), value])
  for (const [, title] of html.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)) add('<title>', title)
  for (const [tag] of html.matchAll(/<(?:meta|link)\b[^>]*>/gi)) {
    const attr = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, k, d, q]) => [k.toLowerCase(), d ?? q]))
    const key = (attr.property ?? attr.name ?? '').toLowerCase()
    if (/^<link/i.test(tag) && /(^|\s)canonical(\s|$)/i.test(attr.rel ?? '')) add('canonical', attr.href)
    else if (/^<meta/i.test(tag) && (key === 'description' || /^(og|twitter):/.test(key))) add(key === 'description' ? 'meta description' : key, attr.content)
  }
  for (const [, json] of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) add('JSON-LD', json)
  return fields
}

// Staged and unstaged changes to tracked files, deletions included, plus untracked files added
// under a preserved path (git diff does not list those). Git's own stderr is kept
// back: outside a checkout it is a usage dump, and the one line below says what matters.
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 })
let changed
const headChanges = []
try {
  changed = [
    ...git('diff', '--name-only', 'HEAD', '--', ...PRESERVED).split('\n'),
    ...git('ls-files', '--others', '--exclude-standard', '--', ...PRESERVED).split('\n'),
  ].filter(Boolean)
  // Only pages that differ from HEAD are read, so a clean tree costs one more git call.
  for (const page of git('diff', '--name-only', 'HEAD', '--', ...PAGES).split('\n').filter(Boolean)) {
    if (changed.includes(page)) continue // already named whole
    const before = headFields(git('show', `HEAD:${page}`))
    const now = existsSync(join(root, page)) ? headFields(readFileSync(join(root, page), 'utf8')) : new Map()
    for (const field of new Set([...before.keys(), ...now.keys()])) {
      if (JSON.stringify(before.get(field)) !== JSON.stringify(now.get(field))) headChanges.push(`${page}: ${field}`)
    }
  }
} catch {
  console.error(`check-preserved-files: cannot compare with HEAD (is ${root} a git checkout?); failing closed`)
  process.exit(1)
}

if (changed.length) {
  console.error(`check-preserved-files: ${changed.length} byte-preserved file(s) differ from HEAD:`)
  for (const file of changed) console.error(`  ${file}`)
}
if (headChanges.length) {
  console.error(`check-preserved-files: ${headChanges.length} head field(s) of served pages differ from HEAD:`)
  for (const line of headChanges) console.error(`  ${line}`)
}
if (changed.length || headChanges.length) {
  console.error('Restore each with: git checkout -- <path>, or undo the head edit')
  process.exit(1)
}
console.log('check-preserved-files: all byte-preserved files and served pages\' head text match HEAD')

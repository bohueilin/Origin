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
  // Comments first: a commented-out tag is not served, and a commented-out </head> does not end
  // the head. An unclosed comment runs to the end of the file, as it does in a browser.
  // Only the head: an inline SVG's <title> in the body is body text.
  const html = page.replace(/<!--[\s\S]*?(?:-->|$)/g, '').split(/<\/head>/i)[0]
  const fields = new Map()
  const add = (field, value) => fields.set(field, [...(fields.get(field) ?? []), value])
  for (const [, title] of html.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)) add('<title>', title)
  for (const [tag] of html.matchAll(/<(?:meta|link)\b[^>]*>/gi)) {
    // Double-quoted, single-quoted or unquoted values (HTML allows all three).
    const attr = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)].map(([, k, d, q, u]) => [k.toLowerCase(), d ?? q ?? u]))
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
const newPages = []
const duplicates = []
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
  // New served pages are not in HEAD: list their head fields for a reviewer, and fail only
  // when one claims a canonical or og:url another page already has.
  const fresh = git('ls-files', '--others', '--exclude-standard', '--', ...PAGES).split('\n').filter(Boolean)
  if (fresh.length) {
    const owner = new Map()
    for (const page of git('ls-files', '--', ...PAGES).split('\n').filter(Boolean)) {
      if (!existsSync(join(root, page))) continue
      const fields = headFields(readFileSync(join(root, page), 'utf8'))
      for (const url of [...(fields.get('canonical') ?? []), ...(fields.get('og:url') ?? [])]) if (!owner.has(url)) owner.set(url, page)
    }
    for (const page of fresh) {
      for (const [field, values] of headFields(readFileSync(join(root, page), 'utf8'))) {
        for (const value of values) {
          newPages.push(`${page}: ${field} ${value}`)
          if ((field === 'canonical' || field === 'og:url') && owner.has(value)) duplicates.push(`${page}: ${field} ${value} is also ${owner.get(value)}'s`)
        }
      }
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
if (newPages.length) {
  console.log('check-preserved-files: new served page(s), not in HEAD; their head fields:')
  for (const line of newPages) console.log(`  ${line}`)
}
if (duplicates.length) {
  console.error(`check-preserved-files: ${duplicates.length} new page field(s) repeat another page's URL:`)
  for (const line of duplicates) console.error(`  ${line}`)
}
if (changed.length || headChanges.length || duplicates.length) {
  console.error('Restore each with: git checkout -- <path>, or undo the head edit')
  process.exit(1)
}
console.log('check-preserved-files: all byte-preserved files and served pages\' head text match HEAD')

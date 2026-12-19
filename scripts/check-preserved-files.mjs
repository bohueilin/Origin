#!/usr/bin/env node
// check-preserved-files — fail when a byte-preserved file of the live site differs from HEAD.
//
// `make gates-all` rewrites dated evidence (public/trust/gates-summary.json among it), and
// nothing used to check it was restored before an e2e run or a commit. Run this after a gate
// run and before committing: node scripts/check-preserved-files.mjs. There is no waiver flag.

import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const PRESERVED = [
  'apps/origin-web/public/trust/',
  'apps/origin-web/public/proof/',
  'apps/origin-web/public/legal/',
  'apps/origin-web/public/robots.txt',
  'apps/origin-web/public/sitemap.xml',
  'apps/origin-web/insforge.toml',
]

// Staged and unstaged changes to tracked files, deletions included. Git's own stderr is kept
// back: outside a checkout it is a usage dump, and the one line below says what matters.
let changed
try {
  changed = execFileSync('git', ['diff', '--name-only', 'HEAD', '--', ...PRESERVED], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    .split('\n').filter(Boolean)
} catch {
  console.error(`check-preserved-files: cannot compare with HEAD (is ${root} a git checkout?); failing closed`)
  process.exit(1)
}

if (changed.length) {
  console.error(`check-preserved-files: ${changed.length} byte-preserved file(s) differ from HEAD:`)
  for (const file of changed) console.error(`  ${file}`)
  console.error('Restore each with: git checkout -- <path>')
  process.exit(1)
}
console.log('check-preserved-files: all byte-preserved files match HEAD')

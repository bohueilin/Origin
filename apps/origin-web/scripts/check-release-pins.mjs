// Release 8, release pinning. Run after `npm run build`: `node scripts/check-release-pins.mjs [distDir]`.
// A release build (one whose stamp says source "release") must name its full 40-character commit
// in every copied command and every format or schema link it publishes; this exits 1 if it would
// publish one unpinned, or if its stamp holds no full commit to pin to. Any other build keeps
// today's behaviour (unpinned) and passes.
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { releaseCommit, unpinned } from './lib/pinning.mjs'

const dist = resolve(process.argv[2] ?? resolve(fileURLToPath(import.meta.url), '../../dist'))
const summary = JSON.parse(readFileSync(join(dist, 'trust/gates-summary.json'), 'utf8'))
if (summary.source !== 'release') {
  console.log('release pins: not a release build; nothing to pin')
  process.exit(0)
}
const commit = releaseCommit(summary)
const files = readdirSync(dist, { recursive: true }).map(String).filter((f) => /\.(html|js)$/.test(f))
  .map((name) => ({ name, text: readFileSync(join(dist, name), 'utf8') }))
const problems = commit ? unpinned(files, commit) : [`the stamp's commit "${summary.commit}" is not a full 40-character commit`]
for (const problem of problems) console.log(`FAIL  ${problem}`)
console.log(problems.length ? `release pins: ${problems.length} problem(s); this release build must not be published` : `release pins: every copied command and format or schema link names ${commit} (${files.length} files read)`)
process.exit(problems.length ? 1 : 0)

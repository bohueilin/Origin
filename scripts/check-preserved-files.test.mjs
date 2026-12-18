import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

// Outside a git checkout the guard cannot compare with HEAD: it must still fail closed, and say
// so in one line rather than git's usage text and a stack trace.
test('outside a git checkout: exit 1 with a one-line message', () => {
  const dir = mkdtempSync(join(tmpdir(), 'preserved-'))
  try {
    mkdirSync(join(dir, 'scripts'))
    copyFileSync(new URL('./check-preserved-files.mjs', import.meta.url), join(dir, 'scripts', 'check-preserved-files.mjs'))
    const run = spawnSync(process.execPath, [join(dir, 'scripts', 'check-preserved-files.mjs')], { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(dir) } })
    assert.equal(run.status, 1)
    assert.equal(run.stdout, '')
    assert.match(run.stderr, /^check-preserved-files: [^\n]+\n$/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

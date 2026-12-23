#!/usr/bin/env node
// npm run record:runtime: one Node's result for verify-record, for a CI matrix job to run on each
// Node it names. It prints the exact Node version, runs the CLI on the published TR-A002 trace and
// the runtime tests (scripts/verify-record-runtime.test.mjs: the resolve hook, the capability check,
// a clone with no install), and lets every child's stderr through unfiltered. It exits non-zero
// unless every test ran and passed: a skipped, todo or missing test is not a pass.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
// No NODE_NO_WARNINGS and no NODE_OPTIONS reach the children, so no warning is hidden.
const { NODE_NO_WARNINGS, NODE_OPTIONS, ...env } = process.env
const node = (args) => spawnSync(process.execPath, args, { cwd: APP, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })

console.log(`record:runtime on Node ${process.version} (${process.platform} ${process.arch})`)
const problems = []

const cli = node(['scripts/verify-record.mjs', 'public/proof/tr-a002.json', '--now', '2026-11-20T13:00:00Z'])
process.stdout.write(cli.stdout)
if (cli.status !== 0) problems.push(`the CLI on public/proof/tr-a002.json exited ${cli.status}, not 0`)

const FILE = 'scripts/verify-record-runtime.test.mjs'
const required = readFileSync(join(APP, FILE), 'utf8').match(/^test\(/gm).length
const tests = node(['--test', '--test-reporter=tap', FILE])
process.stdout.write(tests.stdout)
// Top-level TAP result lines: "ok 3 - name" or "not ok 3 - name", with "# SKIP" or "# TODO" when not run.
const results = tests.stdout.split('\n').filter((line) => /^(not )?ok \d+ - /.test(line))
for (const line of results.filter((l) => /# (SKIP|TODO)\b/i.test(l))) problems.push(`did not run: ${line}`)
for (const line of results.filter((l) => l.startsWith('not ok'))) problems.push(`failed: ${line}`)
if (results.length !== required) problems.push(`${results.length} test results were reported; the file has ${required} tests`)
if (tests.status !== 0) problems.push(`node --test exited ${tests.status}`)

for (const problem of problems) console.log(`record:runtime: ${problem}`)
console.log(`record:runtime: ${problems.length ? 'FAILED' : 'passed'} on Node ${process.version}; ${results.length} of ${required} tests reported`)
process.exit(problems.length ? 1 : 0)
